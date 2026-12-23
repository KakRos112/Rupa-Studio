const fs = require("node:fs");
const path = require("node:path");

function initializeData(root, seed) {
  if (fs.existsSync(root)) return;
  if (!seed || !fs.existsSync(seed)) {
    fs.mkdirSync(root, { recursive: true });
    return;
  }
  const parent = path.dirname(path.resolve(root));
  const staging = fs.mkdtempSync(path.join(parent, ".rupa-seed-"));
  try {
    fs.cpSync(seed, staging, { recursive: true });
    fs.renameSync(staging, root);
  } catch (error) {
    // The staging directory is created directly under the data parent.
    if (path.dirname(path.resolve(staging)) === parent && fs.existsSync(staging))
      fs.rmSync(staging, { recursive: true, force: true });
    if (!fs.existsSync(root)) throw error;
  }
}

module.exports = { initializeData };
