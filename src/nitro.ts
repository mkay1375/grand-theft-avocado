const capacity = 5; // seconds at full thrust
const recharge = capacity / 20;
export const speedLimit = 52;

type Vehicle = {
  x: number;
  z: number;
  a: number;
  v: number;
  body?: { position: { y: number } };
  active: boolean;
  ai: boolean;
  suspension?: { airborne: boolean };
  rollover?: { active: boolean };
};

// One tank follows the player between cars. All timers use simulation time.
export class Nitro {
  private remaining = capacity;
  private empty = false;
  private passing = new Set<Vehicle>();
  active = false;

  get fraction() {
    return this.remaining / capacity;
  }

  stop() {
    this.active = this.empty = false;
    this.passing.clear();
  }

  step(dt: number, held: boolean, accelerating: boolean, drifting = false) {
    // Don't stutter between empty and a single tick of charge while held.
    if (!held) this.empty = false;
    this.active = held && accelerating && !this.empty && this.remaining > 0;
    if (this.active) {
      this.remaining -= dt;
      if (this.remaining < 1e-8) {
        this.remaining = 0;
        this.empty = true;
      }
    } else {
      this.remaining = Math.min(
        capacity,
        this.remaining + dt * recharge * (drifting ? 4 : 1),
      );
    }
    return this.active;
  }

  // Prove a clean overtake, from behind the other car to clear of its
  // front bumper. Both collision boxes are 2 m wide and 4.5 m long.
  passes(driver: Vehicle, traffic: Vehicle[]) {
    if (
      driver.v < 12 ||
      driver.suspension?.airborne ||
      driver.rollover?.active ||
      this.remaining >= capacity
    ) {
      this.passing.clear();
      return;
    }
    const sin = Math.sin(driver.a),
      cos = Math.cos(driver.a);
    for (const car of traffic) {
      const dx = car.x - driver.x,
        dz = car.z - driver.z;
      const ahead = -dx * sin - dz * cos;
      const gap = Math.abs(dx * cos - dz * sin) - 2;
      if (
        car === driver ||
        (driver.body &&
          car.body &&
          Math.abs(driver.body.position.y - car.body.position.y) > 2.5) ||
        !car.active ||
        !car.ai ||
        car.suspension?.airborne ||
        car.rollover?.active ||
        car.v < 2 ||
        driver.v - car.v < 2 ||
        Math.cos(car.a - driver.a) < 0.94 ||
        Math.abs(ahead) > 10 ||
        gap <= 0 ||
        gap > 1.5
      ) {
        this.passing.delete(car);
      } else if (ahead > 4.5) {
        this.passing.add(car);
      } else if (ahead < -4.5 && this.passing.delete(car)) {
        this.remaining = Math.min(capacity, this.remaining + 0.5);
      }
    }
  }

  collision() {
    this.passing.clear();
  }
}
