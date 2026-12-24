import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http2 from "node:http2";
import { generateKeyPairSync, verify } from "node:crypto";
import { sendApns, providerToken, APNS_TIMEOUT_MS, _setApnsForTests } from "./apns.mjs";
import { sendPush, _setWebpushForTests } from "./push.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const BODY = PEM.replace(/-----[^-]+-----|\s/g, "");
const DEVICE = "ab".repeat(32);
const PAYLOAD = { title: "Your move", body: "Cut one.", url: "/" };

let server;
let seen;
let hosts;
let respond;
const sessions = new Set();

beforeEach(async () => {
  Object.assign(process.env, { APNS_KEY_ID: "KEY123", APPLE_TEAM_ID: "TEAM123", APNS_PRIVATE_KEY: BODY });
  delete process.env.APNS_TOPIC;
  delete process.env.APNS_ENVIRONMENT;
  seen = [];
  hosts = [];
  respond = (stream) => {
    stream.respond({ ":status": 200 });
    stream.end();
  };
  server = http2.createServer();
  server.on("session", (s) => sessions.add(s));
  server.on("stream", (stream, headers) => {
    stream.on("error", () => {});
    let body = "";
    stream.on("data", (c) => (body += c));
    stream.on("end", () => {
      seen.push({ headers, body: JSON.parse(body) });
      respond(stream);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  _setApnsForTests({
    connect: (host) => {
      hosts.push(host);
      return http2.connect(`http://127.0.0.1:${server.address().port}`);
    },
    timeoutMs: 500,
  });
});

afterEach(async () => {
  _setApnsForTests();
  for (const s of sessions) s.destroy();
  sessions.clear();
  await new Promise((r) => server.close(r));
});

const assertSignedByUs = (jwt) => {
  const [header, claims, signature] = jwt.split(".");
  assert.ok(
    verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url")
    )
  );
  const decode = (s) => JSON.parse(Buffer.from(s, "base64url"));
  return { header: decode(header), claims: decode(claims) };
};

test("push is dormant without the key, key id or team id", async () => {
  for (const name of ["APNS_KEY_ID", "APPLE_TEAM_ID", "APNS_PRIVATE_KEY"]) {
    const kept = process.env[name];
    process.env[name] = "";
    assert.equal(await sendApns(DEVICE, PAYLOAD), false, name);
    process.env[name] = kept;
  }
  assert.deepEqual(hosts, []);
});

test("sends an authenticated alert push", async () => {
  assert.equal(await sendPush({ platform: "ios", deviceToken: DEVICE }, PAYLOAD), true);
  assert.deepEqual(hosts, ["https://api.push.apple.com"]);
  const { headers, body } = seen[0];
  assert.equal(headers[":method"], "POST");
  assert.equal(headers[":path"], `/3/device/${DEVICE}`);
  assert.equal(headers["apns-topic"], "com.austinjuliuskim.choices");
  assert.equal(headers["apns-push-type"], "alert");
  const { header, claims } = assertSignedByUs(headers.authorization.replace("bearer ", ""));
  assert.deepEqual(header, { alg: "ES256", kid: "KEY123" });
  assert.equal(claims.iss, "TEAM123");
  assert.ok(Math.abs(claims.iat - Date.now() / 1000) < 5);
  assert.deepEqual(body, { aps: { alert: { title: "Your move", body: "Cut one." }, sound: "default" }, url: "/" });
});

test("web subscriptions never reach APNs", async () => {
  _setWebpushForTests({ sendNotification: async () => {} });
  assert.equal(await sendPush({ endpoint: "https://push.example/x" }, PAYLOAD), true);
  _setWebpushForTests(null);
  assert.deepEqual(hosts, []);
});

test("accepts a PEM key, with real or literal newlines, and the sandbox host", async () => {
  process.env.APNS_ENVIRONMENT = "sandbox";
  for (const key of [PEM, PEM.replaceAll("\n", "\\n")]) {
    process.env.APNS_PRIVATE_KEY = key;
    assert.equal(await sendApns(DEVICE, PAYLOAD), true);
    assertSignedByUs(seen.at(-1).headers.authorization.replace("bearer ", ""));
  }
  assert.equal(hosts[0], "https://api.sandbox.push.apple.com");
});

test("the provider token is reused for 50 minutes", () => {
  const cfg = { keyId: "K", teamId: "T", key: BODY };
  const first = providerToken(cfg, 0);
  assert.equal(providerToken(cfg, 49 * 60_000), first);
  assert.notEqual(providerToken(cfg, 50 * 60_000), first);
});

test("a rejection, a hang, a refused connection or a bad key is just false", async () => {
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    respond = (stream) => {
      stream.respond({ ":status": 410 });
      stream.end('{"reason":"Unregistered"}');
    };
    assert.equal(await sendApns(DEVICE, PAYLOAD), false);

    respond = () => {}; // never answers
    const started = Date.now();
    assert.equal(await sendApns(DEVICE, PAYLOAD), false);
    assert.ok(Date.now() - started < 2000);
    assert.equal(APNS_TIMEOUT_MS, 3000);

    _setApnsForTests({ connect: () => http2.connect("http://127.0.0.1:1") });
    assert.equal(await sendApns(DEVICE, PAYLOAD), false);

    process.env.APNS_PRIVATE_KEY = "garbage";
    assert.equal(await sendApns(DEVICE, PAYLOAD), false);
  } finally {
    console.error = original;
  }
  assert.ok(logged.length >= 4);
  assert.ok(!logged.join("\n").includes(DEVICE));
});
