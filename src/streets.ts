import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { roads, dist, asphaltOverhang, near } from "./city";
import { Shape, type Point } from "./geometry";
import { capture, mapped, scene, surface } from "./render";
import { paving } from "./art";
import { azimuth, elevation, skyIntensity } from "./panorama";

function skyDome() {
  const dome = new Shape();
  const radius = 700,
    columns = 128,
    rows = 32;
  function point(i: number, j: number): Point {
    const a = azimuth(i / columns),
      b = j > rows ? -Math.PI / 6 : elevation(j / rows);
    const ring = radius * Math.cos(b);
    return [ring * Math.sin(a), radius * Math.sin(b), -ring * Math.cos(a)];
  }
  for (let i = 0; i < columns; i++) {
    // Stretch the last row of haze below the horizon to meet the ground.
    for (let j = 0; j <= rows; j++) {
      dome.quad(
        point(i, j + 1),
        point(i + 1, j + 1),
        point(i + 1, j),
        point(i, j),
        "#ffffff",
        1 / columns,
        j === rows ? 0 : 1 / rows,
        i / columns,
        j / rows,
      );
    }
  }
  const material = surface("Alborz");
  material.unlit = true;
  const map = new Texture("./art/alborz.webp", scene, false, false);
  map.wrapV = Texture.CLAMP_ADDRESSMODE;
  map.level = skyIntensity;
  material.albedoTexture = map;
  const sky = dome.mesh(material, false, false);
  sky.applyFog = false;
  sky.infiniteDistance = true;
  return sky;
}

export function streets() {
  const ground = new Shape()
    .flat(0, -0.04, 0, 4600, 4600, "#ffffff", 1100, 1100)
    .mesh(surface("pavement", "#ffffff", paving()), false);
  capture.push(skyDome(), ground);
  const roadMat = mapped("asphalt_02"),
    trim = surface("road markings");
  const tiles = new Map<
    string,
    { road: Shape; mark: Shape; x: number; z: number }
  >();
  const junctions = roads.filter(
    (r) => r[5] !== "Shariati Street" && Math.abs(r[0]) < 320,
  );
  for (const [x, z, u, v, w, name] of roads) {
    const l = dist(x, z, u, v),
      s = (u - x) / l,
      c = (v - z) / l;
    const px = Math.floor((u + x) / 400),
      pz = Math.floor((v + z) / 400),
      key = px + "/" + pz;
    if (!tiles.has(key))
      tiles.set(key, {
        road: new Shape(),
        mark: new Shape(),
        x: px * 200 + 100,
        z: pz * 200 + 100,
      });
    const { road, mark } = tiles.get(key)!;
    function pt(i: number, j: number, y: number): Point {
      return [x + s * i + c * j, y, z + c * i - s * j];
    }
    function stripe(
      start: number,
      end: number,
      j: number,
      width: number,
      hex: string,
      y = 0.012,
    ) {
      mark.quad(
        pt(end, j - width / 2, y),
        pt(end, j + width / 2, y),
        pt(start, j + width / 2, y),
        pt(start, j - width / 2, y),
        hex,
      );
    }
    const lanes = w === 12 ? 3 : 2,
      steps = lanes * 10;
    const pad = asphaltOverhang * w;
    for (let i = 0; i < steps; i++) {
      const left = w * (i / steps - 0.5),
        right = left + w / steps,
        index = road.uv.length;
      const corners = [
        pt(l + pad, left, 0),
        pt(l + pad, right, 0),
        pt(-pad, right, 0),
        pt(-pad, left, 0),
      ] as const;
      road.quad(...corners);
      corners.forEach(([a, , b], j) => {
        road.uv[index + j * 2] = a / 6;
        road.uv[index + j * 2 + 1] = b / 6;
        const across = (i + (j === 1 || j === 2 ? 1 : 0)) / 10;
        const wear = Math.abs((across % 1) - 0.5);
        const shade =
          wear > 0.49 && Number.isInteger(across / lanes)
            ? 0.47
            : 0.97 - 0.21 * Math.exp(-62 * (wear - 0.22) ** 2);
        const start = road.colors.length - 16 + j * 4;
        road.colors.fill(shade, start, start + 3);
      });
    }
    if (w !== 12) continue;
    for (const j of [-2, 2])
      for (let i = 0; i < l - 2; i += 8)
        stripe(i, Math.min(l, i + 3.1), j, 0.12, "#e8e4d7");
    if (name !== "Shariati Street") continue;
    stripe(0, l, 5.48, 0.14, "#efb63b", 0.018);
    stripe(0, l, -5.62, 0.12, "#e8e4d7");
    for (let i = 0; i < l; i += 1.3) {
      const [a, , b] = pt(i, -6.12, 0);
      if (
        junctions.some(
          (r) =>
            Math.abs(a - r[0]) < 150 &&
            Math.abs(b - r[1]) < 150 &&
            near(a, b, r) < r[4] * 0.5 + 2,
        )
      )
        continue;
      const tint = Math.round(i / 1.3) % 2 ? "#d9d4c0" : "#137469";
      stripe(i, i + 1.301, -6.12, 0.29, tint, 0.14);
      for (const side of [-1, 1]) {
        const j = -6.12 + side * 0.145;
        mark.quad(
          pt(i + 0.65 + side * 0.65, j, -0.04),
          pt(i + 0.65 - side * 0.65, j, -0.04),
          pt(i + 0.65 - side * 0.65, j, 0.14),
          pt(i + 0.65 + side * 0.65, j, 0.14),
          tint,
        );
      }
    }
  }
  const crossing = tiles.get("-1/2")!.mark;
  for (let j = 0; j < 12; j++)
    crossing.flat(-34.5 + j * 1.8, 0.024, 466, 1, 3.4, "#ede8d5");
  const districts = Array.from(tiles.values(), ({ road, mark, x, z }) => ({
    x,
    z,
    meshes: [
      road.mesh(roadMat, false),
      ...(mark.indices.length ? [mark.mesh(trim, false)] : []),
    ],
  }));
  let prevX = Infinity,
    prevZ = Infinity;
  return (x: number, z: number) => {
    if (dist(x, z, prevX, prevZ) < 20) return;
    prevX = x;
    prevZ = z;
    for (const d of districts) {
      const on =
        dist(d.x, d.z, x, z) <
        d.meshes[0].getBoundingInfo().boundingSphere.radius + 355;
      for (const m of d.meshes) m.setEnabled(on);
    }
  };
}
