import { prompts } from "./prompts/api.js";
const get = (id) => document.getElementById(id);
const motion = get("motion"),
  choice = get("poseChoice"),
  form = get("poseForm");
const status = get("poseStatus");
let styles = [],
  selected,
  timer,
  localUrl,
  version = 0;
const url = (id) => "/api/poses/" + id + "/video";
const duration = get("poseDuration");
for (const n of [8, 10, 11, 12, 13, 14, 15])
  duration.add(new Option(n + " detik", n, n === 10, n === 10));

const model = get("poseModel");
const effort = get("poseEffort");
const modelNotice = get("poseModelNotice");
const preferenceKey = "rupa-pose-model";
let available = [];
let loadingModels = false;
let analyzing = false;

function updateEfforts(preferred) {
  const options = available.find(item => item.model === model.value)?.efforts || [];
  get("poseEffortField").hidden = !options.length;
  effort.replaceChildren(...options.map(value => new Option(value, value)));
  if (options.includes(preferred)) effort.value = preferred;
  else if (options.includes("medium")) effort.value = "medium";
}

function saveModel() {
  localStorage.setItem(preferenceKey, JSON.stringify({model:model.value, effort:effort.value}));
  modelNotice.hidden = true;
}
model.onchange = () => {
  updateEfforts(effort.value);
  saveModel();
};
effort.onchange = saveModel;

async function loadModels() {
  if (loadingModels) return;
  loadingModels = true;
  busy(analyzing);
  try {
    const response = await fetch("/api/ai", {cache:"no-store"});
    const {models, settings, warning} = await response.json();
    if (!models?.length) throw Error(warning || "Daftar model belum tersedia.");
    available = models;
    const saved = JSON.parse(localStorage.getItem(preferenceKey) || "null");
    const preferred = saved?.model ?? ["gpt-6.3-astra","gpt-6-astra"].find(id => models.some(m => m.model === id)) ?? "";
    model.replaceChildren(
      new Option("Ikuti Flow · " + settings.flow.model + " (" + settings.flow.effort + ")", ""),
      ...models.map(item => new Option(item.model, item.model))
    );
    const missing = preferred && !models.some(item => item.model === preferred);
    model.value = missing ? "" : preferred;
    updateEfforts(saved?.effort);
    modelNotice.hidden = !missing;
    if (missing) modelNotice.textContent = "Model sebelumnya tidak tersedia. Periksa pilihan sebelum analisis.";
  } catch (error) {
    modelNotice.hidden = false;
    modelNotice.textContent = error.message;
  } finally {
    loadingModels = false;
    busy(analyzing);
  }
}

function preview() {
  const enabled = motion.value === "clone";
  get("posePicker").hidden = !enabled;
  choice.required = enabled;
  choice.disabled = !enabled;
  const video = get("poseSample");
  video.hidden = !enabled || !choice.value;
  if (video.hidden) video.pause();
  else if (video.getAttribute("src") !== url(choice.value))
    video.src = url(choice.value);
}
function remember() {
  localStorage.setItem("rupa-pose", choice.value);
  preview();
}
motion.addEventListener("change", preview);
choice.addEventListener("change", remember);
get("settings").addEventListener("reset", () => setTimeout(remember));
get("settings").addEventListener(
  "submit",
  (e) => {
    if (motion.value === "clone" && !choice.value) {
      e.preventDefault();
      e.stopImmediatePropagation();
      alert("Buat atau pilih gaya Clone Pose terlebih dahulu.");
    }
  },
  true,
);

function metrics(info) {
  const { sound, cuts } = info;
  const lines = [
    ...(info.model ? [info.model + " · " + info.effort] : []),
    info.duration + " detik · " + info.frames + " frame",
    cuts.length + " kandidat cut · " + info.sampled.length + " rentang pose",
    info.stride === 1 ? "Semua frame disertakan untuk AI" : "AI menerima 1 dari setiap " + info.stride + " frame dan detail pose",
  ];
  if (!sound.audio) lines.push("Video tanpa audio");
  else if (!sound.bpm) lines.push("Ketukan belum terbaca dengan jelas");
  else {
    lines.push("Perkiraan tempo " + sound.bpm + " BPM");
    if (cuts.length)
      lines.push(
        sound.aligned + " dari " + cuts.length + " cut dekat ketukan (±80 ms)",
      );
  }
  const box = get("poseStats");
  box.replaceChildren();
  for (const text of lines) {
    const p = document.createElement("p");
    p.textContent = text;
    box.append(p);
  }
  if (cuts.length) {
    const details = document.createElement("details"),
      summary = document.createElement("summary");
    summary.textContent = "Waktu cut";
    details.append(summary);
    cuts.forEach((t, i) => {
      const b = document.createElement("button");
      b.textContent =
        t.toFixed(2) +
        " d" +
        (sound.deltas ? " · " + sound.deltas[i] + " ms dari beat" : "");
      b.onclick = () => {
        get("poseVideo").currentTime = t;
      };
      details.append(b);
    });
    box.append(details);
  }
}
async function show(entry) {
  selected = entry;
  get("poseEmpty").hidden = !!entry;
  get("poseDetail").hidden = !entry;
  const video = get("poseVideo");
  if (!entry) {
    video.pause();
    return;
  }
  for (const b of get("poseList").children)
    b.setAttribute("aria-pressed", String(b.dataset.id === String(entry.id)));
  get("poseTitle").textContent = entry.title;
  get("poseText").textContent = entry.body;
  get("poseText").scrollTop = 0;
  if (video.getAttribute("src") !== url(entry.id)) video.src = url(entry.id);
  get("poseStats").textContent = "Memuat analisis…";
  try {
    const info = await (
      await fetch("/api/poses/" + entry.id + "/analysis")
    ).json();
    if (selected === entry) metrics(info);
  } catch {
    if (selected === entry)
      get("poseStats").textContent = "Data analisis belum tersedia.";
  }
}
async function load(preferred) {
  const current = ++version;
  try {
    const all = await prompts.list();
    if (current !== version) return;
    styles = all.filter((e) => e.pose);
    const saved = choice.value || localStorage.getItem("rupa-pose");
    choice.replaceChildren(
      new Option(styles.length ? "Pilih gaya" : "Buat gaya di Clone Pose", ""),
    );
    const list = get("poseList");
    list.replaceChildren();
    if (!styles.length) list.textContent = "Belum ada video.";
    for (const entry of styles) {
      choice.add(new Option(entry.title, entry.id));
      const b = document.createElement("button");
      b.dataset.id = entry.id;
      b.textContent = entry.title;
      b.onclick = () => show(entry);
      list.append(b);
    }
    choice.value = saved || "";
    if (choice.selectedIndex < 0) choice.selectedIndex = 0;
    preview();
    if (!get("clonePose").hidden)
      show(
        styles.find((e) => e.id === (preferred || selected?.id)) || styles[0],
      );
  } catch (e) {
    status.textContent = e.message;
  }
}
get("usePose").onclick = () => {
  choice.value = selected.id;
  motion.value = "clone";
  remember();
  motion.dispatchEvent(new Event("change", { bubbles: true }));
  location.hash = "studio";
  requestAnimationFrame(() => choice.scrollIntoView({ block: "center" }));
};
get("poseCopy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(selected.body);
    get("poseCopy").textContent = "Tersalin";
    setTimeout(() => (get("poseCopy").textContent = "Salin"), 1600);
  } catch {
    window.getSelection().selectAllChildren(get("poseText"));
  }
};
get("poseFile").onchange = (e) => {
  const file = e.target.files[0];
  if (localUrl) URL.revokeObjectURL(localUrl);
  get("poseLocal").hidden = !file;
  get("poseFilename").textContent = file?.name || "Pilih atau seret video";
  if (!file) return;
  localUrl = URL.createObjectURL(file);
  get("poseLocal").src = localUrl;
  get("poseName").value = file.name.replace(/\.[^.]+$/, "").slice(0, 120);
};
async function request(route, body) {
  const r = await fetch(
    "/api/poses" + route,
    body
      ? { method: "POST", headers: { "X-Rupa": "1" }, body }
      : { cache: "no-store" },
  );
  if (!r.ok) throw Error((await r.text()).slice(0, 220));
  return r.json();
}
function busy(value) {
  analyzing = value;
  for (const el of form.elements) el.disabled = value && el.id !== "poseCancel";
  if (loadingModels) model.disabled = effort.disabled = get("poseAnalyze").disabled = true;
  get("poseCancel").hidden = !value;
}
async function poll(started = false) {
  clearTimeout(timer);
  try {
    const state = await request("/status");
    busy(state.busy);
    if (state.busy) {
      status.textContent =
        state.stage +
        " · " +
        Math.floor((Date.now() - state.started) / 1000) +
        " d";
      timer = setTimeout(() => poll(true), 1200);
    } else if (started) {
      status.textContent =
        state.error || "Gaya tersimpan di Clone Pose dan Prompt tersimpan.";
      await load(state.id);
      if (state.id) {
        get("poseLocal").pause();
        get("poseLocal").removeAttribute("src");
        get("poseLocal").hidden = true;
        URL.revokeObjectURL(localUrl);
        get("poseFile").value = "";
        get("poseFilename").textContent = "Pilih atau seret video";
        get("poseName").value = "";
      }
      document.dispatchEvent(new Event("quota-refresh"));
      if (!get("library").hidden)
        document.dispatchEvent(
          new CustomEvent("studio-page", { detail: "library" }),
        );
    }
  } catch (e) {
    busy(false);
    status.textContent = e.message;
  }
}
form.onsubmit = async (e) => {
  e.preventDefault();
  if (get("poseFile").files[0].size > 250 * 1024 * 1024) {
    status.textContent = "Ukuran maksimal 250 MB.";
    return;
  }
  const body = new FormData(form);
  busy(true);
  get("poseCancel").hidden = true;
  status.textContent = "Menyalin video…";
  try {
    await request("/", body);
    await poll(true);
  } catch (error) {
    busy(false);
    status.textContent = error.message;
  }
};
get("poseCancel").onclick = () =>
  request("/cancel", "1").catch((e) => (status.textContent = e.message));
document.addEventListener("studio-page", (e) => {
  for (const video of document.querySelectorAll("video"))
    if (video.closest("[hidden]")) video.pause();
  if (["clonePose", "studio"].includes(e.detail)) load();
  if (e.detail === "clonePose") {
    loadModels();
    poll();
  }
});
preview();
