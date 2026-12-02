// Home page cards: project cards in a 2-column grid (>=1024px), experience cards on a timeline,
// tech-stack chips, and the animated gradient border (hover + :focus-within, never at rest,
// never under reduced motion, no layout shift, visible in dark mode).
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/home-cards.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE, ROOT, launch } from "./lib.mjs";

// data.ts is plain data once the type annotations are ignored: evaluate the two array literals.
const src = readFileSync(join(ROOT, "src", "data.ts"), "utf8");
function literal(startMarker) {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `${startMarker} found in data.ts`);
  const from = start + startMarker.length - 1; // the "["
  const end = src.indexOf("\n];", from);
  return new Function(`return ${src.slice(from, end + 2)}`)();
}
const projects = literal("export const projects: Project[] = [");
const experience = literal("export const experience: Job[] = [");

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

async function open(vw, vh, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...opts });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  return { ctx, page };
}
const jump = (page, sel) =>
  page.evaluate((s) => {
    document.documentElement.style.scrollBehavior = "auto";
    document.querySelector(s).scrollIntoView({ block: "center" });
  }, sel);

const boxes = (page, sel) =>
  page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  }), sel);

for (const [vw, cols] of [[1024, 2], [1440, 2], [1920, 2], [390, 1]]) {
  test(`@${vw}: 4 project cards, ${cols} per row, equal height within a row`, async () => {
    const { ctx, page } = await open(vw, 900, { reducedMotion: "reduce" });
    const b = await boxes(page, "#work article.card");
    await ctx.close();
    assert.equal(b.length, 4);
    assert.equal(projects.length, 4);
    const rows = [];
    for (const c of b) {
      const row = rows.find((r) => Math.abs(r[0].y - c.y) < 2);
      row ? row.push(c) : rows.push([c]);
    }
    assert.deepEqual(rows.map((r) => r.length), Array(4 / cols).fill(cols));
    for (const r of rows) {
      for (const c of r) assert.ok(Math.abs(c.h - r[0].h) <= 1, `equal heights in a row (${c.h} vs ${r[0].h})`);
      if (cols === 2) assert.ok(r[1].x >= r[0].x + r[0].w, "second card sits right of the first");
    }
    if (cols === 1) for (let i = 1; i < b.length; i++) assert.ok(b[i].y >= b[i - 1].y + b[i - 1].h, "stacked");
  });
}

test("every project's name, tagline, status, highlights, spec and links are present and visible; chips match stack", async () => {
  const { ctx, page } = await open(1440, 900, { reducedMotion: "reduce" });
  const cards = page.locator("#work article.card");
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    const card = cards.nth(i);
    await card.scrollIntoViewIfNeeded();
    assert.equal(await card.locator("h3").innerText().then((t) => t.includes(p.name)), true, `${p.name} heading`);
    assert.ok(await card.getByText(p.tagline, { exact: true }).isVisible(), `${p.name} tagline`);
    assert.ok(await card.locator(".badge").isVisible(), `${p.name} status badge`);
    if (p.statusNote) assert.ok(await card.getByText(p.statusNote, { exact: true }).isVisible(), `${p.name} status note`);
    assert.ok(await card.locator("p.desc").isVisible(), `${p.name} description`);
    for (const h of p.highlights) assert.ok(await card.getByText(h, { exact: true }).isVisible(), `${p.name} highlight: ${h.slice(0, 30)}`);
    assert.equal(await card.locator(".spec .spec-row").count(), p.spec.length, `${p.name} spec rows`);
    const links = [];
    if (p.status === "live" && p.live) links.push(p.live);
    if (p.source) links.push(p.source);
    assert.equal(await card.locator(".p-links a").count(), links.length, `${p.name} link count`);
    for (const href of links) assert.ok(await card.locator(`a[href="${href}"]`).isVisible(), `${p.name} link ${href}`);
    const chips = card.locator("ul.stack > li");
    assert.equal(await chips.count(), p.stack.length, `${p.name} chip count`);
    assert.deepEqual(await chips.allInnerTexts(), p.stack);
    assert.ok(await card.locator("ul.stack").getAttribute("aria-label"), "chip list is labelled");
  }
  if (projects.some((p) => p.name.startsWith("MTG"))) {
    assert.ok(await page.locator("#work .attribution").isVisible(), "MTG attribution kept");
  }
  await ctx.close();
});

test("3 experience cards in data order on a timeline, all content visible", async () => {
  const { ctx, page } = await open(1440, 900, { reducedMotion: "reduce" });
  assert.equal(experience.length, 3);
  assert.equal(await page.locator("#experience ol.timeline").count(), 1, "timeline element");
  const cards = page.locator("#experience ol.timeline article.card");
  assert.equal(await cards.count(), 3);
  for (let i = 0; i < experience.length; i++) {
    const j = experience[i];
    const card = cards.nth(i);
    await card.scrollIntoViewIfNeeded();
    assert.ok(await card.locator("h3").innerText().then((t) => t.includes(j.company)), j.company);
    assert.ok(await card.getByText(j.role, { exact: true }).isVisible(), `${j.company} role`);
    assert.ok(await card.getByText(j.period, { exact: true }).isVisible(), `${j.company} period`);
    for (const b of j.bullets) assert.ok(await card.getByText(b, { exact: true }).isVisible(), `${j.company}: ${b.slice(0, 30)}`);
  }
  // the rail and dots exist and sit left of the cards
  const t = await page.evaluate(() => {
    const ol = document.querySelector("#experience .timeline");
    const rail = getComputedStyle(ol, "::before");
    const dot = getComputedStyle(document.querySelector("#experience .tl-item"), "::before");
    const card = document.querySelector("#experience article.card").getBoundingClientRect();
    return { rail: [rail.content, rail.width, rail.position], dot: [dot.content, dot.borderRadius], cardLeft: card.left, olLeft: ol.getBoundingClientRect().left };
  });
  assert.notEqual(t.rail[0], "none");
  assert.equal(t.rail[2], "absolute");
  assert.notEqual(t.dot[0], "none");
  assert.ok(t.cardLeft > t.olLeft + 12, "cards are indented to leave room for the rail");
  await ctx.close();
});

const sweep = (page, sel) =>
  page.evaluate((s) => {
    const cs = getComputedStyle(document.querySelector(s), "::before");
    return { name: cs.animationName, angle: cs.getPropertyValue("--angle").trim(), opacity: cs.opacity, state: cs.animationPlayState };
  }, sel);
const CARD = "#work article.card";

test("gradient border: static at rest, sweeping on hover and on :focus-within", async () => {
  const { ctx, page } = await open(1440, 900);
  await jump(page, CARD);
  await page.waitForTimeout(1000);
  const rest = await sweep(page, CARD);
  assert.equal(rest.name, "none", "not animating at rest");
  assert.equal(rest.opacity, "0", "overlay hidden at rest");
  await page.waitForTimeout(300);
  assert.deepEqual(await sweep(page, CARD), rest, "rest state is static");
  assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.("article.card")).length), 0);

  await page.locator(CARD).first().hover();
  await page.waitForTimeout(350);
  const a = await sweep(page, CARD);
  assert.notEqual(a.name, "none", "animation-name set on hover");
  assert.equal(a.state, "running");
  assert.equal(a.opacity, "1");
  await page.waitForTimeout(300);
  const b = await sweep(page, CARD);
  assert.notEqual(a.angle, b.angle, `--angle advances over 300ms (${a.angle} -> ${b.angle})`);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  assert.equal((await sweep(page, CARD)).name, "none", "stops when the pointer leaves");

  // keyboard parity: focusing a link inside the card
  await page.locator(`${CARD} a`).first().focus();
  await page.waitForTimeout(350);
  const f1 = await sweep(page, CARD);
  assert.notEqual(f1.name, "none", "focus-within starts the sweep");
  await page.waitForTimeout(300);
  assert.notEqual(f1.angle, (await sweep(page, CARD)).angle, "focus sweep advances");
  assert.equal(await page.evaluate((s) => document.querySelectorAll(s).length && getComputedStyle(document.querySelectorAll(s)[1], "::before").animationName, CARD), "none", "only the focused card sweeps");
  await ctx.close();
});

test("gradient border: never animates under prefers-reduced-motion, hover or focus", async () => {
  const { ctx, page } = await open(1440, 900, { reducedMotion: "reduce" });
  await jump(page, CARD);
  await page.locator(CARD).first().hover();
  await page.waitForTimeout(500);
  const h = await sweep(page, CARD);
  assert.equal(h.name, "none");
  assert.equal(h.opacity, "1", "static accent border on hover is fine");
  await page.mouse.move(2, 2);
  await page.locator(`${CARD} a`).first().focus();
  await page.waitForTimeout(500);
  assert.equal((await sweep(page, CARD)).name, "none");
  const a1 = (await sweep(page, CARD)).angle;
  await page.waitForTimeout(300);
  assert.equal((await sweep(page, CARD)).angle, a1);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "no running animations or transitions");
  await ctx.close();
});

test("hover and focus cause no layout shift (card boxes unchanged)", async () => {
  const { ctx, page } = await open(1440, 900);
  await jump(page, CARD);
  await page.waitForTimeout(1000);
  const before = await boxes(page, "#work article.card");
  const sh = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.locator(CARD).nth(1).hover();
  await page.waitForTimeout(600);
  assert.deepEqual(await boxes(page, "#work article.card"), before, "hover");
  await page.mouse.move(2, 2);
  await page.locator(`${CARD} a`).nth(2).focus();
  await page.waitForTimeout(600);
  assert.deepEqual(await boxes(page, "#work article.card"), before, "focus");
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), sh);
  await ctx.close();
});

for (const mode of ["dark", "light"]) {
  test(`${mode} mode: cards and their borders are visible against the page`, async () => {
    const { ctx, page } = await open(1440, 900, { colorScheme: mode, reducedMotion: "reduce" });
    await jump(page, CARD);
    const r = await page.evaluate(() => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (c) => {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = "#000";
        canvas.fillStyle = c;
        canvas.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
        return { r, g, b, a };
      };
      const lum = ({ r, g, b }) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const card = document.querySelector("#work article.card");
      const cs = getComputedStyle(card);
      const bg = rgb(getComputedStyle(document.body).backgroundColor);
      const border = rgb(cs.borderTopColor);
      const fill = rgb(cs.backgroundColor);
      const text = rgb(getComputedStyle(card.querySelector("p.desc")).color);
      return { opacity: cs.opacity, vis: cs.visibility, bw: cs.borderTopWidth, border: ratio(border, bg), fillVsBg: ratio(fill, bg), text: ratio(text, fill), borderAlpha: border.a };
    });
    await ctx.close();
    assert.equal(r.opacity, "1");
    assert.equal(r.vis, "visible");
    assert.equal(r.bw, "1px");
    assert.equal(r.borderAlpha, 255, "border is opaque");
    assert.ok(r.border >= 1.25, `border contrast vs background ${r.border.toFixed(2)} >= 1.25`);
    assert.ok(r.text >= 7, `body text contrast on the card ${r.text.toFixed(2)}`);
  });
}

test("dark mode: a hovered card shows the accent sweep over a visible card", async () => {
  const { ctx, page } = await open(1440, 900, { colorScheme: "dark" });
  await jump(page, CARD);
  await page.waitForTimeout(1000);
  await page.locator(CARD).first().hover();
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector("#work article.card"), "::before");
    return { img: cs.backgroundImage, op: cs.opacity, name: cs.animationName };
  });
  await ctx.close();
  assert.match(r.img, /conic-gradient/);
  assert.equal(r.op, "1");
  assert.notEqual(r.name, "none");
});
