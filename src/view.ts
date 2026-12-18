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
  const fine = matchMedia("(any-pointer: fine)");
  const dragHint = "Mouse lock unavailable · Right-drag to look";
  let entering = false;
  const playing = () =>
    (entering || fullscreen()) && !document.querySelector("dialog[open]");
  let mouse: "idle" | "requesting" | "click" | "retrying" = "idle";

  // Both the pause map and radio dial need a real cursor. Recheck on
  // acquisition too, since the browser may finish locking after a dialog opens.
  function releaseMouse() {
    mouse = "idle";
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  function lockFailed() {
    if (mouse === "requesting") mouse = "click";
    else if (mouse === "retrying") {
      // A blocked browser must still allow ordinary dragging and firing.
      mouse = "idle";
      message(dragHint);
    }
  }
  function lockMouse() {
    mouse = mouse === "click" ? "retrying" : "requesting";
    try {
      // Some browsers only report the result via pointerlockchange/error.
      canvas.requestPointerLock()?.catch(lockFailed);
    } catch {
      lockFailed();
    }
  }
  function syncMouse() {
    if (!playing()) return releaseMouse();
    if (mouse !== "idle" || document.pointerLockElement || !fine.matches)
      return;
    if (typeof canvas.requestPointerLock === "function") lockMouse();
    else message(dragHint);
  }
  const dialogs = new MutationObserver(syncMouse);
  for (const dialog of document.querySelectorAll("dialog"))
    dialogs.observe(dialog, { attributeFilter: ["open"] });
  document.addEventListener("pointerlockerror", lockFailed);
  document.addEventListener("pointerlockchange", () => {
    if (!playing()) return releaseMouse();
    mouse = document.pointerLockElement ? "idle" : "click";
  });
  document.addEventListener("fullscreenchange", () => {
    button.setAttribute("aria-pressed", String(fullscreen()));
    button.querySelector("span")!.textContent = fullscreen()
      ? "Exit full screen"
      : "Full screen";
    syncMouse();
  });
  button.hidden = !document.fullscreenEnabled;
  async function toggleFullscreen() {
    if (button.hidden || entering) return;
    try {
      if (fullscreen()) await document.exitFullscreen();
      else {
        // Fullscreen consumes the key/click activation needed by pointer lock.
        entering = true;
        syncMouse();
        await root.requestFullscreen();
      }
    } catch {
      message("Full screen unavailable");
    } finally {
      entering = false;
      if (!fullscreen()) releaseMouse();
    }
  }
  button.onclick = () => {
    if (!fullscreen()) resume();
    void toggleFullscreen();
  };
  return {
    fullscreen,
    toggleFullscreen,
    get mouseHint() {
      return mouse === "click" ? "Click to lock mouse" : "";
    },
    captureMouse() {
      if (mouse === "idle" || document.pointerLockElement || !playing())
        return false;
      if (mouse === "click") lockMouse();
      return true;
    },
    get distance() {
      return presets[current];
    },
    cycle() {
      select((current + 1) % options.length);
      message("Camera · " + options[current].parentElement!.textContent);
    },
  };
}
