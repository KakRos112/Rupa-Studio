const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

// Older jobs have no import ID. Only link a unique match of title and all inputs.
async function matchLegacy(job, rows, root, readPhoto) {
  if (!job.product?.title || !job.products) return null;
  const matches = [];
  for (const row of rows) {
    if (row.title !== job.product.title || row.count !== job.products) continue;
    let same = true;
    for (let i = 0; i < row.count; i++) {
      const stored = readPhoto(row.id, i);
      if (!stored) {
        same = false;
        break;
      }
      const png = await sharp(Buffer.from(stored.bytes))
        .rotate()
        .resize(2560, 2560, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      const input = await fs.readFile(
        path.join(root, job.id, "product" + i + ".png"),
      );
      if (!png.equals(input)) {
        same = false;
        break;
      }
    }
    if (same) matches.push(row.id);
  }
  return matches.length === 1 ? matches[0] : null;
}

module.exports = function resultIndex(root, jobs, archive, readPhoto) {
  const previous = archive.all();
  const ready = (async () => {
    for (const job of jobs.values()) {
      if (job.shopeeId !== undefined) continue;
      job.shopeeId = await matchLegacy(job, previous, root, readPhoto).catch(
        () => null,
      );
    }
  })();
  return async () => {
    await ready;
    const rows = archive.all().map((row) => ({ ...row, results: [] }));
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const job of [...jobs.values()].sort((a, b) => b.time - a.time)) {
      const row = byId.get(job.shopeeId);
      if (row) row.results.push(...job.items.map((item) => item.url).reverse());
    }
    return rows;
  };
};
