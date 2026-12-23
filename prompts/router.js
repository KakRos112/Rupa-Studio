const express = require("express");
const createPromptStore = require("./store");

function validate(req, res, next) {
  const { title, body } = req.body || {};
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 120 ||
    typeof body !== "string" ||
    !body.trim() ||
    body.length > 30000
  ) {
    return res
      .status(400)
      .send(
        "Isi judul dan prompt. Maksimal 120 karakter untuk judul dan 30.000 untuk isi.",
      );
  }
  req.body = { title: title.trim(), body: body.trim() };
  next();
}

module.exports = function promptRouter(directory, store = createPromptStore(directory)) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET" && req.get("X-Rupa") !== "1")
      return res.sendStatus(403);
    next();
  });
  router.use(express.json({ limit: "256kb" }));
  router.param("id", (req, res, next, id) => {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
      return res.sendStatus(400);
    next();
  });
  router.get("/", (req, res) => res.json(store.list()));
  router.post("/", validate, (req, res) =>
    res.status(201).json(store.create(req.body)),
  );
  router.put("/:id", validate, (req, res) => {
    const prompt = store.edit(req.params.id, req.body);
    if (!prompt) return res.status(404).send("Prompt sudah dihapus.");
    res.json(prompt);
  });
  router.delete("/:id", (req, res) => {
    if (!store.remove(req.params.id))
      return res.status(404).send("Prompt sudah dihapus.");
    res.sendStatus(204);
  });
  return router;
};
