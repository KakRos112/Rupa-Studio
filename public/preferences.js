// Store concept settings per browser profile, independently of photos and jobs.
function rememberStudioSettings(form, choices) {
  const key = "rupa-studio.settings.v1";
  const fields = Array.from(form.querySelectorAll(
    "select:not(#shopeeInbox), input[type=checkbox], #scene input[type=text], #notes, #productTitle"
  )).filter(field => field.id);

  function save() {
    const values = {...choices};
    for (const field of fields) {
      values[field.id] = field.type === "checkbox" ? field.checked : field.value;
    }
    try {
      localStorage.setItem(key, JSON.stringify(values));
    } catch {
      console.warn("Browser tidak dapat menyimpan pengaturan Studio.");
    }
  }

  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    saved = null;
  }
  if (saved && typeof saved === "object") {
    for (const field of fields) {
      const value = saved[field.id];
      if (field.type === "checkbox") {
        if (typeof value === "boolean") field.checked = value;
      } else if (typeof value === "string") {
        if (field.options && !Array.from(field.options).some(o => o.value === value)) continue;
        field.value = field.maxLength > 0 ? value.slice(0, field.maxLength) : value;
      }
    }
    for (const name of Object.keys(choices)) {
      const buttons = document.getElementById(name).children;
      Array.from(buttons).find(b => b.textContent.trim() === String(saved[name]))?.click();
    }
    for (const name of ["place", "light", "auto"]) {
      document.getElementById(name).dispatchEvent(new Event("change"));
    }
  }
  const onEdit = event => {
    if (fields.includes(event.target)) save();
  };
  form.addEventListener("input", onEdit);
  form.addEventListener("change", onEdit);
  form.addEventListener("click", event => {
    if (event.target.closest(".choices button")) save();
  });
  return save;
}
