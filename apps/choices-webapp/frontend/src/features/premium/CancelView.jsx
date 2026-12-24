import React, { useEffect, useState } from "react";
import { cancelSubscription } from "@/lib/api.js";
import { authEnabled, hasSession } from "@/lib/auth.js";
import { useMe, invalidateMe } from "@/hooks/useMe.js";
import Button from "@/components/Button.jsx";
import NavButton from "@/components/NavButton.jsx";
import { isNative } from "@/lib/platform.js";
import ManageAppleSubscription from "@/features/premium/ManageAppleSubscription.jsx";

// The cute unsubscribe page (reached from the Premium badge). Cutty makes a
// cheeky plea, then a single Confirm sets cancel_at_period_end at Stripe — the
// member keeps Premium until the paid period ends. Apple-billed members are
// sent to Apple instead, and the iOS app never offers a Stripe cancel.
export default function CancelView() {
  const signedIn = hasSession();
  const { me, loading: meLoading } = useMe();
  const [phase, setPhase] = useState("confirm"); // confirm | busy | done
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const premiumActive =
    me && ["active", "past_due"].includes(me.premium?.status);
  const alreadyCanceling = me?.premium?.cancelAtPeriodEnd;
  // Only "loading" while we're genuinely fetching (signed in). A guest never
  // fetches (useMe hard-returns), so it falls straight through to the
  // not-premium state.
  const loading = authEnabled && signedIn && meLoading;

  const appleBilled = me?.premium?.source === "apple";
  const leaveNative = isNative && !loading && !appleBilled;
  useEffect(() => {
    if (leaveNative) window.location.replace("#/premium");
  }, [leaveNative]);

  async function confirmCancel() {
    setPhase("busy");
    setError(null);
    try {
      const res = await cancelSubscription();
      invalidateMe();
      setResult(res);
      setPhase("done");
    } catch (err) {
      setError(err.message);
      setPhase("confirm");
    }
  }

  const fmt = (ms) => (ms ? new Date(ms).toLocaleDateString() : null);

  if (leaveNative) return null;

  return (
    <div className="container cancel-view">
      <img
        className="cutty"
        src="/cutty.png"
        alt="Cutty the raccoon, looking hopeful"
        width="220"
        height="220"
      />

      {phase === "done" ? (
        <>
          <h1>Okay… I'll put the knife down.</h1>
          <p>
            {result?.currentPeriodEnd
              ? `You'll keep Premium until ${fmt(result.currentPeriodEnd)} — nothing changes before then.`
              : "Your Premium is set to cancel at the end of your billing period."}
          </p>
          <p className="muted">Change your mind? You can resubscribe anytime.</p>
          <NavButton variant="primary" href="#/premium">
            Back to my games
          </NavButton>
        </>
      ) : loading ? (
        <p className="muted" aria-busy="true">Loading…</p>
      ) : appleBilled ? (
        <>
          <h1>Billed by Apple</h1>
          <p className="muted">
            Manage or cancel Premium in your App Store subscriptions.
          </p>
          <ManageAppleSubscription />
          <NavButton variant="primary" href="#/premium">
            Back to my games
          </NavButton>
        </>
      ) : !premiumActive ? (
        <>
          <h1>Nothing to cancel</h1>
          <p className="muted">You're not on Premium right now.</p>
          <NavButton variant="primary" href="#/premium">
            Back to my games
          </NavButton>
        </>
      ) : alreadyCanceling ? (
        <>
          <h1>You're all set</h1>
          <p>
            {me.premium?.currentPeriodEnd
              ? `Your Premium is already ending on ${fmt(me.premium.currentPeriodEnd)}.`
              : "Your Premium is already set to cancel at period end."}
          </p>
          <NavButton variant="primary" href="#/premium">
            Back to my games
          </NavButton>
        </>
      ) : (
        <>
          <h1>Leaving so soon?</h1>
          <p className="cancel-quote">
            “Aw, c'mon — I was just getting warmed up. Keep me around and I'll
            keep your streak safe. Promise.”
            <span className="cancel-sign">— Cutty</span>
          </p>
          <p className="muted">
            You'll keep Premium until the end of your billing period, so there's
            no immediate loss.
          </p>
          {error && <p className="error">{error}</p>}
          <div className="cancel-actions">
            <NavButton variant="primary" href="#/premium">
              Never mind, keep Premium
            </NavButton>
            <Button
              variant="danger"
              busy={phase === "busy"}
              onClick={confirmCancel}
            >
              {phase === "busy" ? "Canceling…" : "Confirm cancel"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
