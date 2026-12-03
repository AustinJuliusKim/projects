import React, { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import Button from "@/components/Button.jsx";
import { shareInvite, autoShareInvite } from "@/features/game/invite.js";
import { useFlag } from "@/lib/flags.jsx";

// Tap-to-copy feedback, local to whichever code block is on screen — the
// pinned invite (pre-join) and the mid-game line never render together.
export function useCopyCode() {
  const [copied, setCopied] = useState(false);
  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* selection fallback: the text stays selectable */
    }
  };
  return [copied, copy];
}

// Pinned invite on the game page while the opponent hasn't joined:
// tappable code (copy) + share button under the waiting banner.
export function PinnedInvite({ code, pairingId }) {
  const [copied, copy] = useCopyCode();
  const uxPass = useFlag("release_ux_pass");
  // release_ux_pass: the share sheet opens once right after create (armed
  // by CreatePairingView, consumed here so a reload never re-opens it).
  useEffect(() => {
    if (uxPass && pairingId) autoShareInvite(pairingId, code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uxPass, pairingId]);
  return (
    <div className="pinned-invite">
      <div className="banner waiting">
        {uxPass
          ? "Share this code with your partner to begin."
          : "Share this code with your opponent to begin."}
      </div>
      <button
        type="button"
        className="code-display pinned"
        aria-label="Copy game code"
        onClick={() => copy(code)}
      >
        {code}
        <span className="copy-hint">{copied ? "Copied!" : "Tap to copy"}</span>
      </button>
      <Button
        variant={uxPass ? "primary" : "default"}
        onClick={() => shareInvite(code)}
        icon={Share2}
      >
        Share invite
      </Button>
    </div>
  );
}

// Mid-game code reminder once the game fills, so nobody loses the code:
// the host keeps a tap-to-copy affordance, the guest gets plain text.
export function GameCodeLine({ code, canCopy }) {
  const [copied, copy] = useCopyCode();
  if (!canCopy) {
    return (
      <p className="game-code-line">
        Game code: <strong>{code}</strong>
      </p>
    );
  }
  return (
    <button
      type="button"
      className="game-code-line"
      aria-label="Copy game code"
      onClick={() => copy(code)}
    >
      Game code: <strong>{code}</strong>
      <span className="copy-hint muted">
        {copied ? "Copied!" : "Tap to copy"}
      </span>
    </button>
  );
}
