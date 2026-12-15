import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { facade, tree, paint, random, asphalt } from "./art";
export type Road = [number, number, number, number, number, string, number];
export const asphaltOverhang = 0.335;
export const roads: Road[] = await (await fetch("./roads.json")).json();
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(b, n));
export const dist = (x: number, z: number, u: number, v: number) =>
  Math.hypot(u - x, v - z);
export function near(x: number, z: number, r: Road) {
  const [a, b, u, v] = r,
    dx = u - a,
    dz = v - b,
    f = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
  return dist(x, z, a + f * dx, b + f * dz);
}
export const bounds = [-1680, 875, -969, 1520];
const rand = random(347);
export type Thing = {
  x: number;
  z: number;
  w: number;
  d: number;
  a: number;
  h: number;
  hp: number;
  kind: string;
  parts: [T.InstancedMesh, number][];
};
export const things: Thing[] = [];
const occ = new Set<number>(),
  id = (x: number, z: number) => Math.round(x / 2) * 5000 + Math.round(z / 2);
const cube = new T.BoxGeometry(),
  plane = new T.PlaneGeometry();
type Batch = {
  geo: T.BufferGeometry;
  mat: T.Material;
  items: [T.Matrix4, Thing?][];
};
export function city(scene: T.Scene) {
  const batches = new Map<string, Batch>(),
    o = new T.Object3D();
  const solid = (color: string) => new T.MeshStandardMaterial({ color });
  const mat = new Map<string, T.Material>();
  function part(
    m: string | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    a = 0,
    obj?: Thing,
    geo: T.BufferGeometry = cube,
  ) {
    if (typeof m === "string") {
      if (!mat.has(m)) mat.set(m, solid(m));
      m = mat.get(m)!;
    }
    const k = [m.id, geo.id, Math.floor(x / 175), Math.floor(z / 175)].join(
      "/",
    );
    if (!batches.has(k)) batches.set(k, { geo, mat: m, items: [] });
    o.position.set(x, y, z);
    o.rotation.y = a;
    o.scale.set(w, h, d);
    o.updateMatrix();
    batches.get(k)!.items.push([o.matrix.clone(), obj]);
  }
  const paving = paint(512, 512, (c) => {
    c.fillStyle = "#726e64";
    c.fillRect(0, 0, 512, 512);
    const tile = random(9);
    for (let i = 0; i < 512; i += 64)
      for (let j = 0; j < 512; j += 64) {
        c.fillStyle = "hsl(35,12%," + (60 + tile() * 8) + "%)";
        c.fillRect(i + 1, j + 1, 63, 63);
        c.fillStyle = "#fff4";
        c.fillRect(i + 1, j + 1, 63, 1);
      }
    for (let i = 0; i < 40000; i++) {
      c.fillStyle = tile() < 0.5 ? "#0001" : "#fff2";
      c.fillRect(tile() * 512, tile() * 512, 2, 2);
    }
  });
  paving.wrapS = paving.wrapT = T.RepeatWrapping;
  paving.repeat.set(850, 850);
  const ground = new T.Mesh(
    new T.PlaneGeometry(4600, 4600),
    new T.MeshStandardMaterial({ map: paving }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  scene.add(ground);
  const strips = new Map<string, T.BufferGeometry[]>(),
    surface = new T.MeshStandardMaterial({ map: asphalt(), roughness: 0.93 });
  function strip(
    x: number,
    z: number,
    w: number,
    l: number,
    a: number,
    y: number,
    key: string,
  ) {
    const geo = new T.PlaneGeometry(w, l)
      .rotateX(-Math.PI / 2)
      .rotateY(a)
      .translate(x, y, z);
    const p = geo.attributes.position;
    if (key === "asphalt")
      for (let j = 0; j < 4; j++)
        geo.attributes.uv.setXY(j, p.getX(j) / 12, p.getZ(j) / 12);
    const k = key + ":" + Math.floor(x / 240) + ":" + Math.floor(z / 240);
    if (!strips.has(k)) strips.set(k, []);
    strips.get(k)!.push(geo);
  }
  const areas = roads.filter((r) => r[4] >= 10).sort((a, b) => b[4] - a[4]);
  for (const [x, z, u, v, w, name] of roads) {
    const a = Math.atan2(u - x, v - z),
      l = dist(x, z, u, v),
      X = (u + x) / 2,
      Z = (v + z) / 2,
      s = Math.sin(a),
      c = Math.cos(a);
    strip(X, Z, w, l + 2 * asphaltOverhang * w, a, 0, "asphalt");
    for (let j = -w / 2 - 1; j < w / 2 + 2; j++)
      for (let i = -1; i < l + 2; i++)
        occ.add(id(x + s * i + c * j, z + c * i - s * j));
    if (w === 12) {
      const main = name === "Shariati Street";
      for (const j of [-2, 2]) {
        for (let i = 1; i < l - 2; i += 8)
          strip(
            x + s * i + c * j,
            z + c * i - s * j,
            0.125,
            3,
            a,
            0.014,
            "#ece8d5",
          );
      }
      if (main) strip(X + c * 5.45, Z - s * 5.45, 0.16, l, a, 0.018, "#ffb62e");
    }
  }
  for (const [k, g] of strips) {
    const key = k.split(":")[0],
      mesh = new T.Mesh(
        mergeGeometries(g),
        key === "asphalt" ? surface : solid(key),
      );
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  // Alternating painted kerbs follow the outside of Shariati, with openings at junctions.
  const junctions = roads.filter(
    (r) => r[5] !== "Shariati Street" && Math.abs(r[0]) < 320,
  );
  for (const [x, z, u, v, , name] of areas) {
    if (name !== "Shariati Street") continue;
    const a = Math.atan2(u - x, v - z),
      s = Math.sin(a),
      c = Math.cos(a),
      l = dist(x, z, u, v);
    for (let i = 0; i < l; i += 1.2) {
      const X = x + s * i - c * 6.09,
        Z = z + c * i + s * 6.09;
      if (
        junctions.some(
          (r) =>
            Math.abs(X - r[0]) < 150 &&
            Math.abs(Z - r[1]) < 150 &&
            near(X, Z, r) < r[4] * 0.5 + 2,
        )
      )
        continue;
      part(
        Math.round(i / 1.2) % 2 ? "#ddd7be" : "#16796c",
        X,
        0.059,
        Z,
        0.27,
        0.189,
        1.21,
        a,
      );
    }
  }
  const facades = Array.from(
    { length: 10 },
    (_, i) => new T.MeshStandardMaterial({ map: facade(i) }),
  );
  const green = [0, 1, 2].map(
    (i) =>
      new T.MeshLambertMaterial({
        map: tree(i),
        alphaTest: 0.49,
        side: T.DoubleSide,
      }),
  );
  const used = new Set<number>();
  function place(
    x: number,
    z: number,
    w: number,
    d: number,
    a: number,
    h: number,
    kind: string,
    hp: number,
  ) {
    const item: Thing = { x, z, w, d, a, h, hp, kind, parts: [] };
    things.push(item);
    return item;
  }
  function building(x: number, z: number, w: number, d: number, a: number) {
    const c = Math.cos(a),
      s = Math.sin(a),
      keys = [];
    for (let i = -w / 2; i < w / 2 + 1; i += 1.8)
      for (let j = -d / 2; j < d / 2 + 1; j += 1.8) {
        const k = id(x + c * i + s * j, z - s * i + c * j);
        if (occ.has(k)) return;
        keys.push(k);
      }
    for (const k of keys) occ.add(k);
    const h = 12 + Math.floor(rand() * 6) * 3.2 + (rand() < 0.035 ? 24 : 0);
    const obj = place(x, z, w, d, a, h, "building", 280);
    part(facades[Math.floor(rand() * 10)], x, h / 2, z, w, h, d, a, obj);
    part("#dacfb8", x, h, z, w + 0.45, 0.45, d + 0.45, a, obj);
    part("#908983", x, h + 0.9, z, w * 0.45, 2, d * 0.3, a, obj);
    if (dist(x, z, -22, 500) < 240) {
      for (let side of [-1, 1]) {
        part(
          "#383532",
          x + (s * side * d) / 2,
          h * 0.147,
          z + (c * side * d) / 2,
          w,
          0.26,
          2,
          a,
          obj,
        );
        part(
          "#383532",
          x + (c * side * w) / 2,
          h * 0.147,
          z - (s * side * w) / 2,
          1.3,
          0.19,
          d,
          a,
          obj,
        );
        for (let j = -d / 2; j <= d / 2; j += d / 4)
          part(
            "#ddd3c4",
            x + s * j + (c * side * w) / 2,
            h / 2,
            z + c * j - (s * side * w) / 2,
            0.45,
            h,
            0.26,
            a,
            obj,
          );

        for (let j = -w / 2; j <= w / 2; j += w / 3)
          part(
            "#c2b9a6",
            x + c * j + (s * side * d) / 2,
            h / 2,
            z - s * j + (c * side * d) / 2,
            0.27,
            h,
            0.45,
            a,
            obj,
          );
      }
    }
  }
  const sign = new T.MeshBasicMaterial({
    map: paint(768, 256, (c) => {
      c.fillStyle = "#135f57";
      c.fillRect(0, 0, 768, 256);
      c.strokeStyle = "white";
      c.lineWidth = 7;
      c.strokeRect(10, 10, 748, 236);
      c.fillStyle = "white";
      c.font = "700 75px Vazirmatn";
      c.textAlign = "right";
      c.fillText("میدان تجریش", 705, 106);
      c.font = "600 55px Inter";
      c.fillText("Tajrish Sq.", 705, 191);
      c.lineWidth = 14;
      c.beginPath();
      c.moveTo(100, 196);
      c.lineTo(100, 65);
      c.moveTo(44, 121);
      c.lineTo(100, 65);
      c.lineTo(156, 121);
      c.stroke();
    }),
  });
  function streetItem(
    x: number,
    z: number,
    a: number,
    side: number,
    lamp: boolean,
  ) {
    const k = id(x, z);
    if (occ.has(k) || used.has(k)) return;
    used.add(k);
    const h = lamp ? 9 : 10 + rand() * 7;
    const obj = place(
      x,
      z,
      0.5,
      0.5,
      a,
      h,
      lamp ? "lamp" : "tree",
      lamp ? 20 : 28,
    );
    if (lamp) {
      const c = Math.cos(a) * side,
        s = Math.sin(a) * side;
      part("#464544", x, h / 2, z, 0.17, h, 0.17, a, obj);
      part("#484448", x - c * 1.65, h, z + s * 1.65, 3.4, 0.13, 0.14, a, obj);
      part("#373538", x - c * 3.4, h, z + s * 3.4, 1.3, 0.25, 0.55, a, obj);
      part(
        "#ffeeb1",
        x - c * 3.4,
        h - 0.14,
        z + s * 3.4,
        1,
        0.04,
        0.45,
        a,
        obj,
      );
    } else {
      const m = green[Math.floor(rand() * 3)];
      for (let j = 0; j < 3; j++)
        part(m, x, h / 2, z, h * 0.67, h, 1, a + j * 1.047, obj, plane);
    }
  }
  for (const [x, z, u, v, w] of [...areas, ...roads.filter((r) => r[4] < 10)]) {
    const a = Math.atan2(u - x, v - z),
      s = Math.sin(a),
      c = Math.cos(a),
      l = dist(x, z, u, v);
    for (const side of [1, -1]) {
      if (w >= 10)
        for (let i = 4; i < l; i += 10) {
          const j = side * (w / 2 + 2.25);
          streetItem(
            x + s * i + c * j,
            z + c * i - s * j,
            a,
            side,
            Math.floor(i / 10) % 4 === 2,
          );
        }
      for (let i = 7; i < l; i += 16) {
        const j = side * (w / 2 + 12.5);
        building(x + s * i + c * j, z + c * i - s * j, 13 + rand() * 3, 13, a);
      }
    }
  }
  for (let i = 0; i < 14500; i++)
    building(
      -1710 + rand() * 2610,
      -990 + rand() * 2540,
      14 + rand() * 10,
      15 + rand() * 9,
      rand() * 0.28 - 0.14,
    );
  const pole = place(-12.2, 488, 0.28, 0.28, 0, 6.6, "sign", 20);
  part("#595959", -12.2, 3.3, 488, 0.26, 6.6, 0.26, 0, pole);
  part("#69665c", -15.5, 6.5, 488, 6.8, 0.24, 0.25, 0, pole);
  part("#545657", -16.2, 6.6, 488, 6.6, 2.24, 0.15, 0, pole);
  part(sign, -16.2, 6.6, 488.1, 6.5, 2.2, 1, 0, pole, plane);
  for (let i = 0; i < 12; i++) stripCross(-34.5 + i * 1.8, 466);
  function stripCross(x: number, z: number) {
    part("#e2dfd3", x, 0.02, z, 1, 0.012, 3.4, -0.05);
  }
  const tiles = new Map<string, T.Group>();
  for (const [key, { geo, mat, items }] of batches) {
    const tile = key.split("/").slice(-2).join("/");
    if (!tiles.has(tile)) {
      const group = new T.Group();
      scene.add(group);
      tiles.set(tile, group);
    }
    const mesh = new T.InstancedMesh(geo, mat, items.length);
    items.forEach(([m, obj], i) => {
      mesh.setMatrixAt(i, m);
      obj?.parts.push([mesh, i]);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    tiles.get(tile)!.add(mesh);
  }
  const chunks = [...tiles].map(([k, g]) => ({
    g,
    p: k.split("/").map((n) => Number(n) * 175 + 87.5),
  }));
  return (x: number, z: number) => {
    for (const { g, p } of chunks) g.visible = dist(x, z, p[0], p[1]) < 460;
  };
}
