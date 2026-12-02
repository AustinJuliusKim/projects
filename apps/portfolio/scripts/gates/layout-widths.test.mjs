// Desktop container widths. Marketing pages (/, /studio) widen at >=1024 / >=1440;
// reading pages keep their reading width; the nav lines up with the page content.
// Needs a served build: SERVER_URL=http://localhost:4173 node --test scripts/gates/layout-widths.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, POST_PATH, launch } from "./lib.mjs";

const VIEWPORTS = [390, 1023, 1024, 1280, 1439, 1440, 1920];
const MARKETING = ["/", "/studio"];
const READING = ["/blog", "/blog/tag/agents", POST_PATH];

const cap = (vw, wide) => (wide ? (vw >= 1440 ? 1200 : vw >= 1024 ? 1080 : 720) : 720);
const expected = (vw, wide) => Math.min(vw, cap(vw, wide));

let browser;
before(async () => {
  browser = await launch();
});
after(async () => {
  await browser?.close();
});

async function visit(path, vw, init) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  try {
    return await init(page);
  } finally {
    await ctx.close();
  }
}

const widths = (page) =>
  page.evaluate(() => {
    const w = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), left: Math.round(r.left) };
    };
    return { main: w("main .wrap"), nav: w(".nav .wrap"), foot: w("footer .wrap") };
  });

for (const path of [...MARKETING, ...READING]) {
  const wide = MARKETING.includes(path);
  for (const vw of VIEWPORTS) {
    test(`${path} @${vw}: .wrap is ${expected(vw, wide)}px (${wide ? "marketing" : "reading"})`, async () => {
      const m = await visit(path, vw, widths);
      assert.equal(m.main?.width, expected(vw, wide), "main .wrap width");
      assert.equal(m.nav?.width, m.main.width, "nav .wrap matches content width");
      assert.equal(m.nav?.left, m.main.left, "nav .wrap lines up with content");
      assert.equal(m.foot?.width, m.main.width, "footer .wrap matches content width");
    });
  }
}

for (const vw of VIEWPORTS) {
  test(`/resume @${vw}: résumé sheet keeps its width`, async () => {
    const w = await visit("/resume", vw, (page) =>
      page.evaluate(() => Math.round(document.querySelector(".resume").getBoundingClientRect().width)),
    );
    assert.equal(w, Math.min(vw - 32, 760));
  });
}

test("text blocks keep a measure: no paragraph or list line runs edge to edge", async () => {
  for (const path of MARKETING) {
    const wide = await visit(path, 1920, (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll("main p, main li")]
          .filter((el) => !el.closest(".st-card") && el.getClientRects().length)
          // widest rendered line: the text range's box, not the (possibly wider) block box
          .map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return { text: el.textContent.slice(0, 40), w: Math.round(range.getBoundingClientRect().width) };
          })
          .filter((x) => x.w > 780),
      ),
    );
    assert.deepEqual(wide, [], `${path}: blocks wider than 780px`);
  }
});

test("/studio pillar cards widen with the container (were 211px each)", async () => {
  for (const vw of [1024, 1440, 1920]) {
    const ws = await visit("/studio", vw, (page) =>
      page.evaluate(() => [...document.querySelectorAll(".st-pillar")].map((e) => Math.round(e.getBoundingClientRect().width))),
    );
    assert.equal(ws.length, 3);
    for (const w of ws) assert.ok(w >= 300, `@${vw}: pillar ${w}px < 300px`);
  }
});
