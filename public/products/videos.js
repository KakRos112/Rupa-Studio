import { videos } from "./api.js";

const get = (id) => document.getElementById(id);
const picker = get("videoPicker"),
  player = get("videoPlayer"),
  screen = get("videoScreen");
const details = new Map();
let changed = () => {},
  notify = () => {},
  target,
  replacing,
  playing;

export function setupVideos(options) {
  ({ changed, notify } = options);
}
function element(parent, tag, className, text) {
  const child = document.createElement(tag);
  if (className) child.className = className;
  if (text !== undefined) child.textContent = text;
  parent.append(child);
  return child;
}
function icon(parent, name) {
  element(parent, "i").style.setProperty("--icon", "url(/icons/" + name + ".svg)");
}
const clock = (seconds) => {
  const total = Math.round(seconds);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
};

/** Thumbnail with its duration. The details are requested once per file version. */
function preview(parent, video) {
  const box = element(parent, "span", "video-thumb");
  icon(box, "film");
  const id = video.key + video.stamp;
  if (!details.has(id)) details.set(id, videos.info(video.key).catch(() => null));
  details.get(id).then((info) => {
    if (!info) return details.delete(id);
    const img = element(box, "img");
    img.loading = "lazy";
    img.alt = "";
    img.src = videos.url(video, "thumb");
    if (info.duration) element(box, "small", "", clock(info.duration));
  });
}

export function videoCell(tr, item) {
  const td = element(tr, "td", "video-cell");
  acceptDrop(td, () => item);
  const cell = element(td, "div", "product-videos");
  for (const video of item.videos) {
    if (video.missing) {
      const warning = element(cell, "div", "video-missing");
      warning.title = video.path;
      element(warning, "span", "", "File tidak ditemukan");
      const again = element(warning, "button", "", "Pilih ulang");
      again.onclick = () => openPicker(item, video.key);
      const forget = element(warning, "button", "", "Lepas");
      forget.setAttribute("aria-label", "Lepas " + video.name);
      forget.onclick = () => detach(video.key);
      continue;
    }
    const tile = element(cell, "button", "video-tile");
    tile.title = video.group ? video.group + " · " + video.name : video.name;
    tile.setAttribute("aria-label", "Putar video " + video.name);
    preview(tile, video);
    if (video.group) element(tile, "small", "video-group", video.group);
    tile.onclick = () => play(item, video);
  }
  const add = element(cell, "button", item.videos.length ? "more-video" : "add-video");
  add.title = "Tambah video, atau seret file video ke sini";
  add.setAttribute("aria-label", "Tambah video untuk " + item.title);
  icon(add, "plus");
  if (!item.videos.length) element(add, "span", "", "Tambah video");
  add.onclick = () => openPicker(item);
}

function acceptDrop(area, itemOf) {
  let depth = 0;
  const files = (event) => event.dataTransfer?.types.includes("Files");
  const mark = (on) => area.classList.toggle("dropping", on);
  area.addEventListener("dragenter", (event) => {
    if (files(event)) mark(++depth > 0);
  });
  area.addEventListener("dragleave", (event) => {
    if (files(event)) mark(--depth > 0);
  });
  area.addEventListener("drop", (event) => {
    if (!files(event)) return;
    event.preventDefault();
    mark((depth = 0) > 0);
    addFiles(itemOf(), [...event.dataTransfer.files]);
  });
}
// A file dropped beside the target would otherwise replace this page with the video.
for (const type of ["dragover", "drop"])
  window.addEventListener(type, (event) => {
    if (!get("catalog").hidden && event.dataTransfer?.types.includes("Files"))
      event.preventDefault();
  });

const saver = get("videoSaver");
/** Resolves with the chosen subfolder, "" for the main folder, or null when cancelled. */
function chooseGroup(item, groups) {
  if (!groups.length) return Promise.resolve("");
  get("videoSaverProduct").textContent = item.code + " · " + item.title;
  const box = get("videoGroups");
  box.replaceChildren();
  return new Promise((resolve) => {
    let choice = null;
    for (const group of [...groups, ""]) {
      const option = element(box, "button", "", group || "Tanpa folder FP");
      option.onclick = () => {
        choice = group;
        saver.close();
      };
    }
    saver.onclose = () => resolve(choice);
    saver.showModal();
  });
}
get("cancelVideoSave").onclick = () => saver.close();

async function addFiles(item, files) {
  let group,
    done = 0,
    saved = 0,
    problem = "";
  for (const file of files) {
    try {
      const { key, groups } = await videos.match(item.id, file);
      if (!key) {
        group ??= await chooseGroup(item, groups);
        if (group === null) break;
        notify("Menyimpan " + file.name + "…");
        await videos.upload(item.id, file, group);
        saved++;
      }
      done++;
    } catch (error) {
      problem = file.name + ": " + error.message;
    }
  }
  if (done) {
    if (picker.open) picker.close();
    await changed();
  }
  if (problem) notify(problem);
  else if (saved) notify("Video disimpan ke folder dan terpasang");
  else if (done) notify("Video terpasang");
}

async function detach(key) {
  try {
    await videos.detach(key);
    player.close();
    await changed();
    notify("Video dilepas. File aslinya tetap ada.");
  } catch (error) {
    notify(error.message);
  }
}

function play(item, video, attached = true) {
  playing = video;
  get("videoPlayerTitle").textContent = item.code + " · " + video.name;
  get("videoPath").textContent = video.path || video.group;
  get("detachVideo").hidden = !attached;
  get("attachVideo").hidden = attached;
  get("videoPlayError").hidden = true;
  screen.src = videos.url(video, "file");
  player.showModal();
  screen.play().catch(() => {});
}
screen.onerror = () => {
  if (screen.hasAttribute("src")) get("videoPlayError").hidden = false;
};
player.onclose = () => {
  screen.pause();
  screen.removeAttribute("src");
  screen.load();
};
get("closeVideo").onclick = () => player.close();
get("detachVideo").onclick = () => detach(playing.key);
get("attachVideo").onclick = () => {
  player.close();
  attach(playing);
};

const PAGE = 24;
const GROUP_KEY = "rupa-video-group";

/** One tab per page folder. The last choice is kept for the next product. */
function showGroups(items) {
  const tabs = get("videoTabs");
  const names = [...new Set(items.map((video) => video.group))].sort(
    (a, b) => !a - !b || a.localeCompare(b, "id"),
  );
  tabs.hidden = names.length < 2;
  const saved = localStorage.getItem(GROUP_KEY);
  const choose = (group) => {
    for (const tab of tabs.children)
      tab.setAttribute("aria-pressed", String(tab.group === group));
    showChoices(
      group === null ? items : items.filter((video) => video.group === group),
    );
  };
  tabs.replaceChildren();
  for (const group of [null, ...names]) {
    const amount = items.filter(
      (video) => group === null || video.group === group,
    ).length;
    const label = group === null ? "Semua" : group || "Tanpa folder FP";
    const tab = element(tabs, "button", "", label + " (" + amount + ")");
    tab.group = group;
    tab.onclick = () => {
      if (group === null) localStorage.removeItem(GROUP_KEY);
      else localStorage.setItem(GROUP_KEY, group);
      choose(group);
    };
  }
  choose(names.includes(saved) ? saved : null);
}

function showChoices(items, start = 0) {
  const box = get("videoChoices");
  if (!start) {
    box.replaceChildren();
    box.scrollTop = 0;
  }
  for (const video of items.slice(start, start + PAGE)) {
    const card = element(box, "div", "video-choice");
    const choice = element(card, "button");
    choice.type = "button";
    preview(choice, video);
    element(choice, "span", "video-name", video.name);
    if (video.group) element(choice, "span", "video-group", video.group);
    element(
      choice,
      "small",
      "",
      new Date(video.time).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
    choice.onclick = () => attach(video);
    const watch = element(card, "button", "watch-video");
    watch.type = "button";
    watch.title = "Putar dulu";
    watch.setAttribute("aria-label", "Putar " + video.name);
    icon(watch, "play");
    watch.onclick = () => play(target, video, false);
  }
  const rest = items.length - start - PAGE;
  if (rest <= 0) return;
  const more = element(box, "button", "more-choices", "Tampilkan lagi (" + rest + ")");
  more.onclick = () => {
    more.remove();
    showChoices(items, start + PAGE);
  };
}

async function openPicker(item, replace) {
  target = item;
  replacing = replace;
  get("videoPickerProduct").textContent = item.code + " · " + item.title;
  get("videoChoices").replaceChildren();
  get("videoTabs").hidden = true;
  get("videoPickerStatus").textContent = "Memuat video…";
  get("videoFolderError").textContent = "";
  if (!picker.open) picker.showModal();
  try {
    const { folder, error, items } = await videos.list();
    if (target !== item) return;
    get("videoFolder").value = folder;
    get("videoPickerStatus").textContent =
      error ||
      (items.length
        ? "Terbaru di atas. Klik video untuk memasangnya, atau seret file ke sini."
        : "Tidak ada video yang belum terpasang di folder ini. Ekspor video dengan nama " +
          item.code +
          " agar terpasang otomatis.");
    showGroups(items);
  } catch (error) {
    get("videoPickerStatus").textContent = error.message;
  }
}
async function attach(video) {
  try {
    await videos.attach(target.id, video.key, replacing);
    picker.close();
    await changed();
    notify("Video terpasang");
  } catch (error) {
    get("videoPickerStatus").textContent = error.message;
  }
}
acceptDrop(picker, () => target);
get("closeVideoPicker").onclick = () => picker.close();
get("refreshVideos").onclick = () => openPicker(target, replacing);
get("openVideoFolder").onclick = () =>
  videos.open().catch((error) => {
    get("videoFolderError").textContent = error.message;
  });
get("videoFolderForm").onsubmit = async (event) => {
  event.preventDefault();
  try {
    await videos.folder(get("videoFolder").value);
    await openPicker(target, replacing);
    await changed();
  } catch (error) {
    get("videoFolderError").textContent = error.message;
  }
};
