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
// Called by car() after the embedded Vazirmatn face has loaded. Draw
// each field separately, since mixing RTL letters and numbers in a single
// canvas string can move the letter to the far end of the plate.
let vehicleIndex = 0;
function registration(police: boolean) {
  const id = vehicleIndex++;
  const digits = (n: number) =>
    String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const map = paint(512, 112, (c) => {
    c.fillStyle = police ? "#13613a" : "#fcfcf5";
    c.fillRect(0, 0, 512, 112);
    c.fillStyle = "#143e8f";
    c.fillRect(0, 0, 51, 112);
    for (const [j, shade] of ["#18914c", "#fff", "#cd2227"].entries()) {
      c.fillStyle = shade;
      c.fillRect(7, 11 + 7 * j, 37, 7);
    }
    c.fillStyle = "white";
    c.textAlign = "center";
    c.font = "bold 16px Arial";
    c.fillText("I.R.", 25, 77);
    c.fillText("IRAN", 25, 96);
    c.fillStyle = police ? "#fff" : "#101017";
    c.fillRect(404, 0, 4, 112);
    function field(text: string, x: number, y: number, w: number, h: number) {
      c.font = "700 112px Vazirmatn";
      const m = c.measureText(text);
      c.save();
      c.translate(x, y);
      c.scale(
        w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight),
        h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent),
      );
      c.fillText(
        text,
        (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
        (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
      );
      c.restore();
    }
    field(digits(11 + ((10 + id * 17) % 89)), 113, 56, 95, 78);
    field(police ? "پ" : "بدسقم"[id % 5], 201, 60, 58, 60);
    field(digits(111 + ((642 + id * 71) % 889)), 319, 56, 145, 78);
    field("ایران", 460, 23, 75, 32);
    field(digits(11 * (1 + (id % 4))), 460, 75, 74, 56);
  });
  return new T.MeshBasicMaterial({ map });
}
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
  s.name = "contact";
  s.rotation.x = -Math.PI / 2;
  s.castShadow = s.receiveShadow = false;
}
const round = new RoundedBoxGeometry(1, 1, 1, 1, 0.19);
// Static street panorama for glossy reflections. Three prefilters the shared
// map once; changing the car or camera angle moves the reflected skyline.
const street = paint(1024, 512, (c) => {
  const sky = c.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#5089bf");
  sky.addColorStop(0.45, "#fff3de");
  sky.addColorStop(0.51, "#e4d7bf");
  sky.addColorStop(0.54, "#514a44");
  sky.addColorStop(1, "#27262a");
  c.fillStyle = sky;
  c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 32; i++) {
    if (i % 16 < 2 || i % 16 > 13) continue;
    const h = 36 + Math.floor(52 * (1 + Math.cos(i * 2.5)));
    c.fillStyle = ["#54483d", "#8d9297", "#ddc7a6", "#414349"][i % 4];
    c.fillRect(32 * i, 262 - h, 32, h);
    c.fillStyle = "#172331";
    for (let y = 256 - h; y < 250; y += 14)
      c.fillRect(32 * i + 3, y + 10, 26, 8);
  }
});
street.mapping = T.EquirectangularReflectionMapping;
const metallic = new T.MeshStandardMaterial({
  color: "#bfc5ca",
  envMap: street,
  metalness: 0.9,
  roughness: 0.21,
});
const glass = new T.MeshStandardMaterial({
  color: "#556d7d",
  envMap: street,
  metalness: 0.96,
  roughness: 0.084,
});
export function car(color: string, police = false, detail = true) {
  // Only the sprung chassis pitches and rolls. The tires and contact
  // shadow follow the car's heading but stay level with the road.
  const root = new T.Group(),
    body = new T.Group(),
    tires: T.Group[] = [];
  root.add(body);
  const paintwork = new T.MeshPhysicalMaterial({
    color,
    envMap: street,
    metalness: 0.35,
    roughness: 0.27,
    clearcoat: 0.92,
    clearcoatRoughness: 0.09,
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
      // Taper the bevel on shallow sections to keep the ring convex.
      const bevel = Math.min(1, (t - b) / 0.26);
      const ring = [
        [-w * 0.92, b],
        [-w, b + 0.09 * bevel],
        [-w * 0.99, t - 0.105 * bevel],
        [-w * 0.91, t - 0.032 * bevel],
        [-w * 0.68, t],
        [0, t + 0.021],
        [w * 0.68, t],
        [w * 0.91, t - 0.032 * bevel],
        [w * 0.99, t - 0.105 * bevel],
        [w, b + 0.09 * bevel],
        [w * 0.92, b],
      ];
      for (const [x, y] of ring) p.push(x, y, z);
      for (let i = 0; j && i < 11; i++) {
        const a = j * 11 + i,
          b = j * 11 + ((i + 1) % 11);
        ix.push(a - 11, b, b - 11, a - 11, a, b);
      }
    });
    // Give the end panels independent normals so they reflect straight
    // across, without bending into the hood, side panels or trunk.
    const a = p.length / 3;
    p.push(...p.slice(0, 33), ...p.slice(-33));
    for (let i = 1; i < 10; i++) {
      ix.push(a, a + i, a + i + 1, a + 11, a + 12 + i, a + 11 + i);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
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
  loft(paintwork, [
    [-0.415, 0.72, 1.285, 1.364],
    [-0.185, 0.742, 1.307, 1.408],
    [0.255, 0.743, 1.329, 1.427],
    [0.673, 0.74, 1.318, 1.409],
    [0.845, 0.716, 1.305, 1.371],
  ]);
  box(dark, 0, 0.22, 0, 1.88, 0.15, 4.46, true);
  box(dark, 0, 0.719, 2.24, 1.901, 0.197, 0.09, true);
  box(dark, 0, 0.296, 2.225, 1.85, 0.188, 0.14, true);
  // One outward-facing plane per end, clear of the bumper and the grille.
  const plate = registration(police);
  for (const side of [-1, 1]) {
    const y = side === 1 ? 0.506 : 0.413;
    const z = side === 1 ? 2.268 : -2.302;
    box(dark, 0, y, z, 0.657, 0.17, 0.06, true);
    add(
      body,
      plate,
      0,
      y,
      z + 0.032 * side,
      0.616,
      0.135,
      1,
      new T.PlaneGeometry(),
    ).rotation.y = side > 0 ? 0 : Math.PI;
  }
  for (const i of [-1, 1]) {
    box(metallic, i * 0.033, 0.719, 2.296, 0.097, 0.028, 0.021).rotation.z =
      i * 0.573;
  }
  if (detail) {
    // Rear diffuser, trunk lip and a small roof antenna.
    box(dark, 0, 1.004, 2.17, 1.79, 0.043, 0.17, true);
    box(paintwork, 0, 1.028, 2.178, 1.811, 0.037, 0.169, true);
    box(dark, 0, 1.455, 0.594, 0.066, 0.082, 0.194, true).rotation.x = -0.3;
    box(dark, 0, 1.036, 1.658, 0.486, 0.041, 0.033);
    box(glow, 0, 1.036, 1.676, 0.42, 0.022, 0.012);
    for (let j = -2; j < 3; j++)
      box(dark, j * 0.159, 0.231, 2.265, 0.029, 0.114, 0.128);
  }
  box(dark, 0, 0.415, -2.262, 1.79, 0.283, 0.09, true);
  box(dark, 0, 0.162, -2.223, 1.955, 0.051, 0.191, true);
  box(paintwork, 0, 0.222, -2.219, 1.865, 0.091, 0.158, true);
  if (detail)
    for (let j = 0; j < 5; j++) {
      box(metallic, 0, 0.316 + j * 0.047, -2.31, 1.57, 0.008, 0.012);
    }
  for (const i of [-1, 1]) {
    const stripe = (
      m: T.Material | string,
      r: number,
      ...points: [number, number, number][]
    ) => {
      const curve = new T.CatmullRomCurve3(
        points.map(([x, y, z]) => new T.Vector3(x * i, y, z)),
      );
      add(
        body,
        m,
        0,
        0,
        0,
        1,
        1,
        1,
        new T.TubeGeometry(curve, points.length * 2, r, 6, false),
      );
    };
    stripe(
      paintwork,
      0.055,
      [0.81, 0.85, -1.13],
      [0.747, 1.323, -0.36],
      [0.71, 1.365, 0.22],
      [0.734, 1.336, 0.768],
      [0.834, 0.988, 1.65],
    );
    stripe(
      dark,
      0.017,
      [0.861, 0.89, -1.06],
      [0.81, 0.913, 0.08],
      [0.865, 0.979, 1.56],
    );
    if (detail) {
      stripe(
        dark,
        0.006,
        [0.688, 1.027, 1.657],
        [0.707, 0.988, 2.065],
        [0.697, 0.931, 2.208],
        [0.677, 0.798, 2.262],
      );
      stripe(
        dark,
        0.006,
        [0.992, 0.818, 0.73],
        [0.998, 0.64, 0.762],
        [0.991, 0.328, 0.647],
      );
      stripe(
        metallic,
        0.013,
        [0.999, 0.314, -1.03],
        [1.003, 0.308, 0],
        [1.01, 0.333, 1.053],
      );
    }
    box(paintwork, i * 0.801, 1.171, 1.16, 0.155, 0.11, 1.05, true).rotation.x =
      0.373;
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
    box(dark, i * 0.782, 1.106, 0.324, 0.075, 0.49, 0.107).rotation.z =
      0.24 * i;
    box(paintwork, i * 1.065, 1.004, -0.651, 0.28, 0.128, 0.21, true);
    box(dark, i * 1.06, 1.012, -0.539, 0.22, 0.085, 0.015, true);
    box(dark, i * 0.998, 0.248, 0, 0.087, 0.134, 2.38);
    box(chrome, i * 1, 0.825, 0.44, 0.022, 0.035, 0.194);
    box(dark, i * 0.673, 0.594, -2.264, 0.487, 0.114, 0.065, true);
    box(head, i * 0.672, 0.623, -2.297, 0.438, 0.028, 0.012);
    box(head, i * 0.857, 0.581, -2.296, 0.042, 0.062, 0.013);
    box("#67171c", i * 0.574, 0.72, 2.284, 0.706, 0.146, 0.013, true);
    for (const y of [0.677, 0.764])
      box(glow, i * 0.582, y, 2.29, 0.635, 0.018, 0.026, true);
    box(glow, i * 0.88, 0.724, 2.29, 0.044, 0.094, 0.024);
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
      // The outer arch stays on the chassis as the tire steers.
      const arch = new T.TorusGeometry(0.377, 0.038, 6, 18, Math.PI);
      add(body, dark, 1.02 * i, 0.358, j * 1.427, 1, 1, 1, arch).rotation.y =
        Math.PI / 2;
      const wheel = new T.Group();
      wheel.position.set(i * 0.927, 0.358, j * 1.427);
      root.add(wheel);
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
      if (detail)
        add(
          wheel,
          rubber,
          i * 0.105,
          0,
          0,
          1,
          1,
          1,
          new T.TorusGeometry(0.311, 0.046, 10, 32),
        ).rotation.y = Math.PI / 2;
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
  contact(root, 3.8, 7.3);
  return { body: root, chassis: body, tires, paintwork };
}
const oval = new T.SphereGeometry(0.5, 12, 8);
// Profiles run from the bottom to the top of each garment. One mesh for
// each moving segment keeps the existing hip and shoulder pivots intact.
function profile(points: [number, number][]) {
  return new T.LatheGeometry(
    points.map(([r, y]) => new T.Vector2(r, y)),
    12,
  );
}
const jacket = profile([
  [0, 0.861],
  [0.177, 0.862],
  [0.204, 0.902],
  [0.195, 0.928],
  [0.199, 0.954],
  [0.18, 1.08],
  [0.208, 1.23],
  [0.239, 1.369],
  [0.218, 1.426],
  [0.092, 1.465],
  [0, 1.464],
]);
const sleeve = profile([
  [0, -0.554],
  [0.054, -0.553],
  [0.058, -0.516],
  [0.065, -0.508],
  [0.071, -0.384],
  [0.066, -0.31],
  [0.077, -0.292],
  [0.072, -0.253],
  [0.084, -0.084],
  [0.087, -0.012],
  [0.075, 0.025],
  [0.053, 0.045],
  [0, 0.058],
]);
const jeans = profile([
  [0, -0.781],
  [0.077, -0.78],
  [0.084, -0.741],
  [0.073, -0.714],
  [0.083, -0.688],
  [0.089, -0.53],
  [0.082, -0.423],
  [0.088, -0.38],
  [0.103, -0.215],
  [0.11, 0],
  [0, 0.024],
]);
let pedestrianIndex = 0;
export function person(color: string) {
  const body = new T.Group(),
    limbs: T.Group[] = [];
  const player = color === "#232933";
  const variant = player ? 0 : pedestrianIndex++;
  const skin = ["#b37956", "#d09c76", "#9e6649", "#e9ac7e"][variant % 4],
    hair = ["#261e1b", "#392a20", "#292728"][variant % 3],
    pants = ["#2e3948", "#313037", "#3d505c", "#62584c", "#232738"][
      variant % 5
    ];
  add(body, color, 0, 0, 0, 1, 1, 0.717, jacket);
  add(body, skin, 0, 1.489, 0, 0.15, 0.194, 0.153, oval);
  add(body, skin, 0, 1.625, -0.015, 0.221, 0.291, 0.236, oval);
  add(body, skin, 0, 1.608, -0.131, 0.045, 0.072, 0.045, oval);
  add(body, hair, 0, 1.69, 0.017, 0.244, 0.181, 0.259, oval);
  add(body, hair, 0, 1.631, 0.057, 0.215, 0.195, 0.149, oval);
  add(body, hair, 0, 1.565, -0.121, 0.049, 0.005, 0.008, oval);
  for (const i of [-1, 1]) {
    add(body, skin, i * 0.104, 1.611, 0, 0.033, 0.069, 0.041, oval);
    add(body, hair, i * 0.043, 1.63, -0.124, 0.022, 0.012, 0.01, oval);
    add(
      body,
      hair,
      i * 0.044,
      1.651,
      -0.122,
      0.048,
      0.009,
      0.01,
      oval,
    ).rotation.z = i * 0.14;
  }
  if (player || variant % 5 === 2) {
    add(body, dark, 0, 1.409, 0.113, 0.379, 0.222, 0.205, oval);
    add(body, color, 0, 1.365, 0.127, 0.344, 0.184, 0.192, oval);
    add(body, dark, 0, 1.733, 0, 0.267, 0.152, 0.288, oval);
    add(body, dark, 0, 1.688, -0.143, 0.259, 0.022, 0.203, oval).rotation.x =
      -0.102;
    add(
      body,
      dark,
      0,
      1.689,
      0,
      0.131,
      0.043,
      0.14,
      new T.CylinderGeometry(1, 1, 1, 16),
    );
  }
  if (player) {
    add(body, "#c7fa54", 0, 1.203, 0.144, 0.068, 0.084, 0.013, round);
    add(body, "#202a2c", 0, 1.203, 0.151, 0.037, 0.054, 0.012, round);
  } else {
    body.scale.set(
      0.92 + 0.058 * (variant % 4),
      0.922 + 0.024 * (variant % 6),
      1,
    );
    if (variant % 3 === 1)
      add(body, hair, 0, 1.5, 0.115, 0.25, 0.386, 0.144, oval);
  }
  join(body);
  for (const i of [-1, 1]) {
    const leg = new T.Group(),
      arm = new T.Group();
    leg.position.set(i * 0.104, 0.895, 0);
    arm.position.set(i * 0.248, 1.382, 0);
    body.add(leg, arm);
    limbs.push(leg, arm);
    add(leg, pants, 0, 0, 0, 0.98, 1, 1.08, jeans);
    add(leg, dark, 0, -0.802, -0.047, 0.164, 0.124, 0.286, round);
    add(leg, "#777471", 0, -0.851, -0.048, 0.166, 0.034, 0.29, round);
    add(arm, color, 0, 0, 0, 1, 1, 1.107, sleeve).rotation.z = i * 0.055;
    add(arm, skin, i * 0.034, -0.594, -0.009, 0.09, 0.169, 0.113, oval);
  }
  contact(body, 1.2, 1.1);
  return { body, limbs };
}
