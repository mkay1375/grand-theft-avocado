import "./radioDial.css";

// Clockwise from noon, followed by the power switch in the hub.
const symbols = [
  "M9 17V5l11-2v12M9 9l11-2m-11 10a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0m11-2a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0",
  "M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14M8 8a6 6 0 0 0 0 8m8 0a6 6 0 0 0 0-8m-2 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0m-2 2v7",
  "M14 2 4 14h7l-1 8 10-12h-7z",
  "M4 21h16M9 21l1-9-3-3 1-2h8l1 2-3 3 1 9m-5-9h4m-2-5V2",
  "M3 4q9 3 18 0v6q0 8-9 12-9-4-9-12ZM7 11q1.5-2 3 0m4 0q1.5-2 3 0m-8 4q3 3 6 0",
  "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7l5 4-2 5H9l-2-5zM12 7V2m5 9 4.5-2M15 16l3 4m-9-4-3 4m1-9L2.5 9",
  "M2 19 10 5l5 9 3-4 4 9ZM7 11l2 1 2-2 2 1m5-7v1",
  "M12 7Q8 4 2 5v13q6-1 10 2 4-3 10-2V5q-6-1-10 2Zm0 0v13",
  "M12 2v10M6 6a9 9 0 1 0 12 0",
];
const labels = {
  off: "Radio",
  connecting: "Tuning",
  live: "Live",
  unavailable: "Offline",
  muted: "Muted",
};

// A second finger can tap controls while the first holds Gas. Touch
// browsers often omit the synthetic click, so handle the release directly.
function onTap(button: HTMLElement, action: () => void) {
  button.onpointerup = (e) => {
    if (e.button === 0) action();
  };
  button.onclick = (e) => {
    if (e.detail === 0) action();
  };
}

export function createRadioDial(
  stations: readonly string[],
  select: (index: number) => void,
  unlock: () => void,
) {
  const toggle = document.querySelector<HTMLButtonElement>("#radio-toggle")!;
  const wheel = document.querySelector<HTMLDialogElement>("#radio-wheel")!;
  const band = document.getElementById("radio-band")!;
  const close = document.getElementById("radio-close")!;
  let current = -1;
  let hold: number | undefined;

  function cancel() {
    clearTimeout(hold);
    hold = undefined;
    wheel.close();
  }
  function choose(index: number) {
    cancel();
    unlock();
    select(index);
  }

  const buttons = [...stations, "خاموش"].map((name, i) => {
    const button = document.createElement("button");
    const index = i === stations.length ? -1 : i;
    button.dataset.station = String(index);
    button.style.setProperty("--angle", (i / stations.length) * 360 + "deg");
    button.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[i]}"/></svg></span>`;
    button.firstElementChild!.append(name);
    button.onpointermove = (e) => {
      if (e.pointerType === "mouse") button.focus();
    };
    onTap(button, () => choose(index));
    band.append(button);
    return button;
  });

  function open() {
    wheel.showModal();
    buttons.at(current)!.focus();
  }
  function confirm() {
    const target = buttons.find((b) => b === document.activeElement);
    if (target) target.click();
    else cancel();
  }
  onTap(close, cancel);
  wheel.oncancel = cancel;
  wheel.onpointerup = (e) => {
    if (e.target === wheel) cancel();
  };
  onTap(toggle, () => {
    unlock();
    open();
  });
  toggle.onkeydown = (e) => {
    // Space always remains the handbrake when the wheel is closed.
    if (e.code === "Space") e.preventDefault();
  };

  return {
    cancel,
    get open() {
      return wheel.open;
    },
    setDriving(driving: boolean) {
      toggle.hidden = !driving;
      if (!driving) cancel();
    },
    show(index: number, status: keyof typeof labels) {
      current = index;
      toggle.dataset.station = String(index);
      toggle.dataset.status = status;
      toggle.querySelector("b")!.textContent = stations[index] ?? "";
      toggle.querySelector("small")!.textContent = labels[status];
      toggle.setAttribute(
        "aria-label",
        index < 0
          ? "Radio off"
          : `Radio ${stations[index]} · ${labels[status]}`,
      );
      for (const button of buttons)
        button.setAttribute(
          "aria-pressed",
          String(button === buttons.at(index)),
        );
    },
    down() {
      if (wheel.open || hold !== undefined) return;
      hold = window.setTimeout(open, 300);
    },
    up() {
      if (hold === undefined) return;
      if (wheel.open) confirm();
      else choose(current + 1 === stations.length ? -1 : current + 1);
    },
    key(e: KeyboardEvent) {
      if (!wheel.open) return false;
      const prev = e.code === "ArrowLeft" || e.code === "ArrowUp";
      if (prev || e.code === "ArrowRight" || e.code === "ArrowDown") {
        const pos = buttons.findIndex((b) => b === document.activeElement);
        buttons[
          (pos + (prev ? -1 : 1) + buttons.length) % buttons.length
        ].focus();
      } else if (e.code === "Escape") cancel();
      else if (e.code === "Enter" || e.code === "Space") confirm();
      else return false;
      e.preventDefault();
      return true;
    },
  };
}
