import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

// Keep real input handlers and physics, but advance the clock explicitly so
// that even a quick key press can be tested between two simulation ticks.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4193, hmr: false },
  plugins: [
    {
      name: "horn-test",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source.replaceAll("requestAnimationFrame(frame);", "") +
          `
          for (const o of actors.slice(2)) enable(o, false);
          window.sim = {
            hero, player, cars, cops, people, enable, place, closest, damage, crime,
            get mix() { return mix; },
            get horn() { return !!hornUntil; },
            get wanted() { return wanted; },
            advance(n) {
              updateAt = Infinity;
              for (let i=0; i<n; i++) step(1 / 60);
              updateAudio(driver ?? player);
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
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim !== undefined);
  const horn = () => page.evaluate(() => window.sim.horn);
  const advance = (n) => page.evaluate((n) => window.sim.advance(n), n);
  const press = (key) => page.keyboard.press(key);
  await page.evaluate(() => {
    const { hero, cars, cops, people, closest, place } = window.sim;
    const start = closest(-24, 553),
      end = closest(-20, 471);
    const angle = Math.atan2(start.x - end.x, start.z - end.z);
    const lane = (o, gap) => {
      place(
        o,
        hero.x - gap * Math.sin(angle),
        hero.z - gap * Math.cos(angle),
        angle,
      );
      o.prev = start;
      o.goal = end;
    };
    place(hero, -24 + (30 * 4) / 82, 523, angle);
    lane(cars[0], 14);
    lane(cars[1], 47);
    lane(cars[2], -10);
    cars[2].ai = false;
    place(cops[0], hero.x - 7, hero.z + 8, angle);
    const person = people[0];
    place(person, -14, 515, Math.PI);
    person.walk = {
      path: { x: -14, z: 490, dx: 0, dz: 1, length: 35 },
      dir: 1,
    };
    place(people[1], -14, 480, 0);
    people[1].walk = {
      path: { x: -14, z: 468, dx: 0, dz: 1, length: 20 },
      dir: -1,
    };
  });
  await press("m");
  await press("b");
  assert(await horn());
  await advance(60);
  const reaction = await page.evaluate(() => {
    const { hero, cars, cops, people, wanted } = window.sim;
    const [car, far, parked] = cars;
    const displacement =
      (car.x - hero.x) * Math.cos(hero.a) - (car.z - hero.z) * Math.sin(hero.a);
    return {
      displacement,
      fleeing: people[0].z < 514 && people[0].v > 3,
      wanted,
      unaffected:
        !far.yieldToHorn &&
        !parked.yieldToHorn &&
        !cops[0].yieldToHorn &&
        people[1].panic <= 0,
    };
  });
  console.log("One second after a muted tap", reaction);
  assert(!(await horn()));
  assert(reaction.fleeing && reaction.unaffected && reaction.wanted === 0);
  assert(reaction.displacement > 0.6);
  // Keep the patrol from ramming our stationary reference car.
  await page.evaluate(() => window.sim.enable(window.sim.cops[0], false));
  await advance(55);
  const clearance = await page.evaluate(() => {
    const {
      hero,
      cars: [car],
    } = window.sim;
    return (
      (car.x - hero.x) * Math.cos(hero.a) - (car.z - hero.z) * Math.sin(hero.a)
    );
  });
  assert(
    clearance > 2 && clearance < 4,
    "Expected room to pass, got " + clearance,
  );
  await advance(70);
  assert(
    await page.evaluate(
      () => !window.sim.cars[0].yieldToHorn && window.sim.people[0].panic <= 0,
    ),
  );

  await press("m");
  // A stopped car facing us cannot steer until it makes room. Check its
  // rear clearance first with a parked car in the way, then without it.
  await page.evaluate(() => {
    const { hero, cars, place, closest } = window.sim;
    for (const [o, gap] of [
      [cars[0], 7],
      [cars[2], 12],
    ]) {
      place(
        o,
        hero.x - gap * Math.sin(hero.a),
        hero.z - gap * Math.cos(hero.a),
        hero.a + Math.PI,
      );
      o.prev = closest(-20, 471);
      o.goal = closest(-24, 553);
    }
  });
  await press("b");
  await advance(20);
  assert.equal(await page.evaluate(() => window.sim.cars[0].v), 0);
  await page.evaluate(() => window.sim.enable(window.sim.cars[2], false));
  await advance(60);
  assert(
    await page.evaluate(() => {
      const {
        cars: [car],
        hero,
      } = window.sim;
      return car.v < 0 && Math.hypot(car.x - hero.x, car.z - hero.z) > 8;
    }),
  );
  await page.keyboard.down("b");
  await advance(24);
  assert(await horn());
  await page.keyboard.up("b");
  await advance(1);
  assert(!(await horn()));
  for (const cancel of ["h", "r", "f"]) {
    await page.keyboard.down("b");
    assert(await horn());
    await press(cancel);
    assert(!(await horn()));
    await page.keyboard.up("b");
    if (cancel === "h") {
      await press("b");
      assert(!(await horn()));
      await press("h");
    }
  }
  await press("b");
  assert(!(await horn()), "Honked while walking");
  await press("f");
  await page.keyboard.down("b");
  assert(await horn());
  await page.evaluate(() => window.sim.damage(window.sim.hero, 200));
  assert(!(await horn()), "Horn stuck after a wreck");
  await page.keyboard.up("b");

  // One response per nearby pedestrian per panic, even across a held
  // horn, repeated crimes and a trip across the 20 m hearing boundary.
  await press("r");
  await page.evaluate(() => {
    const { hero, people, enable, place, mix } = window.sim;
    for (const p of people) enable(p, false);
    for (const [i, offset] of [6, -8, 24].entries()) {
      const p = people[i];
      place(p, hero.x + offset, hero.z - 2, 0);
      p.walk = {
        path: { x: p.x, z: p.z - 30, dx: 0, dz: 1, length: 60 },
        dir: -1,
      };
    }
    const play = mix.scream;
    window.calls = [];
    mix.scream = (female, range) => {
      window.calls.push(female);
      return play(female, range);
    };
  });
  const calls = () => page.evaluate(() => window.calls);
  await page.keyboard.down("b");
  await advance(30);
  await page.keyboard.up("b");
  await page.evaluate(() => {
    const { hero, place, advance, crime } = window.sim;
    crime(1);
    place(hero, -22, 560, 0);
    advance(2);
    place(hero, -22, 523, 0);
    advance(2);
  });
  assert.deepEqual(await calls(), [true, false]);
  const panicAgain = () =>
    page.evaluate(() => {
      const { people, crime, advance } = window.sim;
      for (const p of people) p.panic = 0;
      advance(1);
      crime(1);
      advance(1);
    });
  await press("m");
  await panicAgain();
  assert.deepEqual(await calls(), [true, false]);
  await press("m");
  await panicAgain();
  assert.deepEqual(await calls(), [true, false, true, false]);

  // Render the actual Web Audio graph without using a microphone or speakers.
  const levels = await page.evaluate(async () => {
    const { createMix } = await import("/src/audio.ts");
    const rate = 44100;
    const ctx = new OfflineAudioContext(1, rate * 16, rate);
    const mix = createMix(ctx);
    await mix.loadSamples();
    mix.horn(true);
    function at(t, fn) {
      ctx.suspend(t).then(() => {
        fn();
        return ctx.resume();
      });
    }
    at(0.35, () => mix.horn(false));
    at(0.7, () => mix.drive(0, 315, false, 0));
    at(1, () => mix.drive(10, 315, true, 0.5));
    at(1.5, () => {
      mix.quiet(true);
      mix.horn(true);
      mix.impact(20);
    });
    at(2, () => {
      mix.horn(false);
      mix.drive(0, 0, false, 0);
      mix.quiet(false);
      mix.street(0, 70);
    });
    at(4, () => mix.street(0, 8));
    at(5, () => mix.street(0, Infinity));
    at(5.5, () => mix.blast(5));
    at(8, () => mix.scream(false, 5));
    let capped = false;
    at(10, () => {
      for (let i = 0; i < 3; i++) mix.scream(true, 5);
      capped = !mix.scream(false, 5);
    });
    at(10.6, () => mix.quiet(true));
    at(10.9, () => mix.quiet(false));
    at(11.1, () => mix.nitro(true));
    at(11.4, () => mix.quiet(true));
    at(11.6, () => {
      mix.nitro(false);
      mix.quiet(false);
    });
    let softRate, hardRate;
    at(12.5, () => {
      softRate = mix.land(0.15, 0).playbackRate.value;
    });
    at(13.2, () => {
      hardRate = mix.land(1, 0).playbackRate.value;
    });
    at(13.9, () => mix.land(1, 22));
    at(14.6, () => mix.land(1, 60));
    at(15.2, () => mix.land(1, 0));
    at(15.25, () => mix.quiet(true));
    at(15.3, () => mix.quiet(false));
    const data = (await ctx.startRendering()).getChannelData(0);
    function rms(t) {
      const segment = data.slice(t * rate, (t + 0.1) * rate);
      return Math.sqrt(
        segment.reduce((sum, v) => sum + v * v, 0) / segment.length,
      );
    }
    // Two renders with independently randomized tyre noise must match
    // sample for sample in normal driving, even alongside traffic.
    async function cruise() {
      const road = new OfflineAudioContext(1, rate, rate);
      const car = createMix(road);
      car.drive(30, 315, true, 0);
      car.street(0.8, Infinity);
      return (await road.startRendering()).getChannelData(0);
    }
    const a = await cruise(),
      b = await cruise();
    return {
      clean: a.every((v, i) => v === b[i]) && a.some((v) => Math.abs(v) > 0.01),
      boost: rms(11.2),
      quietBoost: rms(11.5),
      boostTail: rms(11.88),
      far: rms(3),
      near: rms(4.8),
      gone: rms(5.4),
      blast: rms(5.55),
      tail: rms(6.6),
      male: rms(8.2),
      female: rms(10.3),
      stopped: rms(11),
      capped,
      horn: rms(0.18),
      released: rms(0.58),
      idle: rms(0.88),
      accelerating: rms(1.3),
      muted: rms(1.8),
      softRate,
      hardRate,
      soft: rms(12.55),
      hard: rms(13.25),
      nearby: rms(13.95),
      distant: rms(14.65),
      stoppedLanding: rms(15.35),
    };
  });
  assert(levels.clean);
  assert(
    levels.near > levels.far && levels.far > 0.005 && levels.gone < 0.0005,
  );
  assert(levels.blast > levels.tail && levels.tail > 0.005);
  assert(levels.male > 0.01 && levels.female > 0.01);
  assert(levels.capped && levels.stopped < 0.0005);
  assert(levels.horn > levels.idle && levels.idle > 0.002);
  assert(levels.released < 0.0005 && levels.muted < 0.0005);
  assert(levels.accelerating > levels.idle);
  assert(levels.hard > 2 * levels.soft && levels.soft > 0.005);
  assert(levels.hardRate < levels.softRate);
  assert(levels.hard > levels.nearby && levels.nearby > 0.005);
  assert(levels.distant < 0.0005 && levels.stoppedLanding < 0.0005);
  assert.deepEqual(errors, []);
  assert(
    levels.boost > 0.015 &&
      levels.quietBoost < 0.001 &&
      levels.boostTail < 0.003,
  );
  console.log("Horn, recovery and audio checks passed", levels);
} finally {
  await browser?.close();
  await server.close();
}
