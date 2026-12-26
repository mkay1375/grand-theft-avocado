import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { RoadSurface } from "./roadSurface";
import type { suspension } from "./suspension";

// Visual transforms are temporary. Rapier, AI and input always see the
// fixed-step pose, including on displays that draw several frames per tick.
export class Motion {
  private x = 0;
  private z = 0;
  private yaw = 0;
  private clearance = 0;
  private y = 0;
  private pitch = 0;
  private roll = 0;
  private position = Vector3.Zero();
  private rotation = Vector3.Zero();

  constructor(
    private road: RoadSurface,
    private ride?: ReturnType<typeof suspension>,
  ) {}

  remember(body: TransformNode) {
    this.x = body.position.x;
    this.z = body.position.z;
    this.yaw = body.rotation.y;
    if (this.ride) {
      this.clearance = this.ride.clearance;
      this.y = body.position.y;
      this.pitch = body.rotation.x;
      this.roll = body.rotation.z;
    }
  }

  present(body: TransformNode, back: number) {
    const p = this.position.copyFrom(body.position);
    const r = this.rotation.copyFrom(body.rotation);
    const x = p.x + (this.x - p.x) * back,
      z = p.z + (this.z - p.z) * back;
    const turn = this.yaw - r.y;
    const yaw = r.y + Math.atan2(Math.sin(turn), Math.cos(turn)) * back;
    // Keep both ends of a takeoff or landing interval. Projecting an
    // intermediate airborne frame back onto the road causes a visible snap.
    if (this.clearance || this.ride?.clearance) {
      body.position.set(x, p.y + (this.y - p.y) * back, z);
      body.rotation.set(
        r.x + (this.pitch - r.x) * back,
        yaw,
        r.z + (this.roll - r.z) * back,
      );
    } else {
      body.position.set(x, this.road.height(x, z), z);
      body.rotation.y = yaw;
      if (this.ride) {
        const slope = this.road.incline(x, z, yaw);
        body.rotation.x = slope.pitch;
        body.rotation.z = slope.roll;
      }
    }
    this.ride?.present(back);
  }

  restore(body: TransformNode) {
    body.position.copyFrom(this.position);
    body.rotation.copyFrom(this.rotation);
    this.ride?.present(0);
  }
}
