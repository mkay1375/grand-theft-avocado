import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { capture } from "./render";
import { terrain, type Thing } from "./city";

type Placement = Pick<Thing, "x" | "y" | "z" | "a">;

// Broken props reuse the same model selection and local transforms, with
// a different destination for the geometry instead of a static instance.
export function instance(
  batch: Batch,
  o: Thing,
  sx = 1,
  sy = 1,
  sz = 1,
  a = o.a,
  y = 0,
) {
  batch.add(o, sx, sy, sz, a, y);
}

// Only the visible district occupies GPU instance buffers. Reuse the buffers
// across changes of district, detail level and saved destruction.
export class Batch {
  private matrices = new Float32Array(0);
  private panels?: Float32Array;
  private count = 0;
  private changed = false;
  constructor(
    readonly mesh: Mesh,
    reflect = false,
    wind = false,
  ) {
    mesh.setEnabled(false);
    mesh.doNotSyncBoundingInfo = true;
    // Wind shears crowns between uploads, outside their static bounds.
    mesh.alwaysSelectAsActiveMesh = wind;
    mesh.isPickable = false;
    if (reflect) capture.push(mesh);
  }
  private reserve() {
    const at = this.count++ * 16;
    if (at === this.matrices.length) {
      const next = new Float32Array(Math.max(at * 2, 64));
      next.set(this.matrices);
      this.matrices = next;
      if (this.panels) {
        const panels = new Float32Array(next.length / 4);
        panels.set(this.panels);
        this.panels = panels;
      }
      this.changed = true;
    }
    return at;
  }
  add(o: Placement, sx = 1, sy = 1, sz = 1, angle = o.a, y = 0) {
    const at = this.reserve();
    const m = this.matrices,
      c = Math.cos(angle),
      s = Math.sin(angle);
    m[at] = c * sx;
    m[at + 2] = -s * sx;
    m[at + 5] = sy;
    m[at + 8] = s * sz;
    m[at + 10] = c * sz;
    m[at + 12] = o.x;
    m[at + 13] = o.y + y;
    m[at + 14] = o.z;
    m[at + 15] = 1;
  }
  // One exterior atlas rectangle per wall, including narrow returns.
  addPanel(
    o: Placement,
    width: number,
    y: number,
    height: number,
    u: number,
    v: number,
    du: number,
    dv: number,
  ) {
    this.add(o, width, height, 1, o.a, y);
    const at = (this.count - 1) * 4;
    const uv = (this.panels ??= new Float32Array(this.matrices.length / 4));
    uv[at] = u;
    uv[at + 1] = v;
    uv[at + 2] = du;
    uv[at + 3] = dv;
  }
  // Affinely map a horizontal unit triangle to one ear of a roof. The two
  // non-orthogonal axes stay in XZ, so the upward normal is unchanged.
  addRoof(
    [x, z]: [number, number],
    [u, v]: [number, number],
    [p, q]: [number, number],
    y: number,
  ) {
    const at = this.reserve(),
      m = this.matrices;
    m[at] = u - x;
    m[at + 2] = v - z;
    m[at + 5] = 1;
    m[at + 8] = p - x;
    m[at + 10] = q - z;
    m[at + 12] = x;
    m[at + 13] = y;
    m[at + 14] = z;
    m[at + 15] = 1;
  }
  // Shear flat details onto the tangent plane while keeping trunks upright.
  addGround(o: Thing) {
    this.add(o);
    const at = (this.count - 1) * 16;
    const c = Math.cos(o.a),
      s = Math.sin(o.a);
    this.matrices[at + 1] = terrain.grade(o.x, o.z, c, -s);
    this.matrices[at + 9] = terrain.grade(o.x, o.z, s, c);
  }
  upload() {
    const m = this.mesh;
    m.setEnabled(this.count > 0);
    if (this.changed) {
      m.thinInstanceSetBuffer("matrix", this.matrices, 16, false);
      if (this.panels)
        m.thinInstanceSetBuffer("panelUV", this.panels, 4, false);
      this.changed = false;
      m.thinInstanceCount = this.count;
    } else {
      m.thinInstanceCount = this.count;
      if (this.count) m.thinInstanceBufferUpdated("matrix");
      if (this.count && this.panels) m.thinInstanceBufferUpdated("panelUV");
    }
    // Only the active prefix is valid. Refresh once when scenery changes,
    // after setting the count, never against unused buffer capacity.
    if (this.count && !m.alwaysSelectAsActiveMesh)
      m.thinInstanceRefreshBoundingInfo();
    this.count = 0;
  }
  breeze(t: number) {
    const m = this.matrices;
    if (!this.mesh.thinInstanceCount) return;
    for (let i = 0; i < this.mesh.thinInstanceCount * 16; i += 16) {
      const phase = t * 1.28 + m[i + 12] * 0.12 + m[i + 14] * 0.045;
      // Shear about the trunk base so motion increases towards the crown.
      m[i + 4] =
        m[i + 5] * (0.006 * Math.sin(phase) + 0.002 * Math.sin(phase * 3.1));
      m[i + 6] = m[i + 5] * 0.003 * Math.cos(phase * 1.76);
    }
    this.mesh.thinInstanceBufferUpdated("matrix");
  }
}
