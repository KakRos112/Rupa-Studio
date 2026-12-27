const express = require("express");
const { createHash } = require("node:crypto");
const path = require("node:path");

const uuid = /^[a-f0-9-]{36}$/;
const statuses = ["", "terbit", "gagal", "terlewat", "dilewati"];
const ACTIVE = 150000; // the extension reports once a minute
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

/**
 * Deliveries to the FB Autofill extension. Every Chrome profile reports with its own id,
 * sends the state of all rows it holds, and receives the rows it lacks or that changed.
 * Nothing is lost when a reply does not arrive: the next report starts from the same facts.
 */
module.exports = function createAutofill(db, archive, videos) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL,
      seen INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS deliveries (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
      device TEXT NOT NULL, product TEXT NOT NULL,
      video TEXT NOT NULL, path TEXT NOT NULL, created INTEGER NOT NULL,
      received INTEGER NOT NULL DEFAULT 0, cancelled INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT '', at TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
      schedule TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS deliveries_device ON deliveries(device);
  `);
  const seen = db.prepare(
    `INSERT INTO devices(id,name,seen) VALUES(?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, seen=excluded.seen, hidden=0`,
  );
  const device = db.prepare("SELECT id,name FROM devices WHERE id=?");
  const devices = db.prepare(
    "SELECT id,name,seen FROM devices WHERE hidden=0 ORDER BY name COLLATE NOCASE, seen DESC",
  );
  const hide = db.prepare("UPDATE devices SET hidden=1 WHERE id=?");
  const ofDevice = db.prepare("SELECT * FROM deliveries WHERE device=? ORDER BY seq");
  const visible = db.prepare(
    `SELECT d.*, v.name AS deviceName FROM deliveries d JOIN devices v ON v.id=d.device
     WHERE d.cancelled=0 ORDER BY d.seq`,
  );
  const ofProduct = db.prepare(
    "SELECT id,video,path,product FROM deliveries WHERE product=? AND cancelled=0",
  );
  const same = db.prepare(
    `SELECT id,status FROM deliveries
     WHERE device=? AND product=? AND video=? AND cancelled=0 ORDER BY seq DESC LIMIT 1`,
  );
  const add = db.prepare(
    "INSERT INTO deliveries(id,device,product,video,path,created) VALUES(?,?,?,?,?,?)",
  );
  const report = db.prepare(
    "UPDATE deliveries SET received=1,status=?,at=?,note=?,link=?,schedule=?,cancelled=? WHERE id=?",
  );
  const move = db.prepare("UPDATE deliveries SET video=?,path=? WHERE id=?");
  const cancel = db.prepare(
    "UPDATE deliveries SET cancelled=1 WHERE id=? AND status<>'terbit'",
  );
  const drop = db.prepare("DELETE FROM deliveries WHERE id=?");

  /** What the extension needs for one post, or null when it cannot be posted from here anymore. */
  async function content(row) {
    const product = archive.find(row.product);
    if (!product?.caption) return null;
    const video = await videos.current(row.video, row.path, row.product);
    if (video.key !== row.video) move.run(video.key, video.path, row.id);
    const data = {
      code: product.code,
      title: product.title,
      caption: product.caption,
      link: product.affiliate,
      tag: product.tag,
      video: video.key,
      file: video.path,
      group: video.group,
      stamp: video.stamp,
      missing: video.missing,
    };
    const rev = createHash("sha1").update(JSON.stringify(data)).digest("hex").slice(0, 12);
    return { id: row.id, rev, ...data };
  }

  // Two Chrome profiles with one id (a copied profile) take turns with different sessions.
  const sessions = new Map();
  function duplicated(id, session) {
    const known = sessions.get(id) || { current: session, old: new Set() };
    sessions.set(id, known);
    if (known.old.has(session)) return true;
    if (known.current !== session) known.old.add(known.current);
    known.current = session;
    return false;
  }

  const router = express.Router();
  router.use(express.json({ limit: "4mb" }));

  router.post("/sync", async (req, res) => {
    const { id, session, rows, removed = [] } = req.body || {};
    const name = text(req.body?.name, 40).trim();
    if (
      !uuid.test(id) ||
      !uuid.test(session) ||
      !name ||
      !Array.isArray(rows) ||
      !Array.isArray(removed) ||
      !rows.every((row) => uuid.test(row?.id) && statuses.includes(row.status))
    )
      return res.status(400).send("Data dari FB Autofill tidak valid.");
    if (duplicated(id, session))
      return res
        .status(409)
        .send("Kode Chrome ini juga dipakai Chrome lain. Buka Pengaturan, klik Buat identitas baru.");
    seen.run(id, name, Date.now());

    const held = new Map(rows.map((row) => [row.id, row]));
    const gone = new Set(removed);
    const items = [];
    const remove = [];
    for (const row of ofDevice.all(id)) {
      const now = held.get(row.id);
      if (!now) {
        // Cleared from the list in Chrome. A published post stays in the history here.
        if (row.cancelled || (gone.has(row.id) && row.status !== "terbit")) drop.run(row.id);
        else if (!row.received && !gone.has(row.id)) {
          if (archive.find(row.product)) items.push(await content(row));
          else drop.run(row.id);
        }
        continue;
      }
      // A post that went out before the cancellation arrived still counts as published.
      const cancelled = row.cancelled && now.status !== "terbit" ? 1 : 0;
      report.run(
        now.status,
        text(now.at, 40),
        text(now.note, 500),
        text(now.link, 500),
        text(now.schedule, 40),
        cancelled,
        row.id,
      );
      if (cancelled) remove.push(row.id);
      else if (now.status !== "terbit") {
        const latest = await content(row);
        if (latest && latest.rev !== now.rev) items.push(latest);
      }
    }
    res.json({ items: items.filter(Boolean), remove });
  });

  router.get("/devices", (_req, res) =>
    res.set("Cache-Control", "no-store").json(
      devices.all().map((row) => ({
        ...row,
        code: row.id.slice(0, 4),
        active: Date.now() - row.seen < ACTIVE,
      })),
    ),
  );
  router.post("/devices/hide", (req, res) => {
    if (!uuid.test(req.body?.id)) return res.sendStatus(400);
    hide.run(req.body.id);
    res.json({ id: req.body.id });
  });

  router.post("/send", async (req, res) => {
    const { items, resend = false } = req.body || {};
    if (
      !Array.isArray(items) ||
      !items.length ||
      !items.every((item) => uuid.test(item?.product) && Array.isArray(item.devices))
    )
      return res.status(400).send("Pilih produk dan Chrome tujuan.");
    let sent = 0;
    const skipped = [];
    // Follow moved files first, so a moved video is still recognised as already sent.
    for (const id of new Set(items.map((item) => item.product)))
      for (const row of ofProduct.all(id)) {
        const video = await videos.current(row.video, row.path, id);
        if (video.key !== row.video) move.run(video.key, video.path, row.id);
      }
    for (const item of items) {
      const product = archive.find(item.product);
      const video = product && videos.attached(item.video, item.product);
      const skip = (reason) =>
        skipped.push({ title: product ? product.code + " · " + product.title : item.product, reason });
      if (!product) skip("produk tidak ditemukan");
      else if (!product.caption) skip("belum ada caption");
      else if (!video) skip("video tidak terpasang");
      else if ((await videos.current(video.key, video.path, product.id)).missing)
        skip("file video tidak ditemukan");
      else
        for (const target of new Set(item.devices)) {
          const chrome = device.get(String(target));
          if (!chrome) {
            skip("Chrome tujuan tidak dikenal");
            continue;
          }
          const before = same.get(chrome.id, product.id, video.key);
          if (before && (!resend || !before.status)) {
            skip((before.status ? "sudah pernah dikirim ke " : "masih antre di ") + chrome.name);
            continue;
          }
          if (before) cancel.run(before.id); // replaces a failed row, keeps a published one
          add.run(crypto.randomUUID(), chrome.id, product.id, video.key, video.path, Date.now());
          sent++;
        }
    }
    res.json({ sent, skipped });
  });
  router.post("/cancel", (req, res) => {
    if (!uuid.test(req.body?.id)) return res.sendStatus(400);
    if (!cancel.run(req.body.id).changes)
      return res.status(409).send("Sudah terbit atau sudah dibatalkan.");
    res.json({ id: req.body.id });
  });

  function attachTo(rows) {
    const posts = new Map(rows.map((row) => [row.id, []]));
    for (const row of visible.all())
      posts.get(row.product)?.push({
        id: row.id,
        device: row.device,
        name: row.deviceName,
        video: row.video,
        file: path.basename(row.path),
        received: !!row.received,
        status: row.status,
        at: row.at,
        note: row.note,
        link: row.link,
        schedule: row.schedule,
      });
    return rows.map((row) => ({ ...row, posts: posts.get(row.id) }));
  }
  return { router, attachTo };
};
