import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

// Measure actual animation-frame intervals during a drive in the built game.
// Includes district changes, traffic and HUD. No fixed FPS requirement on CI.
const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4186 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const start = Date.now();
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#model:not(:empty)");
  const ready = Date.now() - start;
  await page.waitForTimeout(2200);
  await page.keyboard.down("w");
  const stats = await page.evaluate(async () => {
    const gl = document.querySelector("#game").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const frames = [],
      speeds = [];
    const frame = () => new Promise(requestAnimationFrame);
    const start = await frame();
    let prev = start;
    while (prev - start < 9000) {
      const now = await frame();
      frames.push(now - prev);
      speeds.push(parseInt(document.querySelector("#speed").innerText));
      prev = now;
    }
    frames.sort((a, b) => a - b);
    const pct = (p) =>
      Math.round(frames[Math.floor(p * frames.length)] * 10) / 10;
    return {
      gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      fps: Math.round((10000 * frames.length) / (prev - start)) / 10,
      p95: pct(0.95),
      p99: pct(0.99),
      worst: frames.at(-1),
      over33ms: frames.filter((t) => t > 33.4).length,
      maxKmh: Math.max(...speeds),
    };
  });
  await page.keyboard.up("w");
  assert.deepEqual(errors, []);
  assert(stats.maxKmh > 30);
  console.log({ ready, ...stats });
} finally {
  await browser?.close();
  await server.close();
}
