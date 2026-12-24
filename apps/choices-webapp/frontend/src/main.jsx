import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import CreatePairingView from "@/features/game/CreatePairingView.jsx";
import JoinView from "@/features/game/JoinView.jsx";
import PlayView from "@/features/game/PlayView.jsx";
import Landing from "@/features/game/Landing.jsx";
import HistoryView from "@/features/account/HistoryView.jsx";
import PremiumView from "@/features/premium/PremiumView.jsx";
import SettingsView from "@/features/account/SettingsView.jsx";
import CancelView from "@/features/premium/CancelView.jsx";
// Admin surface is code-split (§10c): lazy chunk never fetched by player
// sessions. Route gate below = the Cognito "admin" group claim.
const AdminScreen = React.lazy(() => import("@/features/admin/AdminScreen.jsx"));
import TopBar from "@/components/TopBar.jsx";
import BottomNav from "@/components/BottomNav.jsx";
import { Onboarding } from "@/features/onboarding/useOnboardingGate.jsx";
import { registerServiceWorker } from "@/lib/push.js";
import { initRum } from "@/lib/rum.js";
import { track } from "@/lib/api.js";
import { loadIdentity } from "@/lib/storage.js";
import { isNative } from "@/lib/platform.js";
import { handleRedirect, initNativeAuth, onAuthChange, getProfile } from "@/lib/auth.js";
import { premiumEnabled, startIapSync } from "@/lib/iap.js";
import { invalidateMe } from "@/hooks/useMe.js";
import { FlagsProvider } from "@/lib/flags.jsx";
import "@/styles.css";

// Routing is driven by stored identity, NOT the URL — on iOS an installed PWA
// always boots at "/". Optional entry hashes (#/create, #/join?code=) let A/B
// start the flow, but resuming never depends on the URL.
function useHash() {
  const [hash, setHash] = useState(window.location.hash || "");
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || "");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

// The document itself never scrolls (.app-scroll is the scroller), but iOS can
// still leave the layout viewport offset after the keyboard closes. When an
// input blurs and nothing else takes focus, snap it back.
function useKeyboardViewportReset() {
  useEffect(() => {
    const onFocusOut = () => {
      setTimeout(() => {
        const a = document.activeElement;
        if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) window.scrollTo(0, 0);
      }, 60);
    };
    document.addEventListener("focusout", onFocusOut);
    return () => document.removeEventListener("focusout", onFocusOut);
  }, []);
}

function App() {
  const hash = useHash();
  const scrollRef = useRef(null);
  useKeyboardViewportReset();
  // Pages used to swap the document, resetting scroll implicitly.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [hash]);
  const [identity, setIdentity] = useState(() => loadIdentity());

  // Legacy #/account links (Stripe's checkout/portal return URLs are baked
  // in as #/account and #/account?upgraded=1 — backend/billing.mjs) now
  // resolve to the Premium tab. `replace` (not a hash assignment) so Back
  // never loops through the alias.
  useEffect(() => {
    if (hash.startsWith("#/account")) {
      window.location.replace("#/premium" + hash.slice("#/account".length));
    }
  }, [hash]);

  function renderView() {
    // History/Premium/Settings are reachable even mid-game (each has its own
    // way out), so they're checked ahead of the identity gate.
    if (hash.startsWith("#/history")) {
      return <HistoryView />;
    }
    // Without a way to buy (no Cognito on web, no App Store products on
    // native) there's no Premium tab — an unmatched hash falls through to the
    // rows below (the identity gate, then Landing).
    if (premiumEnabled && hash.startsWith("#/premium")) {
      return <PremiumView />;
    }
    if (hash.startsWith("#/settings")) {
      return <SettingsView identity={identity} onLeave={() => setIdentity(loadIdentity())} />;
    }

    // Cancel-subscription page (the Cutty plea), reached from the Premium
    // badge. Above the identity gate so it's reachable mid-game like above.
    if (hash.startsWith("#/cancel")) {
      return <CancelView />;
    }

    // Admin surface (activity dashboard + feature flags) — above the identity
    // gate so it's reachable mid-game. Route renders only with the Cognito
    // "admin" group claim; everyone else gets a plain 404 (§10c). The claim
    // check here is UX — the real boundaries stay server-side (assertAdmin /
    // assertFlagAdmin).
    if (hash.startsWith("#/admin")) {
      if (!getProfile()?.groups?.includes("admin")) {
        return (
          <div className="container">
            <h1>404</h1>
            <p className="muted">There's nothing here.</p>
          </div>
        );
      }
      return (
        <React.Suspense fallback={null}>
          <AdminScreen />
        </React.Suspense>
      );
    }

    // Alias resolves via the effect above — render nothing for the one frame
    // before the hash flips to #/premium.
    if (hash.startsWith("#/account")) {
      return null;
    }

    // If we already have an identity, we're in the game — ignore entry hashes.
    if (identity) {
      // "#/?new=1" (History "+") asks PlayView for the play-again hub.
      return (
        <PlayView
          identity={identity}
          wantsNew={hash.startsWith("#/?new=1")}
          onLeave={() => setIdentity(loadIdentity())}
        />
      );
    }

    if (hash.startsWith("#/create")) {
      return <CreatePairingView onReady={() => setIdentity(loadIdentity())} />;
    }
    const joinMatch = hash.match(/^#\/join(?:\?code=([^&]+))?/);
    if (joinMatch) {
      return (
        <JoinView
          prefillCode={joinMatch[1] ? decodeURIComponent(joinMatch[1]) : ""}
          onReady={() => setIdentity(loadIdentity())}
        />
      );
    }
    return <Landing />;
  }

  // Persistent top bar: contextual back (left) + the 📍 near-me pin and account
  // pill (right). Visibility of each is a pure function of the hash inside TopBar.
  // Floating pill bottom nav sits above everything (four destinations).
  return (
    <>
      <TopBar hash={hash} hasIdentity={!!identity} />
      <main className="app-scroll" ref={scrollRef}>
        {renderView()}
      </main>
      <BottomNav hash={hash} />
      <Onboarding hash={hash} identity={identity} />
    </>
  );
}

// Remounts the app when native sign-in or sign-out changes the session (web
// does both with a full page load).
function Root() {
  const [epoch, setEpoch] = useState(0);
  useEffect(
    () =>
      onAuthChange((type) => {
        invalidateMe();
        if (type === "signedIn") {
          window.location.hash = "#/history";
          startIapSync();
        }
        setEpoch((n) => n + 1);
      }),
    []
  );
  return <App key={epoch} />;
}

// Service workers don't run in the Capacitor WKWebView — skip registration
// there (push goes through APNs; polling covers turns).
if (!isNative) registerServiceWorker();
initRum();
initNativeAuth().catch(() => {});
startIapSync();

// Analytics beacons (event catalog bundles A + D). Enum-only payloads by
// contract: never an error message, stack, or URL — just the fact that a
// class of error happened. appinstalled only fires in browsers, so the
// platform is always "web" here (the native shells install via stores).
window.addEventListener("appinstalled", () => {
  track("pwa_installed", { platform: "web" });
});
window.addEventListener("error", () => {
  track("client_error", { error_type: "js_error" });
});
window.addEventListener("unhandledrejection", () => {
  track("client_error", { error_type: "unhandled_rejection" });
});

// Complete an in-flight OAuth redirect (no-op for guests) before first
// render; a fresh sign-in lands on the History tab.
handleRedirect()
  .then((signedIn) => {
    if (signedIn && !window.location.hash) window.location.hash = "#/history";
  })
  .catch(() => {})
  .finally(() => {
    createRoot(document.getElementById("root")).render(
      <FlagsProvider>
        <Root />
      </FlagsProvider>
    );
  });
