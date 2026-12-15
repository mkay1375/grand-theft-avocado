import type { Road, Thing } from "./city";
import { random } from "./art";

// Oriented footprints in local metres. The cheap axis-aligned test rejects
// most pairs before testing both local axes of each rectangle.
function footprint(x: number, z: number, a: number, w: number, d: number) {
  const c = Math.cos(a),
    s = Math.sin(a);
  const rx = Math.abs(c) * w + Math.abs(s) * d;
  const rz = Math.abs(s) * w + Math.abs(c) * d;
  return { x, z, c, s, w, d, rx, rz };
}
type Box = ReturnType<typeof footprint>;
function overlaps(a: Box, b: Box) {
  const x = a.x - b.x,
    z = a.z - b.z;
  if (Math.abs(x) > a.rx + b.rx || Math.abs(z) > a.rz + b.rz) return false;
  const c = Math.abs(a.c * b.c + a.s * b.s);
  const s = Math.abs(a.s * b.c - a.c * b.s);
  return (
    Math.abs(x * a.c - z * a.s) < a.w + b.w * c + b.d * s &&
    Math.abs(x * a.s + z * a.c) < a.d + b.w * s + b.d * c &&
    Math.abs(x * b.c - z * b.s) < b.w + a.w * c + a.d * s &&
    Math.abs(x * b.s + z * b.c) < b.d + a.w * s + a.d * c
  );
}

export function generateBlock(
  i: number,
  j: number,
  roads: Road[],
  original: Thing[],
  height: (x: number, z: number) => number,
  inPark: (x: number, z: number) => boolean,
): Thing[] {
  const left = i * 200,
    top = j * 200;
  if (left >= -1710 && left + 200 <= 900 && top >= -990 && top + 200 <= 1550)
    return [];
  const rand = random(Math.imul(i * 1000 + j, 0x9e3779b1) ^ 347);
  const items: Thing[] = [];
  // Destroyed scenery still reserves its lot, so reloading a block cannot
  // reorder its damage IDs or insert another building on the same site.
  const occupied = original.map((o) =>
    footprint(o.x, o.z, o.a, o.w / 2 + 1, o.d / 2 + 1),
  );
  function fits(b: Box) {
    const x0 = b.x - b.rx,
      x1 = b.x + b.rx,
      z0 = b.z - b.rz,
      z1 = b.z + b.rz;
    if (x0 < left || x1 > left + 200 || z0 < top || z1 > top + 200)
      return false;
    if (x0 <= 900 && x1 >= -1710 && z0 <= 1550 && z1 >= -990) return false;
    for (const other of occupied) if (overlaps(b, other)) return false;
    return true;
  }

  function building(x: number, z: number, a: number) {
    const w = 13 + rand() * 3,
      d = 13 + rand() * 4;
    const b = footprint(x, z, a, w / 2 + 1.1, d / 2 + 1.1);
    if (!fits(b)) return;
    const y = height(x, z);
    // Sample the corners, edges and centre before placing a level shop floor.
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const X = x + u * b.w * b.c + v * b.d * b.s,
          Z = z - u * b.w * b.s + v * b.d * b.c;
        if (inPark(X, Z) || Math.abs(height(X, Z) - y) > 2.25) return;
      }
    occupied.push(b);
    const h = 12 + Math.floor(rand() * 6) * 3.2 + (rand() < 0.03 ? 24 : 0);
    items.push({
      kind: "building",
      x,
      y,
      z,
      a,
      w,
      d,
      h,
      hp: 280,
      style: Math.floor(rand() * 4),
      drop: 0,
    });
  }
  function plant(x: number, z: number, a: number, lampSide = 0, plane = false) {
    const b = footprint(x, z, 0, 1.5, 1.5);
    if (!fits(b)) return;
    occupied.push(b);
    items.push({
      x,
      y: height(x, z),
      z,
      a,
      w: 0.5,
      d: 0.5,
      kind: lampSide ? "lamp" : "tree",
      h: lampSide ? 9 : 10 + rand() * 6,
      hp: lampSide ? 20 : 28,
      style: lampSide || (plane ? 2 : Math.floor(rand() * 3)),
      drop: 0,
    });
  }

  // Reserve every intersecting road first, including the padded ends of the
  // asphalt. Give expressways and narrow one-way links a wider shoulder.
  const streets = roads.map(([x, z, u, v, w, name, oneWay]) => {
    const angle = Math.atan2(u - x, v - z),
      length = Math.hypot(u - x, v - z);
    const highway =
      (w === 7 && oneWay) || /expressway|highway|بزرگراه/i.test(name);
    const verge = w / 2 + (highway ? 3.5 : 1);
    const b = footprint(
      (x + u) / 2,
      (z + v) / 2,
      angle,
      verge,
      length / 2 + 0.335 * w + verge - w / 2,
    );
    occupied.push(b);
    return { x, z, w, length, name, verge, angle, c: b.c, s: b.s };
  });
  // Main roads get first choice of frontage. Sort by location for stable
  // results even when neighbouring street tiles are loaded in a different order.
  streets.sort(
    (a, b) =>
      b.w - a.w ||
      a.x - b.x ||
      a.z - b.z ||
      a.angle - b.angle ||
      a.length - b.length,
  );
  for (const { x, z, w, length, name, verge, angle, c, s } of streets) {
    if (length < 4) continue;
    for (const side of [-1, 1]) {
      if (w >= 10) {
        const offset = side * (verge + 2.2);
        for (let t = 4; t < length; t += 13) {
          const lamp = rand() < 0.25;
          plant(
            x + t * s + offset * c,
            z + t * c - offset * s,
            angle,
            lamp ? side : 0,
            name === "Valiasr Street",
          );
        }
      }
      // Face the storefront towards the street and add a second row of
      // buildings behind it where there is room inside a larger city block.
      for (let t = 7; t < length; t += 18) {
        const a = angle - (side * Math.PI) / 2;
        const offset = side * (verge + 14);
        building(x + t * s + offset * c, z + t * c - offset * s, a);
        const inner = side * (verge + 33 + rand() * 7);
        building(x + t * s + inner * c, z + t * c - inner * s, a);
      }
    }
  }
  // Jitter tree positions in parks and leave scattered trees on open slopes.
  for (let x = left; x < left + 200; x += 20)
    for (let z = top; z < top + 200; z += 20) {
      const u = x + 2 + rand() * 16,
        v = z + 2 + rand() * 16;
      if (rand() < (inPark(u, v) ? 0.72 : 0.065)) plant(u, v, rand() * Math.PI);
    }
  return items;
}
