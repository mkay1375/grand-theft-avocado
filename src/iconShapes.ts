import type { Shape, Point } from "./geometry";
import type { IconLot } from "./iconLots";

const stone = "#ebddbd",
  ivory = "#f8f3e7",
  clay = "#985236",
  brass = "#d2a454",
  glass = "#345367",
  shade = "#243444",
  blue = "#137388",
  steel = "#858888";
const sides = [-1, 1];
const tau = 2 * Math.PI;

// Profiles are sections from bottom to top. Pairs at equal heights form
// horizontal ledges so the overhangs read even from pavement level.
type Section = [height: number, radius: number, finish: string];
function lathe(g: Shape, x: number, z: number, profile: Section[], n = 20) {
  for (let i = 1; i < profile.length; i++) {
    const [y0, r0] = profile[i - 1],
      [y1, r1, color] = profile[i];
    const p = (j: number, y: number, r: number): Point => [
      x + Math.sin((j * tau) / n) * r,
      y,
      z + Math.cos((j * tau) / n) * r,
    ];
    for (let j = 0; j < n; j++)
      g.quad(
        p(j, y0, r0),
        p(j + 1, y0, r0),
        p(j + 1, y1, r1),
        p(j, y1, r1),
        color,
      );
  }
}

function milad(g: Shape, h: number, tint: string) {
  const y = (t: number) => 3 + (h - 3) * t;
  lathe(
    g,
    0,
    0,
    [
      [3, 7, stone],
      [y(0.03), 7, glass],
      [y(0.055), 3.7, tint],
      [y(0.54), 1.85, tint],
      [y(0.56), 3, steel],
      [y(0.61), 6.4, tint],
      [y(0.622), 6.6, shade],
      [y(0.64), 7.1, glass],
      [y(0.65), 7.6, ivory],
      [y(0.67), 7.6, glass],
      [y(0.674), 7.9, stone],
      [y(0.68), 7.9, steel],
      [y(0.68), 6.5, stone],
      [y(0.7), 6.5, glass],
      [y(0.71), 5.8, ivory],
      [y(0.73), 3.5, tint],
      [y(0.73), 0.9, steel],
      [y(0.845), 0.6, stone],
      [y(0.88), 0.51, clay],
      [y(0.92), 0.4, ivory],
      [y(0.955), 0.3, clay],
      [h, 0.05, ivory],
    ],
    16,
  );
  // Follow the taper all the way up the shaft. Vertical boxes disappear
  // into its wider foot and leave floating strips over the narrow neck.
  for (let i = 0; i < 16; i++) {
    const p = (side: number, t: number, r: number): Point => {
      const a = (i * tau) / 16 + side * 0.042;
      return [Math.sin(a) * r, y(t), Math.cos(a) * r];
    };
    g.quad(
      p(-1, 0.055, 3.72),
      p(1, 0.055, 3.72),
      p(1, 0.54, 1.87),
      p(-1, 0.54, 1.87),
      steel,
    );
    g.quad(
      p(-1, 0.56, 3.02),
      p(1, 0.56, 3.02),
      p(1, 0.61, 6.42),
      p(-1, 0.61, 6.42),
      ivory,
    );
    g.quad(
      p(-1, 0.65, 7.62),
      p(1, 0.65, 7.62),
      p(1, 0.67, 7.62),
      p(-1, 0.67, 7.62),
      steel,
    );
  }
}

function azadi(g: Shape, h: number, tint: string) {
  // Four split piers curl into the arch, with an inset turquoise stripe.
  const base = 3 + (h - 3) * 0.5;
  const inner = (t: number) => 3.65 * (1 - t) ** 0.54;
  const outer = (t: number) => 3.1 + 4.8 * (1 - t) ** 2;
  for (const face of sides)
    for (const leg of sides) {
      function p(i: number, side: number, front: boolean): Point {
        const t = i / 16;
        return [
          leg * (inner(t) + side),
          3 + (base - 3) * t,
          face * (front ? 3.1 + 4.5 * (1 - t) ** 2 : 3.7 * (1 - t) ** 0.6),
        ];
      }
      for (let i = 0; i < 16; i++) {
        const a = face === leg ? i : i + 1,
          b = 2 * i + 1 - a;
        const w = (j: number) => outer(j / 16) - inner(j / 16);
        for (const front of [true, false]) {
          const u = front ? a : b,
            v = front ? b : a;
          g.quad(
            p(u, 0, front),
            p(u, 0.13, front),
            p(v, 0.13, front),
            p(v, 0, front),
            blue,
          );
          g.quad(
            p(u, 0.13, front),
            p(u, w(u), front),
            p(v, w(v), front),
            p(v, 0.13, front),
            i % 4 ? tint : stone,
          );
        }
        g.quad(
          p(a, 0, false),
          p(a, 0, true),
          p(b, 0, true),
          p(b, 0, false),
          stone,
        );
        g.quad(
          p(a, w(a), true),
          p(a, w(a), false),
          p(b, w(b), false),
          p(b, w(b), true),
          tint,
        );
      }
    }
  g.box(tint, 0, (h + base - 0.9) / 2, 0, 6.2, h - base - 0.9, 6.2);
  g.box(blue, 0, h - 0.68, 0, 6.1, 0.44, 6.1);
  g.box(tint, 0, h - 0.23, 0, 6.35, 0.46, 6.35);
  for (const s of sides) {
    for (let i = -5; i <= 5; i++)
      g.box(glass, i * 0.49, h - 3.2, s * 3.11, 0.17, 3.45, 0.08);
    // A shallow diamond lattice between the main and pointed arches.
    for (let row = 0; row < 6; row++) {
      for (let col = -4; col <= 4; col++) {
        const x = col * 0.47,
          y = base + 1.1 + row * 2.05;
        if (y > h - 9 - 2.75 * Math.abs(x) - 1.08 * x * x) continue;
        const p = (dx: number, dy: number): Point => [
          s * (x + dx),
          y + dy,
          s * 3.12,
        ];
        g.quad(p(0, -1), p(0.23, 0), p(0, 1), p(-0.23, 0), stone);
        g.quad(
          [s * x, y - 0.8, s * 3.14],
          [s * (x + 0.18), y, s * 3.14],
          [s * x, y + 0.8, s * 3.14],
          [s * (x - 0.18), y, s * 3.14],
          tint,
        );
      }
    }
    // The upper, pointed arch springs above the lower vault.
    for (const side of sides) {
      const p = (i: number, dy: number): Point => {
        const t = i / 12;
        return [
          s * side * 2.55 * t,
          h - 7 - 14 * (0.5 * t + 0.5 * t * t) + dy,
          s * 3.13,
        ];
      };
      for (let i = 0; i < 12; i++) {
        const a = side > 0 ? i : i + 1,
          b = 2 * i + 1 - a;
        g.quad(p(a, 0), p(b, 0), p(b, 0.55), p(a, 0.55), blue);
        g.quad(p(a, -1), p(b, -1), p(b, -0.5), p(a, -0.5), stone);
      }
    }
  }
}

// Coloured horseshoe openings, subdivided fanlights and deep masonry jambs.
function arch(
  g: Shape,
  x: number,
  z: number,
  y: number,
  w: number,
  h: number,
  tint: string,
) {
  const s = Math.sign(z),
    r = w / 2,
    rise = Math.min(r * 1.3, h * 0.6),
    top = y + h - rise;
  g.box(shade, x, (y + top) / 2, z, w, top - y, 0.16);
  for (const side of sides)
    g.box(tint, x + side * (r + 0.09), (y + top) / 2, z, 0.2, top - y, 0.39);
  const steps = w < 1.6 ? 6 : 12;
  const point = (i: number, f: number, d: number): Point => [
    x + s * r * f * Math.cos((Math.PI * i) / steps),
    top + rise * f * Math.sin((Math.PI * i) / steps),
    z + s * d,
  ];
  for (let i = 0; i < steps; i++) {
    g.quad(
      point(i, 0.001, 0.1),
      point(i, 1, 0.1),
      point(i + 1, 1, 0.1),
      point(i + 1, 0.001, 0.1),
      i % 2 ? glass : shade,
    );
    g.quad(
      point(i, 1, 0.14),
      point(i, 1.14, 0.14),
      point(i + 1, 1.14, 0.14),
      point(i + 1, 1, 0.14),
      i % 2 ? tint : stone,
    );
  }
  g.box(brass, x, top, z, w, 0.08, 0.28);
  g.box(brass, x, (y + top) / 2, z, 0.07, top - y, 0.24);
}

function dial(g: Shape, y: number, z: number) {
  const s = Math.sign(z);
  const p = (i: number, r: number): Point => [
    s * r * Math.sin((i * tau) / 24),
    y + r * Math.cos((i * tau) / 24),
    z,
  ];
  for (let i = 0; i < 24; i++)
    g.quad(
      p(i, 0.001),
      p(i + 1, 0.001),
      p(i + 1, 1),
      p(i, 1),
      i % 2 ? ivory : stone,
    );
  g.box(shade, 0, y + 0.34, z + s * 0.04, 0.076, 0.75, 0.1);
  g.box(shade, 0.27, y, z + s * 0.04, 0.61, 0.082, 0.1);
}

function rotunda(
  g: Shape,
  h: number,
  tint: string,
  kind: "theatre" | "toghrol" | "stadium",
) {
  if (kind === "stadium") {
    // An open bowl with an inner bank of seats and four light masts.
    lathe(
      g,
      0,
      0,
      [
        // The elevation grid includes the berms around the sunken pitch.
        [3, 7.4, tint],
        [27, 7.55, steel],
        [31, 7.7, tint],
        [34, 7.75, glass],
        [35, 7.8, ivory],
        [35, 7.45, ivory],
        [27, 6.45, blue],
        [27, 6.25, stone],
        [26, 6.25, glass],
        [19, 5.3, blue],
        [19, 5.1, ivory],
        [14, 4.6, blue],
        [14, 4.1, clay],
        [14, 0, "#66804c"],
      ],
      28,
    );
    // White touchlines and halfway line on the inset grass.
    for (const side of sides) {
      g.box(ivory, side * 2.4, 14.03, 0, 0.035, 0.06, 6.4);
      g.box(ivory, 0, 14.03, side * 3.2, 4.8, 0.06, 0.035);
      g.box(ivory, 0, 14.03, side * 2.2, 2.9, 0.06, 0.035);
      for (const x of [-1.45, 1.45])
        g.box(ivory, x, 14.03, side * 2.7, 0.035, 0.06, 1);
    }
    g.box(ivory, 0, 14.03, 0, 4.8, 0.06, 0.035);
    lathe(g, 0, 0, [
      [14.07, 0.63, ivory],
      [14.07, 0.59, ivory],
    ]);
    for (const x of [-5, 5])
      for (const z of [-5, 5]) {
        g.box(steel, x, (h + 3) / 2, z, 0.12, h - 3, 0.12);
        g.box(shade, x, h - 2, z, 1.18, 4, 0.12);
        for (const j of [-1, 0, 1])
          g.box(ivory, x + j * 0.37, h - 2, z, 0.31, 3.42, 0.14);
      }
    return;
  }
  if (kind === "toghrol") {
    const p = (i: number, y: number, r: number): Point => [
      Math.sin((i * tau) / 44) * r,
      y,
      Math.cos((i * tau) / 44) * r,
    ];
    for (let i = 0; i < 44; i++) {
      const r = i % 2 ? 6.6 : 7.8,
        next = i % 2 ? 7.8 : 6.6;
      g.quad(
        p(i, 3, r),
        p(i + 1, 3, next),
        p(i + 1, h - 1, next - 0.25),
        p(i, h - 1, r - 0.25),
        i % 2 ? tint : "#b47951",
      );
    }
    lathe(
      g,
      0,
      0,
      [
        [h - 1, 6.42, clay],
        [h - 0.5, 7.27, clay],
        [h, 7.27, tint],
        [h, 0, shade],
      ],
      22,
    );
    return;
  }
  lathe(
    g,
    0,
    0,
    [
      [3, 6, tint],
      [h - 3, 6, glass],
      [h - 2.6, 7.65, tint],
      [h - 0.38, 7.65, tint],
      [h - 0.33, 7.82, blue],
      [h, 7.82, stone],
      [h, 0, tint],
    ],
    32,
  );
  for (let i = 0; i < 20; i++) {
    const a = (tau * i) / 20;
    const p = (angle: number, y: number, r: number): Point => [
      Math.sin(angle) * r,
      y,
      Math.cos(angle) * r,
    ];
    g.box(
      stone,
      Math.sin(a) * 7,
      (h + 0.3) / 2,
      Math.cos(a) * 7,
      0.26,
      h - 5.7,
      0.26,
    );
    g.quad(
      p(a - 0.02, h - 4.9, 7),
      p(a + 0.02, h - 4.9, 7),
      p(a + 0.16, h - 2.62, 7.43),
      p(a - 0.16, h - 2.62, 7.43),
      stone,
    );
    g.quad(
      p(a - 0.13, h - 2.18, 7.83),
      p(a + 0.13, h - 2.18, 7.83),
      p(a + 0.13, h - 0.88, 7.83),
      p(a - 0.13, h - 0.88, 7.83),
      i % 2 ? blue : brass,
    );
  }
}

function shrine(g: Shape, h: number, tint: string) {
  g.box(stone, 0, 5.25, 0, 15, 4.5, 14.4);
  for (const s of sides) {
    g.box(blue, 0, 7.25, s * 7.26, 14.8, 0.5, 0.32);
    for (const x of [-5, 0, 5]) arch(g, x, s * 7.26, 3, 3.2, 3.6, blue);
  }
  const top = h * 0.84;
  lathe(
    g,
    0,
    0,
    [
      [7.5, 5.3, stone],
      [9, 5.3, blue],
      [9.4, 5.5, brass],
      [10.8, 5.7, tint],
      [11 + (top - 11) * 0.25, 5.52, tint],
      [11 + (top - 11) * 0.48, 4.83, tint],
      [11 + (top - 11) * 0.66, 3.78, tint],
      [11 + (top - 11) * 0.82, 2.38, tint],
      [top, 0.21, tint],
      [top + 1, 0.06, brass],
    ],
    24,
  );
  for (const x of [-6.1, 6.1])
    lathe(
      g,
      x,
      4,
      [
        [7.5, 1.1, tint],
        [h - 6, 0.72, blue],
        [h - 5, 1.3, brass],
        [h - 3, 1.3, tint],
        [h, 0.04, brass],
      ],
      12,
    );
}

function courtyard(
  g: Shape,
  h: number,
  tint: string,
  kind: "gate" | "arcade" | "palace" | "museum",
) {
  const museum = kind === "museum",
    palace = kind === "palace",
    gate = kind === "gate";
  const top = museum ? h : gate ? h - 3 : h - 2;
  g.box(tint, 0, (3 + top) / 2, 0, 15.2, top - 3, 14.8);
  g.box(stone, 0, top - 0.24, 0, 15.55, 0.48, 15.15);
  if (!museum) {
    for (const x of [-5, 5]) {
      g.box(tint, x, (h + top) / 2, 0, 4, h - top, 12);
      g.box(gate ? blue : clay, x, h - 0.13, 0, 4.25, 0.26, 12.25);
    }
  }
  for (const s of sides) {
    if (museum) {
      arch(g, 0, s * 7.51, 3, 7.64, h - 4.6, clay);
      for (const x of [-6, 6])
        for (const y of [5, 10]) g.box(shade, x, y, s * 7.46, 1.1, 2.15, 0.2);
      continue;
    }
    const bays = palace ? 5 : 3;
    g.box(blue, 0, top - 0.77, s * 7.44, 15.14, 0.58, 0.23);
    for (let i = 0; i < bays; i++)
      arch(
        g,
        (i - (bays - 1) / 2) * (15 / bays),
        s * 7.46,
        3,
        15 / bays - 0.89,
        top - 4.52,
        palace ? brass : clay,
      );
    if (palace)
      for (const x of [-5, 5]) {
        for (let i = -1; i <= 1; i++)
          g.box(blue, x + i * 1.1, h - 1.11, s * 6.02, 0.76, 1.25, 0.18);
      }
  }
}

// Stylized silhouettes of district venues and Tehran landmarks. A full-lot
// plinth keeps street-level geometry aligned with the existing collision box.
export function iconShape(g: Shape, lot: IconLot) {
  const [, , , kind, h, tint] = lot;
  const historic = [
    "palace",
    "shrine",
    "arcade",
    "museum",
    "toghrol",
    "gate",
  ].includes(kind);
  const monument = kind === "azadi" || kind === "milad" || kind === "stadium";
  g.box(historic || monument ? tint : stone, 0, 1.42, 0, 15.92, 2.84, 15.72);
  g.box(historic ? stone : monument ? steel : shade, 0, 2.91, 0, 16, 0.18, 16);
  for (const s of sides) {
    if (historic) {
      for (const x of [-5.7, -3.85, 3.85, 5.7])
        arch(
          g,
          x,
          7.96 * s,
          0.26,
          1.26,
          2.24,
          kind === "shrine" ? blue : brass,
        );
      g.box(blue, 0, 0.92, s * 7.95, 3.45, 1.84, 0.22);
      for (let i = -1; i <= 1; i++)
        g.box(brass, i * 1.6, 0.92, s * 8, 0.076, 1.84, 0.3);
    } else if (monument) {
      for (const y of [0.24, 0.76, 1.28])
        g.box(stone, 0, y, s * 7.96, 15.95, 0.45, 0.36 - y * 0.12);
      for (const x of [-6, -5, -4, 4, 5, 6])
        g.box(glass, x, 2.17, s * 7.97, 0.41, 0.83, 0.21);
    } else {
      g.box(glass, 0, 1.38, s * 7.93, 14.8, 2.65, 0.14);
      for (let i = -4; i <= 4; i++)
        g.box(tint, i * 1.74, 1.36, s * 8, 0.15, 2.72, 0.26);
    }
    const signWidth = 6.2 * Math.min(1, (16 * 1.2) / lot[8]);
    g.box(shade, 0, 2.49, s * 8, signWidth, 1.17, 0.32);
    g.box(brass, 0, 1.91, s * 8, signWidth, 0.06, 0.43);
  }
  switch (kind) {
    case "milad":
      return milad(g, h, tint);
    case "azadi":
      return azadi(g, h, tint);
    case "theatre":
    case "stadium":
    case "toghrol":
      return rotunda(g, h, tint, kind);
    case "shrine":
      return shrine(g, h, tint);
    case "museum":
    case "gate":
    case "palace":
    case "arcade":
      return courtyard(g, h, tint, kind);
  }
  const spire = kind === "clock" || kind === "terminal";
  const top = spire ? h * 0.55 : h;
  if (kind === "factory") {
    g.box(tint, 0, 5, 0, 15.8, 4, 14);
    for (let i = -2; i <= 2; i++) {
      const x = i * 3;
      g.quad(
        [x - 1.5, 7, 7],
        [x + 1.5, 9, 7],
        [x + 1.5, 9, -7],
        [x - 1.5, 7, -7],
        steel,
      );
      g.box(glass, x + 1.46, 8, 0, 0.08, 2, 14);
      for (const s of sides)
        g.quad(
          [x - 1.5 * s, 7, 7 * s],
          [x + 1.5 * s, 7, 7 * s],
          [x + 1.5 * s, s > 0 ? 9 : 7, 7 * s],
          [x - 1.5 * s, s > 0 ? 7.01 : 9, 7 * s],
          tint,
        );
    }
    for (const x of [-5, 5])
      lathe(
        g,
        x,
        -5,
        [
          [7, 1, tint],
          [h - 2, 0.71, clay],
          [h - 1, 0.69, stone],
          [h, 0.67, clay],
          [h, 0, shade],
        ],
        10,
      );
  } else {
    const width = kind === "tower" ? 11 : 15;
    g.box(glass, 0, (3 + top) / 2, 0, width, top - 3, width - 0.5);
    const floors = Math.max(2, Math.round((top - 3) / 3.45));
    for (let i = 1; i <= floors; i++) {
      const y = 3 + (i / floors) * (top - 3);
      const ledge = kind === "terrace" && i % 2 ? 0.94 : 0.35;
      g.box(tint, 0, y - 0.36, 0, width + ledge, 0.72, width + ledge - 0.45);
    }
    if (spire || kind === "station") {
      const roof = kind === "terminal";
      g.box(tint, 0, (h + 3) / 2, 0, roof ? 3.5 : 5.2, h - 3, 15.1);
      if (roof) {
        g.box(shade, 0, h - 2, 0, 5.5, 3.3, 15.62);
        g.box(steel, 0, h - 0.2, 0, 6.1, 0.4, 15.95);
      } else for (const s of sides) dial(g, h - 1.6, s * 7.62);
    }
    for (const s of sides) {
      const count = kind === "loom" ? 21 : kind === "cinema" ? 5 : 9;
      const z = s * (width / 2 + 0.116);
      for (let i = 0; i < count; i++) {
        const x = width * (i / (count - 1) - 0.5);
        if (kind === "campus") {
          const u = Math.abs(x) / 7.5;
          const y = top - 1 - u * 1.95;
          g.box(tint, x * 0.94, y - 0.34, z, 1.78, 0.64, 0.64);
          if (i === 2 || i === 6)
            g.box(tint, x, (3 + y) / 2, z, 0.61, y - 3, 0.69);
        } else if (!spire && kind !== "station") {
          const y = kind === "loom" && i % 2 ? 5 : 3;
          g.box(
            kind === "mall" && i % 2 ? brass : tint,
            x,
            (y + top) / 2,
            z,
            kind === "loom" ? 0.16 : 0.26,
            top - y,
            0.42,
          );
        }
      }
      if (kind === "cinema") {
        g.box(tint, 0, 3.52, s * 7.3, 15.7, 0.87, 1.65);
        for (let i = -2; i <= 2; i++) {
          g.box(
            [ivory, brass, blue, clay, stone][i + 2],
            i * 2.84,
            5.56,
            s * 7.7,
            2.2,
            3.1,
            0.14,
          );
        }
      }
    }
  }
}
