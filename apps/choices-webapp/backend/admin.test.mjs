import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateActive, aggregateTraction, isAdmin } from "./admin.mjs";

// A PAIR# item projected to what scanActivePairings returns.
function pair({ status = "active", turn = "A", choices = [], userA = null, userB = null } = {}) {
  return { pk: "PAIR#x", game: { status, turn, choices }, userA, userB };
}

test("isAdmin: allowlist match on sub", () => {
  assert.equal(isAdmin("s1", "s1,s2"), true);
  assert.equal(isAdmin("s2", " s1 , s2 "), true); // tolerates whitespace
  assert.equal(isAdmin("s3", "s1,s2"), false);
});

test("isAdmin: empty env or missing sub denies", () => {
  assert.equal(isAdmin("s1", ""), false);
  assert.equal(isAdmin("s1", undefined), false);
  assert.equal(isAdmin(null, "s1"), false);
  assert.equal(isAdmin(undefined, "s1"), false);
});

test("aggregateActive: empty input → zeros", () => {
  const a = aggregateActive([]);
  assert.equal(a.gamesInProgress, 0);
  assert.equal(a.recentPairings, 0);
  assert.equal(a.distinctActiveUsers, 0);
  assert.deepEqual(a.activeByTurn, { A: 0, B: 0, done: 0 });
  assert.deepEqual(a.topChoicesInPlay, []);
});

test("aggregateActive: only active games count as in-progress; all pairings counted", () => {
  const a = aggregateActive([
    pair({ status: "active", turn: "A" }),
    pair({ status: "complete", turn: "done" }),
    pair({ status: "active", turn: "B" }),
  ]);
  assert.equal(a.gamesInProgress, 2);
  assert.equal(a.recentPairings, 3);
  assert.deepEqual(a.activeByTurn, { A: 1, B: 1, done: 0 });
});

test("aggregateActive: turn 'done' bucketed; unknown turn falls to done", () => {
  const a = aggregateActive([
    pair({ status: "active", turn: "done" }),
    pair({ status: "active", turn: "Z" }), // unknown → done
  ]);
  assert.deepEqual(a.activeByTurn, { A: 0, B: 0, done: 2 });
});

test("aggregateActive: distinct users dedup across seats and games, nulls ignored", () => {
  const a = aggregateActive([
    pair({ userA: "u1", userB: "u2" }),
    pair({ userA: "u1", userB: null }), // u1 repeats
    pair({ userA: "u3", userB: "u3" }), // same user both seats
    pair({ status: "complete", userA: "u9", userB: "u9" }), // not active → ignored
  ]);
  assert.equal(a.distinctActiveUsers, 3); // u1, u2, u3
});

test("aggregateActive: topChoicesInPlay honors k-anon floor", () => {
  const items = [
    pair({ choices: ["Pizza", "Sushi", "Tacos", "Ramen"] }),
    pair({ choices: ["Pizza", "Sushi", "Burgers", "Pho"] }),
    pair({ choices: ["Pizza", "Salad", "Curry", "BBQ"] }),
  ];
  // Pizza in 3 games, Sushi in 2, others in 1.
  const floor3 = aggregateActive(items, { choiceFloor: 3 });
  assert.deepEqual(floor3.topChoicesInPlay, [{ label: "Pizza", count: 3 }]);

  const floor2 = aggregateActive(items, { choiceFloor: 2 });
  assert.deepEqual(floor2.topChoicesInPlay, [
    { label: "Pizza", count: 3 },
    { label: "Sushi", count: 2 },
  ]);
});

test("aggregateActive: a repeated label within one game counts once", () => {
  const a = aggregateActive(
    [pair({ choices: ["Pizza", "pizza", "PIZZA", "Tacos"] })],
    { choiceFloor: 1 }
  );
  const pizza = a.topChoicesInPlay.find((c) => c.label.toLowerCase() === "pizza");
  assert.equal(pizza.count, 1);
});

const NOW = Date.UTC(2027, 0, 31);
const DAY = 24 * 3600 * 1000;
const game = (pairingId, number, daysAgo, choices = ["Pizza", "Tacos"]) => ({
  pk: `GAME#${pairingId}#${number}`,
  pairingId,
  number,
  completedAt: NOW - daysAgo * DAY,
  choices,
});
const user = (id, premium, extra = {}) => ({ pk: `USER#${id}`, premium, ...extra });

test("aggregateTraction: window boundaries for 30, 7 and prior-7 days", () => {
  const t = aggregateTraction(
    [game("a", 1, 7), game("b", 1, 7.001), game("c", 1, 14), game("d", 1, 14.001),
     game("e", 1, 30), game("f", 1, 30.001)],
    { now: NOW }
  );
  assert.equal(t.gamesCompleted7d, 1);
  assert.equal(t.gamesCompletedPrev7d, 2);
  assert.equal(t.gamesCompleted30d, 5);
  assert.equal(t.activePairings30d, 5);
});

test("aggregateTraction: loop counts a later GAME# or a higher PAIR#.gameNumber", () => {
  const t = aggregateTraction(
    [
      game("viaGame", 1, 10), game("viaGame", 2, 1), // 1 looped; 2 too young
      game("viaPair", 1, 3), // exactly at the 3-day edge: eligible
      { pk: "PAIR#viaPair", gameNumber: 2 },
      game("flat", 1, 30),
      { pk: "PAIR#flat", gameNumber: 1 },
      game("young", 1, 2.999),
    ],
    { now: NOW }
  );
  assert.deepEqual(t.loop, { eligible: 3, looped: 2, rate: 2 / 3 });
});

test("aggregateTraction: loop rate is null with nothing eligible", () => {
  const t = aggregateTraction([game("a", 1, 1)], { now: NOW });
  assert.deepEqual(t.loop, { eligible: 0, looped: 0, rate: null });
});

test("aggregateTraction: splits games by app, a store app winning over web", () => {
  const played = (id, apps, daysAgo = 5) => ({ ...game(id, 1, daysAgo), apps });
  const { byApp } = aggregateTraction(
    [
      played("web", { A: "web", B: "web" }),
      played("mixed", { A: "web", B: "ios" }),
      played("android", { A: "android", B: null }),
      played("old", undefined),
      played("expired", { A: "ios", B: "ios" }, 31),
      game("mixed", 2, 1),
    ],
    { now: NOW }
  );
  const one = { games: 1, pairings: 1, eligible: 1, looped: 0 };
  assert.deepEqual(byApp.web, one);
  assert.deepEqual(byApp.ios, { ...one, looped: 1 });
  assert.deepEqual(byApp.android, one);
  // "old" plus the untagged second game of "mixed", which is too young to loop.
  assert.deepEqual(byApp.unknown, { games: 2, pairings: 2, eligible: 1, looped: 0 });
});

test("the canary is excluded from traction and the dashboard", () => {
  const canary = ["Canary Ramen", "Canary Pizza"];
  const t = aggregateTraction(
    [
      game("canary", 1, 5, canary),
      { pk: "PAIR#canary", gameNumber: 1, game: { choices: canary } },
      game("real", 1, 5, ["Canary Wharf", "Soho"]),
    ],
    { now: NOW }
  );
  assert.equal(t.gamesCompleted30d, 1);
  assert.equal(t.activePairings30d, 1);
  assert.equal(t.loop.eligible, 1);

  const a = aggregateActive([pair({ choices: canary }), pair()]);
  assert.equal(a.gamesInProgress, 1);
  assert.equal(a.recentPairings, 1);
});

test("aggregateTraction: paying vs complimentary, tombstones excluded", () => {
  const t = aggregateTraction(
    [
      user("1", { status: "active", stripeSubId: "s1" }),
      user("2", { status: "past_due", stripeSubId: "s2", cancelAtPeriodEnd: true }),
      user("3", { status: "active" }),
      user("4", { status: "canceled", stripeSubId: "s4" }),
      user("5", { status: "none" }),
      user("6", undefined, { deletedAt: NOW }),
    ],
    { now: NOW }
  );
  assert.equal(t.payingSubscribers, 2);
  assert.equal(t.cancelling, 1);
  assert.equal(t.complimentary, 1);
  assert.equal(t.accounts, 5);
});
