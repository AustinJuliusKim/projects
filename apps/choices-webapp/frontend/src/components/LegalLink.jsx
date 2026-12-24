import React from "react";
import { isNative, WEB_ORIGIN } from "@/lib/platform.js";

// Link to a static legal page. The native shell has no tabs and doesn't
// bundle a way back from a full-page document, so it opens the web copy in
// the in-app browser.
export default function LegalLink({ page, className, children }) {
  if (!isNative) {
    return (
      <a className={className} href={`/${page}.html`} target="_blank" rel="noopener">
        {children}
      </a>
    );
  }
  function open() {
    import("@capacitor/browser").then(({ Browser }) =>
      Browser.open({ url: `${WEB_ORIGIN}/${page}.html` }).catch(() => {})
    );
  }
  return (
    <button type="button" className={className} onClick={open}>
      {children}
    </button>
  );
}
