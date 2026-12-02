// /studio hero beside the form at >=1024px, stacked below it, form markup untouched.
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/studio-hero.test.mjs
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

async function geometry(vw, vh) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/studio", { waitUntil: "networkidle" });
  const g = await page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY };
    };
    const hero = document.querySelector(".st-hero");
    const parts = [".eyebrow", "h1", ".lede", ".cta-row"].map((s) => box(hero.querySelector(s)));
    return {
      heroRight: Math.max(...parts.map((p) => p.right)),
      heroLeft: Math.min(...parts.map((p) => p.left)),
      heroTop: parts[0].top,
      heroBottom: Math.max(...parts.map((p) => p.bottom)),
      card: box(document.querySelector(".st-card")),
      submit: box(document.querySelector('#lead-form button[type="submit"]')),
      firstInput: box(document.querySelector("#f-firstName")),
    };
  });
  await ctx.close();
  return g;
}

for (const [vw, vh] of [[1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  test(`@${vw}x${vh}: hero text left, form card right, top-aligned`, async () => {
    const g = await geometry(vw, vh);
    assert.ok(g.card.left >= g.heroRight + 16, `card left ${g.card.left} must be right of hero text right edge ${g.heroRight}`);
    assert.ok(g.card.top < vh, `card top ${g.card.top} is within the first viewport (${vh})`);
    assert.ok(Math.abs(g.card.top - g.heroTop) <= 8, `top-aligned: card ${g.card.top} vs hero ${g.heroTop}`);
  });
}

test("@1440x900: the whole signup form, button included, is above the fold", async () => {
  const g = await geometry(1440, 900);
  assert.ok(g.firstInput.top < 900, "first field above the fold");
  assert.ok(g.submit.bottom <= 900, `submit button bottom ${g.submit.bottom} must be <= 900`);
});

for (const vw of [1023, 900, 768, 390]) {
  test(`@${vw}: stacked, hero text above the form card, same left edge`, async () => {
    const g = await geometry(vw, 900);
    assert.ok(g.card.top >= g.heroBottom, `card top ${g.card.top} is below hero bottom ${g.heroBottom}`);
    assert.ok(Math.abs(g.card.left - g.heroLeft) <= 1, `card left ${g.card.left} vs hero left ${g.heroLeft}`);
  });
}

test("form markup contract survives: ids, honeypot, aria-live", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/studio", { waitUntil: "networkidle" });
  const r = await page.evaluate(() => ({
    form: !!document.querySelector("form#lead-form"),
    ids: ["f-firstName", "f-email", "f-businessName", "f-businessType", "f-city", "f-website", "f-company", "f-consent"].filter(
      (id) => !document.getElementById(id),
    ),
    honeypot: !!document.querySelector('.st-hp[aria-hidden="true"] #f-company[tabindex="-1"][autocomplete="off"]'),
    live: !!document.querySelector('#lead-form [aria-live="polite"]'),
    anchors: [...document.querySelectorAll('a[href="#lead-form"]')].length,
    hrefHow: !!document.querySelector('a[href="#how"]'),
  }));
  await ctx.close();
  assert.equal(r.form, true);
  assert.deepEqual(r.ids, []);
  assert.equal(r.honeypot, true);
  assert.equal(r.live, true);
  assert.ok(r.anchors >= 2);
  assert.equal(r.hrefHow, true);
});
