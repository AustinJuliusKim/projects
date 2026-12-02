// Bundle budget: entry JS (gzip) <= 1.10x the baseline; three lives in its own lazy chunk that
// is requested only on / and /studio at >=1024px.
// Needs a build and a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/bundle-budget.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE, ROOT, POST_PATH, distJs, entryChunk, gz, launch } from "./lib.mjs";

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, "baseline.json"), "utf8"));
const BUDGET = Math.floor(baseline.entryGzipBytes * 1.1);
const MESH = /\/assets\/(three|hero-mesh)[-.][^/]*\.js/;

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

test(`entry chunk gzip <= ${BUDGET} bytes (1.10 x baseline ${baseline.entryGzipBytes})`, () => {
  const size = gz(entryChunk());
  console.log(`entry gzip: ${size} bytes (baseline ${baseline.entryGzipBytes}, ${((size / baseline.entryGzipBytes - 1) * 100).toFixed(2)}%)`);
  assert.ok(size <= BUDGET, `entry ${size} > budget ${BUDGET}`);
});

test("three is in its own lazy chunk, not in the entry and not preloaded", () => {
  const files = distJs();
  const three = files.filter((f) => /^three-/.test(f));
  assert.equal(three.length, 1, `expected one dist/assets/three-*.js chunk, found ${JSON.stringify(files)}`);
  const entry = entryChunk();
  const entryText = readFileSync(entry, "utf8");
  assert.doesNotMatch(entryText, /WebGLRenderer|WebGL2RenderingContext/, "entry must not bundle three");
  const html = readFileSync(join(ROOT, "dist", "index.html"), "utf8");
  assert.doesNotMatch(html, /three-|hero-mesh/, "index.html must not reference or preload the mesh chunks");
  const g = gz(join(ROOT, "dist", "assets", three[0]));
  console.log(`three chunk: ${three[0]} gzip ${g} bytes`);
});

const NEVER = [
  ["/studio", 390, 844],
  ["/studio", 1023, 800],
  ["/", 390, 844],
  ["/", 1023, 800],
  ["/blog", 1440, 900],
  [POST_PATH, 1440, 900],
  ["/resume", 1440, 900],
];
for (const [path, vw, vh] of NEVER) {
  test(`${path} @${vw}: the three chunk is never requested`, async () => {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh } });
    const page = await ctx.newPage();
    const urls = [];
    page.on("request", (r) => urls.push(r.url()));
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    await ctx.close();
    assert.deepEqual(urls.filter((u) => MESH.test(u)), []);
  });
}

for (const path of ["/", "/studio"]) {
test(`${path} @1440: the three chunk loads after the page is interactive`, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const seen = [];
  page.on("requestfinished", (r) => seen.push({ url: r.url(), t: Date.now() }));
  const t0 = Date.now();
  await page.goto(BASE + path, { waitUntil: "load" });
  const loadAt = Date.now();
  await page.waitForSelector("canvas", { timeout: 10000 });
  const mesh = seen.filter((s) => MESH.test(s.url));
  await ctx.close();
  assert.ok(mesh.length >= 1, "mesh chunk requested");
  console.log(`load event at +${loadAt - t0}ms; mesh chunk finished at +${mesh[0].t - t0}ms`);
  assert.ok(mesh[0].t >= loadAt - 50, "mesh chunk is requested after the load event, not during the critical path");
});
}
