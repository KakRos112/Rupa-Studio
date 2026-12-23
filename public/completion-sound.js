const completionSound = (() => {
  const key = "rupa-pending-sound";
  let pendingId = sessionStorage.getItem(key);
  let context, buffer, checking = false;

  // Unlock audio during a user gesture, before waiting for the server.
  function prepare() {
    if (!window.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === "suspended") context.resume().catch(console.warn);
      buffer ??= fetch("/assets/audio/generate-complete.mp3")
        .then(response => response.arrayBuffer())
        .then(bytes => context.decodeAudioData(bytes))
        .catch(error => {
          console.warn("Audio gagal dimuat", error);
          buffer = null;
        });
    } catch (error) {
      console.warn("Audio tidak tersedia", error);
    }
  }

  function track(id) {
    pendingId = id;
    sessionStorage.setItem(key, id);
  }

  // Check the submitted job even if the user has since opened another result.
  async function check(activeId, getJob) {
    if (!pendingId || activeId === pendingId || checking) return;
    checking = true;
    const id = pendingId;
    try {
      const result = await getJob(id);
      if (pendingId !== id || result?.busy) return;
      pendingId = null;
      sessionStorage.removeItem(key);
      if (!result || result.error || !result.items.length) return;
      prepare();
      const audio = await buffer;
      if (!audio) return;
      const source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      source.start();
    } catch (error) {
      console.warn("Pemeriksaan notifikasi gagal", error);
    } finally {
      checking = false;
    }
  }

  if (pendingId) document.addEventListener("click", prepare, {once:true});
  return { prepare, track, check };
})();
