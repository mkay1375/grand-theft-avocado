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

// Both the scene and the radar use the same doors, including the rotated
// façades of lots outside the original northern street grid.
export function storefronts(
  lot: Thing,
  district: number,
  variant: number,
  visit: (x: number, z: number, a: number, side: number, slot: number) => void,
) {
  for (const side of [-1, 1]) {
    const a = lot.a + (side * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    for (const right of [false, true]) {
      const x = ((right ? 1 : -1) * lot.d) / 4,
        z = lot.w / 2;
      visit(
        lot.x + x * c + z * s,
        lot.z - x * s + z * c,
        a,
        side,
        storefrontSlot(lot.x, lot.z, district, variant, side, right),
      );
    }
  }
}
