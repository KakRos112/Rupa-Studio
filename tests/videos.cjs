// Run with: node tests/videos.cjs (needs FFmpeg and Chrome; uses a temporary database and folder)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const sharp = require("sharp");
const { chromium } = require("playwright-core");

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rupa-video-"));
const folder = path.join(scratch, "Siap Posting");
fs.mkdirSync(folder);
process.env.RUPA_DATA = path.join(scratch, "data");
fs.mkdirSync(process.env.RUPA_DATA);
process.env.RUPA_PORT = "3288";
process.env.RUPA_VIDEOS = folder;
require.cache[require.resolve("../bridge")] = { exports: async () => true };
Object.assign(require("../bridge"), {
  models: async () => [],
  reset() {},
  readQuota: async () => ({ windows: [] }),
});
require("../server");

const base = "http://127.0.0.1:3288/api/shopee/";
const headers = { "X-Rupa": "1", "Content-Type": "application/json" };
const get = async (url) => (await fetch(base + url)).json();
const post = (url, data) =>
  fetch(base + url, { method: "POST", headers, body: JSON.stringify(data) });
const video = (name, seconds, color) =>
  execFileSync("ffmpeg", [
    ..."-v error -y -f lavfi -i".split(" "),
    `color=${color}:s=270x480:d=${seconds}`,
    ..."-c:v libx264 -pix_fmt yuv420p".split(" "),
    path.join(folder, name),
  ]);

(async () => {
  const photo = await sharp({
    create: { width: 80, height: 100, channels: 3, background: "#a893eb" },
  })
    .png()
    .toBuffer();
  const ids = [];
  for (const title of ["Tas", "Rok", "Topi"]) {
    const data = new FormData();
    ids.push(crypto.randomUUID());
    data.append("id", ids.at(-1));
    data.append("title", title);
    data.append("photos", new Blob([photo]), "a.png");
    const response = await fetch(base + "import", {
      method: "POST",
      body: data,
      headers: { "X-Rupa": "1" },
    });
    assert.equal(response.status, 200);
  }
  video("P001.mp4", 3, "red");
  video("p001-2 tas.mp4", 2, "blue");
  video("P0011.mp4", 1, "green");
  video("P002x.mp4", 1, "gray");
  video("lagu baru.mp4", 65, "orange");
  fs.writeFileSync(path.join(folder, "catatan.txt"), "x");

  let rows = await get("products");
  const row = (title) => rows.find((item) => item.title === title);
  assert.deepEqual(rows.map((item) => item.code), ["P003", "P002", "P001"]);
  assert.deepEqual(
    row("Tas").videos.map((item) => item.name),
    ["P001.mp4", "p001-2 tas.mp4"],
  );
  assert.equal(row("Rok").videos.length, 0);
  assert.equal((await get("videos")).items.length, 3);
  console.log("PASS names attach by exact code only");

  // One subfolder per page; the same name may exist in each of them.
  for (const name of ["Nona Risa", "Nanakoot"]) {
    fs.mkdirSync(path.join(folder, name));
    video(name + "/P002.mp4", 1, "teal");
  }
  rows = await get("products");
  assert.deepEqual(
    row("Rok").videos.map((item) => item.group).sort(),
    ["Nanakoot", "Nona Risa"],
  );
  fs.renameSync(path.join(folder, "Nanakoot/P002.mp4"), path.join(folder, "P002.mp4"));
  rows = await get("products");
  assert.deepEqual(
    row("Rok").videos.map((item) => [item.group, item.missing]).sort(),
    [["", false], ["Nona Risa", false]],
  );
  for (const name of ["P002.mp4", "Nona Risa/P002.mp4"])
    fs.rmSync(path.join(folder, name));
  for (const item of row("Rok").videos) await post("videos/detach", { key: item.key });
  video("Nona Risa/P001-3.mp4", 1, "teal");
  rows = await get("products");
  assert.equal(row("Rok").videos.length, 0);
  assert.equal(row("Tas").videos.at(-1).group, "Nona Risa");
  console.log("PASS subfolders per page and moved files");

  const [first] = row("Tas").videos;
  const part = await fetch(base + "videos/" + first.key + "/file", {
    headers: { Range: "bytes=0-9" },
  });
  assert.equal(part.status, 206);
  assert.equal((await fetch(base + "videos/" + "0".repeat(40) + "/file")).status, 404);
  assert.equal((await post("videos/attach", { product: ids[1], key: first.key })).status, 409);
  assert.equal((await post("videos/folder", { folder: "relatif" })).status, 400);
  assert.equal(
    (
      await fetch(base + "videos/detach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
    403,
  );
  console.log("PASS range requests and rejected input");

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 850 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:3288/#produk");
    const line = (title) => page.locator("#productRows tr", { hasText: title });
    await page.waitForFunction(
      () => document.querySelectorAll(".video-thumb small").length === 3,
    );
    await line("Rok").locator(".add-video").click();
    const choice = page.locator("#videoChoices button", { hasText: "lagu baru" });
    await choice.locator("small", { hasText: "1:05" }).waitFor();
    await page.screenshot({ path: path.join(scratch, "pilih.png") });
    await page.click('[aria-label="Putar lagu baru.mp4"]');
    await page.waitForFunction(() => document.querySelector("#videoScreen").currentTime > 0);
    await page.click("#closeVideo");
    assert.equal(await line("Rok").locator(".video-tile").count(), 0);
    await page.click('[aria-label="Putar lagu baru.mp4"]');
    await page.screenshot({ path: path.join(scratch, "putar-dulu.png") });
    await page.click("#attachVideo");
    await line("Rok").locator(".video-tile").waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".video-tile img").length === 4);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(scratch, "daftar.png") });
    await page.selectOption("#videoFilter", "none");
    assert.equal(await page.locator("#productRows tr").count(), 1);
    await page.selectOption("#videoFilter", "ready");
    assert.equal(await page.locator("#productRows tr").count(), 2);
    await page.selectOption("#videoFilter", "");

    await line("Rok").locator(".video-tile").click();
    await page.waitForFunction(() => document.querySelector("#videoScreen").currentTime > 0);
    await page.screenshot({ path: path.join(scratch, "putar.png") });
    await page.click("#closeVideo");
    console.log("PASS add, filter, play");

    // Tabs per page folder, remembered for the next product, with long lists split up.
    fs.mkdirSync(path.join(folder, "Banyak"));
    for (let i = 1; i <= 30; i++)
      fs.copyFileSync(path.join(folder, "P0011.mp4"), path.join(folder, "Banyak", "klip" + i + ".mp4"));
    await line("Topi").locator(".add-video").click();
    const tab = (name) => page.locator("#videoTabs button", { hasText: name });
    const choices = page.locator(".video-choice");
    await tab("Semua (32)").waitFor();
    await tab("Banyak (30)").click();
    assert.equal(await choices.count(), 24);
    await page.click(".more-choices");
    assert.equal(await choices.count(), 30);
    await page.screenshot({ path: path.join(scratch, "tab.png") });
    await page.click("#closeVideoPicker");
    await line("Tas").locator(".more-video").click();
    await page.waitForFunction(() => document.querySelector('#videoTabs [aria-pressed="true"]')?.textContent === "Banyak (30)");
    await tab("Tanpa folder FP (2)").click();
    assert.equal(await choices.count(), 2);
    await page.click("#closeVideoPicker");
    fs.rmSync(path.join(folder, "Banyak"), { recursive: true });
    await page.evaluate(() => localStorage.removeItem("rupa-video-group"));
    console.log("PASS tabs per page folder");

    const outside = path.join(scratch, "Hasil edit.mp4");
    fs.copyFileSync(path.join(folder, "p001-2 tas.mp4"), outside);
    const inside = path.join(folder, "P0011.mp4");
    const drop = async (title, name, file) => {
      const data = await page.evaluateHandle(
        ([name, base64, lastModified]) => {
          const transfer = new DataTransfer();
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          transfer.items.add(new File([bytes], name, { lastModified }));
          return transfer;
        },
        [name, fs.readFileSync(file).toString("base64"), Math.round(fs.statSync(file).mtimeMs)],
      );
      const cell = line(title).locator(".video-cell");
      for (const type of ["dragenter", "dragover", "drop"])
        await cell.dispatchEvent(type, { dataTransfer: data });
    };
    const count = () => fs.readdirSync(folder, { recursive: true }).length;
    const before = count();
    await drop("Topi", "P0011.mp4", inside);
    await line("Topi").locator(".video-tile").waitFor();
    assert.equal(count(), before);
    await drop("Topi", "Hasil edit.mp4", outside);
    await page.locator("#videoGroups button", { hasText: "Nona Risa" }).waitFor();
    await page.screenshot({ path: path.join(scratch, "simpan.png") });
    await page.locator("#videoGroups button", { hasText: "Nona Risa" }).click();
    await line("Topi").locator(".video-tile").nth(1).waitFor();
    await drop("Topi", "Hasil edit.mp4", outside);
    await page.locator("#videoGroups button", { hasText: "Nona Risa" }).click();
    await line("Topi").locator(".video-tile").nth(2).waitFor();
    for (const name of ["P003.mp4", "P003-2.mp4"])
      assert.ok(fs.readFileSync(path.join(folder, "Nona Risa", name)).equals(fs.readFileSync(outside)));
    await drop("Topi", "Hasil edit.mp4", outside);
    await page.click("#cancelVideoSave");
    await drop("Topi", "catatan.txt", path.join(folder, "catatan.txt"));
    await page.locator("#savedNotice", { hasText: "Gunakan video" }).waitFor();
    assert.equal(count(), before + 2);
    assert.equal((await fetch(base + "videos/upload?product=" + ids[2] + "&name=a.mp4&group=..", { method: "POST", headers: { "X-Rupa": "1" }, body: "x" })).status, 400);
    console.log("PASS drop: attach in place, save elsewhere, never overwrite, cancel, wrong type");
    for (const item of (await get("products")).find((row) => row.title === "Topi").videos) {
      await post("videos/detach", { key: item.key });
    }
    await page.reload();
    await line("Topi").locator(".add-video").waitFor();

    await line("Tas").locator('[aria-label="Putar video P001.mp4"]').click();
    await page.click("#detachVideo");
    await page.waitForFunction(() => document.querySelectorAll(".video-tile").length === 3);
    rows = await get("products");
    assert.deepEqual(row("Tas").videos.map((item) => item.name), ["p001-2 tas.mp4", "P001-3.mp4"]);
    assert.ok(fs.existsSync(path.join(folder, "P001.mp4")));

    // A file exported while the page is open appears after returning to it.
    video("P003.mp4", 1, "purple");
    fs.renameSync(path.join(folder, "lagu baru.mp4"), path.join(folder, "pindah.mp4"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await line("Topi").locator(".video-tile").waitFor();
    await line("Rok").locator(".video-missing").waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(scratch, "hilang.png") });
    await line("Rok").getByText("Pilih ulang").click();
    await page.locator("#videoChoices button", { hasText: "pindah" }).click();
    await line("Rok").locator(".video-tile").waitFor();
    assert.equal(await page.locator(".video-missing").count(), 0);
    console.log("PASS detach keeps file, refresh on focus, missing file replaced");

    await post("products/remove", { ids: [ids[2]] });
    assert.ok(fs.existsSync(path.join(folder, "P003.mp4")));
    assert.ok((await get("videos")).items.some((item) => item.name === "P003.mp4"));
    const moved = path.join(scratch, "Folder baru");
    assert.equal((await post("videos/folder", { folder: moved })).status, 200);
    assert.ok(fs.existsSync(moved));
    rows = await get("products");
    assert.equal(row("Rok").videos[0].missing, false);
    console.log("PASS product deletion keeps file, folder change keeps attached videos");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
  console.log("Preview", scratch);
})()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error, scratch);
    process.exit(1);
  });
