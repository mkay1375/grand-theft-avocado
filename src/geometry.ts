import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Material } from "@babylonjs/core/Materials/material";
import { scene, color, shadow } from "./render";
export type Point = [number, number, number];
// Right handed, +Y up, UV origin at upper left. One vertex buffer per surface.
export class Shape {
  pos: number[] = [];
  normal: number[] = [];
  indices: number[] = [];
  uv: number[] = [];
  colors: number[] = [];
  horizontalTriangle(p: Point, q: Point, r: Point, hex: string, up = true) {
    const idx = this.pos.length / 3;
    const tint = color(hex);
    this.pos.push(...p, ...q, ...r);
    for (let i = 0; i < 3; i++) {
      this.normal.push(0, up ? 1 : -1, 0);
      this.colors.push(tint.r, tint.g, tint.b, 1);
      this.uv.push(0, 0);
    }
    this.indices.push(idx, idx + 1, idx + 2);
    return this;
  }
  quad(
    p: Point,
    q: Point,
    r: Point,
    s: Point,
    hex = "#ffffff",
    u = 1,
    v = 1,
    x = 0,
    y = 0,
  ) {
    const idx = this.pos.length / 3;
    const ax = q[0] - p[0],
      ay = q[1] - p[1],
      az = q[2] - p[2],
      bx = s[0] - p[0],
      by = s[1] - p[1],
      bz = s[2] - p[2];
    let nx = ay * bz - az * by,
      ny = az * bx - ax * bz,
      nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const tint = color(hex);
    this.pos.push(...p, ...q, ...r, ...s);
    for (let i = 0; i < 4; i++) {
      this.normal.push(nx, ny, nz);
      this.colors.push(tint.r, tint.g, tint.b, 1);
    }
    this.uv.push(x, y + v, x + u, y + v, x + u, y, x, y);
    this.indices.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
    return this;
  }
  flat(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    tint = "#ffffff",
    u = 1,
    v = 1,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z + d / 2,
      k = z - d / 2;
    return this.quad([l, y, f], [r, y, f], [r, y, k], [l, y, k], tint, u, v);
  }
  box(
    tint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    u = 1,
    v = 1,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      f = z + d / 2,
      k = z - d / 2;
    this.quad([l, b, f], [r, b, f], [r, t, f], [l, t, f], tint, u, v);
    this.quad([r, b, k], [l, b, k], [l, t, k], [r, t, k], tint, u, v);
    this.quad([l, b, k], [l, b, f], [l, t, f], [l, t, k], tint, u, v);
    this.quad([r, b, f], [r, b, k], [r, t, k], [r, t, f], tint, u, v);
    this.flat(x, t, z, w, d, tint, u, u);
    this.quad([l, b, k], [r, b, k], [r, b, f], [l, b, f], tint, u, u);
    return this;
  }
  vertices() {
    // Babylon retains CPU copies for picking and context restoration.
    // Keep the packed upload buffers instead of the growing JS arrays.
    const data = new VertexData();
    data.positions = new Float32Array(this.pos);
    data.normals = new Float32Array(this.normal);
    data.uvs = new Float32Array(this.uv);
    data.colors = new Float32Array(this.colors);
    data.indices =
      this.pos.length / 3 <= 65535
        ? new Uint16Array(this.indices)
        : new Uint32Array(this.indices);
    return data;
  }
  mesh(mat: Material, cast = true, receive = true, name = mat.name) {
    const m = new Mesh(name, scene);
    this.vertices().applyToMesh(m);
    m.sideOrientation = Material.CounterClockWiseSideOrientation;
    m.material = mat;
    m.receiveShadows = receive;
    if (cast) shadow?.addShadowCaster(m, false);
    return m;
  }
}
