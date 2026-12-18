import assert from "node:assert/strict";

globalThis.location = { search: "" };
globalThis.matchMedia = () => ({ matches: false });
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: () => "toString" },
});

const { quality, graphics, adjustQuality } = await import("../src/graphics.ts");
assert.equal(quality, "auto");
const start = { ...graphics };
assert.equal(start.maxPixels, 1000000);
// A pause, a neutral second or reversing direction interrupts the streak.
for (const fps of [20, 20, 0, 20, 20, 30, 20, 60, 20, 20])
  assert.equal(adjustQuality(fps), false);
assert.equal(adjustQuality(29), true);
assert.deepEqual(graphics, {
  ...start,
  maxPixels: 450000,
  drawDistance: 200,
  lodScale: 2,
});
for (const fps of [10, 10, 10, 60, 60, 55, 60, 60, 60, 60, 60])
  assert.equal(adjustQuality(fps), false);
assert.equal(adjustQuality(56), true);
assert.deepEqual(graphics, start);
for (let i = 1; i <= 12; i++) assert.equal(adjustQuality(60), i === 6);
assert.deepEqual(graphics, {
  ...start,
  maxPixels: 2350000,
  drawDistance: 390,
  lodScale: 1,
});

globalThis.matchMedia = () => ({ matches: true });
const touch = await import("../src/graphics.ts?touch");
assert.equal(touch.graphics.maxPixels, 800000);
for (let i = 0; i < 10; i++) assert.equal(touch.adjustQuality(60), false);
for (const fps of [20, 20, 20]) touch.adjustQuality(fps);
assert.equal(touch.graphics.maxPixels, 450000);
for (let i = 0; i < 6; i++) touch.adjustQuality(60);
assert.equal(touch.graphics.maxPixels, 800000);

for (const quality of ["low", "medium", "high"]) {
  location.search = "?quality=" + quality;
  const manual = await import("../src/graphics.ts" + location.search);
  assert.equal(manual.quality, quality);
  for (const fps of [20, 20, 20, 60, 60, 60, 60, 60, 60])
    assert.equal(manual.adjustQuality(fps), false);
}
console.log("Auto quality thresholds, touch ceiling and fixed presets passed");
