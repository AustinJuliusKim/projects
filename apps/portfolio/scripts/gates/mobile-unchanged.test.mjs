// At 390px the key boxes on / and /studio match the baseline captured from the
// reference build (scripts/gates/baseline.json, see capture-baseline.mjs).
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/mobile-unchanged.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE, MOBILE_SPECS, launch, measure, newMobilePage } from "./lib.mjs";

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, "baseline.json"), "utf8")).mobile390;
const TOL = 2; // px

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

for (const [path, sels] of Object.entries(MOBILE_SPECS)) {
  test(`390px ${path}: ${sels.length} element boxes match the baseline within ${TOL}px`, async () => {
    const { ctx, page } = await newMobilePage(browser);
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    const now = await measure(page, sels);
    await ctx.close();
    const bad = [];
    for (const [sel, ref] of Object.entries(baseline[path])) {
      const cur = now[sel];
      if (sel === "__docHeight") {
        if (Math.abs(cur - ref) > TOL) bad.push(`document height ${ref} -> ${cur}`);
      } else if (ref === null || cur === null) {
        if (ref !== cur) bad.push(`${sel}: ${JSON.stringify(ref)} -> ${JSON.stringify(cur)}`);
      } else if (ref.some((v, i) => Math.abs(v - cur[i]) > TOL)) {
        bad.push(`${sel}: [x,y,w,h] ${JSON.stringify(ref)} -> ${JSON.stringify(cur)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

// The one allowed difference at 390px is the faint accent gradient behind the hero (on / as on
// /studio). It must stay out of flow (absolute, no pointer events) and the mesh must not exist.
for (const path of Object.keys(MOBILE_SPECS)) {
  test(`390px ${path}: only the out-of-flow gradient was added, no mesh canvas`, async () => {
    const { ctx, page } = await newMobilePage(browser);
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const bg = document.querySelector(".hero-bg");
      const cs = bg && getComputedStyle(bg, "::before");
      return {
        has: !!bg,
        pos: cs?.position,
        pointer: cs?.pointerEvents,
        image: cs?.backgroundImage,
        mesh: getComputedStyle(document.querySelector(".hero-mesh")).display,
        canvas: document.querySelectorAll("canvas").length,
      };
    });
    await ctx.close();
    assert.equal(r.has, true);
    assert.equal(r.pos, "absolute");
    assert.equal(r.pointer, "none");
    assert.match(r.image, /gradient/);
    assert.equal(r.mesh, "none");
    assert.equal(r.canvas, 0);
  });
}
