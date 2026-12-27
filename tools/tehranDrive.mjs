// Exercise the production workers under a subpath. Test-only hooks allow
// visiting all districts in one browser session without shipping a teleport.
import assert from "node:assert/strict";
import { build, preview } from "vite";
import { chromium } from "playwright";

const outDir = "releases/tehran-test";
await build({
  base: "./",
  logLevel: "error",
  build: { outDir },
  plugins: [
    {
      name: "city-survey",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            `
      import { Ray } from "@babylonjs/core/Culling/ray";
      import { destinations } from "./atlas";
      paused=true;
      window.survey={hero,stops,thingsNear,streaming,destinations,terrain,traffic,roadsNear,
        scene,stream,adjustQuality,camera,draw,
        get status(){return {routePending,stage,points:path.length,last:path.at(-1)}},
        visit(x,z,a){
          for(const o of actors.slice(2))enable(o,false);
          place(hero,x,z,a);look=a;
          updateAt=nextRoute=0;
          step(1/60);stream(hero.x,hero.z,t,true);hud(hero);
          const ray=new Ray(new Vector3(x,hero.body.position.y+1,z),new Vector3(0,-1,0),2);
          const hit=ray.intersectsMeshes(scene.meshes.filter(m=>m.name==="asphalt_02"))[0];
          return {tiles:scene.meshes.filter(m=>m.name==="pavement").length,
            hit:hit?.distance,colliders:colliders.size};
        },
        exitAt(x,z){
          for(const o of actors.slice(2))enable(o,false);
          place(hero,x,z,0);
          enter();
          return !driver && inside(player.x,player.z);
        },
        home(){recover();step(1/60);stream(hero.x,hero.z,t,true);},
      };
    `
          );
      },
    },
  ],
});
const server = await preview({
  base: "/grand-theft-avocado/",
  build: { outDir },
  preview: { host: "127.0.0.1", port: 4251 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [],
    requests = [],
    buildings = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.context().on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.includes("/footprints/")) buildings.push(url);
    if (url.pathname.includes("/tehran/")) requests.push(url.pathname);
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.survey);
  assert.deepEqual(requests, [], "City resources at startup");
  assert.equal(buildings.length, 4, "Only four building pages at launch");
  const stats = await page.evaluate(async () => {
    const s = window.survey;
    const { hero, streaming, terrain, stops } = s;
    function check(ok, label) {
      if (!ok) throw Error(label);
    }
    async function until(ready, label) {
      const begin = performance.now();
      while (!ready()) {
        if (performance.now() - begin > 15000) throw Error(label);
        await new Promise((r) => setTimeout(r, 16));
      }
    }
    check(
      stops.length === 35 && s.destinations.length === 22,
      "Missing checkpoints",
    );
    let mappedStops = 0,
      maxTiles = 0,
      maxColliders = 0,
      maxPath = 0;
    for (let i = 0; i < stops.length; i++) {
      const {
        name,
        node: { x, z },
        height,
      } = stops[i];
      await until(() => {
        streaming.update(x, z);
        return streaming.ready(x, z, 1050);
      }, "Load " + name);
      if (
        s
          .thingsNear(x, z, 250)
          .some(
            (lot) =>
              lot.mapId &&
              lot.footprint &&
              Math.hypot(lot.x - x, lot.z - z) < 250,
          )
      )
        mappedStops++;
      const road = s
        .roadsNear(x, z, 1)
        .find(([a, b, u, v]) => (a === x && b === z) || (u === x && v === z));
      check(road, "Road " + name);
      const [a, b, u, v] = road;
      const yaw = Math.atan2(a - u, b - v);
      const { tiles, hit, colliders } = s.visit(x, z, yaw);
      check(
        tiles >= 15 && tiles <= 62 && colliders > 0,
        "Scenery " + name + " " + [tiles, colliders],
      );
      check(Math.abs(hit - 1) < 0.04, "Asphalt " + name + " " + hit);
      check(s.traffic.nearbyNodes(x, z, 1).length, "Traffic " + name);
      check(
        Math.abs(hero.body.position.y - height) < 0.002 &&
          Math.abs(hero.rb.translation().y - height) < 0.002,
        "Elevation " + name,
      );
      const slope = terrain.grade(x, z, -Math.sin(yaw), -Math.cos(yaw));
      check(
        Math.abs(Math.tan(hero.body.rotation.x) - slope) < 0.0001,
        "Incline " + name,
      );
      const next = (i + 1) % stops.length;
      check(s.status.stage === next, "Progress " + name);
      await until(() => !s.status.routePending, "Route " + name);
      const { last, points } = s.status;
      const target = stops[next].node;
      check(
        points > 1 && last.x === target.x && last.z === target.z,
        "Navigation " + name,
      );
      maxTiles = Math.max(maxTiles, tiles);
      maxColliders = Math.max(maxColliders, colliders);
      maxPath = Math.max(maxPath, points);
    }
    // At Tehran's western edge the first door would put the player
    // outside the playable map. The passenger side is still open.
    const x = -31999.5,
      z = 5000;
    await until(() => {
      streaming.update(x, z);
      return streaming.ready(x, z, 810);
    }, "Load western edge");
    check(s.exitAt(x, z), "Safe door at city boundary");
    s.home();
    check(hero.x === -22 && hero.z === 523, "Recovery");
    check(mappedStops >= 30, "Buildings near only " + mappedStops + " stops");
    return {
      stops: stops.length,
      mappedStops,
      maxTiles,
      maxColliders,
      maxPath,
    };
  });
  assert.equal(requests.filter((p) => p.endsWith("routes.bin")).length, 1);
  assert(requests.every((p) => p.startsWith("/grand-theft-avocado/tehran/")));
  assert(
    buildings.length > 40 &&
      buildings.every(
        (url) =>
          url.pathname.startsWith("/grand-theft-avocado/footprints/") &&
          /^[0-9a-f]{16}$/.test(url.searchParams.get("v")),
      ),
  );
  // Compare the very same crossing on Medium, Auto after a slowdown,
  // and a cold Low start. Detail can change even while parked.
  const streets = async ([fps, seconds]) => {
    const { scene, stream, streaming, adjustQuality } = window.survey;
    const x = 100,
      z = 3210;
    await streaming.preload(x, z, 1050, new AbortController().signal);
    for (let i = 0; i < seconds; i++) adjustQuality(fps);
    stream(x, z, 0, true);
    const candidates = scene.getActiveMeshCandidates();
    const near = [];
    let triangles = 0;
    for (let i = 0; i < candidates.length; i++) {
      const m = candidates.data[i];
      if (!m.isVisible || !m.isEnabled())
        throw Error("Inactive draw candidate");
      if (
        !["pavement", "asphalt_02", "road markings"].includes(m.name) &&
        !m.name.startsWith("structure ")
      )
        continue;
      triangles += m.getTotalIndices() / 3;
      const { minimum: a, maximum: b } = m.getBoundingInfo().boundingBox;
      // Include decks and roads owned by an adjacent cell and allow a
      // chase camera up to 10 m behind the player.
      if (
        Math.hypot(
          Math.max(a.x - x, x - b.x, 0),
          Math.max(a.z - z, z - b.z, 0),
        ) <= 210
      )
        near.push([m.name, m.getTotalIndices(), a.x, a.z]);
    }
    return { near: near.sort(), triangles };
  };
  const medium = await page.evaluate(streets, [0, 0]);
  const autoLow = await page.evaluate(streets, [20, 3]);
  const restored = await page.evaluate(streets, [60, 6]);
  await page.goto(server.resolvedUrls.local[0] + "?quality=low");
  await page.waitForFunction(() => window.survey);
  // Look forward and back through traffic. Low should skip off-camera
  // rigs early and still draw exactly the same meshes in both directions.
  const skipped = await page.evaluate(() => {
    const { scene, camera, draw, hero } = window.survey;
    const { x, y, z } = hero.body.position;
    const filter = scene.getActiveMeshCandidates;
    function active() {
      draw(x, y, z);
      const { data, length } = scene.getActiveMeshes();
      return data
        .slice(0, length)
        .map((m) => m.uniqueId)
        .sort()
        .join(",");
    }
    let skipped = 0;
    for (const side of [1, -1]) {
      camera.position.set(x, y + 2.7, z + side * 7);
      camera.setTarget(hero.body.position);
      const actual = active();
      skipped +=
        scene.meshes.filter((m) => m.isEnabled() && m.isVisible).length -
        filter().length;
      scene.getActiveMeshCandidates = () => ({
        data: scene.meshes,
        length: scene.meshes.length,
      });
      if (active() !== actual) throw Error("Actor missing from view");
      scene.getActiveMeshCandidates = filter;
    }
    return skipped;
  });
  assert(skipped > 0, "Off-camera rigs should skip per-mesh updates");
  const low = await page.evaluate(streets, [0, 0]);
  assert(medium.near.some(([name]) => name.startsWith("structure ")));
  for (const result of [autoLow, low]) {
    assert.deepEqual(result.near, medium.near);
    assert(result.triangles < medium.triangles * 0.8);
  }
  assert(restored.triangles >= medium.triangles);
  assert.deepEqual(errors, []);
  console.log("Tehran driving, slopes and routes passed", stats);
} finally {
  await browser?.close();
  await server.close();
}
