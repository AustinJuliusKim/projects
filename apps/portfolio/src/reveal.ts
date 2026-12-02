import { useLayoutEffect } from "react";

/**
 * Scroll-reveal as progressive enhancement.
 *
 * The prerendered / no-JS HTML never carries a hidden state: elements marked
 * `data-reveal` are only hidden once this hook has put `reveal-on` on <html>
 * (see styles.css). Blocks already in the first viewport are left alone, so
 * nothing above the fold flashes; the rest fade in as they scroll into view.
 * No reveal when the visitor prefers reduced motion or IntersectionObserver is missing.
 */
export function useReveal(): void {
  useLayoutEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (targets.length === 0) return;

    const below: HTMLElement[] = [];
    for (const el of targets) {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) el.classList.add("is-revealed");
      else below.push(el);
    }

    // Hide the below-the-fold blocks without a transition (reveal-init), flush that style,
    // then let later changes animate. Otherwise they would fade out once on load.
    const root = document.documentElement;
    root.classList.add("reveal-on", "reveal-init");
    void root.offsetHeight;
    root.classList.remove("reveal-init");

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    for (const el of below) io.observe(el);

    return () => {
      io.disconnect();
      root.classList.remove("reveal-on");
    };
  }, []);
}
