// Native push registration against an injected @capacitor/push-notifications.

// Asks permission if needed, registers, and resolves the APNs device token.
// Null on refusal, registration error or timeout (e.g. a build without the
// push entitlement, where neither event may ever arrive).
export async function registerNativeToken(plugin, { onPrompt, timeoutMs = 10_000 } = {}) {
  let { receive } = await plugin.checkPermissions();
  if (receive.startsWith("prompt")) {
    ({ receive } = await plugin.requestPermissions());
    // Same enum as the web Notification API, which the analytics event expects.
    onPrompt?.(receive === "granted" || receive === "denied" ? receive : "default");
  }
  if (receive !== "granted") return null;

  let done;
  const result = new Promise((resolve) => (done = resolve));
  const handles = [];
  let timer;
  try {
    handles.push(await plugin.addListener("registration", (t) => done(t?.value || null)));
    handles.push(await plugin.addListener("registrationError", () => done(null)));
    timer = setTimeout(() => done(null), timeoutMs);
    await plugin.register();
    return await result;
  } finally {
    clearTimeout(timer);
    for (const h of handles) h.remove();
  }
}
