const express = require("express");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { pipeline } = require("node:stream/promises");
const fs = require("node:fs");
const path = require("node:path");
const run = promisify(execFile);

const extensions = /\.(mp4|m4v|mov|webm)$/i;
// "P007.mp4", "P007-2.mp4", "P007 tas.mp4". Compared with the exact product code.
const codePattern = /^(P\d{3,})(?![a-z0-9])/i;
const keyOf = (file) =>
  createHash("sha1").update(file.toLowerCase()).digest("hex");

/**
 * Videos stay where they are: only their location is stored. A row without a
 * product means it was detached by hand, so its name must not attach it again.
 */
module.exports = function createVideos(root, db, archive) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS videos (
      key TEXT PRIMARY KEY, path TEXT NOT NULL,
      product TEXT REFERENCES imports(id) ON DELETE SET NULL,
      seq INTEGER NOT NULL DEFAULT 0
    );
  `);
  const all = db.prepare("SELECT key,path,product FROM videos ORDER BY seq,path");
  const find = db.prepare("SELECT key,path,product FROM videos WHERE key=?");
  const put = db.prepare(
    `INSERT INTO videos(key,path,product,seq)
     VALUES(?,?,?,(SELECT COALESCE(MAX(seq),0)+1 FROM videos))
     ON CONFLICT(key) DO UPDATE SET product=excluded.product, seq=excluded.seq`,
  );
  const drop = db.prepare("DELETE FROM videos WHERE key=?");

  const setting = path.join(root, "video-folder.json");
  let folder =
    process.env.RUPA_VIDEOS ||
    (fs.existsSync(setting)
      ? JSON.parse(fs.readFileSync(setting, "utf8")).folder
      : "D:\\Konten\\Siap Posting");

  const inspect = async (file) => {
    const info = await fs.promises.stat(file).catch(() => null);
    return info?.isFile()
      ? { size: info.size, time: Math.round(info.mtimeMs) }
      : null;
  };

  /** Name of the subfolder (one per page, e.g. "Nona Risa"), or "" directly in the folder. */
  const groupOf = (file) => {
    const parent = path.dirname(file);
    return path.dirname(parent).toLowerCase() === path.resolve(folder).toLowerCase()
      ? path.basename(parent)
      : "";
  };

  /**
   * Files in the folder and its direct subfolders, newest first, after attaching
   * the ones named with a product code.
   */
  async function scan() {
    let names;
    try {
      const entries = await fs.promises.readdir(folder, { withFileTypes: true });
      names = entries.filter((e) => !e.isDirectory()).map((e) => e.name);
      for (const entry of entries.filter((e) => e.isDirectory())) {
        const inner = await fs.promises
          .readdir(path.join(folder, entry.name))
          .catch(() => []);
        names.push(...inner.map((name) => path.join(entry.name, name)));
      }
    } catch (error) {
      return {
        files: [],
        error:
          error.code === "ENOENT"
            ? "Folder video belum ada."
            : "Folder video tidak bisa dibaca.",
      };
    }
    const files = (
      await Promise.all(
        names
          .filter((name) => extensions.test(name))
          .map(async (name) => {
            const file = path.join(folder, name);
            const info = await inspect(file);
            return (
              info && {
                key: keyOf(file),
                path: file,
                name: path.basename(file),
                group: groupOf(file),
                ...info,
              }
            );
          }),
      )
    )
      .filter(Boolean)
      .sort((a, b) => b.time - a.time);
    const codes = new Map(archive.all().map((row) => [row.code, row.id]));
    const stem = (file) => path.parse(file.name).name; // "P007" before "P007-2"
    for (const file of [...files].sort((a, b) =>
      stem(a).localeCompare(stem(b), "id", { numeric: true }),
    )) {
      const product = codes.get(file.name.match(codePattern)?.[1].toUpperCase());
      if (product && !find.get(file.key)) put.run(file.key, file.path, product);
    }
    return { files, error: "" };
  }

  async function attachTo(rows) {
    await scan();
    const byProduct = new Map(rows.map((row) => [row.id, []]));
    await Promise.all(
      all
        .all()
        .filter((row) => byProduct.has(row.product))
        .map(async (row) => ({ row, info: await inspect(row.path) })),
    ).then((found) => {
      const alive = new Set(
        found
          .filter(({ info }) => info)
          .map(({ row }) => row.product + path.basename(row.path).toLowerCase()),
      );
      for (const { row, info } of found) {
        // Moved to another subfolder: the same name is already attached from there.
        if (!info && alive.has(row.product + path.basename(row.path).toLowerCase())) {
          drop.run(row.key);
          continue;
        }
        byProduct.get(row.product).push({
          key: row.key,
          name: path.basename(row.path),
          path: row.path,
          group: groupOf(row.path),
          missing: !info,
          stamp: info ? info.size + "-" + info.time : "",
        });
      }
    });
    return rows.map((row) => ({ ...row, videos: byProduct.get(row.id) }));
  }

  /** Row of a video that belongs to this product. */
  const attached = (key, product) => {
    const row = typeof key === "string" && find.get(key);
    return row && row.product === product ? row : null;
  };

  /** Where a sent video is now: same place, or the same name moved to another subfolder. */
  async function current(key, file, product) {
    let info = await inspect(file);
    if (!info)
      for (const row of all.all())
        if (
          row.product === product &&
          path.basename(row.path).toLowerCase() === path.basename(file).toLowerCase() &&
          (info = await inspect(row.path))
        ) {
          ({ key, path: file } = row);
          break;
        }
    return {
      key,
      path: file,
      group: groupOf(file),
      missing: !info,
      stamp: info ? info.size + "-" + info.time : "",
    };
  }

  /** Stored location, or a file in the folder that is not attached yet. */
  async function locate(key) {
    return (
      find.get(key)?.path ||
      (await scan()).files.find((file) => file.key === key)?.path
    );
  }

  // Thumbnail and duration are cached per file version; at most two FFmpeg jobs at once.
  const cache = path.join(root, "video-thumbs");
  const pending = new Map();
  let active = 0;
  const waiting = [];
  async function limited(work) {
    if (active >= 2) await new Promise((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }
  async function preview(key) {
    const file = await locate(key);
    const info = file && (await inspect(file));
    if (!info) return null;
    const name = key + "-" + info.size + "-" + info.time;
    const image = path.join(cache, name + ".jpg");
    const data = path.join(cache, name + ".json");
    if (fs.existsSync(data) && fs.existsSync(image))
      return { image, ...JSON.parse(fs.readFileSync(data, "utf8")) };
    if (!pending.has(name))
      pending.set(
        name,
        limited(async () => {
          fs.mkdirSync(cache, { recursive: true });
          const options = { windowsHide: true, timeout: 30000 };
          const { stdout } = await run(
            "ffprobe",
            ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
            options,
          );
          const duration = Number(stdout.trim()) || 0;
          await run(
            "ffmpeg",
            // prettier-ignore
            ["-nostdin", "-v", "error", "-y", "-ss", String(Math.min(0.5, duration / 2)), "-i", file,
              "-frames:v", "1", "-vf", "scale=240:-2", image],
            options,
          );
          for (const old of fs.readdirSync(cache))
            if (old.startsWith(key) && !old.startsWith(name))
              fs.rmSync(path.join(cache, old), { force: true });
          fs.writeFileSync(data, JSON.stringify({ duration }));
          return { image, duration };
        }).finally(() => pending.delete(name)),
      );
    return pending.get(name);
  }

  const router = express.Router();
  router.use(express.json({ limit: "16kb" }));
  router.param("key", (req, res, next, key) =>
    /^[a-f0-9]{40}$/.test(key) ? next() : res.sendStatus(404),
  );
  router.get("/", async (_req, res) => {
    const { files, error } = await scan();
    const used = new Set(
      all
        .all()
        .filter((row) => row.product)
        .map((row) => row.key),
    );
    res.set("Cache-Control", "no-store").json({
      folder,
      error,
      items: files
        .filter((file) => !used.has(file.key))
        .map(({ key, name, group, size, time }) => ({
          key,
          name,
          group,
          time,
          stamp: size + "-" + time,
        })),
    });
  });
  router.post("/folder", async (req, res) => {
    const next = req.body?.folder;
    if (
      typeof next !== "string" ||
      next.length > 240 ||
      !/^([a-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/i.test(next.trim())
    )
      return res
        .status(400)
        .send("Tulis lokasi lengkap, misalnya D:\\Konten\\Siap Posting.");
    const target = path.resolve(next.trim());
    try {
      await fs.promises.mkdir(target, { recursive: true });
    } catch {
      return res.status(400).send("Folder tidak bisa dibuat atau dibuka.");
    }
    fs.writeFileSync(setting, JSON.stringify({ folder: target }));
    folder = target;
    res.json({ folder });
  });
  router.post("/open", (_req, res) => {
    if (!fs.existsSync(folder))
      return res.status(404).send("Folder video belum ada.");
    execFile("explorer.exe", [folder], () => {});
    res.json({ folder });
  });
  router.post("/attach", async (req, res) => {
    const { product, key, replace } = req.body || {};
    if (typeof product !== "string" || !archive.find(product))
      return res.status(404).send("Produk tidak ditemukan.");
    const file = typeof key === "string" && (await locate(key));
    if (!file || !(await inspect(file)))
      return res.status(404).send("Video tidak ditemukan. Muat ulang daftar.");
    const owner = find.get(key)?.product;
    if (owner && owner !== product)
      return res.status(409).send("Video sudah terpasang di produk lain.");
    put.run(key, file, product);
    if (typeof replace === "string" && replace !== key) drop.run(replace);
    res.json({ key });
  });
  /** Subfolders a dropped file can be saved to. */
  const groups = async () =>
    (await fs.promises.readdir(folder, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

  // A browser never reveals where a dropped file lives, only its name, size and date.
  // Find the same file in the video folder so it can be attached without a copy.
  router.post("/match", async (req, res) => {
    const { product, name, size, time } = req.body || {};
    if (typeof product !== "string" || !archive.find(product))
      return res.status(404).send("Produk tidak ditemukan.");
    if (typeof name !== "string" || !extensions.test(name))
      return res.status(415).send("Gunakan video MP4, MOV, M4V, atau WebM.");
    const { files, error } = await scan();
    if (error) return res.status(409).send(error);
    const same = files
      .filter((file) => file.name === name && file.size === size)
      .sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time));
    const free = same.find((file) => {
      const owner = find.get(file.key)?.product;
      return !owner || owner === product;
    });
    if (free) {
      if (find.get(free.key)?.product !== product)
        put.run(free.key, free.path, product);
      return res.json({ key: free.key });
    }
    if (same.length)
      return res.status(409).send("Video sudah terpasang di produk lain.");
    res.json({ key: null, groups: await groups() });
  });
  router.post("/upload", async (req, res) => {
    const { product, name, group = "" } = req.query;
    const row = typeof product === "string" && archive.find(product);
    if (!row) return res.status(404).send("Produk tidak ditemukan.");
    const type = typeof name === "string" && name.match(extensions)?.[0];
    if (!type)
      return res.status(415).send("Gunakan video MP4, MOV, M4V, atau WebM.");
    if (group && !(await groups()).includes(group))
      return res.status(400).send("Folder tujuan tidak ditemukan.");
    const target = path.join(folder, group);
    const part = path.join(target, crypto.randomUUID() + ".part");
    try {
      await pipeline(req, fs.createWriteStream(part, { flags: "wx" }));
      if (!(await fs.promises.stat(part)).size) throw Error("Video kosong.");
      for (let n = 1; ; n++) {
        const file = path.join(
          target,
          row.code + (n > 1 ? "-" + n : "") + type.toLowerCase(),
        );
        // link + unlink instead of rename: rename would replace an existing video.
        try {
          await fs.promises.link(part, file);
        } catch (error) {
          if (error.code === "EEXIST") continue;
          // File systems without hard links (exFAT)
          await fs.promises
            .copyFile(part, file, fs.constants.COPYFILE_EXCL)
            .catch((e) => (e.code === "EEXIST" ? (error = e) : Promise.reject(e)));
          if (error.code === "EEXIST") continue;
        }
        put.run(keyOf(file), file, product);
        return res.json({ key: keyOf(file), name: path.basename(file) });
      }
    } catch (error) {
      if (!res.headersSent && !req.destroyed)
        res.status(500).send("Video gagal disimpan. " + error.message);
    } finally {
      await fs.promises.rm(part, { force: true });
    }
  });
  router.post("/detach", async (req, res) => {
    const row = typeof req.body?.key === "string" && find.get(req.body.key);
    if (!row) return res.status(404).send("Video tidak ditemukan.");
    if (await inspect(row.path)) put.run(row.key, row.path, null);
    else drop.run(row.key);
    res.json({ key: row.key });
  });
  router.get("/:key/info", async (req, res) => {
    const result = await preview(req.params.key).catch(() => null);
    if (!result) return res.status(404).send("Pratinjau tidak tersedia.");
    res.json({ duration: result.duration });
  });
  router.get("/:key/thumb", async (req, res) => {
    const result = await preview(req.params.key).catch(() => null);
    if (!result) return res.sendStatus(404);
    res.sendFile(result.image, { dotfiles: "allow" });
  });
  router.get("/:key/file", async (req, res) => {
    const file = await locate(req.params.key);
    if (!file || !(await inspect(file))) return res.sendStatus(404);
    res.sendFile(file, { dotfiles: "allow", cacheControl: false });
  });
  return { router, attachTo, attached, current };
};
