import React from "react";
import NavButton from "@/components/NavButton.jsx";

// Replaces the whole app when this install is too old for the server. A
// _blank link leaves the WKWebView, so iOS opens the App Store itself.
export default function UpdateRequired({ storeUrl }) {
  return (
    <div className="container">
      <h1>Update Choices to keep playing</h1>
      <p className="muted">This version is too old to play with everyone else.</p>
      {storeUrl && (
        <NavButton variant="primary" href={storeUrl} target="_blank" rel="noopener noreferrer">
          Open the App Store
        </NavButton>
      )}
    </div>
  );
}
