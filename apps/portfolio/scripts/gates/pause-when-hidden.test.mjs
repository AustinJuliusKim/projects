// (On / and /studio.) The mesh render loop stops when the hero is scrolled out of view and when the tab is
// hidden, and resumes after. The canvas exposes data-frames (a frame counter).
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/pause-when-hidden.test.mjs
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

const frames = (page) => page.evaluate(() => Number(document.querySelector("canvas")?.dataset.frames ?? -1));
const sleep = (page, ms) => page.waitForTimeout(ms);

async function openHero(path, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForSelector("canvas[data-frames]", { timeout: 10000 });
  return { ctx, page };
}

for (const PATH of ["/", "/studio"]) {
  test(`the mesh renders: frame counter advances while the hero is in view (${PATH})`, async () => {
    const { ctx, page } = await openHero(PATH);
    const a = await frames(page);
    await sleep(page, 600);
    const b = await frames(page);
    await ctx.close();
    assert.ok(b > a + 3, `frames ${a} -> ${b}`);
  });

  test(`loop stops when the hero scrolls out of view, resumes when it returns (${PATH})`, async () => {
    const { ctx, page } = await openHero(PATH);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await sleep(page, 400);
    const a = await frames(page);
    await sleep(page, 800);
    const b = await frames(page);
    assert.equal(b, a, `frames kept advancing off-screen: ${a} -> ${b}`);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await sleep(page, 500);
    const c = await frames(page);
    await ctx.close();
    assert.ok(c > b + 3, `loop did not resume: ${b} -> ${c}`);
  });

  test(`loop stops when document.visibilityState is hidden, resumes when visible (${PATH})`, async () => {
    const { ctx, page } = await openHero(PATH);
    const setState = (state) =>
      page.evaluate((s) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
    await setState("hidden");
    await sleep(page, 400);
    const a = await frames(page);
    await sleep(page, 800);
    const b = await frames(page);
    assert.equal(b, a, `frames kept advancing while hidden: ${a} -> ${b}`);
    await setState("visible");
    await sleep(page, 500);
    const c = await frames(page);
    await ctx.close();
    assert.ok(c > b + 3, `loop did not resume: ${b} -> ${c}`);
  });

  test(`canvas is decorative and out of flow: aria-hidden, absolutely positioned, pixel ratio <= 1.5 (${PATH})`, async () => {
    const { ctx, page } = await openHero(PATH, { deviceScaleFactor: 2 });
    const r = await page.evaluate(() => {
      const c = document.querySelector("canvas");
      const host = c.parentElement;
      return {
        hostPos: getComputedStyle(host).position,
        hostAria: host.getAttribute("aria-hidden"),
        pointer: getComputedStyle(host).pointerEvents,
        dpr: Number(c.dataset.dpr),
        backing: c.width / c.clientWidth,
      };
    });
    await ctx.close();
    assert.equal(r.hostPos, "absolute");
    assert.equal(r.hostAria, "true");
    assert.equal(r.pointer, "none");
    assert.ok(r.dpr <= 1.5, `data-dpr ${r.dpr}`);
    assert.ok(r.backing <= 1.5 + 0.01, `backing store ratio ${r.backing}`);
  });

  test(`mesh colour follows --accent in light and dark (${PATH})`, async () => {
    for (const scheme of ["light", "dark"]) {
      const { ctx, page } = await openHero(PATH, { colorScheme: scheme });
      const r = await page.evaluate(() => ({
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase(),
        mesh: document.querySelector("canvas").dataset.accent,
      }));
      await ctx.close();
      assert.equal(r.mesh, r.accent, `${scheme}: mesh colour`);
    }
  });

  test(`no canvas below 1024px (${PATH})`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1023, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + PATH, { waitUntil: "networkidle" });
    await sleep(page, 3000);
    const n = await page.evaluate(() => document.querySelectorAll("canvas").length);
    await ctx.close();
    assert.equal(n, 0);
  });
}
