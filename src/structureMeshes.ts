import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { beamTarget } from "./beams";
import { clamp, terrain } from "./city";
import { Shape, type Point } from "./geometry";
import { blend, mapped, surface } from "./render";
import { roadSigns, routeSign, tunnelLining } from "./structureArt";
import {
  openSide,
  panelLimits,
  piers,
  spanHeight,
  spansNear,
  trench,
} from "./structures";
import type { Span } from "./structureTypes";

const zinc = "#818c91",
  dark = "#35434a",
  steel = "#145966",
  ivory = "#ece7cf";
const sides = [-1, 1];

// Closed rectangular section. Keep the wide axis horizontal, including on
// slopes. Used for truss members, crossbeams, lamp arms and handrails.
function beam(
  shape: Shape,
  a: Point,
  b: Point,
  w: number,
  h: number,
  tint: string,
) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2];
  const l = Math.hypot(x, y, z),
    d = Math.hypot(x, z);
  if (l < 0.001) return;
  const c = d ? z / d : 1,
    s = d ? x / d : 0;
  function corner(p: Point, i: number): Point {
    const u = (i === 0 || i === 3 ? -w : w) * 0.5;
    const v = ((i < 2 ? -h : h) * 0.5) / l;
    return [p[0] + c * u - s * y * v, p[1] + d * v, p[2] - s * u - c * y * v];
  }
  const p = [0, 1, 2, 3].map((i) => corner(a, i));
  const q = [0, 1, 2, 3].map((i) => corner(b, i));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    shape.quad(p[i], p[j], q[j], q[i], tint);
  }
  shape.quad(p[3], p[2], p[1], p[0], tint);
  shape.quad(q[0], q[1], q[2], q[3], tint);
}

function frame(s: Span) {
  const length = Math.hypot(s.u - s.x, s.v - s.z);
  const dx = (s.u - s.x) / length,
    dz = (s.v - s.z) / length;
  const r = s.w / 2;
  // The ends of two adjoining decks share the bisector of their tangents.
  // A simple lateral offset would leave triangular holes on outside bends.
  function join(end: boolean) {
    const key = end ? s.b : s.a;
    const others = key
      ? spansNear(end ? s.u : s.x, end ? s.v : s.z, 1).filter(
          (o) => o !== s && (o.a === key || o.b === key),
        )
      : [];
    let skew = 0,
      best = s.kind === "foot" ? -0.48 : 0,
      scale = 1;
    for (const o of others) {
      const n = Math.hypot(o.u - o.x, o.v - o.z);
      const k = (end === (o.a === key) ? 1 : -1) / n;
      const x = (o.u - o.x) * k,
        z = (o.v - o.z) * k;
      const dot = x * dx + z * dz;
      if (dot <= best) continue;
      best = dot;
      const limit = Math.min(
        s.kind === "foot" ? 1.62 : 0.8,
        (0.8 * Math.min(n, length)) / Math.max(s.w, o.w),
      );
      skew = clamp((z * dx - x * dz) / (1 + dot), -limit, limit);
      scale = others.length === 1 ? (o.w + s.w) / (2 * s.w) : 1;
    }
    return { skew, scale, portal: !others.some((o) => o.kind === "tunnel") };
  }
  const start = join(false),
    end = join(true);
  function p(d: number, offset: number, h = 0): Point {
    const t = d / length;
    const j = offset * ((1 - t) * start.scale + t * end.scale);
    const i = d + j * ((1 - t) * start.skew + t * end.skew);
    return [
      s.x + dx * i + dz * j,
      spanHeight(s, t, offset) + h,
      s.z + dz * i - dx * j,
    ];
  }
  // Extrude one edge of a cross-section. Reversing the travel direction
  // mirrors the profile to the other verge without flipping its normals.
  function strip(
    shape: Shape,
    a: number,
    b: number,
    j: number,
    y: number,
    k: number,
    h: number,
    tint: string,
  ) {
    shape.quad(
      p(a, j, y),
      p(b, j, y),
      p(b, k, h),
      p(a, k, h),
      tint,
      Math.abs(b - a) / 4,
      Math.hypot(k - j, h - y) / 4,
    );
  }
  // Anchor repeated furniture to world coordinates so short map segments
  // still receive fixtures, without installing two at every shared node.
  function repeat(interval: number, fn: (d: number, index: number) => void) {
    const [from, to] = Math.abs(dx) > Math.abs(dz) ? [s.x, s.u] : [s.z, s.v];
    for (
      let n = Math.ceil(Math.min(from, to) / interval);
      n * interval < Math.max(from, to);
      n++
    )
      fn((length * (n * interval - from)) / (to - from), n);
  }
  return { p, strip, repeat, length, dx, dz, start, end, r };
}
type Frame = ReturnType<typeof frame>;

function geometry() {
  return {
    asphalt: new Shape(),
    concrete: new Shape(),
    trim: new Shape(),
    glass: new Shape(),
    signs: new Shape(),
    lights: new Shape(),
    tunnel: new Shape(),
    floor: new Shape(),
    interior: new Shape(),
  };
}
type Geometry = ReturnType<typeof geometry>;

// Round, tapered steel tubes form the branching trees and underside of
// the long park crossing. Only this bridge needs the extra radial faces.
function tube(shape: Shape, a: Point, b: Point, radius: number, end = radius) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2];
  const h = Math.hypot(x, z),
    length = Math.hypot(h, y);
  const dx = h ? x / h : 0,
    dz = h ? z / h : 1;
  function ring(p: Point, i: number, r: number): Point {
    const angle = (i * Math.PI) / 4,
      u = Math.cos(angle) * r,
      v = (Math.sin(angle) * r) / length;
    return [
      p[0] + dz * u - dx * y * v,
      p[1] + h * v,
      p[2] - dx * u - dz * y * v,
    ];
  }
  for (let i = 0; i < 8; i++)
    shape.quad(
      ring(a, i, radius),
      ring(a, i + 1, radius),
      ring(b, i + 1, end),
      ring(b, i, end),
      "#397f71",
    );
}

function tabiat(s: Span, g: Geometry, f: Frame) {
  const { p, strip, length, r } = f;
  for (const { x, z, top, bottom, r } of piers(s)) {
    const deck = spansNear(x, z, 20).filter((o) => o.name === s.name);
    // The arms reach across map segments. Attach them to the real curve
    // and elevation of the next truss, including on the steep east bank.
    function socket(u: number, side: number): Point {
      const o = deck.find((o) => o.x <= u && o.u >= u) ?? s;
      const t = clamp((u - o.x) / (o.u - o.x), 0, 1);
      return [
        o.x + t * (o.u - o.x),
        spanHeight(o, t) - 0.43,
        o.z + t * (o.v - o.z) + side * 2.7,
      ];
    }
    tube(g.trim, [x, bottom, z], [x, bottom + 1.6, z], r * 1.24, r);
    for (const side of sides) {
      const branch: Point = [
        x,
        bottom + (top - bottom) * 0.56,
        z + side * 1.54,
      ];
      tube(g.trim, [x, bottom + 1.4, z - side * 0.55], branch, 0.67, 0.59);
      tube(g.trim, branch, socket(x, side), 0.54, 0.38);
      for (const direction of sides) {
        const mid: Point = [
          x + direction * 6.4,
          top - (top - bottom) * 0.23,
          z + side * 2.15,
        ];
        tube(g.trim, branch, mid, 0.53, 0.41);
        tube(g.trim, mid, socket(x + direction * 14, side), 0.41, 0.27);
        tube(g.trim, mid, socket(x + direction * 4, side), 0.32, 0.22);
      }
    }
  }
  const boards = Math.ceil(length / 0.29),
    bays = Math.ceil(length / 4.7);
  const wood = ["#b07a4b", "#ad7446", "#b77947", "#af7952"];
  for (let i = 0; i < boards; i++) {
    const a = (i * length) / boards,
      b = ((i + 1) * length) / boards;
    strip(g.trim, a, b - 0.012, -r, 0, r, 0, wood[i % 4]);
    strip(g.trim, b - 0.012, b, -r, 0, r, 0, "#5b4733");
  }
  strip(g.trim, 0, length, r, -0.24, -r, -0.24, dark);
  for (const side of sides) {
    const edge = side * (r - 0.09);
    const lower = side * 2.15;
    tube(g.trim, p(0, edge, -0.19), p(length, edge, -0.19), 0.27);
    tube(g.trim, p(0, lower, -3.18), p(length, lower, -3.18), 0.28);
    for (const h of [0.28, 0.51, 0.73, 0.94, 1.17])
      beam(
        g.trim,
        p(0, edge, h),
        p(length, edge, h),
        0.058,
        h > 1 ? 0.09 : 0.045,
        h > 1 ? "#be793a" : steel,
      );
    for (let i = 0; i < bays; i++) {
      const a = (i * length) / bays,
        b = ((i + 1) * length) / bays,
        mid = (a + b) / 2;
      for (const d of [a, b])
        tube(g.trim, p(d, edge, -0.2), p(mid, lower, -3.18), 0.19);
      for (const d of [a, mid])
        beam(g.trim, p(d, edge, 0), p(d, edge, 1.18), 0.092, 0.096, steel);
      if (side > 0)
        tube(g.trim, p(mid, -lower, -3.18), p(mid, lower, -3.18), 0.14);
    }
  }
}

function supports(s: Span, g: Geometry, f: Frame) {
  for (const { x, z, bottom, top, r } of piers(s)) {
    const foot = s.kind === "foot",
      bearing = top - (foot ? 0.32 : 1.02);
    const tint = foot ? steel : "#dfd9cd";
    const shape = foot ? g.trim : g.concrete;
    function ring(
      y: number,
      width: number,
      depth: number,
      i: number,
      center: number,
    ): Point {
      const a = ((i + 0.5) * Math.PI) / 6;
      const u = Math.cos(a) * width + center,
        v = Math.sin(a) * depth;
      return [x + f.dz * u + f.dx * v, y, z - f.dx * u + f.dz * v];
    }
    // Offset piers support the deck from a clear shoulder. Cantilever the
    // bearing back under the roadway without protruding through its edge.
    const lateral = (x - s.x) * f.dz - (z - s.z) * f.dx;
    const shift = foot ? 0 : -0.65 * lateral;
    const sections = [
      [bottom, r, r, 0],
      [bearing - (foot ? 0.38 : 1.3), r, r, 0],
      [bearing - 0.2, foot ? 0.69 : s.w * 0.24, r * 1.12, shift * 0.67],
      [bearing, foot ? 0.69 : s.w * 0.24, r * 1.12, shift * 0.67],
    ];
    for (let j = 1; j < sections.length; j++) {
      const [a, w, d, k] = sections[j - 1],
        [b, u, v, m] = sections[j];
      for (let i = 0; i < 12; i++)
        shape.quad(
          ring(a, w, d, i, k),
          ring(b, u, v, i, m),
          ring(b, u, v, i + 1, m),
          ring(a, w, d, i + 1, k),
          tint,
          (b - a) / 4,
          0.13,
        );
    }
    const reach = foot ? 1.25 : s.w * 0.31;
    beam(
      g.trim,
      [x + f.dz * (shift - reach), bearing, z - f.dx * (shift - reach)],
      [x + f.dz * (shift + reach), bearing, z - f.dx * (shift + reach)],
      r * 2.4,
      foot ? 0.24 : 0.56,
      foot ? dark : "#a8a396",
    );
  }
}

function carriageway(s: Span, g: Geometry, f: Frame) {
  const { length, p, r, strip } = f,
    tunnel = s.kind === "tunnel";
  const lanes = s.w >= 12 ? 3 : 2;
  const deck = tunnel ? g.floor : g.asphalt,
    paint = tunnel ? g.interior : g.trim;
  const count = Math.ceil(length / 2);
  const tracks = [0.92, 0.77, 0.94, 0.77];
  const columns = lanes * tracks.length;
  for (let i = 0; i <= count; i++) {
    const d = (i * length) / count;
    for (let j = 0; j <= columns; j++) {
      const offset = (s.w * j) / columns - r;
      const [x, y, z] = p(d, offset);
      const grade = (p(d + 0.1, offset)[1] - y) * 10;
      const n = deck.pos.length / 3;
      deck.pos.push(x, y + 0.012, z);
      const inv = 1 / Math.hypot(grade, 1);
      deck.normal.push(-grade * f.dx * inv, inv, -grade * f.dz * inv);
      deck.uv.push(x / 6, z / 6);
      const shade = tracks[j % 4];
      deck.colors.push(shade, shade, shade, 1);
      if (i && j) {
        const a = n - columns - 2;
        deck.indices.push(a, n - 1, n, a, n, a + 1);
      }
    }
  }
  for (let j = 1; j < lanes; j++) {
    const lateral = (j * s.w) / lanes - r;
    const solid = !s.oneWay && j * 2 === lanes;
    const pattern = Math.max(1, Math.round(length / 8));
    for (let k = 0; k < pattern; k++) {
      const start = (k * length) / pattern;
      const stop = start + ((solid ? 1 : 0.42) * length) / pattern;
      for (let a = start; a < stop; a += 2)
        strip(
          paint,
          a,
          Math.min(a + 2, stop),
          lateral - 0.073,
          0.031,
          lateral + 0.073,
          0.031,
          solid ? "#f5b447" : ivory,
        );
    }
  }
  for (const side of sides) {
    const edge = r - (tunnel ? 0.69 : 0.56);
    for (let i = 0; i < count; i++) {
      if (openSide(s, (i + 0.5) / count, side)) continue;
      const a = (i * length) / count,
        b = ((i + 1) * length) / count;
      strip(
        paint,
        a,
        b,
        side * edge - 0.08,
        0.031,
        side * edge + 0.08,
        0.031,
        side === 1 && s.oneWay ? "#f0ba43" : ivory,
      );
    }
  }
}

function footbridge(s: Span, g: Geometry, f: Frame) {
  const { length, r, p, strip } = f;
  const stairs = s.name === "Steps" || !s.a || !s.b;
  const rail = g.trim;
  if (stairs) {
    // Keep the smooth walking grade within half a riser of every tread.
    const rise = p(length, 0)[1] - p(0, 0)[1];
    const n = Math.max(1, Math.round(Math.abs(rise) / 0.16));
    const step = rise / (2 * n);
    for (let i = 0; i < n; i++) {
      const a = (i * length) / n,
        b = ((i + 1) * length) / n;
      g.concrete.quad(
        p(a, -r, step),
        p(b, -r, -step),
        p(b, r, -step),
        p(a, r, step),
        "#dedacd",
        (b - a) / 4,
        r / 2,
        a / 4,
      );
      const lip = rise > 0 ? a : b,
        inset = Math.sign(rise) * Math.min(0.04, (b - a) * 0.24);
      const h = Math.abs(step) + 0.005,
        inner = h - (inset * rise) / length;
      const width = rise > 0 ? r : -r;
      rail.quad(
        p(lip, -width, h),
        p(lip + inset, -width, inner),
        p(lip + inset, width, inner),
        p(lip, width, h),
        "#cf9e57",
      );
      const high = Math.abs(step);
      rail.quad(
        p(lip, width, -high),
        p(lip, -width, -high),
        p(lip, -width, high),
        p(lip, width, high),
        "#d29b44",
      );
    }
  } else {
    strip(g.concrete, 0, length, -r, 0, r, 0, "#e5e2d9");
  }
  strip(g.concrete, 0, length, r, -0.23, -r, -0.23, "#b8b7ad");
  const n = Math.ceil(length / 2.7);
  for (const side of sides) {
    const edge = side * (r - 0.06);
    beam(rail, p(0, edge, -0.075), p(length, edge, -0.075), 0.16, 0.39, steel);
    for (const h of [0.45, 0.75, 1.08])
      beam(
        rail,
        p(0, edge, h),
        p(length, edge, h),
        0.07,
        0.07,
        h === 1.08 ? "#faac3d" : zinc,
      );
    if (!stairs)
      beam(rail, p(0, edge, 2.64), p(length, edge, 2.64), 0.19, 0.17, steel);
    for (let i = 0; i <= n; i++) {
      const a = (i * length) / n,
        b = ((i + 1) * length) / n;
      beam(
        rail,
        p(a, edge, 0.1),
        p(a, edge, stairs ? 1.1 : 2.64),
        0.11,
        0.11,
        steel,
      );
      if (stairs) continue;
      if (side > 0)
        beam(rail, p(a, -r, 2.68), p(a, r, 2.68), 0.16, 0.16, steel);
      if (i === n) continue;
      beam(
        rail,
        p(a, edge, i % 2 ? 2.6 : 0.1),
        p(b, edge, i % 2 ? 0.1 : 2.6),
        0.13,
        0.13,
        "#2a8085",
      );
      if (side > 0) {
        for (const j of sides) {
          const outer = j * (r + 0.18);
          g.glass.quad(
            p(j > 0 ? a : b, 0, 3),
            p(j > 0 ? b : a, 0, 3),
            p(j > 0 ? b : a, outer, 2.76),
            p(j > 0 ? a : b, outer, 2.76),
            "#56abac",
          );
        }
        beam(rail, p(a, 0, 2.66), p(a, 0, 2.98), 0.08, 0.08, steel);
        if (!(i % 2))
          beam(g.lights, p(a, -0.8, 2.57), p(a, 0.8, 2.57), 0.12, 0.05, ivory);
      }
    }
  }
}

function bridge(s: Span, g: Geometry, f: Frame) {
  const { length, p, r, strip } = f;
  const cut = trench(s);
  // The bottom flange is inset from both fasciae, leaving an overhang.
  const spans = Math.ceil(length / 4);
  const sadr = routeSign(s.name) === 0 && s.kind === "bridge";
  // Close exposed parapet ends at merges and approach mouths.
  function cap(d: number, side: number, direction: number) {
    const edge = side * r;
    const a = side === direction ? edge : edge - side * 0.15;
    const b = side === direction ? edge - side * 0.15 : edge;
    g.trim.quad(
      p(d, a, 0),
      p(d, b, 0),
      p(d, b, 0.93),
      p(d, a, 0.93),
      "#aea998",
    );
    const toe = edge - side * 0.32;
    const points: Point[] = [
      p(d, edge - side * 0.15, 0),
      p(d, toe, 0),
      p(d, toe, 0.19),
      p(d, edge - side * 0.15, 0.49),
    ];
    if (side !== direction) points.reverse();
    g.trim.quad(points[0], points[1], points[2], points[3], "#bcb7aa");
  }
  for (let i = 0; i < spans; i++) {
    const start = (i * length) / spans,
      end = ((i + 1) * length) / spans;
    if (!cut)
      strip(g.concrete, start, end, r * 0.7, -0.93, -r * 0.7, -0.93, "#898784");
    for (const side of sides) {
      const a = side > 0 ? start : end,
        b = side > 0 ? end : start;
      const edge = side * r;
      if (!cut) {
        strip(g.concrete, a, b, edge, 0.01, edge, -0.38, "#ded9ca");
        strip(g.concrete, a, b, edge, -0.38, edge * 0.78, -0.38, "#a4a197");
        strip(
          g.concrete,
          a,
          b,
          edge * 0.78,
          -0.38,
          edge * 0.7,
          -0.93,
          "#c4bfb2",
        );
      }
      if (openSide(s, (i + 0.5) / spans, side)) continue;
      if (i === 0 || openSide(s, (i - 0.5) / spans, side)) cap(start, side, 1);
      if (i === spans - 1 || openSide(s, (i + 1.5) / spans, side))
        cap(end, side, -1);
      // A battered concrete base with a recessed toe, amber reflectors
      // and a narrow cap. The walls of a trench continue up to street level.
      const toe = edge - side * 0.32,
        face = edge - side * 0.15;
      strip(g.concrete, a, b, toe, -0.035, toe, 0.19, "#999789");
      strip(g.concrete, a, b, toe, 0.19, face, 0.49, "#dfd8c2");
      strip(g.concrete, a, b, face, 0.49, face, 0.93, "#e8e1cf");
      strip(g.concrete, a, b, face, 0.93, edge, 0.93, ivory);
      strip(g.concrete, a, b, edge, 0.93, edge, 0.01, "#d3d0c6");
      if (!(i % 2)) {
        const middle = (a + b) / 2;
        strip(
          g.trim,
          middle - side * 0.13,
          middle + side * 0.13,
          face - side * 0.012,
          0.59,
          face - side * 0.012,
          0.72,
          "#f6ad29",
        );
      }
      if (cut) {
        const { covered } = panelLimits(s, (i + 0.5) / spans, side);
        function lip(d: number) {
          const [x, y, z] = p(d, edge);
          return Math.max(
            0.24,
            terrain.height(x, z) - y + (covered ? -0.04 : 0.27),
          );
        }
        const u = lip(a),
          v = lip(b);
        const cap = edge + side * 0.48;
        g.concrete.quad(
          p(a, edge, -0.2),
          p(b, edge, -0.2),
          p(b, edge, v),
          p(a, edge, u),
          "#c8c4bc",
          Math.abs(a - b) / 4,
          (u + v) / 8,
        );
        g.concrete.quad(
          p(a, edge, u),
          p(b, edge, v),
          p(b, cap, v),
          p(a, cap, u),
          ivory,
        );
        g.concrete.quad(
          p(a, cap, u),
          p(b, cap, v),
          p(b, cap, v - 0.7),
          p(a, cap, u - 0.7),
          "#b8b5ac",
        );
        if (covered) continue;
        beam(g.trim, p(a, edge, u), p(a, edge, u + 0.61), 0.1, 0.1, zinc);
        beam(
          g.trim,
          p(a, edge, u + 0.59),
          p(b, edge, v + 0.59),
          0.11,
          0.11,
          dark,
        );
      } else if (sadr && side === -1) {
        const j = edge - side * 0.09;
        strip(g.glass, a, b, j, 0.91, j, 1.98, i % 2 ? "#7aa9b4" : "#88b4be");
        beam(g.trim, p(a, j, 0.92), p(a, j, 2.02), 0.085, 0.085, dark);
        strip(
          g.trim,
          a,
          b,
          j - 0.035 * side,
          1.94,
          j - 0.035 * side,
          2.02,
          zinc,
        );
      }
    }
  }
}

function lamp(g: Geometry, f: Frame, d: number, side: number) {
  const { p, r } = f;
  const j = side * (r - 0.09);
  beam(g.trim, p(d, j, 0.83), p(d, j, 6.92), 0.145, 0.145, zinc);
  beam(g.trim, p(d, j, 6.88), p(d, j - side * 0.68, 7.78), 0.14, 0.14, zinc);
  beam(
    g.trim,
    p(d, j - side * 0.64, 7.76),
    p(d, j - side * 2.2, 8.04),
    0.115,
    0.115,
    zinc,
  );
  beam(
    g.trim,
    p(d, j - side * 1.99, 8.04),
    p(d, j - side * 3.09, 8.04),
    0.41,
    0.18,
    dark,
  );
  beam(
    g.lights,
    p(d, j - side * 2.04, 7.93),
    p(d, j - side * 3.04, 7.93),
    0.35,
    0.045,
    ivory,
  );
}

function gantry(s: Span, g: Geometry, f: Frame, d: number, id: number) {
  const { p, r } = f;
  for (const side of sides) {
    const edge = side * (r - 0.1);
    beam(g.trim, p(d, edge, 0.9), p(d, edge, 7.36), 0.24, 0.24, zinc);
    beam(g.trim, p(d, edge, 4.91), p(d, edge - side, 5.96), 0.14, 0.14, zinc);
    const h = 6.57 + 0.6 * side;
    beam(g.trim, p(d, -r, h), p(d, r, h), 0.24, 0.24, zinc);
  }
  const w = Math.min(3.88, r - 0.3),
    h = w / 4;
  beam(g.trim, p(d, -w, 6.57), p(d, w, 6.57), 0.34, 2 * h, dark);
  for (const side of sides) {
    if (s.oneWay && side !== Math.sign(s.oneWay)) continue;
    const face = d - 0.19 * side;
    g.signs.quad(
      p(face, w * side, 6.57 - h),
      p(face, -w * side, 6.57 - h),
      p(face, -w * side, 6.57 + h),
      p(face, w * side, 6.57 + h),
      "#ffffff",
      510 / 1024,
      126 / 1024,
      ((id % 2) * 512 + 1) / 1024,
      ((id >> 1) * 128 + 1) / 1024,
    );
  }
}

function arch(r: number, i: number) {
  const angle = (i * Math.PI) / 12;
  return [r * Math.cos(angle), 4.2 + 1.5 * Math.sin(angle)];
}

function portal(s: Span, g: Geometry, f: Frame, end: boolean) {
  const { length, p, r } = f;
  const d = end ? length : 0,
    side = end ? -1 : 1;
  const top = Math.max(6.05, -(end ? s.y1 : s.y0) + 0.58);
  const face = d - side * 0.21;
  // A stone collar closes the space between the arched lining and ground.
  for (let i = 0; i < 12; i++) {
    const [a, y] = arch(r, i),
      [b, h] = arch(r, i + 1);
    const x = side * a,
      z = side * b;
    g.concrete.quad(
      p(face, x, y),
      p(face, z, h),
      p(face, z, top),
      p(face, x, top),
      "#ece6d6",
      Math.abs(x - z) / 4,
      (top - y) / 4,
    );
    g.concrete.quad(
      p(face, x, y),
      p(d, x, y),
      p(d, z, h),
      p(face, z, h),
      "#797872",
    );
    g.trim.quad(
      p(face - side * 0.012, x, y),
      p(face - side * 0.012, z, h),
      p(face - side * 0.012, z, h + 0.19),
      p(face - side * 0.012, x, y + 0.19),
      i % 2 ? "#daa139" : dark,
    );
  }
  for (const sign of sides) {
    const x = sign * r;
    beam(g.concrete, p(d, x, 0), p(d, x, top), 0.68, 0.68, "#d0c8b2");
  }
  beam(g.trim, p(d, -r - 0.43, top), p(d, r + 0.43, top), 0.76, 0.2, "#89877e");
  if (s.oneWay && Math.sign(s.oneWay) !== side) return;
  const id = routeSign(s.name);
  if (id >= 0 && top >= 6.95) {
    const w = Math.min(3.25, r - 0.4, 2 * (top - 6.03)),
      y = top - 0.2;
    const n = face - side * 0.05;
    g.signs.quad(
      p(n, side * w, y - w / 2),
      p(n, -side * w, y - w / 2),
      p(n, -side * w, y),
      p(n, side * w, y),
      "#ffffff",
      510 / 1024,
      126 / 1024,
      ((id % 2) * 512 + 1) / 1024,
      ((id >> 1) * 128 + 1) / 1024,
    );
  }
  const lanes = s.w >= 12 ? 3 : 2;
  for (let lane = 0; lane < lanes; lane++) {
    const x = ((lane + 0.5) * s.w) / lanes - r;
    beam(g.interior, p(d, x, 4.69), p(d, x, 5.71), 0.12, 0.12, zinc);
    beam(
      g.interior,
      p(d, x - 0.44, 4.67),
      p(d, x + 0.44, 4.67),
      0.19,
      0.86,
      "#10171d",
    );
    const u = d - side * 0.16;
    beam(g.lights, p(u, x, 4.39), p(u, x, 4.94), 0.095, 0.095, "#36ff8e");
    for (const sign of sides)
      beam(
        g.lights,
        p(u, x, 4.39),
        p(u, x + sign * 0.235, 4.64),
        0.09,
        0.09,
        "#36ff8e",
      );
  }
}

function jetFan(g: Geometry, f: Frame, d: number) {
  const { p } = f;
  for (const offset of [-0.76, 0.76]) {
    function ring(u: number, j: number, radius: number) {
      const angle = (j * Math.PI) / 6;
      return p(
        u,
        offset + Math.cos(angle) * radius,
        4.82 + Math.sin(angle) * radius,
      );
    }
    for (let i = 0; i < 12; i++) {
      g.interior.quad(
        ring(d - 1.4, i, 0.43),
        ring(d - 1.4, i + 1, 0.43),
        ring(d + 1.4, i + 1, 0.43),
        ring(d + 1.4, i, 0.43),
        i > 6 ? "#636b70" : "#909ba2",
      );
      for (const side of sides) {
        const u = d + side * 1.4;
        g.interior.quad(
          ring(u, i, 0.43),
          ring(u, i + side, 0.43),
          ring(u, i + side, 0.36),
          ring(u, i, 0.36),
          "#c1c1b9",
        );
        g.interior.quad(
          ring(u, i, 0.36),
          ring(u, i + side, 0.36),
          ring(u, i + side, 0),
          ring(u, i, 0),
          i % 2 ? "#161a1c" : "#42474b",
        );
      }
    }
    for (const sign of sides) {
      const u = d + sign * 0.84;
      beam(
        g.interior,
        p(u, offset, 5.22),
        p(u, offset, 5.68),
        0.19,
        0.18,
        zinc,
      );
    }
  }
}

// Cut an opening only where another bore actually covers the wall. The
// collision margin is too generous here: clipping to the full collision
// section would show sky through the sides of the tunnel on short bends.
function tunnelWalls(s: Span, f: Frame, side: number) {
  const a = f.p(0, side * f.r),
    b = f.p(f.length, side * f.r);
  let walls = [[0, f.length]];
  for (const other of spansNear(
    (a[0] + b[0]) / 2,
    (a[2] + b[2]) / 2,
    f.length / 2 + 12,
  )) {
    if (other === s || other.kind !== "tunnel") continue;
    const { p, r, length } = frame(other);
    const corners = [p(0, -r), p(0, r), p(length, r), p(length, -r)];
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 4; i++) {
      const [x, , z] = corners[i],
        [u, , v] = corners[(i + 1) % 4];
      const distance = (q: Point) =>
        (u - x) * (q[2] - z) - (v - z) * (q[0] - x);
      const start = distance(a),
        end = distance(b);
      if (start < 0 && end < 0) {
        hi = 0;
        break;
      }
      if (start < 0) lo = Math.max(lo, start / (start - end));
      if (end < 0) hi = Math.min(hi, start / (start - end));
    }
    if (hi - lo < 0.0001 || !openSide(s, (lo + hi) / 2, side)) continue;
    // A small overlap seals the join despite single-precision uploads.
    const from = lo * f.length + 0.015,
      to = hi * f.length - 0.015;
    if (from >= to) continue;
    walls = walls.flatMap(([x, y]) => {
      if (y <= from || x >= to) return [[x, y]];
      const rest = [];
      if (x < from) rest.push([x, from]);
      if (y > to) rest.push([to, y]);
      return rest;
    });
  }
  // Adjacent bores can trim a wall from both ends. Drop the tiny residual
  // overlap so it cannot leave a sliver standing in the carriageway.
  return walls.filter(([lo, hi]) => hi - lo > 0.04);
}

function tunnel(s: Span, g: Geometry, f: Frame) {
  const { p, length, r, strip } = f;
  const bays = Math.max(1, Math.round(length / 7));
  if (f.start.portal) portal(s, g, f, false);
  if (f.end.portal) portal(s, g, f, true);
  for (const side of sides) {
    const a = side > 0 ? 0 : length,
      b = side > 0 ? length : 0;
    const x = side * r;
    const curb = x - 0.43 * side,
      j = x - 0.72 * side;
    const walls = tunnelWalls(s, f, side);
    for (const [lo, hi] of walls) {
      const u = side > 0 ? lo : hi,
        v = side > 0 ? hi : lo;
      g.tunnel.quad(
        p(u, x),
        p(v, x),
        p(v, x, 4.2),
        p(u, x, 4.2),
        "#ffffff",
        (bays * (hi - lo)) / length,
        0.494,
        (bays * Math.abs(u - a)) / length,
        0.503,
      );
      strip(g.interior, u, v, curb, 0, curb, 0.19, "#9b9e93");
      strip(g.interior, u, v, curb, 0.19, x, 0.19, "#757770");
      strip(
        g.interior,
        u,
        v,
        j + side * 0.24,
        4.41,
        j - side * 0.22,
        4.41,
        dark,
      );
      strip(
        g.interior,
        u,
        v,
        j - side * 0.22,
        4.41,
        j - side * 0.22,
        4.57,
        zinc,
      );
    }
    // Cover small differences in floor and roof height at underground forks.
    strip(g.interior, a, b, x, -2.5, x, 0, dark);
    strip(g.interior, a, b, x, 4.2, x, 6.8, dark);
    for (let i = 0; i < 6; i++) {
      const [u, y] = arch(x, i),
        [v, h] = arch(x, i + 1);
      g.tunnel.quad(
        p(a, u, y),
        p(b, u, y),
        p(b, v, h),
        p(a, v, h),
        "#ffffff",
        bays,
        0.49 / 6,
        0,
        0.495 - ((i + 1) * 0.49) / 6,
      );
    }
    for (let n = 0; n < bays; n++) {
      const d = ((n + 0.5) * length) / bays;
      const bay = walls.find(([lo, hi]) => lo <= d && d <= hi);
      if (!bay) continue;
      const h = Math.min(1.55, (0.28 * length) / bays, d - bay[0], bay[1] - d);
      strip(
        g.lights,
        d - side * h,
        d + side * h,
        j + side * 0.16,
        4.4,
        j - side * 0.16,
        4.4,
        "#fff1cf",
      );
      strip(
        g.lights,
        d - 0.16 * side,
        d + 0.16 * side,
        curb - 0.01 * side,
        0.045,
        curb - 0.01 * side,
        0.14,
        "#f9ad29",
      );
    }
    f.repeat(58, (d) => {
      if (!walls.some(([lo, hi]) => lo + 0.42 < d && d < hi - 0.42)) return;
      beam(
        g.interior,
        p(d - 0.42, x - side * 0.12, 1.08),
        p(d + 0.42, x - side * 0.12, 1.08),
        0.25,
        1.44,
        "#a73423",
      );
      beam(
        g.lights,
        p(d - 0.4, x - side * 0.12, 1.94),
        p(d + 0.4, x - side * 0.12, 1.94),
        0.25,
        0.26,
        "#42c391",
      );
    });
  }
  f.repeat(110, (d) => jetFan(g, f, d));
}

function addSpan(s: Span, g: Geometry) {
  const f = frame(s);
  if (s.name === "Tabiat Bridge") return tabiat(s, g, f);
  supports(s, g, f);
  if (s.kind === "foot") return footbridge(s, g, f);
  carriageway(s, g, f);
  if (s.kind === "tunnel") return tunnel(s, g, f);
  bridge(s, g, f);
  const id = routeSign(s.name);
  if (id >= 0 && s.kind === "bridge" && s.w >= 10)
    f.repeat(230, (d) => {
      if (!sides.some((side) => openSide(s, d / f.length, side)))
        gantry(s, g, f, d, id);
    });
  f.repeat(34, (d, n) => {
    const side = s.oneWay || !(n % 2) ? -1 : 1;
    const t = d / f.length;
    if (
      !openSide(s, t, side) &&
      !(trench(s) && panelLimits(s, t, side).covered)
    )
      lamp(g, f, d, side);
  });
}

// One material set for the entire stream. Tile ownership, visibility and
// disposal stay with the streets scheduler. Keep lamps on their own unlit
// pass and shade the tunnel independently of the time of day above it.
export function structureMeshes(
  asphalt: PBRMaterial,
  trim: PBRMaterial,
  reflect: WeakSet<Mesh>,
) {
  const concrete = mapped("cracked_concrete_02", "#ddeeff");
  concrete.albedoTexture!.level = 2.15;
  beamTarget(concrete);
  const glass = blend(surface("sound screens", "#ffffff", undefined, 0.23));
  glass.alpha = 0.51;
  glass.backFaceCulling = false;
  const signs = surface("expressway signs", "#ffffff", roadSigns());
  const lights = surface("structure lights");
  lights.emissiveColor.set(0.07, 0.075, 0.055);
  const tunnel = surface("tunnel lining", "#ffffff", tunnelLining());
  const interior = surface("tunnel fixtures");
  const floor = surface("tunnel asphalt");
  floor.albedoTexture = asphalt.albedoTexture;
  beamTarget(floor);
  beamTarget(tunnel);
  for (const m of [signs, lights, tunnel, interior, floor]) m.unlit = true;
  const materials = {
    asphalt,
    concrete,
    trim,
    glass,
    signs,
    lights,
    tunnel,
    floor,
    interior,
  };
  return function* build(spans: Span[], meshes: Mesh[]) {
    const g = geometry();
    for (const s of spans) {
      yield;
      addSpan(s, g);
    }
    for (const key of Object.keys(g) as (keyof Geometry)[]) {
      if (!g[key].indices.length) continue;
      yield;
      const material = materials[key];
      const mesh = g[key].mesh(
        material,
        key === "concrete" || key === "trim" || key === "asphalt",
        !material.unlit,
        "structure " + key,
      );
      if (
        key === "concrete" ||
        key === "asphalt" ||
        key === "tunnel" ||
        key === "floor"
      )
        reflect.add(mesh);
      mesh.isVisible = false;
      meshes.push(mesh);
    }
  };
}
