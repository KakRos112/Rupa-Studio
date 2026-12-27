(() => {
  const button = $("quotaBtn"),
    panel = $("quotaPanel"),
    refresh = $("quotaRefresh");
  let inFlight = false,
    queued = false,
    lastChecked = 0;

  function toggle(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open && Date.now() - lastChecked > 60000) load();
  }
  button.onclick = () => toggle(panel.hidden);
  document.addEventListener("click", (e) => {
    if (!$("quota").contains(e.target)) toggle(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      toggle(false);
      button.focus();
    }
  });
  function countdown() {
    for (const node of panel.querySelectorAll("[data-reset]")) {
      const seconds = Math.ceil(
        (Number(node.dataset.reset) - Date.now()) / 1000,
      );
      if (seconds <= 0) {
        node.textContent = "Menunggu pembaruan batas";
        continue;
      }
      const days = Math.floor(seconds / 86400);
      const time = [
        Math.floor(seconds / 3600) % 24,
        Math.floor(seconds / 60) % 60,
        seconds % 60,
      ]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
      node.textContent = "Reset dalam " + (days ? days + " hari " : "") + time;
    }
  }
  function color(left) {
    return left > 50 ? "#159c72" : left >= 20 ? "#d99a13" : "#dc414c";
  }
  function display(data) {
    const rows = $("quotaRows"),
      tips = [];
    rows.replaceChildren();
    const plan = data.plan || "";
    $("quotaPlan").textContent = plan
      ? "ChatGPT " + plan[0].toUpperCase() + plan.slice(1)
      : "";
    $("quotaCredit").textContent = data.credits ?? "—";
    const limits = data.windows.slice().sort((a, b) => a.minutes - b.minutes);
    for (const { minutes, remaining, reset } of limits) {
      const name =
        minutes === 10080
          ? "Batas mingguan"
          : "Batas " +
            (minutes % 60 ? minutes + " menit" : minutes / 60 + " jam");
      tips.push(name + " · tersisa " + remaining + "%");
      const line = el("div", rows);
      line.className = "quota-line";
      el("span", line, name);
      el("b", line, remaining + "% tersisa");
      const track = el("div", rows);
      track.className = "quota-track";
      const bar = el("div", track);
      bar.style.width = remaining + "%";
      bar.style.background = color(remaining);
      const timer = el("small", rows, "Waktu reset belum tersedia");
      if (reset) {
        timer.dataset.reset = reset;
        timer.title = new Date(reset).toLocaleString("id-ID");
      }
    }
    const main = limits.find((w) => w.minutes === 300) || limits[0];
    $("quotaRing").style.background = main
      ? "conic-gradient(" +
        color(main.remaining) +
        " " +
        main.remaining +
        "%, #e6e5ee 0)"
      : "";
    $("quotaTip").textContent = tips.join("\n") || "Batas belum tersedia";
    lastChecked = data.checked;
    $("quotaNote").textContent =
      "Diperbarui " + new Date(lastChecked).toLocaleTimeString("id-ID");
    countdown();
  }
  async function load(force = false) {
    if (inFlight) {
      queued ||= force;
      return;
    }
    inFlight = refresh.disabled = true;
    // Codex may be asleep, so the first check after opening the page can take a moment.
    const connecting = !lastChecked;
    $("quotaRing").classList.toggle("loading", connecting || force);
    if (connecting) {
      $("status").classList.add("connecting");
      $("status").textContent = "Menghubungkan ke ChatGPT…";
    }
    $("quotaNote").textContent = "Memeriksa kuota…";
    try {
      const response = await fetch("/api/quota" + (force ? "?refresh=1" : ""), {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      display(await response.json());
    } catch {
      $("quotaNote").textContent = lastChecked
        ? "Gagal memperbarui. Data terakhir " +
          new Date(lastChecked).toLocaleTimeString("id-ID")
        : "Kuota belum tersedia. Cek koneksi dan login Codex.";
      $("quotaTip").textContent = $("quotaNote").textContent;
      $("quotaRing").style.background = "";
    } finally {
      inFlight = refresh.disabled = false;
      $("quotaRing").classList.remove("loading");
      if (connecting) {
        $("status").classList.remove("connecting");
        window.refresh();
      }
      if (queued) {
        queued = false;
        load(true);
      }
    }
  }
  refresh.onclick = () => load(true);
  document.addEventListener("quota-refresh", () => load(true));
  setInterval(() => {
    if (!panel.hidden) countdown();
  }, 1000);
  setInterval(() => load(), 60000);
  load();
})();
