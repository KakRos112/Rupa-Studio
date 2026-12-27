function createInputGallery() {
  const get = (id) => document.getElementById(id);
  const dialog = get("inputGallery");
  const titles = { face: "Galeri wajah model", ref: "Galeri referensi", location: "Galeri tempat" };
  const pending = new Map();
  let openVersion = 0;
  let statusTimer;

  function notify(message) {
    const notice = get("savedNotice");
    notice.textContent = message;
    notice.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (notice.hidden = true), 4000);
  }
  async function request(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw Error((await response.text()).slice(0, 150));
    return response;
  }
  function save(kind, photo) {
    const previous = pending.get(kind) || Promise.resolve();
    const next = previous
      .then(async () => {
        const data = new FormData();
        data.append("photo", photo, photo.name || "foto.png");
        await request("/api/gallery/" + kind, {
          method: "POST",
          headers: { "X-Rupa": "1" },
          body: data,
        });
      })
      .catch((error) =>
        notify("Foto belum tersimpan di galeri. " + error.message),
      );
    pending.set(kind, next);
    return next;
  }
  get("closeInputGallery").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!dialog.open) openVersion++;
  });
  async function open(kind, choose) {
    const version = ++openVersion;
    const list = get("inputGalleryPhotos");
    const status = get("inputGalleryStatus");
    get("inputGalleryTitle").firstChild.textContent = titles[kind] + " ";
    list.replaceChildren();
    status.textContent = "Memuat galeri…";
    dialog.showModal();
    try {
      await pending.get(kind);
      const photos = await (
        await request("/api/gallery/" + kind, { cache: "no-store" })
      ).json();
      if (version !== openVersion || !dialog.open) return;
      status.textContent = photos.length
        ? photos.length + " foto · Klik foto untuk menggunakan"
        : "Belum ada foto. Unggah atau tempel foto di Studio untuk mengisi galeri.";
      for (const photo of photos) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gallery-tile";
        const image = document.createElement("img");
        image.src = photo.thumbnail;
        image.loading = "lazy";
        image.alt = titles[kind];
        const label = document.createElement("small");
        label.textContent = new Date(photo.time).toLocaleDateString("id-ID");
        button.append(image, label);
        const item = document.createElement("div");
        item.className = "gallery-item";
        const openPhoto = document.createElement("a");
        openPhoto.className = "gallery-open-tab";
        openPhoto.href = photo.url;
        openPhoto.target = "_blank";
        openPhoto.rel = "noopener noreferrer";
        openPhoto.title = "Buka foto di tab baru";
        openPhoto.setAttribute("aria-label", openPhoto.title);
        const arrow = document.createElement("i");
        arrow.style.setProperty("--icon", "url(/icons/arrow-up-right.svg)");
        openPhoto.append(arrow);
        item.append(button, openPhoto);
        list.append(item);
        button.onclick = async () => {
          for (const tile of list.querySelectorAll(".gallery-tile")) tile.disabled = true;
          status.textContent = "Memuat foto terpilih…";
          try {
            const blob = await (await request(photo.url)).blob();
            if (version !== openVersion || !dialog.open) return;
            choose(new File([blob], photo.id + ".png", { type: "image/png" }));
            dialog.close();
          } catch (error) {
            if (version !== openVersion || !dialog.open) return;
            status.textContent = error.message;
            for (const tile of list.querySelectorAll(".gallery-tile")) tile.disabled = false;
          }
        };
      }
    } catch (error) {
      if (version === openVersion && dialog.open)
        status.textContent = error.message;
    }
  }
  return { save, open };
}
