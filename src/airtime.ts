// One segment per tenth of a second. Ignore small bumps, then count
// from takeoff. Cap each jump at three seconds.
const minimum = 3;
const limit = 30;
const perTenth = 20_000;

export class Airtime {
  private seconds = 0;
  private receipt = 0;

  get tenths() {
    // A 60 Hz step can sum to just under an exact tenth.
    return Math.floor(this.seconds * 10 + 1e-8);
  }

  get amount() {
    return this.tenths < minimum ? 0 : this.tenths * perTenth;
  }

  get landed() {
    return this.receipt > 0;
  }

  // Fill ten segments each second, holding the last row at the cap.
  get fill() {
    return this.tenths === limit ? 1 : (this.seconds + 1e-9) % 1;
  }

  reset() {
    this.seconds = this.receipt = 0;
  }

  // Called once per physics step for the player's car. Only the first
  // grounded tick can return a payout, even if several ticks run per frame.
  step(dt: number, airborne: boolean) {
    if (airborne) {
      if (this.landed) this.reset();
      this.seconds = Math.min(limit / 10, this.seconds + dt);
    } else if (this.landed) {
      this.receipt -= dt;
      if (this.receipt <= 0) this.reset();
    } else if (this.seconds) {
      const payout = this.amount;
      if (payout) this.receipt = 1.25;
      else this.reset();
      return payout;
    }
    return 0;
  }
}
