// Handler-level tests for the Apple features, against a small in-memory table
// that honors the condition expressions they rely on.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mockClient } from "aws-sdk-client-mock";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  CognitoIdentityProviderClient,
  AdminDeleteUserCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { handler } from "./handler.mjs";
import { aggregateTraction } from "./admin.mjs";
import { _setVerifierForTests } from "./auth.mjs";
import { _setStripeForTests } from "./billing.mjs";
import { _setAppStoreTrustForTests } from "./appstore.mjs";
import { makeChain, transaction, IAP_ENV } from "./appleFixtures.mjs";

const chain = makeChain();
const ddbMock = mockClient(DynamoDBDocumentClient);
const cognitoMock = mockClient(CognitoIdentityProviderClient);
const DAY = 24 * 3600 * 1000;
let table;

const conditionFailed = () =>
  Object.assign(new Error("conditional"), { name: "ConditionalCheckFailedException" });

function check(input) {
  const item = table.get(input.Item?.pk ?? input.Key.pk);
  const v = input.ExpressionAttributeValues ?? {};
  const holds = {
    "attribute_not_exists(version)": () => item?.version === undefined,
    "version = :v": () => item?.version === v[":v"],
    "attribute_not_exists(pk) OR userId = :u": () => !item || item.userId === v[":u"],
    "userId = :u": () => item?.userId === v[":u"],
    "userId = :old": () => item?.userId === v[":old"],
  }[input.ConditionExpression];
  if (input.ConditionExpression && !holds()) throw conditionFailed();
}

const userItem = (id, extra = {}) => ({
  pk: `USER#${id}`,
  userId: id,
  version: 1,
  stats: {},
  recentGames: [],
  premium: { status: "none" },
  ...extra,
});
const tombstone = (id) => ({ pk: `USER#${id}`, deletedAt: 1, version: 2 });
const appleRecord = (extra = {}) => ({
  originalTransactionId: "o-1",
  productId: IAP_ENV.APPLE_IAP_PRODUCT_MONTHLY,
  purchaseDate: Date.now() - DAY,
  expiresAt: Date.now() + 30 * DAY,
  signedDate: Date.now() - 1000,
  ...extra,
});
const stripePremium = { status: "active", stripeCustomerId: "cus_1", stripeSubId: "sub_1" };

beforeEach(() => {
  table = new Map();
  ddbMock.reset();
  cognitoMock.reset();
  ddbMock.on(GetCommand).callsFake(({ Key }) => ({ Item: structuredClone(table.get(Key.pk)) }));
  ddbMock.on(PutCommand).callsFake((input) => {
    check(input);
    table.set(input.Item.pk, structuredClone(input.Item));
    return {};
  });
  ddbMock.on(DeleteCommand).callsFake((input) => {
    check(input);
    table.delete(input.Key.pk);
    return {};
  });
  ddbMock.on(ScanCommand).resolves({ Items: [] });
  cognitoMock.on(AdminDeleteUserCommand).resolves({});
  Object.assign(process.env, IAP_ENV, { USER_POOL_ID: "pool", USER_POOL_CLIENT_ID: "client" });
  for (const name of ["STRIPE_SECRET_KEY", "APPLE_IAP_ALLOW_SANDBOX", "ADMIN_SUBS"]) {
    delete process.env[name];
  }
  _setStripeForTests(null);
  _setVerifierForTests({
    verify: async () => ({ sub: "u-1", email: "u1@example.com", name: "U One" }),
  });
  _setAppStoreTrustForTests({ pin: chain.pin, onlineChecks: false });
});

async function call(body, { auth = true } = {}) {
  const res = await handler({
    requestContext: { http: { method: "POST" } },
    headers: auth ? { authorization: "Bearer t" } : {},
    body: JSON.stringify(body),
  });
  return { status: res.statusCode, ...JSON.parse(res.body) };
}

const sync = (...txs) =>
  call({ action: "syncApplePurchases", signedTransactions: txs.map((t) => chain.jws(t)) });

async function notify(type, tx = {}, { renewal, environment = "Production", jws } = {}) {
  const signedPayload =
    jws ??
    chain.jws({
      notificationType: type,
      notificationUUID: "n-1",
      signedDate: Date.now(),
      data: {
        environment,
        bundleId: IAP_ENV.APPLE_BUNDLE_ID,
        appAppleId: Number(IAP_ENV.APPLE_APP_ID),
        ...(tx && { signedTransactionInfo: chain.jws(transaction({ environment, ...tx })) }),
        ...(renewal && {
          signedRenewalInfo: chain.jws({
            originalTransactionId: "o-1",
            environment,
            signedDate: Date.now(),
            ...renewal,
          }),
        }),
      },
    });
  const res = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/appstore-notifications",
    headers: {},
    body: JSON.stringify({ signedPayload }),
  });
  return { status: res.statusCode, ...JSON.parse(res.body) };
}

const events = () => [...table.values()].filter((i) => i.pk.startsWith("EVENT#"));
const writes = () =>
  ddbMock.commandCalls(PutCommand).length + ddbMock.commandCalls(DeleteCommand).length;

test("subscribe stores a valid iOS token and rejects anything else", async () => {
  table.set("PAIR#p1", { pk: "PAIR#p1", tokenA: "tok-a" });
  const subscribe = (deviceToken) =>
    call({
      action: "subscribe",
      pairingId: "p1",
      role: "A",
      token: "tok-a",
      subscription: { platform: "ios", deviceToken, extra: "dropped" },
    });
  for (const bad of [undefined, "a".repeat(63), "a".repeat(201), "z".repeat(64), `${"a".repeat(63)}/`]) {
    assert.equal((await subscribe(bad)).status, 400);
  }
  assert.equal((await subscribe("A1".repeat(32))).status, 200);
  assert.deepEqual(table.get("SUB#p1#A").subscription, { platform: "ios", deviceToken: "A1".repeat(32) });
});

test("sync requires sign-in, configuration, and 1 to 10 strings", async () => {
  const anon = await call({ action: "syncApplePurchases" }, { auth: false });
  assert.deepEqual([anon.status, anon.code], [401, "SIGN_IN_REQUIRED"]);
  for (const signedTransactions of [undefined, [], [1], Array(11).fill("x"), ["nope"]]) {
    const res = await call({ action: "syncApplePurchases", signedTransactions });
    assert.deepEqual([res.status, res.code], [400, "BAD_TRANSACTION"]);
  }
  process.env.APPLE_IAP_PRODUCT_ANNUAL = "";
  assert.equal((await sync(transaction())).code, "IAP_DISABLED");
  assert.equal((await notify("TEST", null)).code, "IAP_DISABLED");
  assert.equal(writes(), 0);
});

test("sync claims the subscription and grants Apple premium beside Stripe's data", async () => {
  table.set("USER#u-1", userItem("u-1", { premium: { status: "canceled", stripeCustomerId: "cus_1" } }));
  const tx = transaction();
  const res = await sync(tx);
  assert.equal(res.status, 200);
  assert.equal(res.applied, true);
  assert.deepEqual(res.premium, {
    status: "active",
    source: "apple",
    currentPeriodEnd: tx.expiresDate,
    cancelAtPeriodEnd: false,
  });
  assert.equal(table.get("APPLESUB#o-1").userId, "u-1");
  const saved = table.get("USER#u-1");
  assert.equal(saved.applePremium.originalTransactionId, "o-1");
  assert.deepEqual(saved.premium, { status: "canceled", stripeCustomerId: "cus_1" });

  // An older period is ignored, and re-sending is harmless.
  const stale = await sync(transaction({ purchaseDate: tx.purchaseDate - DAY, expiresDate: 1 }));
  assert.deepEqual([stale.status, stale.applied], [200, false]);
  assert.equal((await sync(tx)).status, 200);

  const me = await call({ action: "getMe" });
  assert.equal(me.premium.source, "apple");
  assert.equal(me.appleSubscription, true);
  assert.equal(me.historyLocked, false);
  assert.equal(me.stats.streakLocked, undefined);
});

test("another account's subscription is 409 until that account is gone", async () => {
  table.set("APPLESUB#o-1", { pk: "APPLESUB#o-1", userId: "u-2" });
  table.set("USER#u-2", userItem("u-2"));
  const taken = await sync(transaction());
  assert.deepEqual([taken.status, taken.code], [409, "APPLE_SUB_IN_USE"]);
  assert.equal(table.get("APPLESUB#o-1").userId, "u-2");
  assert.equal(table.get("USER#u-1").applePremium, undefined);

  for (const gone of [tombstone("u-2"), null]) {
    table.set("APPLESUB#o-1", { pk: "APPLESUB#o-1", userId: "u-2" });
    if (gone) table.set("USER#u-2", gone);
    else table.delete("USER#u-2");
    assert.equal((await sync(transaction())).status, 200);
    assert.equal(table.get("APPLESUB#o-1").userId, "u-1");
  }
});

test("effective premium: Stripe shows first; a lapsed Apple sub grants nothing", async () => {
  table.set("USER#u-1", userItem("u-1", { premium: stripePremium, applePremium: appleRecord() }));
  let me = await call({ action: "getMe" });
  assert.deepEqual(me.premium, stripePremium);
  assert.equal(me.appleSubscription, true);

  table.set("USER#u-1", userItem("u-1", { applePremium: appleRecord({ expiresAt: Date.now() - 1 }) }));
  me = await call({ action: "getMe" });
  assert.deepEqual(me.premium, { status: "none" });
  assert.equal(me.appleSubscription, false);
  assert.equal(me.stats.streakLocked, true);
});

test("an Apple subscriber can't check out on Stripe or cancel here", async () => {
  table.set("USER#u-1", userItem("u-1", { applePremium: appleRecord() }));
  const cancel = await call({ action: "cancelSubscription" });
  assert.deepEqual([cancel.status, cancel.code], [400, "APPLE_MANAGED"]);
  assert.equal(cancel.error, "Manage this subscription in your App Store settings.");

  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  _setStripeForTests({}); // any Stripe call would blow up
  const checkout = await call({ action: "createCheckoutSession", plan: "monthly" });
  assert.deepEqual([checkout.status, checkout.code], [409, "ALREADY_PREMIUM"]);
});

test("webhook: bad signature is 400; TEST, unhandled and unknown owners do nothing", async () => {
  const bad = await notify(null, null, { jws: makeChain().jws({ data: { environment: "Production" } }) });
  assert.deepEqual([bad.status, bad.code], [400, "BAD_TRANSACTION"]);
  assert.equal((await notify("TEST", null)).status, 200);
  assert.equal((await notify("PRICE_INCREASE", {})).status, 200);
  assert.equal((await notify("SUBSCRIBED", {})).status, 200); // no owner at all
  assert.equal((await notify("SUBSCRIBED", { appAccountToken: "U-9" })).status, 200); // no USER#
  table.set("USER#u-9", tombstone("u-9"));
  assert.equal((await notify("SUBSCRIBED", { appAccountToken: "u-9" })).status, 200);
  table.set("APPLESUB#o-1", { pk: "APPLESUB#o-1", userId: "u-9" });
  assert.equal((await notify("DID_RENEW", {})).status, 200);
  assert.equal(writes(), 0);
});

test("webhook finds the buyer by appAccountToken, then tracks renewal and refund", async () => {
  table.set("USER#u-1", userItem("u-1", { premium: stripePremium }));
  const purchaseDate = Date.now() - DAY;
  const bought = await notify("SUBSCRIBED", { appAccountToken: "U-1", purchaseDate });
  assert.equal(bought.status, 200);
  assert.equal(table.get("APPLESUB#o-1").userId, "u-1");
  assert.deepEqual(table.get("USER#u-1").premium, stripePremium);

  await notify("DID_CHANGE_RENEWAL_STATUS", { purchaseDate }, { renewal: { autoRenewStatus: 0 } });
  assert.equal(table.get("USER#u-1").applePremium.autoRenew, false);
  await notify("REFUND", { purchaseDate, revocationDate: Date.now() });
  assert.ok(table.get("USER#u-1").applePremium.revokedAt);

  assert.deepEqual(
    events().map((e) => [e.type, e.payload]),
    [["sub_started", { plan: "monthly" }], ["sub_cancelled", {}]]
  );
  assert.ok(!JSON.stringify(events()).match(/u-1|o-1/));
});

test("webhook applies sandbox purchases when allowed, without counting them", async () => {
  table.set("USER#u-1", userItem("u-1"));
  process.env.APPLE_IAP_ALLOW_SANDBOX = "true";
  const res = await notify("SUBSCRIBED", { appAccountToken: "u-1" }, { environment: "Sandbox" });
  assert.equal(res.status, 200);
  assert.equal(table.get("USER#u-1").applePremium.sandbox, true);
  assert.deepEqual(events(), []);
});

test("a Stripe webhook leaves Apple data alone", async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  const applePremium = appleRecord();
  table.set("USER#u-1", userItem("u-1", { premium: stripePremium, applePremium }));
  _setStripeForTests({
    webhooks: {
      constructEvent: () => ({
        type: "customer.subscription.deleted",
        data: { object: { id: "sub_1", customer: "cus_1", metadata: { userId: "u-1" } } },
      }),
    },
  });
  const res = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/stripe-webhook",
    headers: {},
    body: "{}",
  });
  assert.equal(res.statusCode, 200);
  assert.equal(table.get("USER#u-1").premium.status, "canceled");
  assert.deepEqual(table.get("USER#u-1").applePremium, applePremium);
});

test("deleteAccount frees the user's Apple claims and never asks Stripe about them", async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  _setStripeForTests({}); // an Apple-only subscriber must not trigger a lookup
  table.set("USER#u-1", userItem("u-1", { applePremium: appleRecord() }));
  table.set("APPLESUB#o-1", { pk: "APPLESUB#o-1", userId: "u-1" });
  table.set("APPLESUB#o-old", { pk: "APPLESUB#o-old", userId: "u-1" });
  ddbMock.on(ScanCommand).resolves({ Items: [{ pk: "APPLESUB#o-old" }] });

  assert.equal((await call({ action: "deleteAccount", confirm: true })).status, 200);
  assert.ok(!table.has("APPLESUB#o-1"));
  assert.ok(!table.has("APPLESUB#o-old"));
  assert.ok(table.get("USER#u-1").deletedAt);
});

test("deleteAccount leaves a claim that has moved to someone else", async () => {
  table.set("USER#u-1", userItem("u-1", { applePremium: appleRecord() }));
  table.set("APPLESUB#o-1", { pk: "APPLESUB#o-1", userId: "u-2" });
  assert.equal((await call({ action: "deleteAccount", confirm: true })).status, 200);
  assert.equal(table.get("APPLESUB#o-1").userId, "u-2");
});

test("traction counts active Apple subscribers once, never sandbox ones", () => {
  const now = Date.now();
  const live = appleRecord();
  const t = aggregateTraction(
    [
      userItem("apple", { applePremium: { ...live, autoRenew: false } }),
      userItem("both", { premium: { ...stripePremium, cancelAtPeriodEnd: true }, applePremium: live }),
      userItem("comped", { premium: { status: "active" }, applePremium: live }),
      userItem("sandbox", { applePremium: { ...live, sandbox: true } }),
      userItem("lapsed", { applePremium: { ...live, expiresAt: now - 1 } }),
    ],
    { now }
  );
  assert.equal(t.payingSubscribers, 3);
  assert.equal(t.cancelling, 1);
  assert.equal(t.complimentary, 0);
});

test("getAdminTraction projects the Apple fields it needs", async () => {
  process.env.ADMIN_SUBS = "u-1";
  await call({ action: "getAdminTraction" });
  const { ProjectionExpression } = ddbMock.commandCalls(ScanCommand)[0].args[0].input;
  for (const field of ["expiresAt", "graceExpiresAt", "revokedAt", "autoRenew", "sandbox"]) {
    assert.ok(ProjectionExpression.includes(`applePremium.${field}`), field);
  }
});
