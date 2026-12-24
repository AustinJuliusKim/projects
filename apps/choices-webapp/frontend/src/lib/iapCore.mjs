// App Store purchase flow against an injected @capgo/native-purchases.
//
// The rule everything here keeps: a StoreKit transaction is finished only
// after the server accepted it. Anything unfinished comes back on the next
// launch, so a failed sync is retried rather than lost.

const MAX_PER_SYNC = 10; // server contract

export function iapAvailable({ isNative, authEnabled, monthly, annual }) {
  return Boolean(isNative && authEnabled && monthly && annual);
}

// StoreKit period -> "month", "year", "3 months". Units: 0 day .. 3 year.
export function periodLabel(period) {
  const unit = ["day", "week", "month", "year"][period?.unit];
  const n = period?.numberOfUnits;
  if (!unit || !n) return "";
  return n === 1 ? unit : `${n} ${unit}s`;
}

// loadPlugin resolves the module ({ NativePurchases }), never the plugin
// itself: awaiting a Capacitor plugin proxy treats it as a thenable.
export function createIap({ loadPlugin, sync, productIds, getSub, onSynced = () => {} }) {
  const ids = [productIds.monthly, productIds.annual];
  const ours = (t) => ids.includes(t?.productIdentifier) && Boolean(t.jwsRepresentation);

  async function finish(plugin, transactionId) {
    try {
      await plugin.finishTransaction({ transactionId });
    } catch {
      // Already accepted server-side; a re-send next launch is harmless.
    }
  }

  async function loadProducts() {
    const { NativePurchases } = await loadPlugin();
    const { products } = await NativePurchases.getProducts({
      productIdentifiers: ids,
      productType: "subs",
    });
    const byId = (id) => products.find((p) => p.identifier === id);
    const monthly = byId(productIds.monthly);
    const annual = byId(productIds.annual);
    if (!monthly || !annual) throw new Error("Products unavailable");
    return { monthly, annual };
  }

  // { status: "purchased" | "cancelled" | "pending" }. Throws on real failures.
  async function buy(productIdentifier) {
    const sub = getSub();
    if (!sub) throw new Error("Sign in first");
    const { NativePurchases } = await loadPlugin();
    let txn;
    try {
      txn = await NativePurchases.purchaseProduct({
        productIdentifier,
        productType: "subs",
        appAccountToken: sub,
        autoAcknowledgePurchases: false,
      });
    } catch (err) {
      // The plugin only offers messages ("User cancelled", "Transaction pending").
      if (/cancel/i.test(err?.message)) return { status: "cancelled" };
      if (/pending/i.test(err?.message)) return { status: "pending" };
      throw err;
    }
    if (!txn?.jwsRepresentation) throw new Error("The App Store returned no signed transaction");
    const res = await sync([txn.jwsRepresentation]);
    await finish(NativePurchases, txn.transactionId);
    onSynced(res);
    return { status: "purchased", ...res };
  }

  // Sends what the device owns plus anything still unfinished. restore asks
  // the App Store to refresh first (may prompt for the Apple Account).
  async function syncOwned({ restore = false } = {}) {
    if (!getSub()) return { status: "signed_out" };
    const { NativePurchases } = await loadPlugin();
    if (restore) {
      try {
        await NativePurchases.restorePurchases();
      } catch (err) {
        if (/cancel/i.test(err?.message)) return { status: "cancelled" };
        throw err;
      }
    }
    const { purchases } = await NativePurchases.getPurchases({
      productType: "subs",
      onlyCurrentEntitlements: true,
    });
    const { transactions } = await NativePurchases.getUnfinishedTransactions();
    const unfinished = new Set(transactions.filter(ours).map((t) => t.transactionId));
    const byId = new Map(
      [...purchases, ...transactions].filter(ours).map((t) => [t.transactionId, t])
    );
    const batch = [...byId.values()]
      .sort((a, b) => String(b.purchaseDate).localeCompare(String(a.purchaseDate)))
      .slice(0, MAX_PER_SYNC);
    if (batch.length === 0) return { status: "nothing" };
    const res = await sync(batch.map((t) => t.jwsRepresentation));
    for (const t of batch) {
      if (unfinished.has(t.transactionId)) await finish(NativePurchases, t.transactionId);
    }
    onSynced(res);
    return { status: "synced", ...res };
  }

  // Out-of-band transactions: renewals, Ask to Buy approvals, refunds.
  async function handleUpdate(txn) {
    if (!getSub() || !ours(txn)) return;
    const { NativePurchases } = await loadPlugin();
    const res = await sync([txn.jwsRepresentation]);
    await finish(NativePurchases, txn.transactionId);
    onSynced(res);
  }

  async function listen() {
    const { NativePurchases } = await loadPlugin();
    await NativePurchases.configure({ autoFinishTransactions: false });
    await NativePurchases.addListener("transactionUpdated", (txn) => {
      // Background path: failures (including another account's 409) are
      // silent, and the transaction stays unfinished.
      handleUpdate(txn).catch(() => {});
    });
  }

  return { loadProducts, buy, syncOwned, handleUpdate, listen };
}
