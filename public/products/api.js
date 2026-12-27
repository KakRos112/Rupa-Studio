async function request(path = "", data, base = "products/") {
  const file = data instanceof Blob;
  const response = await fetch(
    "/api/shopee/" + base + path,
    data === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "Content-Type": file
              ? "application/octet-stream"
              : "application/json",
            "X-Rupa": "1",
          },
          body: file ? data : JSON.stringify(data),
        },
  );
  if (!response.ok) {
    const message = await response.text();
    // An HTML page means this server does not know the route: it runs older code.
    throw Error(
      /^\s*<!doctype/i.test(message)
        ? "Fitur ini belum aktif. Klik kanan ikon Rupa Studio di dekat jam lalu pilih Mulai ulang server, atau tutup jendela server dan jalankan Jalankan.bat lagi."
        : message.slice(0, 350),
    );
  }
  return path === "export" ? response.blob() : response.json();
}
export const products = {
  list: () => request(),
  edit: (id, data) => request(id + "/edit", data),
  label: (id, label, color) => request(id + "/label", { label, color }),
  caption: (id, format, replace = false) =>
    request(id + "/caption", { format, replace }),
  batch: (ids, format, replace) =>
    request("caption-batch", { ids, format, replace }),
  batchStatus: () => request("caption-batch"),
  stopBatch: () => request("caption-batch/stop", {}),
  remove: (ids) => request("remove", { ids }),
  export: (ids) => request("export", { ids }),
};
const post = (path, data) => request(path, data, "autofill/");
export const autofill = {
  devices: () => post("devices"),
  hide: (id) => post("devices/hide", { id }),
  send: (items, resend) => post("send", { items, resend }),
  cancel: (id) => post("cancel", { id }),
};
const video = (path, data) => request(path, data, "videos/");
export const videos = {
  list: () => video(""),
  info: (key) => video(key + "/info"),
  attach: (product, key, replace) => video("attach", { product, key, replace }),
  detach: (key) => video("detach", { key }),
  match: (product, file) =>
    video("match", {
      product,
      name: file.name,
      size: file.size,
      time: file.lastModified,
    }),
  upload: (product, file, group) =>
    video(
      "upload?" + new URLSearchParams({ product, name: file.name, group }),
      file,
    ),
  folder: (folder) => video("folder", { folder }),
  open: () => video("open", {}),
  url: (item, kind) =>
    "/api/shopee/videos/" + item.key + "/" + kind + "?v=" + item.stamp,
};
