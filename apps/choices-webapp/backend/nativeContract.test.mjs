// What iOS app version 1.0 depends on. The web deploys on every merge, but an
// installed app stays on phones for months and can't be changed, so a failure
// here means a change would break it.
//
// The lists are typed out on purpose, never imported from the code under test.
// Add to them as new app versions start to depend on more. Remove an entry only
// once MinIosVersion is past every version that uses it.
//
// Also covers a web player and an iOS player sharing one game.
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { mockClient } from "aws-sdk-client-mock";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { handler } from "./handler.mjs";
import { _setVerifierForTests } from "./auth.mjs";
import { _setApnsForTests } from "./apns.mjs";
import { _setWebpushForTests } from "./push.mjs";
import { bustFlagsCache } from "./flags.mjs";

// Every action the 1.0 app's api.js can send.
const ACTIONS = [
  "createPairing", "claimSeat", "getState", "eliminate", "rematch", "subscribe",
  "linkClick", "track", "getMe", "setOnboarded", "getPairHistory",
  "placesSuggest", "placeDetails", "fillMyFour", "getFlags",
  "createCheckoutSession", "createPortalSession", "cancelSubscription",
  "syncApplePurchases", "deleteAccount", "getAdminOverview", "getAdminTraction",
  "adminSetPremium", "adminListFlags", "adminSetFlag",
];
// A release_ flag dropped from the server reads as false in the installed app.
const FLAGS = ["release_onboarding", "release_replay_loop", "release_ux_pass"];
const STATE_FIELDS = ["gameNumber", "nextStarter", "bothJoined", "game"];
const GAME_FIELDS = [
  "number", "turn", "status", "choices", "eliminated", "winnerIndex", "completedAt",
];
const ME_FIELDS = [
  "premium", "appleSubscription", "stats", "recentGames", "historyLocked",
  "billingAvailable", "onboarded",
];
const FREE_STATS = ["gamesPlayed", "streakLocked"];
const MEMBER_STATS = ["gamesPlayed", "currentStreak", "bestStreak", "topWinners"];
const RECENT_GAME_FIELDS = ["pairingId", "number", "winnerLabel", "completedAt"];
const STRIPE_PREMIUM = ["status", "currentPeriodEnd", "cancelAtPeriodEnd"];
const APPLE_PREMIUM = ["status", "source", "currentPeriodEnd", "cancelAtPeriodEnd"];

const CHOICES = ["Tacos", "Pizza", "Sushi", "Ramen"];
const DEVICE = "ab".repeat(32);
const WEB_SUB = {
  endpoint: "https://push.example/a",
  expirationTime: null,
  keys: { p256dh: "p", auth: "a" },
};
const DAY = 24 * 3600 * 1000;

const ddbMock = mockClient(DynamoDBDocumentClient);
let table;
let alerts; // { channel, title, ok }
let failing; // channel whose sends fail, or null

function put(input) {
  const item = table.get(input.Item.pk);
  const v = input.ExpressionAttributeValues ?? {};
  const holds = {
    "attribute_not_exists(version)": () => item?.version === undefined,
    "version = :v": () => item?.version === v[":v"],
    "attribute_not_exists(pk)": () => !item,
  }[input.ConditionExpression];
  if (input.ConditionExpression && !holds()) {
    throw Object.assign(new Error("conditional"), { name: "ConditionalCheckFailedException" });
  }
  table.set(input.Item.pk, structuredClone(input.Item));
  return {};
}

// Stands in for the APNs HTTP/2 session.
function apnsSession() {
  return {
    on() {},
    destroy() {},
    request() {
      const req = new EventEmitter();
      req.setEncoding = () => {};
      req.end = (body) => {
        const ok = failing !== "apns";
        alerts.push({ channel: "apns", title: JSON.parse(body).aps.alert.title, ok });
        queueMicrotask(() => {
          req.emit("response", { ":status": ok ? 200 : 500 });
          req.emit("end");
        });
      };
      return req;
    },
  };
}

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });

beforeEach(() => {
  table = new Map();
  alerts = [];
  failing = null;
  ddbMock.reset();
  ddbMock.on(GetCommand).callsFake(({ Key }) => ({ Item: structuredClone(table.get(Key.pk)) }));
  ddbMock.on(PutCommand).callsFake(put);
  ddbMock.on(TransactWriteCommand).callsFake(({ TransactItems }) => {
    for (const { Put } of TransactItems) put(Put);
    return {};
  });
  Object.assign(process.env, {
    APNS_KEY_ID: "KEY123",
    APPLE_TEAM_ID: "TEAM123",
    USER_POOL_ID: "pool",
    USER_POOL_CLIENT_ID: "client",
    APNS_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
  for (const name of ["MIN_IOS_VERSION", "APPLE_APP_ID"]) delete process.env[name];
  bustFlagsCache();
  _setVerifierForTests({ verify: async () => ({ sub: "u-1" }) });
  _setApnsForTests({ connect: apnsSession });
  _setWebpushForTests({
    sendNotification: async (_sub, payload) => {
      const ok = failing !== "web";
      alerts.push({ channel: "web", title: JSON.parse(payload).title, ok });
      if (!ok) throw new Error("gone");
    },
  });
});

after(() => {
  _setApnsForTests();
  _setWebpushForTests(null);
});

async function send(event) {
  const res = await handler({ headers: {}, ...event });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
const post = (body, { auth = false } = {}) =>
  send({
    requestContext: { http: { method: "POST" } },
    headers: auth ? { authorization: "Bearer t" } : {},
    body: JSON.stringify(body),
  });
const get = (query) =>
  send({ requestContext: { http: { method: "GET" } }, queryStringParameters: query });

async function ok(request) {
  const res = await request;
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

function assertFields(object, fields, label) {
  for (const field of fields) {
    assert.notEqual(object?.[field], undefined, `${label}.${field} is missing`);
  }
}
function assertState(state) {
  assertFields(state, STATE_FIELDS, "state");
  assertFields(state.game, GAME_FIELDS, "state.game");
}

// Seats A (web push) and B (iOS token) in a new pairing, using 1.0's requests.
async function startGame() {
  const created = await ok(post({ action: "createPairing", choices: CHOICES, source: "fill4" }));
  assertFields(created, ["pairingId", "code", "state"], "createPairing");
  const { pairingId, code } = created;

  const a = await ok(post({ action: "claimSeat", code, seat: "A" }));
  await ok(post({
    action: "subscribe", pairingId, role: "A", token: a.token, subscription: WEB_SUB,
  }));
  const b = await ok(post({ action: "claimSeat", code, seat: "B", onlyIfFree: true }));
  assertFields(b, ["pairingId", "code", "role", "token", "state"], "claimSeat");
  assertState(b.state);
  await ok(post({
    action: "subscribe", pairingId, role: "B", token: b.token,
    subscription: { platform: "ios", deviceToken: DEVICE },
  }));
  return { pairingId, tokens: { A: a.token, B: b.token }, state: b.state };
}

let actions = 0;
async function cut({ pairingId, tokens }, state, apps = {}) {
  const role = state.game.turn;
  const dead = new Set(state.game.eliminated.map((e) => e.index));
  const res = await ok(post({
    action: "eliminate", pairingId, role, token: tokens[role],
    gameNumber: state.gameNumber, index: CHOICES.findIndex((_, i) => !dead.has(i)),
    actionId: `cut-${++actions}`, app: apps[role],
  }));
  assertState(res.state);
  return res.state;
}

test("every action 1.0 sends is still known", async () => {
  for (const action of ACTIONS) {
    const { body } = await post({ action });
    assert.notEqual(body.error, "Unknown action", action);
  }
});

test("the flags 1.0 reads are still served", async () => {
  const { flags } = await ok(get({ action: "getFlags" }));
  for (const name of FLAGS) assert.equal(typeof flags[name], "boolean", name);
});

test("1.0's requests still play a game through to a rematch", async () => {
  const game = await startGame();
  const { pairingId, tokens } = game;
  let state = game.state;
  while (state.game.status === "active") state = await cut(game, state);
  assertState(state);

  const seen = await ok(get({ action: "getState", pairingId, role: "A", token: tokens.A }));
  assertState(seen.state);
  const next = await ok(post({
    action: "rematch", pairingId, role: "B", token: tokens.B,
    choices: CHOICES, source: "repeat", actionId: "rematch-1",
  }));
  assertState(next.state);
  assert.equal(next.state.gameNumber, 2);
});

// `app` says which app a player used. Builds that never send it must keep
// working, and a junk value must not be stored or fail the move.
for (const [name, appA, appB, expected] of [
  ["web and iOS", "web", "ios", { A: "web", B: "ios" }],
  ["untagged", undefined, undefined, { A: null, B: null }],
  ["junk", "web", { x: 1 }, { A: "web", B: null }],
]) {
  test(`a finished game records each seat's app (${name})`, async () => {
    const apps = { A: appA, B: appB };
    const { pairingId, code } = await ok(
      post({ action: "createPairing", choices: CHOICES, app: appA })
    );
    const tokens = {};
    let state;
    for (const seat of ["A", "B"]) {
      const claim = await ok(post({ action: "claimSeat", code, seat, app: apps[seat] }));
      tokens[seat] = claim.token;
      state = claim.state;
    }
    while (state.game.status === "active") {
      state = await cut({ pairingId, tokens }, state, apps);
    }
    assert.equal(state.apps, undefined); // never shown to players

    assert.deepEqual(table.get(`GAME#${pairingId}#1`).apps, expected);
    const event = (type) => [...table.values()].find((item) => item.type === type).payload;
    assert.equal(event("game_created").app, expected.A ?? undefined);
    assert.equal(event("game_finished").app_a, expected.A ?? undefined);
    assert.equal(event("game_finished").app_b, expected.B ?? undefined);

    const next = await ok(post({
      action: "rematch", pairingId, role: "B", token: tokens.B, choices: CHOICES,
      actionId: `rematch-${name}`, app: appB,
    }));
    assertState(next.state);
    assert.equal(event("rematch").app, expected.B ?? undefined);
  });
}

test("getMe still carries the free, Stripe and Apple fields", async () => {
  const recent = { pairingId: "p", number: 1, winnerLabel: "Tacos", completedAt: 1 };
  const me = async (extra) => {
    table.set("USER#u-1", {
      pk: "USER#u-1", userId: "u-1", version: 1, recentGames: [recent],
      stats: {
        gamesPlayed: 1, currentStreak: 1, bestStreak: 1, lastPlayedDay: "2026-01-01",
        topWinners: { Tacos: 1 },
      },
      premium: { status: "none" },
      ...extra,
    });
    const res = await ok(post({ action: "getMe" }, { auth: true }));
    assertFields(res, ME_FIELDS, "getMe");
    assertFields(res.recentGames[0], RECENT_GAME_FIELDS, "recentGames[0]");
    return res;
  };

  const free = await me();
  assertFields(free.premium, ["status"], "premium");
  assertFields(free.stats, FREE_STATS, "stats");

  const stripe = await me({
    premium: { status: "active", currentPeriodEnd: Date.now() + DAY, cancelAtPeriodEnd: false },
  });
  assertFields(stripe.premium, STRIPE_PREMIUM, "premium");
  assertFields(stripe.stats, MEMBER_STATS, "stats");

  const apple = await me({
    applePremium: { purchaseDate: Date.now(), expiresAt: Date.now() + DAY },
  });
  assertFields(apple.premium, APPLE_PREMIUM, "premium");
  assert.equal(apple.appleSubscription, true);
});

test("getFlags asks for a minimum iOS version only when one is validly set", async () => {
  const flags = async () => ok(get({ action: "getFlags" }));
  for (const bad of [undefined, "", "latest", "1.0-beta", "1."]) {
    if (bad !== undefined) process.env.MIN_IOS_VERSION = bad;
    assert.deepEqual(Object.keys(await flags()), ["flags"], String(bad));
  }
  process.env.MIN_IOS_VERSION = "1.2";
  assert.deepEqual((await flags()).ios, { minVersion: "1.2", storeUrl: null });
  process.env.APPLE_APP_ID = "not-a-number";
  assert.equal((await flags()).ios.storeUrl, null);
  process.env.APPLE_APP_ID = "123456789";
  assert.equal((await flags()).ios.storeUrl, "https://apps.apple.com/app/id123456789");
});

for (const broken of [null, "web", "apns"]) {
  test(`web and iOS seats are alerted by their own channel (failing: ${broken})`, async () => {
    const game = await startGame();
    const channel = { A: "web", B: "apns" };
    let state = game.state;
    failing = broken;
    while (state.game.status === "active") {
      alerts = [];
      state = await cut(game, state);
      if (state.game.status === "complete") break;
      assert.deepEqual(alerts.map((a) => a.channel), [channel[state.game.turn]]);
    }
    assert.deepEqual(
      alerts.map((a) => [a.channel, a.ok]),
      [["web", broken !== "web"], ["apns", broken !== "apns"]]
    );
    assert.equal(alerts[0].title, alerts[1].title);
  });
}
