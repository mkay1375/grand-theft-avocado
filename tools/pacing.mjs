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
            .replace(/\bdraw\([^;]+\);/, "pose = captureRide();") +
          `
        let pose;
        const axles = hero.body.getChildTransformNodes().filter(n => n.name === "axle");
        function captureRide() {
          const { x, y, z } = camera.position;
          const world = hero.body.computeWorldMatrix(true);
          let gap = 0;
          for (const axle of axles) {
            const bottom = axle.position.clone();
            // Front and rear rolling radii of the original Azar GT.
            bottom.y -= bottom.z < 0 ? 0.335 : 0.35;
            const p = Vector3.TransformCoordinates(bottom, world);
            gap = Math.max(gap, Math.abs(p.y - terrain.height(p.x, p.z)));
          }
          const subject = (driver ?? player).body.position;
          return { car: hero.body.position.z, camera: z, gap, count: axles.length,
            distance: (x - subject.x) * sin(look) + (z - subject.z) * cos(look),
            eye: y - 2.73 - terrain.height(x, z),
            road: hero.body.rotation.x, cabin: hero.chassis.rotation.x,
            pitch: Math.asin(-hero.chassis.computeWorldMatrix(true).m[9]) };
        }
        window.pacing = {
          start(hill = false) {
            for (const o of actors) if (o !== hero) enable(o, false);
            updateAt = Infinity;
            recover();
            if (hill) {
              // The straight approach to Shariati's 13% climb at Z = 154 m.
              lead = 0;
              look = Math.atan2(-1, 18);
              place(hero, -10 - 11 / 18, 180, look);
              loadPhysics(hero.x, hero.z);
            }
            hero.v = hill ? 25 : 16;
            hero.rb.setLinvel(vec(-sin(hero.a)*hero.v, -cos(hero.a)*hero.v), true);
          },
          recover,
          view: () => ({ yaw: look, pitch, driving: !!driver, wanted, focus }),
          obstructed() {
            // A low overhead obstacle forces a close view in the middle of the curve.
            lead = look = 0;
            place(hero, -9.2, 154.16, 0);
            const { x, y, z } = hero.body.position;
            const beam = world.createCollider(
              R.ColliderDesc.cuboid(0.9, 0.3, 0.08).setTranslation(x, y + 2.73, z + 1),
            );
            frame(prev + 1000 / 60);
            world.removeCollider(beam, false);
            const distance = camera.position.z - z;
            const angle = Math.atan2(camera.position.y - y - 2.73, distance);
            const view = camera.getDirection(new Vector3(0, 0, -1));
            return { distance, error: Math.abs(Math.asin(-view.y) - pitch - angle) };
          },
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
  const { moving, parked, hill, close } = await page.evaluate(() => {
    const { start, sample, recover } = window.pacing;
    start();
    const moving = [sample(34)]; // Establish a pair of moving physics poses.
    for (let i = 0; i < 36; i++) moving.push(sample(1000 / 120));
    for (let i = 0; i < 16; i++)
      for (const hz of [37, 50, 75]) moving.push(sample(1000 / hz));
    start(true);
    const hill = Array.from({ length: 240 }, () => sample(1000 / 120));
    const close = window.pacing.obstructed();
    recover();
    return { moving, hill, close, parked: [1, 8, 20, 27].map(sample) };
  });
  const distances = await page.evaluate(() => {
    const { sample, recover } = window.pacing;
    recover();
    const press = (code) =>
      window.dispatchEvent(new KeyboardEvent("keydown", { code }));
    const cycle = () =>
      Array.from({ length: 3 }, () => {
        const { distance } = sample(17);
        press("KeyV");
        return distance;
      });
    const driving = cycle();
    press("KeyF");
    const walking = cycle();
    recover();
    return { driving, walking };
  });
  for (const [normal, far, close] of Object.values(distances)) {
    assert(close < normal && normal < far, JSON.stringify(distances));
  }
  console.log("Camera distances (normal, far, close)", distances);
  const swipe = await page.evaluate(() => {
    const { view, sample } = window.pacing;
    const game = document.querySelector("#game");
    const pan = (options = {}) =>
      !game.dispatchEvent(
        new WheelEvent("wheel", {
          cancelable: true,
          bubbles: true,
          deltaX: 100,
          deltaY: -40,
          ...options,
        }),
      );
    const before = view();
    const consumed = pan();
    const turned = view();
    sample(100);
    const held = view();
    for (let i = 0; i < 15; i++) sample(100);
    const centered = view();
    const press = (code) =>
      window.dispatchEvent(new KeyboardEvent("keydown", { code }));
    press("KeyF");
    const foot = view();
    pan();
    sample(100);
    const aimed = view();
    pan({ ctrlKey: true }); // Trackpad pinch
    press("KeyH");
    pan();
    return {
      overscroll: getComputedStyle(document.documentElement)
        .overscrollBehaviorX,
      consumed,
      before,
      turned,
      held,
      centered,
      foot,
      aimed,
      paused: view(),
    };
  });
  assert.equal(swipe.overscroll, "none");
  assert(swipe.consumed, "Browser received the trackpad gesture");
  assert.notEqual(swipe.turned.yaw, swipe.before.yaw);
  assert.notEqual(swipe.turned.pitch, swipe.before.pitch);
  assert.deepEqual(swipe.held, swipe.turned, "Chase camera fought the swipe");
  assert(Math.abs(swipe.centered.yaw - swipe.before.yaw) < 0.01);
  assert(Math.abs(swipe.centered.pitch - swipe.before.pitch) < 0.01);
  assert(!swipe.aimed.driving);
  assert.notEqual(swipe.aimed.yaw, swipe.foot.yaw);
  assert(
    swipe.aimed.focus > swipe.foot.focus,
    "Swipe did not engage shoulder aim",
  );
  assert.equal(swipe.aimed.wanted, 0, "Aiming fired a shot");
  assert.deepEqual(
    swipe.paused,
    swipe.aimed,
    "Pinch or pause moved the camera",
  );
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
  // Check the actual visible rig halfway between ticks as well as on ticks.
  const peak = (metric) => Math.max(...hill.map(metric));
  const contact = peak((p) => p.gap);
  const correction = peak((p) => Math.abs(p.eye));
  const step = peak((p, i) => {
    const prev = hill[i - 1] ?? p;
    return Math.abs(p.pitch - prev.pitch);
  });
  console.log("Shariati at 120 Hz", {
    tyreGapMm: contact * 1000,
    cameraTravelCm: correction * 100,
    pitchStepDegrees: (step * 180) / Math.PI,
  });
  assert(
    hill.every((p) => p.count === 4) && contact < 0.002,
    "Tyre missed road",
  );
  assert(
    peak((p) => p.road) > 0.12 && peak((p) => -p.cabin) > 0.005,
    "Missing suspension response",
  );
  assert(step < 0.0035, "Chassis snapped between frames");
  assert(
    correction > 0.02 && correction <= 0.3,
    "Missing or excessive camera travel",
  );
  assert(
    close.distance > 0.6 && close.distance < 0.8 && close.error < 0.003,
    "Camera lost framing near a wall " + JSON.stringify(close),
  );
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
