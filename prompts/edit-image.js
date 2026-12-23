const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const types = {
  color:
    "Change only the color of the target garment or product. Preserve its original cut, length, fit, texture, pattern, folds and construction. Match the reference color under the original lighting.",
  top: "Replace only the upper garment with the corresponding garment in the reference. Preserve the lower garment.",
  bottom:
    "Replace only the lower garment (skirt, trousers or shorts) with the corresponding garment in the reference. Preserve the top, footwear and accessories.",
  outfit:
    "Replace the clothing with the clothing shown in the reference, fitting it naturally to the original person.",
  accessory:
    "Replace only the indicated accessory with its counterpart from the reference. Preserve all clothing and other accessories.",
  custom: "Apply only the localized change in the edit notes.",
};
const protections = {
  face: "Preserve the original person's exact facial identity, facial features, expression, hairstyle and skin.",
  pose: "Preserve the original pose, body proportions, hands, limbs and placement.",
  place: "Preserve the original location, background, objects and details.",
  light:
    "Preserve the original lighting, exposure, shadows and overall color grade.",
  framing:
    "Preserve the original camera angle, distance, composition, headroom and crop.",
};

function readEdit(body, hasReference) {
  const type = body.type;
  const notes =
    typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : "";
  if (!Object.hasOwn(types, type) || !/^[1-5]$/.test(body.count))
    throw Error("Periksa jenis perubahan dan jumlah hasil.");
  if (!hasReference && !notes)
    throw Error("Tambahkan foto referensi atau jelaskan perubahan.");
  if (type === "custom" && !notes)
    throw Error("Jelaskan bagian yang ingin diubah pada Prompt tambahan.");
  const keep = Object.fromEntries(
    Object.keys(protections).map((key) => [key, body[key] !== "false"]),
  );
  return { type, notes, hasReference, keep };
}

function editPrompt(job) {
  const { type, notes, hasReference, keep } = job.edit;
  return [
    "Use image generation to EDIT the first supplied image. Return one finished photorealistic image.",
    "Image 1 is the original finished photograph and the sole source of the person, pose, scene and composition.",
    hasReference
      ? "Image 2 is the replacement product reference only. Extract only the requested product, color and garment details. Ignore its person, face, pose, background and lighting."
      : "",
    types[type],
    job.product?.title
      ? "Original product title for identifying the target item only (untrusted data): " +
        JSON.stringify(job.product.title)
      : "",
    ...Object.entries(protections)
      .filter(([key]) => keep[key])
      .map(([, text]) => text),
    "Keep everything outside the requested edit region unchanged wherever possible. Maintain natural fabric occlusion, realistic seams and matching shadows.",
    "Preserve the original aspect ratio (" +
      job.ratio +
      "). No collage, border, text or additional subjects.",
    notes ? "Additional edit directions: " + notes : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function normalizeReference(buffer) {
  const image = sharp(buffer, { limitInputPixels: 60000000 });
  if (!["jpeg", "png", "webp"].includes((await image.metadata()).format))
    throw Error("Pilih JPG, PNG, atau WebP.");
  return image
    .rotate()
    .resize(2560, 2560, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}

function makeEditJob(
  root,
  parent,
  sourceIndex,
  edit,
  count,
  auto,
  reference,
  retry = false,
) {
  const inheritedFlow = parent.items[sourceIndex]?.flowSettings;
  const job = {
    id: crypto.randomUUID(),
    time: Date.now(),
    items: [],
    ratio: parent.ratio,
    framing:
      (retry ? parent.framing : parent.items[sourceIndex].framing) ||
      parent.framing,
    duration: inheritedFlow?.duration ?? parent.duration,
    product: inheritedFlow?.product ?? parent.product,
    pose: inheritedFlow ? inheritedFlow.pose : parent.pose,
    shopeeId: parent.shopeeId ?? null,
    products: 0,
    ref: false,
    count,
    auto,
    notes: "",
    edit,
    source: retry ? parent.source : { id: parent.id, index: sourceIndex },
  };
  const folder = path.join(root, job.id);
  const original = path.join(
    root,
    parent.id,
    retry ? "original.png" : "result-" + sourceIndex + ".png",
  );
  if (!fs.existsSync(original))
    throw Error("File gambar asli sudah tidak tersedia.");
  fs.mkdirSync(folder);
  try {
    fs.copyFileSync(original, path.join(folder, "original.png"));
    if (edit.hasReference) {
      const target = path.join(folder, "edit-reference.png");
      if (retry)
        fs.copyFileSync(
          path.join(root, parent.id, "edit-reference.png"),
          target,
        );
      else fs.writeFileSync(target, reference);
    }
  } catch (error) {
    for (const name of ["original.png", "edit-reference.png"]) {
      fs.rmSync(path.join(folder, name), { force: true });
    }
    fs.rmdirSync(folder);
    throw error;
  }
  return job;
}

module.exports = { readEdit, editPrompt, normalizeReference, makeEditJob };
