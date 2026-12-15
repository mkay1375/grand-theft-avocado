import * as T from "three";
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
  const t = new T.CanvasTexture(el);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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
export function asphalt() {
  const t = paint(1024, 1024, (c) => {
    c.fillStyle = "#57565a";
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 1300; i++) {
      c.fillStyle = r() < 0.5 ? "#16131d08" : "#eee8df08";
      c.fillRect(r() * 1024, r() * 1024, r() * 55, r() * 200);
    }
    for (let i = 0; i < 40; i++) {
      let x = r() * 1024,
        y = r() * 1024;
      c.beginPath();
      c.moveTo(x, y);
      for (let j = 0; j < 20; j++)
        c.lineTo((x += r() * 12 - 5), (y += r() * 10));
      c.strokeStyle = "#1f181a55";
      c.lineWidth = r() * 2;
      c.stroke();
    }
    grain(c, 56);
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const words = [
  "کافه تهران",
  "فروشگاه آفتاب",
  "کتاب شهر",
  "نان و شیرینی",
  "داروخانه",
  "زعفران",
  "بانک ملت",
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
export function tree(i: number) {
  // Irregular clusters of sunlit leaves. The lower edge overlaps the 3D forks.
  return paint(512, 512, (c) => {
    const rng = random(980 + i);
    const hue = 72 + 9 * i;
    const lobes = Array.from({ length: 40 }, (_, j) => {
      const theta = rng() * 2 * Math.PI,
        rad = Math.sqrt(rng()),
        dx = Math.cos(theta) * rad,
        dy = Math.sin(theta) * rad,
        radius = 46 + rng() * 37;
      return {
        x: 256 + dx * (154 - 12 * i),
        y: 256 + dy * 157,
        radius,
        light: 23 - dy * 8 + rng() * 10,
        order: j * 0.03 - dy,
      };
    }).sort((a, b) => a.order - b.order);
    for (const { x, y, radius, light } of lobes) {
      for (let k = 0; k < 1100; k++) {
        const a = rng() * Math.PI * 2,
          d = Math.sqrt(rng()) * radius * (0.86 + rng() * 0.14),
          dx = Math.cos(a) * d,
          dy = Math.sin(a) * d,
          l = light - (12 * dy) / radius + rng() * 11;
        c.fillStyle = `hsl(${hue + rng() * 15},${30 + rng() * 24}%,${l}%)`;
        c.beginPath();
        c.ellipse(
          x + dx,
          y + dy,
          1 + rng() * 3,
          2 + rng() * 3,
          a,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
    }
  });
}

export function bark() {
  return paint(256, 512, (c) => {
    c.fillStyle = "#726256";
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 630; i++) {
      const x = r() * 256,
        y = r() * 600 - 80;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(
        x + r() * 11 - 5,
        y + 23,
        x + r() * 7 - 3,
        y + 42 + r() * 32,
      );
      c.lineWidth = r() * 9;
      c.strokeStyle = r() < 0.5 ? "#291c1244" : "#efe3c553";
      c.stroke();
    }
    grain(c, 45);
  });
}
export function sky(scene: T.Scene) {
  // Match the top of the panorama when looking upward at wide portrait FOVs.
  const zenith = "#2d6ca8";
  scene.background = new T.Color(zenith);
  const hash = (i: number, j: number) => {
    let a = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
    return a - Math.floor(a);
  };
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j;
    return (
      (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) +
      (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
    );
  }
  const t = paint(4096, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 735);
    g.addColorStop(0, zenith);
    g.addColorStop(0.54, "#77b6e0");
    g.addColorStop(0.86, "#ffe2ba");
    g.addColorStop(1, "#ffdea8");
    c.fillStyle = g;
    c.fillRect(0, 0, 4096, 1024);
    const img = c.getImageData(0, 0, 4096, 1024);
    for (let x = 0; x < 4096; x++) {
      const north = 0.5 - Math.cos((x / 4096) * Math.PI * 2) * 0.5;
      const peak =
        688 -
        122 * noise(x / 240, 4) -
        45 * noise(x / 65, 3) -
        17 * noise(x / 14, 1) -
        6 * noise(x / 4, 4) -
        153 * north;
      const ridge =
        peak * 0.26 +
        371 +
        64 * (1 - north) -
        48 * noise(x / 117, 9) -
        10 * noise(x / 13, 6);
      for (let y = 140; y < 750; y++) {
        const p = (y * 4096 + x) * 4;
        if (y > peak) {
          const close = y > ridge,
            d = y - (close ? ridge : peak),
            v =
              x +
              d * 0.28 +
              noise(x / 38, y / 30) * 16 +
              noise(x / 8, y / 19) * 3;
          const rock =
            0.46 * noise(v / 17, y / 43) +
            0.29 * noise(v / 6, y / 25) +
            0.25 * noise(v / 1.6, y / 7);
          const snow = close
            ? 0
            : Math.min(
                1,
                Math.max(
                  0,
                  (431 - y + 79 * (rock - 0.42) + 25 * noise(x / 7, y / 9)) /
                    18,
                ),
              );
          const light = rock * (close ? 70 : 96) + snow * (53 + 48 * rock);
          const haze = Math.min(1, Math.max(0, (y - 393) / 195)) ** 1.8;
          const shade = close ? 57 : 87;
          img.data[p] = (shade + light) * (1 - haze) + 233 * haze;
          img.data[p + 1] = (shade + 14 + light) * (1 - haze) + 216 * haze;
          img.data[p + 2] = (shade + 37 + light) * (1 - haze) + 189 * haze;
        } else {
          const cloud =
            Math.max(
              0,
              noise(x / 235, y / 44) * 0.55 +
                noise(x / 97, y / 22) * 0.28 +
                noise(x / 22, y / 8) * 0.17 -
                0.52,
            ) *
            2.1 *
            T.MathUtils.smoothstep(y, 140, 240);
          for (let j = 0; j < 3; j++)
            img.data[p + j] += (255 - img.data[p + j]) * cloud;
        }
      }
    }
    c.putImageData(img, 0, 0);
    const sun = c.createRadialGradient(1816, 423, 7, 1816, 423, 390);
    sun.addColorStop(0, "#ffffe9");
    sun.addColorStop(0.045, "#ffedbfc9");
    sun.addColorStop(0.35, "#ffdea65a");
    sun.addColorStop(1, "#ffe09600");
    c.fillStyle = sun;
    c.fillRect(0, 0, 4096, 1024);
  });
  const cyl = new T.CylinderGeometry(900, 900, 1414, 128, 1, true);
  cyl.scale(-1, 1, 1);
  const mesh = new T.Mesh(
    cyl,
    new T.MeshBasicMaterial({
      map: t,
      fog: false,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  mesh.renderOrder = -5;
  scene.add(mesh);
  mesh.position.y = 109;
  return mesh;
}
