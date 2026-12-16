import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Feed the real frame loop synthetic display times. Sample the exact pose
// submitted to draw, before the simulation transforms are restored.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4199, hmr: false },
  plugins: [
    {
      name: "pacing-test",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source
            .replaceAll("requestAnimationFrame(frame);", "")
            .replace(
              /\bdraw\([^;]+\);/,
              "pose = { car: hero.body.position.z, camera: camera.position.z };",
            ) +
          `
        let pose;
        window.pacing = {
          start() {
            for (const o of actors) if (o !== hero) enable(o, false);
            updateAt = Infinity;
            recover();
            hero.v = 16;
            hero.rb.setLinvel(vec(-sin(hero.a)*hero.v, -cos(hero.a)*hero.v), true);
          },
          recover,
          sample(ms) {
            pose = undefined;
            frame(prev + ms);
            if (!pose) throw Error("Missing draw");
            return { ...pose, ms, t, speed: hero.v, z: hero.z,
              body: hero.body.position.z, physics: hero.rb.translation().z };
          }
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
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.pacing);
  const { moving, parked } = await page.evaluate(() => {
    const { start, sample, recover } = window.pacing;
    start();
    const moving = [sample(34)]; // Establish a pair of moving physics poses.
    for (let i = 0; i < 36; i++) moving.push(sample(1000 / 120));
    for (let i = 0; i < 16; i++)
      for (const hz of [37, 50, 75]) moving.push(sample(1000 / hz));
    recover();
    return { moving, parked: [1, 8, 20, 27].map(sample) };
  });
  assert.deepEqual(errors, []);
  let elapsed = 0;
  const first = moving[0],
    offset = first.camera - first.car;
  for (let i = 1; i < moving.length; i++) {
    const prev = moving[i - 1],
      p = moving[i];
    elapsed += p.ms / 1000;
    const ticks = (p.t - first.t) * 60;
    assert(
      Math.abs(ticks - Math.round(ticks)) < 1e-6 &&
        Math.abs(ticks - elapsed * 60) < 1.00001,
      "Physics lost its fixed step",
    );
    assert.equal(p.z, p.physics);
    assert.equal(p.body, p.z);
    // On this clear, straight stretch, coasting speed changes only slightly
    // in one frame. Repeating a pose or skipping a frame fails this bound.
    const speed = ((prev.car - p.car) * 1000) / p.ms;
    assert(
      p.speed > 12 && Math.abs(speed - p.speed) < 0.3,
      "Uneven motion " + JSON.stringify(p),
    );
    assert(
      Math.abs(p.camera - p.car - offset) < 0.001,
      "Camera fell out of step",
    );
  }
  for (const p of parked) {
    assert.equal(p.car, 523);
    assert(
      Math.abs(p.camera - p.car - offset) < 0.001,
      "Camera drifted on recovery",
    );
  }
  console.log(
    "Pacing passed on",
    moving.length - 1,
    "frames at 120 Hz and mixed 37/50/75 Hz",
  );
} finally {
  await browser?.close();
  await server.close();
}
