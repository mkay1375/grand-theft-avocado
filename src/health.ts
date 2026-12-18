export const playerHP = 200;
export const npcHP = 100;
export const repairSpeed = 0.6;
const shakeHP = playerHP * 0.3;

// One checkpoint pays for both supplies. Two cover a full repair.
const shakePrice = 400_000;
const kitPrice = 600_000;
export const respawnPrice = 500_000;
export const checkpointReward = shakePrice + kitPrice;
export const fullRepair = 2 * checkpointReward;
const repairStep = 10_000;

// Change the car's capacity without changing its condition. Repeated
// entrances and exits must preserve even fractional collision damage.
export function transferHP(hp: number, entering: boolean) {
  return hp * (entering ? playerHP / npcHP : npcHP / playerHP);
}

export function regenerate(hp: number, safeSeconds: number, dt: number) {
  const limit = playerHP * 0.3;
  if (hp <= 0 || hp >= limit || safeSeconds <= 10) return hp;
  const seconds = Math.min(dt, safeSeconds - 10);
  return Math.min(limit, hp + playerHP * 0.05 * seconds);
}

export function useKit(hp: number) {
  return hp <= 0 ? hp : Math.min(playerHP, hp + playerHP * 0.5);
}

export function recoveryFee(
  cash: number,
  playerHealth: number,
  vehicleHealth: number,
) {
  if (playerHealth >= playerHP && vehicleHealth >= playerHP) return 0;
  // Recovery is also the escape hatch for a stuck car.
  return Math.max(0, Math.min(fullRepair, cash));
}

export function tomans(amount: number) {
  return amount.toLocaleString("en-US") + " Toman";
}

export type ServiceKind = "juice" | "pharmacy" | "garage";
type State = {
  hp: number;
  carHP: number;
  cash: number;
  kit: boolean;
  wanted: number;
  speed: number;
};

export function offer(kind: ServiceKind, state: State) {
  const { hp, carHP, cash, kit, wanted, speed } = state;
  let label: string, price: number;
  let hint = "",
    reason = "";
  switch (kind) {
    case "juice":
      label = "Avocado shake";
      price = shakePrice;
      hint = "+30% · ";
      if (hp >= playerHP) reason = "Full health";
      break;
    case "pharmacy":
      label = "First aid kit";
      price = kitPrice;
      hint = "+50% · ";
      if (kit) reason = "Already carrying one";
      break;
    case "garage":
      label = "Repair car";
      // Round up so even a fractional dent has a nonzero quote.
      const missing = playerHP - Math.max(0, Math.min(playerHP, carHP));
      price =
        Math.ceil((missing * fullRepair) / playerHP / repairStep) * repairStep;
      if (carHP <= 0) reason = "Wrecked";
      else if (carHP >= playerHP) reason = "No damage";
      else if (wanted > 0) reason = "Lose the police";
      else if (Math.abs(speed) > repairSpeed) reason = "Stop the car";
      break;
  }
  if (hp <= 0) reason = "Down";
  if (!reason && cash < price) reason = "Need " + tomans(price);
  return {
    kind,
    label,
    price,
    disabled: !!reason,
    detail: reason || hint + tomans(price),
  };
}

// Recheck the live state, including at the end of a timed repair.
export function purchase(kind: ServiceKind, state: State) {
  const { price, disabled } = offer(kind, state);
  if (disabled) return;
  return {
    hp: kind === "juice" ? Math.min(playerHP, state.hp + shakeHP) : state.hp,
    carHP: kind === "garage" ? playerHP : state.carHP,
    cash: state.cash - price,
    kit: kind === "pharmacy" || state.kit,
  };
}
