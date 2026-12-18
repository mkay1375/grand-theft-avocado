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

  step(
    dt: number,
    rest: number,
    load: number,
    omega: number,
    travel: number,
    damping: number,
  ) {
    this.previous = this.value;
    this.speed +=
      dt * omega * (omega * (rest + load - this.value) - damping * this.speed);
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

type VerticalSweep = (from: number, to: number) => number | undefined;

// Project the actual displacement onto both four-wheel support planes.
// A crest releases the car when following the road would require more
// downward acceleration than gravity. Using the same displacement on both
// planes prevents braking or hitting a wall on a steady grade from launching it.
class Flight {
  sweep?: VerticalSweep;
  aboveRoad = false;
  onObstacle = false;
  y = 0;
  pitch = 0;
  roll = 0;
  speed = 0;
  private x = 0;
  private z = 0;
  private gradeX = 0;
  private gradeZ = 0;
  private slopeRate = 0;

  step(dt: number, body: TransformNode, tilt: number, bank: number) {
    const { x, y, z } = body.position;
    const a = body.rotation.y;
    const sin = Math.sin(a),
      cos = Math.cos(a);
    const dx = x - this.x,
      dz = z - this.z;
    const gravity = 9.81;
    if (!dt) this.aboveRoad = false;
    this.onObstacle = false;
    this.x = x;
    this.z = z;
    const along = Math.tan(tilt),
      across = Math.tan(bank) / Math.cos(tilt);
    const gx = across * cos - along * sin;
    const gz = -across * sin - along * cos;
    const rise = this.gradeX * dx + this.gradeZ * dz;
    const roadRise = gx * dx + gz * dz;
    const drop = rise - roadRise;
    // Allow 0.1 mm per tick for numerical noise at the edge of a curve.
    if (dt && !this.aboveRoad && drop > gravity * dt * dt + 0.0001) {
      this.aboveRoad = true;
      this.speed = rise / dt;
      // Aim along the chord from takeoff to the current position. Its
      // grade changes at half the rate of the instantaneous velocity,
      // which keeps the nose from diving into the landing slope.
      this.slopeRate =
        (0.5 * gravity * dt * (dx * sin + dz * cos)) / (dx * dx + dz * dz);
    }
    this.gradeX = gx;
    this.gradeZ = gz;
    if (this.aboveRoad) {
      const next = Math.max(y, this.y + (this.speed - 0.5 * gravity * dt) * dt);
      const stop = this.sweep?.(this.y, next);
      if (stop !== undefined && stop > y) {
        // A roof supports the car until it drives off the edge. A hit
        // from below only cancels the ascent. Recheck support next tick.
        this.onObstacle = next < this.y;
        this.y = stop;
        this.speed = this.slopeRate = 0;
        if (this.onObstacle) this.pitch = this.roll = 0;
        return;
      }
      if (next > y) {
        this.y = next;
        this.speed -= gravity * dt;
        this.pitch = Math.atan(Math.tan(this.pitch) + this.slopeRate * dt);
        return;
      }
      // Use the surface velocity on impact, independent of how far
      // through this tick the tyres touched down.
      this.speed = roadRise / dt;
    } else {
      this.speed = dt ? (y - this.y) / dt : 0;
    }
    this.aboveRoad = false;
    this.y = y;
    this.pitch = tilt;
    this.roll = bank;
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
  projectShadow?: (clearance: number, pitch: number, roll: number) => void,
) {
  // All detail levels share four footprints in FL, FR, RL, RR order.
  const corners = wheels
    .filter((w) => w.level === wheels[0].level)
    .sort((a, b) => a.corner - b.corner)
    .map((w) => w.pivot.position);
  const base = corners[2].z - corners[0].z;
  const frontTrack = corners[1].x - corners[0].x;
  const rearTrack = corners[3].x - corners[2].x;
  const flight = new Flight();
  const floors = new Float64Array(4);
  const current = new Float64Array(4),
    previous = new Float64Array(4);
  const heave = new Spring(),
    pitch = new Spring(),
    roll = new Spring();
  let clearance = 0,
    previousClearance = 0,
    roadPitch = 0,
    roadRoll = 0,
    previousPitch = 0,
    previousRoll = 0,
    peak = 0,
    landing = 0,
    settling = 0,
    airborne = false,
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
    // The displayed body can be halfway through takeoff or touchdown.
    if (clearance || previousClearance) {
      const { x, y, z } = body.position;
      projectShadow?.(
        back ? Math.max(0, y - height(x, z)) : clearance,
        roadPitch + (previousPitch - roadPitch) * back,
        roadRoll + (previousRoll - roadRoll) * back,
      );
    }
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
      floors[i] = floor;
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
    flight.step(ready ? dt : 0, body, tilt, bank);
    // Reuse the sampled road angles for the shadow, even when the
    // airborne pose below replaces the body's pitch and roll.
    previousPitch = roadPitch;
    previousRoll = roadRoll;
    roadPitch = p;
    roadRoll = r;
    previousClearance = ready ? clearance : 0;
    clearance = flight.y - y;
    const wasAirborne = airborne;
    const supported = !flight.aboveRoad || flight.onObstacle;
    airborne = !supported;
    if (!ready) {
      previous.set(current);
      heave.reset(lift);
      pitch.reset(tilt);
      roll.reset(bank);
      lastSpeed = 0;
      ready = true;
    } else {
      // The first tyre can touch before the body reaches the support
      // plane. Load heave only when the plane arrests the vertical motion.
      if (settling > 0) settling = Math.max(0, settling - dt);
      if (supported) {
        const impact =
          (flight.speed - lastSpeed) * (flight.onObstacle ? 1 : cp * cr);
        if (peak && impact > 0) {
          // A progressive bump stop absorbs the excess energy instead of
          // exhausting all suspension travel in a single tick.
          heave.speed -= impact / (1 + impact / 3);
          settling = 0.4;
        } else heave.speed -= impact;
      }
      // Allow one small rebound after a jump, keeping the usual damping
      // on ordinary grade changes. The wheels still track their own floors.
      heave.step(
        dt,
        flight.aboveRoad ? 0 : lift,
        flight.aboveRoad ? 0 : -Math.abs(acceleration) * 0.0009,
        15,
        settling ? 0.075 : 0.055,
        settling ? 0.94 : 1.65,
      );
      const damping = settling ? 1.1 : 1.65;
      if (flight.aboveRoad) {
        pitch.step(dt, flight.pitch, 0, 17, 0.05, damping);
        roll.step(dt, flight.roll, 0, 18, 0.065, damping);
        body.position.y = flight.y;
        // Ease the axles back into the road plane near touchdown. Reuse
        // the four samples and limit extension so tyres leave the ground.
        const weight = Math.min(1, clearance / 0.18);
        const px = flight.onObstacle ? 0 : p + (pitch.value - p) * weight;
        const rz = flight.onObstacle ? 0 : r + (roll.value - r) * weight;
        body.rotation.x = px;
        body.rotation.z = rz;
        const side = Math.sin(rz) * Math.cos(px),
          along = Math.sin(px);
        const up = Math.cos(px) * Math.cos(rz);
        const droop = 0.055;
        for (let i = 0; i < 4; i++) {
          const gap =
            floors[i] - flight.y - (corners[i].x * side - corners[i].z * along);
          current[i] = flight.onObstacle ? 0 : Math.max(-droop, gap * up);
          // A shallow crest can unload the springs without losing grip.
          if (current[i] > -droop) airborne = false;
        }
      } else {
        pitch.step(dt, tilt, acceleration * 0.00155, 17, 0.05, damping);
        roll.step(dt, bank, lean, 18, 0.065, damping);
      }
      lastSpeed = flight.speed;
    }
    // Only the first returning tyre triggers a landing. Measure the fall
    // relative to the road so even an uphill jump can land hard.
    landing = 0;
    if (airborne) peak = Math.max(peak, clearance);
    else if (wasAirborne && peak > 0) {
      const drop = Math.max(0, peak - clearance);
      const closing = Math.max(0, previousClearance - clearance) / dt;
      landing = Math.min(
        1,
        0.65 * Math.sqrt(drop / 1.5) + (0.35 * closing) / 5.5,
      );
      // A low axle or corner takes the load first. Its upward reaction
      // rotates the cabin toward the four-wheel support plane.
      pitch.speed +=
        ((flight.onObstacle ? 0 : tilt) - pitch.value) * 8 * landing;
      roll.speed += ((flight.onObstacle ? 0 : bank) - roll.value) * 8 * landing;
    }
    if (supported) peak = 0;
    present(0);
  }

  function reset() {
    peak = settling = 0;
    ready = false;
    update(0, 0, 0, level);
  }
  return {
    update,
    reset,
    present,
    setSweep(sweep: VerticalSweep) {
      flight.sweep = sweep;
    },
    get clearance() {
      return clearance;
    },
    get landing() {
      return landing;
    },
    get airborne() {
      return airborne;
    },
  };
}
