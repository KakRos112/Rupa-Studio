const path = require("node:path");
const sharp = require("sharp");
const ort = require("onnxruntime-node");

// OpenCV YuNet 2023mar, fixed input size. Box coordinates use the original photo.
const size = 640;
const plane = size * size;
let engine;

async function detectAtScale(photo, width, height, side) {
  engine ??= ort.InferenceSession.create(
    path.join(__dirname, "../models/yunet/detector.onnx"),
    { intraOpNumThreads: 2, executionProviders: ["cpu"] },
  );
  const scale = side / Math.max(width, height);
  const { data, info } = await sharp(photo)
    .resize(side, side, { fit: "inside" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const left = Math.floor((size - info.width) / 2);
  const top = Math.floor((size - info.height) / 2);
  const input = new Float32Array(plane * 3);
  // Model expects BGR planes with pixel values in [0,255].
  for (let y = 0, p = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const offset = (y + top) * size + x + left;
      input[2 * plane + offset] = data[p++];
      input[plane + offset] = data[p++];
      input[offset] = data[p++];
    }
  }
  const output = await (
    await engine
  ).run({ input: new ort.Tensor("float32", input, [1, 3, size, size]) });
  const found = [];
  for (const stride of [8, 16, 32]) {
    const classes = output["cls_" + stride].data;
    const objects = output["obj_" + stride].data;
    const boxes = output["bbox_" + stride].data;
    const cols = size / stride;
    for (let i = 0; i < classes.length; i++) {
      const score = Math.sqrt(classes[i] * objects[i]);
      if (!(score >= 0.65)) continue;
      const cx = (((i % cols) + boxes[4 * i]) * stride - left) / scale;
      const cy =
        ((Math.floor(i / cols) + boxes[4 * i + 1]) * stride - top) / scale;
      const w = (Math.exp(boxes[4 * i + 2]) * stride) / scale;
      const h = (Math.exp(boxes[4 * i + 3]) * stride) / scale;
      if (cx > 0 && cx < width && cy > 0 && cy < height)
        found.push({ cx, cy, w, h, score });
    }
  }
  return found;
}

function overlaps(a, b) {
  const dx = Math.min(a.w, b.w, (a.w + b.w) / 2 - Math.abs(a.cx - b.cx));
  const dy = Math.min(a.h, b.h, (a.h + b.h) / 2 - Math.abs(a.cy - b.cy));
  const intersection = Math.max(0, dx) * Math.max(0, dy);
  return intersection / (a.w * a.h + b.w * b.h - intersection) > 0.3;
}

async function detect(photo) {
  const { width, height } = await sharp(photo).metadata();
  const boxes = await detectAtScale(photo, width, height, size);
  // A smaller input helps with close-up portraits.
  if (!boxes.length)
    boxes.push(...(await detectAtScale(photo, width, height, size / 2)));
  const faces = [];
  for (const box of boxes.sort((a, b) => b.score - a.score)) {
    if (!faces.some((face) => overlaps(face, box))) faces.push(box);
  }
  return { width, height, faces };
}
module.exports = { detect };
