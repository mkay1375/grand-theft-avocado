import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { expectedAsset } from "./expectedAsset.mjs";

const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4192 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 568, height: 320 },
    isMobile: true,
    hasTouch: true,
  });
  const base = server.resolvedUrls.local[0];
  const map = base + expectedAsset("north.json");
  const requests = new Set();
  page.on("request", (request) => requests.add(request.url()));
  // Fail once, then verify that a real reload recovers.
  await page.route(map, (route) => route.fulfill({ status: 503, json: {} }), {
    times: 1,
  });
  await page.goto(base);
  await page
    .locator("#load[role=alert], #load [role=alert], #load:has-text('reload')")
    .first()
    .waitFor();
  assert.match(
    await page.locator("#load").innerText(),
    /reload|retry|try again/i,
  );
  assert.equal(await page.locator("#model:not(:empty)").count(), 0);

  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => {
    // Capture even short-lived stages between paints. Ignore indeterminate bars.
    const readings = (window.loadReadings = []);
    const observer = new MutationObserver(() => {
      const bar = document.querySelector("#load-progress[value]");
      if (!bar) {
        if (readings.length && !document.querySelector("#load"))
          observer.disconnect();
        return;
      }
      const stage = document.querySelector("#load-stage").textContent.trim();
      const label = document.querySelector("#load-percent").textContent.trim();
      const last = readings.at(-1);
      if (
        last?.value !== bar.value ||
        last.stage !== stage ||
        last.label !== label
      )
        readings.push({ value: bar.value, stage, label });
    });
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ["value"],
    });
  });

  // Hold required responses until the UI is checked, independent of load speed.
  async function hold(path) {
    const gate = Promise.withResolvers();
    await page.route(
      path,
      async (route) => {
        await gate.promise;
        await route.continue();
      },
      { times: 1 },
    );
    return { requested: page.waitForRequest(path), release: gate.resolve };
  }
  const north = await hold(map);
  const car = await hold(
    base + expectedAsset("art/rear-engine-sports-coupe.glb"),
  );
  await page.reload({ waitUntil: "commit" });
  for (const [asset, width, height] of [
    [north, 568, 320],
    [car, 320, 568],
  ]) {
    await asset.requested;
    await page.setViewportSize({ width, height });
    const bar = page.locator("#load progress#load-progress[max='100']");
    for (const item of [
      bar,
      page.locator("#load .load-brand"),
      page.locator("#load-stage"),
      page.locator("#load-percent"),
    ]) {
      await item.waitFor();
      const box = await item.boundingBox();
      assert(
        box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height,
        item + " outside viewport",
      );
    }
    assert(await bar.evaluate((el) => el.value < 100));
    asset.release();
  }

  await page.locator("#load").waitFor({ state: "detached" });
  await page.locator("#model:not(:empty)").waitFor();
  for (const path of [
    "roads.json",
    "north.json",
    "terrain.bin",
    "art/alborz.webp",
    "art/urban_street_04_1k.hdr",
    "art/asphalt_02_diff_1k.webp",
    "art/rear-engine-sports-coupe.glb",
  ]) {
    assert(requests.has(base + expectedAsset(path)), path);
    assert(!requests.has(base + path), "Unversioned request for " + path);
  }
  for (const path of [
    "roads.json",
    "north.json",
    "tehran/index.json",
    "licenses.txt",
  ])
    assert.equal(
      await page.locator(`footer a[href^="./${path}"]`).getAttribute("href"),
      "./" + expectedAsset(path),
    );

  const readings = await page.evaluate(() => window.loadReadings);
  for (const [i, { value, stage, label }] of readings.entries()) {
    assert(
      stage && label === Math.round(value) + "%",
      JSON.stringify(readings[i]),
    );
    if (i) assert(value >= readings[i - 1].value, "Progress moved backwards");
  }
  assert.equal(readings.at(-1)?.value, 100);
  assert.equal(readings.at(-1).stage, "Ready");
  assert(new Set(readings.map((r) => r.value)).size >= 3);
  assert(new Set(readings.map((r) => r.stage)).size > 1);
  assert.deepEqual(errors, []);
  console.log(
    "Loading recovered and reached 100% in",
    readings.length,
    "updates",
  );
} finally {
  await browser?.close();
  await server.close();
}
