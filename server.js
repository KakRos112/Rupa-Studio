const express = require("express"),
  sharp = require("sharp"),
  multer = require("multer");
const fs = require("node:fs"),
  path = require("node:path");
const app = express(),
  root = process.env.RUPA_DATA || path.join(__dirname, "data"),
  host = "127.0.0.1:" + (process.env.RUPA_PORT || 3211);
require("./bootstrap").initializeData(
  root,
  process.env.RUPA_DATA ? null : path.join(__dirname, "example-data"),
);
const run = require("./bridge");
const { readFraming, imageDirection, flowDirection } = require("./prompts/framing");
const { identityOptions, prepareReferences, imageRoles, sceneDirection } = require("./identity/references");
const { readEdit, editPrompt, normalizeReference, makeEditJob } = require("./prompts/edit-image");
const sizes = {
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "1:1": [1024, 1024],
};
const file = (j, name) => path.join(root, j.id, name);
const jobs = new Map();
function save(j) {
  fs.writeFileSync(file(j, "tmp"), JSON.stringify(j));
  fs.renameSync(file(j, "tmp"), file(j, "job.json"));
  jobs.set(j.id, j);
}
for (const id of fs.readdirSync(root)) {
  if (!/^[a-f0-9-]{36}$/.test(id)) continue;
  try {
    const j = JSON.parse(fs.readFileSync(file({ id }, "job.json")));
    if (j.busy) {
      j.busy = false;
      j.error = "Proses terhenti saat server ditutup.";
      save(j);
    }
    jobs.set(id, j);
  } catch {}
}
let active,
  online = false,
  why = "Memeriksa Codex";
async function check() {
  try {
    online = await run();
    why = "";
  } catch (e) {
    online = false;
    why = e.message;
  }
}
check();
const shopee = require("./integrations/shopee")(root, jobs);
const { readProduct, productDirection } = require("./prompts/product-context");
// The FB Autofill extension may only report, and read the videos it received.
const autofillOrigin = "chrome-extension://" +
  (process.env.RUPA_AUTOFILL_ID || "ncalflbjkmjdpphialcabecldimnmapp");
const autofillCall = (req) =>
  req.headers.origin === autofillOrigin &&
  (req.method === "POST"
    ? req.path === "/api/shopee/autofill/sync"
    : req.method === "GET" && /^\/api\/shopee\/videos\/[a-f0-9]{40}\/(thumb|file)$/.test(req.path));
app.use((req, res, next) => {
  const extensionImport = req.path === "/api/shopee/import" &&
    req.method === "POST" && /^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin);
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== "http://" + host && !extensionImport && !autofillCall(req)) ||
    (req.method === "POST" && req.get("X-Rupa") !== "1")
  )
    return res.sendStatus(403);
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'",
  );
  next();
});
app.use(express.static("public"));
const ai = require("./ai/settings");
app.use("/api/ai", require("./ai/router"));
app.use("/api/shopee", shopee.router);
const promptStore = require("./prompts/store")(root);
const pose = require("./pose/router");
const outfit = require("./pose/outfit");
app.use("/api/prompts", require("./prompts/router")(root, promptStore));
app.use("/api/poses", pose.createRouter(root, promptStore));
app.use("/api/gallery", require("./identity/gallery")(root, jobs));
app.use("/icons", express.static("node_modules/lucide-static/icons"));
let quotaCache, quotaPending;
app.get("/api/quota", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const ttl = req.query.refresh === "1" ? 1500 : 55000;
  if (quotaCache && Date.now() - quotaCache.checked < ttl)
    return res.json(quotaCache);
  try {
    quotaPending ??= run.readQuota().finally(() => { quotaPending = null; });
    quotaCache = await quotaPending;
    res.json(quotaCache);
  } catch {
    res.status(503).json({error:"Kuota belum tersedia. Cek koneksi dan login Codex."});
  }
});
const tabSeen = require("./ai/sleep")(
  () => run.reset(),
  Number(process.env.RUPA_TAB_TIMEOUT) || undefined,
);
app.get("/api/status", (req, res) => {
  tabSeen();
  res.json({
    online,
    why,
    active: active?.id,
    shopee: shopee.latest(),
    history: [...jobs.values()]
      .reverse()
      .map((j) => ({
        id: j.id,
        time: j.time,
        ratio: j.ratio,
        count: j.items.length,
        thumb: j.items[0]?.url,
        edit: !!j.edit,
      }))
      .sort((a, b) => b.time - a.time),
  });
});
app.post("/api/check", async (req, res) => {
  await check();
  quotaCache = null;
  res.json({ online });
});
const resultPath = (id, i) => path.resolve(root, id, "result-" + i + ".png");
app.get("/api/job/:id", (req, res) => {
  const {id} = req.params;
  const job = jobs.get(id);
  if (!job) return res.json(null);
  res.json({...job, items: job.items.map((item,i) => ({
    ...item, localPath: resultPath(id,i)
  }))});
});
app.post("/api/open-result/:id/:index", (req,res) => {
  const {id,index} = req.params;
  const job = jobs.get(id);
  if (!job || !/^(0|[1-9]\d*)$/.test(index) || !job.items[index])
    return res.status(404).send("Hasil gambar tidak ditemukan.");
  const target = resultPath(id,index);
  if (!fs.lstatSync(target,{throwIfNoEntry:false})?.isFile())
    return res.status(404).send("File PNG sudah dipindah atau dihapus.");
  const viewer = require("node:child_process").spawn(
    path.join(process.env.SystemRoot,"explorer.exe"), [target], {stdio:"ignore"}
  );
  viewer.once("error",()=>res.status(500).send("Windows gagal membuka file."));
  viewer.once("spawn",()=>{viewer.unref();res.json({ok:true});});
});
app.get("/media/:id/:name", (req, res) => {
  const { id, name } = req.params;
  const job = jobs.get(id);
  if (!job || (!/^result-\d+\.png$/.test(name) && !(job.edit && name === "original.png")))
    return res.sendStatus(404);
  res.sendFile(file({ id }, name));
});
app.post("/api/history/:id/delete", (req, res) => {
  const { id } = req.params;
  if (!/^[a-f0-9-]{36}$/.test(id) || !jobs.has(id))
    return res.status(404).send("Riwayat tidak ditemukan.");
  if (active?.id === id || jobs.get(id).busy)
    return res.status(409).send("Tunggu proses ini selesai atau batalkan terlebih dahulu.");

  // Only remove the directory belonging to this recorded job. Refuse
  // redirected directories so a junction cannot lead outside the data root.
  const base = fs.realpathSync(root);
  const folder = path.resolve(base, id);
  if (path.dirname(folder) !== base)
    return res.status(400).send("Folder riwayat tidak valid.");
  const info = fs.lstatSync(folder, { throwIfNoEntry: false });
  if (info && (!info.isDirectory() || info.isSymbolicLink() || fs.realpathSync(folder) !== folder))
    return res.status(400).send("Folder riwayat tidak valid.");
  try {
    if (info) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    jobs.delete(id);
    res.json({ id, deleted: true });
  } catch (error) {
    res.status(500).send("Folder belum berhasil dihapus. " + error.message);
  }
});
const guide = (name) => fs.readFileSync("instructions/" + name + ".md", "utf8");
async function work(j, mode, index, framing = j.framing, identity = j.identity, flowSettings = null) {
  const ctl = new AbortController();
  active = { id: j.id, ctl };
  j.busy = true;
  j.startedAt = Date.now();
  j.error = "";
  const ref = j.ref ? [file(j, "ref.png")] : [];
  try {
    let references;
    if (mode === "edit") {
      references = { photos: [file(j, "original.png"), ...(j.edit.hasReference ? [file(j, "edit-reference.png")] : [])], counts: [] };
    } else if (mode !== "flow") {
      j.stage = "Menyiapkan referensi wajah";
      save(j);
      references = await prepareReferences(file(j, "."), j, identity, ctl.signal);
    }
    const total = mode === "new" || mode === "edit" ? j.count : 1;
    const parallel = ai.current.parallel && total > 1;
    const firstVariation = j.items.length + 1;
    async function generateOne(n) {
      ctl.signal.throwIfAborted();
      let i = index;
      if (mode !== "flow") {
        j.stage =
          (mode === "edit" ? "Mengedit gambar " : "Membuat gambar ") +
          (n + 1) +
          " dari " +
          total;
        save(j);
        const { photos, counts } = references;
        const prompt = mode === "edit" ? editPrompt(j) :
          guide("image") +
          "\n" + imageRoles(j, identity, counts) +
          "\nAspect ratio " +
          j.ratio +
          ". " + sceneDirection(j) +
          " Variation " +
          (firstVariation + n) +
          ". Notes: " +
          j.notes + "\n" + imageDirection(framing) + productDirection(j, "image");
        const image = await run(prompt, photos, true, ctl.signal);
        const pending = file(j, "pending-" + n + ".png");
        await sharp(image)
          // Keep the top edge when the generated photo is taller than the target.
          .resize(...sizes[j.ratio], { fit: "cover", position: "north" })
          .png()
          .toFile(pending);
        if (ctl.signal.aborted) {
          fs.unlinkSync(pending);
          ctl.signal.throwIfAborted();
        }
        // Publish completed images in finish order without overlapping indices.
        i = j.items.length;
        const name = "result-" + i + ".png";
        fs.renameSync(pending, file(j, name));
        j.items.push({ url: "/media/" + j.id + "/" + name, framing, identity, counts });
        save(j);
      }
      ctl.signal.throwIfAborted();
      if (mode === "flow" || j.auto) {
        const flow = flowSettings ? { ...j, ...flowSettings } : j;
        const outfitCut = outfit.useOutfit(flow.pose);
        j.stage = "Menulis prompt Flow untuk gambar " + (i + 1);
        save(j);
        const answer = await run(
          outfitCut ? outfit.brief(flow) :
          (flow.pose ? pose.flowGuide(flow.pose) + "\nAspect ratio: " + j.ratio : guide("flow")) +
            (j.edit ? "\nThe supplied edited result is the visual source of truth for clothing, color and details. Ignore conflicting variant descriptions in the product title." : "") +
            (j.ref && j.location && !flow.pose ? "\nThe second image is a motion and pose reference only. Take the location, background and lighting from the first image." : "") +
            "\nDuration: " +
            flow.duration +
            " seconds. Notes: " +
            flow.notes + "\n" + (flow.pose ? "" : flowDirection(j.items[i].framing)) + productDirection(flow, "flow"),
          [file(j, "result-" + i + ".png"), ...(flow.pose ? [] : ref)],
          false,
          ctl.signal,
        );
        const nextPrompt = outfitCut ? outfit.render(answer, flow) : answer
          .trim()
          .replace(/^\x60{3}[a-z]*\s*|\x60{3}$/gi, "")
          .trim();
        if (!nextPrompt) throw Error("Prompt kosong.");
        if (j.items[i].prompt)
          fs.writeFileSync(file(j, "flow-" + i + "-" + j.startedAt + ".txt"), j.items[i].prompt);
        fs.writeFileSync(file(j, "flow-" + i + ".txt"), nextPrompt);
        j.items[i].prompt = nextPrompt;
        if (flowSettings) j.items[i].flowSettings = flowSettings;
        save(j);
      }
    }
    for (let n = 0; n < total; n += parallel ? 2 : 1) {
      const batch = [generateOne(n)];
      if (parallel && n + 1 < total) batch.push(generateOne(n + 1));
      const results = await Promise.allSettled(batch);
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
    }
  } catch (e) {
    j.error = ctl.signal.aborted ? "Proses dibatalkan." : e.message;
  } finally {
    j.busy = false;
    j.stage = "";
    quotaCache = null;
    active = null;
    save(j);
  }
}
const upload = multer({
  limits: { fileSize: 16 * 1024 * 1024, files: 8, fields: 24, fieldSize: 8192 },
}).fields([
  { name: "face", maxCount: 1 },
  { name: "product", maxCount: 5 },
  { name: "ref", maxCount: 1 },
  { name: "location", maxCount: 1 },
]);
app.post("/api/new", upload, async (req, res) => {
  const b = req.body,
    f = req.files;
  const framing = readFraming(b);
  const style = b.motion === "clone" ? promptStore.findPose(String(b.poseId || "")) : null;
  if (b.motion === "clone" && !style) return res.status(400).send("Pilih gaya Clone Pose yang tersedia.");
  if (active) return res.status(409).send("Tunggu proses sebelumnya.");
  if (
    !f?.face || !framing ||
    !Object.hasOwn(sizes, b.ratio) ||
    !["8", "10", "11", "12", "13", "14", "15"].includes(b.duration) ||
    !/^[1-5]$/.test(b.count)
  )
    return res.status(400).send("Periksa wajah dan pengaturan.");
  const j = {
    id: crypto.randomUUID(),
    time: Date.now(),
    items: [],
    products: f.product?.length || 0,
    product: readProduct(b),
    pose: style ? { id: style.id, title: style.title, body: style.body, mode: b.poseMode } : null,
    shopeeId: typeof b.shopeeId === "string" && shopee.has(b.shopeeId) ? b.shopeeId : null,
    ref: !!f.ref,
    location: !!f.location,
    count: +b.count,
    ratio: b.ratio,
    identity: identityOptions(b),
    framing,
    duration: +b.duration,
    auto: b.auto === "true",
    place: b.place,
    light: b.light,
    notes: b.notes,
  };
  const imgs = [];
  for (const [key, list] of Object.entries(f))
    for (const [i, img] of list.entries()) {
      const source = sharp(img.buffer, { limitInputPixels: 60000000 });
      if (!["jpeg", "png", "webp"].includes((await source.metadata()).format))
        throw Error("Pilih JPG, PNG, atau WebP.");
      imgs.push([
        key + (key === "product" ? i : "") + ".png",
        await source
          .rotate()
          .resize(2560, 2560, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer(),
      ]);
    }
  if (active) return res.status(409).send("Studio sedang sibuk.");
  fs.mkdirSync(file(j, "."));
  for (const [name, data] of imgs) fs.writeFileSync(file(j, name), data);
  work(j, "new");
  res.json({ id: j.id });
});
function resolveFlowSettings(input, job) {
  if (!["8","10","11","12","13","14","15"].includes(input.duration))
    throw Error("Periksa durasi video.");
  const style = input.motion === "clone" ? promptStore.findPose(String(input.poseId || "")) : null;
  if (input.motion === "clone" && !style)
    throw Error("Pilih gaya Clone Pose yang tersedia.");
  return {
    duration: Number(input.duration),
    pose: style ? { id: style.id, title: style.title, body: style.body, mode: input.poseMode } : null,
    product: readProduct({ ...input, productTitle: job.product?.title || "" }),
    notes: String(input.flowNotes ?? input.notes ?? "").trim(),
  };
}
const editUpload = multer({ limits: { fileSize: 16 * 1024 * 1024, files: 1, fields: 20, fieldSize: 8192 } }).single("editReference");
app.post("/api/edit/:id/:i", editUpload, async (req, res) => {
  const parent = jobs.get(req.params.id);
  const index = Number(req.params.i);
  if (active || !parent || !Number.isSafeInteger(index) || !parent.items[index])
    return res.status(409).send("Gambar sumber tidak tersedia atau Studio sedang sibuk.");
  const edit = readEdit(req.body, !!req.file);
  const settings = req.body.auto === "true" && req.body.motion
    ? resolveFlowSettings(req.body, parent) : null;
  const reference = req.file ? await normalizeReference(req.file.buffer) : null;
  if (active) return res.status(409).send("Studio sedang sibuk.");
  const job = makeEditJob(root, parent, index, edit, Number(req.body.count), req.body.auto === "true", reference);
  if (settings) Object.assign(job, settings);
  work(job, "edit");
  res.json({ id: job.id });
});
app.post("/api/:id/:mode/:i", express.urlencoded({extended:false}), (req, res) => {
  const { id, mode, i } = req.params,
    j = jobs.get(id);
  if (mode === "cancel" && active?.id === id) {
    active.ctl.abort();
    return res.json({ id });
  }
  if (active || !j || !["redo", "flow"].includes(mode) || !j.items[+i])
    return res.status(409).send("Proses tidak tersedia.");
  if (mode === "flow" && req.body?.motion) {
    const settings = resolveFlowSettings(req.body, j);
    work(j, mode, +i, j.items[+i].framing, j.identity, settings);
    return res.json({ id });
  }
  if (mode === "redo" && j.edit) {
    const retry = makeEditJob(root, j, +i, j.edit, 1, j.auto, null, true);
    work(retry, "edit");
    return res.json({ id: retry.id });
  }
  const framing = mode === "redo" ? readFraming(req.query) : j.items[+i].framing;
  if (mode === "redo" && !framing) return res.status(400).send("Periksa pengaturan tampilan model.");
  work(j, mode, +i, framing, identityOptions(req.query));
  res.json({ id });
});
app.use((e, req, res, next) => res.status(400).send(e.message));
const open = () =>
  require("child_process").execFile(
    "cmd.exe",
    ["/c", "start", "", "http://" + host],
    { windowsHide: true },
  );
app
  .listen(Number(process.env.RUPA_PORT || 3211), "127.0.0.1", () => {
    console.log("Rupa Studio   http://" + host);
    if (process.argv.includes("--open")) open();
  })
  .on("error", async (e) => {
    if (
      e.code === "EADDRINUSE" &&
      Array.isArray(
        (await (await fetch("http://" + host + "/api/status")).json()).history,
      )
    ) {
      open();
      process.exit(0);
    }
    throw e;
  });
