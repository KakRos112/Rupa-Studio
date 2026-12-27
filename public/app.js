const $ = (id) => document.getElementById(id);
const el = (tag, parent, txt) => {
  const e = document.createElement(tag);
  if (txt) e.textContent = txt;
  parent.append(e);
  return e;
};
function icon(e, name) {
  e.style.setProperty("--icon", "url(/icons/" + name + ".svg)");
}
document.querySelectorAll("[data-i]").forEach((e) => icon(e, e.dataset.i));
const files = { face: [], ref: [], location: [], product: [] },
  opts = {},
  zones = {};
const inputGallery = createInputGallery();
let selected = null,
  id = "",
  idx = 0,
  job,
  state = {},
  pending = false;
function error(msg = "") {
  $("error").hidden = !msg;
  $("error").textContent = msg;
}
function selectBox(btn, key, index) {
  selected?.btn.setAttribute("aria-pressed","false");
  selected = btn ? {btn,key,index} : null;
  btn?.setAttribute("aria-pressed","true");
}
// A location photo replaces the written background choice, which comes back
// unchanged once the photo is removed.
function syncPlace() {
  const select = $("place");
  if (!select) return;
  const active = !!files.location[0];
  const custom = $("placeCustom");
  select.disabled = custom.disabled = select.hidden = active;
  select.previousElementSibling.hidden = !active;
  custom.hidden = active || select.value !== "Tulis sendiri";
}
const locked = new Set();
const saving = new Set();
function photoStore(key, action, value) {
  return new Promise((resolve,reject)=>{
    const open = indexedDB.open("rupa-photos",1);
    open.onupgradeneeded = () => open.result.createObjectStore("photos");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("photos",action==="get"?"readonly":"readwrite");
      const store = tx.objectStore("photos");
      const request = action==="put" ? store.put(value,key) : store[action](key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
function add(key, list, index, saveToGallery = true) {
  if (locked.has(key) || saving.has(key)) return;
  const input = Array.from(list);
  if (!input.length) return;
  if (
    input.some(
      (f) =>
        !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
        f.size > 16777216,
    )
  )
    return alert("Pilih JPG, PNG atau WebP, maksimal 16 MB per gambar.");
  if (key === "product") {
    const slots = [0,1,2,3,4].filter(i=>!files.product[i] && i!==index);
    if (index !== undefined) slots.unshift(index);
    if (input.length > slots.length) return alert("Maksimal 5 foto produk.");
    input.forEach((file,n)=>files.product[slots[n]]=file);
    inbox.detach();
  } else {
    files[key] = [input[0]];
    if (saveToGallery) inputGallery.save(key, input[0]);
  }
  selectBox(null);
  zones[key]();
}
for (const [key, title, symbol] of [
  ["face", "Wajah model", "scan-face"],
  ["ref", "Referensi", "image-plus"],
  ["location", "Tempat", "map-pin"],
  ["product", "Foto produk", "plus"],
]) {
  const multi = key === "product",
    box = multi ? $("products") : el("section", $("inputs"));
  box.textContent = title;
  const note = el("small", box, key === "face" ? "Wajib" : "Opsional");
  const lock = multi ? null : el("button",box);
  if (lock) {
    lock.type="button";
    lock.className="lock";
    lock.onclick=async()=>{
      if (saving.has(key) || !files[key][0]) return;
      const unlock=locked.has(key);
      saving.add(key);
      selectBox(null);
      zones[key]();
      try {
        await photoStore(key,unlock?"delete":"put",files[key][0]);
        if(unlock) locked.delete(key);
        else locked.add(key);
      } catch {
        alert("Gagal mengubah kunci. Periksa izin penyimpanan browser.");
      } finally {
        saving.delete(key);
        zones[key]();
      }
    };
  }
  const upload = el("button",box,"Unggah");
  upload.type = "button";
  upload.className = "paste upload";
  upload.setAttribute("aria-label","Unggah "+title.toLowerCase());
  upload.onclick = () => picker.click();
  const paste = el("button", box, "Tempel");
  paste.type = "button";
  paste.className = "paste";
  paste.title = "Tempel " + title.toLowerCase() + " dari clipboard";
  paste.setAttribute("aria-label", paste.title);
  paste.onclick = () => pasteImage(key,selected?.key===key ? selected.index : undefined);
  const row = el("div", box);
  row.className = multi ? "slots" : "photo-box";
  const gallery = multi ? null : el("button", box);
  if (gallery) {
    gallery.type = "button";
    gallery.className = "input-gallery-button";
    icon(el("i", gallery), "images");
    gallery.append("Galeri");
    gallery.setAttribute("aria-label", "Galeri " + title.toLowerCase());
    gallery.onclick = () => inputGallery.open(key, photo => add(key, [photo], undefined, false));
  }
  const actions = multi ? null : el("div",row);
  if (actions) {
    actions.className="photo-actions";
    actions.append(upload,paste);
  }
  const picker = el("input", box);
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";
  picker.hidden = true;
  picker.multiple = multi;
  picker.onchange = () => {
    add(key, picker.files);
    picker.value = "";
  };
  zones[key] = () => {
    row.querySelectorAll("img").forEach((i) => URL.revokeObjectURL(i.src));
    row.replaceChildren();
    if (key === "location") syncPlace();
    const pinned = locked.has(key);
    const blocked = pinned || saving.has(key);
    if (gallery) {
      gallery.disabled = blocked;
      gallery.title = pinned ? "Buka kunci terlebih dahulu untuk memilih foto baru" : "Pilih foto yang tersimpan";
    }
    if(lock){
      lock.disabled = !files[key][0] || saving.has(key);
      lock.setAttribute("aria-pressed",String(pinned));
      lock.title = (pinned ? "Buka kunci " : "Kunci ") + title.toLowerCase();
      lock.setAttribute("aria-label", lock.title);
      lock.replaceChildren();
      icon(el("i",lock),pinned?"lock":"lock-open");
      row.classList.toggle("pinned",pinned);
    }
    if (multi) note.textContent = "Opsional · " + files.product.filter(Boolean).length + "/5";
    for (let i = 0; i < (multi ? 5 : 1); i++) {
      const btn = el("button", row);
      btn.type = "button";
      btn.className = multi ? "slot" : "drop";
      btn.title = title + (multi ? " "+(i+1) : "") + " · Klik lalu tekan Ctrl+V";
      btn.setAttribute("aria-label",btn.title);
      btn.setAttribute("aria-pressed","false");
      if(blocked) btn.title = btn.ariaLabel = pinned ? "Buka kunci untuk mengganti foto" : "Menyimpan…";
      btn.onclick = () => { if(!blocked) selectBox(btn,key,i); };
      btn.ondragover = (e) => {
        e.preventDefault();
        if(blocked) return;
        btn.classList.add("over");
      };
      btn.ondragleave = () => btn.classList.remove("over");
      btn.ondrop = (e) => {
        e.preventDefault();
        btn.classList.remove("over");
        add(key, e.dataTransfer.files,i);
      };
      if (files[key][i]) {
        el("img", btn).src = URL.createObjectURL(files[key][i]);
        if (blocked) continue;
        const remove = el("span", btn, "×");
        remove.className = "remove";
        remove.title = "Hapus foto";
        remove.onclick = (event) => {
          event.stopPropagation();
          selectBox(null);
          if(multi) { files.product[i]=null; inbox.detach(); }
          else files[key]=[];
          zones[key]();
        };
      } else {
        if (multi) icon(el("i", btn), symbol);
        else {
          el("span", btn, "Klik lalu Ctrl+V");
          row.append(actions);
        }
      }
    }
  };
  zones[key]();
  if(lock) photoStore(key,"get").then(photo=>{
    if(!photo || files[key].length) return;
    files[key]=[photo];
    inputGallery.save(key, photo);
    locked.add(key);
    if(selected?.key===key) selectBox(null);
    zones[key]();
  }).catch(()=>{lock.disabled=true;lock.title="Penyimpanan browser tidak tersedia";});
}
const pasteHelp = "Gambar belum terbaca. Pilih Salin gambar pada foto atau gunakan Win + Shift + S, lalu tekan Ctrl+V. Untuk file dari Explorer, seret file ke kotak foto.";
async function pasteImage(key,index) {
  if (!navigator.clipboard?.read) return alert(pasteHelp);
  try {
    const found = [];
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find(t => ["image/png","image/jpeg","image/webp"].includes(t));
      if (type) found.push(new File([await item.getType(type)], "tempel." + type.split("/")[1], {type}));
    }
    if (found.length) add(key, found,index);
    else alert(pasteHelp);
  } catch {
    alert("Izinkan akses clipboard atau klik kotak foto lalu tekan Ctrl+V.");
  }
}
document.onpaste = (e) => {
  if (e.target.closest?.("textarea,input,[contenteditable]")) return;
  const data = e.clipboardData;
  if (!data) return;
  const images = Array.from(data.files);
  if (!images.length) {
    for (const item of data.items || []) {
      const file = item.kind === "file" && item.getAsFile();
      if (file) images.push(file);
    }
  }
  if (images.length) {
    e.preventDefault();
    if (!selected) return alert("Klik kotak tujuan dulu, lalu tekan Ctrl+V.");
    add(selected.key, images, selected.index);
  } else if (!e.target.closest?.("textarea,input,[contenteditable]")) {
    alert(pasteHelp);
  }
};
for (const [key, values, start] of [
  ["count", [1, 2, 3, 4, 5], 1],
  ["ratio", ["9:16", "16:9", "1:1"], "9:16"],
  ["duration", [8, 10, 11, 12, 13, 14, 15], 10],
]) {
  for (const v of values) {
    const btn = el("button", $(key));
    btn.type = "button";
    if (key === "ratio") el("span", btn);
    btn.append(String(v));
    btn.onclick = () => {
      opts[key] = v;
      for (const b of $(key).children) {
        b.classList.toggle("on", b === btn);
        b.setAttribute("aria-pressed", b === btn);
      }
      if (!id) $("seconds").textContent = opts.duration + " detik";
    };
    if (v === start) btn.click();
  }
}
for (const [key, label, values] of [
  [
    "place",
    "Latar tempat",
    ["Studio", "Kamar tidur", "Ruang tamu", "Kafe", "Outdoor"],
  ],
  [
    "light",
    "Warna lampu / Pencahayaan",
    [
      "Natural daylight",
      "Soft white",
      "Warm white",
      "Golden hour",
      "RGB ungu",
      "RGB biru",
      "RGB pink",
    ],
  ],
]) {
  const l = el("label", $("scene"), label),
    follow = key === "place" && el("select", l),
    s = el("select", l);
  s.id = key;
  if (follow) {
    follow.disabled = true;
    el("option", follow, "Mengikuti foto tempat");
  }
  for (const v of ["Ikuti referensi", ...values, "Tulis sendiri"])
    el("option", s, v);
  const custom = el("input", l);
  custom.id = key + "Custom";
  custom.type = "text";
  custom.maxLength = 180;
  custom.placeholder = label;
  custom.hidden = true;
  s.onchange = () => {
    custom.required = !(custom.hidden = s.value !== "Tulis sendiri");
    if (key === "place") syncPlace();
  };
}
syncPlace();
function toggle() {
  $("generate").lastElementChild.textContent = $("auto").checked
    ? "Buat gambar + prompt"
    : "Buat gambar";
}
$("auto").onchange = toggle;
const savePreferences = rememberStudioSettings($("settings"), opts);
$("settings").onreset = () =>
  setTimeout(() => {
    selectBox(null);
    for (const k in files) {
      if(locked.has(k) || saving.has(k)) continue;
      files[k] = [];
      zones[k]();
    }
    for (const k in opts) $(k).children[k === "duration" ? 1 : 0].click();
    $("light").onchange();
    $("place").onchange();
    toggle();
    savePreferences();
  });
async function api(route, body) {
  const r = await fetch(
    "/api/" + route,
    body ? { method: "POST", headers: { "X-Rupa": "1" }, body } : {},
  );
  if (!r.ok) throw Error(await r.text());
  return r.json();
}
let clock, requestStart = 0;
function showProgress(hasImage) {
  clearInterval(clock);
  const preparing = pending && requestStart && !job?.busy;
  $("progress").hidden = !job?.busy && !preparing;
  if ($("progress").hidden) return;
  $("progress").classList.toggle("compact", hasImage);
  $("cancel").hidden = !!preparing;
  $("stage").textContent = preparing ? "Menyiapkan gambar…" : job.stage;
  const start = preparing ? requestStart :
    job.startedAt || Number(sessionStorage.getItem("start-"+job.id)) || job.time;
  function tick() {
    const seconds = Math.max(0, Math.floor((Date.now()-start)/1000));
    const units = [Math.floor(seconds/60)%60, seconds%60];
    if (seconds >= 3600) units.unshift(Math.floor(seconds/3600));
    $("elapsed").textContent = units.map(n=>String(n).padStart(2,"0")).join(":");
  }
  tick();
  clock = setInterval(tick, 1000);
}
function render() {
  const items = job?.items || [],
    item = items[idx],
    busy = !!state.active || pending;
  $("preview").hidden = !item;
  $("openImageTab").hidden = !item;
  $("resultDetails").hidden = !item;
  $("resultBody").classList.toggle("has-image", !!item);
  $("resultBody").dataset.ratio = job?.ratio || "9:16";
  $("empty").hidden = !!item || !!job?.busy || pending;
  if (item) $("preview").src = $("download").href = $("openImageTab").href = item.url;
  $("tools").hidden = !item;
  $("editOrigin").hidden = !item || !job?.source;
  if (item && job?.source) {
    $("editSourceThumb").src = "/media/" + job.id + "/original.png";
  }
  const report = $("identityReport");
  report.hidden = !item?.identity;
  if (item?.identity) {
    const labels = [item.identity.strictFace ? "Prioritas wajah aktif" : "Prioritas wajah nonaktif"];
    item.counts.forEach((count,i) => {
      const source = i < job.products ? "Produk " + (i+1) : "Pose";
      const result = count === null ? "filter mati" : count === 0 ? "wajah tidak terdeteksi" : count + " wajah disamarkan";
      labels.push(source + " · " + result);
    });
    if (job.location) labels.push("Tempat · memakai foto");
    report.textContent = labels.join("  |  ");
  }
  $("resultLocation").hidden = $("openResult").hidden = !item?.localPath;
  if ($("resultPath").value !== (item?.localPath || "")) {
    $("resultPath").value = $("resultPath").title = item?.localPath || "";
    $("copyPath").lastElementChild.textContent = "Salin path";
  }
  $("thumbs").replaceChildren();
  items.forEach((o, i) => {
    const b = el("button", $("thumbs"));
    el("img", b).src = o.url;
    b.classList.toggle("on", i === idx);
    b.onclick = () => {
      idx = i;
      render();
    };
  });
  showProgress(!!item);
  $("badge").textContent =
    items.length + " gambar" + (job ? " · " + job.ratio : "");
  $("seconds").textContent = (item?.flowSettings?.duration || job?.duration || opts.duration) + " detik";
  $("prompt").textContent =
    item?.prompt ||
    (job?.busy
      ? job.stage
      : item
        ? "Belum ada prompt untuk gambar ini."
        : "Prompt akan muncul di sini setelah gambar dibuat.");
  $("prompt").classList.toggle("full", !!item?.prompt);
  $("copy").disabled = !item?.prompt;
  $("saveFlow").disabled = !item?.prompt;
  $("make").hidden = !item;
  $("promptOnly").hidden = !item;
  $("promptOnly").disabled = busy;
  $("make").textContent = item?.prompt
    ? "Buat ulang prompt"
    : "Buat prompt video";
  for (const k of ["generate", "redo", "make", "editImage"]) $(k).disabled = busy;
  error(job?.error);
}
const inbox = createShopeeInbox(photos => {
  files.product = photos;
  selectBox(null);
  zones.product();
  savePreferences();
});
async function refresh(force = false) {
  try {
    const s = await api("status");
    inbox.sync(s.shopee);
    completionSound.check(s.active, jobId => api("job/" + jobId));
    if (!$("status").classList.contains("connecting"))
      $("status").textContent = s.online ? "ChatGPT terhubung" : "Cek koneksi";
    $("status").classList.toggle("ok", s.online);
    $("status").title = s.why || "Periksa ulang login Codex";
    if (!id && s.active) {
      id = s.active;
      force = true;
    }
    const changed = s.active !== state.active;
    if (state.active && document.getElementById("catalog").hidden === false &&
        (!s.active || s.history.find(h=>h.id===state.active)?.count !== state.history.find(h=>h.id===state.active)?.count))
      document.dispatchEvent(new Event("product-results"));
    if (state.active && !s.active) document.dispatchEvent(new Event("quota-refresh"));
    state = s;
    if (id && job && s.active !== id && !s.history.some(entry => entry.id === id)) {
      id = "";
      idx = 0;
      job = null;
      render();
      document.dispatchEvent(new Event("product-results"));
      return;
    }
    if (id && (force || job?.busy || changed)) {
      const current = id,
        j = await api("job/" + id);
      if (current !== id) return;
      if (j?.items.length > (job?.items.length || 0)) idx = j.items.length - 1;
      if (force || JSON.stringify(job) !== JSON.stringify(j) || changed) {
        job = j;
        render();
      }
    } else if (changed || force) render();
  } catch (e) {
    $("status").textContent = "Server terputus";
    $("status").classList.remove("ok");
    error("Buka Rupa Studio.exe atau Jalankan.bat untuk menghubungkan kembali.");
  }
}
async function submit(route, body = "1") {
  if (pending) return;
  requestStart = route.includes("/cancel/") ? 0 : Date.now();
  if (requestStart) completionSound.prepare();
  pending = true;
  render();
  try {
    const r = await api(route, body);
    if (requestStart) completionSound.track(r.id);
    if (requestStart) sessionStorage.setItem("start-"+r.id, String(requestStart));
    if (r.id !== id) {
      id = r.id;
      job = null;
      idx = 0;
    }
    pending = false;
    await refresh(true);
  } catch (e) {
    pending = false;
    render();
    error(e.message);
    alert(e.message);
  }
}
function selectedFraming() {
  return { shot: $("shot").value, headroom: $("headroom").value };
}
function selectedIdentity() {
  return Object.fromEntries(["strictFace","maskProducts","maskPose"].map(key=>[key,$(key).checked]));
}
$("settings").onsubmit = (e) => {
  e.preventDefault();
  if (!files.face.length) return alert("Unggah wajah model dahulu.");
  const data = new FormData();
  for (const [key, arr] of Object.entries(files))
    for (const f of arr) if(f) data.append(key, f);
  for (const k of ["place", "light"])
    data.append(
      k,
      $(k).nextSibling.hidden ? $(k).value : $(k).nextSibling.value,
    );
  for (const [k, v] of Object.entries({
    ...opts,
    ...selectedFraming(),
    ...selectedIdentity(),
    productTitle: $("productTitle").value,
    shopeeId: $("shopeeInbox").value,
    category: $("category").value,
    motion: $("motion").value,
    poseId: $("poseChoice").value,
    poseMode: $("poseMode").value,
    useContext: $("useContext").checked,
    notes: $("notes").value,
    auto: $("auto").checked,
  }))
    data.append(k, v);
  submit("new", data);
  if (innerWidth <= 920) $("canvas").scrollIntoView();
};
$("cancel").onclick = () => submit(id + "/cancel/" + idx);
function selectedFlowSettings() {
  return {
    motion: $("motion").value,
    poseId: $("poseChoice").value,
    poseMode: $("poseMode").value,
    duration: opts.duration,
    category: $("category").value,
    useContext: $("useContext").checked,
    notes: $("notes").value,
  };
}
let promptTarget;
function generateSelectedPrompt(target) {
  if (!target || pending || state.active || target.id !== id || target.index !== idx) return;
  submit(target.id + "/flow/" + target.index, new URLSearchParams(target.settings));
  if (innerWidth <= 920) $("canvas").scrollIntoView();
}
$("make").onclick = $("promptOnly").onclick = () => {
  if (!job?.items[idx] || pending || state.active) return;
  if ($("motion").value === "clone" && !$("poseChoice").value) {
    $("poseChoice").focus();
    return error("Pilih gaya tersimpan di Clone Pose.");
  }
  const target = { id, index: idx, settings: selectedFlowSettings() };
  if (job.items[idx].prompt) {
    promptTarget = target;
    $("promptConfirm").showModal();
    $("promptCancel").focus();
  } else {
    generateSelectedPrompt(target);
  }
};
$("promptCancel").onclick = () => $("promptConfirm").close();
$("promptConfirm").addEventListener("close", () => {
  if (!$("promptConfirm").open) promptTarget = null;
});
$("promptApprove").onclick = () => {
  const target = promptTarget;
  $("promptConfirm").close();
  generateSelectedPrompt(target);
};
$("redo").title = "Gunakan foto awal dengan tampilan model, ruang kepala dan saklar identitas saat ini";
let redoTarget;
$("redo").onclick = () => {
  if (!job?.items[idx] || pending || state.active) return;
  redoTarget = { id, index: idx };
  $("redoConfirm").showModal();
  $("redoCancel").focus();
};
$("redoCancel").onclick = () => $("redoConfirm").close();
$("redoConfirm").addEventListener("close", () => {
  if (!$("redoConfirm").open) redoTarget = null;
});
$("redoApprove").onclick = () => {
  const target = redoTarget;
  $("redoConfirm").close();
  if (!target || pending || state.active || target.id !== id || target.index !== idx) return;
  const query = new URLSearchParams({...selectedFraming(), ...selectedIdentity()});
  submit(target.id + "/redo/" + target.index + "?" + query);
};
const imageEditor = createImageEditor(submit);
$("editImage").onclick = () => {
  if (job?.items[idx] && !state.active && !pending)
    imageEditor.open(job, idx, $("auto").checked, selectedFlowSettings());
};
$("viewOriginal").onclick = async () => {
  const source = job?.source;
  if (!source) return;
  if (!state.history?.some(entry => entry.id === source.id)) {
    window.open("/media/" + job.id + "/original.png", "_blank", "noopener,noreferrer");
    return;
  }
  id = source.id;
  job = null;
  idx = 0;
  await refresh(true);
  if (id === source.id && job?.items[source.index]) {
    idx = source.index;
    render();
  }
};
$("resultPath").onclick = () => $("resultPath").select();
$("openResult").onclick = async () => {
  $("openResult").disabled = true;
  try { await api("open-result/" + job.id + "/" + idx, "1"); }
  catch (e) { error(e.message); }
  finally { $("openResult").disabled = false; }
};
let copyPathTimer;
$("copyPath").onclick = async () => {
  const field = $("resultPath"), label = $("copyPath").lastElementChild;
  try {
    await navigator.clipboard.writeText(field.value);
    label.textContent = "Tersalin";
  } catch {
    field.focus();
    field.select();
    label.textContent = "Tekan Ctrl+C";
  }
  clearTimeout(copyPathTimer);
  copyPathTimer = setTimeout(() => label.textContent = "Salin path", 2400);
};
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("prompt").textContent);
  $("copy").lastChild.textContent = "Tersalin";
  setTimeout(() => ($("copy").lastChild.textContent = "Salin"), 1500);
};
$("status").onclick = async () => {
  await api("check", "1");
  document.dispatchEvent(new Event("quota-refresh"));
  await refresh();
  if (state.why) alert(state.why);
};
$("fresh").onclick = () => {
  id = state.active || "";
  idx = 0;
  job = null;
  render();
  refresh(true);
};
const dialog = $("historyDialog");
const historyConfirm = $("historyDeleteConfirm");
let historyDeleteTargets = [];
let historySelectionMode = false;
const historySelected = new Set();
$("closeBtn").onclick = () => dialog.close();
function setHistorySelectionMode(enabled) {
  historySelectionMode = enabled;
  historySelected.clear();
  $("historyToolbar").hidden = !enabled;
  $("historyDeleteMode").hidden = enabled;
  renderHistory();
}
$("historyDeleteMode").onclick = () => setHistorySelectionMode(true);
$("cancelHistorySelection").onclick = () => setHistorySelectionMode(false);
dialog.addEventListener("cancel", event => {
  if (historySelectionMode) {
    event.preventDefault();
    setHistorySelectionMode(false);
  }
});
function updateHistorySelection() {
  const eligible = (state.history || []).filter(h => h.id !== state.active);
  const ids = new Set(eligible.map(h => h.id));
  for (const key of historySelected) if (!ids.has(key)) historySelected.delete(key);
  const n = historySelected.size;
  $("historySelectAll").disabled = !eligible.length;
  $("historyDeleteMode").disabled = !eligible.length;
  $("historySelectAll").checked = n > 0 && n === eligible.length;
  $("historySelectAll").indeterminate = n > 0 && n < eligible.length;
  $("historySelectedCount").textContent = n + " dipilih";
  $("deleteHistorySelection").disabled = !n;
  $("deleteHistorySelection").lastElementChild.textContent = n ? "Hapus pilihan (" + n + ")" : "Hapus pilihan";
  for (const input of $("list").querySelectorAll("input[type=checkbox]")) {
    input.checked = historySelected.has(input.value);
    input.closest(".history-row").classList.toggle("selected", input.checked);
  }
}
$("historySelectAll").onchange = () => {
  historySelected.clear();
  if ($("historySelectAll").checked)
    for (const h of state.history || []) if (h.id !== state.active) historySelected.add(h.id);
  updateHistorySelection();
};
function confirmHistoryDelete(entries) {
  if (!entries.length) return;
  historyDeleteTargets = entries.map(h => h.id);
  $("historyDeleteTitle").textContent = "Hapus " + entries.length + " riwayat?";
  $("historyDeleteInfo").textContent = entries.length === 1
    ? new Date(entries[0].time).toLocaleString("id-ID") + " · " + entries[0].count + " gambar"
    : entries.length + " pekerjaan · " + entries.reduce((total,h) => total + h.count, 0) + " gambar.";
  $("historyDeleteError").hidden = true;
  historyConfirm.showModal();
  $("cancelHistoryDelete").focus();
}
$("deleteHistorySelection").onclick = () => confirmHistoryDelete((state.history || []).filter(h => historySelected.has(h.id)));
function renderHistory() {
  $("list").replaceChildren();
  for (const h of state.history || []) {
    const row = el("div", $("list"));
    row.className = "history-row";
    let check;
    if (historySelectionMode) {
      check = el("input", row);
      check.type = "checkbox";
      check.value = h.id;
      check.disabled = state.active === h.id;
      check.setAttribute("aria-label", "Pilih riwayat " + new Date(h.time).toLocaleString("id-ID"));
      check.onchange = () => {
        if (check.checked) historySelected.add(h.id);
        else historySelected.delete(h.id);
        updateHistorySelection();
      };
    }
    const b = el("button", row);
    b.className = "history-open";
    if (h.thumb) el("img", b).src = h.thumb;
    b.append(
      new Date(h.time).toLocaleString("id-ID") +
        " · " +
        h.ratio +
        " · " +
        h.count +
        " gambar" + (h.edit ? " · Edit" : ""),
    );
    b.onclick = () => {
      if (historySelectionMode) {
        if (check && !check.disabled) {
          check.checked = !check.checked;
          check.onchange();
        }
        return;
      }
      id = h.id;
      idx = 0;
      job = null;
      dialog.close();
      location.hash = "studio";
      refresh(true);
    };
  }
  if (!$("list").children.length) $("list").textContent = "Belum ada riwayat.";
  updateHistorySelection();
}
$("historyBtn").onclick = async () => {
  await refresh();
  $("historyNotice").hidden = true;
  setHistorySelectionMode(false);
  dialog.showModal();
};
$("cancelHistoryDelete").onclick = () => {
  historyConfirm.close();
  setHistorySelectionMode(false);
};
$("approveHistoryDelete").onclick = async () => {
  const targets = [...historyDeleteTargets];
  if (!targets.length) return;
  $("approveHistoryDelete").disabled = $("cancelHistoryDelete").disabled = true;
  let deleted = 0;
  const errors = [];
  try {
    for (const target of targets) {
      $("approveHistoryDelete").textContent = "Menghapus " + (deleted + errors.length + 1) + "/" + targets.length;
      try {
        await api("history/" + target + "/delete", "1");
        historySelected.delete(target);
        deleted++;
      } catch (error) {
        errors.push(error.message);
      }
    }
    await refresh(true);
    renderHistory();
    document.dispatchEvent(new Event("product-results"));
    $("historyNotice").textContent = deleted + " riwayat dihapus" + (errors.length ? " · " + errors.length + " gagal" : "") + ".";
    $("historyNotice").hidden = false;
    if (!errors.length) {
      historyConfirm.close();
      setHistorySelectionMode(false);
    }
    else {
      historyDeleteTargets = targets.filter(target => (state.history || []).some(h => h.id === target));
      $("historyDeleteError").textContent = [...new Set(errors)].join(" ");
      $("historyDeleteError").hidden = false;
    }
  } catch (error) {
    $("historyDeleteError").textContent = error.message;
    $("historyDeleteError").hidden = false;
  } finally {
    $("approveHistoryDelete").textContent = "Hapus permanen";
    $("approveHistoryDelete").disabled = $("cancelHistoryDelete").disabled = false;
  }
};
historyConfirm.addEventListener("cancel", event => {
  if ($("approveHistoryDelete").disabled) event.preventDefault();
  else setHistorySelectionMode(false);
});
render();
refresh();
setInterval(() => refresh(), 2000);
