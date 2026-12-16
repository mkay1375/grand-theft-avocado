import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

// Fixed-step mass-normalized spring. Bump and droop stops also discard
// outward velocity, so an abrupt collision cannot wind up the spring.
class Spring {
  previous = 0;
  value = 0;
  speed = 0;

  reset(value: number) {
    this.previous = this.value = value;
    this.speed = 0;
  }

  step(dt: number, rest: number, load: number, omega: number, travel: number) {
    this.previous = this.value;
    this.speed +=
      dt * omega * (omega * (rest + load - this.value) - 1.65 * this.speed);
    this.value += dt * this.speed;
    if (Math.abs(this.value - rest) > travel) {
      this.value = rest + Math.sign(this.value - rest) * travel;
      this.speed = 0;
    }
  }

  sample(back: number) {
    return this.value + (this.previous - this.value) * back;
  }
}

type Wheel = {
  pivot: TransformNode;
  level: number;
  corner: number;
  radius: number;
};

export function suspension(
  body: TransformNode,
  chassis: TransformNode,
  wheels: Wheel[],
  height: (x: number, z: number) => number,
) {
  // All detail levels share four footprints in FL, FR, RL, RR order.
  const corners = wheels
    .filter((w) => w.level === wheels[0].level)
    .sort((a, b) => a.corner - b.corner)
    .map((w) => w.pivot.position);
  const base = corners[2].z - corners[0].z;
  const frontTrack = corners[1].x - corners[0].x;
  const rearTrack = corners[3].x - corners[2].x;
  const current = new Float64Array(4),
    previous = new Float64Array(4);
  const heave = new Spring(),
    pitch = new Spring(),
    roll = new Spring();
  let lastY = 0,
    lastSpeed = 0,
    ready = false;
  let level = wheels[0].level;

  function present(back: number) {
    for (const w of wheels) {
      if (w.level !== level) continue;
      const i = w.corner;
      w.pivot.position.y =
        w.radius + current[i] + back * (previous[i] - current[i]);
    }
    chassis.position.y = heave.sample(back);
    chassis.rotation.x = pitch.sample(back) - body.rotation.x;
    chassis.rotation.z = roll.sample(back) - body.rotation.z;
  }

  function update(dt: number, acceleration: number, lean: number, lod: number) {
    level = lod;
    const { x, y, z } = body.position;
    const p = body.rotation.x,
      r = body.rotation.z,
      a = body.rotation.y;
    const sp = Math.sin(p),
      cp = Math.cos(p);
    const sr = Math.sin(r),
      cr = Math.cos(r);
    const sa = Math.sin(a),
      ca = Math.cos(a);
    for (let i = 0; i < 4; i++) {
      // Transform the bottom of the tyre, not the hub. Roll, pitch and
      // yaw move the footprint horizontally as well as vertically.
      const wheel = corners[i];
      const side = wheel.x * cr;
      const along = wheel.z * cp + wheel.x * sr * sp;
      const floor = height(
        x + side * ca + along * sa,
        z + along * ca - side * sa,
      );
      const gap = floor - y - (wheel.x * sr * cp - wheel.z * sp);
      previous[i] = current[i];
      // Project the vertical gap onto the suspension axis (local +Y).
      current[i] = gap * cp * cr;
    }
    const front = (current[0] + current[1]) / 2;
    const rear = (current[2] + current[3]) / 2;
    const lift = (front + rear) / 2;
    const tilt = p + Math.atan((front - rear) / base);
    const bank =
      r +
      Math.atan(
        ((current[1] - current[0]) / frontTrack +
          (current[3] - current[2]) / rearTrack) /
          2,
      );
    if (!ready) {
      previous.set(current);
      heave.reset(lift);
      pitch.reset(tilt);
      roll.reset(bank);
      lastSpeed = 0;
      ready = true;
    } else {
      // Solve heave relative to the moving road. Only a change of vertical
      // speed loads the springs, so climbing at steady speed adds no sag.
      const speed = (y - lastY) / dt;
      heave.speed -= (speed - lastSpeed) * cp * cr;
      lastSpeed = speed;
      heave.step(dt, lift, -Math.abs(acceleration) * 0.0009, 15, 0.055);
      pitch.step(dt, tilt, acceleration * 0.00155, 17, 0.05);
      roll.step(dt, bank, lean, 18, 0.065);
    }
    lastY = y;
    present(0);
  }

  function reset() {
    ready = false;
    update(0, 0, 0, level);
  }
  return { update, reset, present };
}
