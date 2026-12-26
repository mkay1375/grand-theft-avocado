import type { Thing } from "./city";
import { paint } from "./art";
import { graphics } from "./graphics";
import { texture } from "./render";
import { serviceTitles } from "./shopMix";

const colors = [
  ["#114b4d", "#eac477"],
  ["#732628", "#efbc79"],
  ["#233952", "#f0c38d"],
  ["#423034", "#f9cb86"],
  ["#20484e", "#93d9cc"],
];
const services: Record<string, [string, string]> = {
  pharmacy: ["#066350", "#70f5c2"],
  juice: ["#98311c", "#ffcc63"],
  tyre: ["#373535", "#fa914e"],
};

function paintName(c: CanvasRenderingContext2D, o: Thing, trade: string) {
  const name = o.placeName!;
  const service = services[trade];
  const [base, accent] = service ?? colors[(o.mapId! >>> 0) % colors.length];
  c.fillStyle = "#211f1d";
  c.fillRect(0, 0, 512, 80);
  c.fillStyle = accent;
  c.fillRect(6, 5, 500, 70);
  c.fillStyle = base;
  c.fillRect(9, 8, 494, 64);
  c.fillStyle = "#ffffff08";
  for (let x = 10; x < 502; x += 5) c.fillRect(x, 8, 1, 64);
  c.save();
  // Leave the illuminated cross and service description in view even when
  // the mapped name itself does not include a trade.
  let left = trade === "pharmacy" ? 72 : 24;
  const title = serviceTitles[trade];
  if (title && !name.includes(title)) {
    left += 82;
    c.fillStyle = accent;
    c.fillRect(left - 9, 15, 2, 50);
    c.font = "700 21px Vazirmatn, sans-serif";
    c.textAlign = "right";
    c.direction = "rtl";
    c.fillText(title, left - 17, 46, 65);
  } else if (!service) {
    for (const x of [29, 483]) {
      c.save();
      c.translate(x, 40);
      c.fillStyle = accent;
      c.fillRect(-6, -6, 12, 12);
      c.rotate(Math.PI / 4);
      c.fillRect(-6, -6, 12, 12);
      c.fillStyle = base;
      c.fillRect(-3, -3, 6, 6);
      c.restore();
    }
    left = 48;
  }
  c.direction = /[\u0600-\u06ff]/.test(name) ? "rtl" : "ltr";
  c.textAlign = "center";
  const right = service ? 490 : 464;
  const width = right - left;
  c.font = "700 49px Vazirmatn, sans-serif";
  const measured = c.measureText(name).width;
  const size = Math.max(32, Math.min(49, (55 * width) / measured));
  c.font = "700 " + size + "px Vazirmatn, sans-serif";
  const metrics = c.measureText(name);
  const y =
    40 +
    (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  c.fillStyle = "#1a1312";
  c.fillText(name, (left + right) / 2 + 1, y + 2, width);
  c.fillStyle = "#fff9df";
  c.fillText(name, (left + right) / 2, y, width);
  c.restore();
}

// A single canvas is reused across districts. Retain recently seen names
// through small camera movements, and only upload after painting a new one.
const columns = 4,
  rows = 12;
export const maxNames = columns * rows;
export class PlaceSigns {
  private scale = graphics.rich ? 1 : 0.5;
  private canvas = paint(
    512 * columns * this.scale,
    80 * rows * this.scale,
    () => {},
  );
  readonly map = texture(this.canvas);
  private slots = new Map<string, number>();
  private dirty = false;
  cell(o: Thing, trade: string) {
    const key = [o.mapId, o.placeName, trade].join("/");
    let index = this.slots.get(key);
    if (index !== undefined) this.slots.delete(key);
    else {
      index = this.slots.size;
      if (index === maxNames) {
        const oldest = this.slots.keys().next().value!;
        index = this.slots.get(oldest)!;
        this.slots.delete(oldest);
      }
      const c = this.canvas.getContext("2d")!;
      c.save();
      c.scale(this.scale, this.scale);
      c.translate((index % columns) * 512, Math.floor(index / columns) * 80);
      paintName(c, o, trade);
      c.restore();
      this.dirty = true;
    }
    this.slots.set(key, index);
    const col = index % columns,
      row = Math.floor(index / columns);
    return [
      (col + 4 / 512) / columns,
      (row + 3 / 80) / rows,
      (col + 508 / 512) / columns,
      (row + 77 / 80) / rows,
    ] as const;
  }
  upload() {
    if (this.dirty) this.map.update(false);
    this.dirty = false;
  }
}
