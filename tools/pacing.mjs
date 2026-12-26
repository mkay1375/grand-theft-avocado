import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
import { Airtime } from "../src/airtime.ts";

// Reuse the same meter across jumps, including a second takeoff while
// the previous payout is still visible.
const meter = new Airtime();
for (const [ticks, payout] of [
  [17, 0],
  [18, 60_000],
  [29, 80_000],
  [30, 100_000],
  [60, 200_000],
  [180, 600_000],
  [240, 600_000],
]) {
  for (let i = 0; i < ticks; i++) assert.equal(meter.step(1 / 60, true), 0);
  assert.equal(meter.amount, payout);
  if (ticks >= 180) assert.equal(meter.fill, 1);
  assert.equal(meter.step(1 / 60, false), payout);
  assert.equal(meter.step(1 / 60, false), 0);
}
for (let i = 0; i < 80; i++) meter.step(1 / 60, false);
assert.equal(meter.tenths, 0);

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
        const shade = hero.body.getChildMeshes().find(m => m.name === "contact");
        function captureRide() {
          const { x, y, z } = camera.position;
          const world = hero.body.computeWorldMatrix(true);
          let gap = 0, lowest = Infinity;
          for (const axle of axles) {
            const bottom = axle.position.clone();
            // Front and rear rolling radii of the original Azar GT.
            bottom.y -= bottom.z < 0 ? 0.335 : 0.35;
            const p = Vector3.TransformCoordinates(bottom, world);
            const clearance = p.y - terrain.height(p.x, p.z);
            gap = Math.max(gap, Math.abs(clearance));
            lowest = Math.min(lowest, clearance);
          }
          const subject = (driver ?? player).body.position;
          const ground = terrain.height(subject.x, subject.z);
          const patch = shade.computeWorldMatrix(true);
          const origin = patch.getTranslation();
          const normal = Vector3.TransformNormal(new Vector3(0, 1, 0), patch);
          const road = new Vector3(
            -terrain.grade(subject.x, subject.z, 1, 0), 1,
            -terrain.grade(subject.x, subject.z, 0, 1)
          ).normalize();
          return { car: hero.body.position.z, camera: z, gap, count: axles.length,
            lowest, elevation: subject.y, rise: subject.y - ground,
            shadow: shade.isVisible && shade.isEnabled() ? shade.visibility : 0,
            drift: Math.hypot(origin.x - subject.x, origin.y - ground, origin.z - subject.z),
            tilt: Vector3.Distance(normal, road),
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
          crest() {
            // Northbound Shariati, just before the crest at Z = 308 m.
            this.start();
            lead = 0;
            look = Math.atan2(-5, 71);
            place(hero, -12, 326, look);
            loadPhysics(hero.x, hero.z);
            hero.v = 43;
            hero.rb.setLinvel(vec(-sin(look)*hero.v, -cos(look)*hero.v), true);
          },
          obstacle(roof) {
            this.crest();
            // The GT passes under a beam on ascent or over a low wall
            // on descent. Both would intersect its unconstrained arc.
            const y = roof ? -12.95 : -12.25;
            const block = world.createCollider(
              R.ColliderDesc.cuboid(3, 0.1, roof ? 5 : 2.5)
                .setTranslation(-10, y + (roof ? -0.1 : 0.1), roof ? 280 : 305),
            );
            let min = Infinity;
            let touched = 0;
            for (let i = 0; i < 110; i++) {
              step(1 / 60);
              const gap = hero.c.contactCollider(block, 0.15)?.distance;
              if (gap === undefined) continue;
              min = Math.min(min, gap);
              if (gap < 0.003) touched++;
            }
            world.removeCollider(block, false);
            return { min, touched, z: hero.z, clearance: hero.suspension.clearance };
          },
          traffic() {
            this.start();
            place(hero, -15, 390, -0.05);
            const yaw = Math.atan2(-5, 71);
            return [cars[0], cops[0]].map(o => {
              const before = cash;
              place(o, -12, 326, yaw);
              // Give each AI a running start along the same road, then
              // move its target sideways while the wheels are unloaded.
              o.v = 49;
              o.goal = { x: -5, z: 226 };
              let ticks = 0;
              for (let i = 0; i < 105; i++) {
                const air = o.suspension.airborne;
                const heading = o.a;
                if (air) {
                  ticks++;
                  o.goal = { x: 45, z: 226 };
                }
                step(1 / 60);
                if (air && o.a !== heading) throw Error("AI steered in flight");
                if (ticks && !o.suspension.clearance) break;
              }
              enable(o, false);
              if (cash !== before) throw Error("Paid for a traffic jump");
              return { ticks, landed: !o.suspension.clearance };
            });
          },
          keys, recover,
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
              cash, bonus: el("airtime").hidden ? "" : el("bonus").textContent,
              fill: parseFloat(el("airtime").style.getPropertyValue("--fill")),
              yaw: hero.a, airborne: hero.suspension.airborne, charge: nitro.fraction,
              landing: hero.suspension.landing, traction: hero.suspension.traction,
              dust: scene.meshes.filter(m => m.material?.name === "smoke" && m.isEnabled()).length,
              bodyY: hero.body.position.y, colliderY: hero.rb.translation().y,
              spring: hero.chassis.position.y,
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
  const { jump, reset, saved } = await page.evaluate(() => {
    const { sample, keys, recover } = window.pacing;
    window.pacing.crest();
    const jump = [];
    for (let i = 0; i < 200; i++) {
      const pose = sample(1000 / 120);
      jump.push(pose);
      // Alternate braking and boost while the wheels are off the road.
      const inputs = i % 4 < 2 ? ["KeyW", "ShiftLeft"] : ["KeyS", "Space"];
      keys.clear();
      if (pose.airborne) {
        keys.add("KeyA");
        for (const key of inputs) keys.add(key);
      }
    }
    window.pacing.crest();
    for (let i = 0; i < 150; i++) {
      const pose = sample(1000 / 120);
      if (!pose.airborne || pose.bonus !== "+60,000 Toman") continue;
      recover();
      const reset = sample(1000 / 120);
      sample(1000 / 60);
      return {
        jump,
        reset,
        saved: JSON.parse(localStorage.getItem("avocado.tehran.v1")).cash,
      };
    }
    throw Error("No jump before recovery");
  });
  const air = jump.filter((p) => p.airborne);
  const height = Math.max(...jump.map((p) => p.rise));
  console.log("Shariati crest at 120 Hz", {
    height,
    seconds: air.length / 120,
  });
  assert(
    air.every((p) => p.charge === 1),
    "Used nitro in mid-air",
  );
  assert(air.length > 60 && height > 0.45 && height < 1);
  assert(air.some((p) => p.lowest > 0.35 && p.eye > 0.15));
  for (const [i, p] of jump.entries()) {
    assert(
      p.shadow > 0 && p.drift < 0.001 && p.tilt < 0.001,
      "Contact shadow left the road " + JSON.stringify(p),
    );
    if (i)
      assert(
        Math.abs(p.shadow - jump[i - 1].shadow) < 0.06,
        "Shadow popped during takeoff or landing",
      );
  }
  assert(
    air.some((p) => p.shadow < 0.8),
    "Shadow did not soften with height",
  );
  assert(
    jump.at(-1).shadow === 1 && reset.shadow === 1 && reset.drift < 0.001,
    "Landing or recovery retained the jump shadow",
  );
  assert(air[0].pitch > air.at(-1).pitch + 0.05, "Nose stayed up");
  for (const p of air) {
    assert(
      Math.abs(p.speed - air[0].speed) < 0.001 && p.yaw === air[0].yaw,
      "Input changed airborne momentum",
    );
  }
  for (let i = 1; i < jump.length; i++) {
    const p = jump[i];
    assert(Math.abs(p.colliderY - p.bodyY) < 0.0001, "Collider left the car");
    assert(
      Math.abs(p.elevation - jump[i - 1].elevation) < 0.08,
      "Interpolated car snapped to the road",
    );
  }
  const landing = jump.slice(jump.lastIndexOf(air.at(-1)) + 1);
  const payout = Math.floor(air.length / 12) * 20_000;
  const balance = jump[0].cash + payout;
  assert(
    air.every((p) => p.cash === jump[0].cash),
    "Paid in mid-air",
  );
  assert(air.some((p) => p.bonus === "+60,000 Toman" && p.fill >= 30));
  assert(air.some((p) => p.bonus === "+100,000 Toman" && p.fill >= 50));
  assert(
    landing.every((p) => p.cash === balance),
    "Expected one payout",
  );
  assert.equal(landing[0].bonus, air.at(-1).bonus);
  assert.equal(reset.bonus, "");
  assert.equal(reset.cash, balance);
  assert.equal(saved, balance);
  assert(landing[0].landing > 0 && reset.landing === 0);
  assert(air.every((p) => !p.traction && !p.dust));
  assert(
    landing[0].spring < 0 && landing[0].traction > 0 && landing[0].traction < 1,
  );
  assert(
    landing.some((p) => p.dust > 0),
    "Missing tyre dust",
  );
  assert.equal(landing.at(-1).traction, 1);
  assert.equal(landing.at(-1).dust, 0);
  assert.equal(reset.traction, 1);
  assert.equal(
    new Set(jump.filter((p) => p.landing).map((p) => p.t)).size,
    1,
    "Expected one landing tick, regardless of render rate",
  );
  assert(
    landing.some((p) => p.spring < -0.02),
    "No landing compression",
  );
  assert(jump.at(-1).gap < 0.002 && !jump.at(-1).airborne);
  assert(
    reset.car === 523 && reset.gap < 0.002 && !reset.airborne,
    "Recovery retained flight state",
  );
  for (const roof of [false, true]) {
    const result = await page.evaluate(
      (roof) => window.pacing.obstacle(roof),
      roof,
    );
    console.log(
      roof ? "Landing on a low obstacle" : "Overhead clearance",
      result,
    );
    assert(
      result.min > -0.002 && result.touched > 0,
      "Missed vertical collision",
    );
    assert(
      result.z < 270 && result.clearance === 0,
      "Car did not return to the road",
    );
  }
  const traffic = await page.evaluate(() => window.pacing.traffic());
  assert(
    traffic.every((p) => p.ticks > 15 && p.landed),
    JSON.stringify(traffic),
  );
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
