import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paint } from "./art";
const mats = new Map<string, T.Material>();
function material(m: string | T.Material) {
  if (typeof m !== "string") return m;
  if (!mats.has(m))
    mats.set(m, new T.MeshStandardMaterial({ color: m, roughness: 0.65 }));
  return mats.get(m)!;
}
const cube = new T.BoxGeometry();
function add(
  group: T.Group,
  m: string | T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  geo: T.BufferGeometry = cube,
) {
  const mesh = new T.Mesh(geo, material(m));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}
function join(g: T.Group) {
  const by = new Map<T.Material, T.BufferGeometry[]>();
  for (const child of [...g.children]) {
    if (!(child instanceof T.Mesh)) continue;
    const m = child.material;
    if (!by.has(m)) by.set(m, []);
    child.updateMatrix();
    const geo = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();
    if (!geo.attributes.uv)
      geo.setAttribute(
        "uv",
        new T.Float32BufferAttribute(
          new Float32Array(geo.attributes.position.count * 2),
          2,
        ),
      );
    geo.applyMatrix4(child.matrix);
    by.get(m)!.push(geo);
    g.remove(child);
  }
  for (const [m, list] of by)
    add(g, m, 0, 0, 0, 1, 1, 1, mergeGeometries(list));
}
const plate = new T.MeshBasicMaterial({
  map: paint(256, 64, (c) => {
    c.fillStyle = "#fffeec";
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#19488b";
    c.fillRect(0, 0, 29, 64);
    c.fillStyle = "white";
    c.font = "bold 14px Arial";
    c.fillText("IR", 6, 52);
    c.fillStyle = "#16171b";
    c.fillRect(199, 0, 3, 64);
    c.font = "700 41px Vazirmatn";
    c.fillText("۲۱ ب ۷۵۳", 42, 45);
    c.font = "700 17px Vazirmatn";
    c.fillText("ایران", 210, 19);
    c.font = "700 32px Vazirmatn";
    c.fillText("۱۱", 213, 52);
  }),
});
const dark = "#111318",
  chrome = "#b4babd",
  rubber = "#19191b";
const glow = new T.MeshBasicMaterial({ color: 0xff2430 }),
  head = new T.MeshBasicMaterial({ color: 0xfff6d4 });
const shade = new T.MeshBasicMaterial({
  transparent: true,
  opacity: 0.83,
  depthWrite: false,
  map: paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 16, 64, 64, 64);
    g.addColorStop(0, "#000");
    g.addColorStop(0.64, "#000d");
    g.addColorStop(1, "#0000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }),
});
function contact(g: T.Group, w: number, d: number) {
  const s = add(g, shade, 0, 0.043, 0, w, d, 1, new T.PlaneGeometry());
  s.rotation.x = -Math.PI / 2;
  s.castShadow = s.receiveShadow = false;
}
const round = new RoundedBoxGeometry(1, 1, 1, 2, 0.15);
const glass = new T.MeshStandardMaterial({
  color: "#293641",
  metalness: 0.52,
  roughness: 0.19,
});
export function car(color: string, police = false, detail = true) {
  const body = new T.Group(),
    tires: T.Group[] = [];
  const paintwork = new T.MeshStandardMaterial({
    color,
    metalness: 0.27,
    roughness: 0.25,
  });
  function box(
    m: string | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    smooth = false,
  ) {
    return add(body, m, x, y, z, w, h, d, smooth ? round : cube);
  }
  // Each cross section defines depth, half-width, shoulder and roof line.
  function loft(m: T.Material, sections: number[][]) {
    const p: number[] = [],
      ix: number[] = [];
    sections.forEach(([z, w, b, t], j) => {
      const ring = [
        [-w * 0.92, b],
        [-w, b + 0.09],
        [-w * 0.99, t - 0.105],
        [-w * 0.91, t - 0.032],
        [-w * 0.68, t],
        [0, t + 0.021],
        [w * 0.68, t],
        [w * 0.91, t - 0.032],
        [w * 0.99, t - 0.105],
        [w, b + 0.09],
        [w * 0.92, b],
      ];
      for (const [x, y] of ring) p.push(x, y, z);
      for (let i = 0; j && i < 11; i++) {
        const a = j * 11 + i,
          b = j * 11 + ((i + 1) % 11);
        ix.push(a - 11, b, b - 11, a - 11, a, b);
      }
    });
    for (let i = 1; i < 10; i++) {
      const a = sections.length * 11 - 11;
      ix.push(0, i + 1, i, a, a + i, a + i + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    m.side = T.DoubleSide;
    add(body, m, 0, 0, 0, 1, 1, 1, geo);
  }
  loft(paintwork, [
    [-2.28, 0.91, 0.24, 0.63],
    [-2.04, 1, 0.21, 0.76],
    [-1.42, 1.02, 0.22, 0.85],
    [-0.79, 0.995, 0.21, 0.91],
    [0.66, 0.99, 0.21, 0.93],
    [1.45, 1.04, 0.21, 1],
    [2.12, 1, 0.23, 1.01],
    [2.26, 0.94, 0.33, 0.94],
  ]);
  loft(glass, [
    [-1.12, 0.91, 0.78, 0.9],
    [-0.35, 0.76, 0.83, 1.345],
    [0.22, 0.75, 0.86, 1.395],
    [0.78, 0.76, 0.89, 1.35],
    [1.66, 0.92, 0.905, 1.022],
  ]);
  box(paintwork, 0, 1.392, 0.23, 1.47, 0.085, 1.09, true);
  box(dark, 0, 0.22, 0, 1.99, 0.15, 4.52, true);
  box(dark, 0, 0.701, 2.24, 1.91, 0.236, 0.09, true);
  box(dark, 0, 0.304, 2.23, 1.85, 0.218, 0.14, true);
  box(dark, 0, 0.495, 2.275, 0.61, 0.173, 0.06, true);
  box(plate, 0, 0.5, 2.31, 0.53, 0.133, 0.01);
  box(chrome, 0, 0.737, 2.296, 0.14, 0.04, 0.021).rotation.z = 0.22;
  box(dark, 0, 0.983, 2.123, 1.94, 0.054, 0.21, true);
  if (detail) {
    for (let j = 0; j < 7; j++)
      box(
        "#242529",
        0,
        1.334 - j * 0.041,
        0.904 + j * 0.101,
        1.37 + j * 0.054,
        0.008,
        0.01,
      );
    box(glow, 0, 1.044, 1.65, 0.42, 0.024, 0.023);
    for (let j = -2; j < 3; j++)
      box(dark, j * 0.159, 0.205, 2.275, 0.033, 0.1, 0.11);
  }
  if (!detail) box(paintwork, 0, 1.439, 0.15, 1.4, 0.15, 1.52, true);

  box(dark, 0, 0.415, -2.262, 1.79, 0.283, 0.09, true);
  box(dark, 0, 0.162, -2.25, 2.035, 0.051, 0.2, true);
  for (const i of [-1, 1]) {
    box(
      paintwork,
      i * 0.798,
      1.171,
      1.16,
      0.105,
      0.094,
      1.05,
      true,
    ).rotation.x = 0.373;
    box(
      paintwork,
      i * 0.811,
      1.093,
      -0.695,
      0.08,
      0.105,
      0.95,
      true,
    ).rotation.x = -0.544;
    box(dark, i * 0.809, 1.106, 0.324, 0.075, 0.49, 0.107).rotation.z =
      0.24 * i;
    box(paintwork, i * 1.065, 1.004, -0.651, 0.28, 0.128, 0.21, true);
    box(dark, i * 1.06, 1.012, -0.539, 0.22, 0.085, 0.015, true);
    box(dark, i * 0.998, 0.248, 0, 0.087, 0.134, 2.38);
    box(chrome, i * 1, 0.825, 0.44, 0.022, 0.035, 0.194);
    box(head, i * 0.711, 0.623, -2.267, 0.45, 0.067, 0.067, true);
    for (const y of [0.688, 0.759])
      box(glow, i * 0.582, y, 2.29, 0.635, 0.028, 0.026, true);
    box(glow, i * 0.88, 0.724, 2.29, 0.046, 0.09, 0.024);
    box(glow, i * 0.8, 0.405, 2.274, 0.206, 0.025, 0.02);
    for (let j = 0; j < 2; j++) {
      const x = i * (0.621 + j * 0.17);
      add(
        body,
        chrome,
        x,
        0.273,
        2.277,
        0.082,
        0.14,
        0.082,
        new T.CylinderGeometry(1, 1, 1, 16),
      ).rotation.x = 1.571;
      add(
        body,
        dark,
        x,
        0.273,
        2.35,
        0.069,
        0.015,
        0.069,
        new T.CylinderGeometry(1, 1, 1, 16),
      ).rotation.x = 1.571;
    }
    for (const j of [-1, 1]) {
      const wheel = new T.Group();
      wheel.position.set(i * 0.927, 0.358, j * 1.427);
      body.add(wheel);
      tires.push(wheel);
      const disk = (rad: number, len: number, m: string, off: number) => {
        add(
          wheel,
          m,
          off * i,
          0,
          0,
          rad,
          len,
          rad,
          new T.CylinderGeometry(1, 1, 1, detail ? 32 : 12),
        ).rotation.z = 1.571;
      };
      disk(0.356, 0.257, rubber, 0);
      disk(0.264, 0.014, chrome, 0.13);
      disk(0.237, 0.018, dark, 0.134);
      for (let k = 0; k < (detail ? 7 : 3); k++)
        add(wheel, chrome, i * 0.15, 0, 0, 0.018, 0.455, 0.027).rotation.x =
          (k * Math.PI) / (detail ? 7 : 3);
      disk(0.071, 0.04, chrome, 0.15);
      join(wheel);
    }
    if (police) {
      box(dark, i * 0.3, 1.51, 0.15, 0.56, 0.11, 0.21);
      box("#175242", i * 1.004, 0.648, 0, 0.029, 0.25, 2.15);
    }
  }
  join(body);
  if (police) {
    box(
      new T.MeshBasicMaterial({ color: "#009dff" }),
      0.3,
      1.55,
      0.15,
      0.56,
      0.16,
      0.24,
    ).name = "blue";
    box(glow, -0.3, 1.55, 0.15, 0.56, 0.16, 0.24).name = "red";
  }
  contact(body, 3.8, 7.3);
  return { body, tires, paintwork };
}
export function person(color: string) {
  const body = new T.Group(),
    limbs: T.Group[] = [];
  const skin = "#ab7252",
    pants = "#233245";
  add(body, color, 0, 1.14, 0, 0.464, 0.635, 0.29, round);
  add(body, skin, 0, 1.599, 0, 0.26, 0.325, 0.28, round);
  add(body, "#231d1c", 0, 1.719, 0.016, 0.287, 0.175, 0.311, round);
  for (const i of [-1, 1]) {
    add(body, skin, i * 0.13, 1.603, 0, 0.043, 0.074, 0.061, round);
    add(body, "#302424", i * 0.053, 1.615, -0.139, 0.049, 0.015, 0.01);
  }
  if (color === "#232933") {
    add(body, "#111720", 0, 1.422, 0.133, 0.436, 0.198, 0.16, round);
    add(body, "#c7fa54", 0, 1.243, 0.151, 0.068, 0.084, 0.013, round);
    add(body, "#202a2c", 0, 1.245, 0.161, 0.037, 0.054, 0.012, round);
    add(body, "#202432", 0, 1.75, 0, 0.31, 0.16, 0.347, round);
    add(body, "#191a21", 0, 1.696, -0.147, 0.306, 0.026, 0.228, round);
  }

  add(body, "#231d1c", 0, 1.63, 0.118, 0.26, 0.186, 0.12);
  for (let i of [-1, 1])
    for (let arm of [false, true]) {
      const joint = new T.Group();
      joint.position.set(i * (arm ? 0.293 : 0.111), arm ? 1.39 : 0.896, 0);
      body.add(joint);
      limbs.push(joint);
      add(
        joint,
        arm ? color : pants,
        0,
        arm ? -0.16 : -0.39,
        0,
        0.168,
        arm ? 0.43 : 0.794,
        0.203,
        round,
      );
      if (arm) add(joint, skin, 0, -0.496, 0, 0.126, 0.31, 0.141, round);
      else add(joint, dark, 0, -0.79, -0.063, 0.192, 0.154, 0.341, round);
    }
  contact(body, 1.2, 1.1);
  return { body, limbs };
}
