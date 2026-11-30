// Standalone checks for src/tag-utils.mjs. Run: node --test scripts/tag-utils.test.mjs
// (apps/portfolio has no `test` script by design; this is run directly.)
import test from "node:test";
import assert from "node:assert/strict";
import { tagSlug, postsForTag, allTags, tagLabel } from "../src/tag-utils.mjs";

const post = (slug, date, tags, extra = {}) => ({ slug, date, title: slug, tags, ...extra });

const POSTS = [
  post("old", "2026-01-05", ["Agents", "claude code"]),
  post("new", "2026-07-26", ["agents", "context-engineering"]),
  post("mid", "2026-03-01", ["AGENTS"]),
  post("tie-b", "2026-03-01", ["agents"]),
  post("wip", "2026-09-01", ["agents"], { draft: true }),
  post("untagged", "2026-02-02", []),
];

test("tagSlug lowercases, hyphenates whitespace and URL-encodes", () => {
  assert.equal(tagSlug("Agents"), "agents");
  assert.equal(tagSlug("claude code"), "claude-code");
  assert.equal(tagSlug("  Claude   Code  "), "claude-code");
  assert.equal(tagSlug("c++"), "c%2B%2B");
});

test("postsForTag returns matching posts newest first, ties broken by slug", () => {
  const slugs = postsForTag(POSTS, "agents").map((p) => p.slug);
  assert.deepEqual(slugs, ["new", "mid", "tie-b", "old"]);
});

test("postsForTag matches regardless of tag spelling and slug case", () => {
  assert.deepEqual(postsForTag(POSTS, "Claude-Code").map((p) => p.slug), ["old"]);
});

test("postsForTag never returns drafts and does not mutate its input", () => {
  const before = POSTS.map((p) => p.slug);
  assert.ok(!postsForTag(POSTS, "agents").some((p) => p.slug === "wip"));
  assert.deepEqual(POSTS.map((p) => p.slug), before);
});

test("postsForTag is empty for an unknown tag", () => {
  assert.deepEqual(postsForTag(POSTS, "nope"), []);
});

test("allTags lists each tag once with counts, excluding drafts, sorted by slug", () => {
  assert.deepEqual(allTags(POSTS), [
    { tag: "Agents", slug: "agents", count: 4 },
    { tag: "claude code", slug: "claude-code", count: 1 },
    { tag: "context-engineering", slug: "context-engineering", count: 1 },
  ]);
});

test("tagLabel returns the display spelling, or undefined", () => {
  assert.equal(tagLabel(POSTS, "claude-code"), "claude code");
  assert.equal(tagLabel(POSTS, "nope"), undefined);
});
