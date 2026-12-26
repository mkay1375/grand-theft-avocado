import type { Thing } from "./city";

// Metres east/south in tools/osm.mjs. The angle in degrees rotates the
// model's width from east towards north. OSM references identify the site,
// or the representative wing, hall or dome of a large complex. Dimensions
// are simplified for clearance on the game's wider streets. The district
// venues without a named counterpart use nearby mapped buildings (OSM ways
// or Overture / Microsoft footprint IDs) and keep their fictional signs.
//
// [x, z, sign, model, height, accent, district, stable ID, width, depth, angle]
// prettier-ignore
export const iconLots = [
  [-891, -951, "سعدآباد", "palace", 14, "#fff1c8", 1, 1, 46, 43, 70.5], // w375114161
  [3544, -754, "نیاوران", "terrace", 15, "#d1c092", 1, 2, 50, 72, -12.8], // w330356348
  [-776, -1648, "دربند", "gate", 12, "#b9794e", 1, 3, 13, 9, -18.6], // n3335925800
  [-5297, 6693, "برج میلاد", "milad", 435, "#dec99c", 2, 4, 68, 68, -26.7], // w531217189
  [-6506, 4460, "مرکز خرید غرب", "mall", 26, "#b9d1c8", 2, 5, 31, 27, 18.8], // cfd05c9e-5e4b-462f-9317-aad76fd600cf
  [-2106, 5225, "برج ونک", "tower", 50, "#88bad2", 3, 6, 18, 12, -82.1], // w828131295
  [-2390, 3162, "پردیس ملت", "cinema", 30, "#5ba1a4", 3, 7, 116, 32, -54.6], // w39962666
  [4061, 4257, "هروی", "mall", 21, "#d49750", 4, 8, 54, 21, 63.6], // w1092327001
  [6171, 6868, "علم و صنعت", "campus", 18, "#dac69d", 4, 9, 62, 60, -6.6], // w175701236
  [-11100, 10242, "اکباتان", "terrace", 50, "#b6b0a7", 5, 10, 46, 20, 2.3], // w210371116
  [-12947, 4789, "شهران", "tower", 40, "#eba476", 5, 11, 16, 13, -1.7], // fcebac58-266c-4e38-9bad-424436864c3f
  [-3311, 11380, "دانشگاه تهران", "campus", 10, "#f7efe0", 6, 12, 37, 32, 19.5], // w281565611
  [-1309, 11434, "فردوسی", "clock", 19, "#e8c7a6", 6, 13, 28, 18, 1.0], // w1593719653
  [-3887, 10086, "موزه فرش", "loom", 12, "#eee4c5", 6, 14, 74, 56, 23.5], // w566391422
  [-924, 7974, "مصلای تهران", "shrine", 88, "#45b3c9", 7, 15, 78, 78, 141.6], // w428606243
  [-161, 9626, "بهار شیراز", "palace", 14, "#dfb284", 7, 16, 13, 10, -88.2], // ea9c5554-9675-4e66-9a32-fead698e2900
  [5281, 8482, "سینما نارمک", "cinema", 12, "#9f3f39", 8, 17, 31, 17, 82.2], // 3497ce6c-2a1f-4f5c-82fb-8509e513e2d1
  [8287, 8716, "تهرانپارس", "mall", 18, "#88acac", 8, 18, 43, 33, -11.7], // 7d6ae069-44f3-4f5a-82ea-cb6bbc674f78
  [-8654, 11684, "برج آزادی", "azadi", 45, "#faf5e9", 9, 19, 68, 40, -88.1], // w1570941306
  [-10203, 12578, "مهرآباد", "terminal", 20, "#c1d9e8", 9, 20, 124, 84, -57], // w208970304
  [-6059, 13331, "تماشاخانه کارون", "theatre", 13, "#ab6a57", 10, 21, 13, 10, 0.8], // 03ddf60d-1f83-4f7e-90e3-28381d7300a0
  [-5079, 12000, "جمهوری", "arcade", 11, "#efc985", 10, 22, 27, 23, 3.4], // 5f7d0628-88b8-45d2-bfad-44f31de3169f
  [-2561, 11639, "تئاتر شهر", "theatre", 18, "#d7aa77", 11, 23, 54, 54, 3.5], // w118574379
  [-2989, 13835, "منیریه", "gate", 15, "#a87652", 11, 24, 13, 10, 88.1], // 3e1c9287-03ee-42c3-b864-15ed84182b8f
  [-1208, 13826, "کاخ گلستان", "palace", 18, "#eca95a", 12, 25, 126, 24, 2.2], // w312398800
  [-1749, 13085, "موزه ایران باستان", "museum", 14, "#c47954", 12, 26, 41, 100, -0.5], // w136750452
  [-975, 14798, "بازار بزرگ", "arcade", 14, "#d69b60", 12, 27, 32, 25, -7.7], // n6166996485
  [7583, 9124, "دماوند", "campus", 17, "#c38165", 13, 28, 20, 16, 13.6], // 08b35576-0d42-4b18-aba3-101c7976d10c
  [4683, 11876, "گالری نیروی هوایی", "loom", 11, "#a4ced1", 13, 29, 21, 18, -62.6], // d04509d1-b045-4e8f-b31a-1dc950a69191
  [1307, 13902, "شکوفه", "gate", 12, "#d29149", 14, 30, 11, 11, 88.0], // d3e7cb7e-1b69-431d-ac61-1254d07ddcb4
  [4166, 14193, "بازار نبرد", "arcade", 10, "#c88c54", 14, 31, 18, 10, -83.9], // w1013272873
  [3281, 16901, "خاوران", "theatre", 14, "#e4b98e", 15, 32, 25, 25, 35.4], // w464876623
  [1978, 18142, "ارغوان", "cinema", 12, "#b87890", 15, 33, 21, 14, 10.1], // w1016468203
  [-3263, 16304, "راه آهن", "station", 24, "#e1ca9f", 16, 34, 121, 22, -7.7], // w668952837
  [-2994, 18568, "بازار دوم", "arcade", 9, "#d6905e", 16, 35, 19, 15, 52.2], // w871549175
  [-6705, 15626, "امامزاده حسن", "shrine", 32, "#228c9f", 17, 36, 42, 41, 2.9], // w753857438
  [-7159, 17250, "بهاران", "palace", 10, "#ce9965", 17, 37, 38, 12, 80.8], // w1032975483
  [-10704, 16244, "آهن شادآباد", "factory", 14, "#a46942", 18, 38, 82, 18, 40.6], // w455152356
  [-13282, 17133, "ایثار", "clock", 16, "#deb779", 18, 39, 30, 13, 68.3], // 0a4f15c8-420f-4007-85c2-018ab31ea589
  [-4849, 18979, "میدان ساعت", "clock", 23, "#d29158", 19, 40, 16, 11, -88.2], // fab17bf8-67a5-4aa1-a398-179289b01919
  [-4278, 19992, "بازار گلها", "loom", 10, "#c3d7b6", 19, 41, 69, 13, -65.5], // d008d8e1-9111-4d92-89ce-1a1d2119e3ae
  [1047, 22683, "برج طغرل", "toghrol", 20, "#c79064", 20, 42, 17, 17, 6.1], // w563594145
  [131, 24335, "شاه عبدالعظیم", "shrine", 37, "#ecc243", 20, 43, 43, 38, 149.2], // n6380996736
  [-21780, 9644, "ایران خودرو", "factory", 30, "#7da1bb", 21, 44, 202, 116, -13.6], // w645029986
  [-16150, 12972, "تهرانسر", "station", 13, "#d1c4a4", 21, 45, 30, 17, -9.3], // b2ec72a6-1ece-43c4-b178-a2ddf0b57d9a
  [-14293, 8944, "ورزشگاه آزادی", "stadium", 54, "#d8c8a9", 22, 46, 222, 260, 13.6], // w119376034
  [-21782, 5629, "ایران مال", "mall", 64, "#e9dfbc", 22, 47, 240, 176, 11.4], // r8129683
  [-20410, 5641, "دریاچه", "tower", 60, "#56a3bd", 22, 48, 32, 18, -0.3], // w532395924
] as const;

export const iconBase = 2_000_000_000;

function building(
  id: number,
  placeName: string,
  x: number,
  z: number,
  w: number,
  d: number,
  angle: number,
  h: number,
  use: Thing["use"],
  landmark?: Thing["landmark"],
): Thing {
  return {
    mapId: iconBase + id,
    kind: "building",
    placeName,
    use,
    landmark,
    x,
    y: 0,
    z,
    w,
    d,
    a: (angle * Math.PI) / 180,
    h,
    hp: 280,
    style: 0,
  };
}

// The offline packer reads these same boxes directly with Node. Keep the
// module free of runtime dependencies on city startup or browser assets.
export const mappedIcons: Thing[] = iconLots.map(
  ([x, z, name, model, h, , , id, w, d, angle]) => {
    const use =
      model === "shrine"
        ? "religious"
        : model === "factory"
          ? "industrial"
          : model === "tower" || id === 10
            ? "home"
            : ["mall", "arcade", "cinema"].includes(model)
              ? "commercial"
              : "public";
    return building(id, name, x, z, w, d, angle, h, use);
  },
);

// The two minarets have separate OSM outlines, on opposite sides of the
// page seam. Keep their original heights, collider outlines and damage IDs.
export const salehMinarets = new Set(
  [704355332, 704355335].map((way) => 10_000_000_000 + way * 2048),
);

// Tajrish has its own hand-modelled facades. Centre the dome on w467797859
// with the minarets to its west. The market hall is w595218185 at n5673503144.
mappedIcons.push(
  building(
    49,
    "امامزاده صالح",
    -373,
    -16,
    40,
    24,
    -104,
    40,
    "religious",
    "shrine",
  ),
  building(
    50,
    "بازار تجریش",
    -394,
    -70,
    29,
    27,
    -27.4,
    11,
    "commercial",
    "market",
  ),
);
