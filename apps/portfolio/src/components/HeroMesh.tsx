import { useEffect, useRef } from "react";

// The one 3D moment: a Three.js wave mesh behind a page hero (/studio and /), desktop only. It is a progressive
// enhancement: nothing is created below 1024px or under prefers-reduced-motion, and the
// three chunk is requested by a dynamic import() once the page has loaded and is idle.
export default function HeroMesh() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wanted = () => wide.matches && !calm.matches;
    let dead = false;
    let loading = false;
    let unmount: (() => void) | null = null;

    const load = () => {
      loading = true;
      const go = () => {
        if (dead) return;
        import("../hero-mesh")
          .then((m) => {
            loading = false;
            if (!dead && wanted() && !unmount) unmount = m.mountHeroMesh(host);
          })
          .catch(() => {
            loading = false; // decorative: a failed chunk just means no mesh
          });
      };
      // requestIdleCallback is missing in Safari; fall back to a timer after load.
      const idle = (window as { requestIdleCallback?: Window["requestIdleCallback"] }).requestIdleCallback;
      const afterLoad = () => (idle ? idle.call(window, go, { timeout: 3000 }) : window.setTimeout(go, 1200));
      if (document.readyState === "complete") afterLoad();
      else window.addEventListener("load", afterLoad, { once: true });
    };

    const sync = () => {
      if (wanted()) {
        if (!unmount && !loading) load();
      } else if (unmount) {
        unmount();
        unmount = null;
      }
    };
    sync();
    wide.addEventListener("change", sync);
    calm.addEventListener("change", sync);
    return () => {
      dead = true;
      wide.removeEventListener("change", sync);
      calm.removeEventListener("change", sync);
      unmount?.();
      unmount = null;
    };
  }, []);

  return <div className="hero-mesh" ref={hostRef} aria-hidden="true" />;
}
