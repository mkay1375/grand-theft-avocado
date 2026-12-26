import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  optimizeDeps: { include: ["@babylonjs/core/Culling/ray"] },
  server: { host: "127.0.0.1", port: 4196, hmr: false },
  plugins: [
    {
      name: "districts-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            `
            import { Ray } from "@babylonjs/core/Culling/ray";
            import * as mapData from "./world";
            import * as routing from "./routes";
            paused = true;
            window.sim = { inPhysicsRange,Ray, Vector3, hero, scene, colliders, place, recover, damage,
              mapData, routing, sync() {
                loadPhysics(hero.x, hero.z);
                step(1 / 60);
                stream(hero.x, hero.z, t, true);
                hud(hero);
              }
            };
          `
          );
      },
    },
  ],
});

// Run this inside the page, then repeat the Sadr visit after a real reload.
async function survey(saved) {
  const {
    Ray,
    Vector3,
    hero,
    scene,
    colliders,
    place,
    recover,
    damage,
    sync,
    inPhysicsRange,
    mapData: { streaming, thingsNear, roadsNear, inPark },
    routing: { closestConnected, route },
  } = window.sim;
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  // Road origin, elevation in metres and signed percent grade along the
  // outgoing segment on the curved N35E051 surface.
  const stops = [
    ["Sadr Expressway", 2031, 1511, 1494.5538, 1.7502],
    ["Velenjak", -3125, -735, 1811.8587, 6.8771],
    ["Pour Ebtehaj Street", 4754, -1285, 1726.2107, 4.195],
    ["Darband", -738, -2318, 1781.3481, -8.3514],
    ["Qeytariyeh Boulevard", 1319, 1081, 1533.953, -2.2209],
  ];
  const home = closestConnected(-22, 523, true);
  const visits = [];
  async function visit([name, x, z, elevation, grade]) {
    await streaming.preload(x, z, 1060, new AbortController().signal);
    streaming.update(x, z);
    const road = roadsNear(x, z, 1).find(
      ([a, b, , , , street]) => a === x && b === z && street === name,
    );
    const from = closestConnected(x, z, true);
    check(
      road && from.x === x && from.z === z,
      "Missing connected node on " + name,
    );
    const path = route(from, home);
    check(
      path[0] === from &&
        path.at(-1) === home &&
        path.every((p, i) => !i || path[i - 1].next.includes(p)),
      "No road route to Shariati from " + name,
    );
    place(hero, x, z, Math.atan2(x - road[2], z - road[3]));
    sync();
    const y = elevation - 1600;
    check(
      hero.x === x &&
        hero.z === z &&
        Math.abs(hero.body.position.y - y) < 0.001 &&
        Math.abs(hero.rb.translation().y - y) < 0.001,
      "Car left road at " + name,
    );
    check(
      Math.abs(100 * Math.tan(hero.body.rotation.x) - grade) < 0.001 &&
        parseFloat(document.getElementById("grade").textContent) ===
          Number(grade.toFixed(1)),
      "Wrong grade on " + name,
    );
    const tiles = scene.meshes.filter((m) => m.name === "pavement").length;
    const ray = new Ray(new Vector3(x, y + 1, z), new Vector3(0, -1, 0), 2);
    const hit = ray.intersectsMeshes(
      scene.meshes.filter((m) => m.name === "asphalt_02"),
    )[0];
    check(
      tiles >= 15 && tiles <= 50 && hit && Math.abs(hit.distance - 1) < 0.02,
      "Missing or stale terrain at " + name,
    );
    const live = thingsNear(x, z, 148).filter(
      (o) => o.hp > 0 && inPhysicsRange(o, x, z),
    );
    check(
      live.length > 20 &&
        colliders.size === live.length &&
        live.every((o) => colliders.has(o)),
      "Stale or missing scenery colliders at " + name,
    );
    visits.push({
      name,
      grade,
      tiles,
      colliders: colliders.size,
      nodes: path.length,
    });
  }

  await visit(stops[0]);
  const site =
    saved ?? [...colliders.keys()].find((o) => o.kind === "building");
  check(site, "No building near Sadr");
  if (!saved) {
    damage(site, 500);
    for (const stop of stops.slice(1)) await visit(stop);
    const grove = thingsNear(1340, 1287, 120).filter(
      (o) => Math.hypot(o.x - 1340, o.z - 1287) < 120 && inPark(o.x, o.z),
    );
    check(
      grove.filter((o) => o.kind === "tree").length > 30 &&
        !grove.some((o) => o.kind === "building" && !o.mapId),
      "Missing trees or buildings inside Qeytariyeh Park",
    );
    await visit(stops[0]);
  }
  const { x, z } = site;
  const rebuilt = thingsNear(x, z, 0).find((o) => o.x === x && o.z === z);
  check(
    rebuilt !== site && rebuilt?.hp === 0 && !colliders.has(rebuilt),
    "Lost Sadr damage on " + (saved ? "reload" : "revisit"),
  );
  recover();
  sync();
  check(
    hero.x === -22 &&
      hero.z === 523 &&
      colliders.size > 0 &&
      [...colliders.keys()].every(
        (o) =>
          inPhysicsRange(o, -22, 523) || Math.hypot(o.x + 22, o.z - 523) < 165,
      ),
    "Recovery failed",
  );
  return { site: { x, z }, visits };
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim);
  const { site, visits } = await page.evaluate(survey);
  await page.reload();
  await page.waitForFunction(() => window.sim);
  await page.evaluate(survey, site);
  assert.deepEqual(errors, []);
  console.log("Districts, slopes, saved damage and recovery passed", visits);
} finally {
  await browser?.close();
  await server.close();
}
