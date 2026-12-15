import { facade, paint, sign } from "./art";
import { things, dist, type Thing } from "./city";
import { Batch } from "./batches";
import { Shape } from "./geometry";
import { streets } from "./streets";
import { surface, mapped, blend } from "./render";
import { trees } from "./trees";
import { landmarks } from "./landmarks";

export function detail(distance: number) {
  return distance < 30 ? 0 : distance < 80 ? 1 : distance < 180 ? 2 : 3;
}
export async function districts() {
  const batches: Batch[] = [];
  const grove = trees(batches);
  const road = streets(),
    landmark = landmarks(batches);
  const batch = (mesh: Batch["mesh"], reflect = false) => {
    const b = new Batch(mesh, reflect);
    batches.push(b);
    return b;
  };
  const neutral = surface("trim", "#ffffff", undefined, 0.64, 0.11);
  const materials = [
    "brick_wall_02",
    "stone_tile_wall",
    "cracked_concrete_02",
  ].map((name) => mapped(name));
  const windows = blend(
    surface("reflecting windows", "#547088", undefined, 0.12, 0.46),
  );
  windows.alpha = 0.24;
  const lamps = surface("shop lighting", "#ffdb95");
  lamps.unlit = true;
  const plaster = "#e2d6c1",
    charcoal = "#282930";
  const interiors = new Map<number, Batch>(),
    details = new Map<number, Batch[]>();
  const floors = [3, 5, 7, 12];
  const roof = batch(
    new Shape()
      .box(plaster, 0, 0, 0, 16.45, 0.34, 16.45)
      .box("#9a948b", 1, 1.08, -1, 6.6, 2.1, 5.2)
      .box("#484746", 2, 3.83, -2, 0.08, 4.1, 0.08)
      .box("#484746", 2, 5.5, -2, 1.75, 0.064, 0.07)
      .mesh(neutral),
    true,
  );
  function building(o: Thing, lod: number) {
    const type = o.h < 17 ? 0 : o.h < 24 ? 1 : o.h < 32 ? 2 : 3;
    const count = floors[type],
      id = o.style + type * 4;
    const w = o.w / 16,
      h = o.h / (count + 1) / 3.45,
      d = o.d / 16;
    if (!interiors.has(id)) {
      const mat = surface("facade" + id, "#ffffff", facade(id, count));
      const shape = new Shape().box(
        "#ffffff",
        0,
        (count + 1) * 1.725,
        0,
        16,
        (count + 1) * 3.45,
        16,
      );
      interiors.set(id, batch(shape.mesh(mat), true));
    }
    interiors.get(id)!.add(o, w, h, d);
    if (lod === 3) return;
    roof.add(o, w, 1, d, o.a, o.h);
    if (lod > 1) return;
    const key = id * 2 + lod;
    if (!details.has(key)) {
      const masonry = new Shape(),
        frames = new Shape(),
        glass = new Shape(),
        lights = new Shape();
      // All four sides use the same local frontage. Relief stands proud
      // of the backing rooms so the recessed glazing has real depth.
      for (let side = 0; side < 4; side++) {
        const s = [0, 1, 0, -1][side],
          c = [1, 0, -1, 0][side];
        function box(
          g: Shape,
          tint: string,
          x: number,
          y: number,
          z: number,
          width: number,
          height: number,
          depth: number,
        ) {
          g.box(
            tint,
            c * x + s * (8 + z),
            y,
            c * (8 + z) - s * x,
            s ? depth : width,
            height,
            s ? width : depth,
            width / 3.2,
            height / 3.2,
          );
        }
        const trim = (
          x: number,
          y: number,
          z: number,
          width: number,
          height: number,
          depth: number,
          tint = charcoal,
        ) => box(frames, tint, x, y, z, width, height, depth);
        const wall = (
          x: number,
          y: number,
          z: number,
          width: number,
          height: number,
          depth: number,
        ) => box(masonry, "#ffffff", x, y, z, width, height, depth);
        function pane(
          x: number,
          y: number,
          z: number,
          width: number,
          height: number,
        ) {
          const p = (u: number, v: number): [number, number, number] => [
            c * (x + u) + s * (8 + z),
            y + v,
            c * (8 + z) - s * (x + u),
          ];
          const a = width / 2,
            b = height / 2;
          glass.quad(p(-a, -b), p(a, -b), p(a, b), p(-a, b));
        }
        trim(0, 3.46, 0.23, 16.08, 0.14, 0.56, plaster);
        trim(0, 2.29, 0.36, 16.01, 0.105, 0.83);
        trim(0, 0.06, 0.26, 16.02, 0.17, 0.7, "#93897e");
        for (const x of [-7.93, 0, 7.93]) wall(x, 1.72, 0.18, 0.32, 3.46, 0.47);
        for (const x of [-4, 4]) {
          pane(x, 1.18, 0.23, 7.63, 2.08);
          for (const j of [-2, 0, 2])
            trim(x + j, 1.15, 0.251, 0.055, 2.21, 0.079);
          if (!lod) {
            for (const k of [-2.7, -0.87, 0.87, 2.7])
              box(lights, "#ffffff", x + k, 2.149, 0.131, 1.14, 0.044, 0.09);
            const shop = (id + (x > 0 ? 3 : 0)) % 10;
            if (shop === 4) {
              trim(x - 3.31, 2.881, 0.26, 0.891, 0.885, 0.51, "#146442");
              for (const cross of [true, false])
                box(
                  lights,
                  "#63ff9c",
                  x - 3.31,
                  2.88,
                  0.535,
                  cross ? 0.192 : 0.72,
                  cross ? 0.72 : 0.192,
                  0.043,
                );
            }
            if ([0, 3, 7].includes(shop)) {
              for (let k = 0; k < 14; k++) {
                const cloth =
                  k % 2 ? "#ded3ad" : shop === 0 ? "#244848" : "#9d362a";
                trim(
                  x - 3.54 + 0.543 * k,
                  2.241,
                  0.575,
                  0.548,
                  0.14,
                  1.15,
                  cloth,
                );
                trim(
                  x - 3.54 + 0.543 * k,
                  2.125,
                  1.14,
                  0.548,
                  0.21,
                  0.047,
                  cloth,
                );
              }
            }
            for (const k of [-2.79, 2.79]) {
              trim(
                x + k,
                0.41,
                0.114,
                1.33,
                0.655,
                0.186,
                shop % 2 ? "#623a2a" : "#3e423c",
              );
              trim(x + k, 0.758, 0.115, 1.39, 0.04, 0.193, "#c1a677");
              for (let n = 0; n < 6; n++)
                trim(
                  x + k + (n - 2.5) * 0.208,
                  0.863,
                  0.102,
                  0.143,
                  n % 2 ? 0.235 : 0.311,
                  0.132,
                  ["#d69d4c", "#9f4432", "#72824b", "#e1cfad"][(n + shop) % 4],
                );
            }
            trim(x - 0.18, 1.15, 0.31, 0.047, 0.5, 0.078, "#e4dbc9");
            trim(x + 0.18, 1.15, 0.31, 0.047, 0.5, 0.078, "#e4dbc9");
            if ((side + id) % 4 === 0 && x > 0) {
              for (let j = 0; j < 20; j++)
                trim(
                  x,
                  2.23 - j * 0.063,
                  0.328,
                  7.71,
                  0.062,
                  0.034,
                  j % 2 ? "#999385" : "#888479",
                );
            }
          }
        }
        for (let floor = 1; floor <= count; floor++) {
          const y = floor * 3.45;
          wall(0, y + 0.376, 0.074, 16.08, 0.76, 0.19);
          wall(0, y + 3.16, 0.074, 16.08, 0.58, 0.19);
          for (const x of [-8, -4, 0, 4, 8]) {
            if (x !== -8 && x !== 8 && id % 3 === 2) continue;
            wall(
              x,
              y + 1.815,
              0.07,
              Math.abs(x) === 8 ? 0.34 : 0.72,
              2.13,
              0.18,
            );
          }
          if (!lod) {
            pane(0, y + 1.8, 0.031, 15.46, 2.1);
            trim(0, y + 0.738, 0.166, 16, 0.066, 0.23, plaster);
            if ((floor + side + id) % 3 === 1) {
              const off = (floor % 2 === 0 ? 1 : -1) * 5.7;
              trim(off, y + 0.44, 0.38, 1.14, 0.67, 0.55, "#bbb7a9");
              for (let j = 0; j < 7; j++)
                trim(
                  off + 0.09,
                  y + 0.218 + j * 0.074,
                  0.66,
                  0.79,
                  0.034,
                  0.038,
                  "#524e4a",
                );
              trim(off - 0.42, y + 0.48, 0.665, 0.11, 0.104, 0.029, "#284f73");
            }
          }
          if (id % 3 === 1 || (id % 3 === 2 && floor % 2 === 1)) {
            const width = id % 3 === 1 ? 8.3 : 5.1;
            const x = id % 3 === 1 ? 0 : 3.72;
            trim(x, y + 0.04, 0.62, width, 0.21, 1.3, plaster);
            for (const dy of [0.24, 1.09])
              trim(x, y + dy, 1.22, width, 0.055, 0.065);
            for (let j = 0; j <= 12; j++)
              trim(x + (j / 12 - 0.5) * width, y + 0.59, 1.22, 0.048, 1, 0.048);
            if (!lod) {
              for (const dir of [-1, 1])
                trim(x + (dir * width) / 2, y + 1.09, 0.67, 0.045, 0.057, 1.14);
              trim(x - 1.6, y + 0.29, 0.82, 1.01, 0.36, 0.37, "#975034");
              trim(x - 1.6, y + 0.54, 0.82, 1.06, 0.21, 0.38, "#486529");
            }
          }
        }
      }
      const parts = [
        batch(masonry.mesh(materials[id % 3])),
        batch(frames.mesh(neutral)),
      ];
      if (!lod)
        parts.push(
          batch(glass.mesh(windows, false)),
          batch(lights.mesh(lamps, false, false)),
        );
      details.set(key, parts);
    }
    for (const b of details.get(key)!) b.add(o, w, h, d);
  }
  const lamp = batch(
    new Shape()
      .box("#4c4a49", 0, 4.5, 0, 0.146, 9, 0.146)
      .box("#565659", -1.65, 9, 0, 3.43, 0.147, 0.15)
      .box("#35353a", -3.43, 9, 0, 1.23, 0.26, 0.46)
      .box("#ffeec2", -3.43, 8.85, 0, 1.14, 0.04, 0.411)
      .mesh(neutral),
  );
  const post = batch(
    new Shape()
      .box("#575857", 0, 3.3, 0, 0.26, 6.6, 0.26)
      .box("#545657", -3.3, 6.6, -0.162, 6.78, 0.26, 0.24)
      .box("#676661", -4, 6.6, 0, 6.6, 2.24, 0.15)
      .mesh(neutral),
  );
  const board = batch(
    new Shape()
      .quad(
        [-7.25, 5.5, 0.11],
        [-0.75, 5.5, 0.11],
        [-0.75, 7.7, 0.11],
        [-7.25, 7.7, 0.11],
      )
      .mesh(surface("Tajrish", "#ffffff", sign(0)), false),
  );
  const grate = batch(
    new Shape().flat(0, -0.024, 0, 1.81, 1.81).mesh(
      surface(
        "grate",
        "#ffffff",
        paint(128, 128, (c) => {
          c.fillStyle = "#40342a";
          c.fillRect(0, 0, 128, 128);
          c.strokeStyle = "#756f61";
          c.lineWidth = 3;
          for (let i = 0; i < 42; i++) {
            const a = (i * Math.PI) / 21;
            c.beginPath();
            c.moveTo(64, 64);
            c.lineTo(64 + 100 * Math.cos(a), 64 + 100 * Math.sin(a));
            c.stroke();
          }
          c.fillStyle = "#433e32";
          c.beginPath();
          c.arc(64, 64, 33, 0, Math.PI * 2);
          c.fill();
        }),
      ),
      false,
    ),
  );
  const vegetation = await grove;
  const cells = new Map<string, Thing[]>();
  for (const o of things) {
    const key = Math.floor(o.x / 100) + "/" + Math.floor(o.z / 100);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(o);
  }
  let px = Infinity,
    pz = Infinity;
  return (x: number, z: number, time: number, changed: boolean) => {
    road(x, z);
    if (changed || dist(x, z, px, pz) > 2.5) {
      px = x;
      pz = z;
      for (let i = Math.floor(x / 100) - 4; i <= Math.floor(x / 100) + 4; i++)
        for (
          let j = Math.floor(z / 100) - 4;
          j <= Math.floor(z / 100) + 4;
          j++
        ) {
          const items = cells.get(i + "/" + j);
          if (!items) continue;
          for (const o of items) {
            const distance = dist(x, z, o.x, o.z);
            if (
              distance > 390 ||
              (o.hp <= 0 && (o.drop === 0 || o.drop >= o.h + 4))
            )
              continue;
            const lod = detail(distance);
            if (o.landmark) landmark(o);
            else if (o.kind === "building") building(o, lod);
            else if (o.kind === "tree") {
              if (lod < 2) grate.add(o);
              vegetation.plant(o, lod);
            } else if (o.kind === "lamp" && lod < 3)
              lamp.add(o, 1, 1, 1, o.a + (o.style < 0 ? Math.PI : 0));
            else if (o.kind === "sign") {
              post.add(o);
              board.add(o);
            }
          }
        }
      for (const b of batches) b.upload();
    }
    vegetation.wind(time);
  };
}
