import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

// Pause the frame loop and advance simulation time deterministically.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4196, hmr: false },
  plugins: [
    {
      name: "fade-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source.replace("requestAnimationFrame(frame);", "") +
            `\nwindow.sim = {
              hero, people, cars, cops, place, crime, recover, damage, wrecks,
              advance(ticks) {
                for (let i = 0; i < ticks; i++) step(1 / 60);
                frame(prev);
                return Number(canvas.style.opacity || 1);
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
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim !== undefined);
  const values = await page.evaluate(() => {
    const {
      hero,
      people,
      cars,
      cops,
      advance,
      place,
      crime,
      recover,
      damage,
      wrecks,
    } = window.sim;
    const screen = [advance(0), advance(18), advance(24)];
    const car = cars[0],
      pedestrian = people.find((o) => o.active);
    const surfaces = (o) => {
      const meshes = [];
      o.body.traverse((m) => {
        if (m.isMesh) meshes.push(m);
      });
      return meshes;
    };
    const meshes = surfaces(car),
      originals = meshes.map((m) => m.material);
    const coverage = (m) => {
      const shader = { uniforms: {}, fragmentShader: "" };
      m.material.onBeforeCompile(shader);
      return shader.uniforms.spawnCoverage?.value ?? 1;
    };
    crime(1);
    // Busy intersections can defer patrol placement to a later pool update.
    for (let i = 0; i < 10 && !cops[0].active; i++) advance(18);
    if (!cops[0].active) throw Error("No patrol spawned");
    place(car, car.x, car.z, car.a);
    place(pedestrian, pedestrian.x, pedestrian.z, pedestrian.a);
    advance(18);
    const partial = [car, pedestrian, cops[0]].map((o) =>
      coverage(surfaces(o)[0]),
    );
    if (
      !meshes.every((m) => m.customDepthMaterial && coverage(m) === partial[0])
    )
      throw Error("Inconsistent fade across vehicle parts and depth pass");
    if (surfaces(hero).some((m) => coverage(m) !== 1))
      throw Error("Shared hero materials affected");
    damage(pedestrian, 100);
    if (surfaces({ body: wrecks.at(-1).model }).some((m) => coverage(m) !== 1))
      throw Error("Wreck inherited fade");
    advance(25);
    if (
      !meshes.every(
        (m, i) => m.material === originals[i] && !m.customDepthMaterial,
      )
    )
      throw Error("Materials not restored");
    recover();
    const recovery = [advance(0), advance(18), advance(24)];
    damage(hero, 100);
    const respawn = [advance(83), advance(14), advance(42)];
    return { screen, recovery, partial, respawn };
  });
  assert.deepEqual(errors, []);
  for (const [dark, mid, light] of [values.screen, values.recovery])
    assert(dark < 0.1 && mid > 0.3 && mid < 0.7 && light === 1);
  assert(
    values.partial.every((v) => v > 0 && v < 1),
    JSON.stringify(values),
  );
  assert(
    values.respawn[0] > 0.3 &&
      values.respawn[1] < 0.1 &&
      values.respawn[2] === 1,
  );
  console.log("Spawn fades passed", values);
} finally {
  await browser?.close();
  await server.close();
}
