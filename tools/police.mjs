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
              hero, cars, people, cops, things, place, enable, recover, crime,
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
    const { hero, cars, people, things, place, enable, advance } = window.sim;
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
  assert(collisions.civilian.hp < 100);
  assert.equal(collisions.civilian.wanted, 0);
  assert.deepEqual(collisions.sign, { hp: 0, wanted: 0 });
  assert(collisions.pedestrian.hp < 100);
  assert.equal(collisions.pedestrian.wanted, 1);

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
      place(o, hero.x + distance, hero.z, 0);
      // Use real node IDs and component membership for the indexed router.
      const straight = {
        ...closest(o.x, o.z - 20),
        x: o.x,
        z: o.z - 20,
        next: [],
      };
      o.goal = {
        ...closest(o.x, o.z),
        x: o.x,
        z: o.z,
        traffic: [straight],
        next: [straight, closest(hero.x, hero.z)],
      };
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
  console.log("Collision, police tracking and wanted decay checks passed");
} finally {
  await browser?.close();
  await server.close();
}
