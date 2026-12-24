// App Store purchases, wired to the build config (logic in iapCore.mjs).
import { authEnabled, hasSession, getProfile } from "@/lib/auth.js";
import { syncApplePurchases } from "@/lib/api.js";
import { isNative, isAndroidApp } from "@/lib/platform.js";
import { createIap, iapAvailable } from "@/lib/iapCore.mjs";
import { reloadMe } from "@/hooks/useMe.js";

const productIds = {
  monthly: import.meta.env.VITE_IAP_PRODUCT_MONTHLY || "",
  annual: import.meta.env.VITE_IAP_PRODUCT_ANNUAL || "",
};

export const iapEnabled = iapAvailable({ isNative, authEnabled, ...productIds });

// Whether Premium is surfaced at all. Native may only sell through the App
// Store (3.1.1), so without it there are no Premium tabs, links or upsells.
// The Android app sells nothing until Play Billing is built.
export const premiumEnabled = isNative ? iapEnabled : authEnabled && !isAndroidApp;

const currentSub = () => (hasSession() ? getProfile()?.sub ?? null : null);

export const iap = createIap({
  // Dynamic so the web bundle never carries the plugin.
  loadPlugin: () => import("@capgo/native-purchases"),
  sync: syncApplePurchases,
  productIds,
  getSub: currentSub,
  onSynced: () => reloadMe().catch(() => {}),
});

let listening = false;
let syncedSub = null;

// Call at boot and after a sign-in: listens once, and quietly syncs what the
// device owns once per launch per account.
export function startIapSync() {
  if (!iapEnabled) return;
  if (!listening) {
    listening = true;
    iap.listen().catch(() => {});
  }
  const sub = currentSub();
  if (sub && sub !== syncedSub) {
    syncedSub = sub;
    iap.syncOwned().catch(() => {});
  }
}
