// Captures the 390px element boxes the mobile-unchanged gate compares against.
// Run it ONLY against a build of the commit whose mobile layout is the reference
// (origin/main before the desktop-layout change):
//   SERVER_URL=http://localhost:4173 node scripts/gates/capture-baseline.mjs
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { BASE, ROOT, MOBILE_SPECS, launch, measure, newMobilePage, entryChunk, gz } from "./lib.mjs";

const file = join(import.meta.dirname, "baseline.json");
const out = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const browser = await launch();
const { ctx, page } = await newMobilePage(browser);
out.mobile390 = {};
for (const [path, sels] of Object.entries(MOBILE_SPECS)) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  out.mobile390[path] = await measure(page, sels);
}
// /resume under print emulation: the box the print gate checks layout against.
{
  const c = await browser.newContext({ viewport: { width: 816, height: 1056 }, reducedMotion: "reduce" });
  const p = await c.newPage();
  await p.goto(BASE + "/resume", { waitUntil: "networkidle" });
  await p.emulateMedia({ media: "print" });
  out.printResume = await measure(p, [".resume", ".r-head", ".r-section"]);
  await c.close();
}
await browser.close();
const entry = entryChunk();
out.entryGzipBytes = gz(entry);
out.entryFile = entry.slice(ROOT.length + 1);
out.capturedFrom = process.env.BASELINE_REF || "origin/main";
writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ entry: out.entryFile, entryGzipBytes: out.entryGzipBytes }, null, 2));
