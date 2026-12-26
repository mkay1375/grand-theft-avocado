import { Shape, type Point } from "./geometry";
import { surface, mapped } from "./render";
import { paint } from "./art";
import { Batch, instance } from "./batches";
import type { Thing } from "./city";

// Original hand-modelled facades, oriented along the mapped hall walls.
// Compensate for the non-square footprint when turning the dome and minarets.
export function landmarks(batches: Batch[]) {
  function faience() {
    const mosaic = paint(128, 128, (c) => {
      c.fillStyle = "#1caaa7";
      c.fillRect(0, 0, 128, 128);
      c.translate(64, 64);
      for (let j = 0; j < 8; j++) {
        c.rotate(Math.PI / 4);
        c.lineWidth = 5;
        c.strokeStyle = "#125696";
        c.strokeRect(-42, -42, 84, 84);
        c.lineWidth = 2;
        c.strokeStyle = "#f2d882";
        c.strokeRect(-28, -28, 56, 56);
      }
    });

    return surface("faience", "#ffffff", mosaic, 0.26);
  }
  function lathe(walls: Shape, tile: Shape, radialScale = 1) {
    function ring(
      x: number,
      z: number,
      y: number,
      r: number,
      h: number,
      r2: number,
      hex: string,
      ceramic = false,
    ) {
      const count = r > 2 ? 48 : 20;
      for (let k = 0; k < count; k++) {
        const p = (j: number, t: number): Point => [
          x + Math.sin((j * Math.PI * 2) / count) * (t ? r2 : r) * radialScale,
          y + t * h,
          z + Math.cos((j * Math.PI * 2) / count) * (t ? r2 : r),
        ];
        (ceramic ? tile : walls).quad(
          p(k, 0),
          p(k + 1, 0),
          p(k + 1, 1),
          p(k, 1),
          hex,
          0.5,
          0.5,
          k * 0.5,
          y * 0.25,
        );
      }
    }

    return ring;
  }
  function minaret() {
    const walls = new Shape(),
      tile = new Shape(),
      ring = lathe(walls, tile);
    const gold = "#c69030",
      blue = "#0e597a";
    // One column per mapped tower, including its own below-grade plinth.
    ring(0, 0, -3, 2.8, 6, 2.8, "#b79d72");
    ring(0, 0, 3, 2.8, 1, 2.3, gold);
    ring(0, 0, 4, 2.3, 26, 1.9, "#ffffff", true);
    for (const y of [5, 12, 20, 28]) {
      const r = 2.42 - ((y - 4) * 0.4) / 26;
      ring(0, 0, y, r, 0.5, r, blue);
      ring(0, 0, y + 0.5, r, 0.14, r, gold);
    }
    ring(0, 0, 30, 1.9, 1.6, 2.8, gold);
    ring(0, 0, 31.6, 2.8, 3.2, 2.8, blue);
    ring(0, 0, 34.8, 2.8, 0.35, 2.8, gold);
    ring(0, 0, 35.15, 2.8, 4.15, 0.15, "#ffffff", true);
    ring(0, 0, 39.3, 0.15, 0.7, 0.01, gold);
    return register([
      walls.mesh(surface("minaret"), true, true, "Saleh minaret"),
      tile.mesh(faience()),
    ]);
  }
  function make(site: Thing) {
    const shrine = site.landmark === "shrine";
    const radialScale = site.d / 13 / (site.w / 14);
    const stonework = new Shape(),
      walls = new Shape(),
      tile = new Shape(),
      ink = new Shape();
    const ring = lathe(walls, tile, radialScale);
    const stone = shrine ? "#e6d5aa" : "#c88a5b",
      blue = "#0e597a",
      brass = "#c69030";
    const top = shrine ? 9 : 7;
    stonework.box("#ffffff", 0, top / 2, 0, 14, top, 12.85, 4, 3);
    for (const dy of [0.07, 0.21, 0.38])
      walls.box(stone, dy, dy - 0.07, 0, 14, 0.142, 14.4 - dy * 3.4);
    for (const side of [-1, 1]) {
      const z = side * 6.48;
      for (let j = -1; j <= 1; j++) {
        const w = j === 0 ? 2.54 : 1.55,
          x = j * 4.86,
          h = j === 0 ? top - 3 : top - 4.1;
        walls.box("#292124", x, h / 2, z, 2 * w, h, 0.12);
        for (let i = 0; i < 20; i++) {
          const a = (Math.PI * i) / 20,
            b = (Math.PI * (i + 1)) / 20;
          const p = (angle: number, r: number, d: number): Point => [
            x + side * r * Math.cos(angle),
            h + r * 0.88 * Math.sin(angle),
            z + d * side,
          ];
          walls.quad(
            p(a, w, 0.11),
            p(a, w + 0.29, 0.11),
            p(b, w + 0.29, 0.11),
            p(b, w, 0.11),
            i % 2 === 0 ? "#f5d38c" : shrine ? blue : "#905332",
          );
          walls.quad(
            p(a, 0.001, 0.08),
            p(a, w, 0.08),
            p(b, w, 0.08),
            p(b, 0.001, 0.08),
            "#38272a",
          );
        }
        for (const s of [-1, 1]) {
          walls.box("#dfbe85", x + s * (w + 0.16), h / 2, z, 0.31, h, 0.44);
          walls.box(
            "#ab6d3d",
            x + s * w * 0.55,
            h * 0.4,
            z,
            0.07,
            h * 0.8,
            0.25,
          );
        }
        // Lay patterned tile into the spandrels, with deep jambs, transom
        // glass, carved panels and brass trim in front of the arcade.
        for (let i = 0; i < 20; i++) {
          const a = (Math.PI * i) / 20,
            b = (Math.PI * (i + 1)) / 20;
          const p = (angle: number, r: number, d: number): Point => [
            x + side * r * Math.cos(angle),
            h + r * 0.88 * Math.sin(angle),
            z + d * side,
          ];
          tile.quad(
            p(a, w - 0.09, 0.158),
            p(a, w + 0.07, 0.158),
            p(b, w + 0.07, 0.158),
            p(b, w - 0.09, 0.158),
          );
          walls.quad(
            p(a, w * 0.79, 0.106),
            p(a, w * 0.817, 0.106),
            p(b, w * 0.817, 0.106),
            p(b, w * 0.79, 0.106),
            brass,
          );
          if (!(i % 2))
            walls.quad(
              p(a, 0.12, 0.105),
              p(a, w * 0.79, 0.105),
              p(a + 0.023, w * 0.79, 0.105),
              p(a + 0.023, 0.12, 0.105),
              brass,
            );
        }
        const beam = (
          dx: number,
          y: number,
          d: number,
          breadth: number,
          height: number,
          depth: number,
          hex: string,
        ) => walls.box(hex, x + dx, y, z + side * d, breadth, height, depth);
        beam(0, h, 0.15, w * 2, 0.16, 0.25, "#b28345");
        beam(0, h - 0.23, 0.19, w * 1.82, 0.047, 0.073, "#fff3c8");
        for (const s of [-1, 1]) {
          beam(s * w * 0.956, h / 2, 0.16, 0.17, h, 0.28, blue);
          for (const y of [0.2, h - 0.15])
            beam(s * w * 0.975, y, 0.21, 0.4, 0.28, 0.47, brass);
          if (shrine) {
            beam(
              s * w * 0.46,
              h * 0.47,
              0.12,
              w * 0.87,
              h * 0.94,
              0.09,
              "#60371c",
            );
            for (let f = 0; f < 3; f++) {
              const cy = h * (f + 0.5) * 0.303;
              beam(
                s * w * 0.46,
                cy,
                0.171,
                w * 0.73,
                h * 0.26,
                0.026,
                "#b59055",
              );
              beam(
                s * w * 0.46,
                cy,
                0.19,
                w * 0.675,
                h * 0.234,
                0.023,
                f === 0 ? "#744425" : "#243d44",
              );
              if (f > 0)
                for (let k = -3; k <= 3; k++) {
                  beam(
                    s * w * 0.46 + k * w * 0.087,
                    cy,
                    0.211,
                    0.018,
                    h * 0.237,
                    0.025,
                    brass,
                  );
                  beam(
                    s * w * 0.46,
                    cy + k * h * 0.03,
                    0.211,
                    w * 0.675,
                    0.02,
                    0.025,
                    brass,
                  );
                }
            }
          }
        }
        if (!shrine) {
          beam(0, h - 0.38, 0.39, 2 * w, 0.13, 0.94, "#903623");
          for (let k = -2; k <= 2; k++) {
            const offset = k * 0.481;
            for (let r = 0; r < 4; r++) {
              beam(offset, 0.19 + r * 0.21, 0.37, 0.466, 0.17, 0.65, "#895330");
              beam(
                offset,
                0.23 + r * 0.21,
                0.71,
                0.381,
                0.058,
                0.02,
                "#563226",
              );
            }
            for (let r = 0; r < 4; r++)
              for (let f = 0; f < 3; f++)
                beam(
                  offset + (r - 1.5) * 0.114,
                  0.963 + 0.028 * Math.sin(r + f),
                  0.23 + f * 0.157,
                  0.106,
                  0.123,
                  0.13,
                  ["#bd3723", "#f3ac24", "#779a35"][(k + 3) % 3],
                );
          }
        }
      }
      ink.quad(
        [-side * 4, top - 0.58, z + side * 0.14],
        [side * 4, top - 0.58, z + side * 0.14],
        [side * 4, top + 0.95, z + side * 0.14],
        [-side * 4, top + 0.95, z + side * 0.14],
      );
    }
    walls.box(blue, 0, top + 0.26, 0, 14.25, 0.74, 13.2);
    if (shrine) {
      ring(0, 0, 9, 5.25, 2.7, 5.25, "#ffffff", true);
      ring(0, 0, 11.4, 5.36, 0.35, 5.36, brass);
      let r = 5.28;
      for (let j = 0; j < 20; j++) {
        const t = (j + 1) / 20,
          next = 5.28 * Math.pow(1 - t * t, 0.75) + 1.4 * Math.sin(Math.PI * t);
        ring(0, 0, 11.75 + j * 0.43, r, 0.43, next, "#ffffff", true);
        r = next;
      }
      ring(0, 0, 20.2, 0.32, 2.5, 0.018, brass);
    } else {
      for (const x of [-4.6, 0, 4.6])
        ring(x, 0, 7.55, 2.3, 1.92, 0.24, "#a76c47");
      for (let i = -6; i <= 6; i++)
        walls.box(stone, i, 7.94, 0, 0.48, 0.85, 12.96);
    }
    const label = paint(1024, 192, (c) => {
      c.fillStyle = "#113768";
      c.fillRect(0, 0, 1024, 192);
      c.fillStyle = c.strokeStyle = "#ffe19c";
      c.lineWidth = 7;
      c.strokeRect(10, 10, 1004, 172);
      c.textAlign = "center";
      c.font = "700 98px Vazirmatn";
      c.fillText(site.placeName!, 512, 122);
    });
    const meshes = [
      stonework.mesh(mapped(shrine ? "stone_tile_wall" : "brick_wall_02")),
      walls.mesh(surface("arcade")),
      ink.mesh(surface("inscription", "#ffffff", label), false),
    ];
    meshes.push(tile.mesh(faience()));
    return register(meshes);
  }
  function register(meshes: ReturnType<Shape["mesh"]>[]) {
    return meshes.map((m) => {
      const b = new Batch(m, true);
      batches.push(b);
      return b;
    });
  }
  let towers: Batch[] | undefined,
    temple: Batch[] | undefined,
    market: Batch[] | undefined;
  return (o: Thing, add = instance) => {
    if (o.landmark === "minaret") {
      for (const b of (towers ??= minaret()))
        add(b, o, o.w / 5.6, o.h / 40, o.d / 5.6);
      return;
    }
    const shrine = o.landmark === "shrine";
    const parts = shrine ? (temple ??= make(o)) : (market ??= make(o));
    // Match the dome finial and vault ridges to the collision height.
    for (const b of parts)
      add(b, o, o.w / 14, o.h / (shrine ? 22.7 : 9.47), o.d / 13);
  };
}
