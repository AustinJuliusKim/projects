import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  APPLE_ROOT_G3_SHA256,
  iapEnabled,
  appleActive,
  mergeApple,
  verifyTransaction,
  verifyNotification,
  _setAppStoreTrustForTests,
} from "./appstore.mjs";
import { makeChain, transaction, IAP_ENV } from "./appleFixtures.mjs";

const chain = makeChain();
const trustChain = (overrides = {}) =>
  _setAppStoreTrustForTests({ pin: chain.pin, onlineChecks: false, ...overrides });

beforeEach(() => {
  Object.assign(process.env, IAP_ENV);
  delete process.env.APPLE_IAP_ALLOW_SANDBOX;
  trustChain();
});

const rejects = (promise, code, status = 400) =>
  assert.rejects(promise, (err) => err.code === code && err.status === status);

test("IAP is dormant until both products, the bundle id and the app id are set", () => {
  assert.equal(iapEnabled(), true);
  for (const name of Object.keys(IAP_ENV)) {
    const kept = process.env[name];
    process.env[name] = "";
    assert.equal(iapEnabled(), false, name);
    process.env[name] = kept;
  }
});

test("a validly signed chain is rejected unless its root matches the pin", async () => {
  const jws = chain.jws(transaction());
  _setAppStoreTrustForTests();
  assert.equal(APPLE_ROOT_G3_SHA256.length, 64);
  await rejects(verifyTransaction(jws), "BAD_TRANSACTION");
  trustChain();
  assert.equal((await verifyTransaction(jws)).originalTransactionId, "o-1");
});

test("a tampered payload, garbage, or another chain's signature is rejected", async () => {
  const [header, , signature] = chain.jws(transaction()).split(".");
  const forged = Buffer.from(JSON.stringify(transaction({ expiresDate: 9e12 }))).toString("base64url");
  await rejects(verifyTransaction(`${header}.${forged}.${signature}`), "BAD_TRANSACTION");
  await rejects(verifyTransaction("not-a-jws"), "BAD_TRANSACTION");
  // Signed by a different leaf, presenting the trusted root.
  const other = makeChain().jws(transaction()).split(".");
  await rejects(verifyTransaction(`${header}.${other[1]}.${other[2]}`), "BAD_TRANSACTION");
});

test("sandbox needs the switch; Xcode and LocalTesting are never accepted", async () => {
  const sandbox = chain.jws(transaction({ environment: "Sandbox" }));
  await rejects(verifyTransaction(sandbox), "BAD_TRANSACTION");
  process.env.APPLE_IAP_ALLOW_SANDBOX = "true";
  assert.equal((await verifyTransaction(sandbox)).sandbox, true);
  for (const environment of ["Xcode", "LocalTesting"]) {
    await rejects(verifyTransaction(chain.jws(transaction({ environment }))), "BAD_TRANSACTION");
  }
});

test("only auto-renewable transactions for our products and bundle are accepted", async () => {
  for (const bad of [
    { productId: "someone.else" },
    { type: "Consumable" },
    { bundleId: "com.other.app" },
  ]) {
    await rejects(verifyTransaction(chain.jws(transaction(bad))), "BAD_TRANSACTION");
  }
});

test("an unreachable revocation check is retryable, not a bad purchase", async () => {
  trustChain({ onlineChecks: true });
  await rejects(verifyTransaction(chain.jws(transaction())), "APPLE_UNAVAILABLE", 502);
});

test("notifications verify the nested transaction and renewal info too", async () => {
  const notify = (data) =>
    chain.jws({
      notificationType: "DID_RENEW",
      notificationUUID: "n-1",
      signedDate: Date.now(),
      data: {
        environment: "Production",
        bundleId: IAP_ENV.APPLE_BUNDLE_ID,
        appAppleId: Number(IAP_ENV.APPLE_APP_ID),
        ...data,
      },
    });
  const renewal = chain.jws({
    originalTransactionId: "o-1",
    autoRenewStatus: 0,
    environment: "Production",
    signedDate: Date.now(),
  });
  const ok = await verifyNotification(
    notify({ signedTransactionInfo: chain.jws(transaction()), signedRenewalInfo: renewal })
  );
  assert.equal(ok.type, "DID_RENEW");
  assert.equal(ok.record.autoRenew, false);

  const untrusted = makeChain().jws(transaction());
  await rejects(verifyNotification(notify({ signedTransactionInfo: untrusted })), "BAD_TRANSACTION");
  await rejects(
    verifyNotification(notify({ signedTransactionInfo: chain.jws(transaction()), appAppleId: 1 })),
    "BAD_TRANSACTION"
  );
});

test("mergeApple orders by purchaseDate, then signedDate, keeping renewal info", () => {
  const stored = { purchaseDate: 100, signedDate: 50, autoRenew: false, graceExpiresAt: 7 };
  // An older purchase loses even when re-signed later.
  assert.equal(mergeApple(stored, { purchaseDate: 99, signedDate: 999 }), stored);
  assert.equal(mergeApple(stored, { purchaseDate: 100, signedDate: 49 }), stored);
  const same = mergeApple(stored, { purchaseDate: 100, signedDate: 60, revokedAt: 1 });
  assert.equal(same.autoRenew, false);
  assert.equal(same.graceExpiresAt, 7);
  assert.equal(same.revokedAt, 1);
  assert.equal(mergeApple(stored, { purchaseDate: 100, signedDate: 60, autoRenew: true }).autoRenew, true);
  // A new period starts clean.
  const next = { purchaseDate: 101, signedDate: 1 };
  assert.equal(mergeApple(stored, next), next);
  assert.equal(mergeApple(undefined, next), next);
});

test("an Apple entitlement lapses by the clock, with grace and revocation", () => {
  assert.equal(appleActive(undefined, 10), false);
  assert.equal(appleActive({ expiresAt: 11 }, 10), true);
  assert.equal(appleActive({ expiresAt: 10 }, 10), false);
  assert.equal(appleActive({ expiresAt: 5, graceExpiresAt: 11 }, 10), true);
  assert.equal(appleActive({ expiresAt: 11, revokedAt: 1 }, 10), false);
});
