import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4194 },
});
let context;
try {
  // Chrome disables installation in incognito. Use an empty, temporary profile.
  context = await chromium.launchPersistentContext("", {
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
    viewport: { width: 1200, height: 760 },
  });
  // The initial startup tab can reject pointer lock in headless Chrome.
  const page = await context.newPage();
  await page.bringToFront();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = server.resolvedUrls.local[0];
  const ready = () => page.waitForSelector("#model:not(:empty)");
  const press = (key) => page.keyboard.press(key);
  const selected = () => page.locator("#distance input:checked").inputValue();
  const lock = (expected) =>
    page.waitForFunction(
      (locked) =>
        document.fullscreenElement === document.documentElement &&
        (document.pointerLockElement === document.getElementById("game")) ===
          locked,
      expected,
    );
  await page.goto(base + "?quality=low");
  await ready();
  const session = await context.newCDPSession(page);
  const { manifest, errors: manifestErrors } = await session.send(
    "Page.getAppManifest",
  );
  assert.deepEqual(manifestErrors, []);
  assert.equal(manifest.startUrl, base);
  assert.equal(manifest.scope, base);
  assert.equal(
    await page.evaluate(
      async () => (await navigator.serviceWorker.ready).scope,
    ),
    base,
  );
  const { installabilityErrors } = await session.send(
    "Page.getInstallabilityErrors",
  );
  assert.deepEqual(installabilityErrors, []);

  assert.equal(await selected(), "normal");
  await press("v");
  assert.equal(await selected(), "far");
  await press("h");
  await page.waitForSelector("#install");
  await page.locator("#distance input[value=close]").check();
  await page.click("#fullscreen");
  await lock(true);
  await page.keyboard.down("q");
  await page.waitForSelector("#radio-wheel[open]");
  await lock(false);
  await page.keyboard.up("q");
  await lock(true);
  await press("h");
  await lock(false);
  await page.click("#resume");
  await lock(true);
  await press("f");
  await page.waitForSelector("#model:text('PULSE')");
  // The browser can release the mouse without leaving full screen.
  await page.evaluate(() => document.exitPointerLock());
  await lock(false);
  const prompt = page.getByText("Click to lock mouse", { exact: true });
  await prompt.waitFor();
  // Capture at the last pixel, then move beyond the viewport.
  await page.mouse.click(1199, 380);
  await lock(true);
  await prompt.waitFor({ state: "hidden" });
  // The checkpoint moves on screen when the camera turns.
  const targetX = async () =>
    (await page.locator("#objective").boundingBox()).x;
  async function checkLook(x) {
    const before = await targetX();
    await page.mouse.move(x, 380);
    await page.waitForFunction(
      (x) =>
        Math.abs(
          document.getElementById("objective").getBoundingClientRect().x - x,
        ) > 20,
      before,
    );
  }
  await checkLook(1299);
  assert.equal(await page.locator("#stars .on").count(), 0);
  await page.mouse.click(1299, 380);
  await page.waitForSelector("#stars .on");
  await press("g");
  await page.waitForFunction(
    () => !document.fullscreenElement && !document.pointerLockElement,
  );
  console.log("Full screen, mouse recapture, radio, pause and firing passed");

  await context.setOffline(true);
  await page.goto(base + "?quality=low&offline", {
    waitUntil: "domcontentloaded",
  });
  await page.getByText("Try again").waitFor();
  await context.setOffline(false);
  await page.getByText("Try again").click();
  await ready();
  assert.equal(await selected(), "close");
  await page.evaluate(() => {
    window.lockAttempts = [];
    document.getElementById("game").requestPointerLock = async () => {
      window.lockAttempts.push(navigator.userActivation.isActive);
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await press("f");
  await page.waitForSelector("#model:text('PULSE')");
  await page.mouse.move(600, 380);
  await press("g");
  await lock(false);
  await prompt.waitFor();
  assert.deepEqual(await page.evaluate(() => window.lockAttempts), [true]);
  // Moving the free cursor to recapture it must not turn the camera.
  const before = await targetX();
  await page.mouse.move(700, 380);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert(Math.abs((await targetX()) - before) < 5);
  await page.mouse.click(700, 380);
  await page.getByText("Mouse lock unavailable · Right-drag to look").waitFor();
  assert.deepEqual(await page.evaluate(() => window.lockAttempts), [
    true,
    true,
  ]);
  await page.mouse.down({ button: "right" });
  await checkLook(800);
  await page.mouse.up({ button: "right" });
  assert.equal(await page.locator("#stars .on").count(), 0);
  await page.mouse.click(800, 380);
  await page.waitForSelector("#stars .on");
  assert.deepEqual(errors, []);
  console.log(
    "Installability, offline launch, retry, saved distance and mouse fallback passed",
  );
} finally {
  await context?.close();
  await server.close();
}
