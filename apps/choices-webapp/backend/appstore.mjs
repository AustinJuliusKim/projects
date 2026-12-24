// Apple in-app purchase: verification of StoreKit / App Store Server
// Notification signed data, and the pure entitlement rules. Apple's data lives
// in USER#.applePremium and is never mixed into Stripe's `premium`.
import { createHash } from "node:crypto";
import { BillingError } from "./billing.mjs";

// SHA-256 of the Apple Root CA G3 certificate (support.apple.com/126047). The
// chain's root ships inside each JWS, so pinning its hash replaces committing
// the certificate.
export const APPLE_ROOT_G3_SHA256 =
  "63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179";

// The library's own revocation-check timeout (30s) outlasts the Lambda's.
const VERIFY_TIMEOUT_MS = 6000;

let trust = {};
let verifiers = new Map();
let lib = null;

export function iapEnabled() {
  return Boolean(
    process.env.APPLE_IAP_PRODUCT_MONTHLY &&
      process.env.APPLE_IAP_PRODUCT_ANNUAL &&
      process.env.APPLE_BUNDLE_ID &&
      /^\d+$/.test(process.env.APPLE_APP_ID ?? "")
  );
}

export const planForProduct = (productId) =>
  productId === process.env.APPLE_IAP_PRODUCT_MONTHLY ? "monthly" : "annual";

// --- Entitlement (pure) ---

// Computed from time, so a subscription lapses even if a webhook is missed.
export function appleActive(apple, now = Date.now()) {
  if (!apple || apple.revokedAt) return false;
  return appleEndsAt(apple) > now;
}

export const appleEndsAt = (apple) =>
  Math.max(apple.expiresAt ?? 0, apple.graceExpiresAt ?? 0);

// Returns `stored` itself when the incoming data is stale. purchaseDate orders
// first because StoreKit re-signs old transactions with a fresh signedDate.
export function mergeApple(stored, incoming) {
  if (!stored) return incoming;
  if (incoming.purchaseDate < stored.purchaseDate) return stored;
  if (incoming.purchaseDate > stored.purchaseDate) return incoming;
  if (incoming.signedDate < stored.signedDate) return stored;
  // A device transaction carries no renewal info: keep what we already know.
  return {
    ...incoming,
    autoRenew: incoming.autoRenew ?? stored.autoRenew,
    graceExpiresAt: incoming.graceExpiresAt ?? stored.graceExpiresAt,
  };
}

// --- Verification ---

const badTransaction = () =>
  new BillingError(400, "Couldn't verify that purchase.", "BAD_TRANSACTION");
const unavailable = () =>
  new BillingError(502, "Couldn't reach Apple. Try again.", "APPLE_UNAVAILABLE");

function segment(jws, index) {
  try {
    return JSON.parse(Buffer.from(jws.split(".")[index], "base64url").toString("utf8")) ?? {};
  } catch {
    throw badTransaction();
  }
}

// The chain's last certificate, only if it is the pinned root.
function pinnedRoot(jws) {
  const chain = segment(jws, 0).x5c;
  if (!Array.isArray(chain) || chain.length !== 3) throw badTransaction();
  const der = Buffer.from(String(chain[2]), "base64");
  const hash = createHash("sha256").update(der).digest("hex").toUpperCase();
  if (hash !== (trust.pin ?? APPLE_ROOT_G3_SHA256)) throw badTransaction();
  return der;
}

// `environment` comes from the unverified payload and only picks the verifier,
// which then checks the signed data says the same.
async function verify(jws, method, environment) {
  const allowed =
    environment === "Production" ||
    (environment === "Sandbox" && process.env.APPLE_IAP_ALLOW_SANDBOX === "true");
  if (!allowed || typeof jws !== "string") throw badTransaction();
  const root = pinnedRoot(jws);
  // Loaded on first use so a stack without IAP never pays for it.
  lib ??= await import("@apple/app-store-server-library").then((m) => m.default ?? m);

  const bundleId = process.env.APPLE_BUNDLE_ID;
  const appId = Number(process.env.APPLE_APP_ID);
  const key = `${environment}:${bundleId}:${appId}`;
  // Reused across invocations for the library's certificate-check cache.
  if (!verifiers.has(key)) {
    verifiers.set(
      key,
      new lib.SignedDataVerifier(
        [root],
        trust.onlineChecks ?? true,
        environment,
        bundleId,
        environment === "Production" ? appId : undefined
      )
    );
  }

  let timer;
  try {
    return await Promise.race([
      verifiers.get(key)[method](jws),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(unavailable()), VERIFY_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    if (err instanceof BillingError) throw err;
    if (err?.status === lib.VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) {
      throw unavailable();
    }
    throw badTransaction();
  } finally {
    clearTimeout(timer);
  }
}

// The stored shape, or null for anything but a subscription to our products.
function toRecord(tx) {
  const products = [
    process.env.APPLE_IAP_PRODUCT_MONTHLY,
    process.env.APPLE_IAP_PRODUCT_ANNUAL,
  ];
  if (tx.type !== "Auto-Renewable Subscription" || !products.includes(tx.productId)) return null;
  const { originalTransactionId, productId, purchaseDate, expiresDate, signedDate } = tx;
  if (!originalTransactionId || ![purchaseDate, expiresDate, signedDate].every(Number.isFinite)) {
    return null;
  }
  return {
    originalTransactionId,
    productId,
    purchaseDate,
    expiresAt: expiresDate,
    revokedAt: tx.revocationDate,
    signedDate,
    sandbox: tx.environment === "Sandbox" ? true : undefined,
  };
}

// A transaction JWS sent by the device. Throws unless it is one of ours.
export async function verifyTransaction(jws) {
  if (typeof jws !== "string") throw badTransaction();
  const environment = segment(jws, 1).environment;
  const record = toRecord(await verify(jws, "verifyAndDecodeTransaction", environment));
  if (!record) throw badTransaction();
  return record;
}

// An App Store Server Notification V2. `record` is null when there is nothing
// to apply (TEST, or a product that isn't ours).
export async function verifyNotification(signedPayload) {
  if (typeof signedPayload !== "string") throw badTransaction();
  const peek = segment(signedPayload, 1);
  const environment = (peek.data ?? peek.summary)?.environment;
  const notification = await verify(signedPayload, "verifyAndDecodeNotification", environment);
  const { signedTransactionInfo, signedRenewalInfo } = notification.data ?? {};
  const result = { type: notification.notificationType, environment, record: null };
  if (!signedTransactionInfo) return result;

  const tx = await verify(signedTransactionInfo, "verifyAndDecodeTransaction", environment);
  const record = toRecord(tx);
  if (!record) return result;
  if (signedRenewalInfo) {
    const renewal = await verify(signedRenewalInfo, "verifyAndDecodeRenewalInfo", environment);
    if (renewal.originalTransactionId !== record.originalTransactionId) throw badTransaction();
    if (renewal.autoRenewStatus != null) record.autoRenew = renewal.autoRenewStatus === 1;
    record.graceExpiresAt = renewal.gracePeriodExpiresDate;
  }
  return { ...result, record, appAccountToken: tx.appAccountToken };
}

// Test hook: trust a locally generated chain ({ pin, onlineChecks: false });
// call with nothing to restore the real pin.
export function _setAppStoreTrustForTests(overrides) {
  trust = overrides ?? {};
  verifiers = new Map();
}
