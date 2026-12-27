import { products } from "./api.js";

const get = (id) => document.getElementById(id);
const presets = {
  Kuning: "#f5c518",
  Oranye: "#f08a24",
  Merah: "#e5484d",
  Pink: "#e54c9b",
  Ungu: "#8e4ec6",
  Biru: "#3b82f6",
  Tosca: "#12a594",
  Hijau: "#46a758",
  Abu: "#8b8d98",
};
const dialog = get("labelEditor"),
  text = get("labelText"),
  preview = get("labelPreview"),
  radios = [];
let saved = () => {},
  notify = () => {},
  editing,
  color;

export function setupLabels(options) {
  ({ saved, notify } = options);
}
function element(parent, tag, className, content) {
  const child = document.createElement(tag);
  if (className) child.className = className;
  if (content !== undefined) child.textContent = content;
  parent.append(child);
  return child;
}

/** Tints the row and puts the label text below the product code. */
export function showLabel(tr, cell, item) {
  if (!item.color) return;
  tr.classList.add("labelled");
  tr.style.setProperty("--label", item.color);
  if (item.label) element(cell, "span", "product-label", item.label);
}

for (const [name, value] of Object.entries(presets)) {
  const choice = element(get("labelColors"), "label");
  choice.title = name;
  choice.style.setProperty("--label", value);
  const radio = element(choice, "input");
  radio.type = "radio";
  radio.name = "labelColor";
  radio.value = value;
  radio.setAttribute("aria-label", name);
  radio.onchange = () => choose(value);
  radios.push(radio);
}
const customBox = element(get("labelColors"), "label", "custom-color");
element(customBox, "span", "", "Warna lain");
const custom = element(customBox, "input");
custom.type = "color";
custom.id = "customColor";
custom.setAttribute("aria-label", "Warna lain");
custom.oninput = () => choose(custom.value);

function choose(value) {
  color = value.toLowerCase();
  for (const radio of radios) radio.checked = radio.value === color;
  const own = !radios.some((radio) => radio.checked);
  customBox.classList.toggle("chosen", own);
  customBox.style.setProperty("--label", color);
  custom.value = color;
  showPreview();
}
function showPreview() {
  preview.style.setProperty("--label", color);
  preview.firstElementChild.textContent = text.value.trim() || "Tanpa teks";
}
text.oninput = showPreview;

export function openLabel(item, rows) {
  editing = item;
  get("labelProduct").textContent = item.code + " · " + item.title;
  get("labelError").textContent = "";
  get("removeLabel").hidden = !item.color;
  text.value = item.label;
  const used = new Map(
    rows
      .filter((row) => row.label && row.color)
      .map((row) => [row.label + row.color, row]),
  );
  get("usedLabels").replaceChildren();
  for (const { label, color } of used.values()) {
    const chip = element(get("usedLabels"), "button", "product-label", label);
    chip.type = "button";
    chip.style.setProperty("--label", color);
    chip.onclick = () => {
      text.value = label;
      choose(color);
    };
  }
  choose(item.color || presets.Kuning);
  dialog.showModal();
  text.focus();
}
async function save(label, value) {
  get("labelError").textContent = "";
  try {
    saved(await products.label(editing.id, label, value));
    dialog.close();
    notify(value ? "Label tersimpan" : "Label dihapus");
  } catch (error) {
    get("labelError").textContent = error.message;
  }
}
get("labelForm").onsubmit = (event) => {
  event.preventDefault();
  save(text.value.trim(), color);
};
get("removeLabel").onclick = () => save("", "");
get("closeLabel").onclick = () => dialog.close();
