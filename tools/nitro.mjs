import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
import { Nitro } from "../src/nitro.ts";

const dt = 1 / 60;
const tank = new Nitro();
for (let i = 0; i < 300; i++) assert(tank.step(dt, true, true));
assert.equal(tank.fraction, 0);
for (let i = 0; i < 600; i++) assert(!tank.step(dt, true, true));
assert(Math.abs(tank.fraction - 0.5) < 1e-8);
for (let i = 0; i < 600; i++) tank.step(dt, false, false);
assert.equal(tank.fraction, 1);
assert(tank.step(dt, true, true));

// A single close pass earns 10% even if the car stays in range.
function pass(changes, hit = false) {
  const meter = new Nitro();
  meter.step(2, true, true);
  const player = { x: 0, z: 0, a: 0, v: 22, active: true, ai: false };
  const car = { ...player, x: -2.8, v: 9, ai: true, ...changes };
  for (let z = -8; z < 9; z += 0.25) {
    car.z = z;
    if (hit && z === 0) meter.collision();
    meter.passes(player, [car]);
  }
  return meter.fraction;
}
assert.equal(pass({}), 0.7);
assert.equal(pass({}, true), 0.6);
for (const invalid of [
  { x: 4 },
  { x: 1.9 },
  { v: 0 },
  { a: Math.PI },
  { ai: false },
])
  assert.equal(pass(invalid), 0.6);

// Exercise the real key handlers, car and camera with a controlled clock.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4197, hmr: false },
  plugins: [
    {
      name: "nitro-test",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source.replaceAll("requestAnimationFrame(frame);", "") +
          `
        for (const o of actors.slice(2)) enable(o, false);
        updateAt = Infinity;
        window.boost = {
          advance() {
            frame(prev + 100);
            return {
              speed: hero.v, charge: nitro.fraction, active: nitro.active, fov: camera.fov,
              jets: scene.meshes.filter(m => m.name === "nitro flame" && m.isEnabled() && m.parent === hero.chassis).length,
            };
          },
          run(speed, lateral = 0) {
            place(hero, -22, 523, 0);
            hero.rb.setLinvel(vec(lateral, -speed), true);
            drive(hero, 1 / 60);
            return { speed: hero.v, charge: nitro.fraction, active: nitro.active };
          },
          wreck() { damage(hero, hero.hp); },
        };`
        );
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.boost);
  const advance = () => page.evaluate(() => window.boost.advance());
  const run = (speed, side = 0) =>
    page.evaluate(([v, s]) => window.boost.run(v, s), [speed, side]);
  const keys = page.keyboard;
  const idle = await advance();
  await keys.down("w");
  const normal = await run(0);
  assert.equal((await run(52)).speed, 52);
  await keys.down("ShiftLeft");
  const start = await run(0);
  assert(start.speed > normal.speed * 1.59 && start.speed < normal.speed * 1.7);
  assert((await run(52)).speed > 52);
  assert((await run(66)).speed <= 65);
  await run(0);
  const on = await advance();
  assert(on.active && on.charge < 1 && on.jets === 2 && on.fov > idle.fov);
  assert(await page.isVisible("#tank.boosting"));
  await keys.up("ShiftLeft");
  const off = await advance();
  assert(!off.active && off.charge > on.charge && !off.jets);
  assert(off.fov > idle.fov && off.fov < on.fov);
  const coast = await run(63);
  assert(coast.speed > 62 && coast.speed < 63);
  await keys.down("ShiftRight");
  await keys.down("Space");
  const straight = await run(18);
  const slide = await run(18, 3);
  assert(!slide.active && !straight.active);
  assert(
    Math.abs(
      (slide.charge - straight.charge) / (straight.charge - coast.charge) - 4,
    ) < 1e-6,
  );
  await keys.up("Space");
  assert(!(await run(-4)).active);
  assert((await run(0)).active);
  await keys.press("h");
  const paused = await advance();
  assert(!paused.active && (await advance()).charge === paused.charge);
  await keys.press("h");
  await keys.up("ShiftRight");
  await keys.up("w");
  await keys.press("f");
  await advance();
  assert(await page.isHidden("#tank"));
  await keys.down("ShiftLeft");
  await keys.down("w");
  assert(!(await advance()).active);
  await keys.press("f");
  assert(!(await advance()).active);
  await keys.up("ShiftLeft");
  await keys.down("ShiftLeft");
  assert((await advance()).active);
  await page.evaluate(() => window.boost.wreck());
  const wreck = await advance();
  assert(!wreck.active && !wreck.jets && wreck.fov === idle.fov);
  await keys.press("r");
  assert(!(await advance()).active);
  assert.deepEqual(errors, []);
  console.log(
    "Nitro timing, rewards, driving, controls, camera and exhaust passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
