// No-JS: the prerendered dist/ HTML carries no hidden-until-revealed state, and the built
// CSS only hides [data-reveal] behind the html.reveal-on class that JS sets.
// Needs a build (no server): node --test scripts/gates/no-js.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib.mjs";

const dist = (p) => readFileSync(join(ROOT, "dist", p), "utf8");
const css = readdirSync(join(ROOT, "dist", "assets"))
  .filter((f) => f.endsWith(".css"))
  .map((f) => readFileSync(join(ROOT, "dist", "assets", f), "utf8"))
  .join("\n");

for (const file of ["index.html", "studio/index.html"]) {
  test(`dist/${file}: no reveal-hidden state in the HTML`, () => {
    const html = dist(file);
    assert.doesNotMatch(html, /reveal-on/);
    assert.doesNotMatch(html, /data-reveal/);
    assert.doesNotMatch(html, /is-revealed/);
    assert.doesNotMatch(html, /opacity\s*:\s*0(?![.\d])/);
    assert.doesNotMatch(html, /visibility\s*:\s*hidden/);
    assert.match(html, /<html lang="en">/, "<html> carries no class before JS runs");
    assert.doesNotMatch(html, /classList|className\s*=/, "no inline script toggles classes");
  });
}

test("dist/studio/index.html still carries the content", () => {
  const html = dist("studio/index.html");
  assert.match(html, /<h1>/);
  assert.match(html, /<section>/);
});

test("built CSS hides [data-reveal] only under .reveal-on", () => {
  const rules = [...css.matchAll(/([^{}]*data-reveal[^{}]*)\{([^{}]*)\}/g)];
  const hiding = rules.filter(([, , body]) => /opacity\s*:\s*0(?![.\d])/.test(body));
  assert.ok(hiding.length >= 1, "a hidden state for [data-reveal] exists (found none)");
  for (const [, sel] of hiding) assert.match(sel, /\.reveal-on/, `unguarded hiding rule: ${sel.trim()}`);
});

test("built CSS puts reveal transitions behind prefers-reduced-motion: no-preference", () => {
  const i = css.search(/prefers-reduced-motion:\s*no-preference/);
  assert.ok(i >= 0, "a no-preference media block exists");
  const tail = css.slice(i);
  assert.match(tail, /data-reveal[^{}]*\{[^{}]*transition/);
  const head = css.slice(0, i);
  assert.doesNotMatch(head, /data-reveal[^{}]*\{[^{}]*transition/, "no reveal transition outside the no-preference block");
});
