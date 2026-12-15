import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { paint } from "./art";
import { smoothstep } from "./fades";
import { surface } from "./render";

// Work once in bind space. The player, pedestrians, and seated drivers all
// instance these same buffers. Dimensions below are in metres.
export function tailor(rig: AssetContainer, file: string) {
  const female = file.endsWith("-woman");
  const joint = (name: string) =>
    rig.transformNodes.find((n) => n.name === name)!;
  const neck = joint("Neck").getAbsolutePosition().y;
  const head = joint("Head").getAbsolutePosition().y;
  const waist = joint("Hips").position.y;

  for (const part of rig.meshes) {
    const mesh = part as Mesh;
    const name = mesh.material?.name ?? "";
    if (file === "business-man" && name === "Shirt_White") {
      // The bib sits in an opening in the jacket. Map its curved surface
      // to the same pattern as the tie, leaving the cuffs in a white corner.
      const uv = new Float32Array(mesh.getTotalVertices() * 2);
      const positions = mesh.getVerticesData("position")!;
      for (let i = 0; i < mesh.getTotalVertices(); i++) {
        const x = positions[i * 3],
          y = positions[i * 3 + 1];
        uv[i * 2] = Math.abs(x) < 0.12 ? 0.5 + x / 0.24 : 0.015;
        uv[i * 2 + 1] = Math.abs(x) < 0.12 ? (1.515 - y) / 0.3 : 0.015;
      }
      mesh.setVerticesData("uv", uv);
      continue;
    }
    if (
      !/^(Skin_|Hair_|Tee_|Knit_|Denim|Suit_|Cargo_)/.test(name) ||
      name === "Hair_Tie"
    )
      continue;
    const p = mesh.getVerticesData("position", true, true)!;
    const bones = mesh.getVerticesData("matricesIndices")!;
    const shade = new Float32Array(mesh.getTotalVertices() * 4).fill(1);
    for (let i = 0; i < mesh.getTotalVertices(); i++) {
      const j = i * 3,
        x = p[j],
        y = p[j + 1],
        z = p[j + 2];
      const bone = rig.skeletons[0].bones[bones[4 * i]].name;
      let light = 1;
      if (name.startsWith("Skin_")) {
        // Taper the top of the neck into the jaw without narrowing the ears.
        if (
          bone === "Neck" ||
          (bone === "Head" && Math.abs(x) < (female ? 0.053 : 0.061))
        ) {
          const top = smoothstep(y - neck, 0.008, 0.11);
          p[j] *= 1 - 0.31 * top;
          p[j + 2] -= (z + 0.026) * 0.32 * top;
          light = 1 - 0.35 * smoothstep(y - neck, 0, 0.08);
        }
      } else if (name.startsWith("Hair_")) {
        // Bring the fringe in toward the smaller forehead. Leave the
        // ponytail anchored at the nape, and give the crown a side part.
        const crown = smoothstep(y - head, 0.09, 0.18);
        const fringe = smoothstep(z, -0.01, 0.085) * (1 - crown);
        p[j] *= 1 - (female ? 0.035 : 0.11) * fringe;
        p[j + 2] -= fringe * 0.027;
        const parting =
          Math.exp(-(((x + 0.038) / 0.009) ** 2)) * smoothstep(z, -0.07, 0.06);
        p[j + 1] +=
          crown * ((female ? 0.022 : 0.001) + 0.085 * x - 0.009 * parting);
        light = (0.44 + 0.56 * crown) * (1 - 0.51 * parting);
      } else if (name.startsWith("Denim") && bone === "Hips") {
        const tuck = smoothstep(y - waist, -0.052, 0.008);
        p[j] *= 1 - 0.15 * tuck;
        p[j + 2] *= 1 - 0.18 * tuck;
      } else if (bone === "Neck" && name.startsWith("Suit_")) {
        p[j + 1] += 0.018;
      } else if (bone.startsWith("UpperArm")) {
        // Round the sleeve cap into the shoulder.
        const cap = smoothstep(y - neck, -0.15, -0.055);
        p[j + 1] += cap * 0.002;
        p[j + 2] += (z + 0.03) * cap * 0.16;
        light = 1 - 0.22 * (1 - cap);
      } else if (bone.endsWith("Leg_L") || bone.endsWith("Leg_R")) {
        const height = y / waist;
        const crease =
          1 -
          smoothstep(Math.abs(height - 0.535), 0, 0.13) +
          (1 - smoothstep(height, 0.12, 0.27));
        const fold = crease * Math.sin(y * 106 + x * 16 + z * 8);
        p[j + 2] += (z + 0.02) * fold * 0.064;
        light = 0.88 + 0.18 * fold + 0.14 * smoothstep(z, 0, 0.075);
        // Keep the tops of the trouser legs under the waistband.
        const tuck = smoothstep(height, 0.9, 1.035);
        p[j] *= 1 - 0.21 * tuck;
        p[j + 2] *= 1 - 0.32 * tuck;
      } else if (
        /^(Tee|Knit)/.test(name) &&
        /^(Chest|Hips|Spine|Neck)$/.test(bone)
      ) {
        const hem = 1 - smoothstep(y - waist, 0.04, 0.165);
        const fold = Math.sin(87 * y + 14 * x + 9 * z) * hem;
        const shoulder =
          smoothstep(y - neck, -0.14, -0.045) *
          smoothstep(Math.abs(x), 0.07, 0.17);
        p[j] *= 1 + 0.068 * hem + 0.128 * shoulder + 0.022 * fold;
        p[j + 1] -= (0.042 + 0.007 * Math.cos(x * 28)) * hem;
        p[j + 1] += 0.009 * smoothstep(y - neck, -0.01, 0.008);
        p[j + 2] +=
          (z + 0.017) * (0.17 * hem + 0.044 * fold + 0.075 * shoulder);
        light =
          1 +
          0.19 * fold -
          0.23 * shoulder -
          0.27 * smoothstep(y - neck, -0.012, 0.012);
      }
      shade[i * 4] = shade[i * 4 + 1] = shade[i * 4 + 2] = light;
    }
    mesh.setVerticesData("position", p);
    mesh.setVerticesData("color", shade);
  }
}

// Paint these layers together so the tie can't sink through the shirt
// when the chest bends. Coordinates follow the shirt panel in millimetres.
const jackets = new Map<string, ReturnType<typeof surface>>();
export function jacket(suit: string, tie: string) {
  const key = suit + tie;
  if (!jackets.has(key)) {
    const map = paint(384, 480, (c) => {
      c.scale(1.6, 1.6);
      // Match the adjacent grey weave texture on the coloured jacket.
      c.fillStyle = suit;
      c.fillRect(0, 0, 240, 300);
      c.fillStyle = "#0000004a";
      c.fillRect(0, 0, 240, 300);
      c.fillStyle = "#edeae5";
      c.fillRect(0, 0, 10, 10);
      c.translate(120, 0);
      const panel = (fill: string, ...points: number[][]) => {
        c.beginPath();
        for (const [x, y] of points) c.lineTo(x, y);
        c.closePath();
        c.fillStyle = fill;
        c.fill();
      };
      panel("#e4e0d9", [-56, 7], [56, 7], [0, 258]);
      panel(tie, [-20, 20], [20, 20], [12, 51], [-12, 51]);
      panel(tie, [-10, 51], [10, 51], [19, 179], [0, 255], [-19, 179]);
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        panel(suit, [56, 7], [94, 75], [71, 79], [98, 90], [0, 259]);
        panel("#ffffff14", [56, 7], [94, 75], [71, 79], [98, 90], [0, 259]);
        panel("#00000028", [55, 7], [0, 259], [62, 21]);
        panel("#b1aca5", [13, 18], [49, 8], [42, 78]);
        panel("#fffdfa", [13, 18], [49, 8], [39, 71]);
        c.restore();
      }
      c.fillStyle = "#1d1b19";
      c.beginPath();
      c.arc(0, 277, 7, 0, 2 * Math.PI);
      c.fill();
    });
    jackets.set(key, surface("lapels", "#ffffff", map));
  }
  return jackets.get(key)!;
}
