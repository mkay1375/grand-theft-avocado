import {
  elevations,
  facade,
  random,
  floorType,
  floorCounts,
  storey,
} from "./art";
import type { Thing } from "./city";
import { Shape, type Point } from "./geometry";
import { surface, blend } from "./render";
import type { Batch } from "./batches";
import { CityGlow } from "./cityGlow";
import { atlasFloors } from "./footprintPlan";
import { mappedBuildings } from "./mappedBuildings";

const plaster = "#e2d6c1",
  charcoal = "#282930";

function roof(style: number, detailed: boolean, pieces?: Shape[]) {
  const { kind, stone } = elevations[style];
  const cap = kind === "office" ? "#b8b8b1" : plaster;
  const deck = new Shape().box("#90887d", 0, 0, 0, 16.45, 0.28, 16.45);
  // Raised perimeter and coping, with a deeper cornice in limestone.
  const ledge = kind === "limestone" ? 16.94 : 16.54;
  for (const s of [-1, 1]) {
    deck
      .box(stone, 0, 0.39, s * 8, 16.3, 0.61, 0.3)
      .box(stone, s * 8, 0.39, 0, 0.3, 0.61, 15.7)
      .box(cap, 0, 0.75, s * 8, ledge, 0.12, ledge - 16)
      .box(cap, s * 8, 0.75, 0, ledge - 16, 0.12, 32 - ledge);
  }
  // Set-back stair penthouses, louvred coolers and ventilation stacks.
  const roof = pieces ? new Shape() : deck;
  pieces?.push(deck, roof);
  const office = kind === "office",
    x = style % 2 ? 2.7 : -2.7;
  const width = office ? 8 : 4.7,
    h = office ? 3.2 : 2.6;
  roof
    .box(stone, x, h / 2, -1.7, width, h, 5.6)
    .box(cap, x, h, -1.7, width + 0.5, 0.21, 6.1);
  if (kind === "terrace" || office) {
    roof.box("#574d41", 0, 2.48, 4.68, 12, 0.19, 3.8);
    for (const x of [-5.7, 0, 5.7])
      for (const z of [3.1, 6.21])
        roof.box("#584c42", x, 1.29, z, 0.14, 2.39, 0.14);
  }
  if (!detailed) return deck;
  roof
    .box("#4c4a49", x, 1.22, 1.13, 1.14, 2.18, 0.08)
    .box("#524f49", x - 1.1, h + 0.43, -3, 0.53, 0.85, 0.56)
    .box("#908e86", x - 1.1, h + 0.89, -3, 0.69, 0.11, 0.71);
  const coolers = pieces ? new Shape() : roof;
  pieces?.push(coolers);
  for (const z of office ? [-3, 0, 3] : [-1, 2]) {
    coolers
      .box("#505356", -x, 0.33, z, 1.78, 0.5, 1.7)
      .box("#94a7a5", -x, 1.03, z, 1.61, 1.13, 1.51)
      .box("#cecec2", -x, 1.61, z, 1.76, 0.09, 1.62);
    for (let i = 0; i < 5; i++)
      coolers.box("#364246", -x, 0.73 + i * 0.16, z + 0.76, 1.37, 0.084, 0.04);
  }
  if (kind !== "terrace" && !office) {
    roof.box("#484746", x + 1, 4.03, -2, 0.064, 3.1, 0.064);
    for (const y of [5.1, 5.5])
      roof.box("#484746", x + 1, y, -2, 1.75, 0.057, 0.07);
  }
  return deck;
}

function frontage(side: number) {
  const s = [0, 1, 0, -1][side],
    c = [1, 0, -1, 0][side];
  const point = (x: number, y: number, z: number): Point => [
    c * x + s * (8 + z),
    y,
    c * (8 + z) - s * x,
  ];
  return { s, point };
}

function shell(count: number) {
  const shape = new Shape(),
    height = (count + 1) * storey;
  const rows = count + 2;
  for (let side = 0; side < 4; side++) {
    const { s, point } = frontage(side);
    const strip = (y: number, h: number, v: number, length: number) =>
      shape.quad(
        point(-8, y, 0),
        point(8, y, 0),
        point(8, y + h, 0),
        point(-8, y + h, 0),
        "#ffffff",
        1,
        length / rows,
        0,
        v / rows,
      );
    if (s) strip(0, height, 0, count + 1);
    else {
      if (count) strip(storey, height - storey, 0, count);
      strip(0, storey, count + 1, 1);
    }
  }
  if (count) return shape.flat(0, height, 0, 16, 16, "#ffffff", 0, 0);
  // With no upper rows, sample mortar beside the lobby instead of the lit fascia.
  return shape.quad(
    [-8, height, 8],
    [8, height, 8],
    [8, height, -8],
    [-8, height, -8],
    "#bab3a8",
    0,
    0,
    0.02,
    0.58,
  );
}

// Split each elevation along shared jagged seams in storey units. Project
// the same facade atlas onto the new corners, including the two alternative
// ground floors. The cut faces sample a single patch of masonry.
function wallPieces(count: number, small: boolean) {
  const pieces: Shape[] = [];
  const levels = count + 1,
    rows = levels + 1,
    bands = Math.min(count || 1, small ? 2 : 3),
    rand = random(7129 + count);
  for (let side = 0; side < 4; side++) {
    const { point, s } = frontage(side);
    let bottom = [0, 0, 0, 0, 0];
    for (let band = 0; band < bands; band++) {
      const top = bottom.map(() =>
        band === bands - 1
          ? levels
          : Math.max(1.05, ((band + 0.65 + rand() * 0.7) * levels) / bands),
      );
      // Leave one course whole and split the others at different bays.
      const seam =
        bands > 1 && band === side % bands ? 4 : 1 + Math.floor(rand() * 3);
      let part = new Shape();
      pieces.push(part);
      for (let i = 0; i < 4; i++) {
        if (i === seam) {
          part = new Shape();
          pieces.push(part);
        }
        const x = 4 * i - 8;
        const a = point(x, bottom[i] * storey, 0),
          b = point(x + 4, bottom[i + 1] * storey, 0),
          c = point(x + 4, top[i + 1] * storey, 0),
          d = point(x, top[i] * storey, 0);
        const base = !s && !band && count > 0;
        // The residential entrance uses the extra row below the shop strip.
        if (base)
          part.quad(
            a,
            b,
            point(x + 4, storey, 0),
            point(x, storey, 0),
            "#ffffff",
            0.25,
            1 / rows,
            i / 4,
            levels / rows,
          );
        const uv = part.uv.length;
        part.quad(
          base ? point(x, storey, 0) : a,
          base ? point(x + 4, storey, 0) : b,
          c,
          d,
          "#ffffff",
          0.25,
          0,
          i / 4,
        );
        const offset = !s && !count ? 1 : 0;
        part.uv[uv + 1] = (offset + levels - (base ? 1 : bottom[i])) / rows;
        part.uv[uv + 3] = (offset + levels - (base ? 1 : bottom[i + 1])) / rows;
        part.uv[uv + 5] = (offset + levels - top[i + 1]) / rows;
        part.uv[uv + 7] = (offset + levels - top[i]) / rows;

        const inset = ([x, y, z]: Point): Point => [x * 0.96, y, z * 0.96];
        const [p, q, r, t] = [a, b, c, d].map(inset);
        part.quad(q, p, t, r, "#b4a99e", 0, 0);
        part.quad(a, p, q, b, plaster, 0, 0);
        part.quad(d, c, r, t, plaster, 0, 0);
        if (i === 0 || i === seam) part.quad(a, d, t, p, plaster, 0, 0);
        if (i === 3 || i + 1 === seam) part.quad(b, q, r, c, plaster, 0, 0);
      }
      bottom = top;
    }
  }
  return pieces;
}

type Surfaces = { masonry: Shape; frames: Shape; glass: Shape };

// Work in local frontage coordinates. Z is the projection past the collider.
function facadeTools(
  { masonry, frames, glass }: Surfaces,
  style: number,
  side: number,
) {
  const elevation = elevations[style];
  const tile = elevation.kind === "brick" ? 1.96 : 3.2;
  const { s, point } = frontage(side);
  function box(
    g: Shape,
    tint: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ) {
    g.box(
      tint,
      ...point(x, y, z),
      s ? depth : width,
      height,
      s ? width : depth,
      width / tile,
      height / tile,
    );
  }
  const trim = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    tint = charcoal,
  ) => box(frames, tint, x, y, z, width, height, depth);
  const wall = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ) => box(masonry, "#ffffff", x, y, z, width, height, depth);
  function pane(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
  ) {
    const a = width / 2,
      b = height / 2;
    glass.quad(
      point(x - a, y - b, z),
      point(x + a, y - b, z),
      point(x + a, y + b, z),
      point(x - a, y + b, z),
    );
  }

  return { s, side, point, trim, wall, pane, frames, elevation };
}

type Face = ReturnType<typeof facadeTools>;

function groundFloor(face: Face, lod: number) {
  const {
    s,
    trim,
    wall,
    pane,
    elevation: { kind },
  } = face;
  trim(0, 3.44, 0.28, s ? 17.29 : 15.83, 0.18, 0.73, plaster);
  trim(0, 0.06, 0.26, s ? 17.22 : 15.82, 0.17, 0.7, "#93897e");
  for (const x of [-7.93, 7.93]) wall(x, 1.72, 0.18, 0.32, 3.46, 0.47);
  if (!s) {
    // Return walls meet the street at right angles. The door canopy
    // and steps sit inside the same clearance as the shop awnings.
    trim(0, 2.91, 0.58, 4.7, 0.18, 1.27, "#60564d");
    for (const x of [-1.76, 1.76]) wall(x, 1.46, 0.2, 0.36, 2.9, 0.46);
    for (const x of [-5.14, 5.1])
      trim(x, 2.81, 0.16, 4.76, 0.17, 0.39, plaster);
    if (kind === "office") {
      for (const x of [-5.12, 5.06]) {
        if (!lod) pane(x, 1.45, 0.06, 4.36, 2.52);
        for (const k of [-1.09, 0, 1.09])
          trim(x + k, 1.45, 0.13, 0.07, 2.56, 0.11);
      }
    }
    if (!lod) {
      pane(0, 1.54, 0.055, 3.05, 2.55);
      trim(0, 0.11, 0.5, 3.42, 0.25, 1.04, "#b2aa9e");
      for (const x of [-0.51, 0.51]) trim(x, 1.52, 0.1, 0.07, 2.58, 0.1);
      trim(0.39, 1.32, 0.18, 0.05, 0.85, 0.09, "#d1b18a");
      trim(1.76, 1.46, 0.45, 0.21, 0.35, 0.06, "#474138");
    }
  } else {
    wall(0, 1.72, 0.18, 0.32, 3.46, 0.47);
  }
}

function upperFloors(face: Face, id: number, count: number, lod: number) {
  const {
    s,
    side,
    trim,
    wall,
    pane,
    elevation: { kind, head, bays, balcony },
  } = face;
  // Continuous piers and screens give each elevation a distinct depth
  // profile, even when the small window fittings have streamed out.
  const height = count * storey,
    mid = storey + height / 2;
  // Recess the ends of the vertical trim inside the floor bands. Otherwise
  // its caps compete with the masonry when seen from street level.
  const insetHeight = height - 0.08;
  if (kind === "limestone") {
    for (const x of [-7.65, -4.17, 4.17, 7.65]) {
      wall(x, mid, 0.28, 0.68, height, 0.6);
      trim(x, mid, 0.59, 0.48, insetHeight, 0.085, "#dfceb4");
      for (const y of [storey + 0.22, storey + height - 0.18])
        trim(x, y, 0.37, 0.88, 0.32, 0.76, plaster);
    }
    trim(0, storey + height - 0.24, 0.37, 16.91, 0.24, 0.85, plaster);
  } else if (kind === "terrace") {
    for (const x of [0.83, 6.65])
      trim(x, mid, 0.56, 0.34, insetHeight, 1.12, "#e8dfcc");
    for (let j = 0; j < 9; j++)
      trim(
        -1 + j * 0.19,
        mid,
        0.37,
        0.11,
        insetHeight,
        0.4,
        j % 2 ? "#a06440" : "#915235",
      );
  } else if (kind === "office") {
    for (const x of [-7.91, -4, 0, 4, 7.91]) {
      trim(x, mid, 0.25, 0.26, insetHeight, 0.55, "#414e51");
      trim(x, mid, 0.54, 0.19, insetHeight - 0.08, 0.09, "#d1c4a9");
    }
  }
  const r = random(id * 37 + side);
  for (let floor = 1; floor <= count; floor++) {
    const y = floor * storey;
    wall(0, y + (head + storey) / 2, 0.12, 16.25, storey - head, 0.28);
    let edge = -8.14;
    for (const [x, width, sill, panes] of bays) {
      const left = x - width / 2,
        bottom = y + sill;
      wall((left + edge) / 2, y + head / 2, 0.12, left - edge, head, 0.28);
      wall(x, y + sill / 2, 0.12, width, sill, 0.28);
      edge = x + width / 2;
      if (kind === "brick" || kind === "limestone") {
        trim(x, bottom, 0.23, width + 0.32, 0.11, 0.5, plaster);
        // Drop the lintel 4 cm below the wall above the window.
        trim(x, y + head + 0.05, 0.19, width + 0.4, 0.18, 0.42, plaster);
      }
      if (!lod) {
        pane(x, (y + head + bottom) / 2, 0.045, width, head - sill);
        for (let j = 1; j < panes; j++)
          trim(
            left + (j * width) / panes,
            (y + head + bottom) / 2,
            0.075,
            0.065,
            head - sill,
            0.11,
            "#41423e",
          );
        trim(x, y + head - 0.47, 0.067, width, 0.061, 0.09, "#404441");
      }
    }
    wall((8.14 + edge) / 2, y + head / 2, 0.12, 8.14 - edge, head, 0.28);
    if (kind === "office") {
      trim(0, y, 0.31, s ? 17.23 : 16.1, 0.22, 0.61, "#d0ccbf");
    } else if (kind === "terrace") {
      trim(-3.71, y, 0.34, 8.97, 0.25, 0.72, "#f1e7d2");
      trim(3.74, y + storey - 0.09, 0.6, 6.12, 0.21, 1.2, "#f1e7d2");
    } else if (kind === "brick") {
      // Recessed buff brick courses between the window stacks.
      for (const x of [-2.89, 2.89]) {
        trim(x, y + 1.79, 0.275, 0.98, 2.94, 0.055, "#734835");
        for (let j = 0; j < 9; j++)
          wall(
            x + (j % 2 ? 0.12 : -0.12),
            y + 0.49 + j * 0.32,
            0.35,
            0.83,
            0.18,
            0.24,
          );
      }
    }
    if (!lod && !s && kind !== "office" && (floor + side + id) % 3 === 1) {
      const off = (kind === "terrace" || floor % 2 ? -1 : 1) * 5.7;
      trim(off, y + 0.42, 0.52, 1.14, 0.63, 0.55, "#bbb7a9");
      for (let j = 0; j < 7; j++)
        trim(
          off + 0.09,
          y + 0.2 + j * 0.074,
          0.8,
          0.79,
          0.034,
          0.038,
          "#524e4a",
        );
      trim(off - 0.42, y + 0.48, 0.8, 0.11, 0.104, 0.029, "#284f73");
    }

    if (balcony) addBalcony(face, balcony, y, lod, r);
  }
}

function addBalcony(
  face: Face,
  balcony: [number, number],
  y: number,
  lod: number,
  r: () => number,
) {
  const { trim, frames, point } = face;
  const [x, width] = balcony;
  trim(x, y + 0.04, 0.62, width, 0.21, 1.3, plaster);
  for (const dy of [0.24, 1.14]) trim(x, y + dy, 1.22, width, 0.065, 0.075);
  const bars = lod ? 12 : 24;
  for (let j = 0; j <= bars; j++)
    trim(x + (j / bars - 0.5) * width, y + 0.63, 1.22, 0.045, 1, 0.045);
  for (const dir of [-1, 1]) {
    const end = x + (dir * width) / 2;
    trim(end, y + 1.14, 0.67, 0.06, 0.065, 1.14);
    if (!lod)
      for (const z of [0.48, 0.85]) trim(end, y + 0.63, z, 0.045, 1, 0.045);
  }
  if (!lod && r() < 0.76) {
    const pot = x + (r() < 0.5 ? -1 : 1) * (width / 2 - 0.98);
    trim(pot, y + 0.34, 0.78, 1.3, 0.42, 0.43, "#9f573d");
    trim(pot, y + 0.54, 0.78, 1.37, 0.09, 0.49, "#c07b55");
    // Splayed leafy sprigs use the same vertex-coloured mesh as the railing.
    for (let j = 0; j < 40; j++) {
      const u = pot + r() * 1.23 - 0.61,
        v = 0.66 + r() * 0.22;
      const tip = u + r() * 0.56 - 0.28,
        top = y + 0.67 + r() * 0.56;
      frames.quad(
        point(u - 0.025, y + 0.55, v),
        point(u + 0.025, y + 0.55, v),
        point(tip + 0.11, top - 0.09, v + 0.09),
        point(tip, top, v + 0.15),
        ["#536929", "#81943c", "#355630", "#71942d"][j % 4],
      );
    }
  }
}

type AddBatch = (mesh: Batch["mesh"], reflect?: boolean) => Batch;
export function buildings(
  batch: AddBatch,
  neutral: ReturnType<typeof surface>,
  materials: ReturnType<typeof surface>[],
) {
  const windows = blend(
    surface("reflecting windows", "#7799ad", undefined, 0.15, 0.48),
  );
  windows.alpha = 0.28;
  const shells = new Map<
      number,
      { batch: Batch; mat: ReturnType<typeof surface> }
    >(),
    details = new Map<number, Batch[]>();
  const rooms = new Map<ReturnType<typeof surface>, number>();
  const roofs = elevations.map((_, style) =>
    [true, false].map((detailed) =>
      batch(
        roof(style, detailed).mesh(neutral, true, true, "roof " + style),
        true,
      ),
    ),
  );

  function shellFor(id: number, count: number) {
    let b = shells.get(id);
    if (!b) {
      const mat = surface("facade" + id, "#ffffff", facade(id, count));
      new CityGlow(mat, "RoomLights");
      rooms.set(mat, id % 4);
      b = { batch: batch(shell(count).mesh(mat), true), mat };
      shells.set(id, b);
    }
    return b;
  }
  const draw = (o: Thing, lod: number) => {
    const type = floorType(o.h);
    const count = floorCounts[type],
      id = o.style + type * 4;
    const w = o.w / 16,
      h = o.h / (count + 1) / storey,
      d = o.d / 16;
    shellFor(id, count).batch.add(o, w, h, d);
    if (lod === 3) return;
    roofs[o.style][lod === 2 ? 1 : 0].add(o, w, 1, d, o.a, o.h);
    if (lod > 1) return;
    const key = id * 2 + lod;
    if (!details.has(key)) {
      const shapes = {
        masonry: new Shape(),
        frames: new Shape(),
        glass: new Shape(),
      };
      for (let side = 0; side < 4; side++) {
        const face = facadeTools(shapes, o.style, side);
        groundFloor(face, lod);
        if (count) upperFloors(face, id, count, lod);
      }
      const { masonry, frames, glass } = shapes;
      const parts = [
        batch(masonry.mesh(materials[o.style])),
        batch(frames.mesh(neutral, true, true, "building trim " + key)),
      ];
      if (!lod) parts.push(batch(glass.mesh(windows, false)));
      details.set(key, parts);
    }
    for (const b of details.get(key)!) b.add(o, w, h, d);
  };

  draw.polygon = mappedBuildings(
    batch,
    neutral,
    materials,
    windows,
    (style, mapped) => {
      const id = style + floorCounts.indexOf(atlasFloors) * 4;
      if (mapped) rooms.set(mapped, style);
      return shellFor(id, atlasFloors).mat;
    },
  );

  draw.illuminate = (night: number) => {
    for (const [mat, style] of rooms) {
      if (elevations[style].kind === "office")
        mat.emissiveColor.set(1.45 * night, 1.33 * night, 1.1 * night);
      else mat.emissiveColor.set(2.1 * night, 1.03 * night, 0.36 * night);
    }
  };

  const walls = new Map<number, Shape[]>(),
    caps = new Map<number, Shape[]>();
  draw.fragments = (o: Thing, small: boolean) => {
    if (o.footprint) return draw.polygon.fragments(o, small);
    const type = floorType(o.h),
      count = floorCounts[type],
      wallKey = type * 2 + Number(small),
      capKey = o.style * 2 + Number(small);
    if (!walls.has(wallKey)) walls.set(wallKey, wallPieces(count, small));
    if (!caps.has(capKey)) {
      const parts: Shape[] = [];
      roof(o.style, !small, parts);
      caps.set(capKey, parts);
    }
    const material = shellFor(o.style + type * 4, count).mat;
    const sx = o.w / 16,
      sy = o.h / (count + 1) / storey,
      sz = o.d / 16;
    return [
      ...walls
        .get(wallKey)!
        .map((shape) => ({ shape, material, sx, sy, sz, y: 0 })),
      ...caps
        .get(capKey)!
        .map((shape) => ({ shape, material: neutral, sx, sy: 1, sz, y: o.h })),
    ];
  };
  return draw;
}
