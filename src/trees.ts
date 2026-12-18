import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { color, loadModel, mapped, scene, shadow } from "./render";
import { graphics } from "./graphics";
import { Batch, instance } from "./batches";
import { Shape } from "./geometry";
import type { Thing } from "./city";

export async function trees(batches: Batch[]) {
  const [oak, birch] = await Promise.all([
    loadModel("oak-tree"),
    loadModel("birch-tree"),
  ]);
  const pale = mapped("japanese_sycamore", "#d8cdbd");
  const crowns: Batch[] = [];
  const species = [oak, birch, oak].map((model, index) => {
    const parts = model.meshes.filter((m) => m.getTotalVertices()) as Mesh[];
    const leaves = parts.find((m) => m.name === "Leaves")!;
    const foliage = (leaves.material as PBRMaterial).clone("canopy" + index)!;
    foliage.albedoColor = color(["#e9dfb4", "#daeaaf", "#c9dfa7"][index]);
    // Both sides are already indexed. Cull the duplicate back face.
    foliage.backFaceCulling = true;
    const spread = (data: VertexData) => {
      if (index !== 2) return;
      const pos = data.positions!;
      for (let j = 0; j < pos.length; j += 3) {
        const y = pos[j + 1];
        pos[j] += 0.12 * Math.sin(y * 0.87) + y * y * 0.006;
        pos[j + 2] *= 1.03 + 0.019 * y;
      }
    };
    const trunk = parts.filter((m) => m !== leaves);
    return [0, 1, 2, 3].map((lod) => {
      const list: Batch[] = [];
      const add = (m: Mesh, wind = false) => {
        m.receiveShadows = lod < 2;
        if (lod < 2) shadow?.addShadowCaster(m, false);
        const b = new Batch(m, lod === 0, wind);
        batches.push(b);
        list.push(b);
        if (wind) crowns.push(b);
      };
      if (lod < 2) {
        for (const src of trunk) {
          const m = new Mesh("branches", scene);
          const wood = VertexData.ExtractFromMesh(src, true, true);
          spread(wood);
          wood.applyToMesh(m);
          m.material = index === 2 ? pale : src.material;
          m.sideOrientation = src.sideOrientation;
          add(m);
        }
      } else {
        const stick = new Shape().box("#8f7961", 0, 3.55, 0, 0.44, 7.1, 0.44);
        add(stick.mesh(pale, false, false));
      }
      // The source foliage is made of independent double-sided leaf clusters.
      // Keep whole clusters and expand each retained cluster at lower LODs.
      const geo = VertexData.ExtractFromMesh(leaves, true, true);
      spread(geo);
      if (lod) {
        const ids = geo.indices!,
          pos = geo.positions!,
          step = [1, 2, 5, 16][lod],
          scale = Math.sqrt(step) * 0.92;
        const kept = [];
        for (let i = 0; i < ids.length; i += 12 * step) {
          kept.push(...ids.slice(i, i + 12));
          const start = ids[i] * 3;
          for (let axis = 0; axis < 3; axis++) {
            const avg =
              (pos[start + axis] +
                pos[start + axis + 3] +
                pos[start + axis + 6] +
                pos[start + axis + 9]) /
              4;
            for (let k = 0; k < 12; k += 3)
              pos[start + k + axis] =
                avg + (pos[start + k + axis] - avg) * scale;
          }
        }
        geo.indices = kept;
      }
      const m = new Mesh(["oak", "birch", "plane"][index] + " crown", scene);
      geo.applyToMesh(m);
      m.material = foliage;
      m.sideOrientation = leaves.sideOrientation;
      add(m, graphics.wind && lod < 2);
      return list;
    });
  });
  return {
    plant(o: Thing, lod: number, add = instance) {
      const size = o.h / (o.style === 1 ? 14.5 : 11.91);
      const width = size * (o.style === 2 ? 0.86 : 0.73);
      for (const b of species[o.style][lod])
        add(b, o, width, size, width, o.a + o.h / 2, -0.05);
    },
    wind(t: number) {
      for (const b of crowns) b.breeze(t);
    },
  };
}
