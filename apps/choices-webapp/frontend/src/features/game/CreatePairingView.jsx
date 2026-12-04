import React, { useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { createPairing, claimSeat, linkClick, fillMyFour } from "@/lib/api.js";
import { hasSession } from "@/lib/auth.js";
import { saveIdentity } from "@/lib/storage.js";
import { enablePush, pushSupported } from "@/lib/push.js";
import { shareInvite, armAutoShare } from "@/features/game/invite.js";
import { useFlag } from "@/lib/flags.jsx";
import IosInstallHint from "@/components/IosInstallHint.jsx";
import TipJar, { PremiumTease } from "@/features/premium/support.jsx";
import ChoiceForm from "@/features/game/ChoiceForm.jsx";
import FillMyFour from "@/features/game/FillMyFour.jsx";
import Button from "@/components/Button.jsx";

export default function CreatePairingView({ onReady }) {
  const uxPass = useFlag("release_ux_pass");
  const [choices, setChoices] = useState(["", "", "", ""]);
  // { pairingId, code, ux } — ux records the flow chosen at submit time so a
  // late flag hydration can't flip the branch under an existing pairing.
  const [created, setCreated] = useState(null);
  const [claimFailed, setClaimFailed] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [premiumInterest, setPremiumInterest] = useState(false);

  const setChoice = (i, v) =>
    setChoices((cs) => cs.map((c, j) => (j === i ? v : c)));

  // Whether the 4 came from "Fill my 4" (game_created event provenance).
  const filledRef = useRef(false);

  // Claim the creator's Host seat for `code`, save identity, enable push.
  // Throws on failure; callers decide how to surface it.
  async function claimAsHost(code) {
    const res = await claimSeat(code, "A");
    saveIdentity({ pairingId: res.pairingId, role: "A", token: res.token, code: res.code });
    if (pushSupported()) {
      enablePush(res.pairingId, "A", res.token).catch(() => {});
    }
    return res;
  }

  // release_ux_pass: claim A and go straight to the board. If the claim
  // fails the pairing already exists, so keep `created` and offer a retry
  // with the same code instead of making a second pairing.
  async function claimAndEnter(code) {
    setError(null);
    setBusy(true);
    try {
      const res = await claimAsHost(code);
      armAutoShare(res.pairingId);
      if (onReady) onReady();
    } catch (err) {
      setError(err.message);
      setClaimFailed(true);
      setBusy(false);
    }
  }

  async function onCreate(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    let res;
    try {
      res = await createPairing(
        choices.map((c) => c.trim()),
        filledRef.current ? "fill4" : undefined
      );
    } catch (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    if (uxPass) {
      setCreated({ pairingId: res.pairingId, code: res.code, ux: true });
      await claimAndEnter(res.code);
      return;
    }
    // No identity yet — the creator claims the Host seat below.
    setCreated({ pairingId: res.pairingId, code: res.code, ux: false });
    setBusy(false);
  }

  async function onContinueAsHost() {
    setError(null);
    setBusy(true);
    try {
      const res = await claimAsHost(created.code);
      // The tease is tapped before a seat exists — report interest now that
      // we have a token (fire-and-forget, never blocks entering the game).
      if (premiumInterest) {
        linkClick(
          res.pairingId,
          "A",
          res.token,
          res.state.gameNumber,
          "premium-interest"
        ).catch(() => {});
      }
      if (onReady) onReady();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (created?.ux && claimFailed) {
    // The claim failed (success unmounts this view). claimFailed stays set
    // until a retry succeeds, so the screen holds while "Opening…" shows.
    return (
      <div className="container">
        <h1>Almost there</h1>
        <p className="muted">
          Your game was created, but we couldn't open it on this device. Keep
          this code and try again.
        </p>
        <div className="code-display">{created.code}</div>
        {error && <p className="error">{error}</p>}
        <Button variant="primary" onClick={() => claimAndEnter(created.code)} busy={busy}>
          {busy ? "Opening…" : "Try again"}
        </Button>
      </div>
    );
  }

  if (created && !created.ux) {
    return (
      <div className="container">
        <h1>Game created</h1>
        <p className="muted">
          Give them Choices: share this code. They tap “Enter a game code,”
          pick “I was invited,” and cut first.
        </p>

        <div className="code-display">{created.code}</div>

        <Button onClick={() => shareInvite(created.code)} icon={Share2}>
          Share invite
        </Button>
        <Button variant="primary" onClick={onContinueAsHost} busy={busy}>
          {busy ? "Setting up…" : "Continue as Host →"}
        </Button>
        {error && <p className="error">{error}</p>}

        <TipJar />
        <PremiumTease onInterest={() => setPremiumInterest(true)} />

        <IosInstallHint />
      </div>
    );
  }

  return (
    <div className="container">
      <h1>Pick your choices</h1>
      <p className="muted">
        Give them Choices. You take turns cutting — the last one standing is
        dinner.
      </p>
      <ChoiceForm
        choices={choices}
        busy={busy}
        error={error}
        onSubmit={onCreate}
        onChoiceChange={setChoice}
        onAddChoice={() => setChoices((cs) => [...cs, ""])}
        onRemoveChoice={(i) => setChoices((cs) => cs.filter((_, j) => j !== i))}
        onClearAll={() => {
          filledRef.current = false;
          setChoices(["", "", "", ""]);
        }}
        submitLabel={busy ? "Creating…" : "Create game"}
        header={
          <FillMyFour
            signedIn={hasSession()}
            request={(occasion) => fillMyFour({ occasion })}
            onFill={(cs) => {
              filledRef.current = true;
              setChoices(cs);
            }}
          />
        }
      />
    </div>
  );
}
