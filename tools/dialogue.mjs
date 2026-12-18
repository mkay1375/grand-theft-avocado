import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";
import { expectedAsset } from "./expectedAsset.mjs";

// The first CSV field is the line ID. The last two group conversations,
// which ship as one recording each instead of a request per turn.
const rows = readFileSync("dialogue/tehran-fa-IR.csv", "utf8")
  .trim()
  .split(/\r?\n/)
  .slice(1);
const ids = new Set();
const files = new Set();
const scenes = new Map();
for (const row of rows) {
  const id = row.split(",", 1)[0];
  const [scene, turn] = row.split(",").slice(-2);
  assert.match(id, /^[A-Z]+_\d{3}$/);
  assert(!ids.has(id));
  ids.add(id);
  const file = scene ? id.split("_")[0] : id;
  if (scene) {
    assert.equal(+turn, (scenes.get(scene) ?? 0) + 1);
    scenes.set(scene, +turn);
  }
  files.add(file + ".mp3");
}
assert.equal(ids.size, 150);
assert.equal(scenes.size, 6);
assert.deepEqual(new Set(readdirSync("dist/voices")), files);
const bytes = [...files].map((f) => statSync("dist/voices/" + f).size);
console.log("Voice bytes", {
  total: bytes.reduce((a, b) => a + b),
  largest: Math.max(...bytes),
});
assert(bytes.reduce((a, b) => a + b) < 2_000_000);
assert(Math.max(...bytes) < 65_536);

const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4215 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const base = server.resolvedUrls.local[0];
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("/voices/")) requests.push(r.url());
  });
  // Only count recordings that reach the audio graph.
  await page.addInitScript(() => {
    window.spoken = [];
    const urls = new WeakMap();
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const data = await read.call(this);
      if (this.url.includes("/voices/")) urls.set(data, this.url);
      return data;
    };
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (data, ...rest) {
      const buffer = await decode.call(this, data, ...rest);
      if (urls.has(data)) urls.set(buffer, urls.get(data));
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const url = urls.get(this.buffer);
      if (url) {
        const record = { url, ended: false };
        this.addEventListener("ended", () => (record.ended = true));
        window.spoken.push(record);
      }
      return start.call(this, ...args);
    };
  });
  await page.goto(base + "?quality=low");
  await page.waitForSelector("#model:not(:empty)");
  assert.equal(requests.length, 0);
  const press = (k) => page.keyboard.press(k);
  await press("m");
  await press("b");
  await page.waitForTimeout(500);
  assert.equal(requests.length, 0);
  await press("m");
  await press("b");
  await page.waitForFunction(() => window.spoken.length > 0, null, {
    timeout: 6000,
  });
  const first = await page.evaluate(() => window.spoken[0].url);
  const path = new URL(first).pathname.split("/").pop();
  assert.match(path, /^HORN_\d+\.mp3$/);
  assert.equal(first, base + expectedAsset("voices/" + path));
  assert.deepEqual(requests, [first]);
  console.log(
    "Startup and muted voice requests: 0. First horn:",
    path,
    statSync("dist/voices/" + path).size,
    "bytes",
  );
  await press("h");
  await page.waitForSelector("#menu[open]");
  await page.waitForFunction(() => window.spoken[0].ended, null, {
    timeout: 700,
  });
  // Decode the full catalog only in the test, after all network assertions.
  const checked = await page.evaluate(
    async (paths) => {
      const ctx = new OfflineAudioContext(1, 24000, 24000);
      for (const path of paths) {
        const response = await fetch(path);
        const clip = await ctx.decodeAudioData(await response.arrayBuffer());
        if (
          clip.numberOfChannels !== 1 ||
          clip.duration < 0.3 ||
          !clip.getChannelData(0).some((x) => Math.abs(x) > 0.1)
        )
          throw Error(path);
      }
      return paths.length;
    },
    [...files].map((f) => base + expectedAsset("voices/" + f)),
  );
  console.log("Decoded", checked, "non-silent mono clips");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
