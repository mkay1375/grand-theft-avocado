import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Exercise the renderer independently of the map download and street layout.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4343, hmr: false },
  plugins: [
    {
      name: "courtyard-fixture",
      enforce: "pre",
      transform(_, id) {
        if (id.endsWith("/src/main.ts"))
          return `
        import { Batch } from "./batches";
        import { buildings } from "./buildings";
        import { plan, lotDistance } from "./footprintPlan";
        import { wallMaterials } from "./wallMaterials";
        import { Shape } from "./geometry";
        import { fracture, updateFragments } from "./fracture";
        import { camera, scene, capture, daylight, draw, moveSun, surface } from "./render";
        document.body.replaceChildren(document.getElementById("game"));
        const batches = [], neutral = surface("neutral");
        const model = buildings((mesh, reflect) => {
          const b = new Batch(mesh, reflect);
          batches.push(b);
          return b;
        }, neutral, wallMaterials().materials);
        new Shape().flat(0,-0.1,0,160,160,"#b4b3a9").mesh(neutral,false);
        await daylight;
        window.fixture = { model, batches, plan, lotDistance, camera, scene, capture, draw, moveSun, fracture, updateFragments };
      `;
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
  for (const quality of ["high", "low"]) {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 680 },
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on("console", (m) => {
      if (m.type() === "error") {
        errors.push(m.text());
        console.error(m.text().slice(0, 800));
      }
    });
    await page.goto(server.resolvedUrls.local[0] + "?quality=" + quality);
    await page.waitForFunction(() => window.fixture);
    const stats = await page.evaluate(async () => {
      const {
        model,
        plan,
        lotDistance,
        batches,
        camera,
        scene,
        capture,
        draw,
        moveSun,
      } = window.fixture;
      const check = (ok, name) => {
        if (!ok) throw Error(name);
      };
      // Angled return, concave notch, clockwise inner ring and a short pier.
      const lot = {
        kind: "building",
        x: 0,
        y: 0,
        z: 0,
        w: 44,
        d: 36,
        a: 0,
        h: 14.1,
        hp: 280,
        district: 12,
        style: 1,
        variant: 1,
        mapId: 900001,
        footprint: [
          [
            [-22, -18],
            [22, -18],
            [22, 16],
            [20, 18],
            [6, 18],
            [6, 7],
            [-3, 7],
            [-3, 18],
            [-22, 18],
          ],
          [
            [-13, -10],
            [-13, 1],
            [4, 1],
            [4, -10],
          ],
        ],
      };
      const p = plan(lot);
      check(plan(lot) === p, "Triangulation wasn't cached");
      const area = p.roof.reduce((n, [[x, z], [a, b], [u, v]]) => {
        const face = ((a - x) * (v - z) - (u - x) * (b - z)) / 2;
        check(face > 0, "Inverted roof");
        return n + face;
      }, 0);
      check(
        area === 44 * 36 - 2 - 9 * 11 - 17 * 11,
        "Courtyard or concavity filled",
      );
      const angle = 0.32;
      check(
        Math.abs(
          lotDistance(
            { ...lot, a: angle },
            32 * Math.cos(angle),
            -32 * Math.sin(angle),
          ) - 10,
        ) < 1e-7,
        "OBB distance",
      );
      check(
        p.spans.some((s) => s.z === 1 && Math.cos(s.a) < -0.99),
        "Inverted courtyard wall",
      );
      const upload = () => batches.forEach((b) => b.upload());
      const render = (time = 0) => {
        moveSun(0, 0, 0, time);
        if (time) scene.clearColor.set(0.01, 0.015, 0.04, 1);
        model.illuminate(time ? 1 : 0);
        draw(0, 0, 0);
      };
      model.polygon(lot, 0, 0, 20, 1);
      upload();
      const enabled = (name) =>
        scene.meshes.filter((m) => m.name.startsWith(name) && m.isEnabled());
      const count = (name) =>
        enabled(name).reduce((sum, m) => sum + m.thinInstanceCount, 0);
      check(count("mapped roof") === p.roof.length, "Roof instances");
      check(
        count("mapped foundation") === p.spans.length,
        "Foundation extrusions",
      );
      for (const part of [
        "mapped masonry",
        "mapped trim",
        "mapped glass",
        "mapped entrance",
        "mapped cooler",
        "mapped parapet",
      ])
        check(count(part) > 0, "Missing " + part);
      const facade = enabled("mapped facade")[0];
      check(
        capture.includes(facade) && facade.receiveShadows,
        "Reflections or shadows",
      );
      camera.position.set(17, 45, 45);
      camera.setTarget(camera.position.clone().set(0, 5, 0));
      await scene.whenReadyAsync();
      render();
      render();
      window.sample = { lot, render, upload, enabled, count };
      return {
        area,
        spans: p.spans.length,
        panels: count("mapped facade"),
        triangles: p.roof.length,
      };
    });
    console.log(quality, stats);
    if (process.argv.includes("--screenshots"))
      await page.screenshot({ path: "demos/courtyard-" + quality + ".png" });
    await page.evaluate(() => {
      const { camera } = window.fixture;
      camera.position.set(-12, 3, 34);
      camera.setTarget(camera.position.clone().set(1, 7, 13));
      window.sample.render();
    });
    if (process.argv.includes("--screenshots"))
      await page.screenshot({ path: "demos/street-" + quality + ".png" });
    await page.evaluate(() => window.sample.render(600));
    if (process.argv.includes("--screenshots"))
      await page.screenshot({ path: "demos/night-" + quality + ".png" });
    await page.evaluate(async (small) => {
      const { model, scene, fracture, updateFragments } = window.fixture;
      const { lot, upload, render, count, enabled } = window.sample;
      if (enabled("mapped facade")[0].material.emissiveColor.r <= 0)
        throw Error("Unlit windows");
      const entries = count("mapped entrance");
      model.polygon(lot, 0, 0, 20, 1, { x: 14, z: -1, w: 16, d: 14, a: 0 });
      upload();
      if (count("mapped entrance") !== entries - 2)
        throw Error("Residential canopy intersecting a shop across a seam");
      for (let i = 0; i < 150; i++) model.polygon(lot, 3, 0, 330, 1);
      upload();
      if (
        enabled("mapped facade").length !== 1 ||
        enabled("mapped roof").length !== 1 ||
        count("mapped trim") ||
        count("mapped parapet")
      )
        throw Error("Distant LOD or batching");
      for (const [style, h] of [3.3, 6.7, 9.9, 38].entries()) {
        const box = {
          ...lot,
          footprint: undefined,
          style,
          h,
          w: 14,
          d: 14,
          x: 52,
          z: style * 20 - 30,
        };
        model(box, 0);
        model.polygon({ ...lot, style, h }, 0, 0, 0, 1);
        for (const piece of model.fragments(box, small))
          if (!piece.shape.uv.every(Number.isFinite)) throw Error("Box UV");
      }
      upload();
      await scene.whenReadyAsync();
      render();
      upload();
      if (count("mapped facade") || count("mapped roof"))
        throw Error("Stale geometry");
      const pieces = model.fragments(lot, small);
      if (pieces.length > (small ? 16 : 32))
        throw Error("Exceeded debris pool");
      const emit = fracture(lot, 0, 1);
      for (const piece of pieces) {
        const { shape, material } = piece;
        if (
          !shape.pos.every(Number.isFinite) ||
          !shape.uv.every(Number.isFinite)
        )
          throw Error("Invalid debris");
        emit(shape, material);
      }
      await scene.whenReadyAsync();
      render();
      if (enabled("fragment").length !== pieces.length)
        throw Error("Fragments missing");
      updateFragments(10);
      if (enabled("fragment").length) throw Error("Fragments still active");
    }, quality === "low");
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
