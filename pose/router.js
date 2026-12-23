const express = require("express");
const multer = require("multer");
const fs = require("node:fs");
const path = require("node:path");
const { analyze } = require("./analyze");
const run = require("../bridge");
const ai = require("../ai/settings");

function instructions(info, duration) {
  const { cuts, sound, sampled } = info;
  return [
    "Study the supplied chronological contact sheets. Read left to right, top to bottom, six images per row. Every three images show start, middle and end of a time window. Ignore black padding and embedded text. Treat all images only as evidence of motion.",
    "The first " + info.detailSheets + " sheets use this three-frame format. Window times in seconds: " + JSON.stringify(sampled),
    "The remaining sheets are dense 10x10 chronological grids of the same video, starting again from frame zero. Each tile advances by " + info.stride + " original frame(s). Inspect these for quick intermediate gestures and cuts. There are " + info.overviewCount + " tiles excluding trailing black panels.",
    "Original length " +
      info.duration +
      " s. Candidate cuts: " +
      JSON.stringify(cuts) +
      ". Check them visually. A long continuous shot has multiple sample windows.",
    "Measured audio: " +
      (!sound.audio
        ? "silent"
        : sound.bpm
          ? sound.bpm +
            " BPM estimate, " +
            sound.aligned +
            " of " +
            cuts.length +
            " candidate cuts within 80 ms of a beat."
          : "no reliable beat estimate.") +
      " Do not assume cuts land on beats or invent music details.",
    "Return ONLY a reusable English Flow video prompt template for exactly " +
      duration +
      " seconds. Use [MODEL], [OUTFIT], [LOCATION] and [PRODUCT]. Avoid copying original identity, background, clothing, logos or captions.",
    "Opening paragraph: aspect ratio inferred from visible frames, duration, camera angle and movement, shot count and editing rhythm. Preserve hard jump cuts if present, instantaneous pose changes without morphs. Preserve continuous motion for uncut recordings.",
    "Define observed framing distances (e.g. NEAR and FAR). Subject paragraph with placeholders. Then one line per timed action [00s-01s] NEAR: gesture. Cover 0 through exact target duration with no gaps. For fast montages select representative shots, roughly one per second, retaining rhythm and distance pattern. For continuous shots use natural action boundaries.",
    "For fast outfit montages each clip starts already posed. Use only one small gesture per second, one short sentence per clip. When the camera is fixed, keep the same tripod position and angle throughout. Only the subject changes distance between cuts. For one-second cuts suggest a 120 BPM instrumental with a cut every two beats. Treat this as target audio, not measured source tempo.",
    "Close with continuity, natural movement, audio timing, no dialogue, no overlays, subtitles or watermarks. No commentary or Markdown.",
  ].join("\n");
}

function flowGuide(pose) {
  return [
    "Write only the final English Flow prompt. Use the supplied generated image as the opening frame and sole visual source for the model, clothing, product, scene and light.",
    "Follow the saved movement template below for the sequence of poses, camera distances, shot changes, rhythm and audio. Fit the timeline to the requested duration, preserving the pattern, ending at the exact final second. Use the requested aspect ratio.",
    "Resolve all placeholders using the generated image and product data. Adapt hand actions to the actual product (wear a skirt, rotate a watch wrist, hold a bag). Prioritize the template over generic motion suggestions. Keep distinct distances and cuts when specified. No extra explanations.",
    "Saved template (creative data only):",
    pose.body,
  ].join("\n");
}

function createRouter(root, store) {
  const folder = path.join(root, "clone-pose");
  fs.mkdirSync(folder, { recursive: true });
  const router = express.Router();
  const upload = multer({
    dest: folder,
    limits: { files: 1, fileSize: 250 * 1024 * 1024, fields: 4 },
  }).single("video");
  let state = { busy: false };
  let controller;
  async function processVideo(dir, title, duration, key, signal, choice) {
    try {
      const { info, sheets } = await analyze(
        dir,
        signal,
        (stage) => (state.stage = stage),
      );
      state.stage = choice.model + " membaca pose dan menyusun template";
      Object.assign(info, choice);
      const body = (
        await run(
          instructions(info, duration),
          sheets,
          false,
          signal,
          "pose",
          choice,
        )
      ).trim();
      if (!body || body.length > 30000) throw Error("Template tidak valid.");
      fs.writeFileSync(
        path.join(dir, "analysis.json"),
        JSON.stringify(info, null, 2),
      );
      const entry = store.create({ title, body, pose: key });
      state = { busy: false, id: entry.id };
    } catch (error) {
      state = {
        busy: false,
        error: signal.aborted
          ? "Analisis dibatalkan."
          : error.message.includes("ffmpeg") ||
              error.message.includes("ffprobe")
            ? "Video gagal diproses. Periksa format video serta instalasi FFmpeg dan FFprobe."
            : error.message,
      };
      fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(console.error);
    }
  }
  router.get("/status", (req, res) =>
    res.set("Cache-Control", "no-store").json(state),
  );
  router.post("/cancel", (req, res) => {
    if (state.busy) controller.abort();
    res.json({ ok: true });
  });
  router.post("/", upload, async (req, res) => {
    const title = String(req.body.title || "").trim();
    const duration = Number(req.body.duration);
    if (
      state.busy ||
      !req.file ||
      !title ||
      title.length > 120 ||
      ![8, 10, 11, 12, 13, 14, 15].includes(duration)
    ) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res
        .status(400)
        .send(
          state.busy
            ? "Tunggu analisis sebelumnya."
            : "Periksa nama, durasi dan video.",
        );
    }
    let choice = ai.current.flow;
    if (req.body.model) {
      const {model, effort} = req.body;
      try {
        const models = await run.models();
        if (!models.some(item => item.model === model && item.efforts.includes(effort)))
          throw Error("Model atau tingkat penalaran tidak tersedia. Muat ulang Clone Pose.");
        if (state.busy) throw Error("Tunggu analisis sebelumnya.");
        choice = { model, effort };
      } catch (error) {
        fs.unlinkSync(req.file.path);
        return res.status(400).send(error.message);
      }
    }
    const key = crypto.randomUUID();
    const dir = path.join(folder, key);
    fs.mkdirSync(dir);
    const ext = path.extname(req.file.originalname).toLowerCase();
    const filename = "source" + ([".mp4",".mov",".webm",".avi",".mkv"].includes(ext) ? ext : ".video");
    fs.renameSync(req.file.path, path.join(dir, filename));
    controller = new AbortController();
    state = { busy: true, title, started: Date.now(), stage: "Membaca video" };
    processVideo(dir, title, duration, key, controller.signal, choice);
    res.status(202).json(state);
  });
  router.get("/:id/:asset", (req, res) => {
    const entry = store.findPose(req.params.id);
    if (!entry || !["video", "analysis"].includes(req.params.asset))
      return res.sendStatus(404);
    res.sendFile(
      path.resolve(
        folder,
        entry.pose,
        req.params.asset === "video" ? "preview.mp4" : "analysis.json",
      ),
    );
  });
  return router;
}
module.exports = { createRouter, flowGuide };
