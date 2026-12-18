import { assetUrl } from "./assets";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Material } from "@babylonjs/core/Materials/material";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Batch } from "./batches";
import { paint, storey, levelsAt } from "./art";
import type { Thing } from "./city";
import { Shape } from "./geometry";
import { blend, scene, surface } from "./render";
import { graphics } from "./graphics";
import { shopMix, storefronts } from "./shopMix";
import { repairBay, wrench } from "./servicePoints";
import { CityGlow } from "./cityGlow";

// One reusable vertex buffer per visible district, not one draw per sign.
// Positions, normals and UVs only change with the surrounding scenery.
class Fronts {
  private readonly mesh: Mesh;
  private readonly material = surface("shop signs");
  private positions = new Float32Array(0);
  private normals = new Float32Array(0);
  private uv = new Float32Array(0);
  private vertices = 0;
  private texture: Texture;
  ready = false;
  retryAt = Infinity;
  constructor(district: number, changed: () => void) {
    this.mesh = new Mesh("shop fronts " + district, scene);
    this.mesh.setEnabled(false);
    this.mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.isPickable = false;
    this.mesh.receiveShadows = true;
    this.mesh.material = this.material;
    new CityGlow(this.material, "ShopLights");
    this.texture = new Texture(
      assetUrl(`shops/${district}-${graphics.rich ? "full" : "mobile"}.webp`),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      () => {
        if (!this.mesh.isDisposed()) {
          this.ready = true;
          changed();
        }
      },
      () => {
        this.retryAt = performance.now() + 15000;
      },
    );
    this.texture.anisotropicFilteringLevel = graphics.rich ? 4 : 2;
    this.texture.wrapU = this.texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.material.albedoTexture = this.texture;
  }
  illuminate(night: number) {
    this.material.emissiveColor.set(
      0.18 + 1.15 * night,
      0.18 + 0.98 * night,
      0.18 + 0.78 * night,
    );
  }
  dispose() {
    this.mesh.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
  begin(lots: number) {
    this.mesh.setEnabled(lots > 0);
    this.vertices = 0;
    // Four units, up to two quads each per lot.
    const size = lots * 32;
    if (!size || size <= this.positions.length / 3) return;
    const capacity = 2 ** Math.ceil(Math.log2(size));
    this.positions = new Float32Array(capacity * 3);
    this.normals = new Float32Array(capacity * 3);
    this.uv = new Float32Array(capacity * 2);
    const indices = new Uint16Array(capacity * 1.5);
    for (let i = 0; i < capacity; i += 4)
      indices.set([i, i + 1, i + 2, i, i + 2, i + 3], i * 1.5);
    this.mesh.setVerticesData("position", this.positions, true);
    this.mesh.setVerticesData("normal", this.normals, true);
    this.mesh.setVerticesData("uv", this.uv, true);
    this.mesh.setIndices(indices);
  }
  add(center: Thing, slot: number, sx: number, sy: number, sz: number) {
    const c = Math.cos(center.a),
      s = Math.sin(center.a),
      half = 3.87 * sx;
    const u = (slot % 3) * 768,
      v = Math.floor(slot / 3) * 336;
    const panel = (
      low: number,
      high: number,
      depth: number,
      top: number,
      bottom: number,
    ) => {
      const x = center.x + s * depth * sz,
        z = center.z + c * depth * sz,
        y = center.y;
      for (let k = 0; k < 4; k++) {
        const horizontal = k === 1 || k === 2 ? 1 : -1;
        const i = this.vertices++;
        this.positions[i * 3] = x + c * horizontal * half;
        this.positions[i * 3 + 1] = y + (k < 2 ? low : high) * sy;
        this.positions[i * 3 + 2] = z - s * horizontal * half;
        this.normals[i * 3] = s;
        this.normals[i * 3 + 2] = c;
        this.uv[i * 2] = (u + 384 + horizontal * 380) / 2304;
        this.uv[i * 2 + 1] = (v + (k < 2 ? bottom : top)) / 2016;
      }
    };
    if (slot >= 15) panel(0.09, 3.38, 0.08, 4, 332);
    else {
      panel(0.09, 2.29, 0.046, 109, 332);
      panel(2.29, 3.38, 0.335, 4, 108);
    }
  }
  upload() {
    this.mesh.subMeshes[0].indexCount = this.vertices * 1.5;
    this.mesh.updateVerticesData("position", this.positions);
    this.mesh.updateVerticesData("normal", this.normals);
    this.mesh.updateVerticesData("uv", this.uv);
  }
}

type AddBatch = (mesh: Mesh, reflect?: boolean) => Batch;
function fixtures(batch: AddBatch, neutral: ReturnType<typeof surface>) {
  const frames = new Shape()
    .box("#312d2c", 0, 2.83, 0.166, 7.73, 1.08, 0.32)
    .box("#272625", 0, 2.276, 0.19, 7.69, 0.062, 0.36);
  for (const x of [-3.79, -2.49, -0.99, 0, 0.99, 2.49, 3.79])
    frames.box("#343433", x, 1.18, 0.16, 0.052, 2.2, 0.116);
  for (const x of [-0.144, 0.144])
    frames.box("#e5d199", x, 1.15, 0.297, 0.044, 0.51, 0.069);
  const glass = blend(
    surface("display glass", "#8fb7ca", undefined, 0.14, 0.53),
  );
  glass.alpha = 0.21;
  const pane = new Shape().quad(
    [-3.8, 0.11, 0.203],
    [3.8, 0.11, 0.203],
    [3.8, 2.23, 0.203],
    [-3.8, 2.23, 0.203],
  );
  const lamps = surface("shop lighting", "#ffe9b6");
  lamps.unlit = true;
  const light = new Shape();
  for (const x of [-3, -1.7, 1.7, 3])
    light.box("#fff6e3", x, 2.154, 0.12, 1.073, 0.045, 0.086);
  const cross = new Shape()
    .box("#57ffad", -3.23, 2.82, 0.42, 0.16, 0.68, 0.11)
    .box("#57ffad", -3.23, 2.82, 0.42, 0.68, 0.16, 0.11);
  // Share one illuminated wrench sign across all active garage shutters.
  const fascia = surface(
    "repair sign",
    "#ffffff",
    paint(512, 96, (c) => {
      c.fillStyle = "#102639";
      c.fillRect(0, 0, 512, 96);
      c.fillStyle = "#105284";
      c.fillRect(5, 5, 502, 86);
      c.fillStyle = "#70d8ff";
      c.fillRect(5, 5, 87, 86);
      c.fillRect(92, 83, 415, 8);
      c.font = "700 64px Vazirmatn";
      c.textAlign = "center";
      c.fillStyle = "#fff8de";
      c.fillText("تعمیرگاه خودرو", 299, 61, 380);
      c.translate(48, 48);
      c.scale(3.2, 3.2);
      c.fillStyle = "#102639";
      c.fill(new Path2D(wrench));
    }),
  );
  fascia.unlit = true;
  const garage = new Shape()
    .box("#ffffff", 0, 2.77, 0.18, 5.6, 1.08, 0.22, 0, 0)
    .quad(
      [-2.8, 2.23, 0.3],
      [2.8, 2.23, 0.3],
      [2.8, 3.31, 0.3],
      [-2.8, 3.31, 0.3],
    );
  const canopy = (color: string) => {
    const canopy = new Shape();
    for (let k = 0; k < 14; k++) {
      const tint = k % 2 ? "#efdab0" : color,
        x = -3.78 + k * 0.54;
      const a: [number, number, number] = [x, 2.1, 1.17],
        b: [number, number, number] = [x + 0.54, 2.1, 1.17],
        c: [number, number, number] = [x + 0.54, 2.34, 0.35],
        d: [number, number, number] = [x, 2.34, 0.35];
      canopy
        .quad(a, b, c, d, tint)
        .quad(d, c, b, a, tint)
        .box(tint, x + 0.27, 2.03, 1.16, 0.54, 0.146, 0.039);
    }
    return batch(canopy.mesh(neutral));
  };
  const produce = new Shape();
  for (const x of [-2.4, 2.4]) {
    produce
      .box("#7f5539", x, 0.373, 0.647, 2.06, 0.53, 0.715)
      .box("#d4a961", x, 0.655, 0.647, 2.15, 0.066, 0.78);
    for (let j = 0; j < 12; j++) {
      produce.box(
        ["#e9b738", "#b0412c", "#809343"][j % 3],
        x + ((j % 6) - 2.5) * 0.323,
        0.76,
        0.5 + (j < 6 ? 0.29 : 0),
        0.29,
        0.17,
        0.265,
      );
    }
  }
  return {
    frames: batch(frames.mesh(neutral, false)),
    pane: batch(pane.mesh(glass, false)),
    lamps: batch(light.mesh(lamps, false, false)),
    cross: batch(cross.mesh(lamps, false, false)),
    garage: batch(garage.mesh(fascia, false, false)),
    green: canopy("#205847"),
    red: canopy("#9f3b2e"),
    produce: batch(produce.mesh(neutral)),
  };
}

type Lot = { o: Thing; lod: number; variant: number };
export function shops(batch: AddBatch, neutral: ReturnType<typeof surface>) {
  const limit = graphics.rich ? 3 : 2;
  const items = fixtures(batch, neutral);
  const cached = new Map<number, Fronts>();
  const visible = new Map<number, Lot[]>();
  let started = false,
    dirty = false;
  // The original shell is visible until the district sheet is ready.
  scene.onAfterRenderObservable.addOnce(() => {
    started = true;
    dirty = true;
  });
  function visit(o: Thing, lod: number, district: number, variant: number) {
    if (!started || lod > 1) return;
    let lots = visible.get(district);
    if (!lots) visible.set(district, (lots = []));
    lots.push({ o, lod, variant });
  }
  function unit(fronts: Fronts, district: number, { o, variant, lod }: Lot) {
    const levels = levelsAt(o.h);
    const sx = o.d / 16,
      sy = o.h / levels / storey,
      sz = o.w / 16;
    storefronts(o, district, variant, (x, z, a, side, slot) => {
      const center = { ...o, x, z, a };
      fronts.add(center, slot, sx, sy, sz);
      if (slot === 15 && repairBay(o, side))
        items.garage.add(center, sx, sy, sz);
      if (slot >= 15 || lod !== 0) return;
      const trade = shopMix[district - 1][slot];
      items.frames.add(center, sx, sy, sz);
      items.pane.add(center, sx, sy, sz);
      items.lamps.add(center, sx, sy, sz);
      if (trade === "pharmacy") items.cross.add(center, sx, sy, sz);
      if (trade === "cafe" || trade === "florist")
        items.green.add(center, sx, sy, sz);
      if (trade === "kitchen" || trade === "juice")
        items.red.add(center, sx, sy, sz);
      if (trade === "produce" || trade === "nuts")
        items.produce.add(center, sx, sy, sz);
    });
  }
  visit.illuminate = (night: number) => {
    for (const fronts of cached.values()) fronts.illuminate(night);
  };
  visit.refresh = () => {
    const retry = performance.now();
    for (const fronts of cached.values())
      if (fronts.retryAt <= retry) return true;
    const result = dirty;
    dirty = false;
    return result;
  };
  visit.upload = () => {
    // Keep the most populated visible districts. A narrow boundary sliver
    // uses the ordinary facade until there's room for its sheet.
    const active = [...visible]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, limit);
    for (const [district, fronts] of cached) {
      if (
        !active.some(([id]) => id === district) ||
        fronts.retryAt <= performance.now()
      ) {
        cached.delete(district);
        fronts.dispose();
      }
    }
    for (const [district, lots] of active) {
      let fronts = cached.get(district);
      if (!fronts) {
        fronts = new Fronts(district, () => {
          dirty = true;
        });
        cached.set(district, fronts);
      }
      if (!fronts.ready) continue;
      fronts.begin(lots.length);
      for (const lot of lots) unit(fronts, district, lot);
      fronts.upload();
    }
    visible.clear();
  };
  return visit;
}
