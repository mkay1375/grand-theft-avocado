import type { Batch } from "./batches";
import type { Thing } from "./city";
import type { surface } from "./render";
import { Shape, type Point } from "./geometry";
import { storey, levelsAt } from "./art";
import { profiles } from "./architecture";

// Work in the same 16 m module as the building shell. The decorative layers
// start above the shop band. Both long elevations have the same treatment,
// so a corner lot or an alley behind a shop never reveals a blank back.
function trim(district: number, variant: number) {
  const { motif, body, accent, lots } = profiles[district - 1];
  const [style, h] = lots[variant];
  const levels = levelsAt(h);
  const height = levels * storey,
    base = storey + 0.1;
  const shape = new Shape();
  for (const sign of [-1, 1]) {
    const point = (x: number, y: number, z: number): Point => [
      sign * (8 + z),
      y,
      -sign * x,
    ];
    const box = (
      color: string,
      x: number,
      y: number,
      z: number,
      width: number,
      rise: number,
      depth: number,
    ) => shape.box(color, ...point(x, y, z), depth, rise, width);
    const post = (
      color: string,
      x: number,
      width: number,
      depth: number,
      top = height,
      bottom = base,
    ) =>
      box(color, x, (top + bottom) / 2, depth / 2, width, top - bottom, depth);
    // A projecting ribbon with a visible soffit and a mitred ridge.
    function pediment(
      x: number,
      peak: number,
      half: number,
      rise: number,
      depth: number,
      width: number,
    ) {
      for (const dir of [-1, 1]) {
        const a = dir < 0 ? x - half : x,
          b = dir < 0 ? x : x + half;
        const low = dir < 0 ? peak - rise : peak,
          high = dir < 0 ? peak : peak - rise;
        const p = point(a, low, depth),
          q = point(b, high, depth);
        shape
          .quad(
            p,
            q,
            point(b, high + width, depth),
            point(a, low + width, depth),
            body,
          )
          .quad(
            point(a, low, depth - 0.42),
            point(b, high, depth - 0.42),
            q,
            p,
            accent,
          );
      }
    }

    // Wrapped parapets give the transverse elevations a matching roofline.
    const cap = 0.26 + 0.045 * variant;
    shape.box(body, 0, height - 0.24, sign * 8.34, 16.8, cap, 0.72);
    box(body, 0, height - 0.24, 0.49, 17.45, cap, 1.02);

    if (motif === "pilasters") {
      // Stone shafts and projecting capitals. The inner shafts follow the
      // solid masonry between glazing bands, clear of the balcony railings.
      for (const side of [-1, 1]) {
        const columns =
          variant === 0 || variant === 3
            ? [7.71]
            : [7.71, style === 0 ? 2.89 : 4.17];
        for (const offset of columns) {
          const x = side * offset,
            w = offset === 7.71 ? 0.54 : 0.38;
          post(body, x, w, 0.81);
          post(accent, x, 0.075, 0.853, height - 0.57, base + 0.29);
          // Stagger the corner returns clear of the stonework on the next face.
          box(body, x, base + 0.29, 0.48, w + 0.14, 0.58, 0.89);
          box(body, x, height - 0.58, 0.49, w + 0.4, 0.42, 0.96);
          box(accent, x, height - 0.83, 0.49, w + 0.16, 0.085, 0.92);
        }
      }
      box(accent, 0, height + 0.04, 0.49, 17.9, 0.12, 1.21);
      if (district === 1) {
        const half = variant === 2 ? 3.14 : 4.6;
        shape.quad(
          point(-half - 0.46, height + 0.24, 0.51),
          point(half + 0.46, height + 0.24, 0.51),
          point(0.08, height + 1.18, 0.51),
          point(-0.08, height + 1.18, 0.51),
          body,
        );
        pediment(0, height + 1.17, half + 0.46, 0.92, 0.78, 0.21);
        box(accent, 0, height + 0.72, 0.55, 0.53, 0.44, 0.17);
      } else {
        const n = (district === 7 ? 8 : 13) + variant;
        for (let j = 0; j < n; j++)
          box(
            accent,
            (j / (n - 1) - 0.5) * 15.9,
            height - 0.53,
            0.66,
            0.31,
            0.27,
            0.49,
          );
      }
    } else if (motif === "screens") {
      // Deep slatted screens across one bay. Shade alternating lower and
      // upper sections differently from the open terraces alongside.
      const side = variant % 2 ? 1 : -1;
      const x = side * (district === 5 || district === 19 ? 5.84 : 2.92);
      const n = 5 + variant + (district % 3);
      const bottom = base + (variant === 4 ? storey : 0);
      const top = height + (district === 2 ? 1.42 : 0.34);
      // Keep the slats clear of the masonry and stagger their edges
      // from the balcony rails. Both ends sit inside the crossbars.
      const pitch = 0.25;
      for (let j = 0; j < n; j++)
        box(
          j % 4 === 3 ? accent : body,
          x + (j - (n - 1) / 2) * pitch,
          (top + bottom) / 2,
          0.75,
          0.14,
          top - bottom - 0.26,
          0.94,
        );
      for (const y of [bottom + 0.13, top - 0.13])
        box(accent, x, y, 0.68, n * pitch + 0.33, 0.26, 1.3);
      post(accent, -side * 7.7, district === 4 ? 0.74 : 0.43, 0.89);
      for (let i = 2; i < levels; i += district === 13 ? 2 : 1)
        box(body, -side * 4, i * storey - 0.17, 0.51, 8.67, 0.21, 1.08);
    } else if (motif === "fins") {
      // Curtain-wall spines. Chitgar towers carry the fins beyond the
      // terrace roof, Vanak gets twin mullions, central offices sunshades.
      const crown = district === 22 ? 2.15 : district === 3 ? 0.91 : 0.23;
      for (const side of [-1, 1]) {
        const top = height + crown * (side > 0 ? 1 : 0.54 + variant * 0.13);
        const outer = side * 7.83;
        post(body, outer, 0.44, 1.03, top);
        post(accent, outer, 0.17, 1.14, top - 0.06, base + 0.06);
        if (district === 3 || variant % 2 === 0) {
          const x = side * (style === 0 ? 2.89 : 4.04);
          post(body, x, 0.24, 1.06, top - 0.12);
          if (district === 3)
            post(accent, x + side * 0.22, 0.09, 1.12, top - 0.12);
        }
      }
      for (let i = 2; i < levels; i += district === 6 ? 1 : 3)
        box(accent, 0, i * storey - 0.19, 0.61, 17.27, 0.16, 1.23);
      box(body, 0, height + crown * 0.45, 0.53, 17.8, 0.24, 1.12);
    } else if (motif === "courses") {
      // Alternating masonry returns at the corners and stepped soldier
      // courses at the sills. Offset the vertical bond on each storey.
      for (const side of [-1, 1]) {
        post(body, side * 7.68, 0.63, 0.66);
        for (let j = 1; j < levels; j++) {
          const y = j * storey;
          const long = (variant + j + district) % 2 === 0;
          box(
            accent,
            side * 7.66,
            y + 0.34,
            0.45,
            long ? 1.16 : 0.78,
            0.32,
            0.67,
          );
          if (style === 0)
            box(body, side * 5.5, y + 0.72, 0.34, 3.45, 0.16, 0.69);
        }
      }
      for (
        let j = 2;
        j < levels;
        j += district === 10 || district === 14 ? 1 : 2
      )
        box(accent, 0, j * storey - 0.29, 0.47, 17.25, 0.14, 0.86);
      const n = 5 + variant + (district % 3);
      for (let j = 0; j < n; j++)
        box(
          body,
          (j / (n - 1) - 0.5) * 15.67,
          height + 0.49,
          0.22,
          0.74,
          0.98,
          0.5,
        );
    } else if (motif === "tile") {
      // Portal silhouettes across the upper row, glazed tile diamonds
      // inset in the solid spandrels between the arches.
      const pitch = style === 0 ? 5.5 : 3.9;
      const n = style === 0 ? 3 : 4;
      for (let j = 0; j < n; j++) {
        const x = (j - (n - 1) / 2) * pitch;
        pediment(
          x,
          height - 0.09,
          pitch * 0.44,
          district === 12 ? 1.17 : 0.91,
          1.07,
          0.19,
        );
        box(accent, x, height + 0.08, 0.71, 0.37, 0.42, 0.87);
      }
      for (let j = 0; j <= n; j++) {
        const x = (j - n / 2) * pitch * 0.96;
        post(body, x, 0.6, 0.73);
        for (let i = 1; i < levels; i++) {
          const y = (i + 0.5) * storey;
          const r = 0.22 + 0.035 * variant;
          shape.quad(
            point(x - r, y, 0.75),
            point(x, y - 0.66, 0.75),
            point(x + r, y, 0.75),
            point(x, y + 0.66, 0.75),
            accent,
          );
        }
      }
      for (const y of [base + 0.14, height + 0.33])
        box(accent, 0, y, 0.44, 16.24, 0.18, 0.7);
    } else {
      // Painted portal frames, metal flashing and recessed vent grilles.
      for (const side of [-1, 1]) {
        post(body, side * 7.79, 0.3, 0.98, height + 0.69);
        box(accent, side * 7.79, height - 1.08, 0.76, 0.62, 1.46, 0.58);
      }
      box(accent, 0, height + 0.5, 0.55, 16.58, 0.38, 1.04);
      const vents = district === 21 || variant % 2 === 1 ? [-5.47, 5.47] : [0];
      for (const x of vents) {
        const width = 2.5 + variant * 0.22;
        box("#33383a", x, height - 1.11, 0.36, width, 1.18, 0.64);
        for (let i = 0; i < 5; i++)
          box(body, x, height - 1.55 + i * 0.22, 0.77, width + 0.09, 0.1, 0.33);
      }
      for (let i = 2; i < levels; i += district === 16 ? 1 : 2)
        box(body, 0, i * storey - 0.21, 0.54, 16.26, 0.23, 1.04);
    }
  }
  return { shape, height };
}

export function architecture(
  batch: (mesh: Batch["mesh"], reflect?: boolean) => Batch,
  neutral: ReturnType<typeof surface>,
) {
  // At most five extra draws inside a district. No second shadow or local
  // reflection pass for the relief. No per-lot geometry or material instances.
  const groups = new Map<number, { mesh: Batch; height: number }>();
  return (o: Thing, lod: number, district: number, variant: number) => {
    if (lod > 1) return;
    const key = district * 5 + variant;
    let group = groups.get(key);
    if (!group) {
      const { shape, height } = trim(district, variant);
      const mesh = batch(
        shape.mesh(neutral, false, true, "district relief " + key),
      );
      group = { mesh, height };
      groups.set(key, group);
    }
    group.mesh.add(o, o.w / 16, o.h / group.height, o.d / 16);
  };
}
