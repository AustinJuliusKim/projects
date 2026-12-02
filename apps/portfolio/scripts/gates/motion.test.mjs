// Motion, normal-motion side: scroll-reveals as progressive enhancement, no reveal on
// post bodies or the résumé, hover lift on pillars, slow gradient on /studio.
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/motion.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, POST_PATH, launch } from "./lib.mjs";

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

async function open(path, vw = 1440, vh = 900) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh } });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  return { ctx, page };
}

for (const path of ["/", "/studio"]) {
  test(`${path}: below-the-fold sections start hidden once JS marks the document, then reveal on scroll`, async () => {
    const { ctx, page } = await open(path);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("reveal-on")), true, "html.reveal-on set by JS");
    const state = await page.evaluate(() =>
      [...document.querySelectorAll("[data-reveal]")].map((el) => ({
        below: el.getBoundingClientRect().top > innerHeight,
        revealed: el.classList.contains("is-revealed"),
        opacity: getComputedStyle(el).opacity,
      })),
    );
    assert.ok(state.length >= 3, `expected >=3 reveal blocks, found ${state.length}`);
    const below = state.filter((s) => s.below);
    assert.ok(below.length >= 2, "some reveal blocks are below the fold");
    for (const s of below) assert.deepEqual([s.revealed, s.opacity], [false, "0"], "below-fold block is hidden before it is seen");
    for (const s of state.filter((x) => !x.below)) assert.equal(s.opacity, "1", "above-the-fold blocks are never hidden");
    // scroll to the bottom in steps (instant: html has smooth scrolling) and wait out the transition
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y <= h; y += 400) {
      await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].map((el) => getComputedStyle(el).opacity));
    assert.deepEqual([...new Set(after)], ["1"], "everything is visible after scrolling through");
    await ctx.close();
  });
}

test("post bodies and the résumé never animate: no reveal targets at all", async () => {
  for (const path of [POST_PATH, "/resume"]) {
    const { ctx, page } = await open(path);
    const r = await page.evaluate(() => ({
      n: document.querySelectorAll("[data-reveal]").length,
      reveal: document.documentElement.classList.contains("reveal-on"),
      anims: document.getAnimations().length,
    }));
    await ctx.close();
    assert.equal(r.n, 0, `${path}: [data-reveal] count`);
    assert.equal(r.anims, 0, `${path}: running animations`);
  }
});

test("no reveal on individual paragraphs anywhere", async () => {
  for (const path of ["/", "/studio", "/blog", POST_PATH]) {
    const { ctx, page } = await open(path);
    const n = await page.evaluate(() => document.querySelectorAll("p[data-reveal], li[data-reveal], [data-reveal] p[data-reveal]").length);
    await ctx.close();
    assert.equal(n, 0, `${path}: paragraph-level reveal targets`);
  }
});

test("/studio: pillars lift on hover", async () => {
  const { ctx, page } = await open("/studio");
  const pillar = page.locator(".st-pillar").first();
  await pillar.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);
  const before = await pillar.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
  await pillar.hover();
  await page.waitForTimeout(500);
  const hovered = await pillar.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
  await ctx.close();
  assert.equal(before, 0);
  assert.ok(hovered < 0 && hovered >= -8, `hover translateY ${hovered}px should be a small lift`);
});

test("/studio: a slow accent gradient drifts behind the hero", async () => {
  const { ctx, page } = await open("/studio");
  const g = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector(".st-top"), "::before");
    return { name: cs.animationName, dur: parseFloat(cs.animationDuration), bg: cs.backgroundImage, running: document.getAnimations().length };
  });
  await ctx.close();
  assert.notEqual(g.name, "none");
  assert.ok(g.dur >= 15, `gradient drift should be slow, got ${g.dur}s`);
  assert.match(g.bg, /gradient/);
  assert.ok(g.running >= 1);
});

test("card hover lift also applies to the home project cards", async () => {
  const { ctx, page } = await open("/");
  const el = page.locator(".project").first();
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);
  await el.hover();
  await page.waitForTimeout(500);
  const y = await el.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42);
  await ctx.close();
  assert.ok(y < 0 && y >= -8, `project hover translateY ${y}px`);
});

const audit = (page) =>
  page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll("*")) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        const id = `${el.tagName}.${el.className}${pseudo ?? ""}`;
        if (cs.animationName !== "none") bad.push(`${id} animation ${cs.animationName}`);
        if (!cs.transitionDuration.split(",").every((d) => parseFloat(d) === 0)) bad.push(`${id} transition ${cs.transitionDuration}`);
      }
    }
    return bad.slice(0, 10);
  });

for (const path of ["/", "/studio"]) {
  test(`${path} in print: everything visible, no animation or transition, no mesh`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 816, height: 1056 } });
    const page = await ctx.newPage();
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    await page.waitForTimeout(300);
    const bad = await audit(page);
    const hidden = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].filter((el) => getComputedStyle(el).opacity !== "1").length);
    const canvas = await page.evaluate(() => [...document.querySelectorAll("canvas")].filter((c) => getComputedStyle(c.parentElement).display !== "none").length);
    await ctx.close();
    assert.deepEqual(bad, []);
    assert.equal(hidden, 0);
    assert.equal(canvas, 0, "mesh is not printed");
  });
}
