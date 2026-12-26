import type { Place } from "./mapBuildings";
import type { Point } from "./mapViewport";
import type { Road } from "./region";

// Layout in the same screen coordinates as the map symbols. Use CSS pixels
// for names so a phone can show fewer labels without shrinking the type.
export function mapNames(
  c: CanvasRenderingContext2D,
  dark: boolean,
  width: number,
  height: number,
  dx: number,
  dz: number,
  scale: number,
) {
  const px = width / Math.max(280, c.canvas.clientWidth);
  const occupied: { x: number; y: number; w: number; h: number }[] = [];
  function reserve(x: number, y: number, w: number, h: number) {
    if (
      x + w / 2 >= 0 &&
      x - w / 2 <= width &&
      y + h / 2 >= 0 &&
      y - h / 2 <= height
    )
      occupied.push({ x, y, w, h });
  }
  function free(x: number, y: number, w: number, h: number) {
    return (
      x >= w / 2 &&
      x <= width - w / 2 &&
      y >= h / 2 &&
      y <= height - h / 2 &&
      !occupied.some(
        (b) =>
          Math.abs(b.x - x) * 2 < b.w + w && Math.abs(b.y - y) * 2 < b.h + h,
      )
    );
  }
  function routeSegment(a: Point, b: Point) {
    const x = dx + a.x * scale,
      y = dz + a.z * scale;
    const u = (b.x - a.x) * scale,
      v = (b.z - a.z) * scale;
    if (
      Math.max(x, x + u) < 0 ||
      Math.min(x, x + u) > width ||
      Math.max(y, y + v) < 0 ||
      Math.min(y, y + v) > height
    )
      return;
    // A single bounding box for a diagonal road can hide an entire block.
    const n = Math.max(
      1,
      Math.ceil(Math.min(Math.abs(u), Math.abs(v)) / (18 * px)),
    );
    for (let i = 0; i < n; i++)
      reserve(
        x + (u * (i + 0.5)) / n,
        y + (v * (i + 0.5)) / n,
        Math.abs(u) / n + 16,
        Math.abs(v) / n + 16,
      );
  }

  function draw(
    streets: ({ named: Road[] } | undefined)[],
    places: Place[],
    crossings: { x: number; z: number; name: string }[] = [],
  ) {
    c.save();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.strokeStyle = dark ? "#132127" : "#f9fcfa";
    c.lineWidth = 3.5 * px;
    const names = new Set<string>();
    function text(name: string, x: number, y: number) {
      c.direction = /[\u0600-\u06ff]/.test(name) ? "rtl" : "ltr";
      c.strokeText(name, x, y);
      c.fillText(name, x, y);
    }

    c.font = "600 " + 12.5 * px + "px Inter, Vazirmatn, sans-serif";
    c.fillStyle = dark ? "#f3f8fa" : "#152932";
    const roads: Point[] = [];
    function roadName(a: number, b: number, name: string) {
      const x = dx + a * scale,
        y = dz + b * scale;
      if (
        x < 0 ||
        x > width ||
        y < 0 ||
        y > height ||
        names.has(name) ||
        roads.some(
          (p) => Math.abs(p.x - x) < 175 * px && Math.abs(p.z - y) < 74 * px,
        )
      )
        return;
      const w = c.measureText(name).width + 22 * px;
      if (w > 184 * px || !free(x, y, w, 32 * px)) return;
      text(name, x, y);
      reserve(x, y, w, 32 * px);
      names.add(name);
      roads.push({ x, z: y });
    }
    // Name the crossing first and keep its label off the route centreline.
    for (const { x, z, name } of crossings) roadName(x, z - 32 / scale, name);
    for (const page of streets) {
      if (!page) continue;
      for (const [a, b, , , , name] of page.named) roadName(a, b, name);
    }

    c.font = "700 " + 13 * px + "px Vazirmatn, Inter, sans-serif";
    const colors = dark
      ? ["#a7f3df", "#ffca89", "#bddaff"]
      : ["#07594e", "#8b380e", "#204f8c"];
    // Prefer named institutions and businesses over residences.
    for (const place of places.sort((a, b) => b.group - a.group)) {
      const x = dx + place.x * scale,
        y = dz + place.z * scale;
      const { name } = place;
      if (names.has(name) || !free(x, y, 16 * px, 16 * px)) continue;
      const lines = [name];
      // Break at a word boundary, never within a joined Persian word.
      if (c.measureText(name).width > 145 * px) {
        const middle = Math.floor(name.length / 2);
        const left = name.lastIndexOf(" ", middle),
          right = name.indexOf(" ", middle);
        const cut =
          left < 0 || (right > 0 && right - middle < middle - left)
            ? right
            : left;
        if (cut > 0)
          lines.splice(0, 1, name.slice(0, cut), name.slice(cut + 1));
      }
      const w = Math.max(
        80 * px,
        ...lines.map((line) => c.measureText(line).width + 24 * px),
      );
      if (w > 198 * px) continue;
      const h = (lines.length * 16 + 26) * px;
      const offset = lines.length * 8 * px;
      const side = free(x, y + offset, w, h)
        ? 1
        : free(x, y - offset, w, h)
          ? -1
          : 0;
      if (!side) continue;
      reserve(x, y + side * offset, w, h);
      names.add(name);
      c.fillStyle = colors[place.group];
      c.beginPath();
      c.arc(x, y, 3.3 * px, 0, 2 * Math.PI);
      c.stroke();
      c.fill();
      const top = y + side * (offset + 7 * px) - (lines.length - 1) * 8 * px;
      lines.forEach((line, i) => text(line, x, top + i * 16 * px));
    }
    c.restore();
  }
  return { reserve, routeSegment, draw };
}
