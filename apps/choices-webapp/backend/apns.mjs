// Apple Push Notification service: node:http2 plus an ES256 provider token,
// no dependency. Dormant (false, no network) until the key id, team id and
// .p8 key are configured.
import http2 from "node:http2";
import { createPrivateKey, sign } from "node:crypto";

const DEFAULT_TOPIC = "com.austinjuliuskim.choices";
const HOSTS = {
  production: "https://api.push.apple.com",
  sandbox: "https://api.sandbox.push.apple.com",
};
// Apple rejects provider tokens older than an hour, and throttles callers that
// mint a new one more often than every 20 minutes.
const TOKEN_REUSE_MS = 50 * 60 * 1000;
// Push is a courtesy: it never holds up a move for longer than this.
export const APNS_TIMEOUT_MS = 3000;

export const DEVICE_TOKEN_RE = /^[0-9a-fA-F]{64,200}$/;

let cached = null; // { id, jwt, issuedAt }
let hooks = {};

function config() {
  const { APNS_KEY_ID: keyId, APPLE_TEAM_ID: teamId, APNS_PRIVATE_KEY: key } = process.env;
  if (!keyId || !teamId || !key) return null;
  return {
    keyId,
    teamId,
    key,
    topic: process.env.APNS_TOPIC || DEFAULT_TOPIC,
    host: HOSTS[process.env.APNS_ENVIRONMENT] ?? HOSTS.production,
  };
}

// The key arrives as a stack parameter, so it may be the bare base64 body, a
// whole PEM, or a PEM whose newlines were typed as literal "\n".
function parseKey(raw) {
  const body = raw
    .replaceAll("\\n", "\n")
    .replace(/-----[^-]+-----/g, "")
    .replace(/\s+/g, "");
  return createPrivateKey({ key: Buffer.from(body, "base64"), format: "der", type: "pkcs8" });
}

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");

export function providerToken({ keyId, teamId, key }, now = Date.now()) {
  const id = `${keyId}\n${teamId}\n${key}`;
  if (cached?.id === id && now - cached.issuedAt < TOKEN_REUSE_MS) return cached.jwt;
  const input = `${b64url({ alg: "ES256", kid: keyId })}.${b64url({
    iss: teamId,
    iat: Math.floor(now / 1000),
  })}`;
  const signature = sign("sha256", Buffer.from(input), {
    key: parseKey(key),
    dsaEncoding: "ieee-p1363",
  });
  cached = { id, jwt: `${input}.${signature.toString("base64url")}`, issuedAt: now };
  return cached.jwt;
}

// Same contract as web push: true if accepted, false otherwise, never throws.
// The device token is never logged.
export async function sendApns(deviceToken, payload) {
  try {
    const cfg = config();
    // Re-checked here because the token goes into the request path.
    if (!cfg || !DEVICE_TOKEN_RE.test(deviceToken ?? "")) return false;
    const { status, body } = await post(cfg, deviceToken, {
      aps: { alert: { title: payload.title, body: payload.body }, sound: "default" },
      url: payload.url,
    });
    if (status === 200) return true;
    console.error("apns push failed", status, body);
    return false;
  } catch (err) {
    // Code only: transport error messages can echo the request.
    console.error("apns push failed", err?.code ?? err?.name);
    return false;
  }
}

// One connection per send: a frozen Lambda can't keep one healthy.
function post(cfg, deviceToken, message) {
  const authorization = `bearer ${providerToken(cfg)}`;
  const connect = hooks.connect ?? http2.connect;
  return new Promise((resolve, reject) => {
    const session = connect(cfg.host);
    let timer = null;
    const settle = (fn, value) => {
      clearTimeout(timer);
      session.destroy();
      fn(value);
    };
    // Covers connecting as well as the response.
    timer = setTimeout(() => {
      settle(reject, Object.assign(new Error("APNs timed out"), { code: "APNS_TIMEOUT" }));
    }, hooks.timeoutMs ?? APNS_TIMEOUT_MS);
    session.on("error", (err) => settle(reject, err));
    try {
      const req = session.request({
        ":method": "POST",
        ":path": `/3/device/${deviceToken}`,
        authorization,
        "apns-topic": cfg.topic,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
      });
      let status = 0;
      let body = "";
      req.setEncoding("utf8");
      req.on("response", (headers) => {
        status = headers[":status"];
      });
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => settle(resolve, { status, body }));
      req.on("error", (err) => settle(reject, err));
      req.end(JSON.stringify(message));
    } catch (err) {
      settle(reject, err);
    }
  });
}

// Test hook (same rationale as auth.mjs): point the real http2 client at a
// local server and shorten the timeout. Also drops the cached token.
export function _setApnsForTests(overrides) {
  hooks = overrides ?? {};
  cached = null;
}
