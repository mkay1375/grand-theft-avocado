import { footingDepth } from "./footprintClearance";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { profiles } from "./architecture";
import { elevations, storey } from "./art";
import type { Batch } from "./batches";
import { foundationDepth, type Thing } from "./city";
import { CityGlow } from "./cityGlow";
import { Shape } from "./geometry";
import { surface } from "./render";
import { plan, type Span } from "./footprintPlan";
import { cutBuilding } from "./footprintFracture";

type Finish = ReturnType<typeof surface>;
type AddBatch = (mesh: Batch["mesh"], reflect?: boolean) => Batch;

// One thin-instance draw per style for all the street and courtyard walls.
// The same atlas rectangle is projected onto the debris on impact.
class PanelUV extends MaterialPluginBase {
  constructor(material: Finish) {
    super(material, "PanelUV", 110, undefined, true, true);
  }
  getClassName() {
    return "PanelUV";
  }
  getAttributes(attributes: string[]) {
    attributes.push("panelUV");
  }
  getCustomCode(stage: string) {
    return stage === "vertex"
      ? {
          CUSTOM_VERTEX_DEFINITIONS: "attribute vec4 panelUV;",
          CUSTOM_VERTEX_UPDATE_POSITION:
            "uvUpdated = panelUV.xy + uvUpdated * panelUV.zw;",
        }
      : null;
  }
}

function wall(tint: string, bottom: number, top: number) {
  return new Shape().quad(
    [-0.5, bottom, 0],
    [0.5, bottom, 0],
    [0.5, top, 0],
    [-0.5, top, 0],
    tint,
  );
}

function entrance() {
  const shape = new Shape()
    .box("#64574b", 0, 2.92, 0.4, 4.5, 0.19, 0.86)
    .box("#c4b5a3", 0, 0.1, 0.26, 3.68, 0.2, 0.54)
    .box("#bd9e6d", 0.39, 1.24, 0.13, 0.052, 0.72, 0.085)
    .box("#4e4842", 1.78, 1.4, 0.27, 0.22, 0.39, 0.07);
  for (const side of [-1, 1]) {
    shape
      .box("#d9c9b3", 1.78 * side, 1.42, 0.105, 0.35, 2.84, 0.25)
      .box("#373a3a", 0.51 * side, 1.48, 0.07, 0.069, 2.51, 0.084);
  }
  return shape;
}

// A storefront can cover part of a long, subdivided edge. Leave its whole
// extent clear of residential canopies, even across a panel seam.
function overlapsShop(span: Span, front: Thing) {
  const c = Math.cos(front.a),
    s = Math.sin(front.a);
  const dx = span.x - front.x,
    dz = span.z - front.z;
  return (
    Math.abs(dx * c - dz * s - front.w / 2) < 0.45 &&
    Math.abs(dx * s + dz * c) < (front.d + span.width) / 2
  );
}

// A single reusable storey of masonry for each width. Map the neighbourhood
// finish in metres and leave real reveals around the windows in the atlas.
function relief(style: number, width: number) {
  const { bays, head, kind, balcony } = elevations[style];
  const stone = new Shape(),
    trim = new Shape(),
    glass = new Shape();
  const tile = kind === "brick" ? 1.96 : 3.2;
  const w = width / 2,
    offset = 8 - w;
  const block = (x: number, y: number, span: number, h: number) =>
    stone.box("#ffffff", x, y, 0.062, span, h, 0.158, span / tile, h / tile);
  let edge = -w;
  block(0, (storey + head) / 2, width, storey - head);
  for (const [center, length, sill, panes] of bays) {
    const x = center + offset,
      left = x - length / 2,
      right = x + length / 2;
    if (right > w) break;
    block((left + edge) / 2, head / 2, left - edge, head);
    block(x, sill / 2, length, sill);
    edge = right;
    glass.quad(
      [left, sill, 0.036],
      [right, sill, 0.036],
      [right, head, 0.036],
      [left, head, 0.036],
    );
    for (let i = 1; i < panes; i++)
      trim.box(
        "#414340",
        left + (length * i) / panes,
        (head + sill) / 2,
        0.074,
        0.062,
        head - sill,
        0.105,
      );
    trim.box("#393d3d", x, head - 0.46, 0.072, length, 0.06, 0.09);
    if (kind !== "office")
      trim.box("#e6d8bf", x, sill, 0.137, length + 0.25, 0.104, 0.36);
  }
  block((w + edge) / 2, head / 2, w - edge, head);
  if (kind === "terrace") {
    for (let i = 0; i < (width === 16 ? 8 : 4); i++)
      trim.box(
        "#844329",
        offset - 0.82 + i * 0.22,
        storey / 2,
        0.21,
        0.12,
        storey,
        0.23,
      );
  }
  if (kind === "office" || kind === "limestone") {
    for (const s of [-1, 1])
      trim.box(
        kind === "office" ? "#424b51" : "#dbc8ab",
        s * (w - 0.14),
        storey / 2,
        0.18,
        0.26,
        storey,
        0.4,
      );
  }
  trim.box("#dfd5bf", 0, 0.04, 0.17, width, 0.15, 0.39);
  if (balcony && width === 16) {
    const [x, length] = balcony;
    trim.box("#e4d9c3", x, 0.03, 0.51, length, 0.21, 1.08);
    trim.box("#353639", x, 1.11, 1, length, 0.072, 0.075);
    for (let i = 0; i <= 14; i++)
      trim.box(
        "#37373a",
        x + length * (i / 14 - 0.5),
        0.61,
        1,
        0.045,
        0.99,
        0.052,
      );
    for (const s of [-1, 1])
      trim.box("#37373a", x + (s * length) / 2, 1.11, 0.54, 0.065, 0.07, 0.93);
  }
  return { stone, trim, glass };
}

function parapet(district: number) {
  const { body, accent, motif } = profiles[district - 1];
  // The coping reaches a few centimetres over the facade. Most of the
  // parapet is inside the footprint so small courtyards stay open.
  const shape = new Shape()
    .box(body, 0, 0.26, -0.1, 1, 0.54, 0.26)
    .box("#e2d6c1", 0, 0.57, -0.1, 1, 0.11, 0.38)
    .box(body, 0, -0.12, 0.14, 1, 0.24, 0.37);
  if (motif === "tile" || motif === "courses" || motif === "pilasters")
    shape.box(accent, 0, -0.21, 0.326, 1, 0.084, 0.08);
  else shape.box(accent, 0, 0.41, 0.035, 1, 0.112, 0.053);
  return shape;
}

function utilityRoom() {
  return new Shape()
    .box("#d0bfa8", 0, 1.27, 0, 3.68, 2.54, 3.4)
    .box("#e7ddc9", 0, 2.59, 0, 4, 0.17, 3.69)
    .box("#504f4e", 0.67, 1.08, 1.723, 1.08, 2.16, 0.081)
    .box("#938a7c", -0.86, 2.99, -0.97, 0.51, 0.86, 0.5)
    .box("#c7b9a4", -0.86, 3.44, -0.97, 0.68, 0.11, 0.65)
    .box("#4b4c4a", 1.35, 3.79, -0.73, 0.065, 2.3, 0.065)
    .box("#4b4c4a", 1.35, 4.73, -0.73, 1.19, 0.066, 0.068);
}
function cooler() {
  const shape = new Shape()
    .box("#565658", 0, 0.21, 0, 1.55, 0.42, 1.52)
    .box("#86a4a5", 0, 0.93, 0, 1.52, 1.09, 1.42)
    .box("#cecfc2", 0, 1.52, 0, 1.62, 0.096, 1.54);
  for (let i = 0; i < 5; i++)
    for (const side of [-1, 1])
      shape.box("#364246", 0, 0.57 + i * 0.17, side * 0.72, 1.31, 0.076, 0.052);
  return shape;
}

export function mappedBuildings(
  batch: AddBatch,
  neutral: Finish,
  materials: Finish[],
  windows: Finish,
  atlas: (style: number, mapped?: Finish) => Finish,
) {
  const deck = batch(
    new Shape()
      .horizontalTriangle([0, 0, 0], [0, 0, 1], [1, 0, 0], "#90887d")
      .mesh(neutral, true, true, "mapped roof"),
    true,
  );
  const foundation = batch(
    wall("#827d74", -foundationDepth, 0).mesh(
      neutral,
      false,
      true,
      "mapped foundation",
    ),
    true,
  );
  const room = utilityRoom(),
    vents = cooler();
  const doors = batch(entrance().mesh(neutral, true, true, "mapped entrance"));
  const stairs = batch(
    room.mesh(neutral, true, true, "mapped stairwell"),
    true,
  );
  const fan = batch(vents.mesh(neutral, true, true, "mapped cooler"));
  const walls = new Map<number, Batch>(),
    caps = new Map<number, Batch>();
  const finishes = new Map<
    number,
    { stone: Batch; trim: Batch; glass: Batch }
  >();
  function shell(style: number) {
    let b = walls.get(style);
    if (!b) {
      const mat = surface("mapped facade " + style);
      mat.albedoTexture = atlas(style, mat).albedoTexture;
      new CityGlow(mat, "RoomLights");
      new PanelUV(mat);
      b = batch(wall("#ffffff", 0, 1).mesh(mat), true);
      walls.set(style, b);
    }
    return b;
  }
  function detail(style: number, width: number) {
    const key = style * 2 + Number(width === 16);
    let group = finishes.get(key);
    if (!group) {
      const { stone, trim, glass } = relief(style, width);
      group = {
        stone: batch(
          stone.mesh(materials[style], true, true, "mapped masonry"),
        ),
        trim: batch(trim.mesh(neutral, true, true, "mapped trim")),
        glass: batch(glass.mesh(windows, false, false, "mapped glass")),
      };
      finishes.set(key, group);
    }
    return group;
  }

  const draw = (
    o: Thing,
    lod: number,
    x: number,
    z: number,
    scale: number,
    front?: Thing,
  ) => {
    const p = plan(o),
      facade = shell(o.style);
    for (const [a, b, c] of p.roof) deck.addRoof(a, b, c, o.y + o.h);
    let cap: Batch | undefined;
    if (lod < 3) {
      const district = o.district!;
      cap = caps.get(district);
      if (!cap) {
        cap = batch(
          parapet(district).mesh(neutral, true, true, "mapped parapet"),
          true,
        );
        caps.set(district, cap);
      }
      for (const unit of p.equipment) {
        if (unit.room) stairs.add(unit);
        else if (lod < 2) fan.add(unit);
      }
    }
    const footing = footingDepth(o, foundationDepth) / foundationDepth;
    for (const span of p.spans) {
      foundation.add(span, span.width, footing);
      const width = span.module;
      for (const band of span.panels) {
        facade.addPanel(
          span,
          span.width,
          band.base,
          band.height,
          band.u,
          band.v,
          band.du,
          band.dv,
        );
      }
      if (!cap) continue;
      cap.add(span, span.width + 0.04, 1, 1, span.a, o.h);
      if (lod > 1 || !width) continue;
      // A large complex can wrap around the camera. Drop relief per wing
      // and per floor to bound work when most of it is over the horizon.
      const distance = Math.max(
        0,
        Math.hypot(span.x - x, span.z - z) - span.width / 2,
      );
      if (distance * scale >= 80) continue;
      if (!front || !overlapsShop(span, front))
        doors.add(
          span,
          span.width / (width === 16 ? 16 : 5.44),
          p.ground / storey,
        );
      if (!p.floors) continue;
      const cast = detail(o.style, width);
      const sx = span.width / width,
        sy = p.rise / storey;
      for (let i = 0; i < p.floors; i++) {
        const base = p.ground + i * p.rise;
        const range = (distance * distance + base * base) * scale * scale;
        if (range >= 80 * 80) break;
        cast.stone.add(span, sx, sy, 1, span.a, base);
        cast.trim.add(span, sx, sy, 1, span.a, base);
        if (range < 30 * 30) cast.glass.add(span, sx, sy, 1, span.a, base);
      }
    }
  };
  draw.fragments = (o: Thing, small: boolean) =>
    cutBuilding(o, small, atlas(o.style), neutral, room, vents);
  return draw;
}
