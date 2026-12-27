const get = (id) => document.getElementById(id);
const tasks = { image: "Gambar", flow: "Prompt Flow", caption: "Caption" };
const options = {
  skipHooks: [
    "Lewati skrip startup",
    "Nonaktifkan hook Codex khusus di Rupa Studio.",
  ],
  skipMcp: [
    "Lewati MCP tambahan",
    "Tanpa alat pemrograman dan konektor aplikasi.",
  ],
  keepAlive: [
    "Pakai ulang proses Codex",
    "Sesi tetap terpisah. Proses idle ditutup setelah 5 menit, atau sekitar 1,5 menit setelah semua tab Studio ditutup.",
  ],
  resize: [
    "Ringankan foto untuk Flow",
    "Salinan sementara hingga 1280 px. Foto asli tetap utuh.",
  ],
  parallel: [
    "Dua gambar sekaligus",
    "Dapat meningkatkan penggunaan RAM dan kuota per menit.",
  ],
  statistics: [
    "Simpan statistik waktu",
    "Hanya waktu, fitur, status, dan model di komputer ini.",
  ],
};
let data;
async function api(path = "", body) {
  const res = await fetch(
    "/api/ai" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Rupa": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error((await res.text()).slice(0, 200));
  return res.json();
}
function message(text) {
  get("aiMessage").textContent = text;
}
function add(parent, tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
function select(parent, id, label, values, current) {
  const field = add(parent, "select");
  field.id = id;
  field.setAttribute("aria-label", label);
  field.replaceChildren(...values.map((x) => new Option(x, x)));
  if (values.includes(current)) field.value = current;
  return field;
}
function render(settings) {
  get("captionPromptSetting").value = settings.captionPrompt;
  const models = get("aiModels");
  models.replaceChildren();
  const heading = add(models, "div");
  for (const label of ["Fitur", "Model", "Penalaran"])
    add(heading, "small", label);
  for (const [key, label] of Object.entries(tasks)) {
    const row = add(models, "div");
    add(row, "strong", label);
    const choice = settings[key];
    const names = data.models.map((m) => m.model);
    if (!names.includes(choice.model)) names.unshift(choice.model);
    const model = select(
      row,
      key + "Model",
      "Model " + label,
      names,
      choice.model,
    );
    function efforts() {
      const list = data.models.find((m) => m.model === model.value)
        ?.efforts || [choice.effort];
      const current = get(key + "Effort");
      const value = current?.value || choice.effort;
      current?.remove();
      select(row, key + "Effort", "Penalaran " + label, list, value);
    }
    model.onchange = efforts;
    efforts();
  }
  get("aiOptions").replaceChildren();
  for (const [key, [label, hint]] of Object.entries(options)) {
    const row = add(get("aiOptions"), "label");
    const box = add(row, "span", label);
    add(box, "small", hint);
    const input = add(row, "input");
    input.id = "ai-" + key;
    input.type = "checkbox";
    input.checked = settings[key];
  }
  get("aiSave").disabled = get("aiBenchmark").disabled = !data.models.length;
}
function read() {
  const out = {};
  for (const key of Object.keys(tasks))
    out[key] = {
      model: get(key + "Model").value,
      effort: get(key + "Effort").value,
    };
  for (const key of Object.keys(options)) out[key] = get("ai-" + key).checked;
  out.captionPrompt = get("captionPromptSetting").value;
  return out;
}
get("captionPromptReset").onclick = () => {
  if (data) get("captionPromptSetting").value = data.defaults.captionPrompt;
};
const seconds = (ms) =>
  ms == null ? "—" : (ms / 1000).toFixed(2).replace(".", ",");
async function times() {
  const entries = await api("/times");
  const body = get("aiTimes");
  body.replaceChildren();
  if (!entries.length)
    add(add(body, "tr"), "td", "Belum ada permintaan.").colSpan = 8;
  for (const item of entries) {
    const row = add(body, "tr");
    const first = Math.min(
      item.firstText ?? Infinity,
      item.imageStart ?? Infinity,
    );
    for (const text of [
      new Date(item.started).toLocaleString("id-ID"),
      tasks[item.task] || (item.task === "pose" ? "Clone Pose" : "Tes caption"),
      item.model,
      item.effort,
      seconds(item.prepare),
      seconds(item.setup),
      seconds(isFinite(first) ? first : null),
      seconds(item.total) + (item.ok ? "" : " · gagal"),
    ])
      add(row, "td", text);
  }
}
async function load() {
  message("Memuat model…");
  try {
    data = await api();
    render(data.settings);
    message(data.warning || "Pengaturan ini hanya berlaku untuk Rupa Studio.");
    await times();
  } catch (e) {
    message(e.message);
  }
}
document.addEventListener("studio-page", (event) => {
  if (event.detail === "aiSettings") load();
});
function action(id, fn) {
  const btn = get(id);
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      message(e.message);
    } finally {
      btn.disabled = false;
    }
  };
}
action("aiReset", () => {
  if (data) {
    render(data.defaults);
    message("Klik Simpan untuk menerapkan setelan awal.");
  }
});
action("aiRefresh", times);
action("aiSave", async () => {
  message("Menyimpan…");
  data.settings = await api("", read());
  message("Pengaturan tersimpan untuk permintaan berikutnya.");
});
for (const id of ["aiCheck", "aiBenchmark"])
  action(id, async () => {
    const check = id === "aiCheck";
    message(check ? "Memeriksa koneksi…" : "Menguji caption…");
    const result = await api(
      "/test",
      check ? { connection: true } : read().caption,
    );
    message(
      (check ? "Codex terhubung" : "Tes caption selesai") +
        " dalam " +
        seconds(result.ms) +
        " detik.",
    );
    if (!check) {
      document.dispatchEvent(new Event("quota-refresh"));
      await times();
    } else if (!data?.models.length) await load();
  });
