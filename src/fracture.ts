import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Geometry } from "@babylonjs/core/Meshes/geometry";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Material } from "@babylonjs/core/Materials/material";
import { scene } from "./render";
import { graphics } from "./graphics";
import { random } from "./art";
import { clamp, terrain, type Thing } from "./city";
import type { Shape } from "./geometry";

type Cut = {
  data: VertexData;
  center: Vector3;
  half: Vector3;
  geometry?: Geometry;
};

const cuts = new WeakMap<Mesh | Shape, Cut[]>();

// Copy only referenced vertices. A crown LOD keeps a sparse subset of the
// source indices, and adjacent wood fragments can share boundary vertices.
function cut(data: VertexData, indices: number[]): Cut {
  const pos = data.positions!;
  // Dense source indices let even the full-resolution trunk use short,
  // linear passes instead of building a hash table on the first hit.
  const remap = new Int32Array(pos.length / 3).fill(-1);
  const vertices = new Uint32Array(remap.length);
  const faces = new Uint16Array(indices.length);
  let count = 0;
  const low = new Vector3(Infinity, Infinity, Infinity),
    high = low.negate();
  for (let k = 0; k < indices.length; k++) {
    const id = indices[k];
    if (remap[id] < 0) {
      remap[id] = count;
      vertices[count++] = id;
      const i = id * 3;
      low.minimizeInPlaceFromFloats(pos[i], pos[i + 1], pos[i + 2]);
      high.maximizeInPlaceFromFloats(pos[i], pos[i + 1], pos[i + 2]);
    }
    faces[k] = remap[id];
  }
  const center = low.add(high).scaleInPlace(0.5);
  const piece = new VertexData();
  const copy = (src: ArrayLike<number>, size: number) => {
    const out = new Float32Array(count * size);
    for (let at = 0; at < count; at++)
      for (let k = 0; k < size; k++)
        out[at * size + k] = src[vertices[at] * size + k];
    return out;
  };
  const points = copy(pos, 3);
  for (let i = 0; i < points.length; i += 3) {
    points[i] -= center.x;
    points[i + 1] -= center.y;
    points[i + 2] -= center.z;
  }
  piece.positions = points;
  piece.normals = copy(data.normals!, 3);
  if (data.uvs) piece.uvs = copy(data.uvs, 2);
  if (data.colors) piece.colors = copy(data.colors, 4);
  piece.indices = faces;
  return { data: piece, center, half: high.subtract(center) };
}

function parts(source: Mesh | Shape, kind: string, mast: boolean) {
  const cached = cuts.get(source);
  if (cached) return cached;
  const mesh = source instanceof Mesh;
  const data = mesh ? VertexData.ExtractFromMesh(source) : source.vertices();
  const ids = data.indices!,
    pos = data.positions!;
  const groups = new Map<number, number[]>();
  // Keep the two faces of every leaf together and all six sides of the
  // mast, arm and fixture boxes together. Landmark models use quads.
  const wood = mesh && source.name === "branches";
  // Precut roof sections can also contain an odd number of triangles.
  const stride = !mesh ? 3 : mast ? 36 : kind === "tree" ? (wood ? 3 : 12) : 6;
  // Batch bounds cover the whole district. Split the original model locally.
  const middle = mesh
    ? (source.rawBoundingInfo ?? source.getBoundingInfo()).boundingBox.center.y
    : 0;
  for (let i = 0; i < ids.length; i += stride) {
    let group = 0;
    if (mast) group = Math.min(2, i / 36);
    else if (kind === "tree" || (kind === "building" && mesh)) {
      const a = ids[i] * 3,
        b = ids[i + 1] * 3,
        c = ids[i + 2] * 3;
      const x = pos[a] + pos[b] + pos[c],
        y = pos[a + 1] + pos[b + 1] + pos[c + 1],
        z = pos[a + 2] + pos[b + 2] + pos[c + 2];
      if (wood) group = Number(y > 3 * middle);
      else if (kind === "tree")
        group = Number(x > 0) + (graphics.rich ? 2 * Number(z > 0) : 0);
      else
        group =
          Number(y > 3 * middle) + (graphics.rich ? 2 * Number(x > 0) : 0);
    }
    let list = groups.get(group);
    if (!list) groups.set(group, (list = []));
    for (let k = i; k < i + stride; k++) list.push(ids[k]);
  }
  const result = Array.from(groups.values(), (group) => cut(data, group));
  cuts.set(source, result);
  return result;
}

type Flight = {
  mesh: Mesh;
  start: Vector3;
  move: Vector3;
  turn: Vector3;
  angle: number;
  age: number;
  duration: number;
  lift: number;
  surface: number;
  scale: Vector3;
};
const limit = graphics.rich ? 32 : 16;
const active: Flight[] = [],
  free: Mesh[] = [];

// A pool slot owns at most one GPU geometry. Repeated pieces can share it
// and switching a slot releases the old buffers when the last user leaves.
function take(piece: Cut) {
  const index = free.findIndex((m) => m.geometry === piece.geometry);
  const mesh =
    index >= 0
      ? free.splice(index, 1)[0]
      : (free.pop() ??
        (active.length === limit
          ? active.shift()!.mesh
          : new Mesh("fragment", scene)));
  if (!piece.geometry || piece.geometry.isDisposed())
    piece.geometry = new Geometry(Geometry.RandomId(), scene, piece.data);
  if (mesh.geometry !== piece.geometry) {
    // Babylon can retain the shorter index range of the previous submesh
    // when the next occupant is larger (e.g. a trunk after a sign).
    mesh.releaseSubMeshes();
    mesh.geometry?.releaseForMesh(mesh, true);
    piece.geometry.applyToMesh(mesh);
  }
  mesh.isPickable = false;
  mesh.setEnabled(true);
  return mesh;
}

export function fracture(o: Thing, dx: number, dz: number) {
  // Cosmetic variation must not advance the traffic or lot random streams.
  const rand = random(
    Math.imul(Math.round(o.x * 10), 347) ^ Math.round(o.z * 10),
  );
  const building = o.kind === "building";
  return (
    source: Mesh | Shape,
    material: Material,
    sx = 1,
    sy = 1,
    sz = 1,
    angle = o.a,
    y = 0,
    mast = false,
  ) => {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    for (const piece of parts(source, o.kind, mast)) {
      const mesh = take(piece);
      mesh.material = material;
      mesh.sideOrientation =
        source instanceof Mesh
          ? source.sideOrientation
          : Material.CounterClockWiseSideOrientation;
      mesh.rotation.set(0, angle, 0);
      mesh.scaling.set(sx, sy, sz);
      const p = piece.center.multiply(mesh.scaling);
      const x = c * p.x + s * p.z,
        z = c * p.z - s * p.x;
      mesh.position.set(o.x + x, o.y + y + p.y, o.z + z);
      const half = piece.half.multiply(mesh.scaling);
      const h = Math.max(0, y + p.y);
      const duration = Math.sqrt((h + 1) / 11) + 0.12 + rand() * 0.16;
      // Panels land on their broad face. The pole and trunk fall with
      // the blow, while the crown and upper fittings travel farther.
      const distance = building ? 1.2 + rand() * 2.5 : 1.1 + h * 0.32;
      const spread =
        ((building ? 1 : 0.55) * distance) / Math.max(1, Math.hypot(x, z));
      const impulse = building ? 0.7 : distance;
      const move = new Vector3(
        x * spread + dx * impulse + rand() - 0.5,
        0,
        z * spread + dz * impulse + rand() - 0.5,
      );
      const flat = half.y <= Math.min(half.x, half.z);
      const across =
        half.x < half.z ||
        (half.x === half.z &&
          Math.abs(dx * c - dz * s) > Math.abs(dx * s + dz * c));
      // Tumble the textured side of the walls upwards.
      const tilt = flat ? 0 : ((building ? -1 : 1) * Math.PI) / 2;
      const turn = new Vector3(
        across ? 0 : tilt * Math.sign(move.x * s + move.z * c || 1),
        (rand() - 0.5) * (building ? 1.1 : 2.4),
        across ? -tilt * Math.sign(move.x * c - move.z * s || 1) : 0,
      );
      active.push({
        mesh,
        start: mesh.position.clone(),
        move,
        turn,
        angle,
        age: -(building ? Math.min(0.38, h * 0.014) : 0) - rand() * 0.08,
        duration,
        lift: building ? rand() * 0.5 : 0.6 + rand(),
        surface:
          Math.min(half.x, half.y, half.z, building ? 0.65 : 0.45) + 0.03,
        scale: mesh.scaling.clone(),
      });
    }
  };
}

export function updateFragments(dt: number) {
  for (let i = active.length - 1; i >= 0; i--) {
    const f = active[i],
      m = f.mesh;
    f.age += dt;
    if (f.age < 0) continue;
    const landed = f.age - f.duration;
    if (landed >= 1.8) {
      m.setEnabled(false);
      free.push(m);
      active.splice(i, 1);
      continue;
    }
    if (landed > 1.3) {
      f.scale.scaleToRef((1.8 - landed) * 2, m.scaling);
      continue;
    }
    if (landed > 0.28 + dt) continue;
    const u = clamp(f.age / f.duration, 0, 1);
    const slide = u * (1.4 - 0.4 * u);
    const p = m.position;
    p.x = f.start.x + f.move.x * slide;
    p.z = f.start.z + f.move.z * slide;
    const floor = terrain.height(p.x, p.z) + f.surface;
    const bounce = clamp(landed / 0.28, 0, 1);
    p.y =
      f.start.y +
      (floor - f.start.y) * u * u +
      4 * f.lift * u * (1 - u) +
      bounce * (1 - bounce);
    f.turn.scaleToRef(u * u * (3 - 2 * u), m.rotation);
    // A little roll mid-flight also separates the flat roof and fittings.
    m.rotation.z += (f.turn.y + 0.28) * u * (1 - u);
    m.rotation.y += f.angle;
  }
}
