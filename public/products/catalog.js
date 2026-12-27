import { products } from "./api.js";
import { setupVideos, videoCell } from "./videos.js";
import { setupLabels, showLabel, openLabel } from "./labels.js";
import { setupPosting, postCell, openSender, matchesPosting } from "./posting.js";

const get = (id) => document.getElementById(id);
const selected = new Set(),
  generating = new Set();
const list = get("productRows"),
  selectAll = get("selectProducts"),
  search = get("productSearch"),
  videoFilter = get("videoFilter"),
  postFilter = get("postFilter");
let rows = [],
  visible = [],
  pendingDelete = [],
  editing,
  version = 0;
let batchStatus = null,
  batchTimer,
  startingBatch = false,
  dismissedBatch;
const isGenerating = (id) =>
  generating.has(id) || Boolean(batchStatus?.pending?.includes(id));

function notify(message) {
  const toast = get("savedNotice");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => (toast.hidden = true), 3400);
}
function node(parent, tag, text) {
  const child = document.createElement(tag);
  if (text !== undefined) child.textContent = text;
  parent.append(child);
  return child;
}
function button(parent, label, icon, handler, compact = false) {
  const b = node(parent, "button");
  b.title = label;
  b.setAttribute("aria-label", label);
  node(b, "i").style.setProperty("--icon", "url(/icons/" + icon + ".svg)");
  if (!compact) node(b, "span", label);
  b.onclick = handler;
  return b;
}
function copyButton(parent, value, label) {
  button(
    parent,
    label,
    "copy",
    async () => {
      try {
        await navigator.clipboard.writeText(value);
        notify("Tersalin");
      } catch {
        notify("Izinkan akses clipboard untuk menyalin.");
      }
    },
    true,
  );
}
function selection() {
  const n = selected.size;
  selectAll.disabled = !visible.length;
  selectAll.checked = n > 0 && n === visible.length;
  selectAll.indeterminate = n > 0 && n < visible.length;
  get("sendAutofill").disabled = !n;
  get("sendAutofill").lastElementChild.textContent =
    "Tambahkan ke FB Autofill" + (n ? " (" + n + ")" : "");
  get("deleteSelection").disabled = !n;
  get("deleteSelection").lastElementChild.textContent = n
    ? "Hapus pilihan (" + n + ")"
    : "Hapus pilihan";
  get("batchCaption").disabled =
    !n || startingBatch || Boolean(batchStatus?.running);
  get("batchCaption").lastElementChild.textContent = n
    ? "Buat caption (" + n + ")"
    : "Buat caption";
  get("exportProducts").disabled = !visible.length;
  get("exportProducts").title = n
    ? "Ekspor baris terpilih"
    : "Ekspor semua hasil yang tampil";
  for (const checkbox of list.querySelectorAll("input")) {
    checkbox.checked = selected.has(checkbox.value);
    checkbox.closest("tr").classList.toggle("selected", checkbox.checked);
  }
}
function photoCell(tr, urls, title, generated = false) {
  const photos = node(node(tr, "td"), "div");
  photos.className = generated ? "product-photos generated" : "product-photos";
  if (!urls.length) node(photos, "small", "Belum ada");
  urls.forEach((url, i) => {
    const tile = node(photos, "button");
    const img = node(tile, "img");
    img.loading = "lazy";
    img.alt = (generated ? "Hasil " : "Foto ") + (i + 1) + " · " + title;
    img.src = url;
    tile.onclick = () => {
      get("largePhoto").src = img.src;
      get("largePhoto").alt = img.alt;
      get("photoPreview").showModal();
    };
  });
}
/** The whole cell acts as the checkbox, which is small on its own. */
function widenCheck(cell, checkbox) {
  cell.classList.add("check-area");
  cell.addEventListener("click", (event) => {
    if (event.target !== checkbox) checkbox.click();
  });
}
function renderRow(item, index) {
  const tr = node(list, "tr");
  const check = node(node(tr, "td"), "input");
  check.type = "checkbox";
  check.value = item.id;
  check.setAttribute("aria-label", "Pilih " + item.title);
  check.onchange = () => {
    if (check.checked) selected.add(item.id);
    else selected.delete(item.id);
    selection();
  };
  widenCheck(check.parentElement, check);
  widenCheck(node(tr, "td", index + 1), check);
  const name = node(tr, "td", item.title);
  name.className = "product-name";
  const code = node(name, "div");
  code.className = "product-code";
  node(code, "span", item.code);
  copyButton(code, item.code, "Salin kode " + item.code);
  showLabel(tr, name, item);
  const link = node(tr, "td");
  if (item.affiliate) {
    const box = node(link, "div");
    box.className = "affiliate-link";
    const text = node(box, "span", item.affiliate);
    text.className = "affiliate-link-text";
    text.tabIndex = 0;
    text.title = item.affiliate;
    copyButton(box, item.affiliate, "Salin link");
  } else link.textContent = "—";
  const tag = node(tr, "td");
  if (item.tag) node(tag, "span", item.tag).className = "tag-chip";
  else tag.textContent = "—";
  photoCell(
    tr,
    Array.from(
      { length: item.count },
      (_, i) => "/api/shopee/" + item.id + "/" + i,
    ),
    item.title,
  );
  photoCell(tr, item.results || [], item.title, true);
  videoCell(tr, item);
  const caption = node(tr, "td");
  if (item.caption) {
    const text = node(caption, "div", item.caption);
    text.className = "caption-content";
    copyButton(caption, item.caption, "Salin caption");
    const refreshCaption = button(
      caption,
      isGenerating(item.id) ? "Membuat caption…" : "Buat ulang caption",
      "refresh-cw",
      () => chooseCaption(item),
      true,
    );
    refreshCaption.disabled = isGenerating(item.id);
  } else {
    const busy = isGenerating(item.id);
    const generate = button(
      caption,
      busy ? "Membuat…" : "Buat caption",
      busy ? "loader" : "sparkles",
      () => chooseCaption(item),
    );
    generate.className = "make-caption";
    generate.disabled = busy;
  }
  postCell(tr, item);
  const actions = node(node(tr, "td"), "div");
  actions.className = "row-actions";
  button(actions, "Beri label", "tag", () => openLabel(item, rows), true);
  button(actions, "Edit produk", "pencil", () => openEditor(item), true);
  button(
    actions,
    "Hapus produk",
    "trash-2",
    () => confirmDelete([item.id]),
    true,
  ).className = "danger";
}
function render() {
  const query = search.value.trim().toLowerCase();
  const ready = (row) => row.videos.some((video) => !video.missing);
  visible = rows.filter(
    (row) =>
      (!videoFilter.value || ready(row) === (videoFilter.value === "ready")) &&
      matchesPosting(row, postFilter.value) &&
      [row.title, row.tag, row.caption, row.affiliate, row.code, row.label].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
  const filtered = query || videoFilter.value || postFilter.value;
  const ids = new Set(visible.map((row) => row.id));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);
  get("catalogCount").textContent = filtered
    ? visible.length + " dari " + rows.length
    : rows.length;
  list.replaceChildren();
  visible.forEach(renderRow);
  get("noProducts").hidden = !!visible.length;
  get("noProducts").textContent = filtered
    ? "Tidak ada produk yang cocok."
    : "Belum ada produk. Kirim foto dan judul dari GetShopee.";
  selection();
}
async function reload(quiet = false) {
  const current = ++version;
  try {
    const result = await products.list();
    // Pages update at once, but the server keeps old code until it is restarted.
    if (result.some((row) => !row.videos || !row.posts || row.label === undefined)) {
      for (const row of result) {
        row.videos ??= [];
        row.posts ??= [];
        row.code ??= "";
        row.label ??= "";
      }
      if (!quiet) notify("Jalankan ulang Rupa Studio agar fitur baru aktif.");
    }
    if (current === version) {
      // Skip an identical list so refreshing on focus keeps scroll and keyboard position.
      if (quiet && JSON.stringify(rows) === JSON.stringify(result)) return;
      rows = result;
      render();
    }
  } catch (e) {
    notify(e.message);
  }
}
function replace(product) {
  rows = rows.map((row) =>
    row.id === product.id ? { ...row, ...product } : row,
  );
  render();
}
const picker = get("captionPicker");
get("cancelCaption").onclick = () => picker.close();
function chooseCaption(item) {
  get("captionBatchReplace").hidden = true;
  get("captionHeading").textContent = item.caption
    ? "Buat ulang caption?"
    : "Buat caption";
  get("captionReplaceNotice").hidden = !item.caption;
  get("captionProduct").textContent = item.title;
  const complete = Boolean(item.affiliate && item.tag);
  get("captionLayout").textContent = complete
    ? item.affiliate + "\n#hashtag " + item.tag
    : "Lengkapi link afiliasi dan tag di Edit produk dulu.";
  for (const option of picker.querySelectorAll("[data-format]")) {
    option.disabled = option.dataset.format === "affiliate" && !complete;
    option.onclick = () => {
      picker.close();
      generateCaption(item.id, option.dataset.format, Boolean(item.caption));
    };
  }
  picker.showModal();
}
async function generateCaption(id, format, replaceExisting = false) {
  if (isGenerating(id)) return;
  generating.add(id);
  render();
  try {
    replace(await products.caption(id, format, replaceExisting));
    document.dispatchEvent(new Event("quota-refresh"));
    notify("Caption tersimpan");
  } catch (e) {
    notify(e.message);
    await reload();
  } finally {
    generating.delete(id);
    render();
  }
}

function chooseBatch() {
  if (startingBatch || batchStatus?.running) return;
  const chosen = rows.filter((row) => selected.has(row.id));
  if (!chosen.length) return;
  const replace = get("captionReplaceExisting");
  replace.checked = false;
  get("captionBatchReplace").hidden = !chosen.some((row) => row.caption);
  get("captionHeading").textContent = "Buat caption massal";
  get("captionReplaceNotice").hidden = true;
  function updateChoices() {
    const eligible = chosen.filter(
      (row) => !isGenerating(row.id) && (replace.checked || !row.caption),
    );
    const withAffiliate = eligible.filter((row) => row.affiliate && row.tag);
    get("captionProduct").textContent =
      chosen.length +
      " dipilih · " +
      eligible.length +
      " siap dibuat. Caption diproses satu per satu.";
    get("captionLayout").textContent =
      withAffiliate.length +
      " siap dengan link dan tag · " +
      (eligible.length - withAffiliate.length) +
      " dilewati karena belum lengkap.";
    for (const option of picker.querySelectorAll("[data-format]")) {
      option.disabled =
        option.dataset.format === "affiliate"
          ? !withAffiliate.length
          : !eligible.length;
      option.onclick = () => {
        picker.close();
        startBatch(
          chosen.map((row) => row.id),
          option.dataset.format,
          replace.checked,
        );
      };
    }
  }
  replace.onchange = updateChoices;
  updateChoices();
  picker.showModal();
}

function showBatchProgress() {
  const state = batchStatus;
  get("captionBatchProgress").hidden = !state || dismissedBatch === state.id;
  if (!state) return;
  const done = state.success + state.failed.length;
  get("captionBatchLabel").textContent =
    (state.running ? "Membuat caption " : "Caption selesai · ") +
    done +
    "/" +
    state.total +
    " · " +
    state.success +
    " berhasil" +
    (state.failed.length ? " · " + state.failed.length + " gagal" : "") +
    (state.skipped.length ? " · " + state.skipped.length + " dilewati" : "") +
    (state.cancelled ? " · " + state.cancelled + " dibatalkan" : "");
  get("captionBatchBar").max = state.total;
  get("captionBatchBar").value = done;
  get("captionBatchActive").textContent = state.running ? state.active : "";
  get("stopCaptionBatch").hidden = !state.running;
  get("stopCaptionBatch").disabled = state.stopping;
  get("stopCaptionBatch").textContent = state.stopping
    ? "Menunggu proses saat ini…"
    : "Hentikan antrean";
  get("dismissCaptionBatch").hidden = state.running;
  const errors = [...state.skipped, ...state.failed];
  get("captionBatchDetails").hidden = !errors.length;
  get("captionBatchErrors").replaceChildren();
  for (const error of errors)
    node(get("captionBatchErrors"), "li", error.title + " — " + error.reason);
}

async function updateBatch(state) {
  const changed = JSON.stringify(batchStatus) !== JSON.stringify(state);
  batchStatus = state;
  showBatchProgress();
  if (changed) await reload();
  else selection();
}
async function pollBatch() {
  clearTimeout(batchTimer);
  try {
    const state = await products.batchStatus();
    if (startingBatch) return;
    if (batchStatus?.running && !state?.running)
      document.dispatchEvent(new Event("quota-refresh"));
    await updateBatch(state);
  } catch (error) {
    if (batchStatus?.running) notify(error.message);
  } finally {
    if (batchStatus?.running && !startingBatch)
      batchTimer = setTimeout(pollBatch, 1500);
  }
}
async function startBatch(ids, format, replace) {
  startingBatch = true;
  selection();
  clearTimeout(batchTimer);
  try {
    await updateBatch(await products.batch(ids, format, replace));
  } catch (error) {
    notify(error.message);
  } finally {
    startingBatch = false;
    selection();
    pollBatch();
  }
}
get("batchCaption").onclick = chooseBatch;
get("stopCaptionBatch").onclick = async () => {
  try {
    await updateBatch(await products.stopBatch());
  } catch (error) {
    notify(error.message);
  }
};
get("dismissCaptionBatch").onclick = () => {
  dismissedBatch = batchStatus?.id;
  showBatchProgress();
};
function openEditor(item) {
  editing = item;
  get("editorProductName").textContent = item.title;
  get("editAffiliate").value = item.affiliate;
  get("editTag").value = item.tag;
  get("editCaption").value = item.caption;
  get("productError").textContent = "";
  get("productEditor").showModal();
  get("editCaption").focus();
}
get("editProductForm").onsubmit = async (event) => {
  event.preventDefault();
  get("saveProduct").disabled = true;
  try {
    replace(
      await products.edit(editing.id, {
        revision: editing.revision,
        affiliate: get("editAffiliate").value.trim(),
        tag: get("editTag").value.trim(),
        caption: get("editCaption").value.trim(),
      }),
    );
    get("productEditor").close();
    notify("Perubahan tersimpan");
  } catch (e) {
    get("productError").textContent = e.message;
  } finally {
    get("saveProduct").disabled = false;
  }
};
function confirmDelete(ids) {
  pendingDelete = ids;
  get("confirmTitle").textContent = "Hapus " + ids.length + " produk?";
  get("confirmText").textContent =
    ids.length === 1
      ? rows.find((row) => row.id === ids[0]).title
      : "Semua produk yang dipilih akan dihapus permanen dari daftar.";
  get("confirmProducts").showModal();
}
get("removeProducts").onclick = async () => {
  get("removeProducts").disabled = true;
  try {
    const { removed } = await products.remove(pendingDelete);
    document.dispatchEvent(
      new CustomEvent("products-removed", { detail: pendingDelete }),
    );
    get("confirmProducts").close();
    await reload();
    notify(removed + " produk dihapus");
  } catch (e) {
    get("confirmProducts").close();
    notify(e.message);
  } finally {
    get("removeProducts").disabled = false;
  }
};
get("exportProducts").onclick = async () => {
  const ids = visible
    .filter((row) => !selected.size || selected.has(row.id))
    .map((row) => row.id);
  try {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await products.export(ids));
    link.download = "Produk-Shopee.xls";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (e) {
    notify(e.message);
  }
};
get("keepProducts").onclick = () => get("confirmProducts").close();
get("closeEditor").onclick = () => get("productEditor").close();
get("closePhoto").onclick = () => get("photoPreview").close();
get("deleteSelection").onclick = () => confirmDelete([...selected]);
widenCheck(selectAll.parentElement, selectAll);
widenCheck(selectAll.parentElement.nextElementSibling, selectAll);
selectAll.onchange = () => {
  selected.clear();
  if (selectAll.checked) visible.forEach((item) => selected.add(item.id));
  selection();
};
videoFilter.onchange = postFilter.onchange = search.oninput = () => {
  selected.clear();
  render();
};
document.addEventListener("product-results", () => reload());
setupLabels({ saved: replace, notify });
setupVideos({ changed: reload, notify });
setupPosting({ changed: reload, notify });
get("sendAutofill").onclick = () =>
  openSender(rows.filter((row) => selected.has(row.id)));
// Posting results arrive from the extension about once a minute.
setInterval(() => {
  if (!get("catalog").hidden && !document.hidden && !document.querySelector("dialog[open]"))
    reload(true);
}, 30000);
// Returning from the video editor: pick up files exported in the meantime.
window.addEventListener("focus", () => {
  if (!get("catalog").hidden) reload(true);
});
document.addEventListener("studio-page", (event) => {
  if (event.detail === "catalog") {
    selected.clear();
    reload();
    pollBatch();
  }
});
