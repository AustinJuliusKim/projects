import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { authEnabled, hasSession, getProfile, signIn, signOut } from "@/lib/auth.js";
import { invalidateMe } from "@/hooks/useMe.js";
import Button from "@/components/Button.jsx";
import { useFlag } from "@/lib/flags.jsx";
import { clearIdentity } from "@/lib/storage.js";
import { useCopyCode } from "@/features/game/GameCode.jsx";

function ProfileRow() {
  const profile = getProfile();
  const name = profile?.name ?? profile?.email ?? "Signed in";
  const initial = (profile?.name ?? profile?.email ?? "?").charAt(0).toUpperCase();
  return (
    <div className="settings-row">
      <span className="settings-avatar" aria-hidden="true">
        {initial}
      </span>
      <span>
        {name}
        {profile?.email && profile?.name && (
          <>
            <br />
            <span className="muted">{profile.email}</span>
          </>
        )}
      </span>
    </div>
  );
}

// Settings tab: account (sign in/out), Premium link, and the admin link.
// Admin visibility keys on the session's Cognito "admin" group claim — the
// same check as the #/admin route gate in main.jsx, so the row shows exactly
// where the route renders (installed PWAs have no URL bar to type it). UX
// only: a tampered local session can conjure the row, but every admin action
// re-verifies the JWT server-side (assertAdmin / assertFlagAdmin) and 403s.
export default function SettingsView({ identity = null, onLeave }) {
  const uxPass = useFlag("release_ux_pass");
  const showLeave = useFlag("release_replay_loop") && !!identity;
  const [copied, copy] = useCopyCode();
  // release_ux_pass: the game code lives here once the board stops showing it.
  const pairingCode = uxPass && identity?.code ? identity.code : null;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const signedIn = hasSession();
  const isAdmin = Boolean(getProfile()?.groups?.includes("admin"));

  function leavePairing() {
    clearIdentity();
    window.location.hash = "#/";
    if (onLeave) onLeave();
  }

  function onSignOut() {
    invalidateMe();
    signOut();
  }

  return (
    <div className="container">
      <h1>Settings</h1>

      {!authEnabled ? (
        <div className="settings-group">
          <div className="settings-row">
            Sign-in is coming soon to the app — everything works without one.
          </div>
        </div>
      ) : signedIn ? (
        <>
          <div className="settings-group">
            <ProfileRow />
            <button type="button" className="settings-row" onClick={onSignOut}>
              Sign out
              <span className="settings-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          </div>
          <div className="settings-group">
            <a className="settings-row" href="#/premium">
              <span>
                <Sparkles className="ico-inline" size={18} strokeWidth={1.8} aria-hidden="true" />
                Premium
              </span>
              <span className="settings-chevron" aria-hidden="true">
                ›
              </span>
            </a>
          </div>
          {isAdmin && (
            <div className="settings-group">
              <a className="settings-row" href="#/admin">
                Admin dashboard
                <span className="settings-chevron" aria-hidden="true">
                  ›
                </span>
              </a>
            </div>
          )}
        </>
      ) : (
        <div className="settings-group">
          <div className="settings-row">
            Sign in to keep your history, streak, and Premium in sync across
            devices.
          </div>
          <div className="settings-row">
            <Button variant="primary" onClick={signIn}>
              Continue with Google
            </Button>
          </div>
        </div>
      )}

      {(showLeave || pairingCode) && (
        <div className="settings-group">
          {pairingCode && (
            <button
              type="button"
              className="settings-row"
              aria-label={`Copy game code ${pairingCode}`}
              onClick={() => copy(pairingCode)}
            >
              <span>
                Game code <strong className="settings-code">{pairingCode}</strong>
              </span>
              <span className="muted">{copied ? "Copied!" : "Tap to copy"}</span>
            </button>
          )}
          {showLeave && (
            <button
              type="button"
              className="settings-row"
              aria-expanded={confirmLeave}
              onClick={() => setConfirmLeave((v) => !v)}
            >
              Leave this pairing
              <span className="settings-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          )}
          {showLeave && confirmLeave && (
            <div className="leave-confirm">
              <p>
                {uxPass
                  ? "This device will leave the pairing. You can rejoin with the game code, or start a new one."
                  : "This device will leave the pairing. To play with your partner again you will need a new game code."}
              </p>
              <div className="leave-confirm-actions">
                <Button variant="ghost" onClick={() => setConfirmLeave(false)}>
                  Stay
                </Button>
                <Button variant="danger" onClick={leavePairing}>
                  Leave
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="muted">Choices · built by one person</p>
    </div>
  );
}
