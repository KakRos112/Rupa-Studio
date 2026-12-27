const express = require("express");
const multer = require("multer");
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const sharp = require("sharp");
const { createArchive, validAffiliate } = require("./archive");
const productRouter = require("./products");

// Keep incoming drafts separate from history, with idempotent delivery on retry.
module.exports = function createInbox(root, jobs) {
  const db = new DatabaseSync(path.join(root, "shopee.sqlite"));
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS imports (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, title TEXT, count INTEGER
    );
    CREATE TABLE IF NOT EXISTS photos (
      id TEXT REFERENCES imports(id) ON DELETE CASCADE,
      idx INTEGER, bytes BLOB, PRIMARY KEY(id,idx)
    );
  `);
  const archive = createArchive(db);
  const latest = db.prepare("SELECT id FROM imports ORDER BY seq DESC LIMIT 1");
  const list = db.prepare(
    "SELECT id,title,count FROM imports ORDER BY seq DESC LIMIT 20",
  );
  const exists = db.prepare("SELECT 1 FROM imports WHERE id=?");
  const add = db.prepare(
    "INSERT INTO imports(id,title,count,affiliate,tag) VALUES(?,?,?,?,?)",
  );
  const put = db.prepare("INSERT INTO photos VALUES(?,?,?)");
  const photo = db.prepare("SELECT bytes FROM photos WHERE id=? AND idx=?");
  const router = express.Router();
  const withResults = require("./results")(root, jobs, archive, (id,i)=>photo.get(id,i));
  const videos = require("./videos")(root, db, archive);
  const autofill = require("./autofill")(db, archive, videos);
  router.use("/videos", videos.router);
  router.use("/autofill", autofill.router);
  router.use(
    "/products",
    productRouter(archive, async () =>
      autofill.attachTo(await videos.attachTo(await withResults())),
    ),
  );
  const upload = multer({
    limits: {
      fileSize: 16 * 1024 * 1024,
      files: 5,
      fields: 4,
      fieldSize: 4096,
    },
  });
  router.get("/ping", (req, res) => res.json({ studio: "rupa", version: 1 }));
  router.post("/import", upload.array("photos", 5), async (req, res) => {
    const { id, title, affiliate = "", tag = "" } = req.body;
    if (!validAffiliate(affiliate, tag))
      return res.status(400).send("Link afiliasi atau tag tidak valid.");
    if (
      !/^[a-f0-9-]{36}$/.test(id) ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 500 ||
      !req.files?.length
    )
      return res.status(400).send("Judul atau foto produk tidak valid.");
    if (exists.get(id)) return res.json({ id });
    const images = [];
    for (const file of req.files) {
      const img = sharp(file.buffer, { limitInputPixels: 60000000 });
      if (
        !["jpeg", "webp", "png", "avif", "heif"].includes(
          (await img.metadata()).format,
        )
      )
        return res.status(415).send("Format foto produk tidak didukung.");
      const bytes = await img
        .rotate()
        .resize(2560, 2560, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 96 })
        .toBuffer();
      if (bytes.length > 16 * 1024 * 1024)
        return res.status(413).send("Foto produk terlalu besar.");
      images.push(bytes);
    }
    if (!exists.get(id)) {
      db.exec("BEGIN");
      try {
        add.run(id, title.trim(), images.length, affiliate, tag);
        images.forEach((bytes, i) => put.run(id, i, bytes));
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
    res.json({ id });
  });
  router.get("/", (req, res) => res.json(list.all()));
  router.get("/:id/:idx", (req, res) => {
    const row = photo.get(req.params.id, req.params.idx);
    if (!row) return res.sendStatus(404);
    res.type("image/webp").send(Buffer.from(row.bytes));
  });
  return { router, latest: () => latest.get()?.id ?? null, has: id=>!!exists.get(id) };
};
