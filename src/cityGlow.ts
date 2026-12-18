import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

// Reuse data already sampled by PBR. Only intact thin instances have power,
// so falling wall sections and broken lamp heads go dark immediately.
const masks = {
  RoomLights: `
    #if defined(THIN_INSTANCES) && defined(ALBEDO)
      finalEmissive *= (1.0 - albedoTexture.a) * (0.32 + surfaceAlbedo.r);
    #else
      finalEmissive = vec3(0.0);
    #endif`,
  StreetLights: `
    #if defined(THIN_INSTANCES) && defined(VERTEXCOLOR)
      finalEmissive *= step(0.9, vColor.r);
    #else
      finalEmissive = vec3(0.0);
    #endif`,
  // The bottom row of every district sheet contains residential doors.
  ShopLights: `
    #ifdef ALBEDO
      finalEmissive = surfaceAlbedo * mix(finalEmissive, vec3(0.18), step(5.0 / 6.0, vAlbedoUV.y));
    #endif`,
};

export class CityGlow extends MaterialPluginBase {
  constructor(material: PBRMaterial, mask: keyof typeof masks) {
    super(material, mask, 100, undefined, true, true);
  }
  // Babylon keys each shader variant by plugin class.
  getClassName() {
    return this.name;
  }
  getCustomCode(stage: string) {
    if (stage !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:
        masks[this.name as keyof typeof masks],
    };
  }
}
