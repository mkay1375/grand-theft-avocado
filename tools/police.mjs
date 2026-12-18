import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

// Control the clock and spawn traffic explicitly in this test session.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4195, hmr: false },
  plugins: [
    {
      name: "police-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            `
            paused = true;
            for (const o of actors.slice(2)) enable(o, false);
            window.sim = {
              hero, player, cars, people, cops, things, place, enable,
              recover, crime, damage, enter,
              autopilot, closest, populate, hud, get wanted() { return wanted; },
              advance(ticks) {
                updateAt = Infinity;
                for (let i = 0; i < ticks; i++) step(1 / 60);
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
  page.on("pageerror", console.error);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim !== undefined);
  const collisions = await page.evaluate(() => {
    const { hero, player, cars, people, cops, things, place, enable, advance } =
      window.sim;
    if (
      hero.hp !== 200 ||
      player.hp !== 200 ||
      [...cars, ...people, ...cops].some((o) => o.hp !== 100)
    )
      throw Error("Unexpected initial player or NPC health");
    function crash(target, gap) {
      place(hero, target.x, target.z + gap, 0);
      hero.rb.setLinvel({ x: 0, y: 0, z: -15 }, true);
      advance(1);
      return { hp: target.hp, wanted: window.sim.wanted };
    }
    const car = cars[0];
    place(car, hero.x, hero.z - 5, 0);
    const civilian = crash(car, 4.4);
    enable(car, false);
    const sign = crash(
      things.find((o) => o.kind === "sign"),
      2.3,
    );
    const person = people.find((p) => p.walk);
    place(person, -22, 510, 0);
    person.ai = false;
    const pedestrian = crash(person, 2.5);
    enable(person, false);
    return { civilian, sign, pedestrian };
  });
  assert(collisions.civilian.hp > 0 && collisions.civilian.hp < 100);
  assert.equal(collisions.civilian.wanted, 0);
  assert.deepEqual(collisions.sign, { hp: 0, wanted: 0 });
  assert.equal(collisions.pedestrian.hp, 0);
  assert.equal(collisions.pedestrian.wanted, 1);

  // Check real pushes, including a contact that began before the car moved.
  const strikes = await page.evaluate(() => {
    const { hero, people, place, recover, advance } = window.sim;
    function strike(index, x, z, vx, vz, resting = false) {
      recover();
      const p = people[index];
      place(hero, -22, 510, 0);
      place(p, hero.x + x, hero.z + z, 0);
      p.walk = {
        path: { x: p.x, z: p.z - 10, dx: 0, dz: 1, length: 20 },
        dir: 1,
      };
      p.ai = resting;
      if (resting) {
        // The walker keeps pushing against the bumper while we're stopped.
        advance(60);
        if (!p.active || window.sim.wanted)
          throw Error("Parked car hit a pedestrian");
      }
      hero.rb.setLinvel({ x: vx, y: 0, z: vz }, true);
      advance(8);
      return [p.hp, p.active, p.rb.isEnabled(), window.sim.wanted];
    }
    return [
      strike(2, 0, -2.6, 0, -2),
      strike(3, 0, 2.7, 0, 6),
      strike(4, 1.35, 0, 9, 0),
      strike(5, 0, -2.54, 0, -4, true),
      strike(6, 0, -5, 0, -51),
    ];
  });
  for (const strike of strikes) assert.deepEqual(strike, [0, false, false, 1]);

  const health = await page.evaluate(() => {
    const { player, cars, place, enter, damage, recover, advance } = window.sim;
    recover();
    advance(1);
    // Taking the car from the crash must preserve its damage. Switch to
    // fresh traffic further up the street, away from the previous car.
    function take(car, z) {
      enter();
      place(car, -22, z, 0);
      place(player, -20, z, 0);
      enter();
      return car.hp;
    }
    const dented = take(cars[0], 510);
    const fresh = take(cars[1], 500);
    damage(cars[1], 160);
    enter();
    damage(player, 180);
    advance(599);
    const hurt = player.hp;
    advance(300);
    const parked = cars[1].hp;
    enter();
    return {
      dented,
      fresh,
      hurt,
      healed: player.hp,
      parked,
      reentered: cars[1].hp,
    };
  });
  assert.deepEqual(health, {
    dented: collisions.civilian.hp * 2,
    fresh: 200,
    hurt: 20,
    healed: 60,
    parked: 20,
    reentered: 40,
  });

  await page.evaluate(() => {
    const {
      hero,
      cops,
      closest,
      place,
      enable,
      advance,
      autopilot,
      populate,
      crime,
      recover,
      hud,
    } = window.sim;
    const [cop, other] = cops;
    recover();
    // At this junction the through road goes straight and the player is
    // to the left. Only a patrol tracking the player will turn.
    function tracks(o, distance) {
      // Graph IDs are local to each traffic window. Exercise an actual
      // junction, facing its through lane toward (86, 586), instead of
      // copying a nearby ID into a synthetic node with unrelated edges.
      place(hero, 81 - distance, 600, 0);
      place(o, 81, 600, Math.atan2(-5, 14));
      o.goal = closest(81, 600);
      o.prev = o.goal;
      autopilot(o, hero, 1 / 60);
      return o.steer > 0;
    }
    crime(2);
    advance(599);
    if (!tracks(cop, 80)) throw Error("Lost player before 10 seconds");
    enable(cop, false);
    advance(2);
    if (tracks(cop, 80)) throw Error("Tracked distant player past 10 seconds");
    if (!tracks(cop, 49)) throw Error("Failed to spot nearby player");
    if (tracks(cop, 51)) throw Error("Kept tracking outside patrol range");
    tracks(cop, 5);
    if (tracks(other, 80))
      throw Error("Contact revealed player to distant patrol");
    place(cop, hero.x + 160, hero.z, 0);
    enable(other, false);
    for (let i = 0; i < 10; i++) populate(hero);
    if (cops.some((o) => o.active))
      throw Error("Patrol respawned near hidden player");
    crime(1);
    if (!tracks(cop, 80)) throw Error("New crime did not restart tracking");
    recover();
    crime(0.26);
    advance(599);
    hud(hero);
    if (!document.querySelector("#stars .on")?.getClientRects().length)
      throw Error("Wanted star disappeared before 10 seconds");
    advance(45);
    hud(hero);
    if (window.sim.wanted) throw Error("Wanted level did not decay");
  });
  assert(await page.locator("#stars").isHidden());
  console.log(
    "Collision, health, police tracking and wanted decay checks passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
