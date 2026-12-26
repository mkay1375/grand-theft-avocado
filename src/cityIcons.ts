import { type Batch, instance } from "./batches";
import type { Thing } from "./city";
import { Shape } from "./geometry";
import { scene, surface } from "./render";
import { graphics } from "./graphics";
import { smoothstep } from "./fades";
import { paint } from "./art";
import { iconAt, iconLots, type IconLot } from "./iconLots";
import { iconShape } from "./iconShapes";

const labelW = 256,
  labelH = 56,
  columns = 4,
  edge = 1024;
function lettering() {
  const labels: string[] = iconLots.map((lot) => lot[2]);
  const numbers = new Intl.NumberFormat("fa-IR");
  for (let i = 1; i <= 22; i++)
    labels.push("منطقه " + numbers.format(i) + " تهران");
  const material = surface(
    "Tehran signs",
    "#ffffff",
    paint(edge, edge, (c) => {
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.direction = "rtl";
      c.font = "700 33px Vazirmatn";
      labels.forEach((text, i) => {
        const x = (i % columns) * labelW,
          y = Math.floor(i / columns) * labelH;
        const isLot = i < iconLots.length;
        c.fillStyle = isLot ? "#21313e" : "#165388";
        c.fillRect(x, y, labelW, labelH);
        c.strokeStyle = c.fillStyle = isLot ? "#ffe1a3" : "#fcfbf2";
        c.lineWidth = 2;
        c.strokeRect(x + 6, y + 5, labelW - 12, labelH - 10);
        c.fillText(text, x + 128, y + 30, 222);
      });
    }),
  );
  // Keep the ink above its frame at the far ends of the city grid.
  material.zOffset = -1;
  material.zOffsetUnits = -128;
  return material;
}
function plaque(i: number) {
  const g = new Shape();
  const isLot = i < iconLots.length;
  const w = isLot ? 2.89 : 1.04,
    y = isLot ? 2.49 : 3.34,
    d = isLot ? 8.4 : 0.18,
    h = isLot ? 0.54 : 0.218;
  if (!isLot) g.box("#ffffff", 0, y, 0, 2 * w, 0.46, 0.24, 0, 0);
  for (const sign of [-1, 1]) {
    const z = sign * d;
    // Project the plaque on a shallow frame. A larger depth offset would
    // draw the lettering through nearby objects at medium distances.
    if (isLot) {
      for (const edge of [-1, 1]) {
        g.box("#ffffff", edge * w, y, sign * 8.26, 0.03, 2 * h, 0.28, 0, 0);
        g.box("#ffffff", 0, y + edge * h, sign * 8.26, 2 * w, 0.03, 0.28, 0, 0);
      }
    }
    g.quad(
      [-sign * w, y - h, z],
      [sign * w, y - h, z],
      [sign * w, y + h, z],
      [-sign * w, y + h, z],
      "#ffffff",
      (labelW - 5) / edge,
      (labelH - 5) / edge,
      ((i % columns) * labelW + 2.5) / edge,
      (Math.floor(i / columns) * labelH + 2.5) / edge,
    );
  }
  return g;
}

// All props hug existing lampposts, inside the sidewalk clearance envelope.
// The road is on local -X. Cast shadows only for the buildings.
function streetKit(kind: number) {
  const g = new Shape(),
    dark = "#434a52",
    metal = "#859190";
  if (kind === 0) {
    // Post-mounted waste basket and hood.
    g.box("#26725b", -0.28, 0.67, 0, 0.4, 0.7, 0.56)
      .box(dark, -0.28, 1.02, 0, 0.44, 0.055, 0.61)
      .box("#329472", -0.28, 1.23, 0, 0.42, 0.09, 0.63);
    for (const z of [-0.24, 0.24])
      g.box(metal, -0.14, 1.14, z, 0.07, 0.29, 0.07);
    for (let i = -2; i <= 2; i++)
      g.box("#419076", -0.49, 0.67, 0.092 * i, 0.04, 0.62, 0.034);
  } else if (kind === 1) {
    // Amber mail box with collection slot.
    g.box("#dd9821", -0.29, 1.06, 0, 0.44, 0.64, 0.78)
      .box(dark, -0.52, 1.22, 0, 0.06, 0.073, 0.53)
      .box("#f3dfa5", -0.52, 1.04, 0, 0.05, 0.13, 0.31)
      .box("#f4b533", -0.29, 1.42, 0, 0.51, 0.09, 0.81);
  } else if (kind === 2) {
    g.box("#a4ada8", 0, 0.67, 0, 0.68, 1.46, 0.88)
      .box(metal, 0, 1.44, 0, 0.73, 0.11, 0.93)
      .box(dark, -0.355, 0.9, 0.29, 0.05, 0.14, 0.057);
    for (let i = 0; i < 5; i++)
      g.box("#646e69", -0.349, 0.27 + i * 0.074, 0, 0.04, 0.031, 0.61);
  } else {
    // Seasonal planters clipped high on the post.
    for (const s of [-1, 1]) {
      g.box("#704435", 0, 2.38, s * 0.43, 0.48, 0.29, 0.72).box(
        "#b36f45",
        0,
        2.55,
        s * 0.43,
        0.53,
        0.07,
        0.76,
      );
      for (let i = -2; i <= 2; i++) {
        g.box(
          "#538046",
          i * 0.073,
          2.63,
          s * (0.42 + 0.107 * i),
          0.27,
          0.23,
          0.26,
        );
        g.box(
          i % 2 ? "#ec8e76" : "#f3d87d",
          i * 0.086,
          2.79,
          s * (0.44 + 0.107 * i),
          0.12,
          0.1,
          0.13,
        );
      }
    }
  }
  return g;
}

// Milad's observation deck alone is higher than the normal fog range.
// Ease the haze on large silhouettes while the player is close, and let
// them fade into the horizon before the block leaves the draw radius.
function skylineMaterial([x, z]: IconLot) {
  const material = surface("skyline", "#ffffff", undefined, 0.64, 0.11);
  material.onBindObservable.add(() => {
    const eye = scene.activeCamera!.globalPosition;
    const distance = Math.hypot(eye.x - x, eye.z - z) / graphics.drawDistance;
    const scale = 0.3 + 0.7 * smoothstep(distance, 0.65, 1);
    material
      .getEffect()
      ?.setFloat4(
        "vFogInfos",
        scene.fogMode,
        scene.fogStart,
        scene.fogEnd,
        scene.fogDensity * scale,
      );
  });
  return material;
}

export function cityIcons(
  batch: (mesh: Batch["mesh"], reflect?: boolean) => Batch,
  neutral: ReturnType<typeof surface>,
) {
  const models = new Map<IconLot, Batch>(),
    signs = new Map<number, Batch>(),
    props = new Map<number, Batch>();
  let letters: ReturnType<typeof surface> | undefined;
  function sign(i: number) {
    let b = signs.get(i);
    if (!b) {
      letters ??= lettering();
      b = batch(plaque(i).mesh(letters, false, false));
      signs.set(i, b);
    }
    return b;
  }
  return (o: Thing, lod: number, district: number, add = instance) => {
    if (o.kind === "lamp") {
      if (lod >= 2) return false;
      const seed =
        Math.imul(Math.round(o.x), 2654435761) ^
        Math.imul(Math.round(o.z), 2246822519);
      const side = o.a + (o.style < 0 ? Math.PI : 0);
      if ((seed & 3) === 0)
        add(sign(iconLots.length + district - 1), o, 1, 1, 1, side);
      else if ((seed & 3) !== 3) {
        const kind = ((seed >>> 9) + district) % 4;
        let b = props.get(kind);
        if (!b) {
          b = batch(
            streetKit(kind).mesh(
              neutral,
              false,
              true,
              "lamp accessory " + kind,
            ),
          );
          props.set(kind, b);
        }
        add(b, o, 1, 1, 1, side);
      }
      return false;
    }
    const lot = iconAt(o);
    if (!lot) return false;
    let model = models.get(lot);
    if (!model) {
      const shape = new Shape();
      iconShape(shape, lot);
      const finish =
        Math.max(o.w, o.d, o.h) > 160 ? skylineMaterial(lot) : neutral;
      model = batch(shape.mesh(finish, true, true, "Tehran · " + lot[2]), true);
      models.set(lot, model);
    }
    // The mapped width runs along the facade. Keep signs at pedestrian
    // scale, including on the broad palace and airport elevations.
    const sx = o.w / 16,
      sz = o.d / 16;
    add(model, o, sx, 1, sz);
    if (lod < 2) add(sign(iconLots.indexOf(lot)), o, Math.min(sx, 1.2), 1, sz);
    return true;
  };
}
