import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { toSun } from "./panorama";
import { solar } from "./solar";
import sky from "./sky.frag.glsl?raw";

const baked = new Vector3(...toSun).normalize();

// Work in the existing unlit panorama's linear color space. Both the street
// probe and the main camera then get the same sky before tone mapping.
export class Sky extends MaterialPluginBase {
  private haze = new Color3();

  constructor(material: Material) {
    super(material, "Sky", 100, undefined, true, true);
  }

  getClassName() {
    return "Sky";
  }

  getUniforms() {
    return {
      ubo: [
        { name: "skySun", size: 4, type: "vec4" },
        { name: "skyBaked", size: 4, type: "vec4" },
        { name: "skyHaze", size: 3, type: "vec3" },
      ],
      fragment: "uniform vec4 skySun, skyBaked; uniform vec3 skyHaze;",
    };
  }

  bindForSubMesh(buffer: UniformBuffer, scene: Scene) {
    const { sun, day, twilight } = solar;
    buffer.updateFloat4("skySun", sun.x, sun.y, sun.z, day);
    buffer.updateFloat4("skyBaked", baked.x, baked.y, baked.z, twilight);
    scene.fogColor.toLinearSpaceToRef(this.haze);
    buffer.updateColor3("skyHaze", this.haze);
  }

  getCustomCode(stage: string) {
    return stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: sky } : null;
  }
}
