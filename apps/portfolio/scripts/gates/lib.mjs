// Shared helpers for the layout/motion gates in this folder.
//
// These gates drive a real browser against a BUILT, SERVED site. Start one first:
//   npm run build && npx vite preview --port 4173 --strictPort
//   SERVER_URL=http://localhost:4173 node --test scripts/gates/layout.test.mjs
// Playwright is not a dependency of this app (the portfolio has no test script
// by design); it is resolved from the machine, like any other local tool.
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BASE = (process.env.SERVER_URL || "http://localhost:4173").replace(/\/+$/, "");

export function loadChromium() {
  const reqs = [createRequire(join(process.cwd(), "noop.js")), createRequire(import.meta.url)];
  for (const req of reqs) {
    for (const name of ["playwright", "@playwright/test"]) {
      try {
        const m = req(name);
        if (m.chromium) return m.chromium;
      } catch {
        /* try next */
      }
    }
  }
  throw new Error("playwright is not resolvable; install it globally or run from a directory that can resolve it");
}

export async function launch() {
  return loadChromium().launch();
}

const posts = JSON.parse(readFileSync(join(ROOT, "src", "generated", "posts.json"), "utf8"));
export const POST_PATH = `/blog/${posts[0].slug}`;
export const PAGES = ["/", "/studio", "/blog", POST_PATH, "/resume"];

export function distJs() {
  const dir = join(ROOT, "dist", "assets");
  return readdirSync(dir).filter((f) => f.endsWith(".js"));
}

export function gz(file) {
  return gzipSync(readFileSync(file), { level: 9 }).length;
}

/** The entry chunk is the one dist/index.html loads with <script type="module">. */
export function entryChunk() {
  const html = readFileSync(join(ROOT, "dist", "index.html"), "utf8");
  const m = html.match(/<script[^>]+type="module"[^>]+src="\/(assets\/[^"]+\.js)"/);
  if (!m) throw new Error("no entry module script in dist/index.html");
  return join(ROOT, "dist", m[1]);
}

/** Elements measured for the mobile-unchanged gate (page-absolute boxes). */
export const MOBILE_SPECS = {
  "/studio": [
    ".nav", ".nav .wrap", ".st-hero h1", ".st-hero .lede", ".st-hero .cta-row", ".st-card", "#lead-form",
    ".st-pillars", ".st-pillar", "#how", "#privacy", "footer",
  ],
  "/": [
    ".nav", ".nav .wrap", ".hero h1", ".hero .lede", ".hero .cta-row", "#about", "#work", ".project", "#skills", ".contact", "footer",
  ],
};

export async function measure(page, selectors) {
  return page.evaluate((sels) => {
    const out = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) {
        out[s] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[s] = [r.left + scrollX, r.top + scrollY, r.width, r.height].map((n) => Math.round(n * 10) / 10);
    }
    out.__docHeight = document.documentElement.scrollHeight;
    return out;
  }, selectors);
}

export async function newMobilePage(browser) {
  // reducedMotion keeps reveal transforms out of the measurement: this gate is about layout.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, reducedMotion: "reduce" });
  return { ctx, page: await ctx.newPage() };
}
