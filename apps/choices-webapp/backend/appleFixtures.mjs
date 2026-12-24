// Test-only: a throwaway three-certificate chain shaped like Apple's (root,
// intermediate, leaf with the marker OIDs), and JWS signing with its leaf.
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, sign, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function makeChain() {
  const dir = mkdtempSync(join(tmpdir(), "apple-chain-"));
  const at = (name) => join(dir, name);
  const openssl = (...args) => execFileSync("openssl", args, { stdio: "pipe" });
  // Nothing listens on port 1, so an online revocation check fails fast.
  const ocsp = "authorityInfoAccess=OCSP;URI:http://127.0.0.1:1/ocsp\n";

  const issue = (name, issuer, extensions) => {
    openssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", at(`${name}.key`));
    writeFileSync(at(`${name}.ext`), extensions);
    openssl("req", "-new", "-key", at(`${name}.key`), "-subj", `/CN=Test ${name}`, "-out", at(`${name}.csr`));
    openssl(
      "x509", "-req", "-sha256", "-days", "30", "-in", at(`${name}.csr`),
      ...(issuer
        ? ["-CA", at(`${issuer}.pem`), "-CAkey", at(`${issuer}.key`), "-CAcreateserial"]
        : ["-signkey", at(`${name}.key`)]),
      "-extfile", at(`${name}.ext`), "-out", at(`${name}.pem`)
    );
    return new X509Certificate(readFileSync(at(`${name}.pem`))).raw;
  };

  try {
    const root = issue("root", null, "basicConstraints=critical,CA:TRUE\n");
    const intermediate = issue(
      "intermediate",
      "root",
      `basicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=DER:0500\n${ocsp}`
    );
    const leaf = issue("leaf", "intermediate", `1.2.840.113635.100.6.11.1=DER:0500\n${ocsp}`);
    const key = createPrivateKey(readFileSync(at("leaf.key")));
    const x5c = [leaf, intermediate, root].map((der) => der.toString("base64"));
    const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

    return {
      pin: createHash("sha256").update(root).digest("hex").toUpperCase(),
      jws(payload) {
        const input = `${b64url({ alg: "ES256", x5c })}.${b64url(payload)}`;
        const signature = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
        return `${input}.${signature.toString("base64url")}`;
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const IAP_ENV = {
  APPLE_IAP_PRODUCT_MONTHLY: "premium.monthly",
  APPLE_IAP_PRODUCT_ANNUAL: "premium.annual",
  APPLE_BUNDLE_ID: "com.example.app",
  APPLE_APP_ID: "1234567890",
};

const DAY = 24 * 3600 * 1000;

export function transaction(overrides = {}) {
  const now = Date.now();
  return {
    transactionId: "t-1",
    originalTransactionId: "o-1",
    bundleId: IAP_ENV.APPLE_BUNDLE_ID,
    productId: IAP_ENV.APPLE_IAP_PRODUCT_MONTHLY,
    type: "Auto-Renewable Subscription",
    purchaseDate: now - DAY,
    expiresDate: now + 30 * DAY,
    signedDate: now,
    environment: "Production",
    ...overrides,
  };
}
