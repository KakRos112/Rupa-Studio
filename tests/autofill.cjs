// Run with: node tests/autofill.cjs (needs Chrome; uses a temporary database and folder)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");
const { chromium } = require("playwright-core");

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rupa-autofill-"));
const folder = path.join(scratch, "Siap Posting");
for (const name of ["Nona Risa", "Nanakoot"])
  fs.mkdirSync(path.join(folder, name), { recursive: true });
process.env.RUPA_DATA = path.join(scratch, "data");
fs.mkdirSync(process.env.RUPA_DATA);
process.env.RUPA_PORT = "3290";
process.env.RUPA_VIDEOS = folder;
require.cache[require.resolve("../bridge")] = { exports: async () => true };
Object.assign(require("../bridge"), {
  models: async () => [],
  reset() {},
  readQuota: async () => ({ windows: [] }),
});
require("../server");

const base = "http://127.0.0.1:3290/api/shopee/";
const origin = "chrome-extension://ncalflbjkmjdpphialcabecldimnmapp";
const post = (url, data, headers = {}) =>
  fetch(base + url, {
    method: "POST",
    headers: { "X-Rupa": "1", "Content-Type": "application/json", ...headers },
    body: JSON.stringify(data),
  });
const list = async () => (await fetch(base + "products")).json();

/** Stand-in for the extension: keeps rows the way it does. */
function chrome(name) {
  return {
    id: crypto.randomUUID(),
    session: crypto.randomUUID(),
    rows: [],
    removed: [],
    async sync() {
      const { id, session, rows, removed } = this;
      const response = await post("autofill/sync", { id, name, session, rows, removed }, { Origin: origin });
      if (!response.ok) return response.status;
      const reply = await response.json();
      for (const item of reply.items) {
        const row = rows.find((row) => row.id === item.id);
        if (row) Object.assign(row, { rev: item.rev, item });
        else rows.push({ id: item.id, rev: item.rev, status: "", item });
      }
      this.rows = rows.filter((row) => !reply.remove.includes(row.id));
      this.removed = [];
      return reply;
    },
  };
}

(async () => {
  const photo = await sharp({
    create: { width: 80, height: 100, channels: 3, background: "#a893eb" },
  }).png().toBuffer();
  const ids = [];
  for (const title of ["Tas", "Rok", "Topi", "Sepatu"]) {
    const data = new FormData();
    ids.push(crypto.randomUUID());
    data.append("id", ids.at(-1));
    data.append("title", title);
    data.append("photos", new Blob([photo]), "a.png");
    const headers = { "X-Rupa": "1" };
    assert.equal((await fetch(base + "import", { method: "POST", body: data, headers })).status, 200);
  }
  for (const name of ["Nona Risa/P001.mp4", "Nona Risa/P001-2.mp4", "Nanakoot/P002.mp4", "P003.mp4"])
    fs.writeFileSync(path.join(folder, name), name);
  const caption = async (id, caption) => {
    const { revision } = (await list()).find((row) => row.id === id);
    const affiliate = "https://s.shopee.co.id/abc";
    assert.equal((await post("products/" + id + "/edit", { caption, affiliate, tag: "a1", revision })).status, 200);
  };
  await caption(ids[0], "Tas bagus");
  await caption(ids[1], "Rok bagus");
  await caption(ids[3], "Sepatu bagus");
  const video = async (index, n = 0) => (await list()).find((row) => row.id === ids[index]).videos[n].key;
  const send = async (items, resend) => (await post("autofill/send", { items, resend })).json();

  const risa = chrome("Nona Risa"), nana = chrome("nanakoot");
  for (const headers of [{}, { Origin: "chrome-extension://" + "a".repeat(32) }, { Origin: "https://example.com" }]) {
    const response = await post("autofill/sync", { id: "x" }, headers);
    assert.equal(response.status, headers.Origin ? 403 : 400);
  }
  assert.equal((await post("autofill/send", {}, { Origin: origin })).status, 403);
  assert.equal((await post("products/remove", { ids }, { Origin: origin })).status, 403);
  assert.equal((await fetch(base + "products", { headers: { Origin: origin } })).status, 403);
  assert.equal((await fetch(base + "videos/" + (await video(0)) + "/file", { headers: { Origin: origin } })).status, 200);
  console.log("PASS access limited to the extension and its routes");

  assert.deepEqual(await risa.sync(), { items: [], remove: [] });
  await nana.sync();
  const tas = { product: ids[0], video: await video(0), devices: [risa.id] };
  assert.equal((await send([tas])).sent, 1);
  assert.equal((await send([tas])).skipped[0].reason, "masih antre di Nona Risa");
  await risa.sync();
  assert.equal(risa.rows.length, 1);
  assert.equal(risa.rows[0].item.file, path.join(folder, "Nona Risa", "P001.mp4"));
  assert.equal(risa.rows[0].item.caption, "Tas bagus");
  assert.deepEqual((await risa.sync()).items, []);
  await nana.sync();
  assert.equal(nana.rows.length, 0);

  // A reply that never arrived is repeated; an edit reaches the waiting row.
  await send([{ product: ids[1], video: await video(1), devices: [nana.id] }]);
  const kept = nana.rows;
  await nana.sync();
  nana.rows = [];
  await nana.sync();
  assert.equal(nana.rows.length, 1);
  assert.equal(kept.length, 1);
  await caption(ids[1], "Rok baru");
  await nana.sync();
  assert.equal(nana.rows[0].item.caption, "Rok baru");
  fs.renameSync(path.join(folder, "Nanakoot/P002.mp4"), path.join(folder, "P002.mp4"));
  await list();
  await nana.sync();
  assert.equal(nana.rows[0].item.file, path.join(folder, "P002.mp4"));
  assert.equal((await send([{ product: ids[1], video: await video(1), devices: [nana.id] }])).sent, 0);
  console.log("PASS delivery once, repeated reply, edited caption, moved file");

  const posts = async (index) => (await list()).find((row) => row.id === ids[index]).posts;
  Object.assign(nana.rows[0], { status: "gagal", note: "Tombol tidak ditemukan" });
  Object.assign(risa.rows[0], { status: "terbit", at: "2026-12-24 10:00" });
  await nana.sync();
  await risa.sync();
  assert.equal((await posts(1))[0].note, "Tombol tidak ditemukan");
  assert.equal((await posts(0))[0].status, "terbit");
  assert.equal((await post("autofill/cancel", { id: risa.rows[0].id })).status, 409);
  risa.removed = [risa.rows.pop().id];
  await risa.sync();
  assert.equal((await posts(0)).length, 1);
  assert.equal((await send([tas])).skipped[0].reason, "sudah pernah dikirim ke Nona Risa");
  assert.equal((await send([tas], true)).sent, 1);
  assert.equal((await posts(0)).length, 2);
  await risa.sync();
  // Cancelled here, but it went out before the message arrived: still published.
  const [again] = risa.rows;
  assert.equal((await post("autofill/cancel", { id: again.id })).status, 200);
  again.status = "terbit";
  await risa.sync();
  assert.equal((await posts(0))[1].status, "terbit");
  const failed = nana.rows[0].id;
  assert.equal((await send([{ product: ids[1], video: await video(1), devices: [nana.id] }], true)).sent, 1);
  await nana.sync();
  assert.ok(!nana.rows.some((row) => row.id === failed));
  assert.equal(nana.rows.length, 1);
  console.log("PASS results, history, resend, cancel");

  const copy = Object.assign(chrome("Nona Risa"), { id: risa.id });
  assert.equal(typeof (await copy.sync()), "object");
  assert.equal(await risa.sync(), 409);
  assert.equal(typeof (await copy.sync()), "object");
  console.log("PASS copied profile detected");

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:3290/#produk");
    await page.locator("#productRows tr").nth(3).waitFor();
    assert.equal(await page.locator("#sendAutofill").isDisabled(), true);
    const widths = await page.$$eval("#catalog th", (cells) => cells.map((cell) => cell.offsetWidth));
    assert.ok(widths[8] >= 180, "caption column " + widths);
    // The cell around a checkbox and the number beside it select the row too.
    const cells = page.locator("#productRows tr").first().locator("td");
    const picked = () => page.locator("#productRows input:checked").count();
    await cells.nth(0).click({ position: { x: 4, y: 4 } });
    assert.equal(await picked(), 1);
    await cells.nth(1).click();
    assert.equal(await picked(), 0);
    await cells.nth(0).locator("input").click();
    assert.equal(await picked(), 1);
    await page.locator("#catalog th").nth(1).click();
    assert.equal(await picked(), 4);
    await page.click("#sendAutofill");
    const target = (group, name) =>
      page.locator("#senderGroups fieldset", { hasText: group }).locator("label", { hasText: name }).locator("input");
    await target("Nona Risa · 2 video", "Nona Risa").waitFor();
    assert.equal(await target("Nona Risa · 2 video", "Nona Risa").isChecked(), true);
    assert.equal(await target("Nona Risa · 2 video", "nanakoot").isChecked(), false);
    assert.equal(await page.locator("#senderSkipped li").count(), 2);
    await page.screenshot({ path: path.join(scratch, "kirim.png") });
    assert.equal(await page.textContent("#confirmSend"), "Kirim 1 posting");
    await page.click("#confirmSend");
    await page.locator("#savedNotice", { hasText: "1 posting dikirim" }).waitFor();
    console.log("  ", await page.textContent("#savedNotice"));
    await page.locator(".post-item", { hasText: "menunggu" }).first().waitFor();
    await page.screenshot({ path: path.join(scratch, "posting.png") });
    for (const [filter, count] of [["terbit", 1], ["gagal", 0], ["queue", 2], ["new", 0]]) {
      await page.selectOption("#postFilter", filter);
      assert.equal(await page.locator("#productRows tr").count(), count, filter);
    }
    await page.selectOption("#postFilter", "queue");
    const before = await page.locator(".post-item").count();
    await page.locator('[aria-label^="Batalkan kiriman P001"]').click();
    await page.waitForFunction((n) => document.querySelectorAll(".post-item").length < n, before);
    // The page must keep working while an older server is still running.
    await page.route("**/api/shopee/products/", async (route) => {
      const rows = await (await route.fetch()).json();
      for (const row of rows) delete row.posts;
      await route.fulfill({ json: rows });
    });
    await page.reload();
    await page.locator("#productRows tr").nth(3).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS send dialog, filters, cancel, older server");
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
