import type { ServiceKind } from "./health";

type ServiceState = {
  offer?: {
    kind: ServiceKind;
    label: string;
    detail: string;
    disabled: boolean;
  };
  kit: boolean;
  canUseKit: boolean;
  repair?: number;
};

export function serviceHud(onService: () => void, onKit: () => void) {
  function action(id: string, run: () => void) {
    const button = document.getElementById(id) as HTMLButtonElement;
    // A second finger can activate the button while the stick is held.
    button.onpointerdown = (event) => {
      if (event.button !== 0 || button.disabled) return;
      event.preventDefault();
      run();
    };
    button.onclick = (event) => {
      if (event.detail === 0) run();
    };
    return button;
  }
  const service = action("service", onService);
  const useKit = action("use-kit", onKit);
  const label = service.querySelector("strong")!;
  const detail = service.querySelector("small")!;

  return ({ offer, kit, canUseKit, repair }: ServiceState) => {
    if (useKit.hidden === kit) useKit.hidden = !kit;
    if (useKit.disabled === canUseKit) useKit.disabled = !canUseKit;
    if (repair !== undefined) {
      const percent = Math.floor(repair * 100) + "%";
      service.style.setProperty("--progress", percent);
      offer = {
        kind: "garage",
        label: "Repairing",
        detail: percent,
        disabled: true,
      };
    } else if (service.style.getPropertyValue("--progress")) {
      service.style.removeProperty("--progress");
    }
    if (service.hidden !== !offer) service.hidden = !offer;
    if (!offer) return;
    if (service.dataset.kind !== offer.kind) service.dataset.kind = offer.kind;
    if (service.disabled !== offer.disabled) service.disabled = offer.disabled;
    if (label.textContent !== offer.label) label.textContent = offer.label;
    if (detail.textContent !== offer.detail) detail.textContent = offer.detail;
  };
}
