const fs = require("fs"),
  assert = require("assert/strict"),
  sharp = require("sharp"),
  { chromium } = require("playwright-core");
const scratch = fs.mkdtempSync(
  require("path").join(require("os").tmpdir(), "rupa-test-"),
);
process.env.RUPA_DATA = scratch;
process.env.RUPA_PORT = "3287";
process.env.RUPA_VIDEOS = require("path").join(scratch, "videos");
let calls = 0;
const directions = [];
require.cache[require.resolve("./bridge")] = {
  exports: async (prompt, photos, picture) => {
    if (!prompt) return true;
    if (prompt.startsWith("Tulis satu caption")) {
      const title = prompt.match(/Produk (?:21|20|19|18|17)/)[0];
      return "Caption untuk " + title + ".\n#Produk #Reels #Shopee";
    }
    directions.push(prompt);
    if (picture) {
      if (prompt.startsWith("Use image generation to EDIT")) {
        assert.ok(photos[0].endsWith("original.png"));
        assert.ok(photos[1].endsWith("edit-reference.png"));
        assert.match(prompt, /Preserve the original person's exact facial identity/);
      } else assert.equal(photos.length, 8);
      return fs.readFileSync(photos[0]);
    }
    calls++;
    return "0–15s: Test motion.";
  },
};
let reads = 0;
require("./bridge").models = async () => [
  { model: "gpt-6-sol", efforts: ["low", "medium"] },
  { model: "example", efforts: ["low"] },
];
require("./bridge").reset = () => {};
require("./bridge").readQuota = async () => {
  reads++;
  return {plan:"plus", checked:Date.now(),credits:"0",windows:[
    {minutes:300,remaining:52,reset:Date.now()+500000},
    {minutes:10080,remaining:85,reset:Date.now()+200000000}
  ]};
};
require("./server");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(12000);
    await page.addInitScript(() => {
      window.playedSounds = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.playedSounds.push(this.buffer.duration);
        return start.apply(this, args);
      };
    });
    page.on("pageerror", console.error);
    page.on("dialog", async (d) => {
      console.log(d.message());
      await d.dismiss();
    });
    await page.goto("http://127.0.0.1:3287");
    await page.click('a[href="#pengaturan"]');
    await page.selectOption("#captionModel", "example");
    await page.check("#ai-parallel");
    await page.click("#aiSave");
    await page.waitForFunction(() => document.querySelector("#aiMessage").textContent.includes("tersimpan"));
    await page.reload();
    await page.waitForSelector("#captionModel");
    assert.equal(await page.inputValue("#captionModel"), "example");
    assert.equal(await page.isChecked("#ai-parallel"), true);
    await page.click("#aiReset");
    assert.equal(await page.isChecked("#ai-parallel"), false);
    await page.click('a[href="#studio"]');
    console.log("PASS AI settings, save, reload, preview reset, parallel enabled");
    await page.waitForFunction(()=>document.querySelector("#quotaTip").textContent.includes("52%"));
    await page.hover("#quotaBtn");
    assert.match(await page.innerText("#quotaTip"),/mingguan · tersisa 85%/);
    await page.click("#quotaBtn");
    const initial = await page.locator("#quotaRows small").first().innerText();
    await page.waitForTimeout(1700);
    assert.notEqual(initial,await page.locator("#quotaRows small").first().innerText());
    await page.click("#quotaRefresh");
    await page.waitForSelector("#quotaRefresh:enabled");
    assert.equal(reads,2);
    await page.keyboard.press("Escape");
    assert.ok(await page.isHidden("#quotaPanel"));
    const f = {
      name: "model.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 200, height: 200, channels: 3, background: "purple" },
      })
        .png()
        .toBuffer(),
    };
    const upload = page.locator("#inputs .upload").first();
    const choice = page.waitForEvent("filechooser");
    await upload.click();
    await (await choice).setFiles(f);
    await page.locator("#inputs input").nth(1).setInputFiles(f);
    await page.locator("#inputs input").last().setInputFiles(f);
    const locks = page.locator("#inputs .lock");
    for (const button of await locks.all()) {
      await button.click();
      await page.waitForFunction(el=>el.getAttribute("aria-pressed")==="true", await button.elementHandle());
    }
    await page.reload();
    await page.waitForSelector("#inputs section:first-child .pinned img");
    await page.waitForSelector("#inputs section:last-child .pinned img");
    assert.equal(await page.isDisabled("#place"),true);
    await page.click("button[type=reset]");
    await page.waitForTimeout(60);
    assert.equal(await page.locator(".pinned img").count(),3);
    for (const n of [2,3]) {
      await locks.nth(n-1).click();
      await page.click(`#inputs section:nth-child(${n}) .remove`);
    }
    assert.equal(await page.isDisabled("#place"),false);
    await page.reload();
    await page.waitForSelector("#inputs section:first-child .pinned img");
    assert.equal(await page.locator("#inputs img").count(),1);
    await locks.first().click();
    await page.waitForSelector("#inputs .remove");
    await page.locator("#inputs input").nth(1).setInputFiles(f);
    console.log("PASS upload, independent locks, reload, reset, unlock");
    await page.locator("#products input").setInputFiles(Array(5).fill(f));
    assert.equal(await page.locator(".slot img").count(), 5);
    await page.click("#auto");
    await page.fill("#productTitle","Jam tangan analog pilihan");
    assert.equal(await page.inputValue("#motion"),"combined");
    assert.equal(await page.inputValue("#shot"),"thigh");
    assert.equal(await page.inputValue("#headroom"),"12");
    await page.selectOption("#shot","waist");
    await page.selectOption("#headroom","16");
    await page.click("#duration button:last-child");
    await page.click("#count button:last-child");
    await page.click("#ratio button:nth-child(2)");
    await page.selectOption("#place", "Tulis sendiri");
    await page.fill("#scene input:visible", "Pantai");
    await page.locator("#inputs input").last().setInputFiles(f);
    assert.equal(await page.isVisible("#placeCustom"),false);
    assert.equal(await page.isVisible("#place"),false);
    assert.equal(await page.innerText("#scene select:visible >> nth=0"),"Mengikuti foto tempat");
    await page.click("#inputs section:last-child .remove");
    assert.equal(await page.inputValue("#placeCustom"),"Pantai");
    assert.equal(await page.isVisible("#placeCustom"),true);
    await page.locator("#inputs input").last().setInputFiles(f);
    await page.click("#generate");
    await page.waitForSelector("#thumbs button:nth-child(5)");
    await page.waitForSelector("#make:enabled");
    await page.waitForFunction(() => window.playedSounds.length > 0);
    assert.equal(await page.evaluate(() => window.playedSounds.length), 1);
    assert.ok(await page.evaluate(() => window.playedSounds[0] > 0));
    console.log("PASS one decoded completion sound for five images");
    assert.equal(calls, 0);
    assert.match(directions.at(-1),/waistband.*16%/);
    assert.match(directions.at(-1),/ONLY source of facial identity/);
    assert.match(directions.at(-1),/Wristwatch/);
    assert.match(directions.at(-1),/Image 7 is the pose reference only/);
    assert.match(directions.at(-1),/Image 8 is the location reference only/);
    assert.match(directions.at(-1),/Setting: the location in Image 8\./);
    assert.doesNotMatch(directions.at(-1),/Pantai/);
    assert.equal((await (await page.request.get("http://127.0.0.1:3287/api/gallery/location")).json()).length,1);
    assert.match(await page.innerText("#identityReport"),/Produk 5 · wajah tidak terdeteksi/);
    await page.click("#thumbs button:nth-child(2)");
    const selectedPath = await page.inputValue("#resultPath");
    assert.ok(selectedPath.endsWith("result-1.png") && fs.existsSync(selectedPath));
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{
      value:{writeText:async text=>{window.testClipboard=text}}
    }));
    await page.click("#copyPath");
    assert.equal(await page.evaluate(()=>window.testClipboard),selectedPath);
    const child = require("node:child_process");
    const originalSpawn = child.spawn;
    let opened;
    try {
      child.spawn = (exe,args) => {
        opened = {exe,args};
        const viewer = new (require("node:events").EventEmitter)();
        viewer.unref = ()=>{};
        process.nextTick(()=>viewer.emit("spawn"));
        return viewer;
      };
      const response = page.waitForResponse(r=>r.url().includes("/api/open-result/"));
      await page.click("#openResult");
      assert.ok((await response).ok());
      assert.ok(opened.exe.endsWith("explorer.exe"));
      assert.deepEqual(opened.args,[selectedPath]);
    } finally { child.spawn = originalSpawn; }
    console.log("PASS result path, clipboard and Windows launch arguments");
    await page.click("#make");
    await page.waitForSelector("#prompt.full");
    assert.equal(calls, 1);
    assert.match(directions.at(-1),/rotate that wrist/);
    assert.match(directions.at(-1),/Take the location, background and lighting from the first image/);
    assert.match(directions.at(-1),/waistband.*16%/);
    const j = JSON.parse(
      fs.readFileSync(require("path").join(require("path").dirname(selectedPath),"job.json")),
    );
    assert.equal(j.duration, 15);
    assert.equal(j.location, true);
    assert.ok(j.items[1].prompt);
    await page.selectOption("#shot","navel");
    await page.uncheck("#maskPose");
    await page.uncheck("#strictFace");
    await page.selectOption("#headroom","20");
    await page.click("#redo");
    await page.click("#redoCancel");
    assert.equal(await page.locator("#thumbs button").count(),5);
    await page.click("#redo");
    await page.click("#redoApprove");
    await page.waitForSelector("#thumbs button:nth-child(6)");
    assert.match(directions.at(-1),/navel.*20%/);
    assert.match(directions.at(-1),/Image 8 is the location reference only/);
    assert.match(await page.innerText("#identityReport"),/Tempat · memakai foto/);
    assert.doesNotMatch(directions.at(-1),/ONLY source of facial identity/);
    assert.match(await page.innerText("#identityReport"),/Pose · filter mati/);
    console.log("PASS framing: defaults, image, Flow and redo");
    await page.click("#thumbs button:nth-child(2)");
    await require("./tests/prompts.cjs")(page,j.items[1].prompt);
    const img = await sharp(scratch + "/" + j.id + "/result-0.png").metadata();
    assert.equal(img.width / img.height, 16 / 9);
    await page.reload();
    assert.equal(await page.inputValue("#productTitle"),"Jam tangan analog pilihan");
    assert.equal(await page.inputValue("#placeCustom"),"Pantai");
    assert.equal(await page.isVisible("#placeCustom"),true);
    assert.equal(await page.isChecked("#auto"),false);
    assert.equal(await page.isChecked("#strictFace"),false);
    assert.equal(await page.inputValue("#shot"),"navel");
    assert.equal(await page.inputValue("#headroom"),"20");
    assert.equal(await page.innerText("#duration .on"),"15");
    assert.equal(await page.innerText("#ratio .on"),"16:9");
    assert.equal(await page.innerText("#count .on"),"5");
    await page.click("button[type=reset]");
    await page.waitForFunction(()=>document.querySelector("#count .on").textContent.trim()==="1");
    await page.reload();
    assert.equal(await page.isChecked("#auto"),true);
    assert.equal(await page.inputValue("#placeCustom"),"");
    assert.equal(await page.inputValue("#shot"),"thigh");
    console.log("PASS restored settings and reset after reload");
    await page.click("#historyBtn");
    await page.click("#list button");
    await page.waitForSelector("#thumbs button:nth-child(5)");
    assert.ok(fs.existsSync(await page.inputValue("#resultPath")));
    for (const loc of await page.locator("#inputs input").all())
      await loc.setInputFiles(f);
    await page.locator("#products input").setInputFiles(Array(5).fill(f));
    await page.click("#ratio button:last-child");
    await page.fill("#productTitle","Daster motif bunga");
    await page.selectOption("#motion","lifestyle");
    await page.click("#count button:first-child");
    await page.click("#generate");
    await page.waitForSelector("#prompt.full");
    assert.equal(calls, 2);
    assert.match(directions.at(-1),/everyday activity/);
    assert.match(directions.at(-1),/natural drape/);
    await page.waitForFunction(() => window.playedSounds.length > 0);
    assert.equal(await page.evaluate(() => window.playedSounds.length), 1);
    console.log("PASS one sound for image and Flow together");
    await require("./tests/products.cjs")(page,scratch);
    await page.click('a[href="#studio"]');
    await page.click("#historyBtn");
    await page.locator("#list button").first().click();
    await page.waitForSelector("#editImage");
    const original = await page.inputValue("#resultPath");
    const originalBytes = fs.readFileSync(original);
    await page.click("#editImage");
    await page.selectOption("#editType","bottom");
    await page.selectOption("#editCount","2");
    await page.setInputFiles("#editFile", f);
    await page.uncheck("#editAuto");
    await page.click("#editGenerate");
    await page.waitForFunction(old => {
      const path = document.querySelector("#resultPath").value;
      return path && path !== old && document.querySelectorAll("#thumbs button").length === 2;
    }, original);
    await page.waitForFunction(() => !document.querySelector("#editImage").disabled);
    const edited = await page.inputValue("#resultPath");
    const editFolder = require("path").dirname(edited);
    const editJob = JSON.parse(fs.readFileSync(require("path").join(editFolder,"job.json")));
    assert.equal(editJob.items.length,2);
    assert.equal(editJob.edit.type,"bottom");
    assert.ok(fs.readFileSync(require("path").join(editFolder,"original.png")).equals(originalBytes));
    assert.ok(fs.existsSync(require("path").join(editFolder,"edit-reference.png")));
    assert.ok(fs.readFileSync(original).equals(originalBytes));
    await page.click("#make");
    await page.waitForSelector("#prompt.full");
    await page.click("#redo");
    await page.click("#redoApprove");
    await page.waitForFunction(old => {
      const value = document.querySelector("#resultPath").value;
      return value && value !== old && document.querySelector("#thumbs button:only-child");
    }, edited);
    await page.waitForFunction(() => !document.querySelector("#editImage").disabled);
    await page.click("#viewOriginal");
    await page.waitForFunction(old => document.querySelector("#resultPath").value === old, original);
    console.log("PASS image edit, new folders for edit and redo, source preserved, Flow, original navigation");
    console.log(
      "PASS manual, auto, 5 products, 5 outputs, selection, history, landscape, square, mobile",
    );
  } finally {
    await browser.close();
  }
})()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
