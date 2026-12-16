import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { terrain } from "./city";

// Visual transforms are temporary. Rapier, AI and input always see the
// fixed-step pose, including on displays that draw several frames per tick.
export class Motion {
  private x = 0;
  private z = 0;
  private yaw = 0;
  private position = Vector3.Zero();
  private rotation = Vector3.Zero();

  constructor(private presentSuspension?: (back: number) => void) {}

  remember(body: TransformNode) {
    this.x = body.position.x;
    this.z = body.position.z;
    this.yaw = body.rotation.y;
  }

  present(body: TransformNode, vehicle: boolean, back: number) {
    const p = this.position.copyFrom(body.position);
    const r = this.rotation.copyFrom(body.rotation);
    const x = p.x + (this.x - p.x) * back,
      z = p.z + (this.z - p.z) * back;
    const turn = this.yaw - r.y;
    const yaw = r.y + Math.atan2(Math.sin(turn), Math.cos(turn)) * back;
    body.position.set(x, terrain.height(x, z), z);
    body.rotation.y = yaw;
    if (vehicle) {
      const slope = terrain.incline(x, z, yaw);
      body.rotation.x = slope.pitch;
      body.rotation.z = slope.roll;
      this.presentSuspension?.(back);
    }
  }

  restore(body: TransformNode) {
    body.position.copyFrom(this.position);
    body.rotation.copyFrom(this.rotation);
    this.presentSuspension?.(0);
  }
}
