import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { iap } from "@/lib/iap.js";
import { periodLabel } from "@/lib/iapCore.mjs";
import { track } from "@/lib/api.js";
import Button from "@/components/Button.jsx";
import LegalLink from "@/components/LegalLink.jsx";
import SignInButtons from "@/features/account/SignInButtons.jsx";
import PremiumSkeleton from "@/features/premium/PremiumSkeleton.jsx";
import OtherSignInHint from "@/features/premium/OtherSignInHint.jsx";

const PLAN_LABELS = { monthly: "Monthly", annual: "Yearly" };

// The iOS paywall. Every price, currency and period comes from StoreKit; none
// is ever typed here.
export default function NativePaywall({ signedIn, signedInFree, replayLoop }) {
  const [products, setProducts] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [plan, setPlan] = useState("annual");
  const [busy, setBusy] = useState(null); // "buy" | "restore"
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    setLoadFailed(false);
    iap
      .loadProducts()
      .then((p) => live && setProducts(p))
      .catch(() => live && setLoadFailed(true));
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (signedIn && products) track("paywall_viewed", { surface: "account" });
  }, [signedIn, products]);

  // On success the getMe reload swaps this screen for the member badge.
  async function run(kind, action) {
    setBusy(kind);
    setNote(null);
    setError(null);
    try {
      setNote(await action());
    } catch (err) {
      setError(
        err.code === "APPLE_SUB_IN_USE"
          ? err.message
          : `${err.message}. If you were charged, tap Restore purchases to try again.`
      );
    } finally {
      setBusy(null);
    }
  }

  const buy = () =>
    run("buy", async () => {
      const res = await iap.buy(products[plan].identifier);
      return res.status === "pending"
        ? "Your purchase is waiting for approval. Premium turns on once it's approved."
        : null;
    });

  const restore = () =>
    run("restore", async () => {
      if (!signedIn) return "Sign in first, then restore your purchases.";
      const res = await iap.syncOwned({ restore: true });
      if (res.status === "cancelled") return null;
      return res.premium?.status === "active" ? null : "No active subscription to restore.";
    });

  const price = (p) => {
    const period = periodLabel(p.subscriptionPeriod);
    return period ? `${p.priceString} / ${period}` : p.priceString;
  };

  return (
    <div className="container">
      <h1>Premium</h1>
      <p>
        <Sparkles className="ico-inline" size={16} strokeWidth={1.8} aria-hidden="true" />
        <strong>Go Premium</strong> — your full streak, complete history,
        near-me suggestions{replayLoop ? "." : ", and dealing the next 4 without waiting your turn."}
      </p>

      {products ? (
        <>
          <div className="plan-cards">
            {Object.entries(PLAN_LABELS).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`plan-card${plan === id ? " selected" : ""}`}
                aria-pressed={plan === id}
                onClick={() => setPlan(id)}
              >
                <span>{products[id].title || label}</span>
                <span className="plan-price">{price(products[id])}</span>
              </button>
            ))}
          </div>
          {signedIn ? (
            <Button variant="primary" busy={busy === "buy"} disabled={!!busy} onClick={buy}>
              Subscribe — {price(products[plan])}
            </Button>
          ) : (
            <SignInButtons label="Sign in to go Premium" />
          )}
        </>
      ) : loadFailed ? (
        <div className="premium-box">
          <p className="muted">Couldn't load subscriptions from the App Store.</p>
          <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
        </div>
      ) : (
        <PremiumSkeleton />
      )}

      <Button variant="ghost" busy={busy === "restore"} disabled={!!busy} onClick={restore}>
        Restore purchases
      </Button>
      {note && <p className="muted">{note}</p>}
      {error && <p className="error">{error}</p>}
      {signedInFree && <OtherSignInHint />}
      <p className="muted legal-line">
        Payment is charged to your Apple Account. The subscription renews
        automatically until cancelled at least 24 hours before the current
        period ends. Manage or cancel it in your App Store settings.
      </p>
      <p className="muted legal-line">
        <LegalLink page="terms" className="link-btn">Terms</LegalLink> ·{" "}
        <LegalLink page="privacy" className="link-btn">Privacy policy</LegalLink>
      </p>
    </div>
  );
}
