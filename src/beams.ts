import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { dist, type Thing } from "./city";
import { smoothstep } from "./fades";
import { solar } from "./solar";
import { streaming, thingsNear } from "./world";
import lighting from "./beams.frag.glsl?raw";

const head = new Vector4(),
  aim = new Vector4();
const lampA = new Vector4(),
  lampB = new Vector4();
let lastX = Infinity,
  lastZ = Infinity,
  revision = -1;
let nearby: Thing[] = [];

export function updateBeams(
  x: number,
  z: number,
  car: TransformNode | null,
  tunnel = 0,
) {
  const darkness = Math.max(solar.night, tunnel);
  if (!darkness) {
    head.w = 0;
    lastX = Infinity;
    return;
  }
  if (car) {
    // The interpolated body faces local -Z and follows the road grade.
    const dx = -Math.sin(car.rotation.y),
      dz = -Math.cos(car.rotation.y);
    const slope = Math.tan(car.rotation.x);
    head.set(
      x + 2.15 * dx,
      car.position.y + 0.68 + 2.15 * slope,
      z + 2.15 * dz,
      darkness,
    );
    aim.set(dx, dz, slope - 0.035, 1);
  } else {
    head.set(x, 0, z, darkness);
    aim.w = 0;
  }

  // Cache a margin around the light radius. Damage is checked every frame.
  if (revision !== streaming.revision || dist(lastX, lastZ, x, z) > 12) {
    lastX = x;
    lastZ = z;
    revision = streaming.revision;
    nearby = thingsNear(x, z, 60).filter(
      (o) => o.kind === "lamp" && dist(o.x, o.z, x, z) < 60,
    );
  }
  let first: Thing | undefined, second: Thing | undefined;
  let a = 48,
    b = 48,
    cutoff = 48;
  for (const o of nearby) {
    if (o.hp <= 0) continue;
    const d = dist(o.x, o.z, x, z);
    if (d >= cutoff) continue;
    if (d < a) {
      second = first;
      first = o;
      cutoff = b;
      b = a;
      a = d;
    } else if (d < b) {
      second = o;
      cutoff = b;
      b = d;
    } else cutoff = d;
  }
  // Fade a pool as the next pole gets close enough to replace it.
  function fixture(target: Vector4, pole: Thing | undefined, distance: number) {
    if (!pole) {
      target.w = 0;
      return;
    }
    const arm = pole.style < 0 ? -3.43 : 3.43;
    target.set(
      pole.x - arm * Math.cos(pole.a),
      pole.y + 8.85,
      pole.z + arm * Math.sin(pole.a),
      smoothstep(cutoff - distance, 0, 5),
    );
  }
  fixture(lampA, first, a);
  fixture(lampB, second, b);
}

// Only the three shared street materials pay for these lights. Changing cars,
// streaming new tiles or turning the lights on needs no new shader variants.
class RoadLights extends MaterialPluginBase {
  getClassName() {
    return "RoadLights";
  }
  getUniforms() {
    const names = ["beamSource", "beamAim", "lampA", "lampB"];
    return {
      ubo: names.map((name) => ({ name, size: 4, type: "vec4" })),
      fragment: "uniform vec4 " + names.join(", ") + ";",
    };
  }
  bindForSubMesh(buffer: UniformBuffer, scene: Scene) {
    // Match vPositionW in both the chase camera and the reflection probe.
    const offset = scene.floatingOriginOffset;
    function bind(name: string, v: Vector4) {
      buffer.updateFloat4(
        name,
        v.x - offset.x,
        v.y - offset.y,
        v.z - offset.z,
        v.w,
      );
    }
    if (!head.w) {
      buffer.updateFloat4("beamSource", 0, 0, 0, 0);
      return;
    }
    bind("beamSource", head);
    buffer.updateFloat4("beamAim", aim.x, aim.y, aim.z, aim.w);
    bind("lampA", lampA);
    bind("lampB", lampB);
  }
  getCustomCode(stage: string) {
    if (stage !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: lighting,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        if (beamSource.w > 0.0) {
          finalDiffuse += surfaceAlbedo.rgb * beamSource.w * roadLighting(vPositionW, normalW);
        }`,
    };
  }
}

export function beamTarget(material: PBRMaterial) {
  new RoadLights(material, "road lights", 200, undefined, true, true);
}
