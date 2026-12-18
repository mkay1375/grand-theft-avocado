import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = process.argv.includes("--live")
  ? null
  : await preview({
      base: "/grand-theft-avocado/",
      preview: { host: "127.0.0.1", port: 4174 },
    });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(
    server?.resolvedUrls.local[0] ??
      "https://mkay1375.github.io/grand-theft-avocado/",
  );
  await page.waitForSelector("#model:not(:empty)");
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector("#game")).opacity === "1",
  );
  await page.screenshot({ path: "/tmp/avocado-mobile.png" });

  // Native simultaneous contacts exercise pointer capture and cancellation.
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const tap = (id) => page.locator(id).tap();
  async function center(selector, id = 1) {
    const rect = await page.locator(selector).boundingBox();
    assert(rect, selector + " is hidden");
    return { id, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }
  async function checkLayout(width, height) {
    await page.setViewportSize({ width, height });
    for (const selector of [
      "#stick",
      "#pause",
      "#interact",
      "#gas",
      "#brake",
      "#handbrake",
      "#nitro",
      "#horn",
    ]) {
      const r = await page.locator(selector).boundingBox();
      assert(
        r &&
          r.width >= 44 &&
          r.height >= 44 &&
          r.x >= 0 &&
          r.y >= 0 &&
          r.x + r.width <= width &&
          r.y + r.height <= height,
        selector + " outside touch area",
      );
    }
  }

  await checkLayout(568, 320);
  const nitro = await center("#nitro");
  const steering = await center("#stick", 2);
  await touch("touchStart", nitro);
  await touch("touchStart", nitro, steering);
  await page.waitForSelector("#tank.boosting");
  await page.waitForFunction(
    () =>
      Number(document.querySelector("#tank").getAttribute("aria-valuenow")) <
      98,
  );
  assert(await page.isVisible("#stick.held"));
  await touch("touchCancel");
  await page.waitForSelector("#tank.boosting", { state: "detached" });
  await tap("#pause");
  await tap("#recover");
  const gas = await center("#gas");
  const horn = await center("#horn", 3);
  const stick = await center("#stick", 2);
  const initialX = (await center("#objective")).x;
  await touch("touchStart", gas);
  await touch("touchStart", gas, { ...stick, x: stick.x - 39 });
  await touch("touchStart", gas, { ...stick, x: stick.x - 39 }, horn);
  await page.waitForSelector("#horn.held");
  await page.waitForFunction(
    (x) =>
      parseInt(document.querySelector("#speed").innerText) > 15 &&
      document.querySelector("#objective").getBoundingClientRect().left >
        x + 20,
    initialX,
  );
  await touch("touchCancel");
  await page.waitForSelector("#touch .held", { state: "detached" });
  await tap("#pause");
  await tap("#sound");
  assert.equal(await page.textContent("#sound"), "Sound off");
  await tap("#recover");
  await page.waitForSelector("#model:text('AZAR GT   /   N')");
  console.log("Steered at speed, canceled touches and recovered");

  await checkLayout(320, 568);
  await tap("#interact");
  await page.waitForSelector("#fire");
  assert(await page.locator("#horn").isHidden());
  assert(await page.isHidden("#nitro"));
  assert(await page.isHidden("#tank"));
  await tap("#swap");
  await page.waitForSelector("#model:text('NOVA')");
  const swipe = { x: 256, y: 242 };
  await touch("touchStart", swipe);
  await touch("touchMove", { ...swipe, x: 48 });
  await touch("touchEnd");
  await page.waitForFunction(
    () =>
      document.querySelector("#objective").getBoundingClientRect().left >
      innerWidth / 2,
  );
  assert.equal(await page.locator("#stars .on").count(), 0);
  const fire = await center("#fire");
  await touch("touchStart", fire);
  await touch("touchMove", { ...fire, x: fire.x - 100 });
  await touch("touchEnd");
  await page.waitForSelector("#stars .on");
  await tap("#interact");
  await page.waitForSelector("#gas");
  await tap("#horn");
  await tap("#pause");
  await tap("#resume");
  await page.waitForSelector("#menu", { state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("Aimed, fired, re-entered and resumed in portrait");
} finally {
  await browser.close();
  await server?.close();
}
