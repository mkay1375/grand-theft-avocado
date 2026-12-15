// Offline only. Run with a directory of original CC BY 4.0 vinish.dev GLBs.
// Retain separate glass, paint and lamps. Bake small trim into vertex colours
// so a wheel or dashboard costs a single draw call, even on older phones.
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
globalThis.self = globalThis;
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const loader = new GLTFLoader().register((parser) => ({
  name: "geometry-only",
  loadTexture: async () => null,
}));
await MeshoptSimplifier.ready;
const paint = "Paint",
  glass = "Glass",
  brake = "Brake",
  trim = "Trim",
  plate = "Plate";
const mats = new Map();
function material(name) {
  if (!mats.has(name))
    mats.set(
      name,
      new T.MeshStandardMaterial({
        name,
        vertexColors: true,
        metalness: name === paint ? 0.48 : 0.14,
        roughness: name === paint ? 0.22 : name === glass ? 0.06 : 0.59,
        transparent: name === glass,
        opacity: name === glass ? 0.36 : 1,
        side: name === glass ? T.DoubleSide : T.FrontSide,
      }),
    );
  return mats.get(name);
}
function batch(root, lod) {
  const groups = new Map();
  function add(name, geo, tint, matrix, ratio = 1) {
    if (!groups.has(name))
      groups.set(name, {
        pos: [],
        normal: [],
        colors: [],
        uv: [],
        indices: [],
      });
    const g = groups.get(name),
      p = geo.attributes.position,
      n = geo.attributes.normal,
      uv = geo.attributes.uv;
    const points = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++)
      points.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    let list =
      geo.index?.array ?? Uint32Array.from({ length: p.count }, (_, i) => i);
    if (ratio < 1 && list.length > 120)
      [list] = MeshoptSimplifier.simplify(
        list,
        points,
        3,
        Math.floor((list.length * ratio) / 3) * 3,
        0.12,
        ["Permissive"],
      );
    const remap = new Map(),
      normal = new T.Matrix3().getNormalMatrix(matrix);
    for (const i of list) {
      if (!remap.has(i)) {
        remap.set(i, g.pos.length / 3);
        g.pos.push(
          ...new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(matrix),
        );
        g.normal.push(
          ...new T.Vector3()
            .fromBufferAttribute(n, i)
            .applyNormalMatrix(normal),
        );
        g.colors.push(...tint);
        if (name === plate) g.uv.push(uv.getX(i), uv.getY(i));
      }
      g.indices.push(remap.get(i));
    }
  }
  function finish() {
    for (const [name, g] of groups) {
      if (!g.pos.length) continue;
      const geo = new T.BufferGeometry();
      geo.setIndex(g.indices);
      geo.setAttribute("position", new T.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute("normal", new T.Float32BufferAttribute(g.normal, 3));
      geo.setAttribute(
        "color",
        new T.Uint8BufferAttribute(
          g.colors.map((c) => Math.round(c * 255)),
          3,
          true,
        ),
      );
      if (g.uv.length)
        geo.setAttribute("uv", new T.Float32BufferAttribute(g.uv, 2));
      const mesh = new T.Mesh(geo, material(name));
      mesh.name = name;
      root.add(mesh);
    }
  }
  function copy(node, filter = () => true) {
    node.traverse((m) => {
      if (!m.isMesh || !filter(m)) return;
      const mat = m.material,
        key = mat.name;
      if (
        /^(Cast|Spring|Damper|Pad|Bolt|Chassis|Disc_Hat|Caliper|Under|Frit|Handle_Cup)/.test(
          key,
        )
      )
        return;
      if (
        lod > 0 &&
        /^(Seat|Carpet|Screen|Speaker|Belt|Pedal|Wiper|Headliner|Skin|Trim|Gap|Seal|Arch|Mirror_Case|Projector|Disc|Plate|Lamp_Wall)/.test(
          key,
        )
      )
        return;
      if (
        lod > 1 &&
        !/^(Paint|Glass|Tyre|Alloy|LED_Red|Lamp_RedDark|Piano|LED$)/.test(key)
      )
        return;
      const name = /^Paint/.test(key)
        ? paint
        : /^Glass/.test(key)
          ? lod
            ? trim
            : glass
          : /^(LED_Red|Lamp_RedDark|Lens_Red)/.test(key)
            ? brake
            : key === plate
              ? plate
              : trim;
      const tint =
        name === paint || name === plate
          ? [1, 1, 1]
          : /^Glass/.test(key)
            ? [0.043, 0.071, 0.099]
            : name === brake
              ? [0.49, 0.003, 0.006]
              : /^(Tyre|Tread|Sidewall|Mesh_|Gap)/.test(key)
                ? [0.012, 0.012, 0.016]
                : /^(Seat|Headliner|Skin|Carpet|Trim)/.test(key)
                  ? [0.077, 0.07, 0.067]
                  : mat.color.toArray();
      const matrix = new T.Matrix4()
        .copy(node.matrixWorld)
        .invert()
        .multiply(m.matrixWorld);
      add(name, m.geometry, tint, matrix, [0.36, 0.11, 0.035][lod]);
    });
  }
  return { add, finish, copy };
}
// Local +Z is the bonnet. Both older saloons and the blue work truck use
// coachwork built here, with a shared set of running gear and cabin fittings.
function coach(b, pickup, lod, compact) {
  const color = (s) => new T.Color(s).toArray();
  const black = "#232427",
    chrome = "#c0beb8",
    rubber = "#17181a";
  const box = (name, x, y, z, w, h, d, tint = "#ffffff", rx = 0, rz = 0) => {
    const rounded = !lod && Math.min(w, h, d) > 0.047;
    const g = (
      rounded
        ? new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.41)
        : new T.BoxGeometry(w, h, d)
    )
      .rotateX(rx)
      .rotateZ(rz)
      .translate(x, y, z);
    b.add(name, g, color(tint), new T.Matrix4());
  };
  const rear = pickup ? -0.12 : compact ? -1.81 : -1.55,
    top = pickup ? 1.77 : compact ? 1.51 : 1.425,
    front = pickup ? 1.03 : 1.04;
  // Faceted belt line and stamped fenders with actual wheel cutouts.
  const side = new T.Shape();
  side.moveTo(-2.39, 0.31);
  for (const z of [-1.49, 1.49]) {
    side.lineTo(z - 0.412, 0.31);
    side.absarc(z, 0.31, 0.412, Math.PI, 0, true);
  }
  side.lineTo(2.37, 0.31);
  side.lineTo(2.34, 0.74);
  side.lineTo(1.05, 0.85);
  side.lineTo(-2.38, 0.84);
  side.closePath();
  const panel = new T.ExtrudeGeometry(side, {
    depth: 1.76,
    bevelThickness: 0.027,
    bevelSize: 0.022,
    bevelSegments: 2,
    curveSegments: 9,
  })
    .translate(0, 0, -0.88)
    .rotateY(-Math.PI / 2);
  // Narrow the corners of the bumpers, crown the bonnet and flare the arches.
  const vertices = panel.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      y = vertices.getY(i),
      z = vertices.getZ(i);
    const edge = Math.max(0, Math.abs(z) - 2.11);
    const flare = Math.exp(-((Math.abs(z) - 1.49) ** 2) / 0.146);
    vertices.setX(i, x * (1 - edge * edge * 0.64 + 0.009 * flare));
    vertices.setY(i, y - (z > 2.16 ? 0.34 * edge * edge : 0));
  }
  panel.computeVertexNormals();
  b.add(paint, panel, [1, 1, 1], new T.Matrix4());
  const back = pickup ? -0.06 : compact ? -1.375 : -1.035,
    nose = pickup ? 0.64 : compact ? 0.43 : 0.31;
  const height = top - 0.85;
  box(paint, 0, top, (nose + back) / 2, 1.49, 0.075, nose - back + 0.07);
  for (const [bottom, roof] of [
    [front, nose],
    [rear, back],
  ]) {
    const len = Math.hypot(bottom - roof, height),
      ang = Math.atan2(roof - bottom, height);
    box(
      lod ? trim : glass,
      0,
      0.85 + height / 2,
      (roof + bottom) / 2,
      1.48,
      len,
      0.032,
      "#415165",
      ang,
    );
    for (const s of [-1, 1])
      box(
        paint,
        s * 0.743,
        0.85 + height / 2,
        (roof + bottom) / 2,
        0.09,
        len + 0.04,
        0.087,
        "#fff",
        ang,
      );
  }
  for (const s of [-1, 1]) {
    const x = s * 0.88;
    // Trapezoidal side glass seated between the A and C pillars.
    const corners = [rear, back, nose, front].map((z, i) => [
      s * (i === 0 || i === 3 ? 0.818 : 0.74),
      i === 0 || i === 3 ? 0.85 : top,
      z,
    ]);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(corners.flat(), 3));
    g.setIndex(s === 1 ? [0, 1, 2, 2, 3, 0] : [0, 2, 1, 2, 0, 3]);
    g.computeVertexNormals();
    b.add(lod ? trim : glass, g, color("#2c3948"), new T.Matrix4());
    box(trim, x, 0.526, 0, 0.06, 0.059, 4.65, black);
    box(trim, x, 0.556, 0, 0.065, 0.013, 4.64, chrome);
    box(trim, x, 0.333, 0, 0.06, 0.092, 2.13, black);
    if (!pickup) box(trim, s * 0.91, 0.733, -1.035, 0.022, 0.042, 0.166, black);
    if (!lod)
      for (const z of [-1.49, 1.49]) {
        const rim = new T.TorusGeometry(0.407, 0.019, 5, 28, Math.PI)
          .rotateY(-Math.PI / 2)
          .translate(s * 0.899, 0.317, z);
        b.add(trim, rim, color(black), new T.Matrix4());
      }
    box(
      trim,
      s * 0.82,
      0.851,
      (front + rear) / 2,
      0.12,
      0.038,
      front - rear,
      black,
    );
    if (!pickup)
      box(trim, s * 0.78, 1.14, -0.34, 0.046, 0.57, 0.09, black, 0, s * 0.134);
    box(trim, s * 0.932, 0.96, 0.76, 0.22, 0.12, 0.17, black);
    box(trim, s * 0.91, 0.75, pickup ? 0.08 : -0.18, 0.032, 0.048, 0.17, black);
    box(trim, s * 0.65, 0.64, 2.375, 0.45, 0.186, 0.062, black);
    box(trim, s * 0.65, 0.64, 2.4, 0.4, 0.16, 0.044, "#e0dbbc");
    box(trim, s * 0.636, 0.38, 2.461, 0.19, 0.074, 0.024, "#7f8583");
    if (!lod)
      for (let k = 0; k < 8; k++)
        box(
          trim,
          s * (0.47 + 0.038 * k),
          0.64,
          2.424,
          0.009,
          0.143,
          0.008,
          "#aaa897",
        );
    box(trim, s * 0.818, 0.64, 2.39, 0.08, 0.16, 0.05, "#f69118");
    if (!pickup) {
      box(trim, s * 0.646, 0.671, -2.414, 0.473, 0.212, 0.058, rubber);
      box(brake, s * 0.647, 0.712, -2.448, 0.438, 0.079, 0.021, "#b3090a");
      box(trim, s * 0.741, 0.622, -2.448, 0.24, 0.065, 0.021, "#e6842e");
      box(trim, s * 0.526, 0.622, -2.448, 0.152, 0.065, 0.021, "#c7c6bb");
      box(trim, s * 0.64, 0.815, -2.418, 0.17, 0.024, 0.022, chrome);
    }
    if (!lod)
      for (const z of pickup ? [-0.11, 0.98] : [-1.2, -0.33, 1.01])
        box(trim, s * 0.906, 0.658, z, 0.005, 0.36, 0.013, black);
  }
  box(trim, 0, 0.376, 2.385, 1.867, 0.176, 0.15, black);
  box(trim, 0, 0.37, -2.424, 1.84, 0.166, 0.154, pickup ? chrome : black);
  box(trim, 0, 0.63, 2.39, 0.885, 0.192, 0.04, rubber);
  for (let i = 0; i < 5; i++)
    box(trim, 0, 0.56 + 0.035 * i, 2.42, 0.87, 0.011, 0.025, chrome);
  box(trim, 0, 0.629, -2.429, 0.655, 0.161, 0.034, black);
  box(trim, 0, 0.479, -2.417, 1.754, 0.021, 0.066, chrome);
  box(trim, 0, 0.757, -2.42, 0.226, 0.037, 0.052, black);
  box(trim, 0, 0.273, 2.38, 1.6, 0.074, 0.108, rubber);
  box(trim, 0, 0.184, 0, 1.42, 0.246, 3.98, rubber);
  if (!lod) {
    for (const dir of [-1, 1]) {
      const tag = new T.PlaneGeometry(0.52, 0.114)
        .rotateY(dir < 0 ? Math.PI : 0)
        .translate(0, dir < 0 ? 0.63 : 0.37, dir < 0 ? -2.453 : 2.464);
      const uv = tag.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) / 2, (1 - uv.getY(i)) / 8);
      b.add(plate, tag, [1, 1, 1], new T.Matrix4());
    }
    const pipe = new T.CylinderGeometry(0.048, 0.048, 0.37, 12)
      .rotateX(Math.PI / 2)
      .translate(0.54, 0.208, -2.303);
    b.add(trim, pipe, color(chrome), new T.Matrix4());
    const wheel = new T.TorusGeometry(0.177, 0.018, 6, 26)
      .rotateX(0.29)
      .translate(0.38, 0.911, pickup ? 0.656 : 0.39);
    b.add(trim, wheel, color(black), new T.Matrix4());
    for (const x of [-0.38, 0.38])
      box(trim, x, 0.88, 0.879, 0.564, 0.019, 0.025, rubber);
    box(trim, 0, top - 0.108, nose + 0.016, 0.242, 0.059, 0.044, black);
  }
  if (!lod) {
    for (const s of [-1, 1]) {
      box(
        trim,
        s * 0.405,
        0.97,
        pickup ? 0.079 : -0.269,
        0.48,
        0.52,
        0.16,
        "#363536",
        -0.12,
      );
      box(
        trim,
        s * 0.405,
        1.198,
        pickup ? 0.038 : -0.31,
        0.249,
        0.154,
        0.106,
        "#2b2b30",
      );
    }
    box(trim, 0, 0.889, 0.946, 1.53, 0.11, 0.198, black);
  }
  if (pickup) {
    box(paint, 0, 1.07, -0.15, 1.72, 0.52, 0.13);
    for (const s of [-1, 1]) {
      box(paint, s * 0.84, 1.02, -1.317, 0.11, 0.42, 2.214);
      box(trim, s * 0.77, 0.885, -2.436, 0.173, 0.42, 0.04, black);
      box(brake, s * 0.77, 0.894, -2.47, 0.144, 0.149, 0.031, "#950715");
      box(trim, s * 0.77, 0.756, -2.47, 0.144, 0.094, 0.031, "#e2cbba");
      box(trim, s * 0.77, 1.031, -2.47, 0.144, 0.094, 0.031, "#d98321");
      box(trim, s * 0.82, 1.234, -1.309, 0.144, 0.04, 2.24, black);
      for (const z of [-2.24, -1.32, -0.4])
        box(paint, s * 0.902, 1.014, z, 0.04, 0.44, 0.075);
      box(trim, s * 0.776, 1.426, -0.258, 0.049, 0.953, 0.056, chrome);
    }
    box(paint, 0, 1.03, -2.37, 1.676, 0.43, 0.086);
    for (let i = 0; i < 9; i++)
      box(paint, (i - 4) * 0.15, 1.025, -2.421, 0.095, 0.285, 0.04);
    box(trim, 0, 1.88, -0.257, 1.59, 0.046, 0.065, chrome);
    box(trim, 0, 0.867, -1.29, 1.57, 0.035, 2.08, "#252932");
    for (let i = 0; i < 12; i++)
      box(trim, (i - 5.5) * 0.123, 0.89, -1.29, 0.077, 0.025, 2.067, "#35393b");
    for (const y of [1.32, 1.55, 1.78])
      box(trim, 0, y, -0.258, 1.543, 0.022, 0.024, chrome);
  }
}
for (const [file, out] of Object.entries({
  "hot-hatchback": "hatch",
  "sport-sedan": "sport",
  "executive-sedan": "saloon",
  "luxury-suv": "suv",
})) {
  const bytes = await readFile(join(process.argv[2], file + ".glb"));
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  scene.updateMatrixWorld(true);
  for (const name of out === "saloon"
    ? [out, "classic", "compact", "pickup"]
    : [out]) {
    const root = new T.Group();
    for (let lod = 0; lod < 3; lod++) {
      const group = new T.Group();
      group.name = "Detail" + lod;
      root.add(group);
      const b = batch(group, lod);
      if (["classic", "compact", "pickup"].includes(name))
        coach(b, name === "pickup", lod, name === "compact");
      else b.copy(scene, (m) => !/^Wheel_/.test(m.parent.name));
      b.finish();
      const wheel = new T.Group(),
        w = batch(wheel, lod);
      w.copy(scene.getObjectByName("Wheel_FL"));
      w.finish();
      for (const id of ["FL", "FR", "RL", "RR"]) {
        const node = scene.getObjectByName("Wheel_" + id);
        const child = wheel.clone();
        child.name = node.name;
        child.position.copy(node.position);
        child.quaternion.copy(node.quaternion);
        group.add(child);
      }
    }
    const data = await new GLTFExporter().parseAsync(root, { binary: true });
    await writeFile("public/art/" + name + ".glb", new Uint8Array(data));
    console.log(name, data.byteLength);
  }
}
