function createImageEditor(submitEdit) {
  const get = (id) => document.getElementById(id);
  const dialog = get("imageEditor");
  const form = get("imageEditForm");
  const drop = get("editDrop");
  const preview = get("editReferencePreview");
  const type = get("editType");
  const notesInput = get("editNotes");
  let source, reference, objectUrl, flowSettings;

  function updateFlowSummary() {
    const summary = get("editFlowSummary");
    summary.hidden = !get("editAuto").checked;
    if (!flowSettings) return;
    const motion = get("motion").selectedOptions[0]?.textContent;
    const style = get("poseChoice").selectedOptions[0]?.textContent;
    summary.textContent =
      flowSettings.motion === "clone"
        ? "Clone Pose · " +
          (flowSettings.poseId ? style : "Pilih gaya di Studio") +
          " · " +
          flowSettings.duration +
          " detik"
        : motion + " · " + flowSettings.duration + " detik";
  }
  get("editAuto").addEventListener("change", updateFlowSummary);

  function updateNotesField(focus = false) {
    const custom = type.value === "custom";
    get("editNotesLabel").textContent = custom
      ? "Instruksi edit kustom (wajib diisi)"
      : "Prompt tambahan (opsional)";
    notesInput.required = custom;
    notesInput.placeholder = custom
      ? "Contoh: Ganti rok saja sesuai warna, model, panjang dan motif rok pada foto referensi. Pertahankan bagian lainnya."
      : "Contoh: Ganti rok saja mengikuti warna merah pada referensi.";
    if (custom && focus) notesInput.focus();
  }
  type.addEventListener("change", () => {
    message();
    updateNotesField(true);
  });

  function message(text = "") {
    get("editError").textContent = text;
    get("editError").hidden = !text;
  }
  function setReference(file) {
    if (
      file &&
      (!["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > 16 * 1024 * 1024)
    ) {
      message("Gunakan foto JPG, PNG, atau WebP hingga 16 MB.");
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    reference = file;
    objectUrl = file ? URL.createObjectURL(file) : "";
    preview.src = objectUrl;
    preview.hidden = !file;
    get("editRemove").hidden = !file;
    get("editDropHint").hidden = !!file;
    drop.classList.toggle("has-reference", !!file);
    message();
  }
  get("editUpload").onclick = () => get("editFile").click();
  get("editFile").onchange = (event) => {
    if (event.target.files[0]) setReference(event.target.files[0]);
    event.target.value = "";
  };
  get("editRemove").onclick = () => setReference(null);
  get("editPaste").onclick = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((type) =>
          ["image/png", "image/jpeg", "image/webp"].includes(type),
        );
        if (type) {
          setReference(await item.getType(type));
          return;
        }
      }
      message("Clipboard belum berisi gambar.");
    } catch {
      message("Klik kotak referensi lalu tekan Ctrl+V.");
    }
  };
  dialog.addEventListener("paste", (event) => {
    event.stopPropagation();
    const file = [...(event.clipboardData?.items || [])]
      .find((item) => item.kind === "file")
      ?.getAsFile();
    if (file) {
      event.preventDefault();
      setReference(file);
    }
  });
  drop.addEventListener("dragover", (event) => event.preventDefault());
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    if (event.dataTransfer.files[0]) setReference(event.dataTransfer.files[0]);
  });
  get("editClose").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!dialog.open) setReference(null);
  });

  form.onsubmit = (event) => {
    event.preventDefault();
    const notes = get("editNotes").value.trim();
    if (!reference && !notes)
      return message(
        "Tempel referensi produk atau tulis perubahan yang diinginkan.",
      );
    if (get("editType").value === "custom" && !notes)
      return message("Isi instruksi edit kustom.");
    const data = new FormData();
    if (reference) data.append("editReference", reference, "referensi-edit");
    data.append("type", get("editType").value);
    data.append("count", get("editCount").value);
    data.append("notes", notes);
    data.append("auto", get("editAuto").checked);
    if (get("editAuto").checked) {
      if (flowSettings.motion === "clone" && !flowSettings.poseId)
        return message(
          "Pilih gaya Clone Pose di Studio sebelum membuat prompt otomatis.",
        );
      for (const [key, value] of Object.entries(flowSettings))
        data.append(key === "notes" ? "flowNotes" : key, value);
    }
    for (const option of form.querySelectorAll(".edit-keep input"))
      data.append(option.name, option.checked);
    const route = "edit/" + source.id + "/" + source.index;
    dialog.close();
    submitEdit(route, data);
  };
  return {
    open(job, index, auto, selectedFlow) {
      source = { id: job.id, index };
      flowSettings = selectedFlow;
      form.reset();
      updateNotesField();
      setReference(null);
      get("editOriginal").src = job.items[index].url;
      get("editAuto").checked = auto;
      updateFlowSummary();
      dialog.showModal();
      drop.focus();
    },
  };
}
