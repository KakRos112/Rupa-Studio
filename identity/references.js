const sharp = require("sharp");
const path = require("node:path");
const { detect } = require("./detector");

function identityOptions(input) {
  return {
    strictFace: input.strictFace !== "false",
    maskProducts: input.maskProducts !== "false",
    maskPose: input.maskPose !== "false",
  };
}

async function maskFaces(source, destination) {
  const { width, height, faces } = await detect(source);
  if (!faces.length) return 0;
  const layers = [];
  for (const { cx, cy, w, h } of faces) {
    const left = Math.max(0, Math.floor(cx - w * 0.56));
    const top = Math.max(0, Math.floor(cy - h * 0.54));
    const right = Math.min(width, Math.ceil(cx + w * 0.56));
    const bottom = Math.min(height, Math.ceil(cy + h * 0.54));
    const region = { left, top, width: right - left, height: bottom - top };
    // Strongly downsample only the face. Preserve corners around the collar.
    const tiny = await sharp(source)
      .extract(region)
      .resize(3, 4, { fit: "fill" })
      .png()
      .toBuffer();
    const ellipse = Buffer.from(
      `<svg width="${region.width}" height="${region.height}"><ellipse cx="${cx - left}" cy="${cy - top}" rx="${w * 0.56}" ry="${h * 0.54}" fill="white"/></svg>`,
    );
    const input = await sharp(tiny)
      .resize(region.width, region.height, { fit: "fill" })
      .ensureAlpha()
      .composite([{ input: ellipse, blend: "dest-in" }])
      .png()
      .toBuffer();
    layers.push({ input, left, top });
  }
  await sharp(source).composite(layers).png().toFile(destination);
  return faces.length;
}

async function prepareReferences(directory, job, options, signal) {
  const photos = [path.join(directory, "face.png")];
  const counts = [];
  async function append(name, enabled) {
    signal.throwIfAborted();
    const source = path.join(directory, name + ".png");
    const copy = path.join(directory, name + "-masked.png");
    const count = enabled ? await maskFaces(source, copy) : null;
    counts.push(count);
    photos.push(count ? copy : source);
  }
  for (let i = 0; i < job.products; i++)
    await append("product" + i, options.maskProducts);
  if (job.ref) await append("ref", options.maskPose);
  // Stays last so the image numbers of the products and pose do not shift.
  if (job.location) photos.push(path.join(directory, "location.png"));
  return { photos, counts };
}

const locationNumber = (job) => job.products + (job.ref ? 3 : 2);

function sceneDirection(job) {
  if (!job.location)
    return "Setting: " + job.place + ". Lighting: " + job.light + ".";
  const place = "the location in Image " + locationNumber(job);
  return (
    "Setting: " + place + ". Lighting: " +
    (job.light === "Ikuti referensi" ? "match " + place : job.light) + "."
  );
}

function imageRoles(job, options, counts) {
  const roles = [
    "Image 1 is the primary model portrait. Preserve its facial features, hair and skin texture.",
  ];
  if (options.strictFace)
    roles.push(
      "Highest identity priority: Image 1 is the ONLY source of facial identity. Depict the same individual, including age, face shape, eye spacing, eyelids, brows, nose, lips, jawline, hairline, skin tone and natural asymmetries. No beautification, face averaging, or transfer of identity or hairstyle from any other image.",
    );
  for (let i = 0; i < job.products; i++)
    roles.push(
      "Image " +
        (i + 2) +
        " is a product reference only. Match its item, fabric, colors, patterns, logos, cut, fit and scale. Ignore the wearer's appearance.",
    );
  if (job.ref)
    roles.push(
      "Image " +
        (job.products + 2) +
        (job.location
          ? " is the pose reference only. Use its posture and composition subject to the chosen settings. Ignore its background, environment, lighting and the person's identity."
          : " is the pose and scene reference only. Use its posture, environment, lighting and composition subject to the chosen settings. Ignore the person's identity."),
    );
  if (job.location)
    roles.push(
      "Image " +
        locationNumber(job) +
        " is the location reference only. Place the model naturally inside this same place, matching its architecture, furniture, materials, colors and perspective, with correct scale and contact shadows. Adapt the camera position to the requested framing. Leave out any people, text overlays or watermarks in it.",
    );
  if (counts.some((n) => n > 0))
    roles.push(
      "Blurred regions are intentional exclusions in the inputs. Render a natural, sharp face using Image 1. Never copy the blur.",
    );
  return roles.join("\n");
}
module.exports = { identityOptions, prepareReferences, imageRoles, sceneDirection };
