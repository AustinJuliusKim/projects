import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { createCheckoutSession, createPortalSession, track } from "@/lib/api.js";
import { hasSession } from "@/lib/auth.js";
import { isNative } from "@/lib/platform.js";
import SignInButtons from "@/features/account/SignInButtons.jsx";
import ManageAppleSubscription from "@/features/premium/ManageAppleSubscription.jsx";
import OtherSignInHint from "@/features/premium/OtherSignInHint.jsx";
import { useMe } from "@/hooks/useMe.js";
import { useFlag, useFlagsHydrated } from "@/lib/flags.jsx";
import Button from "@/components/Button.jsx";
import NavButton from "@/components/NavButton.jsx";
import LegalLink from "@/components/LegalLink.jsx";
import PremiumSkeleton from "@/features/premium/PremiumSkeleton.jsx";

// iOS only, so split out of the web bundle.
const NativePaywall = React.lazy(() => import("@/features/premium/NativePaywall.jsx"));

const PLANS = {
  monthly: { label: "Monthly", price: "$2.99/mo" },
  annual: { label: "Yearly", price: "$24/yr", note: "2 months free" },
};
// Same as the App Store, behind release_launch_price. The amounts charged live
// in Stripe, so these must match the launch price ids there.
const LAUNCH_PLANS = {
  monthly: { label: "Monthly", price: "$4.99/mo" },
  annual: { label: "Yearly", price: "$29.99/yr", note: "Save about 50%" },
};

// Premium tab. Apple 3.1.1 forbids pointing at external payment from the iOS
// app, so native sells only through the App Store (NativePaywall) and shows no
// Stripe price, checkout or portal; entitlements bought on the web still work
// there (3.1.3).
export default function PremiumView() {
  const signedIn = hasSession();
  const replayLoop = useFlag("release_replay_loop");
  const launchPrice = useFlag("release_launch_price");
  const pricesReady = useFlagsHydrated();
  const plans = launchPrice ? LAUNCH_PLANS : PLANS;
  const { me, refresh, loading } = useMe();
  const [plan, setPlan] = useState("annual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const justUpgraded = window.location.hash.includes("upgraded=1");

  // Checkout finished but the webhook may not have landed yet — force one
  // fresh getMe so the premium badge appears the moment it has.
  useEffect(() => {
    if (justUpgraded && signedIn) refresh({ force: true }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justUpgraded, signedIn]);

  const premiumActive =
    signedIn && ["active", "past_due"].includes(me?.premium?.status);

  // paywall_viewed (bundle C): fires once the not-premium paywall actually
  // renders for a signed-in account with billing available. Reuses the
  // existing "account" enum surface — this tab is that surface's successor.
  useEffect(() => {
    // Native fires it from NativePaywall, once the store's prices are up.
    if (!isNative && signedIn && me && !premiumActive && me.billingAvailable) {
      track("paywall_viewed", { surface: "account" });
    }
  }, [signedIn, me, premiumActive]);

  async function go(fn, arg) {
    setBusy(true);
    setError(null);
    try {
      const { url } = await fn(arg);
      window.location.assign(url);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  // Wait for the fetch before deciding pitch vs. badge — otherwise a premium
  // member would flash the upsell for a beat before flipping to their badge.
  if (signedIn && loading && !me) {
    return (
      <div className="container" aria-busy="true">
        <h1>Premium</h1>
        <PremiumSkeleton />
      </div>
    );
  }

  if (premiumActive) {
    const p = me.premium ?? {};
    const renews = p.currentPeriodEnd
      ? new Date(p.currentPeriodEnd).toLocaleDateString()
      : null;
    const status = p.cancelAtPeriodEnd
      ? renews
        ? `Premium until ${renews}`
        : "Premium — canceling at period end"
      : renews
      ? `Renews ${renews}`
      : "Thanks for the support!";
    return (
      <div className="container">
        <h1>Premium</h1>
        <div className="premium-badge">
          <span className="premium-badge-crest" aria-hidden="true">
            <Sparkles size={22} strokeWidth={1.8} />
          </span>
          <div className="premium-badge-body">
            <div className="premium-badge-title">Premium</div>
            <div className="premium-badge-sub">{status}</div>
          </div>
          {/* Apple subscriptions are managed with Apple, never Stripe. */}
          {p.source === "apple" ? (
            <div className="premium-badge-actions">
              <ManageAppleSubscription />
            </div>
          ) : (
            !isNative && (
              <div className="premium-badge-actions">
                <Button
                  variant="ghost"
                  busy={busy}
                  onClick={() => go(createPortalSession)}
                >
                  Manage billing
                </Button>
                {!p.cancelAtPeriodEnd && (
                  <NavButton variant="ghost" href="#/cancel">
                    Cancel subscription
                  </NavButton>
                )}
              </div>
            )
          )}
          {/* Stripe is showing, but Apple is billing too. Shown on native,
              so it names neither Stripe nor the website. */}
          {p.source !== "apple" && me.appleSubscription && (
            <>
              <p className="premium-badge-sub premium-badge-note">
                You also have an App Store subscription. Cancel one so you don't
                pay twice.
              </p>
              <div className="premium-badge-actions">
                <ManageAppleSubscription />
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    );
  }

  // me is loaded and not premium: a signed-in free account.
  const signedInFree = signedIn && !!me;

  if (isNative) {
    return (
      <React.Suspense fallback={null}>
        <NativePaywall
          signedIn={signedIn}
          signedInFree={signedInFree}
          replayLoop={replayLoop}
        />
      </React.Suspense>
    );
  }

  if (justUpgraded) {
    return (
      <div className="container">
        <h1>Premium</h1>
        <div className="premium-box">
          <p className="muted">Payment received — activating your Premium…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <h1>Premium</h1>
      <p>
        <Sparkles className="ico-inline" size={16} strokeWidth={1.8} aria-hidden="true" />
        <strong>Go Premium</strong> — your full streak, complete history,
        near-me suggestions{replayLoop ? "." : ", and dealing the next 4 without waiting your turn."}
      </p>

      <div className="plan-cards">
        {Object.entries(plans).map(([id, p]) => (
          <button
            key={id}
            type="button"
            className={`plan-card${plan === id ? " selected" : ""}`}
            aria-pressed={plan === id}
            onClick={() => setPlan(id)}
          >
            <span>{p.label}</span>
            <span className="plan-price">{pricesReady ? p.price : "…"}</span>
            {pricesReady && p.note && <span className="plan-note">{p.note}</span>}
          </button>
        ))}
      </div>

      {signedIn ? (
        <Button
          variant="primary"
          busy={busy}
          disabled={!pricesReady}
          onClick={() => go(createCheckoutSession, { plan, launchPrice })}
        >
          Continue{pricesReady && ` — ${plans[plan].price}`}
        </Button>
      ) : (
        <SignInButtons label="Sign in to go Premium" />
      )}
      {error && <p className="error">{error}</p>}
      {signedInFree && <OtherSignInHint />}
      <p className="muted legal-line">
        <LegalLink page="terms">Terms</LegalLink> ·{" "}
        <LegalLink page="privacy">Privacy policy</LegalLink>
      </p>
    </div>
  );
}
