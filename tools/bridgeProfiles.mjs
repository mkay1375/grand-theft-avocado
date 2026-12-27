// Fit raised carriageways. Keep the imported road graph, including
// the ground joins, as the source of truth for routing and saved games.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clearLandings } from "./structuresFoot.mjs";
import { city } from "./structuresCity.mjs";
import { maxRoadSkew, replacements } from "../src/structureTypes.ts";

// Includes the concrete slab. At a short approach a ground tie may
// constrain the gap further. levelClearance verifies the resulting lanes.
const clearance = 5.3;

function crossings(links) {
  const pairs = [];
  const ordered = links
    .slice()
    .sort((a, b) => Math.min(a.x, a.u) - Math.min(b.x, b.u));
  for (const [i, a] of ordered.entries()) {
    for (let j = i + 1; j < ordered.length; j++) {
      const b = ordered[j];
      if (Math.min(b.x, b.u) > Math.max(a.x, a.u)) break;
      if (
        Math.min(a.z, a.v) > Math.max(b.z, b.v) ||
        Math.max(a.z, a.v) < Math.min(b.z, b.v)
      )
        continue;
      if (a.p === b.p || a.p === b.q || a.q === b.p || a.q === b.q) continue;
      const hit = intersect(a, b);
      if (hit) pairs.push({ a, b, ...hit });
    }
  }
  return pairs;
}

function intersect(a, b) {
  const det = a.dx * b.dz - a.dz * b.dx;
  if (!det) return;
  const x = b.x - a.x,
    z = b.z - a.z;
  const t = (x * b.dz - z * b.dx) / det,
    u = (x * a.dz - z * a.dx) / det;
  if (t < 0 || t > 1 || u < 0 || u > 1) return;
  return { t, u, sine: Math.abs(det) / (a.d * b.d) };
}

export function bridgeProfiles(spans, roads, height) {
  clearLandings(spans);
  const links = [],
    nodes = new Map();
  function vertex(x, z, y, id) {
    const key = id || [x, z].join();
    if (!nodes.has(key))
      nodes.set(key, { x, z, base: height(x, z) + y, links: [], fixed: !id });
    return nodes.get(key);
  }
  for (const s of spans) {
    if (s.kind === "foot" || s.y0 + s.y1 <= 0) continue;
    if (s.roadWidth) s.w = s.roadWidth;
    delete s.roadWidth;
    delete s.lift;
    const { x, z, u, v, w } = s;
    const p = vertex(x, z, s.y0, s.a),
      q = vertex(u, v, s.y1, s.b);
    const dx = u - x,
      dz = v - z,
      d = Math.hypot(dx, dz);
    const edge = { s, x, z, u, v, w, dx, dz, d, p, q };
    p.links.push(edge);
    q.links.push(edge);
    links.push(edge);
  }
  const replaced = replacements(spans);
  const ground = roads.filter((r) => !replaced(r));
  widen(links, nodes, ground);
  const points = sample(links, nodes, height);
  protectGround(links, points, ground, height, spans);
  separateCrossings(links, points);
  raiseAboveStreets(points);
  smooth(links, points);
  for (const { s, samples } of links) {
    const lift = samples.map((p) => Math.round((p.y - p.base) * 1000) / 1000);
    if (lift.some(Boolean)) s.lift = lift;
  }
}

function widen(links, nodes, roads) {
  // A class change in OSM should not squeeze a through road. Keep
  // the maximum width along a continuous run, stopping at splits.
  for (const r of roads) {
    const [x, z, u, v, w, name] = r;
    if (!name || w < 10) continue;
    const d = Math.hypot(u - x, v - z);
    for (const id of [[x, z].join(), [u, v].join()]) {
      const p = nodes.get(id);
      if (!p) continue;
      for (const e of p.links) {
        if (name !== e.s.name) continue;
        const dot = ((u - x) * e.dx + (v - z) * e.dz) / (d * e.d);
        // Compare both tangents heading away from the abutment.
        const orientation =
          (p === e.p ? 1 : -1) * (x === p.x && z === p.z ? 1 : -1);
        if (dot * orientation <= -0.95) e.w = Math.max(w, e.w);
      }
    }
  }
  const visited = new Set();
  for (const e of links) {
    if (visited.has(e)) continue;
    const run = new Set([e]);
    let width = 0;
    for (const edge of run) {
      visited.add(edge);
      width = Math.max(
        width,
        edge.s.name === "Sadr Layered Highway" ? 12 : edge.w,
      );
      for (const p of [edge.p, edge.q]) {
        if (p.fixed || p.links.length !== 2) continue;
        for (const next of p.links) run.add(next);
      }
    }
    for (const { s } of run) {
      if (width > s.w) {
        s.roadWidth = s.w;
        s.w = width;
      }
    }
  }
}

function sample(links, nodes, height) {
  // Sample in absolute metres so the change in gradient is bounded on
  // both long approach chords and short bends. Share endpoints exactly.
  const points = new Set(nodes.values());
  for (const e of links) {
    const { s, p, q, d } = e,
      n = Math.ceil(d / 5),
      h = d / n;
    const samples = [p];
    const join = p.fixed ? p : q.fixed ? q : undefined;
    for (let i = 1; i < n; i++) {
      const t = i / n,
        x = s.x + t * e.dx,
        z = s.z + t * e.dz;
      const raw = p.base + t * (q.base - p.base);
      const fade = (!s.a ? 1 - t : !s.b ? t : 0) ** 2;
      const base = raw + fade * (height(x, z) + s.y0 + (s.y1 - s.y0) * t - raw);
      const point = { x, z, base, join, links: [e] };
      points.add(point);
      samples.push(point);
    }
    samples.push(q);
    e.samples = samples;
    e.h = h;
  }
  for (const p of points) {
    p.y = p.base;
    p.floor = p.fixed ? p.base : Math.min(p.base, height(p.x, p.z) + 0.3);
    p.limit = p.fixed ? p.base : Infinity;
    p.near = [];
    p.raise = [];
  }
  for (const { samples, h, s } of links) {
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1],
        q = samples[i];
      const slope = s.name === "Sadr Layered Highway" ? 0.153 : 0.275;
      const rise = Math.max(slope * h, Math.abs(p.base - q.base));
      p.near.push({ to: q, rise, h });
      q.near.push({ to: p, rise, h });
    }
  }
  const queue = [...points].filter((p) => p.fixed);
  // The terrain blend can steepen the first few metres beyond the
  // abutment. Ease this peak while keeping the pavement above terrain.
  for (const p of [...queue])
    for (const { to, h } of p.near) {
      if (to.join && to.base - p.base > 0.34 * h) {
        to.floor = Math.min(to.base, height(to.x, to.z) + 0.05);
        to.limit = Math.max(to.floor, p.base + 0.3 * h);
        queue.push(to);
      }
    }
  for (const p of queue)
    for (const { to, rise } of p.near) {
      if (to.limit > p.limit + rise) {
        to.limit = p.limit + rise;
        queue.push(to);
      }
    }
  return points;
}

// Keep the original headroom over surface streets, including lanes
// beside the centreline. Each sample influences a full interpolation
// interval plus the skew at the outside of a bend.
function protectGround(links, points, roads, height, spans) {
  const cell = (x) => Math.floor(x / 48);
  const cells = Map.groupBy(points, (p) => cell(p.x) * 10000 + cell(p.z));
  let reach = 0;
  for (const { samples, h, s } of links) {
    const r = s.w / 2;
    const radius = Math.hypot(r, h + maxRoadSkew * r);
    reach = Math.max(reach, radius);
    for (const p of samples) {
      p.radius = Math.max(p.radius ?? 0, radius);
      p.edge = Math.max(p.edge ?? 0, r);
    }
  }
  for (const [x, z, u, v, w] of roads) protect(x, z, u, v, w);
  for (const s of spans)
    if (s.kind === "foot") protect(s.x, s.z, s.u, s.v, s.w, s);
  function protect(x, z, u, v, w, foot) {
    const dx = u - x,
      dz = v - z,
      d = Math.hypot(dx, dz);
    const margin = w / 2 + reach;
    const seen = new Set();
    for (
      let i = cell(Math.min(x, u) - margin);
      i <= cell(Math.max(x, u) + margin);
      i++
    )
      for (
        let j = cell(Math.min(z, v) - margin);
        j <= cell(Math.max(z, v) + margin);
        j++
      )
        for (const p of cells.get(i * 10000 + j) ?? []) {
          if (p.fixed) continue;
          // A road connected at the ramp mouth meets it at grade.
          // Keep the approach free to ease into this join.
          const join = p.join;
          if (
            join &&
            ((join.x === x && join.z === z) || (join.x === u && join.z === v))
          )
            continue;
          const a = p.x - x,
            b = p.z - z;
          // Measure to the pavement rectangle. Extending its ends with
          // semicircles would constrain neighbouring parallel ramps.
          const along = (a * dx + b * dz) / d;
          const across = Math.abs(a * dz - b * dx) / d;
          if (
            Math.hypot(
              Math.max(0, -along, along - d),
              Math.max(0, across - w / 2),
            ) > (foot ? p.edge + 2.5 : p.radius)
          )
            continue;
          if (foot) {
            // Keep the nose and roof below nearby pedestrian decks.
            // Stairs lose height quickly toward the lower landing.
            const t = Math.min(1, Math.max(0, along / d));
            const y =
              (height(x, z) + foot.y0) * (1 - t) + (height(u, v) + foot.y1) * t;
            if (y > p.base - 1)
              p.obstacle = Math.min(
                p.obstacle ?? Infinity,
                y - (foot.name === "Steps" ? 4.5 : 2.8),
              );
            continue;
          }
          p.floor = p.base;
          // Near-parallel shoulders only need their existing clearance.
          // Request extra height where the two roads actually cross.
          for (const e of p.links) {
            if (seen.has(e)) continue;
            seen.add(e);
            const hit = intersect(e, { x, z, dx, dz, d });
            if (
              !hit ||
              (hit.t === 0 && e.p.fixed) ||
              (hit.t === 1 && e.q.fixed)
            )
              continue;
            for (const k of zone(e, hit.t, w, hit.sine))
              k.street = height(k.x, k.z) + 4.5;
          }
        }
  }
}

// Cover the overlap of the two carriageways, including any short
// neighbouring links before and after the centreline intersection.
function zone(e, t, width, sine) {
  const spread = Math.min(
    18,
    (width + Math.sqrt(Math.max(0, 1 - sine * sine)) * e.s.w) / (2 * sine),
  );
  const index = Math.round((t * e.d) / e.h);
  const p = e.samples[index];
  const zone = new Set([p]);
  const todo = [{ p, run: 0 }];
  for (const { p, run } of todo) {
    for (const { to, h } of p.near) {
      if (zone.has(to) || run + h > spread + 2.5) continue;
      zone.add(to);
      todo.push({ p: to, run: run + h });
    }
  }
  return [...zone];
}

function separateCrossings(links, points) {
  const pairs = crossings(links).map(({ a, b, t, u, sine }) => {
    const A = zone(a, t, b.s.w, sine),
      B = zone(b, u, a.s.w, sine);
    const mean = (v) => v.reduce((sum, p) => sum + p.base, 0) / v.length;
    const room = (top, bottom) =>
      Math.min(...top.map((p) => p.limit)) -
      Math.max(...bottom.map((p) => p.floor));
    const diff = mean(A) - mean(B);
    return {
      a,
      b,
      sine,
      A,
      B,
      diff,
      x: a.x + a.dx * t,
      z: a.z + a.dz * t,
      ab: room(A, B),
      ba: room(B, A),
    };
  });
  // Treat both directions of a divided crossing consistently. Prefer
  // the feasible order with more headroom, then the original elevations
  // (a close tie favours the wider road). Independent perpendicular roads
  // never gain routing links.
  for (const p of pairs) {
    let diff = 0,
      ab = clearance,
      ba = clearance;
    for (const q of pairs) {
      if (
        (q !== p && (p.sine < 0.65 || q.sine < 0.65)) ||
        Math.hypot(q.x - p.x, q.z - p.z) > 27
      )
        continue;
      const aligned = (a, b) =>
        Math.abs((a.dx * b.dx + a.dz * b.dz) / (a.d * b.d)) > 0.9;
      const flip =
        !(aligned(p.a, q.a) && aligned(p.b, q.b)) &&
        aligned(p.a, q.b) &&
        aligned(p.b, q.a);
      if (!flip && !(aligned(p.a, q.a) && aligned(p.b, q.b))) continue;
      diff += (flip ? -1 : 1) * (q.diff + (q.a.s.w - q.b.s.w) * 0.15);
      ab = Math.min(ab, flip ? q.ba : q.ab);
      ba = Math.min(ba, flip ? q.ab : q.ba);
    }
    const up = ab === ba ? diff > 0 : ab > ba;
    p.top = up ? p.A : p.B;
    p.bottom = up ? p.B : p.A;
  }
  for (const { top, bottom } of pairs) {
    for (const p of top)
      for (const q of bottom) {
        p.near.push({ to: q, rise: -clearance });
        q.raise.push(p);
      }
  }
  // A bound on any sample also bounds its neighbours. Propagate
  // upper bounds first, then fit the original profile under them.
  const sweep = [...points];
  for (const p of sweep) {
    for (const { to, rise } of p.near) {
      const cap = Math.max(to.floor, p.limit + rise);
      if (to.limit > cap) {
        to.limit = cap;
        sweep.push(to);
      }
    }
  }
  for (const p of points) p.y = Math.min(p.limit, p.base);
  lift(points);
}

// Preserve the separation already needed between elevated roads. A
// short ramp may have less than 4.5 m available above a surface road.
// Bound the additional rise at the mouth more tightly than midway up
// the ramp, and limit the total grade on the new approaches.
function raiseAboveStreets(points) {
  const limits = [...points];
  for (const p of limits)
    if (p.obstacle !== undefined)
      p.limit = Math.min(p.limit, Math.max(p.y, p.obstacle));
  for (const p of limits) {
    for (const { to, h, rise } of p.near) {
      const margin = h
        ? Math.min(0.225 * h, to.base - p.base + (p.fixed ? 0.105 : 0.185) * h)
        : rise;
      const cap = Math.max(to.y, p.limit + margin);
      if (to.limit > cap) {
        to.limit = cap;
        limits.push(to);
      }
    }
  }
  for (const p of points) {
    if (p.street === undefined) continue;
    p.floor = Math.max(p.floor, Math.min(p.street, p.limit));
    p.y = Math.max(p.floor, p.y);
  }
  lift(points);
}

function lift(points) {
  const fit = [...points];
  for (const p of fit) {
    for (const to of p.raise) {
      const need = Math.min(to.limit, p.y + clearance);
      if (need > to.y) {
        to.y = need;
        fit.push(to);
      }
    }
    for (const { to, h } of p.near) {
      if (!h) continue;
      const need = Math.min(
        to.limit,
        p.y - Math.max(0.117 * h, Math.abs(p.base - to.base)),
      );
      if (to.y < need) {
        to.y = need;
        fit.push(to);
      }
    }
  }
}

function smooth(links, points) {
  // Paired directions are measured independently. Where the two widths
  // overlap, fit the same longitudinal profile to both sides of the median.
  for (const e of links) {
    if (!e.s.oneWay) continue;
    for (const q of links) {
      if (
        !q.s.oneWay ||
        e.s.name !== q.s.name ||
        Math.abs(e.x - q.x) > e.d + q.d + 12 ||
        Math.abs(e.z - q.z) > e.d + q.d + 12
      )
        continue;
      if ((e.dx * q.dx + e.dz * q.dz) / (e.d * q.d) > -0.93) continue;
      for (const p of e.samples) {
        const t = ((p.x - q.x) * q.dx + (p.z - q.z) * q.dz) / (q.d * q.d);
        if (t < 0 || t > 1) continue;
        const distance = Math.hypot(p.x - q.x - q.dx * t, p.z - q.z - q.dz * t);
        if (
          distance > (e.s.w + q.s.w) / 2 + 0.25 ||
          p.pair?.distance <= distance
        )
          continue;
        const at = t * (q.samples.length - 1),
          i = Math.min(q.samples.length - 2, Math.floor(at));
        const a = q.samples[i],
          b = q.samples[i + 1],
          f = at - i;
        if (Math.abs(p.y - (a.y + (b.y - a.y) * f)) > 4) continue;
        p.pair = { a, b, f, distance };
      }
    }
  }
  const affected = new Set(
    [...points].filter((p) => !p.fixed && (p.pair || p.y !== p.base)),
  );
  for (let depth = 0; depth < 4; depth++)
    for (const p of [...affected])
      for (const { to, h } of p.near) if (h && !to.fixed) affected.add(to);
  // Include up to four neighbouring samples to ease the transitions.
  // Retain both the crossing constraints and the steepest grade already
  // needed for short approaches to the fixed abutments.
  for (const p of points) p.fitted = p.y;
  for (let i = 0; i < 50; i++) {
    for (const p of affected) {
      let weighted = 0,
        total = 0,
        lo = p.floor,
        hi = p.limit;
      for (const { to, rise, h } of p.near) {
        lo = Math.max(lo, to.y - rise);
        if (!h) continue;
        const allowed = Math.min(
          rise,
          Math.max(0.125 * h, Math.abs(p.fitted - to.fitted)),
        );
        lo = Math.max(lo, to.y - allowed);
        hi = Math.min(hi, to.y + allowed);
        weighted += to.y / h;
        total += 1 / h;
      }
      for (const to of p.raise) hi = Math.min(hi, to.y - clearance);
      if (p.pair) {
        const { a, b, f } = p.pair;
        const target = a.y + (b.y - a.y) * f;
        weighted += target * 0.38;
        total += 0.38;
      }
      const smooth = (weighted + 0.004 * p.base) / (total + 0.004);
      p.y = Math.max(p.floor, Math.min(hi, Math.max(lo, smooth)));
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = "public/structures.json";
  const spans = JSON.parse(readFileSync(path));
  const { roads, height } = city();
  bridgeProfiles(spans, roads, height);
  writeFileSync(path, JSON.stringify(spans));
  console.log("Adjusted raised road sections", {
    widened: spans.filter((s) => s.roadWidth).length,
    profiled: spans.filter((s) => s.lift).length,
  });
}
