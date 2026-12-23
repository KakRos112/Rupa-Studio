function createShopeeInbox(replacePhotos) {
  const select = document.getElementById("shopeeInbox");
  const status = document.getElementById("importStatus");
  let latest,
    loading = false,
    drafts = [],
    revision = 0;
  const selectionKey = "rupa-selected-shopee";
  function detach() {
    revision++;
    select.value = "";
    status.textContent = "";
    localStorage.removeItem(selectionKey);
  }
  async function receive(id, restoring = false, stayOnPage = false) {
    const draft = drafts.find((row) => row.id === id);
    const current = ++revision;
    if (!draft) return detach();
    status.textContent = "Memuat foto Shopee…";
    try {
      const photos = await Promise.all(
        Array.from({ length: draft.count }, async (_, i) => {
          const response = await fetch("/api/shopee/" + id + "/" + i);
          if (!response.ok) throw Error();
          return new File(
            [await response.blob()],
            "shopee-" + (i + 1) + ".webp",
            { type: "image/webp" },
          );
        }),
      );
      if (current !== revision) return;
      if (!restoring) document.getElementById("productTitle").value = draft.title;
      replacePhotos(photos);
      select.value = id;
      localStorage.setItem(selectionKey, id);
      localStorage.setItem("rupa-last-shopee", latest);
      if (restoring) {
        status.textContent = "";
        return;
      }
      if (!stayOnPage && location.hash !== "#studio") location.hash = "studio";
      status.textContent =
        photos.length +
        " foto dan judul diterima. Periksa varian sebelum membuat gambar.";
      requestAnimationFrame(()=>select.scrollIntoView({ block: "nearest" }));
    } catch {
      select.value = "";
      status.textContent = "Gagal memuat foto. Pilih kembali kiriman Shopee.";
    }
  }
  select.onchange = () => receive(select.value);
  document.getElementById("settings").addEventListener("reset", detach);
  document.addEventListener("products-removed", async ({detail:ids})=>{
    revision++;
    if(ids.includes(select.value)){
      detach();
      document.getElementById("productTitle").value="";
      replacePhotos([]);
    }
    try{
      const response=await fetch("/api/shopee/");
      drafts=await response.json();
      latest=drafts[0]?.id||null;
      const current=select.value;
      select.replaceChildren(new Option("Pilih kiriman sebelumnya",""),...drafts.map(d=>new Option(d.title,d.id)));
      select.value=current;
      document.getElementById("inboxLabel").hidden=!latest;
      if(latest)localStorage.setItem("rupa-last-shopee",latest);
      else localStorage.removeItem("rupa-last-shopee");
    }catch{status.textContent="Muat ulang untuk menyegarkan daftar kiriman.";}
  });
  return {
    detach,
    async sync(id) {
      if (!id || latest === id || loading) return;
      loading = true;
      try {
        const response = await fetch("/api/shopee/");
        if (!response.ok) throw Error();
        drafts = await response.json();
        const firstLoad = latest === undefined;
        latest = drafts[0]?.id;
        select.replaceChildren(
          new Option("Pilih kiriman sebelumnya", ""),
          ...drafts.map((d) => new Option(d.title, d.id)),
        );
        document.getElementById("inboxLabel").hidden = false;
        if (latest !== localStorage.getItem("rupa-last-shopee"))
          await receive(latest, false, firstLoad && !!location.hash);
        else if (localStorage.getItem(selectionKey))
          await receive(localStorage.getItem(selectionKey), true);
      } catch {
        status.textContent = "Kotak masuk Shopee belum tersedia.";
      } finally {
        loading = false;
      }
    },
  };
}
