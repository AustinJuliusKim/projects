// prefers-reduced-motion: reduce => no reveal state, no running animation or transition on
// reveal targets, everything visible, no <canvas>, and the three chunk is never requested.
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/reduced-motion.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch } from "./lib.mjs";

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

const MESH_CHUNK = /\/assets\/(three|hero-mesh)[-.][^/]*\.js/;

for (const [vw, vh] of [[390, 844], [1440, 900]]) {
  for (const path of ["/", "/studio", "/blog"]) {
    test(`reduce @${vw} ${path}: static, fully visible, no canvas, no three`, async () => {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const requests = [];
      page.on("request", (r) => requests.push(r.url()));
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(3000); // past any idle-time loader
      const r = await page.evaluate(() => {
        const targets = [...document.querySelectorAll("[data-reveal]")];
        const pillars = [...document.querySelectorAll(".st-pillar, .project")];
        const bad = [];
        for (const el of [...targets, ...pillars]) {
          const cs = getComputedStyle(el);
          const m = new DOMMatrix(cs.transform);
          if (cs.opacity !== "1") bad.push(`opacity ${cs.opacity}`);
          if (m.m41 !== 0 || m.m42 !== 0) bad.push(`transform ${cs.transform}`);
          if (!cs.transitionDuration.split(",").every((d) => parseFloat(d) === 0)) bad.push(`transition ${cs.transitionDuration}`);
          if (cs.animationName !== "none") bad.push(`animation ${cs.animationName}`);
        }
        const top = document.querySelector(".hero-bg");
        const pseudo = top ? getComputedStyle(top, "::before").animationName : "none";
        return {
          n: targets.length,
          bad,
          pseudo,
          hasBg: !!top,
          running: document.getAnimations().length,
          canvas: document.querySelectorAll("canvas").length,
          revealOn: document.documentElement.classList.contains("reveal-on"),
        };
      });
      await ctx.close();
      assert.ok(r.n >= 1, "page has reveal targets (so the checks above mean something)");
      assert.deepEqual(r.bad, []);
      if (path !== "/blog") assert.equal(r.hasBg, true, "hero background wrapper present");
      assert.equal(r.pseudo, "none", "gradient drift is off");
      assert.equal(r.running, 0, "no running animations or transitions");
      assert.equal(r.canvas, 0, "no canvas");
      assert.equal(r.revealOn, false, "no hidden-until-revealed state");
      assert.deepEqual(requests.filter((u) => MESH_CHUNK.test(u)), [], "three chunk not requested");
    });
  }
}
