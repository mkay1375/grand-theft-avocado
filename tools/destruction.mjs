import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Keep the camera still and advance the same simulation ticks on both devices.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4206, hmr: false },
  plugins: [
    {
      name: "destruction-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source.replaceAll("requestAnimationFrame(frame);", "") +
            `
          import { mobile } from "./render";
          window.sim={ scene, world, mobile, damage, colliders, things, thingsNear, stream, hero,
            cars, cops, people, place, recover, toggleSound,
            tick(){step(1/60)}, render(){frame(prev)}, changed(){return sceneryChanged},
            advance(n){for(let i=0;i<n;i++) fragments(1/60)}
          };`
          );
      },
    },
  ],
});

async function verify() {
  const {
    scene,
    world,
    mobile,
    damage,
    colliders,
    things,
    stream,
    hero,
    tick,
    render,
    changed,
    advance,
  } = window.sim;
  const check = (test, msg) => {
    if (!test) throw Error(msg);
  };
  const pool = () => scene.meshes.filter((m) => m.name === "fragment");
  const live = () => pool().filter((m) => m.isEnabled());
  const nearby = [...colliders.keys()];
  const one = (kind) => nearby.find((o) => o.kind === kind);
  const lamp = one("lamp");
  render();
  damage(lamp, 5);
  check(!changed() && !pool().length, "Nonfatal hit fractured the lamp");
  const bodies = world.bodies.len(),
    shapes = world.colliders.len();
  damage(lamp, 50, 1, 0);
  check(changed() && live().length >= 3, "Missing lamp parts");
  const pole = live().find(
    (m) => Math.abs(m.position.y - lamp.y - 4.5) < 0.001,
  );
  check(pole && pole.getTotalVertices() === 24, "Missing original mast");
  check(
    world.bodies.len() === bodies && world.colliders.len() === shapes,
    "Fragments created physics objects",
  );
  tick();
  render();
  check(!colliders.has(lamp), "Broken lamp blocks traffic");
  advance(36);
  check(
    !changed() &&
      pole.position.x > lamp.x &&
      (pole.rotation.x !== 0 || pole.rotation.z !== 0),
    "Falling lamp missed hit direction or dirtied district",
  );
  advance(300);
  check(!live().length, "Lamp never recycled");

  function validate() {
    check(
      live().every(
        (m) =>
          m.material &&
          m.isVerticesDataPresent("uv") &&
          m.subMeshes[0].indexCount === m.getTotalIndices() &&
          m.position.asArray().every(Number.isFinite),
      ),
      "Incomplete geometry after reuse",
    );
  }
  damage(one("sign"), 50);
  check(
    live().some((m) => m.material.name === "Tajrish"),
    "Missing sign lettering",
  );
  validate();
  advance(300);
  for (const style of [0, 1, 2]) {
    const tree =
      nearby.find((o) => o.kind === "tree" && o.style === style) ??
      things.find((o) => o.kind === "tree" && o.style === style);
    damage(tree, 50);
    validate();
    check(
      live().some((m) => m.material.name === "canopy" + style) &&
        live().some(
          (m) =>
            m.getTotalVertices() > 1000 &&
            !m.material.name.startsWith("canopy"),
        ),
      "Missing original wood or leaves",
    );
    advance(300);
  }
  const building = nearby.find((o) => o.footprint && o.h >= 12);
  check(building, "No mapped polygon near spawn");
  damage(building, 500);
  validate();
  const count = live().length;
  check(
    count > 8 && count <= (mobile ? 16 : 32),
    "Unexpected building part count",
  );
  render();
  const cap = mobile ? 16 : 32;
  // Hit enough objects to reuse slots before the previous occupants land.
  for (const o of nearby
    .filter((o) => o.kind === "building" && o !== building)
    .slice(0, 6)) {
    damage(o, 500);
    validate();
  }
  check(
    pool().length === cap && live().length === cap,
    "Fragment pool grew or stopped reusing slots",
  );
  render();
  advance(360);
  check(!live().length, "Debris did not expire");
  const landmark = window.sim
    .thingsNear(-373, -16, 40)
    .find((o) => o.landmark === "shrine");
  stream(landmark.x, landmark.z, 0, true);
  damage(landmark, 500);
  validate();
  check(
    live().some((m) => m.material.name === "faience"),
    "Missing original tile work",
  );
  advance(360);
  stream(hero.x, hero.z, 0, true);
  check(!live().length && pool().length === cap, "Unbounded fragment pool");
  // Check visible fire as well as mesh lifetime on both renderer paths.
  const { cars, cops, people, place, recover, toggleSound } = window.sim;
  const explosions = () => scene.meshes.filter((m) => m.name === "explosion");
  const burning = () => explosions().filter((m) => m.isEnabled());
  const engine = scene.getEngine();
  async function firePixels() {
    render();
    const pixels = await engine.readPixels(
      0,
      0,
      engine.getRenderWidth(),
      engine.getRenderHeight(),
    );
    let total = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 220 && pixels[i + 1] > 80 && pixels[i + 2] < 100) total++;
    return total;
  }
  damage(people[0], 100);
  damage(hero, 199);
  check(!burning().length, "Explosion without a wreck");
  const before = await firePixels();
  damage(hero, 1);
  damage(hero, 1);
  check(burning().length === 1, "Expected exactly one explosion");
  advance(17);
  check((await firePixels()) > before + 1000, "Missing fireball on screen");
  recover();
  check(!burning().length, "Recovery kept an explosion on the car");

  toggleSound();
  const car = cars[0];
  place(car, hero.x + 2, hero.z - 10, 1.3);
  damage(car, 100);
  const blast = burning()[0];
  check(
    blast && blast.position.equals(car.body.position),
    "Misplaced traffic explosion",
  );
  advance(60);
  render();
  check(
    blast.isEnabled() && hero.hp === 100,
    "Missing smoke or damage to the parked car",
  );
  advance(90);
  check(!burning().length, "Explosion did not expire");

  const limit = mobile ? 2 : 4;
  for (const [i, cop] of cops.entries()) {
    place(cop, hero.x + i * 4, hero.z - 15, 0);
    damage(cop, 100);
  }
  render();
  check(
    explosions().length === limit &&
      burning().length === limit &&
      burning().every((m) => m.geometry === blast.geometry),
    "Explosion pool did not reuse geometry",
  );
  return { mobile, buildingParts: count, slots: cap, explosions: limit };
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 720, height: 405 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(
      server.resolvedUrls.local[0] +
        (mobile ? "?quality=medium" : "?quality=high"),
    );
    await page.waitForFunction(() => window.sim !== undefined);
    await page.keyboard.press("1"); // Enable audio with a gesture.
    const result = await page.evaluate(verify);
    assert.equal(result.mobile, mobile);
    assert.deepEqual(errors, []);
    console.log("Destruction checks passed", result);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
