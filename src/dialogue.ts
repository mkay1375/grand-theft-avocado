import { districtAt } from "./architecture";
import { playerHP, type ServiceKind } from "./health";
import type { ServicePoint } from "./servicePoints";
import { shopMix, storefronts } from "./shopMix";
import { solar } from "./solar";
import type { Point } from "./mapViewport";
import type { createSpeech } from "./speech";
import { thingsNear } from "./world";

type Actor = Point & {
  active: boolean;
  ai: boolean;
  model: string;
  v: number;
  a: number;
  panic: number;
};
type Speech = ReturnType<typeof createSpeech>;
type Listener = {
  driving: boolean;
  nearestPatrol: number;
  wanted: number;
  tracking: boolean;
  horn: boolean;
  street: string;
};

// Single lines keep their CSV IDs. A conversation is one gapless clip,
// with the numbered turns already assembled in order.
function lines(group: string, ...numbers: number[]) {
  return numbers.map((n) => group + "_" + String(n).padStart(3, "0"));
}
function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
function nearest(at: Point, actors: Actor[], range: number) {
  let result: Actor | undefined;
  for (const o of actors) {
    if (!o.active || !o.ai || o === at) continue;
    const d = distance(at, o);
    if (d < range) {
      result = o;
      range = d;
    }
  }
  return result;
}

// Check the same doors as the shop renderer, only when a conversation
// can start. The queue stays at the bakery as the player walks away.
function bakeryNear(p: Point) {
  for (const lot of thingsNear(p.x, p.z, 45)) {
    const { district, variant } = lot;
    if (
      lot.kind !== "building" ||
      lot.hp <= 0 ||
      !district ||
      variant === undefined
    )
      continue;
    let bakery: Point | undefined;
    storefronts(lot, district, variant, (x, z, a, _, slot) => {
      if (shopMix[district - 1][slot] !== "bakery") return;
      const dx = p.x - x,
        dz = p.z - z;
      if (Math.hypot(dx, dz) < 15 && dx * Math.sin(a) + dz * Math.cos(a) >= 0)
        bakery = { x, z };
    });
    if (bakery) return bakery;
  }
}

// Keep local references around their landmarks or in the relevant district.
function localLines(p: Point, street: string) {
  const near = (x: number, z: number, r: number) =>
    Math.hypot(p.x - x, p.z - z) < r;
  const district = districtAt(p.x, p.z);
  if (near(-450, -201, 550)) return ["MEET", ...lines("STREET", 1, 10, 11, 17)];
  if (near(-729, -1697, 950)) return lines("STREET", 6);
  if (near(-1749, 1535, 600)) return lines("STREET", 12);
  if (street.includes("Valiasr")) return lines("STREET", 13);
  if (district === 22) return lines("STREET", 15);
  if (district === 12) return lines("STREET", 5);
  if (district === 6) return lines("STREET", 3, 14);
  if (district === 3) return lines("STREET", 4);
  if (district === 4 || district === 8) return lines("STREET", 16);
  if (district === 2 || district === 5) return lines("STREET", 2);
  return [];
}

export function createDialogue(
  speech: Speech,
  cars: Actor[],
  people: Actor[],
  start: number,
) {
  let nextDanger = 0,
    nextShop = 0;
  let nextReaction = 0,
    nextAmbient = start + 6,
    nextScan = 0,
    nextPatrol = 0;
  let hornAt: number | undefined,
    lastRepair = -Infinity;
  let wasChasing = false,
    called = false;
  const { say } = speech;

  function react(t: number, ids: string[], origin: Point, urgent = false) {
    if (t < (urgent ? nextDanger : nextReaction)) return;
    if (say(ids, origin, urgent ? 2 : 1)) {
      if (urgent) nextDanger = t + 4;
      nextReaction = t + 5;
      nextAmbient = t + 12;
    }
  }

  function traffic(t: number, f: Actor) {
    if (t < nextReaction || Math.abs(f.v) < 3) return;
    const pedestrian = nearest(f, people, 4.2);
    if (pedestrian && pedestrian.panic <= 0) {
      const female = pedestrian.model.endsWith("-woman");
      const options = female
        ? lines("PED", 1, 3, 4, 5, 8, 12)
        : lines("PED", 2, 6, 7, 9, 11);
      if (f.v < 0) options.push(...lines("PED", 10), ...lines("STREET", 9));
      react(t, options, pedestrian);
    }
    if (f.v < 11) return;
    const car = nearest(f, cars, 6);
    if (!car) return;
    const dx = car.x - f.x,
      dz = car.z - f.z;
    const across = Math.abs(dx * Math.cos(f.a) - dz * Math.sin(f.a));
    const behind = dx * Math.sin(f.a) + dz * Math.cos(f.a);
    if (across < 2 || across > 3.8 || behind < 0 || behind > 4) return;
    const opposite = Math.cos(f.a - car.a) < -0.7;
    if (opposite || f.v > car.v + 4)
      react(
        t,
        lines("CUT", 1, 2, 3, 4, 5, 6, 7, ...(opposite ? [8] : [])),
        car,
      );
  }

  function ambient(t: number, f: Actor, driving: boolean, street: string) {
    const night = solar.night > 0.5;
    if (t < nextAmbient || speech.busy || Math.abs(f.v) > 8) return;
    nextAmbient = t + 2;
    if (night && driving && !called && t > start + 30) {
      called = say(["HOME"], undefined, 0);
      if (called) nextAmbient = t + 35;
      return;
    }
    if (!night && !driving) {
      const bakery = bakeryNear(f);
      if (bakery && say(["BREAD"], bakery, 0)) {
        nextAmbient = t + 25;
        return;
      }
    }
    const person = nearest(f, people, 15);
    const car = nearest(f, cars, 13);
    const taxi = car?.model === "SEPEHR TAXI";
    if (taxi && (!person || Math.random() < 0.5)) {
      if (say(["TAXI", ...lines("STREET", 10)], car, 0)) nextAmbient = t + 20;
      return;
    }
    if (!person || person.panic > 0) return;
    const female = person.model.endsWith("-woman");
    const options = female
      ? lines("PHONE", 1, 3, 6, 8, 9, 11, 12)
      : lines("PHONE", 2, 4, 5, 7, 10);
    const local = localLines(f, street);
    if (night) options.push(...lines("STREET", 8));
    else options.push(...lines("STREET", 7, 18));
    if (Math.abs(f.v) < 2) {
      options.push("RENT");
      if (car || driving) options.push("PARK");
    }
    if (
      (local.length && Math.random() < 0.6 && say(local, person, 0)) ||
      say(options, person, 0)
    )
      nextAmbient = t + 14 + Math.random() * 12;
  }
  return {
    reset(t: number) {
      hornAt = undefined;
      wasChasing = false;
      nextDanger = nextReaction = nextPatrol = nextScan = nextShop = 0;
      nextAmbient = t + 6;
      speech.stop();
    },
    horn(t: number) {
      hornAt = t;
    },
    crash(t: number, other: Actor, impact: number) {
      const ids =
        impact < 9
          ? lines("CRASH", 1, 2, 3, 4, 6, 8)
          : lines("CRASH", 2, 3, 4, 5, 6, 7, 9, 10, 11, 12);
      react(t, ids, other, true);
    },
    theft(t: number, car: Point) {
      react(
        t,
        lines("THEFT", 1, 2, 3, 4, 5, 6, 7, 8),
        { x: car.x, z: car.z },
        true,
      );
    },
    shot(t: number, player: Point) {
      if (t < nextDanger) return;
      const person = nearest(player, people, 22);
      if (!person) return;
      const ids = person.model.endsWith("-woman")
        ? lines("SHOT", 3, 4, 6, 8)
        : lines("SHOT", 1, 2, 5, 7);
      react(t, ids, person, true);
    },
    shop(
      t: number,
      point: ServicePoint,
      hp: number,
      wanted: number,
      short: boolean,
      radio: boolean,
    ) {
      if (t < nextShop) return;
      const { kind } = point;
      nextShop = t + 8;
      nextAmbient = t + 10;
      if (kind === "garage") {
        if (wanted) return say(lines("GARAGE", 12), point);
        if (hp >= playerHP) return;
        const options = lines("GARAGE", 1, 2, 3, 4, 6, 7, 8);
        if (hp < 65) options.push(...lines("GARAGE", 5));
        if (radio) options.push(...lines("GARAGE", 11));
        if (t - lastRepair < 60 && say(lines("GARAGE", 10), point)) return;
        say(options, point);
      } else if (kind === "pharmacy")
        say(short ? lines("PHARM", 5) : lines("PHARM", 1, 3), point);
      else say(lines("JUICE", 1, 2, 5, 8), point);
    },
    purchase(t: number, kind: ServiceKind) {
      if (kind === "garage") lastRepair = t;
      nextAmbient = t + 10;
      say(
        kind === "garage"
          ? lines("GARAGE", 9)
          : kind === "juice"
            ? lines("JUICE", 3, 4, 6, 7)
            : lines("PHARM", 2, 4),
        undefined,
        2,
      );
    },
    respawn() {
      say(lines("PHARM", 6));
    },
    update(t: number, f: Actor, state: Listener) {
      const { driving, nearestPatrol, wanted, tracking, horn, street } = state;
      if (t < nextScan) return;
      nextScan = t + 0.1;
      if (hornAt !== undefined && (!horn || t - hornAt >= 0.45)) {
        const held = t - hornAt >= 0.45;
        hornAt = undefined;
        if (driving) {
          const car = nearest(f, cars, 30);
          const person = nearest(f, people, 16);
          if (car) {
            const ids = held
              ? lines("HORN", 3, 5, 8, 9)
              : lines("HORN", 1, 2, 4, 7, 8, 9);
            if (solar.sun.x > 0.65 && solar.day > 0.5)
              ids.push(...lines("HORN", 6));
            react(t, ids, car);
          } else if (person)
            react(
              t,
              person.model.endsWith("-woman")
                ? lines("HORN", 10)
                : lines("HORN", 3),
              person,
            );
        }
      }
      if (driving) traffic(t, f);
      const chasing = wanted > 0 && (tracking || nearestPatrol < 50);
      if (chasing) {
        if (t >= nextPatrol && !speech.busy) {
          const ids =
            driving && nearestPatrol < 32
              ? lines("POLICE", 1, 2, 3)
              : lines("POLICE", 6, 10);
          if (driving) ids.push(...lines("POLICE", 4));
          if (wanted >= 2) ids.push(...lines("POLICE", 7));
          if (
            driving &&
            street === "Shariati Street" &&
            f.v * Math.cos(f.a) > 3
          )
            ids.push(...lines("POLICE", 5));
          say(ids);
          nextPatrol = t + 9;
        }
      } else if (wasChasing) say(lines("POLICE", 8, 9));
      else if (!wanted && hornAt === undefined) ambient(t, f, driving, street);
      wasChasing = chasing;
    },
  };
}
