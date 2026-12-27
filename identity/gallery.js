const express = require("express");
const multer = require("multer");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");

const kinds = ["face", "ref", "location"];
const imageId = /^[a-f0-9]{64}$/;

module.exports = function createGallery(root, jobs) {
  const router = express.Router();
  const galleryRoot = path.join(root, "gallery");
  const directory = (kind) => path.join(galleryRoot, kind);
  const upload = multer({
    limits: { files: 1, fileSize: 16 * 1024 * 1024 },
  }).single("photo");

  async function storePhoto(kind, buffer, date) {
    const image = sharp(buffer, { limitInputPixels: 60000000 });
    if (!["jpeg", "png", "webp"].includes((await image.metadata()).format))
      throw Error("Pilih foto JPG, PNG, atau WebP.");
    const png = await image
      .rotate()
      .resize(2560, 2560, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    // Hash the decoded pixels instead of the container bytes, so a stored
    // PNG selected again from the gallery is recognized as the same image.
    const { data, info } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const id = crypto
      .createHash("sha256")
      .update(info.width + "x" + info.height + ":")
      .update(data)
      .digest("hex");
    const file = path.join(directory(kind), id + ".png");
    try {
      await fs.writeFile(file, png, { flag: "wx" });
      if (date) await fs.utimes(file, date, date);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const thumbnail = path.join(directory(kind), id + ".webp");
    try {
      await fs.access(thumbnail);
    } catch {
      const thumb = await sharp(png)
        .resize(340, 420, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      await fs.writeFile(thumbnail, thumb);
    }
    return id;
  }

  const ready = (async () => {
    await Promise.all(
      kinds.map((kind) => fs.mkdir(directory(kind), { recursive: true })),
    );
    for (const jobId of jobs.keys()) {
      for (const kind of kinds) {
        const source = path.join(root, jobId, kind + ".png");
        try {
          const stat = await fs.stat(source);
          await storePhoto(kind, await fs.readFile(source), stat.mtime);
        } catch (error) {
          if (error.code !== "ENOENT")
            console.warn("Impor galeri:", error.message);
        }
      }
    }
  })();
  ready.catch((error) =>
    console.warn("Galeri gagal disiapkan:", error.message),
  );

  router.param("kind", (req, res, next, kind) => {
    if (!kinds.includes(kind)) return res.sendStatus(404);
    next();
  });
  router.get("/:kind", async (req, res) => {
    await ready;
    const kind = req.params.kind;
    const entries = await fs.readdir(directory(kind));
    const photos = await Promise.all(
      entries
        .filter(
          (name) => imageId.test(name.slice(0, -4)) && name.endsWith(".png"),
        )
        .map(async (name) => {
          const id = name.slice(0, -4);
          return {
            id,
            time: (await fs.stat(path.join(directory(kind), name))).mtimeMs,
            url: "/api/gallery/" + kind + "/" + id,
            thumbnail: "/api/gallery/" + kind + "/" + id + "/thumb",
          };
        }),
    );
    res
      .set("Cache-Control", "no-store")
      .json(photos.sort((a, b) => b.time - a.time));
  });
  router.post("/:kind", upload, async (req, res) => {
    await ready;
    if (!req.file) return res.status(400).send("Pilih foto.");
    res.json({ id: await storePhoto(req.params.kind, req.file.buffer) });
  });
  async function servePhoto(req, res, thumbnail = false) {
    await ready;
    const { kind, id } = req.params;
    if (!imageId.test(id)) return res.sendStatus(404);
    res.sendFile(
      path.resolve(directory(kind), id + (thumbnail ? ".webp" : ".png")),
      { maxAge: "1d" },
    );
  }
  router.get("/:kind/:id", (req, res) => servePhoto(req, res));
  router.get("/:kind/:id/thumb", (req, res) => servePhoto(req, res, true));
  return router;
};
