const express = require("express");
const run = require("../bridge");
const config = require("./settings");
const router = express.Router();
router.use(express.json({ limit: "16kb" }));
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/", async (req, res) => {
  let models = [],
    warning = "";
  try {
    models = await run.models();
  } catch (e) {
    warning = e.message;
  }
  res.json({
    settings: config.current,
    defaults: config.defaults,
    models,
    warning,
  });
});
router.get("/times", (req, res) => res.json(config.times));
router.post("/", async (req, res) => {
  config.save(req.body, await run.models());
  run.reset();
  res.json(config.current);
});
let testing = false;
router.post("/test", async (req, res) => {
  if (testing) return res.status(409).send("Tes masih berjalan.");
  testing = true;
  let start = Date.now();
  try {
    if (req.body?.connection) await run.readQuota();
    else {
      const { model, effort } = req.body || {};
      if (
        !(await run.models()).some(
          (m) => m.model === model && m.efforts.includes(effort),
        )
      )
        return res.status(400).send("Model tidak tersedia.");
      start = Date.now();
      await run(
        "Tulis satu caption bahasa Indonesia maksimal 20 kata tentang tas kanvas. Tanpa hashtag.",
        [],
        false,
        AbortSignal.timeout(90000),
        "test",
        { model, effort },
      );
    }
    res.json({ ms: Date.now() - start });
  } finally {
    testing = false;
  }
});
module.exports = router;
