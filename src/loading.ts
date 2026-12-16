// Report completed work. Download sizes vary with compression and cache
// hits, so the percentage weights startup phases rather than network bytes.
export function progress(value: number, stage: string) {
  const bar = document.getElementById(
    "load-progress",
  ) as HTMLProgressElement | null;
  if (!bar) return; // A parallel task may already have failed.
  bar.value = value;
  document.getElementById("load-percent")!.textContent = value + "%";
  const label = document.getElementById("load-stage")!;
  if (label.textContent !== stage) label.textContent = stage;
}

export function phase(
  stage: string,
  start: number,
  end: number,
  count: number,
) {
  progress(start, stage);
  let done = 0;
  return () =>
    progress(start + Math.round(((end - start) * ++done) / count), stage);
}
