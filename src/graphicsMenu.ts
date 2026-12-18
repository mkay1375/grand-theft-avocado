import {
  quality,
  showFps,
  setShowFps,
  restartWithQuality,
  type Quality,
} from "./graphics";

const hints = {
  auto: "Adapts resolution and scenery detail to your frame rate.",
  low: "Shorter view distance and simpler shadows for slower devices.",
  medium: "Sun shadows, lighter textures and a 300 m view distance.",
  high: "Longer views, sharper textures and reflections in car windows.",
};

const options = document.querySelectorAll<HTMLInputElement>("#quality input");
const hint = document.getElementById("quality-info")!;
const restart = document.getElementById("restart")!;
document.getElementById("current-quality")!.textContent = quality;

function select(value: Quality) {
  for (const option of options) option.checked = option.value === value;
  hint.textContent = hints[value];
  restart.hidden = value === quality;
  document.getElementById("apply-graphics")!.onclick = () =>
    restartWithQuality(value);
}
for (const option of options)
  option.onchange = () => select(option.value as Quality);
select(quality);
document
  .getElementById("menu")!
  .addEventListener("close", () => select(quality));

const toggle = document.querySelector<HTMLInputElement>("#show-fps")!;
const fps = document.getElementById("fps")!;
toggle.checked = showFps;
fps.hidden = !showFps;
toggle.onchange = () => {
  setShowFps(toggle.checked);
  fps.hidden = !toggle.checked;
};

const low = document.getElementById("load-low")!;
low.hidden = quality === "low";
low.onclick = () => restartWithQuality("low");
