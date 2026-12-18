// A symmetric 1:2:3:2:1 filter preserves planes exactly. Limit the correction
// to 30 cm even if the far end of the filter crosses a very steep bank.
function rounded(a: number, b: number, c: number, d: number, e: number) {
  const bend = (a + 2 * b - 6 * c + 2 * d + e) / 9;
  return c + 0.3 * Math.tanh(bend / 0.3);
}

// Smooth the eye and the framing point separately along the camera boom.
// Reuse the central samples and the result every frame. No time history
// means no lag on sustained climbs, manual camera turns or fast travel.
export class RideCamera {
  eye = 0;
  target = 0;

  sample(
    height: (x: number, z: number) => number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
  ) {
    // Filter the road independently of flight so a jump doesn't look
    // like a spike in the terrain. Raise the eye partway with the car.
    const floor = height(x, z);
    const rise = Math.max(0, y - floor);
    const mid = height(x + dx / 2, z + dz / 2);
    const rear = height(x + dx, z + dz);
    this.target =
      rounded(
        height(x - dx, z - dz),
        height(x - dx / 2, z - dz / 2),
        floor,
        mid,
        rear,
      ) + rise;
    this.eye =
      rounded(
        floor,
        mid,
        rear,
        height(x + 1.5 * dx, z + 1.5 * dz),
        height(x + 2 * dx, z + 2 * dz),
      ) +
      0.65 * rise;
  }
}
