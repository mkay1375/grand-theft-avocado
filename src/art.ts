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
export function facade(i: number) {
  return paint(512, 1024, (c) => {
    const stone = [
      "#d9b795",
      "#c5b9ab",
      "#f5e1bf",
      "#a6795e",
      "#b9ac94",
      "#e8d5c6",
    ][i % 6];
    c.fillStyle = stone;
    c.fillRect(0, 0, 512, 1024);
    for (let y = 0; y < 1024; y += 16)
      for (let x = 0; x < 512; x += 48) {
        c.strokeStyle = "#45302425";
        c.strokeRect(x, y, 48, 16);
        c.fillStyle = "rgba(77,45,33," + r() * 0.085 + ")";
        c.fillRect(x, y, 48, 16);
      }
    function window(x: number, y: number, w: number, h: number) {
      c.fillStyle = "#342e2a99";
      c.fillRect(x - 5, y - 4, w + 10, h + 10);
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, r() > 0.65 ? "#1a2028" : "#3e4b54");
      g.addColorStop(1, r() > 0.85 ? "#f0b575" : "#889da2");
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      if (r() > 0.55) {
        c.fillStyle = "#ecd9c576";
        c.fillRect(x, y, w * r(), h);
      }
      for (let j = 0; j < w; j += 30) {
        c.fillStyle = "#161d22";
        c.fillRect(x + j, y, 3, h);
        c.fillStyle = "#d5cfc4";
        c.fillRect(x + j + 3, y, 1, h);
      }
      c.fillStyle = "#0005";
      c.fillRect(x, y, w, 12);
      c.fillRect(x, y + 21, w, 3);
      c.fillStyle = "#fff9";
      c.fillRect(x - 5, y + h + 3, w + 10, 4);
    }
    for (let y = 0; y < 875; y += 125) {
      for (let x = 0; x < 512; x += 128)
        window(x + 12, y + 22, i % 3 === 0 ? 102 : 88, 78);
      c.fillStyle = "#140c0738";
      c.fillRect(0, y, 512, 10);
      c.fillStyle = stone;
      c.fillRect(0, y - 6, 512, 7);
      if (i % 3 == 1) {
        c.fillStyle = "#242830";
        c.fillRect(120, y + 69, 260, 5);
        for (let x = 120; x < 380; x += 9) c.fillRect(x, y + 70, 2, 41);
        c.fillStyle = stone;
        c.fillRect(115, y + 110, 270, 18);
        c.fillStyle = "#0006";
        c.fillRect(115, y + 128, 270, 12);
      }
    }
    c.fillStyle = "#262526";
    c.fillRect(0, 875, 512, 149);
    for (let j = 0; j < 2; j++) {
      window(7 + 256 * j, 921, 240, 100);
      c.fillStyle = ["#a62720", "#236156", "#253754", "#1d2224", "#255381"][
        (i + j * 3) % 5
      ];
      c.fillRect(j * 256 + 3, 877, 250, 48);
      c.fillStyle = "#ffffff";
      c.textAlign = "center";
      c.font = "700 30px Vazirmatn";
      c.fillText(words[(i + j * 3) % words.length], 128 + j * 256, 911);
    }
    grain(c, 16);
  });
}
export function tree(i: number) {
  return paint(512, 768, (c) => {
    function branch(
      x: number,
      y: number,
      a: number,
      len: number,
      w: number,
      n: number,
    ) {
      const u = x + len * Math.sin(a),
        v = y - len * Math.cos(a);
      c.lineCap = "round";
      c.lineWidth = w;
      c.strokeStyle = "#564437";
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
      c.strokeStyle = "#b29770";
      c.lineWidth = w * 0.26;
      c.stroke();
      if (n > 0) {
        for (let j = -1; j <= 1; j++)
          branch(
            u,
            v,
            a + j * (0.27 + r() * 0.5) + r() * 0.3 - 0.15,
            len * (0.51 + r() * 0.33),
            w * 0.59,
            n - 1,
          );
      } else {
        const light = r() * 17 + 16;
        for (let k = 0; k < 250; k++) {
          const rad = Math.sqrt(r()) * 69,
            angle = r() * 6.28,
            dx = Math.sin(angle) * rad,
            dy = Math.cos(angle) * rad;
          c.fillStyle =
            "hsl(" +
            (68 + i * 9 + r() * 12) +
            ",43%," +
            (light - dy * 0.27 + r() * 9) +
            "%)";
          c.beginPath();
          c.ellipse(u + dx, v + dy, 2 + r() * 4, 2 + r() * 3, r() * 3, 0, 7);
          c.fill();
        }
      }
    }
    branch(256, 776, 0, 212, 25, 5);
    // Feather foliage where it reaches the edge of a billboard.
    c.globalCompositeOperation = "destination-in";
    const mask = c.createRadialGradient(256, 270, 180, 256, 270, 260);
    mask.addColorStop(0, "white");
    mask.addColorStop(1, "#fff0");
    c.fillStyle = mask;
    c.fillRect(0, 0, 512, 430);
  });
}
export function sky(scene: T.Scene) {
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
    g.addColorStop(0, "#2d6ca8");
    g.addColorStop(0.54, "#77b6e0");
    g.addColorStop(0.86, "#ffe2ba");
    g.addColorStop(1, "#ffdea8");
    c.fillStyle = g;
    c.fillRect(0, 0, 4096, 1024);
    const img = c.getImageData(0, 0, 4096, 1024);
    for (let x = 0; x < 4096; x++) {
      const peak =
        594 -
        114 * noise(x / 240, 4) -
        45 * noise(x / 65, 3) -
        17 * noise(x / 14, 1) -
        6 * noise(x / 4, 4) +
        54 * Math.cos((x / 4096) * 6.28);
      for (let y = 220; y < 750; y++) {
        const p = (y * 4096 + x) * 4;
        if (y > peak) {
          const d = y - peak,
            snow = Math.max(
              0,
              Math.min(
                1,
                (458 - peak - d * 0.64 + 25 * noise(x / 12, y / 12)) / 23,
              ),
            );
          const v = x + d * 0.35 + noise(x / 45, y / 50) * 33;
          const l =
            noise(v / 32, y / 75) * 0.5 +
            noise(v / 8, y / 30) * 0.3 +
            noise(v / 2, y / 6) * 0.2;
          const f = Math.min(1, d / 245),
            shade = 80 * l + snow * 90 * l;
          img.data[p] = 92 + shade + f * 72;
          img.data[p + 1] = 106 + shade + f * 50;
          img.data[p + 2] = 134 + shade + f * 19;
        } else {
          const cloud =
            Math.max(
              0,
              noise(x / 235, y / 44) * 0.55 +
                noise(x / 97, y / 22) * 0.28 +
                noise(x / 22, y / 8) * 0.17 -
                0.52,
            ) * 2.1;
          for (let j = 0; j < 3; j++)
            img.data[p + j] += (255 - img.data[p + j]) * cloud;
        }
      }
    }
    c.putImageData(img, 0, 0);
    const sun = c.createRadialGradient(1840, 431, 12, 1840, 431, 490);
    sun.addColorStop(0, "#ffffe9");
    sun.addColorStop(0.07, "#ffedbfc9");
    sun.addColorStop(0.4, "#ffdea662");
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
