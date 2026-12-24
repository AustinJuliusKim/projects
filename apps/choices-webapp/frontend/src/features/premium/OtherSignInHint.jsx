import React from "react";
import { appleSignInEnabled } from "@/lib/auth.js";

// With two ways to sign in, a member can land in a second, free account. Shown
// on both paywalls, so it must not mention the web (App Store 3.1.1).
export default function OtherSignInHint() {
  if (!appleSignInEnabled) return null;
  return (
    <p className="muted legal-line">
      <a href="#/settings">
        Already have Premium? Sign out and use the sign-in you had before.
      </a>
    </p>
  );
}
