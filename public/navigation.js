const pages = new Map([
  ["#studio", "studio"],
  ["#clone-pose", "clonePose"],
  ["#tersimpan", "library"],
  ["#produk", "catalog"],
  ["#pengaturan", "aiSettings"],
]);

function navigate() {
  const hash = pages.has(location.hash) ? location.hash : "#studio";
  for (const [key, id] of pages)
    document.getElementById(id).hidden = hash !== key;
  for (const link of document.querySelectorAll("#pages a, #settingsNav")) {
    if (link.hash === hash) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
  document.dispatchEvent(
    new CustomEvent("studio-page", { detail: pages.get(hash) }),
  );
}
window.addEventListener("hashchange", navigate);
navigate();
