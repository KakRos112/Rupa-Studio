async function request(path = "", data) {
  const response = await fetch(
    "/api/shopee/products/" + path,
    data === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Rupa": "1" },
          body: JSON.stringify(data),
        },
  );
  if (!response.ok) throw Error((await response.text()).slice(0, 350));
  return path === "export" ? response.blob() : response.json();
}
export const products = {
  list: () => request(),
  edit: (id, data) => request(id + "/edit", data),
  caption: (id, format, replace = false) =>
    request(id + "/caption", { format, replace }),
  batch: (ids, format, replace) =>
    request("caption-batch", { ids, format, replace }),
  batchStatus: () => request("caption-batch"),
  stopBatch: () => request("caption-batch/stop", {}),
  remove: (ids) => request("remove", { ids }),
  export: (ids) => request("export", { ids }),
};
