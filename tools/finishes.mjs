// Use a production build, real worker URLs and a temporary test-only camera.
import { build, preview } from "vite";
import { chromium } from "playwright";
import { statSync, readdirSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { finishes } from "../src/wallFinishes.ts";
import { destinations } from "../src/atlas.ts";
import { expectedAsset } from "./expectedAsset.mjs";

const outDir = "releases/finishes";
const shotDir = "releases/streets";
const mobile = process.argv.includes("--mobile");
const save = process.argv.includes("--screenshots");
if (save) mkdirSync(shotDir, { recursive: true });
await build({
  base: "./",
  logLevel: "error",
  build: { outDir },
  plugins: [
    {
      name: "inspect-finishes",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source +
          `
        window.survey = {
          scene,
          async visit(target) {
            paused=true;
            await travelTo(target, new AbortController().signal);
            prev=performance.now();
            paused=false;
          },
        };`
        );
      },
    },
  ],
});

const size = (dir) =>
  readdirSync(dir, { recursive: true }).reduce((total, file) => {
    const stat = statSync(dir + "/" + file);
    return total + (stat.isFile() ? stat.size : 0);
  }, 0);
const bytes = size(outDir);
console.log("Production survey build bytes", bytes);
assert(bytes < 200e6, "City build exceeds 200 MB");
assert.equal(finishes.length, 22);
assert.equal(new Set(finishes.flat()).size, 44);
for (const [i, pair] of finishes.entries()) {
  for (const id of pair)
    for (const type of ["diff", "nor_gl"])
      for (const width of [512, 2048])
        assert(
          statSync(outDir + "/walls/" + id + "_" + type + "_" + width + ".webp")
            .size > 0,
        );
  for (const sheet of ["mobile", "full"])
    assert(
      statSync(outDir + "/shops/" + (i + 1) + "-" + sheet + ".webp").size > 0,
    );
}
const server = await preview({
  base: "/grand-theft-avocado/",
  build: { outDir },
  preview: { host: "127.0.0.1", port: 4297 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 844, height: 390 }
      : { width: 1280, height: 720 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  });
  const errors = [],
    downloads = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (/\/(shops|walls)\//.test(url.pathname)) downloads.push(url.pathname);
    if (response.status() >= 400)
      errors.push(url.pathname + " " + response.status());
  });
  await page.goto(
    server.resolvedUrls.local[0] +
      (mobile ? "?quality=medium" : "?quality=high"),
  );
  await page.waitForFunction(() => window.survey);
  for (const [index, district] of [1, 12, 22, 6, 1].entries()) {
    if (index) {
      const target =
        district === 1
          ? { x: -22, z: 523 }
          : destinations.find((d) => d.district === district);
      await page.evaluate((target) => window.survey.visit(target), target);
    }
    const names = finishes[district - 1].flatMap((id) =>
      ["diff", "nor_gl"].map((type) =>
        expectedAsset(`walls/${id}_${type}_${mobile ? 512 : 2048}.webp`),
      ),
    );
    await page.waitForFunction(
      ({ names, district }) => {
        const { scene } = window.survey;
        const ready = scene.textures
          .filter((t) => t.isReady())
          .map((t) => t.name);
        return (
          names.every((name) => ready.some((path) => path.endsWith(name))) &&
          scene.meshes.some(
            (m) => m.isEnabled() && m.name === "shop fronts " + district,
          )
        );
      },
      { names, district },
    );
    await page.waitForFunction(
      () => getComputedStyle(document.getElementById("game")).opacity === "1",
    );
    const stats = await page.evaluate(() => {
      const { scene } = window.survey;
      const count = (key) =>
        scene.textures.filter((t) => t.name.includes(key)).length;
      const relief = scene.meshes.filter(
        (m) => m.name.startsWith("district relief ") && m.isEnabled(),
      );
      return {
        walls: count("/walls/"),
        shops: count("/shops/"),
        reliefs: relief.length,
      };
    });
    console.log("District", district, stats);
    assert.equal(stats.walls, 4);
    assert(stats.shops >= 1 && stats.shops <= (mobile ? 2 : 3));
    assert(stats.reliefs > 0);
    if (save)
      await page.screenshot({
        path: shotDir + "/" + district + (mobile ? "-mobile" : "") + ".png",
      });
  }
  assert(downloads.length > 0);
  for (const path of downloads)
    assert(
      path.endsWith(mobile ? "512.webp" : "2048.webp") ||
        path.endsWith(mobile ? "-mobile.webp" : "-full.webp"),
      path,
    );
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
