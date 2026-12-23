import { prompts } from "./api.js";

const byId = (id) => document.getElementById(id);
const dialog = byId("promptDialog");
const search = byId("searchPrompts");
const date = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});
let entries = [];
let selected = null;
let editingId = null;
let requestId = 0;
let noticeTimer;
let copyTimer;

function notify(message) {
  const notice = byId("savedNotice");
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => (notice.hidden = true), 3000);
}

function showEntry(entry) {
  const video = byId("savedVideo");
  video.pause();
  video.hidden = !entry?.pose;
  if (entry?.pose) video.src = "/api/poses/" + entry.id + "/video";
  else video.removeAttribute("src");
  selected = entry;
  byId("savedPreview").hidden = !entry;
  byId("libraryEmpty").hidden = !!entry;
  if (!entry) return;
  for (const row of byId("savedList").children) {
    row.setAttribute(
      "aria-pressed",
      String(row.dataset.id === String(entry.id)),
    );
  }
  byId("savedTitle").textContent = entry.title;
  byId("savedText").textContent = entry.body;
  byId("savedText").scrollTop = 0;
  byId("copySaved").lastElementChild.textContent = "Salin";
}

function renderList(preferred = selected?.id) {
  const query = search.value.trim().toLowerCase();
  const filtered = entries.filter(
    ({ title, body }) =>
      title.toLowerCase().includes(query) || body.toLowerCase().includes(query),
  );
  byId("savedCount").textContent = query
    ? filtered.length + " dari " + entries.length
    : entries.length;
  const list = byId("savedList");
  list.replaceChildren();
  for (const entry of filtered) {
    const button = document.createElement("button");
    button.dataset.id = entry.id;
    const title = document.createElement("strong");
    title.textContent = entry.title;
    const time = document.createElement("small");
    time.textContent = (entry.pose ? "Clone Pose · " : "") + date.format(entry.updated);
    button.append(title, time);
    button.onclick = () => showEntry(entry);
    list.append(button);
  }
  byId("emptyHeading").textContent = query
    ? "Prompt tidak ditemukan"
    : "Belum ada prompt tersimpan";
  byId("emptyHelp").textContent = query
    ? "Coba kata kunci lain."
    : "Klik Tambah prompt atau simpan hasil Flow dari Studio.";
  showEntry(filtered.find((entry) => entry.id === preferred) ?? filtered[0]);
}

async function navigate(event) {
  const current = ++requestId;
  if (event.detail !== "library") return;
  try {
    const result = await prompts.list();
    if (current !== requestId) return;
    entries = result;
    renderList();
  } catch (error) {
    if (current === requestId) notify(error.message);
  }
}

function openEditor({ id = null, title = "", body = "" } = {}) {
  editingId = id;
  byId("editorHeading").textContent = id
    ? "Edit prompt"
    : body
      ? "Simpan prompt Flow"
      : "Tambah prompt";
  byId("promptName").value = title;
  byId("promptBody").value = body;
  byId("editorError").textContent = "";
  dialog.showModal();
  byId("promptName").select();
}

byId("promptEditor").onsubmit = async (event) => {
  event.preventDefault();
  const data = {
    title: byId("promptName").value.trim(),
    body: byId("promptBody").value.trim(),
  };
  if (!data.title || !data.body) {
    byId("editorError").textContent = "Judul dan isi prompt harus diisi.";
    return;
  }
  const commit = byId("commitPrompt");
  if (commit.disabled) return;
  commit.disabled = byId("cancelEdit").disabled = true;
  try {
    const result = editingId
      ? await prompts.edit(editingId, data)
      : await prompts.create(data);
    ++requestId;
    entries = [result, ...entries.filter((entry) => entry.id !== result.id)];
    search.value = "";
    renderList(result.id);
    byId("savedList").scrollTop = 0;
    dialog.close();
    notify(
      editingId
        ? "Perubahan tersimpan"
        : "Prompt ditambahkan ke Prompt tersimpan",
    );
  } catch (error) {
    byId("editorError").textContent = error.message;
  } finally {
    commit.disabled = byId("cancelEdit").disabled = false;
  }
};

byId("deleteSaved").onclick = async () => {
  const entry = selected;
  if (!entry || !confirm("Hapus “" + entry.title + "” dari Prompt tersimpan?"))
    return;
  try {
    await prompts.remove(entry.id);
    ++requestId;
    entries = entries.filter((item) => item.id !== entry.id);
    renderList();
    notify("Prompt dihapus dari koleksi");
  } catch (error) {
    notify(error.message);
  }
};

byId("copySaved").onclick = async () => {
  const label = byId("copySaved").lastElementChild;
  try {
    await navigator.clipboard.writeText(selected.body);
    clearTimeout(copyTimer);
    label.textContent = "Tersalin";
    copyTimer = setTimeout(() => (label.textContent = "Salin"), 1600);
  } catch {
    window.getSelection().selectAllChildren(byId("savedText"));
    notify("Tekan Ctrl+C untuk menyalin prompt");
  }
};

byId("saveFlow").onclick = () =>
  openEditor({
    title:
      "Flow " + byId("seconds").textContent + " · " + date.format(Date.now()),
    body: byId("prompt").textContent,
  });
byId("addPrompt").onclick = () => openEditor();
byId("editSaved").onclick = () => openEditor(selected);
byId("cancelEdit").onclick = () => dialog.close();
dialog.oncancel = (event) => {
  if (byId("commitPrompt").disabled) event.preventDefault();
};
search.oninput = () => renderList();
document.addEventListener("studio-page", navigate);
