import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

const quarter = Math.PI / 2;
const gravity = 9.81;

// The four support faces are the tyres, either side and the roof. Integrate
// around the lower edge, losing energy whenever the next face hits the road.
// The road frame stays upright for the camera, shadow and terrain samples.
export class Rollover {
  angle = 0;
  private rate = 0;
  private previous = 0;
  private gap = 0;
  private previousGap = 0;
  private impulse = 0;
  private readonly frame: TransformNode;
  private readonly width: number;
  private readonly height: number;
  private readonly inertia: number;

  constructor(frame: TransformNode, halfWidth: number, halfHeight: number) {
    this.frame = frame;
    this.width = halfWidth;
    this.height = halfHeight;
    // Mass-normalized moment of inertia about an edge of a box.
    this.inertia = (4 / 3) * (halfWidth ** 2 + halfHeight ** 2);
  }

  get active() {
    return this.angle !== 0 || this.rate !== 0;
  }

  get resting() {
    return this.angle !== 0 && this.rate === 0;
  }

  // Accumulate signed changes of lateral velocity. Multiple contacts at
  // one barrier can divide the impulse across several panels in a tick.
  impact(lateral: number, vertical = 0) {
    this.impulse += lateral * this.height + vertical * this.width;
  }

  reset() {
    this.angle = this.previous = this.rate = this.impulse = 0;
    this.gap = this.previousGap = 0;
    this.frame.position.setAll(0);
    this.frame.rotation.z = 0;
  }

  step(dt: number, clearance: number, bank: number) {
    this.previous = this.angle;
    this.previousGap = this.gap;
    this.gap = clearance;
    // Only part of a crash transfers to rotation. Small shocks stay in
    // the suspension and cannot build up into a flip from repeated rubs.
    const kick = (0.55 * this.impulse) / this.inertia;
    this.impulse = 0;
    if (Math.abs(kick) > 1.6)
      this.rate = Math.max(-8, Math.min(8, this.rate + kick));
    if (!this.rate) return;
    const s = Math.sin(this.angle),
      c = Math.cos(this.angle);
    const support = this.width * Math.abs(s) + this.height * Math.abs(c);
    const grounded = clearance + this.height <= support + 0.001;
    if (grounded) {
      // Gravity acts through the centre of mass. Its moment changes sign
      // when that centre passes over the supporting edge.
      const ahead = this.angle + Math.sign(this.rate) * 1e-6;
      const lever =
        this.width * Math.sign(Math.sin(ahead)) * c -
        this.height * Math.sign(Math.cos(ahead)) * s;
      this.rate -=
        (dt * gravity * (lever * Math.cos(bank) - support * Math.sin(bank))) /
        this.inertia;
      this.rate *= 1 - dt * 0.22;
    }
    this.angle += this.rate * dt;
    if (!grounded) return;
    const face = Math.round(this.angle / quarter);
    const flat = face * quarter;
    if (
      (this.previous - flat) * (this.angle - flat) > 0 ||
      this.previous === flat
    )
      return;
    this.rate *= 0.75;
    // A gentle return to the supporting face is inelastic. Avoid repeated
    // sub-tick rocking, and unwrap the final interpolation on a full turn.
    if (Math.abs(this.rate) < 1.65 || face % 4 === 0) {
      this.rate = 0;
      this.angle = flat;
      if (face % 4 === 0) {
        this.previous -= flat;
        this.angle = 0;
      }
    }
  }

  present(back: number) {
    if (!this.angle && !this.previous && !this.frame.rotation.z) return;
    const angle = this.angle + (this.previous - this.angle) * back;
    const clearance = this.gap + (this.previousGap - this.gap) * back;
    const s = Math.sin(angle),
      c = Math.cos(angle);
    const support = this.width * Math.abs(s) + this.height * Math.abs(c);
    // Rotate the whole rig about its centre, keeping the lowest corner
    // above the surface without raising the camera or inventing airtime.
    this.frame.position.x = this.height * s;
    this.frame.position.y =
      Math.max(this.height, support - clearance) - this.height * c;
    this.frame.rotation.z = angle;
  }
}
