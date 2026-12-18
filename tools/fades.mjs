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
            `\nimport {shadow} from "./render"; window.sim = {shadow, terrain,
              hero, people, cars, cops, place, crime, recover, damage, enter,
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
      enter,
    } = window.sim;
    const screen = [advance(0), advance(18), advance(24)];
    const car = cars[0],
      pedestrian = people.find((o) => o.active);
    const surfaces = (o) => o.body.getChildMeshes();
    const meshes = surfaces(car),
      originals = meshes.map((m) => m.material);
    const coverage = (m) => m.visibility;
    const { shadow, terrain } = window.sim;
    if (
      !shadow.enableSoftTransparentShadow ||
      !shadow.transparencyShadow ||
      !meshes.some((m) => shadow.getShadowMap().renderList.includes(m))
    )
      throw Error("Fading shadow pass disabled");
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
    if (!meshes.every((m) => coverage(m) === partial[0]))
      throw Error("Inconsistent fade across vehicle parts and depth pass");
    if (surfaces(hero).some((m) => coverage(m) !== 1))
      throw Error("Shared hero materials affected");
    damage(pedestrian, 100);
    if (surfaces(pedestrian).some((m) => coverage(m) !== 1))
      throw Error("Wreck inherited fade");
    advance(25);
    if (
      !meshes.every((m, i) => m.material === originals[i] && coverage(m) === 1)
    )
      throw Error("Materials not restored");
    const contact = meshes.find((m) => m.name === "contact");
    const tyres = (o) =>
      o.body
        .getChildTransformNodes()
        .filter((n) => n.isEnabled() && /^Wheel_[FR][LR]$/.test(n.name))
        .map((node) => ({ node, axle: node.parent }));
    const detached = (parts) => parts.filter(({ node }) => !node.parent);
    const restored = (parts) =>
      parts.length === 4 &&
      parts.every(
        ({ node, axle }) =>
          node.parent === axle && !node.position.lengthSquared(),
      );
    const wheels = tyres(car);
    damage(car, 100);
    const loose = detached(wheels);
    if (loose.length !== 2) throw Error("Wreck lost the wrong wheels");
    const hub = loose[0].node.position.clone();
    advance(45);
    if (loose[0].node.position.equals(hub))
      throw Error("Detached wheel did not roll");
    for (const o of [car, pedestrian])
      if (o.active || o.rb.isEnabled() || !o.body.isEnabled())
        throw Error("Wreck must reuse the visible rig with physics disabled");
    if (
      contact.isEnabled() ||
      !car.body.rotation.z ||
      Math.abs(car.body.position.y - terrain.height(car.x, car.z) - 1) >
        0.001 ||
      !pedestrian.body.rotation.x
    )
      throw Error("Wreck pose or shadow incorrect");
    advance(270);
    if (!restored(wheels)) throw Error("Pooled vehicle lost its wheels");
    for (const o of [car, pedestrian])
      if (
        o.body.isEnabled() ||
        o.body.isDisposed() ||
        o.body.position.y ||
        o.body.rotation.x ||
        o.body.rotation.z
      )
        throw Error("Wreck did not reset for reuse");
    for (let i = 0; i < 30 && !car.active; i++) advance(24);
    if (!car.active || !contact.isEnabled() || !car.rb.isEnabled())
      throw Error("Recycled car lost its contact shadow or collider");
    // Recover the original car while its unoccupied wreck is still visible.
    recover();
    advance(1);
    enter();
    if (hero.hp !== 100) throw Error("Parked car retained driver health");
    damage(hero, 100);
    advance(24);
    if (!hero.body.rotation.z) throw Error("Expected an overturned car");
    recover();
    const recovery = [advance(0), advance(18), advance(24)];
    if (
      Math.abs(
        hero.body.rotation.z - terrain.incline(hero.x, hero.z, hero.a).roll,
      ) > 0.001 ||
      Math.abs(hero.body.position.y - terrain.height(hero.x, hero.z)) > 0.001 ||
      !hero.active
    )
      throw Error("Recovered car retained wreck pose");
    const heroWheels = tyres(hero);
    damage(hero, 100);
    if (hero.hp !== 100) throw Error("Occupied car lost its extra health");
    if (detached(heroWheels).length)
      throw Error("Wheels detached before the car was wrecked");
    damage(hero, 100);
    if (detached(heroWheels).length !== 2)
      throw Error("Expected loose wheels on driven car");
    const respawn = [advance(83), advance(14), advance(42)];
    if (!restored(heroWheels)) throw Error("Respawn did not restore wheels");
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
