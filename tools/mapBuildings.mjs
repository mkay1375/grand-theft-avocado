// Exercise the paused map with deterministic geometry, independent of the
// current edition of the footprint pack. Run with node tools/mapBuildings.mjs.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "paused-map-fixture",
      enforce: "pre",
      resolveId(id, importer) {
        if (id === "./footprintData" && importer?.endsWith("/mapBuildings.ts"))
          return "\0map-fixture";
      },
      load(id) {
        if (id === "\0map-fixture")
          return "export const readFootprints = (...args) => window.readPage(...args)";
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const url = server.resolvedUrls.local[0];
  await page.route(url, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<canvas width="1600" height="1040" style="width:760px"></canvas>',
    }),
  );
  await page.goto(url);
  const result = await page.evaluate(async () => {
    const { buildingTile, drawBuildings, buildingMargin } =
      await import("/src/mapBuildings.ts");
    const { mapTiles } = await import("/src/tehranMap.ts");
    const { mapNames } = await import("/src/mapNames.ts");
    const { createOverview } = await import("/src/overview.ts");
    const canvas = document.querySelector("canvas");
    const c = canvas.getContext("2d");
    const calls = [];
    const keys = () => calls.map(({ i, j }) => i + "_" + j).sort();
    const lot = {
      x: 100,
      z: 100,
      y: 0,
      w: 80,
      d: 20,
      a: Math.PI / 4,
      h: 12,
      hp: 10,
      kind: "building",
      style: 0,
    };
    const ring = (x, z, w, d) => [
      [x, z],
      [x + w, z],
      [x + w, z + d],
      [x, z + d],
    ];
    window.readPage = async (i, j, signal) => {
      calls.push({ i, j, signal });
      if (i || j) return { lots: [], lanes: [] };
      return {
        lots: [
          { ...lot, use: "commercial", placeName: "فروشگاه بهار" },
          {
            ...lot,
            x: 250,
            footprint: [
              ring(200, 50, 100, 100),
              ring(230, 80, 40, 40).reverse(),
            ],
          },
        ],
        lanes: [[50, 200, 350, 200, 4, "", 0]],
      };
    };
    const nextFrame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    const tiles = mapTiles(() => {}, buildingMargin, buildingTile);
    tiles(1810, 1000, 100, 300);
    await nextFrame();
    const visible = tiles(1810, 1000, 100, 300);
    const margin = keys();
    tiles(2400, 1000, 100, 300);
    const evicted = calls.map(({ signal }) => signal.aborted);
    tiles();

    const places = drawBuildings(
      c,
      visible,
      { x: 200, z: 150 },
      400,
      300,
      1,
      false,
    );
    const alpha = (x, y) => c.getImageData(x, y, 1, 1).data[3];
    const box = [alpha(118, 82), alpha(118, 118)];
    const courtyard = [alpha(210, 100), alpha(250, 100)];
    const lane = [alpha(80, 198), alpha(80, 201), alpha(80, 202)];

    const labels = [];
    const fillText = c.fillText.bind(c);
    c.fillText = (name, ...args) => {
      labels.push([name, c.direction]);
      fillText(name, ...args);
    };
    const layout = mapNames(c, true, 1600, 1040, 0, 0, 3);
    layout.routeSegment({ x: 200, z: 200 }, { x: 300, z: 300 });
    layout.draw(
      [],
      [
        ...places,
        { ...places[0], x: 250, z: 250, name: "On route" },
        { ...places[0], x: 101, name: "Overlapping" },
      ],
    );
    const text = labels.slice();

    const overview = createOverview(canvas, () => {});
    const modes = [];
    for (const city of [false, true]) {
      calls.length = 0;
      const player = city ? { x: -8000, z: 12000, a: 0 } : { x: 0, z: 0, a: 0 };
      overview.show(player, [], 0, city);
      await nextFrame();
      const fitted = calls.length;
      overview.locate();
      await nextFrame();
      await nextFrame();
      const loaded = keys();
      if (city) overview.close();
      else overview.fit();
      await nextFrame();
      modes.push({
        fitted,
        loaded,
        released: calls.every(({ signal }) => signal.aborted),
      });
    }
    return { margin, evicted, box, courtyard, lane, text, modes };
  });
  assert.deepEqual(
    result.margin,
    ["0_0", "1_0"],
    "Missing seam coverage or duplicate requests",
  );
  assert.deepEqual(result.evicted, [true, false]);
  assert.deepEqual(result.box, [255, 0]);
  assert.deepEqual(result.courtyard, [255, 0]);
  assert.deepEqual(result.lane, [255, 255, 0]);
  assert.deepEqual(result.text, [["فروشگاه بهار", "rtl"]]);
  assert.deepEqual(result.modes, [
    { fitted: 0, loaded: ["-1_-1", "-1_0", "0_-1", "0_0"], released: true },
    { fitted: 0, loaded: ["-4_5", "-4_6", "-5_5", "-5_6"], released: true },
  ]);
  assert.deepEqual(errors, []);
  console.log(
    "Map footprints, courtyards, alley scale, Persian labels and page eviction passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
