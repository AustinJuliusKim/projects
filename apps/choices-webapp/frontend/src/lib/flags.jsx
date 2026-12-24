import React, { createContext, useContext, useEffect, useState } from "react";
import { getFlags } from "@/lib/api.js";
import {
  initialFlagsState,
  hydrateFlagsState,
  resolveFlag,
  requiredUpdate,
  appStoreUrl,
} from "@/lib/flagsCore.mjs";
import { isNative } from "@/lib/platform.js";
import UpdateRequired from "@/components/UpdateRequired.jsx";

// Dynamic so the web bundle doesn't carry the plugin.
const appVersion = async () => {
  const { App } = await import("@capacitor/app");
  return (await App.getInfo()).version;
};

// FlagsProvider (§10c): one getFlags fetch at app load (browser-cached 60s).
// Children render immediately with the built-in defaults and re-render once
// hydrated — the fetch never blocks first paint, and a failed fetch simply
// leaves the defaults in place. On iOS the same response can carry a minimum
// app version; an older install gets the update screen instead of the app.
const FlagsContext = createContext(initialFlagsState());

export function FlagsProvider({ children }) {
  const [state, setState] = useState(initialFlagsState);
  const [update, setUpdate] = useState(null);
  useEffect(() => {
    let alive = true;
    getFlags()
      .then((res) => {
        if (alive) {
          setState((s) => ({ ...hydrateFlagsState(s, res?.flags), iosAppUrl: appStoreUrl(res) }));
        }
        if (!isNative) return;
        requiredUpdate(res?.ios, appVersion).then((u) => {
          if (alive) setUpdate(u);
        });
      })
      .catch(() => {
        if (alive) setState((s) => ({ ...s, hydrated: true }));
      });
    return () => {
      alive = false;
    };
  }, []);
  if (update) return <UpdateRequired storeUrl={update.storeUrl} />;
  return <FlagsContext.Provider value={state}>{children}</FlagsContext.Provider>;
}

// useFlag("release_x", fallback): current effective value; re-renders on
// hydration. Safe outside the provider (context default = defaults).
export function useFlag(name, fallback) {
  return resolveFlag(useContext(FlagsContext), name, fallback);
}

// The App Store page, or null until the listing is live (or before hydration).
export function useIosAppUrl() {
  return useContext(FlagsContext).iosAppUrl ?? null;
}

// Whether the one getFlags fetch has resolved (or failed) — for surfaces
// that must not flash in when a server override lands over a false default.
export function useFlagsHydrated() {
  return useContext(FlagsContext).hydrated;
}
