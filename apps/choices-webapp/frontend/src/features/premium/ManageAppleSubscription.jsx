import React from "react";
import { isNative } from "@/lib/platform.js";
import Button from "@/components/Button.jsx";
import NavButton from "@/components/NavButton.jsx";

// Where an App Store subscription is managed: the system sheet in the iOS
// app, Apple's account page on the web.
export default function ManageAppleSubscription() {
  if (!isNative) {
    return (
      <NavButton
        variant="ghost"
        href="https://apps.apple.com/account/subscriptions"
        target="_blank"
        rel="noopener noreferrer"
      >
        Manage subscription
      </NavButton>
    );
  }
  function open() {
    import("@capgo/native-purchases")
      .then(({ NativePurchases }) => NativePurchases.manageSubscriptions())
      .catch(() => {});
  }
  return (
    <Button variant="ghost" onClick={open}>
      Manage subscription
    </Button>
  );
}
