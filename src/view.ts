const key = "avocado.cameraDistance";
const presets = [
  { walk: 1.45, drive: 5.5, height: 2.4 },
  { walk: 2.05, drive: 6.96, height: 2.73 },
  { walk: 3.6, drive: 9.5, height: 3.3 },
];

export function viewControls(
  canvas: HTMLCanvasElement,
  resume: () => void,
  message: (text: string) => void,
) {
  const options =
    document.querySelectorAll<HTMLInputElement>("#distance input");
  let current = 1;
  try {
    const saved = localStorage.getItem(key);
    options.forEach((option, i) => {
      if (option.value === saved) current = i;
    });
  } catch {
    // Keep the session controls available when storage is disabled.
  }
  options[current].checked = true;
  function select(index: number) {
    current = index;
    const option = options[index];
    option.checked = true;
    try {
      localStorage.setItem(key, option.value);
    } catch {
      // Session only.
    }
  }
  options.forEach((option, i) => {
    option.onchange = () => select(i);
  });

  const button = document.querySelector<HTMLButtonElement>("#fullscreen")!;
  const root = document.documentElement;
  const fullscreen = () => document.fullscreenElement === root;
  const playing = () => fullscreen() && !document.querySelector("dialog[open]");

  // Both the pause map and radio dial need a real cursor. Recheck on
  // acquisition too, since the browser may finish locking after a dialog opens.
  function releaseMouse() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  async function syncMouse() {
    if (!playing()) return releaseMouse();
    if (
      document.pointerLockElement ||
      !matchMedia("(any-pointer: fine)").matches
    )
      return;
    try {
      await canvas.requestPointerLock?.();
    } catch {
      // Mouse movement over the canvas still works if lock is denied.
    }
  }
  const dialogs = new MutationObserver(syncMouse);
  for (const dialog of document.querySelectorAll("dialog"))
    dialogs.observe(dialog, { attributeFilter: ["open"] });
  document.addEventListener("pointerlockchange", () => {
    if (!playing()) releaseMouse();
  });
  document.addEventListener("fullscreenchange", () => {
    button.setAttribute("aria-pressed", String(fullscreen()));
    button.querySelector("span")!.textContent = fullscreen()
      ? "Exit full screen"
      : "Full screen";
    void syncMouse();
  });
  button.hidden = !document.fullscreenEnabled;
  async function toggleFullscreen() {
    if (button.hidden) return;
    try {
      if (fullscreen()) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      message("Full screen unavailable");
    }
  }
  button.onclick = () => {
    if (!fullscreen()) resume();
    void toggleFullscreen();
  };
  return {
    fullscreen,
    toggleFullscreen,
    get distance() {
      return presets[current];
    },
    cycle() {
      select((current + 1) % options.length);
      message("Camera · " + options[current].parentElement!.textContent);
    },
  };
}
