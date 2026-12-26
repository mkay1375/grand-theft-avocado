import type { Thing } from "./city";

// Each district has a row in its own WebP sheet. The first ten trades
// appear across Tehran. The last five respond to the local street mix.
const everyday = [
  "market",
  "bakery",
  "pharmacy",
  "florist",
  "cafe",
  "produce",
  "property",
  "juice",
  "kitchen",
  "mobile",
];
const local = [
  "jeweller pastry boutique nuts carpet", // 1 Tajrish
  "boutique jeweller books pastry cafe",
  "books jeweller boutique perfume pastry",
  "hardware tyre nuts books pastry",
  "books boutique pastry perfume cafe",
  "books print books cafe print", // 6 Enghelab
  "print books hardware perfume boutique",
  "pastry tyre boutique hardware perfume",
  "tyre hardware mobile print pastry",
  "boutique hardware pastry nuts books",
  "books print mobile tyre boutique",
  "carpet nuts jeweller carpet perfume", // 12 Bazaar
  "boutique books perfume pastry nuts",
  "nuts hardware tyre pastry books",
  "hardware tyre nuts carpet pastry",
  "tyre print boutique nuts hardware",
  "hardware boutique books nuts carpet",
  "tyre hardware mobile carpet nuts",
  "hardware nuts tyre carpet books",
  "carpet nuts jeweller perfume pastry",
  "tyre hardware print mobile nuts",
  "cafe pastry boutique books perfume", // 22 Chitgar
];
export const shopMix = local.map((row) => [...everyday, ...row.split(" ")]);

// Share a garage and entrance on residential sides. Salt by lot coordinates
// rather than shape so buildings with identical storey counts don't repeat.
const residential = [
  33, 45, 38, 44, 47, 18, 29, 39, 35, 28, 21, 10, 35, 42, 38, 36, 35, 43, 42,
  28, 42, 52,
];
export function storefrontSlot(
  x: number,
  z: number,
  district: number,
  variant: number,
  side: number,
  right: boolean,
) {
  let hash =
    Math.imul(Math.round(x * 10), 0x6ab7c8f3) ^
    Math.imul(Math.round(z * 10), 0x4c957f2d) ^
    Math.imul(variant + side, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x7feb352d);
  const seed = (hash ^ (hash >>> 16)) >>> 0;
  if (seed % 100 < residential[district - 1])
    return right ? 15 : 16 + ((seed >>> 8) % 2);
  const slot = (seed >>> 8) % 15;
  return right ? (slot + 1 + ((seed >>> 20) % 14)) % 15 : slot;
}

// A footprint and its proxy must resolve to the same shop slots even when
// dialogue or the radar queries the original lot before it is ever drawn.
const fronts = new WeakMap<Thing, Thing | undefined>();
export function isPolygonFront(o: Thing) {
  return fronts.get(o) === o;
}
export function mappedFront(o: Thing): Thing | undefined {
  if (o.mapId === undefined && !o.footprint) return o;
  if (o.w < 3 || o.h < 3) return;
  if (fronts.has(o)) return fronts.get(o);
  if (!o.footprint) return o.d >= 8 ? o : undefined;
  // The positive-winding outer ring has its exterior normal to the right.
  // Score broad faces looking along local +X, penalising recessed edges
  // so an interior return on a stepped building cannot win on length alone.
  const ring = o.footprint[0];
  const c = Math.cos(o.a),
    s = Math.sin(o.a);
  let best = -Infinity,
    front: Thing | undefined;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length];
    const length = Math.hypot(u - x, v - z);
    if (length < 5) continue;
    const nx = (v - z) / length,
      nz = (x - u) / length;
    const facing = nx * c - nz * s;
    if (facing < 0.6) continue;
    const mx = (x + u) / 2,
      mz = (z + v) / 2;
    const setback = o.w / 2 - ((mx - o.x) * c - (mz - o.z) * s);
    if (setback > o.w / 2) continue;
    const score = Math.min(20, length) * facing - 2 * setback;
    if (score <= best) continue;
    best = score;
    front = {
      ...o,
      footprint: undefined,
      get hp() {
        return o.hp;
      },
      x: mx - 8 * nx,
      z: mz - 8 * nz,
      a: Math.atan2(-nz, nx),
      w: 16,
      d: Math.min(20, length),
    };
  }
  if (front) fronts.set(front, front);
  fronts.set(o, front);
  return front;
}

// Use lobby and shutter panels on non-retail premises. A building name
// never changes a slot or turns an existing repair bay into another shop.
function mappedSlot(lot: Thing, right: boolean, slot: number) {
  // Keep a juice stand within walking distance of the starting car on
  // the unlabelled Shariati frontage. Respect any future survey tags.
  if (!lot.use && !lot.placeName && lot.mapId === 1_406_602_214_400)
    return right ? 7 : 5;
  switch (lot.use) {
    case "public":
    case "religious":
      return right ? 17 : 16;
    case "home":
    case "industrial":
      return right ? 15 : 16;
    case "commercial":
      return slot >= 16 ? 0 : slot;
    default:
      return slot;
  }
}

// Give the mapped name to the matching shop or an ordinary storefront.
// Keep an unrelated name off the pharmacy, juice and tyre signs where possible.
export const serviceTitles: Partial<Record<string, string>> = {
  pharmacy: "داروخانه",
  juice: "آبمیوه",
  tyre: "آپاراتی",
};

// Both the scene and the radar use the same doors, including the rotated
// façades of lots outside the original northern street grid.
export function storefronts(
  original: Thing,
  district: number,
  variant: number,
  visit: (
    x: number,
    z: number,
    a: number,
    side: number,
    slot: number,
    named: boolean,
  ) => void,
) {
  const lot = mappedFront(original);
  if (!lot) return;
  const polygon = isPolygonFront(lot);
  const mapped = lot.mapId !== undefined || polygon;
  const single = polygon && lot.d < 10;
  for (let side = mapped ? 1 : -1; side <= 1; side += 2) {
    const a = lot.a + (side * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    let first = storefrontSlot(lot.x, lot.z, district, variant, side, false);
    let second = storefrontSlot(lot.x, lot.z, district, variant, side, true);
    if (mapped) {
      first = mappedSlot(lot, false, first);
      second = mappedSlot(lot, true, second);
    }
    let nameOnRight = false;
    if (lot.placeName && !single && second < 15) {
      const row = shopMix[district - 1];
      const leftTitle = serviceTitles[row[first]],
        rightTitle = serviceTitles[row[second]];
      nameOnRight = rightTitle
        ? lot.placeName.includes(rightTitle)
        : !!leftTitle && !lot.placeName.includes(leftTitle);
    }
    for (const right of [false, true]) {
      const x = single ? 0 : ((right ? 1 : -1) * lot.d) / 4,
        z = lot.w / 2;
      visit(
        lot.x + x * c + z * s,
        lot.z - x * s + z * c,
        a,
        side,
        right ? second : first,
        !!lot.placeName && right === nameOnRight,
      );
      if (single) break;
    }
  }
}
