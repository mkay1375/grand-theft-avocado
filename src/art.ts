export function random(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const r = random(98);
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
function grain(c: CanvasRenderingContext2D, amount: number) {
  const img = c.getImageData(0, 0, c.canvas.width, c.canvas.height),
    p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    const d = (r() + r() - 1) * amount;
    for (let j = i; j < i + 3; j++) p[j] += d;
  }
  c.putImageData(img, 0, 0);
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
export function facade(i: number, floors: number) {
  const height = 128 * (floors + 1),
    base = height - 128;
  return paint(512, height, (c) => {
    const stone = [
      "#d9b795",
      "#c5b9ab",
      "#e7d6bc",
      "#ad7a5a",
      "#b9ac94",
      "#d4c6ad",
    ][i % 6];
    c.fillStyle = stone;
    c.fillRect(0, 0, 512, height);
    const brick = i % 3 === 0,
      sw = brick ? 24 : 57,
      sh = brick ? 8 : 23;
    for (let y = 0; y < height; y += sh)
      for (let x = brick && y % (2 * sh) === 0 ? -12 : 0; x < 512; x += sw) {
        c.strokeStyle = brick ? "#ffeac355" : "#47382938";
        c.strokeRect(x, y, sw, sh);
        c.fillStyle = `rgba(77,45,33,${r() * (brick ? 0.21 : 0.07)})`;
        c.fillRect(x, y, sw, sh);
      }
    function pane(x: number, y: number, w: number, h: number, shop = false) {
      c.fillStyle = "#3f362fee";
      c.fillRect(x - 4, y - 4, w + 8, h + 9);
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, shop ? "#5d757f" : "#7694a4");
      g.addColorStop(0.58, "#424548");
      g.addColorStop(1, "#1d242b");
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      // Layer skyline reflections over individual shades and warm shop interiors.
      for (let j = 0; j < w - 15; j += 16) {
        const roof = h * (0.26 + 0.38 * r());
        c.fillStyle = "#121a204f";
        c.fillRect(x + j, y + roof, 16, h - roof);
        c.fillStyle = "#dcc6a653";
        for (let v = roof + 3; v < h - 4; v += 9)
          if (r() > 0.55) c.fillRect(x + j + 3, y + v, 6, 3);
      }
      if (shop) {
        c.fillStyle = "#f1ca8c";
        c.fillRect(x + 5, y + 13, w - 10, 2);
        for (let k = 0; k < 4; k++) {
          c.fillStyle = "#141a20c7";
          c.fillRect(x + 7, y + 36 + 10 * k, w - 14, 4);
          for (let j = 9; j < w - 12; j += 7) {
            c.fillStyle = ["#e3bd89a1", "#b3775680", "#8868479c", "#ccd6d07a"][
              Math.floor(r() * 4)
            ];
            c.fillRect(x + j, y + 30 + 10 * k, 4, 6);
          }
        }
      } else if (r() > 0.45) {
        const wide = r() * w,
          drop = r() * h * 0.68;
        c.fillStyle = "#c8c0ab73";
        c.fillRect(x, y, wide, h);
        for (let j = 0; j < drop; j += 4) {
          c.fillStyle = "#c3b9a2c9";
          c.fillRect(x, y + j, w, 3);
        }
      }
      c.fillStyle = "#cbe0e612";
      c.beginPath();
      c.moveTo(x, y + h);
      c.lineTo(x + w * 0.7, y);
      c.lineTo(x + w, y);
      c.lineTo(x + w * 0.3, y + h);
      c.fill();
      for (let j = 0; j < w; j += shop ? 40 : 32) {
        c.fillStyle = "#1a2024";
        c.fillRect(x + j, y, 3, h);
        c.fillStyle = "#b6b9b4";
        c.fillRect(x + j + 3, y, 1, h);
      }
      c.fillStyle = "#101216a8";
      c.fillRect(x, y, w, 11);
      c.fillRect(x, y + 21, w, 3);
      c.fillStyle = "#f6eee1";
      c.fillRect(x - 5, y + h + 3, w + 10, 3);
      c.fillStyle = "#211b1a66";
      c.fillRect(x - 3, y + h + 6, w + 10, 5);
    }
    function shade(y: number, h: number) {
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "#171315a8");
      g.addColorStop(1, "#271e1900");
      c.fillStyle = g;
      c.fillRect(0, y, 512, h);
    }
    for (let y = 0; y < base; y += 128) {
      if (i % 3 === 2) {
        pane(15, y + 16, 482, 93);
      } else for (let x = 0; x < 512; x += 128) pane(x + 15, y + 22, 98, 79);
      c.fillStyle = stone;
      c.fillRect(0, y - 7, 512, 7);
      c.fillStyle = "#eadcd1";
      c.fillRect(0, y - 7, 512, 2);
      shade(y, i % 3 === 2 ? 27 : 16);
      if (i % 3 === 1) {
        c.fillStyle = "#2a2a27";
        c.fillRect(127, y + 69, 258, 5);
        for (let x = 127; x < 385; x += 9) c.fillRect(x, y + 70, 2, 41);
        c.fillStyle = stone;
        c.fillRect(120, y + 110, 272, 18);
        c.fillStyle = "#28221977";
        c.fillRect(120, y + 110, 272, 3);
      }
    }
    c.fillStyle = "#3a3937";
    c.fillRect(0, base, 512, 128);
    for (let j = 0; j < 2; j++) {
      const left = 256 * j;
      pane(left + 7, base + 43, 240, 81, true);
      c.fillStyle = ["#9a2e26", "#20584c", "#2d4458", "#312d2b", "#215381"][
        (i + j * 3) % 5
      ];
      c.fillRect(left + 3, base, 250, 42);
      c.fillStyle = "#eadfbf";
      c.fillRect(left + 3, base + 40, 250, 2);
      c.fillStyle = "#fff";
      c.textAlign = "center";
      c.font = "700 26px Vazirmatn";
      c.fillText(words[(i + j * 3) % words.length], 128 + left, base + 29);
    }
    shade(base + 42, 27);
    grain(c, 12);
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
