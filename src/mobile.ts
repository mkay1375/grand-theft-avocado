interface Actions {
  pause(): void;
  interact(): void;
  swap(): void;
  honk(): void;
  fire(): void;
  look(dx: number, dy: number): void;
  audio(): void;
}

export function touchControls(actions: Actions) {
  const el = (id: string) => document.getElementById(id)!;
  const panel = el("touch");
  const stick = el("stick");
  const knob = stick.querySelector("i")!;
  const held = new Map<string, number>();
  const input = {
    x: 0,
    y: 0,
    held: (id: string) => held.has(id),
    clear,
    release,
    setDriving(driving: boolean, flip = false) {
      clear();
      panel.classList.toggle("walking", !driving);
      el("interact").textContent = flip ? "Flip" : driving ? "Exit" : "Enter";
    },
  };
  if (navigator.maxTouchPoints || matchMedia("(any-pointer: coarse)").matches)
    document.documentElement.classList.add("touch");

  function release(id: string) {
    held.delete(id);
    el(id).classList.remove("held");
    if (id === "stick") {
      input.x = input.y = 0;
      knob.style.transform = "";
    }
  }
  function clear() {
    for (const id of held.keys()) release(id);
  }

  function moveStick(e: PointerEvent) {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = (e.clientX - rect.left) / radius - 1;
    const dy = panel.classList.contains("walking")
      ? (e.clientY - rect.top) / radius - 1
      : 0;
    const distance = Math.hypot(dx, dy);
    // Small dead zone, then reach full deflection before the thumb hits the rim.
    const scale =
      Math.min(1, Math.max(0, (distance - 0.1) / 0.65)) / (distance || 1);
    input.x = dx * scale;
    input.y = dy * scale;
    knob.style.transform = `translate(${input.x * radius * 0.56}px, ${input.y * radius * 0.56}px)`;
  }

  panel.oncontextmenu = (e) => e.preventDefault();
  panel.onpointerdown = actions.audio;
  for (const id of ["pause", "interact", "swap"] as const) {
    // A second finger can tap these while the first is holding the stick.
    // Mobile browsers often omit the synthetic click in that case.
    el(id).onpointerdown = actions[id];
    el(id).onclick = (e) => {
      if (e.detail === 0) actions[id]();
    };
  }

  // Each finger owns its control until it lifts, even outside the button.
  for (const id of [
    "stick",
    "gas",
    "brake",
    "handbrake",
    "nitro",
    "horn",
    "fire",
  ]) {
    const target = el(id);
    let x = 0,
      y = 0;
    target.onpointerdown = (e) => {
      if (held.has(id)) return;
      target.setPointerCapture(e.pointerId);
      held.set(id, e.pointerId);
      target.classList.add("held");
      if (id === "stick") moveStick(e);
      if (id === "horn") actions.honk();
      if (id === "fire") {
        x = e.clientX;
        y = e.clientY;
        actions.fire();
      }
    };
    target.onpointermove = (e) => {
      if (held.get(id) !== e.pointerId) return;
      if (id === "stick") moveStick(e);
      if (id === "fire") {
        actions.look(e.clientX - x, e.clientY - y);
        x = e.clientX;
        y = e.clientY;
      }
    };
    target.onpointerup =
      target.onpointercancel =
      target.onlostpointercapture =
        (e) => {
          if (held.get(id) === e.pointerId) release(id);
        };
  }
  return input;
}
