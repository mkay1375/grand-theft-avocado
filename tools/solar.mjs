import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Keep the same car, camera and traffic while sampling an entire solar orbit.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4269, hmr: false },
  plugins: [
    {
      name: "solar-test",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source.replaceAll("requestAnimationFrame(frame);", "") +
          `
        import { solar } from "./solar";
        import { sun, shadow } from "./render";
        window.cycle = {
          solar, sun, shadow, scene,
          tick(stopped) { paused = stopped; frame(prev + 50); },
          render(seconds, driving = true) {
            const { x, y, z } = hero.body.position;
            moveSun(x, y, z, seconds);
            stream(x, z, t, false);
            updateBeams(x, z, driving ? hero.body : null);
            draw(x, y, z);
          }
        };
      `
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
  for (const quality of ["low", "medium", "high"]) {
    const page = await browser.newPage({
      viewport: { width: 800, height: 450 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(
      server.resolvedUrls.local[0] + "?hour=12&quality=" + quality,
    );
    await page.waitForFunction(() => window.cycle);
    const results = await page.evaluate((quality) => {
      const { solar, sun, shadow, scene, tick, render } = window.cycle;
      function check(ok, label) {
        if (!ok) throw Error(label);
      }
      tick(false);
      const initial = solar.sun.clone();
      tick(true);
      check(solar.sun.equals(initial), "Time advanced while paused");
      tick(false);
      check(solar.sun.x < initial.x, "Sun did not move west");
      check(!!shadow === (quality !== "low"), "Shadow preset changed");
      const gl = document.querySelector("#game").getContext("webgl2");
      const pixels = new Uint8Array(
        gl.drawingBufferWidth * gl.drawingBufferHeight * 4,
      );
      function luminance() {
        gl.readPixels(
          0,
          0,
          gl.drawingBufferWidth,
          gl.drawingBufferHeight,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4)
          sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
        return (sum * 4) / (pixels.length * 3);
      }
      const fixtures = scene.materials.filter((m) =>
        /^(streetlight|facade[0-9]+|shop signs)$/.test(m.name),
      );
      check(
        fixtures.some((m) => m.name === "streetlight") &&
          fixtures.some((m) => m.name.startsWith("facade")) &&
          fixtures.some((m) => m.name === "shop signs"),
        "City lights missing",
      );
      render(0);
      const unlit = fixtures.map((m) => m.emissiveColor.r);
      const noon = solar.sun.clone();
      const bright = luminance();
      const ambient = scene.environmentIntensity;
      check(solar.day === 1 && solar.night === 0 && noon.y > 0.75, "Bad noon");
      render(300);
      check(
        solar.sun.x < -0.99 && solar.twilight > 0.99 && sun.intensity < 0.001,
        "Bad sunset",
      );
      render(600, false);
      const dark = luminance();
      check(
        fixtures.every((m, i) => m.emissiveColor.r > unlit[i]),
        "City lights off at midnight",
      );
      check(
        solar.night === 1 && solar.day === 0 && sun.direction.y < -0.75,
        "Bad moonlight",
      );
      check(
        dark > 0 && dark < bright * 0.8 && scene.environmentIntensity < ambient,
        "Missing night",
      );
      render(600);
      const lit = luminance();
      check(
        lit > dark + 0.1,
        "Headlights did not illuminate the road: " + [dark, lit],
      );
      render(900);
      check(solar.sun.x > 0.99 && solar.twilight > 0.99, "Bad sunrise");
      render(1200);
      check(
        noon.equalsWithEpsilon(solar.sun) && solar.night === 0,
        "Day did not repeat",
      );
      check(scene.lights.length === 1, "Additional scene lights");
      return { bright, dark, lit };
    }, quality);
    assert.deepEqual(errors, []);
    console.log(quality, "solar cycle and headlights passed", results);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
