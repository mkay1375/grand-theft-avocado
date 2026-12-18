// Trackpads usually report CSS pixels. Some wheels report lines or pages.
export function wheelPixels(e: WheelEvent, canvas: HTMLCanvasElement) {
  const mode = e.deltaMode;
  const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
  const page = mode === WheelEvent.DOM_DELTA_PAGE;
  return {
    dx: e.deltaX * (page ? canvas.clientWidth : unit),
    dy: e.deltaY * (page ? canvas.clientHeight : unit),
  };
}
