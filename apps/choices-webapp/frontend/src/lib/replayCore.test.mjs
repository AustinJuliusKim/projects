import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STALE_MS,
  isStaleCompletion,
  prefillChoices,
  usualSuspects,
  applyChip,
  rematchSource,
  hubDismissKey,
} from "./replayCore.mjs";

test("staleness: fresh, boundary, old, and missing completedAt", () => {
  const now = 1_000_000_000;
  assert.equal(isStaleCompletion(now - 60_000, now), false);
  assert.equal(isStaleCompletion(now - STALE_MS, now), false); // exactly 3h is not > 3h
  assert.equal(isStaleCompletion(now - STALE_MS - 1, now), true);
  for (const bad of [undefined, null, NaN, "123"]) {
    assert.equal(isStaleCompletion(bad, now), true);
  }
});

test("prefill drops the winner and appends one empty slot", () => {
  const { choices, emptyIndex } = prefillChoices(["A", "B", "C", "D"], 1);
  assert.deepEqual(choices, ["A", "C", "D", ""]);
  assert.equal(emptyIndex, 3);
});

test("prefill keeps the last game's count and caps at 8", () => {
  assert.equal(prefillChoices(["a", "b", "c"], 0).choices.length, 3);
  const eight = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const r = prefillChoices(eight, 7);
  assert.equal(r.choices.length, 8);
  assert.equal(r.choices.at(-1), "");
});

const entries = [
  { label: "Thai", entryCount: 5, winCount: 2, lastAt: 1000 },
  { label: "Pho", entryCount: 1, winCount: 0, lastAt: 1000 },
  { label: "  thai ", entryCount: 1, winCount: 0, lastAt: 1000 }, // dupe of Thai
  { label: "BBQ", entryCount: 9, winCount: 4, lastAt: 1000 },
  { label: "Deli", entryCount: 2, winCount: 1, lastAt: 1000 },
];

test("chips rank by score, dedupe, and exclude labels already in the form", () => {
  const chips = usualSuspects(entries, ["pho", ""], { now: 1000 });
  assert.deepEqual(chips.map((c) => c.label), ["BBQ", "Thai", "Deli"]);
});

test("chips are capped and empty history yields none", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ label: `L${i}`, entryCount: i, winCount: 0, lastAt: 1000 }));
  assert.equal(usualSuspects(many, [], { now: 1000 }).length, 6);
  assert.deepEqual(usualSuspects([], ["x"]), []);
  assert.deepEqual(usualSuspects(undefined, []), []);
});

test("applyChip fills the first empty slot, else appends, else no-ops", () => {
  assert.deepEqual(applyChip(["A", "", "C", ""], "X"), ["A", "X", "C", ""]);
  assert.deepEqual(applyChip(["A", "B", "C"], "X"), ["A", "B", "C", "X"]);
  const full = ["1", "2", "3", "4", "5", "6", "7", "8"];
  assert.deepEqual(applyChip(full, "X"), full);
});

test("rematchSource: fill4 wins, then repeat, else undefined", () => {
  assert.equal(rematchSource({ filled: true, seeded: true }), "fill4");
  assert.equal(rematchSource({ filled: false, seeded: true }), "repeat");
  assert.equal(rematchSource({ filled: false, seeded: false }), undefined);
});

test("hubDismissKey is scoped per pairing and game number", () => {
  assert.notEqual(hubDismissKey("p1", 1), hubDismissKey("p1", 2));
  assert.notEqual(hubDismissKey("p1", 1), hubDismissKey("p2", 1));
});
