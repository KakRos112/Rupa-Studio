const fs = require("node:fs");
const path = require("node:path");
const root = process.env.RUPA_DATA || path.resolve(__dirname, "../data");
const file = path.join(root, "ai-settings.json");
const log = path.join(root, "ai-times.json");
const model = process.env.RUPA_MODEL || "gpt-6-sol";
const defaults = {
  image: { model, effort: "medium" },
  flow: { model, effort: "low" },
  caption: { model, effort: "low" },
  captionPrompt:
    "Tulis caption affiliate berbahasa Indonesia yang santai, natural, singkat (20–45 kata), dan spesifik pada produk. Variasikan cara membuka caption, pilihan kosakata, susunan kalimat, dan ajakan bertindak. Gunakan sudut pandang yang berbeda, misalnya detail desain, inspirasi outfit, kesempatan pemakaian, atau pertanyaan yang relevan. Hindari pembuka generik seperti 'Lagi cari...' serta pola kalimat yang sama. Gunakan emoji seperlunya.",
  skipHooks: true,
  skipMcp: true,
  keepAlive: true,
  resize: true,
  statistics: true,
  parallel: false,
};
const read = (name, fallback) =>
  fs.existsSync(name) ? JSON.parse(fs.readFileSync(name, "utf8")) : fallback;
function write(name, data) {
  fs.writeFileSync(name + ".tmp", JSON.stringify(data, null, 2));
  fs.renameSync(name + ".tmp", name);
}
let current = { ...defaults, ...read(file, {}) };
let times = read(log, []);
function save(next, models) {
  const value = {};
  for (const [key, option] of Object.entries(defaults)) {
    if (typeof option === "boolean") {
      if (typeof next?.[key] !== "boolean") throw Error("Opsi tidak valid.");
      value[key] = next[key];
    } else if (key === "captionPrompt") {
      const prompt = next?.captionPrompt ?? current.captionPrompt;
      if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 5000)
        throw Error("Isi instruksi caption maksimal 5.000 karakter.");
      value[key] = prompt.trim();
    } else {
      const choice = next?.[key];
      const available = models.find((m) => m.model === choice?.model);
      if (!available?.efforts.includes(choice?.effort))
        throw Error("Pilih model dan tingkat penalaran yang tersedia.");
      value[key] = { model: choice.model, effort: choice.effort };
    }
  }
  write(file, value);
  current = value;
}
function record(entry) {
  if (!current.statistics) return;
  times = [entry, ...times].slice(0, 50);
  try {
    write(log, times);
  } catch (e) {
    console.warn("Statistik gagal disimpan", e.message);
  }
}
module.exports = {
  defaults,
  get current() {
    return current;
  },
  get times() {
    return times;
  },
  save,
  record,
};
