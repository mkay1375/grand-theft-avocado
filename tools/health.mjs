import assert from "node:assert/strict";
import {
  npcHP,
  playerHP,
  transferHP,
  regenerate,
  recoveryFee,
  useKit,
  offer,
  purchase,
} from "../src/health.ts";

assert.equal(playerHP, 200);
assert.equal(npcHP, 100);
assert.equal(transferHP(npcHP, true), playerHP);
assert.equal(transferHP(75, true), 150);
for (const hp of [0, 0.1, 41.23, npcHP]) {
  assert.equal(transferHP(transferHP(hp, true), false), hp);
}

assert.equal(regenerate(0, 90, 1), 0);
assert.equal(regenerate(20, 10, 1), 20);
assert.equal(regenerate(20, 10.5, 1), 25);
assert.equal(regenerate(20, 15, 1), 30);
assert.equal(regenerate(55, 20, 1), 60);
assert.equal(regenerate(80, 20, 1), 80);
assert.equal(useKit(0), 0);
assert.equal(useKit(25), 125);
assert.equal(useKit(175), playerHP);

assert.equal(recoveryFee(3_000_000, 200, 200), 0);
assert.equal(recoveryFee(3_000_000, 200, 180), 2_000_000);
assert.equal(recoveryFee(500_000, 90, 200), 500_000);
assert.equal(recoveryFee(0, 0, 0), 0);

const state = Object.freeze({
  hp: 100,
  carHP: 110,
  cash: 2_000_000,
  kit: false,
  wanted: 0,
  speed: 0,
});
function blocked(kind, changes) {
  const request = { ...state, ...changes };
  assert(offer(kind, request).disabled);
  assert.equal(purchase(kind, request), undefined);
}
for (const kind of ["juice", "pharmacy", "garage"]) {
  blocked(kind, { hp: 0 });
  blocked(kind, { cash: offer(kind, state).price - 1 });
}
assert.equal(offer("juice", state).detail, "+30% · 400,000 Toman");
assert.equal(
  offer("pharmacy", { ...state, cash: 0 }).detail,
  "Need 600,000 Toman",
);
assert.deepEqual(purchase("juice", state), {
  hp: 160,
  carHP: 110,
  cash: 1_600_000,
  kit: false,
});
assert.equal(purchase("juice", { ...state, hp: 199 }).hp, playerHP);
blocked("juice", { hp: playerHP });

assert.deepEqual(purchase("pharmacy", { ...state, hp: playerHP }), {
  hp: playerHP,
  carHP: 110,
  cash: 1_400_000,
  kit: true,
});
blocked("pharmacy", { kit: true });

assert.deepEqual(purchase("garage", { ...state, kit: true }), {
  hp: 100,
  carHP: playerHP,
  cash: 1_100_000,
  kit: true,
});
// Round small dents up to 10,000 tomans without increasing exact quotes.
assert.equal(offer("garage", { ...state, carHP: 198 }).price, 20_000);
assert.equal(offer("garage", { ...state, carHP: 199.9 }).price, 10_000);
assert.equal(offer("garage", { ...state, carHP: 0.01 }).price, 2_000_000);
blocked("garage", { carHP: 0 });
blocked("garage", { carHP: playerHP });
blocked("garage", { wanted: 0.01 });
blocked("garage", { speed: -1 });
blocked("garage", { speed: 1 });
console.log("Player health, recovery, shop purchases and repair quotes passed");
