import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Geometry } from "@babylonjs/core/Meshes/geometry";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { paint, random } from "./art";
import { smoothstep } from "./fades";
import { texture } from "./render";

// Work in millimetres on the adult portrait, before the rig scales the head.
const falloff = (n: number) => Math.exp(-n * n);

// Both player rigs can reuse the same sculpt and texture.
let portrait: { face: Geometry; hair: Geometry; detail: Texture } | undefined;

export function playerPortrait(face: Mesh, hair: Mesh) {
  if (portrait) {
    portrait.face.applyToMesh(face);
    portrait.hair.applyToMesh(hair);
    return portrait.detail;
  }
  sculptFace(face);
  combHair(hair);
  const detail = texture(paint(768, 768, paintFeatures));
  detail.wrapU = detail.wrapV = Texture.CLAMP_ADDRESSMODE;
  portrait = { face: face.geometry!, hair: hair.geometry!, detail };
  return detail;
}

function sculptFace(face: Mesh) {
  // The source buffers also belong to pedestrians and traffic.
  face.makeGeometryUnique();
  const p = face.getVerticesData("position")!;
  const uv = face.getVerticesData("uv")!;
  const rgb = face.getVerticesData("color")!;
  const stride = rgb.length / face.getTotalVertices();
  for (let i = 0; i < face.getTotalVertices(); i++) {
    const j = i * 3,
      k = i * stride;
    const x = p[j] * 1000,
      y = p[j + 1] * 1000,
      z = p[j + 2] * 1000;
    const a = Math.abs(x),
      front = smoothstep(z, 8, 55);
    const eye = falloff((a - 28) / 24) * falloff((y - 74) / 19) * front;
    const nose = falloff((y - 36) / 17) * falloff(a / 22) * front;
    const jaw = falloff((y + 3) / 48) * smoothstep(z, -30, 30);
    const chin = falloff((y + 36) / 14) * front;
    const mouth = falloff((y - 3) / 16) * front;

    // Fuller cheeks, a rounder jaw, wider-set eyes and a broader nose.
    p[j] *= 1 + 0.16 * jaw + 0.2 * nose + 0.16 * eye + 0.18 * chin;
    p[j + 1] +=
      ((0.15 * (74 - y) - 0.08 * (a - 28)) * eye -
        2.4 * mouth * smoothstep(a, 5, 24) -
        17 * (1 - smoothstep(y, -40, 6)) * smoothstep(z, -24, 52) +
        3 * nose) /
      1000;
    p[j + 2] += (5 * jaw + 2.5 * eye - 5 * nose + 3 * chin) / 1000;

    // The eyes use vertex colours and sample the blank corner of the map.
    if (!uv[2 * i]) {
      // Darken the irises and sclera, preserving the catchlights.
      if (rgb[k] < 1)
        for (let channel = 0; channel < 3; channel++) rgb[k + channel] *= 0.44;
      continue;
    }
    // Project the features straight on and unwrap the sideburns around the ears.
    const side =
      smoothstep(a, 35, 58) * Math.max(0, 60 - z) + 1.4 * Math.max(0, 30 - z);
    uv[2 * i] = 0.5 + (Math.sign(x) * Math.min(116, a + 0.44 * side)) / 240;
    uv[2 * i + 1] = z < -24 ? 0 : (152 - y) / 240;
  }
  face.setVerticesData("position", p);
  face.setVerticesData("uv", uv);
  face.setVerticesData("color", rgb, false, stride);
  face.createNormals(false);
}

function combHair(hair: Mesh) {
  // Sweep the front from the right part across the forehead. Keep the
  // sideburns and the nape in the original skinned bind pose.
  hair.makeGeometryUnique();
  const headHeight = 1582; // casual-man head joint in bind space (mm)
  const strands = hair.getVerticesData("uv")!;
  const h = hair.getVerticesData("position")!;
  for (let i = 0; i < h.length; i += 3) {
    const x = h[i] * 1000,
      y = h[i + 1] * 1000 - headHeight,
      z = h[i + 2] * 1000;
    const top = smoothstep(y, 80, 170);
    const fringe = smoothstep(z, 20, 70) * (1 - smoothstep(y, 138, 184));
    const part =
      (falloff((x - 39) / 10) - 1.35 * falloff((x + 38) / 10)) *
      smoothstep(z, -15, 30);
    // Curve the strands across the fringe, fading back to the existing
    // vertical flow over the ears and at the seam behind the head.
    const u = (i / 3) * 2;
    const sweep = falloff((strands[u] + 0.3) / 1.4);
    strands[u] += sweep * (1.94 * smoothstep(strands[u + 1], 0.58, 2.1) - 1.13);
    h[i] +=
      (-7 * top + 0.11 * x * top + 0.034 * x * smoothstep(y, 64, 100)) / 1000;
    h[i + 1] +=
      (top * (6 - 0.12 * x - 6 * part) + fringe * (0.33 * x - 6)) / 1000;
    h[i + 2] += fringe * 0.007 - 0.004 * top;
  }
  hair.setVerticesData("position", h);
  hair.setVerticesData("uv", strands);
  hair.createNormals(false);
}

// Coordinates follow the undeformed face, with +Y toward the hairline.
function paintFeatures(c: CanvasRenderingContext2D) {
  c.fillStyle = "white";
  c.fillRect(0, 0, 768, 768);
  c.scale(3.2, -3.2);
  c.translate(120, -152);
  const r = random(136);
  const shade = (
    x: number,
    y: number,
    w: number,
    h: number,
    tint: string,
    angle = 0,
  ) => {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(w, h);
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, tint);
    gradient.addColorStop(1, tint.slice(0, 7) + "00");
    c.fillStyle = gradient;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  c.lineCap = "round";
  const stroke = (
    x: number,
    y: number,
    dx: number,
    dy: number,
    width: number,
    color: string,
  ) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx, y + dy);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  };
  shade(0, -35, 76, 29, "#30303bcd");
  shade(0, -12, 16, 7, "#1b1829f0");
  shade(0, 4.5, 30, 3, "#311724ea");
  shade(0, 17, 7, 8, "#211d2be9");
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    // Frown lines and the shadow from the low, heavy brow.
    shade(3.9, 95, 2, 16, "#661d288c", 0.13);
    shade(7, 87, 1.8, 9, "#521b2680", 0.44);
    shade(11, 31, 6, 3, "#431820be", -0.18);
    shade(29, 78, 16, 3, "#321c23dd", -0.04);
    shade(23, 80, 30, 15, "#5d394666", -0.08);
    shade(29, 66, 21, 5, "#5b343c44", 0.03);
    shade(20, 88, 23, 9, "#1a1424ea", -0.1);
    shade(36, 87, 16, 6, "#231a29d0", -0.29);
    for (let i = 0; i < 370; i++) {
      const x = 8 + r() * 38;
      const y = 88 - 0.005 * (x - 16) ** 2 + (r() + r() - 1) * (7 - x * 0.06);
      stroke(
        x,
        y,
        1 + r() * 3,
        (21 - x) * 0.11 + r(),
        0.25 + r() * 0.41,
        "#13132689",
      );
    }
    // Separate the moustache, patch below the lip and cropped beard.
    shade(12, 18, 20, 9, "#211d2bb7", -0.29);
    shade(28, 9, 11, 19, "#3024358a", 0.32);
    shade(44, -8, 44, 31, "#323246b7", 0.61);
    shade(65, 16, 48, 25, "#292538c7", 1.09);
    for (let i = 0; i < 25000; i++) {
      const x = r() * 99,
        y = r() * 120 - 56;
      const noise = r() + r() - 1;
      const moustache =
        y > 1 + noise * 5 &&
        y < 25 - 0.013 * x * x + noise * 6 &&
        x < 33 + noise * 4;
      const patch = Math.hypot(x / 12, (y + 11) / 4) < 1 + noise * 0.48;
      if (!moustache && !patch && y > -23 + 0.013 * x * x + noise * 26)
        continue;
      if (
        Math.hypot(x / 25, (y - 3) / 10) < 1 + r() * 0.16 ||
        x > 78 + r() * 21
      )
        continue;
      stroke(
        x,
        y,
        moustache ? 1.3 : -r(),
        -0.32 - r() * 1.16,
        0.22 + r() * 0.36,
        patch ? "#141524bf" : moustache ? "#1a192c46" : "#24253559",
      );
    }
    c.restore();
  }
}
