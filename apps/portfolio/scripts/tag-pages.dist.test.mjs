// Checks the prerendered tag pages in dist/. Run after `npm run build`:
//   node --test scripts/tag-pages.dist.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { allTags, postsForTag } from "../src/tag-utils.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const posts = JSON.parse(await readFile(join(root, "src", "generated", "posts.json"), "utf8"));
const tags = allTags(posts);

test("the site has at least one tag to check", () => {
  assert.ok(tags.length > 0);
});

test("dist/blog/tag contains exactly one directory per published tag", async () => {
  const dirs = (await readdir(join(root, "dist", "blog", "tag"))).sort();
  assert.deepEqual(dirs, tags.map((t) => t.slug).sort());
});

for (const { tag, slug } of tags) {
  test(`tag page for "${tag}" has metadata and lists its posts newest first`, async () => {
    const file = join(root, "dist", "blog", "tag", slug, "index.html");
    assert.ok(existsSync(file), `${file} missing`);
    const html = await readFile(file, "utf8");

    assert.match(html, new RegExp(`<title>[^<]*${tag}[^<]*</title>`));
    assert.match(html, /<meta name="description" content="[^"]*\S[^"]*" \/>/);
    assert.ok(html.includes(`<link rel="canonical" href="https://austinjuliuskim.com/blog/tag/${slug}" />`));

    const expected = postsForTag(posts, slug).map((p) => `/blog/${p.slug}`);
    assert.ok(expected.length > 0);
    const root_ = html.slice(html.indexOf('<div id="root">'));
    const found = [...root_.matchAll(/href="(\/blog\/[^"/]+)"/g)].map((m) => m[1]);
    assert.deepEqual(found, expected);
  });
}

test("an unknown tag has no prerendered page", () => {
  assert.ok(!existsSync(join(root, "dist", "blog", "tag", "no-such-tag")));
});
