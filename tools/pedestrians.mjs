import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

// Expose the simulation in this test session only.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4198, hmr: false },
  plugins: [
    {
      name: "pedestrian-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            "\npaused = true; window.sim = { roads, asphaltOverhang, people, step, hero, place, recover, crime, damage };"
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
  const stats = await page.evaluate(() => {
    const {
      roads,
      asphaltOverhang,
      people,
      step,
      hero,
      place,
      recover,
      crime,
      damage,
    } = window.sim;
    let checks = 0,
      runners = 0,
      walkers = 0;
    const streets = roads.map(([x, z, u, v, width]) => {
      const length = Math.hypot(u - x, v - z);
      return {
        x,
        z,
        dx: (u - x) / length,
        dz: (v - z) / length,
        length,
        width,
      };
    });
    function simulate(x, z) {
      const nearby = streets.filter(
        (s) => Math.hypot(x - s.x, z - s.z) < 170 + s.length,
      );
      for (let tick = 0; tick < 720; tick++) {
        if (tick === 60) crime(0);
        step(1 / 60);
        for (const p of people) {
          if (!p.active) continue;
          checks++;
          if (p.v > 3) runners++;
          else if (p.v > 1) walkers++;
          for (const s of nearby) {
            const a = p.x - s.x,
              b = p.z - s.z;
            const along = a * s.dx + b * s.dz,
              lateral = Math.abs(a * s.dz - b * s.dx);
            const end = s.width * asphaltOverhang + 0.3;
            if (
              along > -end &&
              along < s.length + end &&
              lateral < s.width / 2 + 0.3
            )
              throw Error("Pedestrian on asphalt at " + [p.x, p.z]);
          }
        }
      }
      if (people.filter((p) => p.active).length < 15)
        throw Error("Too few pedestrians near " + [x, z]);
    }
    const front = people.filter((p) => p.active && p.z < 523 && p.z > 475);
    if (!front.some((p) => p.x < -36) || !front.some((p) => p.x > -15))
      throw Error("Missing pedestrians along Shariati Street");
    // A lateral shove must not leave the NPC stranded in a traffic lane.
    front[0].rb.setTranslation({ x: -22, y: 0, z: front[0].z }, true);
    const victim = front.at(-1);
    damage(victim, 100);
    simulate(-22, 523);
    if (!victim.active) throw Error("No pedestrian respawn");
    for (const [x, z] of [
      [-450, -201],
      [-969, -113],
      [-40, -368],
    ]) {
      place(hero, x, z, 0);
      simulate(x, z);
    }
    recover();
    simulate(-22, 523);
    return { checks, runners, walkers };
  });
  assert(stats.runners > 0 && stats.walkers > 0);
  console.log("Pedestrian sidewalk checks passed", stats);
} finally {
  await browser?.close();
  await server.close();
}
