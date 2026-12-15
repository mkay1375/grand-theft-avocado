export function random(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function paint(
  w: number,
  h: number,
  fn: (c: CanvasRenderingContext2D) => void,
) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  fn(el.getContext("2d")!);
  return el;
}
const words = [
  "کافه تهران",
  "فروشگاه آفتاب",
  "کتاب شهر",
  "نان و شیرینی",
  "داروخانه",
  "سوپرمارکت چنار",
  "گل‌فروشی",
  "رستوران بهار",
  "آووکادو",
  "بازار تجریش",
];
export function storefront(id: number, right: boolean) {
  const index = (id + (right ? 3 : 0)) % words.length;
  return { index, name: words[index], cafe: [0, 3, 7].includes(index) };
}

// The canvas and the relief mesh share a 16 m frontage and 3.45 m storeys.
// Bays run left to right. Lower sills are doors onto the balconies.
export const storey = 3.45;
type Elevation = {
  kind: "brick" | "limestone" | "terrace" | "office";
  stone: string;
  head: number;
  bays: [center: number, width: number, sill: number, panes: number][];
  balcony?: [center: number, width: number];
};
export const elevations: Elevation[] = [
  {
    kind: "brick",
    stone: "#b47c5e",
    head: 2.82,
    bays: [
      [-5.5, 3.05, 0.88, 3],
      [0, 3.6, 0.88, 3],
      [5.5, 3.05, 0.88, 3],
    ],
  },
  {
    kind: "limestone",
    stone: "#ddc9aa",
    head: 2.91,
    bays: [
      [-5.85, 2.42, 0.72, 2],
      [-1.9, 3.1, 0.16, 3],
      [1.9, 3.1, 0.16, 3],
      [5.85, 2.42, 0.72, 2],
    ],
    balcony: [0, 7.8],
  },
  {
    kind: "terrace",
    stone: "#e4dcca",
    head: 2.98,
    bays: [
      [-4.1, 5.86, 0.71, 5],
      [3.74, 4.65, 0.16, 4],
    ],
    balcony: [3.74, 5.52],
  },
  {
    kind: "office",
    stone: "#657884",
    head: 3.07,
    bays: [
      [-6, 3.76, 0.46, 3],
      [-2, 3.76, 0.46, 3],
      [2, 3.76, 0.46, 3],
      [6, 3.76, 0.46, 3],
    ],
  },
];

export function facade(i: number, floors: number) {
  const { kind, stone, bays, head, balcony } = elevations[i % 4];
  const r = random(813 + i);
  const base = 128 * floors;
  // The last two strips are alternative ground floors. Only the faces
  // parallel to the street use the shop signs.
  return paint(512, base + 256, (c) => {
    function rect(
      color: string | CanvasGradient,
      x: number,
      y: number,
      w: number,
      h: number,
    ) {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    }
    const brick = kind === "brick";
    const office = kind === "office";
    rect(stone, 0, 0, 512, base + 256);
    const sw = brick ? 12 : 52,
      sh = brick ? 5 : 20;
    for (let y = 0; y < base + 256; y += sh)
      for (let x = brick && y % (2 * sh) === 0 ? -6 : 0; x < 512; x += sw) {
        c.strokeStyle = brick ? "#ffeac355" : "#47382938";
        c.strokeRect(x, y, sw, sh);
        rect(`rgba(77,45,33,${r() * (brick ? 0.21 : 0.07)})`, x, y, sw, sh);
      }
    function shade(x: number, y: number, w: number, h: number) {
      rect(gradient(c, y, h, ["#171315ae", "#271e1900"]), x, y, w, h);
    }
    // A single reflected block crosses multiple bays and storeys. Clip
    // it to each opening before adding the independent blinds and frames.
    const skyline = Array.from({ length: 9 }, (_, j) => ({
      x: j * 64 - 28,
      roof: base * (0.32 + r() * 0.53),
    }));
    function windowBay(
      x: number,
      y: number,
      w: number,
      h: number,
      panes: number,
    ) {
      rect("#383634", x - 3, y - 3, w + 6, h + 6);
      const sky = office
        ? ["#a9ccd5", "#7098a5", "#364b56"]
        : ["#a1b7c3", "#526576", "#252e38"];
      rect(gradient(c, 0, base, sky), x, y, w, h);
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      for (const block of skyline) {
        const { x, roof } = block;
        rect("#23364377", x, roof, 64, base - roof);
        rect("#25384766", x + 10, roof - 7, 30, 7);
        for (let v = roof + 4; v < Math.min(base, y + h); v += 17) {
          if (v < y - 17) continue;
          rect("#a9b5b737", x, v, 64, 2);
          for (let u = 4; u < 60; u += 12)
            rect("#141f2940", x + u, v + 4, 8, 9);
        }
      }
      c.restore();
      rect(gradient(c, y, h, ["#16232900", "#101a286e"]), x, y, w, h);
      const blind = r(),
        span = w / panes;
      for (let j = 0; j < panes; j++) {
        const left = x + j * span;
        rect(r() < 0.5 ? "#10233926" : "#d4f5ff11", left, y, span, h);
        if (y < base && blind > 0.67) {
          const drop = Math.round((0.2 + 0.65 * r()) * h);
          rect(office ? "#c8d6d3ac" : "#e7d9bbbf", left, y, span, drop);
          for (let v = 2; v < drop; v += 3)
            rect("#533b332e", left, y + v, span, 1);
        } else if (y < base && !office && blind > 0.23 && j !== 1) {
          const curtain = span * (0.35 + r() * 0.6);
          for (let k = 0; k < curtain; k += 3)
            rect(
              k % 2 ? "#efe4cab0" : "#c2b49da3",
              left + (j === 0 ? k : span - k - 3),
              y,
              3,
              h,
            );
        }
        rect("#273338", left, y, 2, h);
        rect("#bec6bc", left + 2, y, 1, h);
      }
      rect("#20262b", x, y + 17, w, 2);
      shade(x, y, w, 14);
      rect("#ede3ce", x - 4, y + h + 2, w + 8, 3);
      shade(x - 4, y + h + 5, w + 8, 7);
    }

    for (let y = 0; y < base; y += 128) {
      const top = y + 128 * (1 - head / storey);
      for (const [x, width, sill, panes] of bays)
        windowBay(
          256 + (x - width / 2) * 32,
          top,
          width * 32,
          (128 * (head - sill)) / storey,
          panes,
        );
      if (office) {
        for (let x = 0; x < 512; x += 128) rect("#cac2ab", x - 2, y, 5, 128);
        rect("#d7d2c2", 0, y, 512, 6);
      }
      if (kind === "terrace") {
        for (let x = 226; x < 286; x += 6) rect("#805335", x, y, 4, 128);
      }
      if (balcony) {
        const [x, width] = balcony,
          left = 256 + (x - width / 2) * 32;
        shade(left, y, width * 32, 45);
        rect(stone, left, y + 123, width * 32, 5);
      }
      shade(0, y, 512, 15);
    }
    // A residential entrance with a timber gate, glazed lobby and garage.
    const lobby = base + 128;
    if (office) {
      windowBay(22, lobby + 26, 140, 96, 4);
      windowBay(348, lobby + 26, 140, 96, 4);
    } else {
      rect("#423832", 22, lobby + 26, 140, 99);
      for (let x = 25; x < 161; x += 7) rect("#926249", x, lobby + 29, 5, 94);

      rect("#453e38", 347, lobby + 26, 144, 99);
      for (let y = 29; y < 124; y += 5) rect("#948b7f", 351, lobby + y, 136, 4);
    }
    windowBay(207, lobby + 25, 98, 96, 3);
    shade(0, lobby, 512, 27);

    rect("#393637", 0, base, 512, 128);
    for (let j = 0; j < 2; j++) {
      const left = 256 * j;
      const { index: shop, name, cafe } = storefront(i, j === 1);
      const inside = base + 42;
      rect(
        gradient(
          c,
          inside,
          82,
          cafe
            ? ["#583e2c", "#c99058", "#463834"]
            : ["#526673", "#a39a7d", "#26272b"],
        ),
        left + 6,
        inside,
        244,
        82,
      );
      for (const dx of [10, 159]) {
        const x = left + dx;
        if (cafe) {
          for (const k of [14, 41, 68]) {
            const drop = 8 + r() * 15;
            rect("#2e2822", x + k, inside, 1, drop);
            rect("#443021", x + k - 5, inside + drop, 11, 5);
            rect("#ffdf92", x + k - 4, inside + drop + 5, 9, 3);
            rect(
              gradient(c, inside + drop + 8, 18, ["#ffc67470", "#efa64200"]),
              x + k - 8,
              inside + drop + 8,
              16,
              18,
            );
          }
          rect("#573b2d", x, inside + 51, 86, 30);
          rect("#eec386", x, inside + 49, 86, 2);
        } else {
          for (let k = 0; k < 4; k++) {
            const row = inside + 29 + k * 14;
            rect("#222428", x, row, 86, 3);
            for (let u = 0; u < 82; u += 6) {
              const h = 5 + r() * 6;
              rect(
                ["#e3bd89", "#ac604b", "#886847", "#ccd6d0"][
                  Math.floor(r() * 4)
                ],
                x + u,
                row - h,
                5,
                h,
              );
            }
          }
        }
      }
      rect("#27313db0", left + 98, inside, 60, 82);
      rect("#a9cfdb31", left + 6, inside, 244, 82);
      for (const k of [49, 97, 128, 159, 207])
        rect("#28292c", left + k - 1, inside, 2, 82);
      rect("#242728", left + 6, inside + 17, 244, 2);
      rect(
        ["#8c3527", "#20584c", "#2d4458", "#312d2b", "#215381"][shop % 5],
        left + 3,
        base,
        250,
        42,
      );
      rect("#eadfbf", left + 3, base + 40, 250, 2);
      if (cafe) {
        c.strokeStyle = "#dfbd87";
        c.strokeRect(left + 12, base + 4, 232, 32);
      }
      c.fillStyle = cafe ? "#ffecd3" : "#fff";
      c.textAlign = "center";
      c.font = "700 26px Vazirmatn";
      c.fillText(name, left + 128, base + 29);
    }
    shade(0, base + 42, 512, 27);
    noise(c, 12, r);
  });
}
export function sign(i: number) {
  return paint(768, 256, (c) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = "#124b84";
    c.fillRect(0, 0, w, h);
    c.fillStyle = c.strokeStyle = "#fff";
    c.lineWidth = 7;
    c.beginPath();
    c.roundRect(10, 10, w - 20, h - 20, 20);
    c.stroke();
    c.textAlign = "center";
    c.font = "700 92px Vazirmatn";
    c.fillText(i ? "دربند" : "میدان تجریش", 454, 108);
    c.font = "600 64px Inter";
    c.fillText(i ? "Darband" : "Tajrish Sq.", 454, 202);
    c.lineWidth = 19;
    c.beginPath();
    c.moveTo(112, 202);
    c.lineTo(112, 50);
    c.moveTo(52, 115);
    c.lineTo(112, 50);
    c.lineTo(172, 115);
    c.stroke();
  });
}

export function plate() {
  // The coupe uses a half-width, one-eighth height region of its texture atlas.
  return paint(1024, 880, (c) => {
    const w = 512,
      h = 110;
    const numbers = new Intl.NumberFormat("fa-IR");
    for (let i = 0; i < 16; i++) {
      c.save();
      c.translate((i % 2) * w, Math.floor(i / 2) * h);
      c.fillStyle = "#f8f6e9";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#123996";
      c.fillRect(0, 0, 52, h);
      ["#18874c", "white", "#e42913"].forEach((v, i) => {
        c.fillStyle = v;
        c.fillRect(7, 9 + i * 7, 38, 7);
      });
      c.font = "700 15px Inter";
      c.fillStyle = "#fff";
      c.fillText("I.R.", 6, 75);
      c.fillText("IRAN", 4, 95);
      c.fillStyle = "#101828";
      c.font = "700 96px Vazirmatn";
      c.textAlign = "center";
      c.fillText(numbers.format(12 + ((i * 19) % 84)), 118, 90);
      c.fillText("س", 208, 80);
      c.fillText(numbers.format(165 + ((i * 137) % 808)), 320, 90);
      c.fillRect(406, 0, 4, h);
      c.font = "700 28px Vazirmatn";
      c.fillText("ایران", 460, 27);
      c.font = "700 75px Vazirmatn";
      c.fillText("۱۱", 460, 99);
      c.restore();
    }
  });
}

export function contact() {
  return paint(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 20, 128, 128, 128);
    g.addColorStop(0, "#090817ed");
    g.addColorStop(0.52, "#090817c9");
    g.addColorStop(0.8, "#09081733");
    g.addColorStop(1, "#09081700");
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
}

function noise(c: CanvasRenderingContext2D, amount: number, rng: () => number) {
  const { width, height } = c.canvas;
  const image = c.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rng() - 0.5) * amount;
    for (let k = 0; k < 3; k++) image.data[i + k] += n;
  }
  c.putImageData(image, 0, 0);
}

function gradient(
  c: CanvasRenderingContext2D,
  y: number,
  h: number,
  colors: string[],
) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}

// Fractal ridgelines and snow cut by slanting gullies above the city.
export function mountains() {
  const r = random(211);
  const values = Float32Array.from({ length: 65536 }, r);
  function n(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const s = (a: number, b: number) => values[(a & 255) + 256 * (b & 255)];
    return (
      (s(i, j) * (1 - u) + s(i + 1, j) * u) * (1 - v) +
      (s(i, j + 1) * (1 - u) + s(i + 1, j + 1) * u) * v
    );
  }
  return paint(4096, 1024, (c) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = gradient(c, 0, 707, [
      "#256796",
      "#559bd1",
      "#a6d2e8",
      "#ffe7ca",
    ]);
    c.fillRect(0, 0, w, h);
    const img = c.getImageData(0, 0, w, h);
    for (let x = 0; x < w; x++) {
      const high =
        584 -
        148 * n(x / 210, 1) -
        66 * n(x / 52, 2) -
        27 * n(x / 11, 5) -
        8 * n(x / 4, 4);
      const near =
        610 - 90 * n(x / 136, 4) - 36 * n(x / 30, 8) - 13 * n(x / 7, 3);
      for (let y = 120; y < 729; y++) {
        const p = 4 * (y * w + x);
        if (y < high) {
          const cloud = Math.max(
            0,
            n(x / 140, y / 25) * 0.46 +
              n(x / 55, y / 11) * 0.31 +
              n(x / 20, y / 6) * 0.16 +
              n(x / 6, y / 3) * 0.07 -
              0.56,
          );
          for (let k = 0; k < 3; k++)
            img.data[p + k] += (255 - img.data[p + k]) * cloud * 1.6;
          continue;
        }
        const front = y > near;
        const u =
          x +
          y * 0.42 +
          30 * n(x / 47, y / 46) +
          5 * n(x / 17, y / 9) +
          n(x / 4, y / 3) * 3;
        const l =
          n(u / 24, y / 75) * 0.32 +
          n(u / 9, y / 36) * 0.38 +
          n(u / 3, y / 10) * 0.21 +
          0.09 * r();
        const snow = front
          ? 0
          : Math.min(
              1,
              Math.max(0, (469 - y + (l - 0.5) * 140 + r() * 10) / 14),
            );
        const haze = Math.min(
          1,
          Math.max(0, (y - (front ? 502 : 406)) / (front ? 147 : 190)),
        );
        const b = (front ? 47 : 54) + l * 81 + snow * (77 + l * 45);
        for (let k = 0; k < 3; k++)
          img.data[p + k] =
            (b + k * 18 * (1 - snow)) * (1 - haze) + [239, 218, 191][k] * haze;
      }
    }
    // Cross the panorama seam on a continuous ridgeline.
    for (let i = 0; i < 192; i++) {
      const weight = (1 - Math.cos((Math.PI * i) / 192)) * 0.5;
      for (let y = 0; y < 711; y++)
        for (let k = 0; k < 3; k++) {
          const a = (y * w + i) * 4 + k,
            b = (y * w + w - 1 - i) * 4 + k;
          img.data[a] = img.data[a] * weight + img.data[b] * (1 - weight);
        }
    }
    c.putImageData(img, 0, 0);
    c.fillStyle = "#efdabf";
    c.fillRect(0, 711, w, 320);
  });
}

export function paving() {
  const r = random(513);
  return paint(512, 512, (c) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = "#594d43";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * 64,
          y = j * 64;
        c.fillStyle = ["#a1968b", "#999186", "#a49785", "#a59c92", "#a69b90"][
          Math.floor(r() * 5)
        ];
        c.fillRect(x + 1, y + 1, 63, 63);
        c.fillStyle = "#eadbc682";
        c.fillRect(x + 1, y + 1, 63, 1);
        c.fillStyle = "#685c5288";
        c.fillRect(x + 1, y + 62, 63, 2);
      }
    noise(c, 36, r);
  });
}
