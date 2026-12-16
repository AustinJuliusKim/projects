import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// iOS-style bottom sheet: dimmed backdrop, slides up, grab handle. Portalled
// to <body> so it stacks above the fixed bottom nav (which is a root sibling,
// not inside the .app-scroll stacking context). Stays mounted through the exit
// animation. Focus moves in on open and returns to the opener on close.
export default function BottomSheet({ open, onClose, labelledBy, children }) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef(null);
  const openerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      // Fallback in case animationend never fires (e.g. tab in background).
      const t = setTimeout(() => setMounted(false), 500);
      return () => clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    document.body.classList.add("sheet-open");
    function onKey(e) {
      if (e.key === "Escape") {
        onCloseRef.current();
      } else if (e.key === "Tab" && sheetRef.current) {
        const els = sheetRef.current.querySelectorAll(
          'button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])'
        );
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("sheet-open");
      const opener = openerRef.current;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open]);

  // The sheet node only exists once mounted (a render after `open` flips).
  useEffect(() => {
    if (open && mounted) sheetRef.current?.focus();
  }, [open, mounted]);

  if (!mounted) return null;
  return createPortal(
    <div
      className={`sheet-backdrop${closing ? " closing" : ""}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        ref={sheetRef}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) setMounted(false);
        }}
      >
        <div className="sheet-handle" aria-hidden="true" />
        {children}
      </div>
    </div>,
    document.body
  );
}
