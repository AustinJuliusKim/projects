// CLS < 0.02 on / and /studio at 1440x900 (over ~3.5s, including the mesh loading), and zero
// console / page errors on every page at 390, 1024, 1440 and 1920.
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/no-layout-shift-or-errors.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, PAGES, launch } from "./lib.mjs";

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

for (const path of ["/", "/studio"]) {
test(`${path} @1440x900: CLS < 0.02`, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForTimeout(3500);
  const { cls, canvas } = await page.evaluate(() => ({ cls: window.__cls, canvas: document.querySelectorAll("canvas").length }));
  await ctx.close();
  console.log(`${path} CLS ${cls.toFixed(5)} (canvas present: ${canvas})`);
  assert.ok(canvas >= 1, "mesh canvas mounted during the measurement");
  assert.ok(cls < 0.02, `CLS ${cls}`);
});
}

for (const vw of [390, 1024, 1440, 1920]) {
  for (const path of PAGES) {
    test(`no console or page errors: ${path} @${vw}`, async () => {
      const ctx = await browser.newContext({ viewport: { width: vw, height: 900 } });
      const page = await ctx.newPage();
      const problems = [];
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`console.error: ${m.text()}`);
      });
      page.on("requestfailed", (r) => problems.push(`requestfailed: ${r.url()}`));
      page.on("response", (r) => {
        if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`);
      });
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(2500); // idle-time loader + first frames
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y <= h; y += 500) {
        await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
        await page.waitForTimeout(40);
      }
      await ctx.close();
      assert.deepEqual(problems, []);
    });
  }
}
