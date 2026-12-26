import type { Thing } from "./city";
import { Shape, type Point } from "./geometry";
import type { surface } from "./render";
import { plan } from "./footprintPlan";

// Slice in metres along the whole perimeter. Group small returns with
// their neighbours so even a very detailed outline fits the debris pool.
export function cutBuilding(
  o: Thing,
  small: boolean,
  material: ReturnType<typeof surface>,
  neutral: ReturnType<typeof surface>,
  room: Shape,
  vents: Shape,
) {
  const p = plan(o);
  const bands = o.h < 7 ? 1 : small ? 2 : 3;
  const columns = Math.min(
    Math.floor(((small ? 14 : 28) - p.equipment.length) / bands),
    Math.max(4, Math.ceil(p.perimeter / 6)),
  );
  const length = p.perimeter / columns;
  const walls = Array.from({ length: columns * bands }, () => new Shape());
  const roof = Array.from({ length: small ? 2 : 4 }, () => new Shape());
  const c = Math.cos(o.a),
    s = Math.sin(o.a);
  const local = (x: number, y: number, z: number): Point => [
    c * (x - o.x) - s * (z - o.z),
    y,
    s * (x - o.x) + c * (z - o.z),
  ];
  const sector = ([x, , z]: Point) =>
    roof[Number(x > 0) + (small ? 0 : 2 * Number(z > 0))];

  let along = 0;
  for (const span of p.spans) {
    const { width, panels } = span;
    const cos = Math.cos(span.a),
      sin = Math.sin(span.a);
    const point = (u: number, y: number, depth = 0) =>
      local(
        span.x + cos * (u - width / 2) + sin * depth,
        y,
        span.z - sin * (u - width / 2) + cos * depth,
      );
    const cap = sector(point(width / 2, 0));
    const top = o.h + 0.57;
    cap
      .quad(
        point(0, o.h - 0.18),
        point(width, o.h - 0.18),
        point(width, top),
        point(0, top),
        "#c8bda8",
      )
      .quad(
        point(width, o.h, -0.25),
        point(0, o.h, -0.25),
        point(0, top, -0.25),
        point(width, top, -0.25),
        "#b6ac9c",
      )
      .quad(
        point(0, top),
        point(width, top),
        point(width, top, -0.25),
        point(0, top, -0.25),
        "#e2d6c1",
      );
    for (let col = Math.floor(along / length); col < columns; col++) {
      const left = Math.max(0, col * length - along),
        right = Math.min(width, (col + 1) * length - along);
      if (left >= width) break;
      if (right - left < 1e-6) continue;
      for (let i = 0; i < bands; i++) {
        const piece = walls[col * bands + i];
        const seam = (n: number) =>
          n === 0 || n === bands
            ? (o.h * n) / bands
            : (o.h * (n + 0.2 * Math.sin(col * 3.7 + n))) / bands;
        const low = seam(i),
          high = seam(i + 1);
        for (const { base, height, u, v, du, dv } of panels) {
          const from = Math.max(base, low),
            to = Math.min(base + height, high);
          if (to <= from) continue;
          piece.quad(
            point(left, from),
            point(right, from),
            point(right, to),
            point(left, to),
            "#ffffff",
            (du * (right - left)) / width,
            (dv * (to - from)) / height,
            u + (du * left) / width,
            v + (dv * (base + height - to)) / height,
          );
        }
        // Dark masonry reveals behind the freshly broken facade.
        const a = point(left, low),
          b = point(right, low),
          d = point(left, high),
          e = point(right, high);
        const f = point(left, low, -0.24),
          g = point(right, low, -0.24),
          h = point(left, high, -0.24),
          k = point(right, high, -0.24);
        const fill = "#baab9c";
        piece
          .quad(g, f, h, k, fill, 0, 0)
          .quad(a, f, g, b, fill, 0, 0)
          .quad(d, e, k, h, fill, 0, 0)
          .quad(a, d, h, f, fill, 0, 0)
          .quad(b, g, k, e, fill, 0, 0);
      }
    }
    along += width;
  }
  for (const [[x, z], [u, v], [a, b]] of p.roof) {
    const piece = sector(local((x + u + a) / 3, 0, (z + v + b) / 3));
    piece.horizontalTriangle(
      local(x, o.h, z),
      local(a, o.h, b),
      local(u, o.h, v),
      "#90887d",
    );
    const y = o.h - 0.18;
    piece.horizontalTriangle(
      local(x, y, z),
      local(u, y, v),
      local(a, y, b),
      "#827d74",
      false,
    );
  }
  for (const unit of p.equipment) {
    const source = unit.room ? room : vents;
    const shape = new Shape();
    const [x, y, z] = local(unit.x, unit.y - o.y, unit.z);
    shape.pos = source.pos.map(
      (n, i) => n + (i % 3 === 0 ? x : i % 3 === 1 ? y : z),
    );
    shape.normal = source.normal;
    shape.colors = source.colors;
    shape.indices = source.indices;
    shape.uv = source.uv;
    roof.push(shape);
  }
  const unit = { sx: 1, sy: 1, sz: 1, y: 0 };
  return [
    ...walls
      .filter((g) => g.indices.length)
      .map((shape) => ({ shape, material, ...unit })),
    ...roof
      .filter((g) => g.indices.length)
      .map((shape) => ({ shape, material: neutral, ...unit })),
  ];
}
