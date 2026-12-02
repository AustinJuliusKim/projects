// Print: the résumé has no animations or transitions and its layout is the same as the
// baseline. (Print behaviour of / and /studio is checked in motion.test.mjs.)
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/print.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE, launch, measure } from "./lib.mjs";

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, "baseline.json"), "utf8")).printResume;

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

const audit = (page) =>
  page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll("*")) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        if (cs.animationName !== "none") bad.push(`${el.tagName}.${el.className}${pseudo ?? ""} animation ${cs.animationName}`);
        if (!cs.transitionDuration.split(",").every((d) => parseFloat(d) === 0)) bad.push(`${el.tagName}.${el.className}${pseudo ?? ""} transition ${cs.transitionDuration}`);
      }
    }
    return { bad: bad.slice(0, 10), running: document.getAnimations().length };
  });

test("/resume in print: no animations or transitions, layout matches baseline", async () => {
  const ctx = await browser.newContext({ viewport: { width: 816, height: 1056 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/resume", { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  const a = await audit(page);
  const m = await measure(page, [".resume", ".r-head", ".r-section"]);
  await ctx.close();
  assert.deepEqual(a.bad, []);
  assert.equal(a.running, 0);
  for (const [sel, ref] of Object.entries(baseline)) {
    if (sel === "__docHeight") continue;
    assert.ok(m[sel].every((v, i) => Math.abs(v - ref[i]) <= 2), `${sel}: ${JSON.stringify(ref)} -> ${JSON.stringify(m[sel])}`);
  }
});
