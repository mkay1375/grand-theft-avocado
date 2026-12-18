import { assetUrl } from "./assets";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { mapped, scene } from "./render";
import { graphics } from "./graphics";
import { finishes } from "./wallFinishes";

// Exterior detail is optional. Load after the first playable frame, leave
// the shared 1K materials in place on failure, and keep only one neighbourhood
// on the GPU. The thin-instance batches keep their materials and shaders.
export function wallMaterials() {
  const materials = [
    mapped("brick_wall_02", "#ffe4ca"),
    mapped("stone_tile_wall", "#fff2d6"),
    mapped("stone_tile_wall"),
    mapped("cracked_concrete_02", "#91a8b8"),
  ];
  const fallback = materials.map(({ albedoTexture, bumpTexture }) => ({
    albedoTexture,
    bumpTexture,
  }));
  const width = graphics.rich ? 2048 : 512;
  let district = 0,
    loaded = false,
    loading = false,
    after = 0;
  let resident: Texture[] = [];

  function read(url: string) {
    return new Promise<Texture>((resolve, reject) => {
      const map = new Texture(
        url,
        scene,
        false,
        false,
        Texture.TRILINEAR_SAMPLINGMODE,
        () => resolve(map),
        () => {
          map.dispose();
          reject(new Error("Missing finish " + url));
        },
      );
    });
  }

  async function load(target: number) {
    loading = true;
    const maps: Texture[] = [];
    try {
      // Serial uploads limit transient GPU memory and avoid decoding all
      // four images on one frame. A stale completion never changes the scene.
      for (const id of finishes[target - 1]) {
        for (const type of ["diff", "nor_gl"]) {
          const map = await read(assetUrl(`walls/${id}_${type}_${width}.webp`));
          maps.push(map);
          if (target !== district) return;
          if (type === "nor_gl") map.level = 0.57;
          else map.anisotropicFilteringLevel = graphics.rich ? 8 : 2;
          await new Promise(requestAnimationFrame);
          if (target !== district) return;
        }
      }
      materials.forEach((m, style) => {
        const first = style === 0 ? 0 : 2;
        m.albedoTexture = maps[first];
        m.bumpTexture = maps[first + 1];
      });
      resident = maps;
      loaded = true;
    } catch {
      if (district === target) after = performance.now() + 30000;
    } finally {
      if (resident !== maps) for (const map of maps) map.dispose();
      loading = false;
    }
  }

  return {
    materials,
    enter(next: number) {
      if (next === district) return;
      district = next;
      // Do not download districts crossed briefly or during fast travel.
      after = performance.now() + 550;
      if (!loaded) return;
      materials.forEach((m, i) => Object.assign(m, fallback[i]));
      for (const map of resident) map.dispose();
      resident = [];
      loaded = false;
    },
    update() {
      if (
        !district ||
        loading ||
        loaded ||
        performance.now() < after ||
        document.getElementById("load")
      )
        return;
      void load(district);
    },
  };
}
