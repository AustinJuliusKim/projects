import React from "react";
import { Plus, KeyRound, History } from "lucide-react";
import IosInstallHint from "@/components/IosInstallHint.jsx";
import NavButton from "@/components/NavButton.jsx";
import { authEnabled, hasSession } from "@/lib/auth.js";
import { useFlag } from "@/lib/flags.jsx";

// First screen for a device with no identity yet: start a new pairing, or join
// an existing one with a code. The brand lockup lives in the persistent top bar.
export default function Landing() {
  const uxPass = useFlag("release_ux_pass");
  return (
    <div className="container">
      <p className="muted">
        Decide what to eat, together. 4 choices, 3 cuts, 1 winner — no blame,
        no apathy.
      </p>

      <NavButton variant="primary" href="#/create" icon={Plus}>
        Start a new game
      </NavButton>
      <NavButton href="#/join" icon={KeyRound}>
        Enter a game code
      </NavButton>
      {/* Signed-in users reach History via the bottom nav; this ghost
          button stays as the guest conversion CTA. */}
      {authEnabled && !hasSession() && (
        <NavButton variant="ghost" href="#/history" icon={History}>
          Sign in for game history
        </NavButton>
      )}

      {!uxPass && <IosInstallHint />}
    </div>
  );
}
