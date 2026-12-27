import { autofill } from "./api.js";

const get = (id) => document.getElementById(id);
const sender = get("autofillSender");
let changed = () => {},
  notify = () => {},
  groups = [],
  devices = [],
  skipped = [],
  retry;

export function setupPosting(options) {
  ({ changed, notify } = options);
}
function element(parent, tag, className, text) {
  const child = document.createElement(tag);
  if (className) child.className = className;
  if (text !== undefined) child.textContent = text;
  parent.append(child);
  return child;
}
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const usable = (item) => item.videos.filter((video) => !video.missing);

export function matchesPosting(item, filter) {
  if (!filter) return true;
  if (filter === "new")
    return (
      Boolean(item.caption) &&
      usable(item).some((video) => !item.posts.some((post) => post.video === video.key))
    );
  if (filter === "queue")
    return item.posts.some((post) => !["terbit", "gagal"].includes(post.status));
  return item.posts.some((post) => post.status === filter);
}

function label(post) {
  if (post.status === "terbit") return "✓ terbit";
  if (post.status === "gagal") return "✗ gagal";
  if (post.status) return post.status;
  if (!post.received) return "menunggu diambil Chrome";
  return post.schedule ? "terjadwal " + post.schedule : "antre";
}

export function postCell(tr, item) {
  const td = element(tr, "td");
  if (!item.posts.length) {
    td.textContent = "—";
    return;
  }
  const list = element(td, "div", "post-list");
  for (const post of item.posts) {
    const box = element(list, "div", "post-item " + post.status);
    box.title = post.file;
    element(box, "strong", "", post.name);
    element(box, "span", "", label(post));
    if (item.videos.length > 1) element(box, "small", "", post.file);
    const detail = post.status === "terbit" ? post.at : post.note;
    if (detail) element(box, "small", "", detail);
    if (post.status === "terbit") continue;
    const stop = element(box, "button");
    stop.title = "Batalkan kiriman";
    stop.setAttribute("aria-label", "Batalkan kiriman " + post.file + " ke " + post.name);
    element(stop, "i").style.setProperty("--icon", "url(/icons/x.svg)");
    stop.onclick = async () => {
      stop.disabled = true;
      try {
        await autofill.cancel(post.id);
        notify("Kiriman dibatalkan");
      } catch (error) {
        notify(error.message);
      }
      changed();
    };
  }
}

/** One choice of destinations per page folder, so mixed selections go to the right Chrome. */
export async function openSender(items) {
  const found = new Map();
  skipped = [];
  for (const item of items) {
    const ready = usable(item);
    const reason = !ready.length
      ? "belum ada video"
      : !item.caption
        ? "belum ada caption"
        : "";
    if (reason) {
      skipped.push(item.code + " · " + item.title + " — " + reason);
      continue;
    }
    for (const video of ready) {
      if (!found.has(video.group)) found.set(video.group, []);
      found.get(video.group).push({ item, video });
    }
  }
  groups = [...found]
    .sort(([a], [b]) => !a - !b || a.localeCompare(b, "id"))
    .map(([name, posts]) => ({ name, posts, targets: null }));
  devices = [];
  get("resendPosts").checked = false;
  get("senderError").textContent = "";
  get("senderStatus").textContent = "Memeriksa Chrome yang terhubung…";
  show();
  sender.showModal();
  await loadDevices();
}
async function loadDevices() {
  if (!devices.length) for (const group of groups) group.targets = null;
  try {
    devices = await autofill.devices();
    get("senderError").textContent = "";
    get("senderStatus").textContent = !groups.length
      ? "Belum ada produk yang siap dikirim."
      : devices.length
        ? "Pilih Chrome tujuan. Video tidak langsung diposting."
        : "Belum ada Chrome yang terhubung. Di ekstensi FB Autofill buka Pengaturan, lalu isi Nama Chrome ini.";
  } catch (error) {
    get("senderStatus").textContent = "";
    get("senderError").textContent = error.message;
  }
  for (const group of groups)
    group.targets ??= new Set(
      devices
        .filter((device) => group.name && same(device.name, group.name))
        .map((device) => device.id),
    );
  show();
  // Without a destination, keep looking: a Chrome may connect while this is open.
  clearTimeout(retry);
  if (!devices.length && groups.length)
    retry = setTimeout(() => sender.open && loadDevices(), 5000);
}

const before = ({ item, video }, device) =>
  item.posts.findLast((post) => post.video === video.key && post.device === device);

/** Splits the chosen posts into new ones, ones already handled, and ones still waiting. */
function plan() {
  const result = { fresh: 0, done: 0, waiting: 0 };
  for (const { posts, targets } of groups)
    for (const post of posts)
      for (const device of targets || []) {
        const last = before(post, device);
        result[!last ? "fresh" : last.status ? "done" : "waiting"]++;
      }
  return result;
}

function show() {
  const box = get("senderGroups");
  box.replaceChildren();
  for (const group of devices.length ? groups : []) {
    const field = element(box, "fieldset");
    element(
      field,
      "legend",
      "",
      (group.name || "Tanpa folder FP") + " · " + group.posts.length + " video",
    );
    for (const device of devices) {
      const line = element(field, "div", "send-target");
      const choice = element(line, "label");
      const check = element(choice, "input");
      check.type = "checkbox";
      check.checked = Boolean(group.targets?.has(device.id));
      check.onchange = () => {
        if (check.checked) group.targets.add(device.id);
        else group.targets.delete(device.id);
        summary();
      };
      const twins = devices.filter((other) => same(other.name, device.name)).length > 1;
      element(choice, "span", "", device.name + (twins ? " (" + device.code + ")" : ""));
      element(
        choice,
        "small",
        device.active ? "on" : "",
        device.active ? "● aktif" : "○ tertutup, masuk saat dibuka",
      );
      if (device.active) continue;
      const hide = element(line, "button", "", "Sembunyikan");
      hide.type = "button";
      hide.title = "Untuk Chrome yang tidak dipakai lagi. Muncul lagi bila aktif.";
      hide.onclick = async () => {
        try {
          await autofill.hide(device.id);
          for (const each of groups) each.targets?.delete(device.id);
          await loadDevices();
        } catch (error) {
          get("senderError").textContent = error.message;
        }
      };
    }
  }
  const list = get("senderSkipped");
  list.hidden = !skipped.length;
  list.firstElementChild.textContent = skipped.length + " produk dilewati";
  list.lastElementChild.replaceChildren();
  for (const reason of skipped) element(list.lastElementChild, "li", "", reason);
  summary();
}
function summary() {
  const { fresh, done } = plan();
  const total = fresh + (get("resendPosts").checked ? done : 0);
  get("senderResend").hidden = !done;
  get("senderResend").lastElementChild.textContent =
    "Kirim ulang " + done + " video yang sudah pernah dikirim";
  get("confirmSend").disabled = !total;
  get("confirmSend").textContent = total ? "Kirim " + total + " posting" : "Kirim";
}
get("resendPosts").onchange = summary;
get("cancelSend").onclick = () => sender.close();
get("confirmSend").onclick = async () => {
  get("confirmSend").disabled = true;
  get("senderError").textContent = "";
  try {
    const items = groups.flatMap(({ posts, targets }) =>
      targets.size
        ? posts.map(({ item, video }) => ({
            product: item.id,
            video: video.key,
            devices: [...targets],
          }))
        : [],
    );
    const result = await autofill.send(items, get("resendPosts").checked);
    const missed = [
      ...skipped.map((reason) => reason.split(" — ").at(-1)),
      ...result.skipped.map((item) => item.reason),
    ];
    sender.close();
    notify(
      result.sent +
        " posting dikirim" +
        (missed.length
          ? ", " + missed.length + " dilewati: " + [...new Set(missed)].join(", ")
          : ""),
    );
    await changed();
  } catch (error) {
    get("senderError").textContent = error.message;
    summary();
  }
};
