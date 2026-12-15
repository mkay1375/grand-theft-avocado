// Bake the Tajrish view once, off the game's startup path. See README for inputs.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright";
import { FloatType } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { random } from "../src/art.ts";
import {
  azimuth,
  elevation,
  horizon,
  skyIntensity,
  toSun,
} from "../src/panorama.ts";

const [, , terrainFile, skyFile] = process.argv;
const terrain = gunzipSync(readFileSync(terrainFile));
if (terrain.length !== 3601 ** 2 * 2)
  throw Error("Expected one arc-second Skadi tile");
const sky = new HDRLoader()
  .setDataType(FloatType)
  .parse(readFileSync(skyFile).buffer);
const [sx, sy, sz] = toSun.map((v) => v / Math.hypot(...toSun));
const fog = horizon
  .slice(1)
  .match(/../g)
  .map((hex) => (parseInt(hex, 16) / 255) ** 2.2);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));

function sample(get, x, z) {
  const i = Math.floor(x),
    j = Math.floor(z);
  return mix(
    mix(get(i, j), get(i + 1, j), x - i),
    mix(get(i, j + 1), get(i + 1, j + 1), x - i),
    z - j,
  );
}

// N35E051, north to south, signed big-endian metres. Same origin as roads.mjs.
const metres = (i, j) => terrain.readInt16BE((3601 * j + i) * 2);
const ground = (x, z) =>
  sample(metres, (0.434 + x / 90200) * 3600, (0.195 + z / 111000) * 3600);
const rng = random(211);
const grain = Float32Array.from({ length: 256 * 256 }, () => rng() - 0.5);
const value = (i, j) => grain[(i & 255) + 256 * (j & 255)];
const noise = (x, z, size) => sample(value, x / size, z / size);

// Sharpen the surveyed ridges, then add rock below the resolution of the tile.
function surroundings(x, z, r) {
  return (
    (ground(x + r, z) +
      ground(x - r, z) +
      ground(x, z + r) +
      ground(x, z - r)) /
    4
  );
}
function relief(x, z) {
  const h = ground(x, z);
  return (
    h +
    0.67 * (h - surroundings(x, z, 260)) +
    15 * noise(x, z, 43) +
    5 * noise(x, z, 14) +
    2.6 * noise(x, z, 5)
  );
}

function mountain(x, z, h, distance) {
  const dx = (relief(x + 5, z) - relief(x - 5, z)) / 10;
  const dz = (relief(x, z + 5) - relief(x, z - 5)) / 10;
  const up = 1 / Math.hypot(dx, 1, dz);
  const light = clamp((sy - dx * sx - dz * sz) * up);
  // Snow persists in sheltered gullies and slides off steep faces.
  const bowl = surroundings(x, z, 125) - h;
  const snowLine =
    2490 - 7 * bowl - 1750 * (up - 0.88) + 540 * light - 260 * noise(x, z, 18);
  const snow = clamp((h - snowLine) / 130);
  // Broad patches of shade break up the warm light across the foothills.
  const shade = clamp(0.48 - 1.65 * noise(x, z, 940) - 0.55 * noise(x, z, 280));
  const direct = light ** 2 * (1 - 0.67 * shade);
  const rock =
    0.63 + 0.38 * noise(x, z, 95) + 0.28 * noise(x, z, 10) - 0.003 * bowl;
  const haze = 1 - Math.exp(-distance / 18000);
  return [0, 1, 2].map((k) => {
    const stone =
      [0.021, 0.038, 0.061][k] + [0.54, 0.43, 0.33][k] * rock * direct;
    const ice = [0.19, 0.32, 0.5][k] + [2.05, 1.72, 1.32][k] * direct * light;
    return mix(mix(stone, ice, snow), [0.24, 0.39, 0.61][k], haze);
  });
}

// Align the brightest point in the HDR sky with the shadow-casting light.
let sun = 0;
for (let i = 0; i < sky.data.length; i += 4)
  if (sky.data[i] > sky.data[sun]) sun = i;
const turn =
  (((sun / 4) % sky.width) + 0.5) / sky.width -
  Math.atan2(sx, -sz) / (2 * Math.PI);
const sunRow = Math.floor(sun / 4 / sky.width);
const sunAngle = Math.asin(sy);

function clouds(angle, b) {
  const x = sky.width * (1 + turn + angle / (2 * Math.PI)) - 0.5;
  const y =
    b < sunAngle
      ? mix(sky.height / 2, sunRow, b / sunAngle)
      : mix(sunRow, 0, (b - sunAngle) / (Math.PI / 2 - sunAngle));
  return [0, 1, 2].map(
    (k) =>
      sample(
        (i, j) => sky.data[4 * (j * sky.width + (i % sky.width)) + k],
        x,
        y,
      ) * [1.82, 2.3, 2.2][k],
  );
}

// Raise the viewpoint above the city and exaggerate relief slightly for the chase camera.
const eyeHeight = 1880,
  verticalScale = 1.22;
const width = 4096,
  height = 1024;
const pixels = new Uint8ClampedArray(width * height * 4);
const angles = Array.from({ length: height }, (_, j) =>
  elevation((j + 0.5) / height),
);
for (let i = 0; i < width; i++) {
  const a = azimuth((i + 0.5) / width);
  let row = height - 1;
  function paint(rgb) {
    const p = 4 * (row * width + i);
    const air = Math.exp(-((angles[row] / 0.105) ** 2));
    for (let k = 0; k < 3; k++) {
      const linear = mix(rgb[k], fog[k], air);
      // Leave headroom for sunlit clouds and snow before Babylon's tone mapping.
      const encoded = clamp(linear / skyIntensity) ** (1 / 2.2);
      pixels[p + k] = 255 * encoded + (rng() - 0.5) * 1.6;
    }
    pixels[p + 3] = 255;
    row--;
  }
  // Sweep from the edge of town outwards. Only newly exposed slopes are visible.
  for (let d = 2000; d < 21000; d += 3) {
    const x = d * Math.sin(a),
      z = -d * Math.cos(a);
    const h = relief(x, z);
    const angle = Math.atan(((h - eyeHeight) * verticalScale) / d);
    if (angle < angles[row]) continue;
    const rgb = mountain(x, z, h, d);
    while (angles[row] <= angle) paint(rgb);
  }
  while (row >= 0) paint(clouds(a, angles[row]));
}

// Use the same local Chrome installation as the browser tests for WebP encoding.
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const url = await page.evaluate(
    ([w, h, bytes]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const data = new Uint8ClampedArray(Uint8Array.fromBase64(bytes).buffer);
      canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
      return canvas.toDataURL("image/webp", 0.96);
    },
    [width, height, Buffer.from(pixels.buffer).toString("base64")],
  );
  writeFileSync(
    "public/art/alborz.webp",
    Buffer.from(url.split(",")[1], "base64"),
  );
} finally {
  await browser.close();
}
