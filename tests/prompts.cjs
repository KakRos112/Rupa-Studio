const assert = require("node:assert/strict");

module.exports = async function testLibrary(page, original) {
  const title = page.locator("#promptName");
  const body = page.locator("#promptBody");
  const submit = async () => {
    await page.click("#commitPrompt");
    await page.waitForSelector("#promptDialog", { state: "hidden" });
  };
  await page.click("#saveFlow");
  assert.equal(await body.inputValue(), original);
  await title.fill("Uji hasil");
  await submit();
  await page.click('a[href="#tersimpan"]');
  await page.waitForSelector("#savedPreview");
  assert.equal(await page.innerText("#savedText"), original);
  await page.click("#addPrompt");
  await title.fill("Manual");
  const content = "Baris satu\n\nBaris dua <teks>";
  await body.fill(content);
  await submit();
  await page.reload();
  await page.waitForSelector("#savedList button:nth-child(2)");
  assert.equal(await page.innerText("#savedText"), content);
  await page.click("#editSaved");
  await title.fill("Revisi manual");
  await submit();
  await page.fill("#searchPrompts", "baris dua");
  assert.equal(await page.locator("#savedList button").count(), 1);
  assert.equal(await page.innerText("#savedTitle"), "Revisi manual");
  await page.click("#deleteSaved");
  assert.equal(await page.locator("#savedList button").count(), 1);
  page.removeAllListeners("dialog");
  page.once("dialog", (d) => d.accept());
  await page.click("#deleteSaved");
  await page.waitForSelector("#libraryEmpty");
  await page.fill("#searchPrompts", "");
  assert.equal(await page.innerText("#savedTitle"), "Uji hasil");
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.click('a[href="#studio"]');
  console.log(
    "PASS Flow save, add, reload, edit, search, cancel delete, delete",
  );
};
