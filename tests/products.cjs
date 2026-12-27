const assert = require("node:assert/strict");
const XLSX = require("@e965/xlsx");
const sharp = require("sharp");
const path = require("node:path");
module.exports = async function testProducts(page, scratch) {
  const base = "http://127.0.0.1:3287/api/shopee/";
  const bytes = await sharp({
    create: { width: 80, height: 100, channels: 3, background: "#a893eb" },
  })
    .png()
    .toBuffer();
  for (let i = 1; i <= 21; i++) {
    const data = new FormData();
    data.append("id", crypto.randomUUID());
    data.append("title", "Produk " + i);
    data.append("tag", "BC" + i);
    data.append("affiliate", "https://s.shopee.co.id/demo" + i);
    data.append("photos", new Blob([bytes]), "test.png");
    const response = await fetch(base + "import", {
      method: "POST",
      body: data,
      headers: { "X-Rupa": "1" },
    });
    assert.equal(response.status, 200);
  }
  assert.equal((await (await fetch(base)).json()).length, 20);
  await page.waitForFunction(
    () => document.querySelector("#productTitle").value === "Produk 21",
  );
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.click('a[href="#produk"]');
  await page.waitForSelector("#productRows tr:nth-child(21)");
  const first = page.locator("#productRows tr").first();
  assert.equal(await first.locator(".tag-chip").innerText(), "BC21");
  await first.locator(".make-caption").click();
  await page.click('[data-format="affiliate"]');
  assert.equal(
    await first.locator(".caption-content").textContent(),
    "Caption untuk Produk 21.\nhttps://s.shopee.co.id/demo21\n#Produk #Reels #Shopee BC21",
  );
  for (const [index, format, suffix] of [
    [1, "hashtags", "\n#Produk #Reels #Shopee"],
    [2, "text", ""],
  ]) {
    const row = page.locator("#productRows tr").nth(index);
    await row.locator(".make-caption").click();
    await page.click('[data-format="' + format + '"]');
    assert.equal(
      await row.locator(".caption-content").textContent(),
      "Caption untuk Produk " + (21 - index) + "." + suffix,
    );
  }
  await page.waitForSelector(".caption-content");
  // Include one finished caption and two empty captions in a single batch.
  for (const index of [0, 3, 4])
    await page.locator("#productRows tr").nth(index).locator("input").check();
  await page.click("#batchCaption");
  await page.click('[data-format="affiliate"]');
  await page.waitForFunction(() => document.querySelector("#captionBatchLabel").textContent.includes("2 berhasil"));
  assert.match(await page.innerText("#captionBatchLabel"), /1 dilewati/);
  assert.match(await page.locator("#productRows tr").nth(3).locator(".caption-content").textContent(), /Produk 18/);
  assert.match(await page.locator("#productRows tr").nth(4).locator(".caption-content").textContent(), /Produk 17/);
  assert.match(await first.locator(".caption-content").textContent(), /Produk 21/);
  for (const index of [0, 3, 4])
    await page.locator("#productRows tr").nth(index).locator("input").uncheck();
  await page.click("#dismissCaptionBatch");
  console.log("PASS bulk caption, skip existing, two saved");
  const tint = () => first.evaluate((row) => getComputedStyle(row).backgroundColor);
  const plain = await tint();
  await first.locator('[aria-label="Beri label"]').click();
  assert.equal(await page.locator("#labelColors [type=radio]").count(), 9);
  await page.fill("#labelText", "Skip");
  await page.locator('#labelColors [aria-label="Kuning"]').check();
  await page.screenshot({ path: path.join(scratch, "label.png") });
  await page.click("#saveLabel");
  assert.equal(await first.locator(".product-label").innerText(), "Skip");
  const yellow = await tint();
  assert.notEqual(yellow, plain);
  const second = page.locator("#productRows tr").nth(1);
  await second.locator('[aria-label="Beri label"]').click();
  await page.locator("#usedLabels button", { hasText: "Skip" }).click();
  await page.fill("#labelText", "Khusus");
  await page.fill("#customColor", "#123456");
  await page.click("#saveLabel");
  await second.locator(".product-label", { hasText: "Khusus" }).waitFor();
  await page.screenshot({ path: path.join(scratch, "berlabel.png") });
  await page.fill("#productSearch", "skip");
  assert.equal(await page.locator("#productRows tr").count(), 1);
  await page.fill("#productSearch", "");
  await page.reload();
  await second.locator(".product-label", { hasText: "Khusus" }).waitFor();
  assert.equal(await tint(), yellow);
  await second.locator('[aria-label="Beri label"]').click();
  assert.equal(await page.inputValue("#customColor"), "#123456");
  await page.click("#removeLabel");
  await page.waitForFunction(() => document.querySelectorAll("#productRows .product-label").length === 1);
  const bad = await fetch(base + "products/" + crypto.randomUUID() + "/label", {
    method: "POST",
    headers: { "X-Rupa": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ label: "x", color: "red" }),
  });
  assert.equal(bad.status, 400);
  console.log("PASS label with preset and custom color, reuse, search, removal");
  assert.match(
    await first.locator(".caption-content").innerText(),
    /Produk 21/,
  );
  await first.locator('[aria-label="Edit produk"]').click();
  await page.fill("#editCaption", "Caption manual\nCek tag produk");
  await page.click("#saveProduct");
  await page.waitForSelector("#productEditor", { state: "hidden" });
  await page.reload();
  await page.waitForSelector(".caption-content");
  assert.equal(
    await first.locator(".caption-content").innerText(),
    "Caption manual\nCek tag produk",
  );
  await page.screenshot({ path: path.join(scratch, "catalog.png") });
  console.log("Catalog preview", scratch);
  await first.locator("input").check();
  const wait = page.waitForEvent("download");
  await page.click("#exportProducts");
  const dl = await wait;
  const book = XLSX.readFile(await dl.path());
  const sheet = book.Sheets[book.SheetNames[0]];
  assert.equal(sheet.A3, undefined);
  assert.equal(sheet.D2.v, "BC21");
  assert.equal(sheet.E2.v, "Caption manual\nCek tag produk");
  assert.match(sheet.F2.l.Target, /api\/shopee/);
  await first.locator(".danger").click();
  await page.click("#keepProducts");
  assert.equal(await page.locator("#productRows tr").count(), 21);
  await first.locator(".danger").click();
  await page.click("#removeProducts");
  await page.waitForFunction(
    () => document.querySelectorAll("#productRows tr").length === 20,
  );
  await page.check("#selectProducts");
  await page.click("#deleteSelection");
  await page.click("#removeProducts");
  await page.waitForSelector("#noProducts");
  assert.equal((await (await fetch(base + "products")).json()).length, 0);
  assert.equal((await fetch(sheet.F2.l.Target)).status, 404);
  console.log(
    "PASS retained 21 imports, caption, editing, XLS, confirmation, individual and bulk deletion",
  );
};
