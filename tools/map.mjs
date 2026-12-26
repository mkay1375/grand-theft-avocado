// Exercise the production UI and workers without exposing game internals.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4252 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const errors = [];
  async function start(options) {
    const page = await browser.newPage(options);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForSelector("#model:not(:empty)");
    return page;
  }

  const page = await start({ viewport: { width: 1280, height: 800 } });
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("avocado.tehran.v1")));
  const click = (id) => page.locator("#" + id).click();
  const press = (key) => page.keyboard.press(key);
  const ready = () => page.waitForSelector("#travel:enabled");
  const overview = page.locator("#overview");
  async function hold(pattern) {
    const gate = Promise.withResolvers();
    await page.context().route(
      pattern,
      async (route) => {
        await gate.promise;
        await route.continue();
      },
      { times: 1 },
    );
    return { requested: page.waitForRequest(pattern), release: gate.resolve };
  }

  await press("h");
  await overview.waitFor();
  assert(await page.locator("#travel").isDisabled());
  const box = await overview.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -250);
  await page.mouse.wheel(-box.width * 0.05, 0);
  await page.mouse.down();
  await page.mouse.move(x + box.width * 0.05, y, { steps: 5 });
  await page.mouse.up();
  assert.equal(await saved(), null, "Drag set a waypoint");

  // Switch to a local pin while the first remote route is still loading.
  const graph = await hold("**/tehran/routes.bin*");
  await click("overview");
  await graph.requested;
  const moved = (await saved()).waypoint;
  assert(Math.abs(moved.x + 10400) < 150, "Pin ignored wheel zoom or pan");
  await click("clear-pin");
  await click("toggle-map");
  await overview.focus();
  await press("Home");
  await press("Enter");
  await ready();
  const local = (await saved()).waypoint;
  assert(Math.hypot(local.x - 625, local.z - 75) < 150);
  graph.release();
  await click("resume");
  await page.waitForSelector("#objective.waypoint");
  assert.deepEqual((await saved()).waypoint, local);
  await page.reload();
  await page.waitForSelector("#objective.waypoint");
  assert.deepEqual((await saved()).waypoint, local);
  await press("h");
  await click("clear-pin");
  assert.equal((await saved()).waypoint, undefined);

  // Travel to the middle of the city. Cancel before a required tile loads.
  await click("overview");
  await ready();
  const remote = (await saved()).waypoint;
  assert(Math.hypot(remote.x + 8000, remote.z - 12000) < 200);
  const streets = await hold(/\/tehran\/-?\d+_-?\d+\.json/);
  await click("travel");
  await streets.requested;
  await press("Escape");
  streets.release();
  await page.waitForSelector("#objective.waypoint");
  assert.deepEqual((await saved()).waypoint, remote);
  assert.match(await page.innerText("#street"), /Shariati/);
  await press("h");
  await click("travel");
  await page.waitForSelector("#menu", { state: "hidden" });
  await page.waitForSelector("#objective:not(.waypoint)");
  assert.match(await page.innerText("#meters"), /km/);
  assert.match(await page.innerText("#model"), /AZAR/);
  assert.equal((await saved()).waypoint, undefined);
  assert.equal((await saved()).stage, 0);
  assert.equal(await page.innerText("#cash"), "2,500,000 Toman");
  // A transient street-layer failure should heal without leaving this view.
  await press("h");
  const detail = "**/tehran/-4_6.json*";
  await page.route(detail, (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  const first = page.waitForResponse(detail);
  await click("locate");
  assert.equal((await first).status(), 503);
  assert((await page.waitForResponse(detail, { timeout: 8000 })).ok());
  // These destinations explicitly request an elevated or underground
  // road, even with no waypoint set. Neither trip awards a checkpoint.
  for (const [id, label] of [
    ["sadr", "Sadr Layered Highway"],
    ["niayesh", "Niayesh Tunnel"],
    ["tohid", "Tohid Tunnel"],
    ["resalat", "Resalat Tunnel"],
  ]) {
    await click(id);
    await page.waitForSelector("#menu", { state: "hidden" });
    await page.waitForFunction(
      (label) => document.querySelector("#street").textContent.includes(label),
      label,
    );
    assert.equal((await saved()).stage, 0);
    await press("h");
  }
  await page.close();

  const phone = await start({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
  });
  const tap = (id) => phone.locator("#" + id).tap();
  await tap("interact");
  await phone.waitForSelector("#fire");
  await tap("pause");
  await tap("toggle-map");
  const session = await phone.context().newCDPSession(phone);
  const touch = (type, touchPoints = []) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const map = await phone.locator("#overview").boundingBox();
  const pair = (gap) =>
    [-1, 1].map((sign, id) => ({
      id,
      x: map.x + map.width / 2 + gap * sign,
      y: map.y + map.height / 2,
    }));
  await touch("touchStart", pair(25));
  await touch("touchMove", pair(80));
  await touch("touchEnd");
  assert(
    await phone.locator("#clear-pin").isDisabled(),
    "Pinch set a waypoint",
  );
  // Pinch changes the picked road, not just the drawing.
  await phone.touchscreen.tap(map.x + map.width * 0.75, map.y + map.height / 2);
  const pin = await phone.evaluate(
    () => JSON.parse(localStorage.getItem("avocado.tehran.v1")).waypoint,
  );
  assert(Math.abs(pin.x - 1530) < 150, "Pin ignored pinch zoom");

  // Tap the active Tajrish checkpoint at its position on the fitted north map.
  await tap("fit-map");
  await phone.touchscreen.tap(
    map.x + map.width * 0.408,
    map.y + map.height * 0.464,
  );
  await tap("travel");
  await phone.waitForSelector("#menu", { state: "hidden" });
  await phone.waitForSelector("#fire");
  assert.match(await phone.innerText("#model"), /PULSE/);
  await phone.waitForFunction(
    () => parseInt(document.querySelector("#meters").textContent) < 90,
  );
  assert(parseInt(await phone.innerText("#meters")) >= 19);
  assert.equal(await phone.innerText("#cash"), "2,500,000 Toman");
  await tap("pause");
  await tap("sadr");
  await phone.waitForSelector("#menu", { state: "hidden" });
  await phone.waitForFunction(() =>
    document.querySelector("#street").textContent.includes("UPPER DECK"),
  );
  assert.match(await phone.innerText("#model"), /PULSE/);
  assert.deepEqual(errors, []);
  console.log(
    "Map gestures, saved waypoints, rerouting, cancellation and fast travel passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
