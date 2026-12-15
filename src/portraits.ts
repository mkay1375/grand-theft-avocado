import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { paint, random } from "./art";
import { smoothstep } from "./fades";
import { Shape, type Point } from "./geometry";
import { surface, texture } from "./render";

// The portrait meshes have vertex colours but no UVs. Project the front
// of the face onto a 20 cm square, with a white margin for the back and eyes.
export function preparePortraits(assets: AssetContainer) {
  for (const mesh of assets.meshes as Mesh[]) {
    if (mesh.name === "left" || mesh.name === "right") {
      relaxHand(mesh);
      continue;
    }
    if (!/^(adult|older|woman)$/.test(mesh.name)) continue;
    const p = mesh.getVerticesData("position", true, true)!;
    const rgb = mesh.getVerticesData("color", true, true)!;
    const stride = rgb.length / mesh.getTotalVertices();
    const uv = new Float32Array(mesh.getTotalVertices() * 2);
    const female = mesh.name === "woman";
    const eye = female ? 0.087 : 0.074;
    for (let i = 0; i < mesh.getTotalVertices(); i++) {
      const j = i * stride;
      const x = p[i * 3],
        y = p[i * 3 + 1],
        z = p[i * 3 + 2];
      // The neutral sclera, iris and pupil use a different palette from
      // the warm skin in tools/portraits.mjs.
      if (rgb[j + 1] > 0.6 || (rgb[j] < 0.08 && z > 0)) {
        const glint = Math.hypot(Math.abs(x + 0.002) - 0.028, y - eye - 0.002);
        if (glint < 0.0016) rgb[j] = rgb[j + 1] = rgb[j + 2] = 1.7;
        continue;
      }
      // Unwrap towards the back so strands end at the sideburns.
      uv[2 * i] = 0.5 + Math.atan2(x, Math.max(0, z)) * 0.27;
      // Keep the UV seam at the nape outside the painted area.
      uv[2 * i + 1] = z < -0.024 ? 0 : 0.76 - y * 5;
      // Tuck the cut edge of the portrait inside the skinned neck.
      const taper =
        (1 - smoothstep(y, -0.034, 0.023)) * (1 - smoothstep(z, 0.005, 0.047));
      p[i * 3] *= 1 - 0.44 * taper;
      p[i * 3 + 2] -= z * 0.42 * taper;
      const mouth = female ? 0.03 : 0.003;
      if (z > 0.054)
        p[i * 3 + 1] +=
          0.0019 *
          smoothstep(Math.abs(x), 0.006, 0.024) *
          (1 - smoothstep(Math.abs(y - mouth), 0, 0.022));
      const lips = rgb[j + 1] / rgb[j] < 0.36;
      const underChin =
        1 - smoothstep(y, female ? -0.02 : -0.05, female ? 0.014 : -0.016);
      const temple = 1 - smoothstep(z, -0.05, 0.01);
      const light = (1 - 0.29 * underChin) * (1 - 0.18 * temple);
      rgb[j] = light * (lips ? 0.48 : 0.638);
      rgb[j + 1] = light * (lips ? 0.124 : 0.309);
      rgb[j + 2] = light * (lips ? 0.11 : 0.178);
    }
    mesh.setVerticesData("position", p);
    mesh.setVerticesData("uv", uv);
    mesh.setVerticesData("color", rgb, false, stride);
  }
}

const maps = new Map<string, ReturnType<typeof texture>>();
export function facialDetail(face: Mesh, beard: boolean) {
  const key = beard ? "beard" : face.name;
  if (!maps.has(key)) {
    const female = face.name === "woman",
      older = face.name === "older";
    const r = random(71);
    const image = paint(512, 512, (c) => {
      c.fillStyle = "white";
      c.fillRect(0, 0, 512, 512);
      // Millimetres from the centre of the face, Y up.
      c.translate(256, 512 * 0.76);
      c.scale(2.56, -2.56);
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.lineCap = "round";
        for (let i = 0; i < 255; i++) {
          const x = 7 + r() * 26;
          const y =
            (female ? 102 : older ? 87 : 90) -
            0.029 * (x - 19) ** 2 +
            (r() - 0.5) * (female ? 4 : 6);
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + 1 + r() * 1.5, y + (21 - x) * 0.21);
          c.lineWidth = 0.6;
          c.strokeStyle = older ? "#5c504498" : "#251b15a8";
          c.stroke();
        }
        if (!female) {
          for (let i = 0; i < 6500; i++) {
            const x = r() * 76,
              y = r() * 104 - 56;
            const lip = older ? 1 : 3;
            if (
              y > 1 + 0.009 * x * x + r() * 4 &&
              (x > 18 || y > lip + 14 - x * 0.37)
            )
              continue;
            if (Math.hypot(x / 16, (y - lip) / 9) < 1) continue;
            c.strokeStyle = beard ? "#3a353598" : "#665f5720";
            c.lineWidth = beard ? 0.83 : 0.52;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x + (x < 18 ? 0.5 : -0.4), y - (beard ? 2.4 : 1));
            c.stroke();
          }
        }
        c.restore();
      }
    });
    const map = texture(image);
    map.wrapU = map.wrapV = Texture.CLAMP_ADDRESSMODE;
    maps.set(key, map);
  }
  return maps.get(key)!;
}

// Curl the fingers back into the palm in the original oblique bind pose.
// Keep the thumb and the portion overlapping the wrist straight.
function relaxHand(mesh: Mesh) {
  const p = mesh.getVerticesData("position", true, true)!;
  const side = mesh.name === "left" ? 1 : -1;
  for (let i = 0; i < p.length; i += 3) {
    const along = p[i] * side * 0.643 - p[i + 1] * 0.766;
    const curl = Math.max(0, along - 0.085) ** 2 * 3.6;
    p[i] -= side * curl * 0.92;
    p[i + 1] -= curl * 0.34;
    p[i + 2] *= 1 - 0.18 * smoothstep(along, 0.07, 0.16);
  }
  mesh.setVerticesData("position", p);
}

// Thin frames follow the portrait, including its proportions and head turns.
export function spectacles(face: Mesh) {
  const shape = new Shape();
  const y = face.name === "woman" ? 0.087 : 0.074;
  const tint = "#332927";
  for (const s of [-1, 1]) {
    const rim = (i: number, extra: number): Point => {
      const a = (i * Math.PI) / 12;
      const x = Math.cos(a),
        h = Math.sin(a);
      return [
        s * (0.032 + x * (0.023 + extra)),
        y + h * (0.015 + extra),
        0.091 - 0.007 * x,
      ];
    };
    for (let i = 0; i < 24; i++)
      shape.quad(
        rim(i, 0),
        rim(i + 1, 0),
        rim(i + 1, 0.0025),
        rim(i, 0.0025),
        tint,
      );
    shape.quad(
      [s * 0.055, y + 0.001, 0.085],
      [s * 0.074, y + 0.001, -0.009],
      [s * 0.074, y + 0.005, -0.009],
      [s * 0.055, y + 0.005, 0.085],
      tint,
    );
  }
  shape.box(tint, 0, y + 0.004, 0.098, 0.019, 0.003, 0.003);
  const material = surface("glasses");
  material.backFaceCulling = false;
  shape.mesh(material, false).parent = face;
}
