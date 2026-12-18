import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium } from "playwright";
import { expectedAsset } from "./expectedAsset.mjs";

// Exercise the production page including WebGL creation and real reloads.
const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4193 },
});
const url = server.resolvedUrls.local[0];
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const ready = () => page.waitForSelector("#model:not(:empty)");
  const click = (id) => page.locator(id).click();
  const buffer = async (target, pixels) => {
    const actual = await target.locator("#game").evaluate((canvas) => {
      const gl = canvas.getContext("webgl2");
      return gl.drawingBufferWidth * gl.drawingBufferHeight;
    });
    assert(Math.abs(actual - pixels) < 2000, actual + " vs " + pixels);
  };
  const quality = () => page.locator("#quality input:checked").inputValue();
  const save = () =>
    page.evaluate(() => localStorage.getItem("avocado.tehran.v1"));

  // The Low shortcut must work even when the game cannot finish booting.
  await page.route(
    url + expectedAsset("north.json"),
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await page.goto(url + "?quality=high&keep=1#test");
  await page.waitForSelector("#load[role=alert]");
  await click("#load-low");
  await ready();
  assert.equal(page.url(), url + "?keep=1#test");
  assert.equal(await quality(), "low");
  await buffer(page, 450000);
  assert(await page.locator("#fps").isHidden());
  assert.equal(
    await page
      .locator("#game")
      .evaluate((c) => c.getContext("webgl2").getContextAttributes().antialias),
    false,
  );
  await page.keyboard.press("h");
  await click("#overview");
  // The route worker snaps the pin to the nearest street before saving.
  await page.waitForSelector("#travel:enabled");
  const saved = await save();
  assert(JSON.parse(saved).waypoint);
  await click("#graphics summary");
  await click("#show-fps");
  await page.getByRole("radio", { name: "Medium" }).check();
  await page.keyboard.press("Escape");
  await page.waitForSelector("#fps:text-matches('^[0-9]+ FPS$')");
  await page.keyboard.press("h");
  assert.equal(await quality(), "low");
  assert(await page.locator("#apply-graphics").isHidden());

  for (const [mode, pixels] of [
    ["Medium", 1000000],
    ["High", 2304000],
  ]) {
    await page.getByRole("radio", { name: mode }).check();
    await click("#apply-graphics");
    await ready();
    assert.equal(await quality(), mode.toLowerCase());
    await buffer(page, pixels);
    assert.equal(await save(), saved);
    assert(await page.locator("#show-fps").isChecked());
    await page.keyboard.press("h");
    await click("#graphics summary");
  }
  await page.close();

  // Storage may be unavailable in an embedded or private browsing context.
  const touch = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  touch.on("pageerror", (e) => errors.push(e.message));
  await touch.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await touch.goto(url);
  await touch.waitForSelector("#model:not(:empty)");
  assert.equal(await touch.locator("#current-quality").textContent(), "auto");
  for (const id of [
    "#pause",
    "#graphics summary",
    "#quality input[value=low]",
    "#apply-graphics",
  ])
    await touch.locator(id).tap();
  await touch.waitForSelector("#model:not(:empty)");
  assert.equal(new URL(touch.url()).searchParams.get("quality"), "low");
  await buffer(touch, 450000);
  assert(await touch.locator("#gas").isVisible());
  assert.deepEqual(errors, []);
  console.log(
    "Low startup, graphics reloads, FPS, saves and blocked storage passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
