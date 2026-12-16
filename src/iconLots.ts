import type { Thing } from "./city";

// Rounded centres of existing game lots. These are scaled interpretations of
// Tehran landmarks and fictional neighbourhood venues by local squares. Keep
// the original footprints so colliders and saved destruction IDs still match.
// [x, z, sign, silhouette, height, accent, municipal district, face local X]
export const iconLots = [
  [-972, -783, "سعدآباد", "palace", 13, "#fff1c8", 1, true],
  [3487, -836, "نیاوران", "terrace", 14, "#d1c092", 1],
  [-700, -1698, "دربند", "gate", 12, "#b9794e", 1, true],
  [-5214, 6567, "برج میلاد", "milad", 105, "#dec99c", 2],
  [-6520, 4371, "مرکز خرید غرب", "mall", 26, "#b9d1c8", 2, true],
  [-2120, 5220, "برج ونک", "tower", 50, "#88bad2", 3],
  [-1965, 3347, "پردیس ملت", "cinema", 15, "#5ba1a4", 3],
  [3817, 4137, "هروی", "mall", 21, "#d49750", 4, true],
  [5705, 6890, "علم و صنعت", "campus", 15, "#dac69d", 4],
  [-11191, 10236, "اکباتان", "terrace", 32, "#b6b0a7", 5, true],
  [-12941, 4714, "شهران", "tower", 40, "#eba476", 5, true],
  [-3459, 11509, "دانشگاه تهران", "campus", 10, "#f7efe0", 6],
  [-1335, 11429, "فردوسی", "clock", 19, "#e8c7a6", 6],
  [-3946, 10418, "موزه فرش", "loom", 12, "#eee4c5", 6],
  [-968, 7837, "مصلای تهران", "shrine", 37, "#45b3c9", 7],
  [-167, 9624, "بهار شیراز", "palace", 14, "#dfb284", 7],
  [5335, 8484, "سینما نارمک", "cinema", 12, "#9f3f39", 8],
  [8272, 8718, "تهرانپارس", "mall", 18, "#88acac", 8],
  [-8691, 11752, "برج آزادی", "azadi", 22, "#faf5e9", 9],
  [-10129, 12431, "مهرآباد", "terminal", 20, "#c1d9e8", 9],
  [-6046, 13320, "تماشاخانه کارون", "theatre", 13, "#ab6a57", 10],
  [-5044, 12053, "جمهوری", "arcade", 11, "#efc985", 10],
  [-2633, 11618, "تئاتر شهر", "theatre", 16, "#d7aa77", 11],
  [-2958, 13773, "منیریه", "gate", 15, "#a87652", 11],
  [-1440, 13880, "کاخ گلستان", "palace", 18, "#eca95a", 12],
  [-1763, 13078, "موزه ایران باستان", "museum", 14, "#c47954", 12],
  [-1501, 14420, "بازار بزرگ", "arcade", 14, "#d69b60", 12],
  [7542, 9131, "دماوند", "campus", 17, "#c38165", 13],
  [4687, 11876, "گالری نیروی هوایی", "loom", 11, "#a4ced1", 13],
  [1375, 13936, "شکوفه", "gate", 12, "#d29149", 14, true],
  [4171, 14489, "بازار نبرد", "arcade", 10, "#c88c54", 14],
  [2564, 16301, "خاوران", "theatre", 14, "#e4b98e", 15],
  [2041, 18144, "ارغوان", "cinema", 12, "#b87890", 15],
  [-3248, 16233, "راه آهن", "station", 16, "#e1ca9f", 16],
  [-2973, 18554, "بازار دوم", "arcade", 9, "#d6905e", 16],
  [-7146, 15622, "امامزاده حسن", "shrine", 22, "#228c9f", 17],
  [-7119, 17162, "بهاران", "palace", 10, "#ce9965", 17],
  [-11746, 15983, "آهن شادآباد", "factory", 14, "#a46942", 18],
  [-13164, 17173, "ایثار", "clock", 16, "#deb779", 18],
  [-4919, 19021, "میدان ساعت", "clock", 23, "#d29158", 19],
  [-4356, 20153, "بازار گلها", "loom", 10, "#c3d7b6", 19],
  [1067, 22663, "برج طغرل", "toghrol", 20, "#c79064", 20],
  [14, 24376, "شاه عبدالعظیم", "shrine", 25, "#ecc243", 20],
  [-22229, 9945, "ایران خودرو", "factory", 17, "#7da1bb", 21],
  [-16126, 12975, "تهرانسر", "station", 13, "#d1c4a4", 21],
  [-13872, 8611, "ورزشگاه آزادی", "stadium", 13, "#d8c8a9", 22],
  [-21631, 5836, "ایران مال", "mall", 30, "#e9dfbc", 22],
  [-20221, 5668, "دریاچه", "tower", 54, "#56a3bd", 22],
] as const;
export type IconLot = (typeof iconLots)[number];

// Metre coordinates stay inside ±32 km. A unique numeric key avoids building
// temporary strings on every visibility update.
const key = (x: number, z: number) => Math.round(x) * 65536 + Math.round(z);
const sites = new Map(iconLots.map((lot) => [key(lot[0], lot[1]), lot]));
export function iconAt(o: Thing) {
  return o.kind === "building" ? sites.get(key(o.x, o.z)) : undefined;
}
export function iconHeight(o: Thing): number | undefined {
  return iconAt(o)?.[4];
}
