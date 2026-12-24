import { test } from "node:test";
import assert from "node:assert/strict";
import { createIap, iapAvailable, periodLabel } from "./iapCore.mjs";

const productIds = { monthly: "m", annual: "a" };
const txn = (id, extra = {}) => ({
  transactionId: id,
  productIdentifier: "m",
  jwsRepresentation: `jws-${id}`,
  purchaseDate: `2026-01-0${id}T00:00:00Z`,
  ...extra,
});

function setup({ purchase = async () => txn("1"), owned = [], unfinished = [], syncError, sub = "sub-1" } = {}) {
  const log = [];
  const NativePurchases = {
    purchaseProduct: async (o) => (log.push(["purchase", o]), purchase()),
    finishTransaction: async ({ transactionId }) => log.push(["finish", transactionId]),
    getPurchases: async () => ({ purchases: owned }),
    getUnfinishedTransactions: async () => ({ transactions: unfinished }),
    restorePurchases: async () => log.push(["restore"]),
  };
  const iap = createIap({
    loadPlugin: async () => ({ NativePurchases }),
    sync: async (jws) => {
      log.push(["sync", jws]);
      if (syncError) throw syncError;
      return { premium: { status: "active" }, applied: true };
    },
    productIds,
    getSub: () => sub,
  });
  return { iap, log, names: () => log.map((l) => l[0]) };
}

test("availability needs native, auth and both products", () => {
  const all = { isNative: true, authEnabled: true, monthly: "m", annual: "a" };
  assert.equal(iapAvailable(all), true);
  for (const key of Object.keys(all)) assert.equal(iapAvailable({ ...all, [key]: "" }), false, key);
});

test("periodLabel reads StoreKit periods", () => {
  assert.equal(periodLabel({ numberOfUnits: 1, unit: 2 }), "month");
  assert.equal(periodLabel({ numberOfUnits: 3, unit: 2 }), "3 months");
  assert.equal(periodLabel({ numberOfUnits: 1, unit: 3 }), "year");
  assert.equal(periodLabel(undefined), "");
});

test("buy tags the account and finishes only after the server accepts", async () => {
  const { iap, log, names } = setup();
  assert.equal((await iap.buy("m")).status, "purchased");
  assert.deepEqual(names(), ["purchase", "sync", "finish"]);
  assert.equal(log[0][1].appAccountToken, "sub-1");
  assert.equal(log[0][1].autoAcknowledgePurchases, false);
});

test("buy leaves the transaction unfinished when the server rejects", async () => {
  const { iap, names } = setup({ syncError: new Error("502") });
  await assert.rejects(iap.buy("m"), /502/);
  assert.deepEqual(names(), ["purchase", "sync"]);
});

test("cancel and Ask to Buy are statuses, not errors", async () => {
  for (const [message, status] of [["User cancelled", "cancelled"], ["Transaction pending", "pending"]]) {
    const { iap, names } = setup({ purchase: async () => Promise.reject(new Error(message)) });
    assert.equal((await iap.buy("m")).status, status);
    assert.deepEqual(names(), ["purchase"]);
  }
});

test("syncOwned sends owned and unfinished once each, finishing only unfinished", async () => {
  const { iap, log } = setup({
    owned: [txn("1"), txn("2"), txn("3", { productIdentifier: "other" })],
    unfinished: [txn("2")],
  });
  assert.equal((await iap.syncOwned()).status, "synced");
  assert.deepEqual(log, [["sync", ["jws-2", "jws-1"]], ["finish", "2"]]);
});

test("syncOwned caps the batch at the server's 10", async () => {
  const owned = Array.from({ length: 12 }, (_, i) => txn(String(i + 10)));
  const { iap, log } = setup({ owned });
  await iap.syncOwned();
  assert.equal(log[0][1].length, 10);
});

test("syncOwned: nothing to send, signed out, and failure", async () => {
  assert.equal((await setup().iap.syncOwned()).status, "nothing");
  assert.equal((await setup({ sub: null }).iap.syncOwned()).status, "signed_out");
  const failed = setup({ unfinished: [txn("1")], syncError: new Error("409") });
  await assert.rejects(failed.iap.syncOwned({ restore: true }), /409/);
  assert.deepEqual(failed.names(), ["restore", "sync"]);
});

test("handleUpdate finishes after sync and ignores foreign products", async () => {
  const { iap, names } = setup();
  await iap.handleUpdate(txn("1", { productIdentifier: "other" }));
  await iap.handleUpdate(txn("1"));
  assert.deepEqual(names(), ["sync", "finish"]);
});
