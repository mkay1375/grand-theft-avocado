// Sweep a full-size car through every drivable span. Use actual Rapier
// queries against the same streamed railings and piers as the game.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import R from "@dimforge/rapier3d-compat";
import { runnerImport } from "vite";
import { prepare, address } from "../src/pages.ts";

const base = new URL("../public/", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, base)));
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url, base)));
const {
  module: {
    structurePhysics,
    spans,
    spansNear,
    spanHeight,
    heightAt,
    spanFrame,
    followSpan,
    terrain,
    roadsNear,
    streaming,
    replaced,
    cutGround,
    trenchAt,
    panelLimits,
    sameBore,
  },
} = await runnerImport("./src/structurePhysics.ts", {
  plugins: [
    {
      name: "clearance-fixture",
      transform(src, id) {
        if (id.endsWith("/src/structurePhysics.ts"))
          return (
            src +
            '\n export * from "./structures"; export {streaming,roadsNear} from "./world"; export {terrain} from "./city";'
          );
      },
    },
  ],
});
for (const file of read("tehran/index.json").pages) {
  const [i, j] = file.slice(0, -5).split("_").map(Number);
  const tile = prepare(i, j, read("tehran/" + file));
  streaming.pages.set(address(i, j), tile);
  terrain.install(i, j, tile.heights);
}
// Hemmat crosses the open approach about eight metres above it.
assert(trenchAt(-8825, 6012));
assert(!cutGround(-8825, 6012), "Hemmat crossing lost its pavement");
assert(cutGround(-8822, 6005), "The approach beside Hemmat is covered");
// The wall beneath the crossing stays solid. Its rail must stop
// before it can stick up through either lane on the upper road.
const ramp = trenchAt(-8825, 6012);
for (const side of [-1, 1]) {
  const { low, high, covered } = panelLimits(ramp, 1 / 3, side);
  assert(
    covered &&
      low <= 0 &&
      high > 1 &&
      high < terrain.height(-8825, 6012) - spanHeight(ramp, 1 / 3),
  );
}
// Short consecutive links through the same bore have different depths
// relative to the ground above them. Keep them on one continuous level.
const bore = spans.find((s) => s.a === 1735 && s.b === 1736);
const ahead = spans.find((s) => s.a === 1737 && s.b === 1738);
assert(bore && ahead && sameBore(bore, ahead));
assert(
  !sameBore(
    bore,
    spans.find((s) => s.name === "Tohid Tunnel"),
  ),
);
await R.init();
const world = new R.World({ x: 0, y: 0, z: 0 });
const refresh = structurePhysics(world);
const car = new R.Cuboid(1, 0.68, 2.25),
  person = new R.Capsule(0.57, 0.3);
const counts = {
  driving: 0,
  walking: 0,
  surface: 0,
  joins: 0,
  crossings: 0,
  groundLanes: 0,
  streetCrossings: 0,
  lowCenters: 0,
  belowCarHeight: 0,
  lowLanePairs: 0,
  entrances: 0,
  through: 0,
};
const raised = (s) => s.kind !== "foot" && s.y0 + s.y1 > 0;
const lane = (w) => (w === 12 ? 4 : w / 4);
// Slabs are sensors, so the wall sweep alone cannot spot two coincident
// roads. Intersect both centrelines and the parallel lines of the outer
// lanes, ignoring true connected turns and merges.
function laneIntersection(s, f, px, pz, g) {
  const det = f.dx * g.dz - f.dz * g.dx;
  if (Math.abs(det) < 1e-6) return;
  return (a, b) => {
    const x = s.x + a * f.dz,
      z = s.z - a * f.dx;
    const u = px + b * g.dz - x,
      v = pz - b * g.dx - z;
    const d = (u * g.dz - v * g.dx) / det,
      e = (u * f.dz - v * f.dx) / det;
    if (d < -1e-6 || e < -1e-6 || d > f.length + 1e-6 || e > g.length + 1e-6)
      return;
    const cx = x + d * f.dx,
      cz = z + d * f.dz;
    return [cx, cz];
  };
}

// Measure the distance to a fixed ground join along the actual deck.
// Nearby ramps on unrelated roads do not constrain this approach.
function distancesToGrade(starts) {
  const ends = Map.groupBy(spans, (s) => s.b);
  const distance = new Map([[0, 0]]);
  const queue = [0];
  for (const id of queue)
    for (const s of [...(starts.get(id) ?? []), ...(ends.get(id) ?? [])]) {
      if (!raised(s)) continue;
      const next = s.a === id ? s.b : s.a;
      const d = distance.get(id) + spanFrame(s).length;
      if (d >= (distance.get(next) ?? Infinity)) continue;
      distance.set(next, d);
      queue.push(next);
    }
  return distance;
}

// Specific independent through roads that previously passed through
// the slab. These sites have room for a usable approach.
for (const [x, z, cx, cz, minimum] of [
  [2185, 8430, 2227, 8351.4444, 4.4], // Sayyad Shirazi
  [-11811, 15791, -11807.714, 15814.942, 3.8], // Borujerdi
  [-2290, 5966, -2299.169, 5942.726, 2.6], // Hemmat
]) {
  const deck = spans.find((s) => s.x === x && s.z === z);
  assert(
    deck && heightAt(deck, cx, cz) - terrain.height(cx, cz) >= minimum,
    "Low deck at " + [cx, cz],
  );
}

// A fitted ramp must leave at least the original usable headroom over
// retained streets. Include offset lanes even when the two centrelines
// would intersect just beyond the end of a short link.
function verifyGround(s, f) {
  const original = { ...s, lift: undefined };
  for (const r of roadsNear(
    (s.x + s.u) / 2,
    (s.z + s.v) / 2,
    f.length / 2 + 12,
  )) {
    if (replaced(r)) continue;
    const [x, z, u, v, w] = r;
    const length = Math.hypot(u - x, v - z);
    const intersection = laneIntersection(s, f, x, z, {
      dx: (u - x) / length,
      dz: (v - z) / length,
      length,
    });
    if (!intersection) continue;
    const joins = (i, j) => (i === x && j === z) || (i === u && j === v);
    const connected = (!s.a && joins(s.x, s.z)) || (!s.b && joins(s.u, s.v));
    const separate = !connected && intersection(0, 0);
    if (separate) counts.streetCrossings++;
    let low = false;
    for (const a of [-lane(s.w), 0, lane(s.w)])
      for (const b of [-lane(w), 0, lane(w)]) {
        const p = intersection(a, b);
        if (!p) continue;
        const street = terrain.height(...p);
        const gap = heightAt(s, ...p) - street;
        if (separate && gap < 2.5) {
          const center = !a && !b;
          const distance = Math.min(
            grade.get(s.a) + Math.hypot(p[0] - s.x, p[1] - s.z),
            grade.get(s.b) + Math.hypot(p[0] - s.u, p[1] - s.v),
          );
          // The short approaches still have to meet the ground. Keep
          // every low lane close to a fixed join and check their counts.
          assert(
            distance < (center ? (gap < 1.36 ? 8 : 20) : 30),
            "Low independent crossing at " + p,
          );
          if (center) {
            counts.lowCenters++;
            if (gap < 1.36) counts.belowCarHeight++;
          }
          low = true;
        }
        const before = heightAt(original, ...p) - street;
        // At a grade join the offset lines can intersect a few
        // centimetres above ground, within the pavement itself.
        if (before <= 0.05) continue;
        assert(
          gap >= Math.min(5.3, before) - 0.001,
          "Lost street clearance at " + p + " from " + before + " to " + gap,
        );
        counts.groundLanes++;
      }
    if (low) counts.lowLanePairs++;
  }
}

function verifyCrossings(s, seen) {
  const f = spanFrame(s);
  verifyGround(s, f);
  for (const p of spansNear(
    (s.x + s.u) / 2,
    (s.z + s.v) / 2,
    f.length / 2 + 1,
  )) {
    if (!raised(p) || p === s || seen.has(p)) continue;
    if (
      (s.a && (s.a === p.a || s.a === p.b)) ||
      (s.b && (s.b === p.a || s.b === p.b))
    )
      continue;
    const g = spanFrame(p);
    const intersection = laneIntersection(s, f, p.x, p.z, g);
    if (!intersection) continue;
    function separation(a, b) {
      const point = intersection(a, b);
      if (point) return heightAt(s, ...point) - heightAt(p, ...point);
    }
    const center = separation(0, 0);
    if (
      center === undefined ||
      ((!s.a || !s.b) &&
        (!p.a || !p.b) &&
        (s.a ? s.u : s.x) === (p.a ? p.u : p.x) &&
        (s.a ? s.v : s.z) === (p.a ? p.v : p.z))
    )
      continue;
    const label =
      "Insufficient clearance at " + [s.x, s.z] + " / " + [p.x, p.z];
    assert(Math.abs(center) > 4.5, label);
    for (const a of [-lane(s.w), 0, lane(s.w)])
      for (const b of [-lane(p.w), 0, lane(p.w)]) {
        const gap = separation(a, b);
        if (gap !== undefined) assert(gap * Math.sign(center) > 3.4, label);
      }
    counts.crossings++;
  }
  seen.add(s);
  if (!s.a) {
    // 42 m/s at the game's fixed 60 Hz. The two outer lanes can be
    // closer to the opposing grade join than their own centreline.
    for (const side of [-lane(s.w), 0, lane(s.w)]) {
      const [x, , z] = f.p(0.45, side),
        [a, , b] = f.p(-0.25, side);
      assert.equal(
        followSpan(undefined, x, z, a, b),
        s,
        "Missed ramp near " + [s.x, s.z],
      );
      counts.entrances++;
    }
  }
}
const seen = new Set();
const cells = new Set();
const starts = Map.groupBy(spans, (s) => s.a);
const grade = distancesToGrade(starts);
for (const s of spans) {
  if (raised(s)) verifyCrossings(s, seen);
  const dx = s.u - s.x,
    dz = s.v - s.z;
  // Cover each span plus the adjacent ground streets. The farthest
  // corner of a 200 m square is within the physics streaming radius.
  const steps = Math.ceil(Math.hypot(dx, dz) / 25);
  for (let i = 0; i <= steps; i++) {
    const x = s.x + (dx * i) / steps,
      z = s.z + (dz * i) / steps;
    for (
      let a = Math.floor((x - 25) / 200);
      a <= Math.floor((x + 25) / 200);
      a++
    )
      for (
        let b = Math.floor((z - 25) / 200);
        b <= Math.floor((z + 25) / 200);
        b++
      )
        cells.add(a * 10000 + b);
  }
  if (s.kind !== "foot" && s.b)
    for (const p of starts.get(s.b) ?? []) {
      const next = followSpan(
        s,
        s.u + (p.u - p.x) * 0.01,
        s.v + (p.v - p.z) * 0.01,
        s.u - dx * 0.01,
        s.v - dz * 0.01,
      );
      assert.equal(next, p, "Lost connection at " + [s.u, s.v]);
      counts.joins++;
      if (
        !raised(s) ||
        !raised(p) ||
        !s.name ||
        s.name !== p.name ||
        p.w !== s.w
      )
        continue;
      const f = spanFrame(s),
        g = spanFrame(p);
      if (f.dx * g.dx + f.dz * g.dz < 0.9) continue;
      for (const side of [-lane(s.w), lane(s.w)]) {
        // Travel smoothly across the join from one lane to its
        // continuation, even if their end planes are staggered.
        const [start, , z0] = f.p(f.length, side);
        const [end, , z1] = g.p(Math.min(g.length, 5), side);
        const run = Math.hypot(end - start, z1 - z0);
        let a = start,
          b = z0,
          current = s;
        for (let d = 0.7; d < run; d += 0.7) {
          const x = start + ((end - start) * d) / run,
            z = z0 + ((z1 - z0) * d) / run;
          current = followSpan(current, x, z, a, b);
          assert(current, "Lost deck at " + [s.u, s.v]);
          a = x;
          b = z;
        }
        assert.equal(current, p, "Wrong outer lane at " + [s.u, s.v]);
        counts.through++;
      }
    }
}
for (const k of [...cells].sort((a, b) => a - b)) {
  const i = Math.round(k / 10000),
    j = k - i * 10000,
    cx = i * 200 + 100,
    cz = j * 200 + 100;
  refresh(cx, cz);
  world.step();
  function sweep(a, b, u, v, name, w, span) {
    const dx = u - a,
      dz = v - b,
      length = Math.hypot(dx, dz);
    const halfYaw = Math.atan2(-dx, -dz) / 2;
    const rotation = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
    const walk = span?.kind === "foot";
    const upper = span && raised(span);
    const offsets = upper || (!span && w >= 10) ? [-lane(w), 0, lane(w)] : [0];
    for (let d = 0; d < length; d += walk ? 0.25 : upper ? 0.65 : 1.8) {
      const t = d / length,
        px = a + dx * t,
        pz = b + dz * t;
      if (px < cx - 100 || px >= cx + 100 || pz < cz - 100 || pz >= cz + 100)
        continue;
      for (const offset of offsets) {
        const x = px + (dz * offset) / length,
          z = pz - (dx * offset) / length;
        const y = span ? spanHeight(span, t, offset) : terrain.height(x, z);
        const hit = world.intersectionWithShape(
          { x, y: y + (walk ? 0.87 : 0.71), z },
          rotation,
          walk ? person : car,
          R.QueryFilterFlags.EXCLUDE_SENSORS,
        );
        assert(
          !hit,
          "Blocked " +
            (span?.kind ?? "street") +
            " " +
            name +
            " near " +
            [x, z],
        );
        counts[walk ? "walking" : span ? "driving" : "surface"]++;
      }
    }
  }
  for (const s of spansNear(cx, cz, 100))
    sweep(s.x, s.z, s.u, s.v, s.name, s.w, s);
  for (const r of roadsNear(cx, cz, 100))
    if (!replaced(r)) sweep(r[0], r[1], r[2], r[3], r[5], r[4]);
}
refresh(-50000, -50000);
assert.equal(world.colliders.len(), 0, "Left stale crossing colliders behind");
world.free();
assert(
  counts.driving > 1250000 &&
    counts.crossings >= 141 &&
    counts.groundLanes > 20700 &&
    counts.streetCrossings >= 2027 &&
    counts.lowCenters <= 43 &&
    counts.belowCarHeight <= 9 &&
    counts.lowLanePairs <= 82 &&
    counts.through > 6000 &&
    counts.entrances > 1900 &&
    counts.joins > 9000 &&
    counts.walking > 300000 &&
    counts.surface > 1500000,
);
console.log("Clear passage on Tehran structures and nearby streets", counts);
