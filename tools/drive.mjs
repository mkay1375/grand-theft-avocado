import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { parseArgs } from "node:util";

// node tools/drive.mjs [--mobile] [--cpu-rate 4] [--quality low] [--build dist] [--compare releases/sadr-before/dist]
// Compare production builds on the same GPU. No fixed FPS requirement on CI.
const { values } = parseArgs({
  options: {
    build: { type: "string", default: "dist" },
    mobile: { type: "boolean" },
    "cpu-rate": { type: "string", default: "1" },
    quality: { type: "string" },
    compare: { type: "string" },
    cycle: { type: "boolean" },
    uncapped: { type: "boolean" },
  },
});

if (
  values.quality !== undefined &&
  !["auto", "low", "medium", "high"].includes(values.quality)
)
  throw new Error("--quality must be auto, low, medium or high");

const cpuRate = Number(values["cpu-rate"]);
if (!Number.isFinite(cpuRate) || cpuRate < 1)
  throw new Error("--cpu-rate must be a slowdown factor of at least 1");

async function measure(browser, url, night) {
  // A fresh context keeps each launch independent of caches and saved damage.
  const page = await browser.newPage({
    viewport: values.mobile
      ? { width: 844, height: 390 }
      : { width: 1280, height: 720 },
    isMobile: values.mobile,
    hasTouch: values.mobile,
    deviceScaleFactor: values.mobile ? 2 : 1,
  });
  try {
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(1500);
      const observer = new MutationObserver(() => {
        if (document.getElementById("load-progress")?.value === 100) {
          window.playableAt = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(document, { subtree: true, attributes: true });
    });
    const game = new URL(url);
    if (night) game.searchParams.set("hour", "0");
    if (values.quality) game.searchParams.set("quality", values.quality);
    const start = performance.now();
    await page.goto(game.href);
    await page.waitForSelector("#model:not(:empty)");
    const ready = Math.round(performance.now() - start);
    await page.waitForTimeout(2200);
    // Slow the renderer only during the drive. Loading and the initial
    // traffic spawn should have the same warmup window for both builds.
    const session = await page.context().newCDPSession(page);
    if (cpuRate > 1)
      await session.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
    await page.keyboard.down("w");
    const stats = await page.evaluate(async () => {
      const gl = document.querySelector("#game").getContext("webgl2");
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const frames = [];
      const speed = document.querySelector("#speed");
      let maxKmh = 0;
      const frame = () => new Promise(requestAnimationFrame);
      const start = await frame();
      let prev = start;
      while (prev - start < 9000) {
        const now = await frame();
        frames.push(now - prev);
        maxKmh = Math.max(maxKmh, parseInt(speed.textContent));
        prev = now;
      }
      frames.sort((a, b) => a - b);
      const pct = (p) =>
        Math.round(frames[Math.ceil(p * frames.length) - 1] * 10) / 10;
      return {
        gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        renderWidth: gl.drawingBufferWidth,
        renderHeight: gl.drawingBufferHeight,
        fps: Math.round((10000 * frames.length) / (prev - start)) / 10,
        p50: pct(0.5),
        p95: pct(0.95),
        p99: pct(0.99),
        worst: pct(1),
        over33ms: frames.filter((t) => t > 33.4).length,
        over50ms: frames.filter((t) => t > 50).length,
        maxKmh,
      };
    });
    await page.keyboard.up("w");
    assert.deepEqual(errors, []);
    assert(stats.maxKmh > 30);
    // Snapshot V8 usage after timing. Excludes GPU memory and native allocations.
    const { usedSize } = await session.send("Runtime.getHeapUsage");
    const jsHeapMiB = Math.round((usedSize / 1024 ** 2) * 10) / 10;
    const { initialMB, totalMB, earlyArt, coarse } = await page.evaluate(() => {
      const entries = [
        ...performance.getEntriesByType("navigation"),
        ...performance.getEntriesByType("resource"),
      ];
      const megabytes = (items) =>
        Math.round(items.reduce((sum, e) => sum + e.transferSize, 0) / 10000) /
        100;
      const initial = entries.filter((e) => e.responseEnd <= window.playableAt);
      return {
        initialMB: megabytes(initial),
        totalMB: megabytes(entries),
        earlyArt: entries
          .filter(
            (e) =>
              e.startTime <= window.playableAt &&
              /\/(walls|shops)\//.test(e.name),
          )
          .map((e) => e.name),
        coarse: matchMedia("(pointer: coarse)").matches,
      };
    });
    assert.equal(coarse, !!values.mobile);
    assert(
      initialMB > 0 && initialMB < 40,
      "Expected a playable cold start under 40 MB",
    );
    assert.deepEqual(earlyArt, [], "District finishes must not delay startup");
    return {
      requestedQuality: values.quality ?? "default",
      cpuRate,
      ready,
      initialMB,
      totalMB,
      ...stats,
      jsHeapMiB,
    };
  } finally {
    await page.close();
  }
}

function medians(runs) {
  const result = {};
  for (const k of Object.keys(runs[0])) {
    if (typeof runs[0][k] === "number")
      result[k] = runs.map((run) => run[k]).sort((a, b) => a - b)[1];
  }
  return result;
}

const builds = [
  { label: values.cycle ? "day" : "current", dir: values.build, runs: [] },
];
if (values.cycle) builds.push({ label: "night", dir: values.build, runs: [] });
if (values.compare)
  builds.unshift({ label: "baseline", dir: values.compare, runs: [] });
let browser;
try {
  for (const build of builds)
    build.server = await preview({
      base: "/grand-theft-avocado/",
      build: { outDir: build.dir },
      preview: { host: "127.0.0.1", port: 4186 + builds.indexOf(build) },
    });
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-gpu",
      "--enable-unsafe-swiftshader",
      ...(values.uncapped
        ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"]
        : []),
    ],
  });
  // Rotate the starting point to balance warmup and run order across variants.
  for (let i = 0; i < (values.compare ? 3 : 1); i++) {
    for (let j = 0; j < builds.length; j++) {
      const build = builds[(i + j) % builds.length];
      const stats = await measure(
        browser,
        build.server.resolvedUrls.local[0],
        build.label === "night",
      );
      build.runs.push(stats);
      console.log(
        values.compare || values.cycle
          ? { build: build.label, run: i + 1, ...stats }
          : stats,
      );
    }
  }
  if (values.compare) {
    console.log(
      "Medians of three drives per build (ready and frame times in ms)",
    );
    console.table(
      builds.map(({ label, runs }) => ({ build: label, ...medians(runs) })),
    );
  }
} finally {
  await browser?.close();
  for (const build of builds) await build.server?.close();
}
