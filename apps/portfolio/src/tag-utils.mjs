// Tag helpers shared by the React app and scripts/prerender.mjs.
// Plain .mjs (typed by tag-utils.d.mts) so build-time Node can import it
// without a TypeScript loader.

/** URL segment for a tag: lowercased, whitespace runs become "-", then URI-encoded. */
export function tagSlug(tag) {
  return encodeURIComponent(String(tag).trim().toLowerCase().replace(/\s+/g, "-"));
}

const published = (posts) => posts.filter((p) => p.draft !== true);

/** Published posts carrying `tag` (any spelling that slugs the same), newest first. */
export function postsForTag(posts, tag) {
  const slug = tagSlug(tag);
  return published(posts)
    .filter((p) => p.tags.some((t) => tagSlug(t) === slug))
    .sort((a, b) =>
      a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
    );
}

/** Every tag on a published post, once each, with post counts, ordered by slug. */
export function allTags(posts) {
  const byslug = new Map();
  for (const p of published(posts)) {
    for (const tag of p.tags) {
      const slug = tagSlug(tag);
      const entry = byslug.get(slug);
      if (entry) entry.count += 1;
      else byslug.set(slug, { tag, slug, count: 1 });
    }
  }
  return [...byslug.values()].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/** Display spelling of the tag (first one seen), or undefined if no published post has it. */
export function tagLabel(posts, tag) {
  const slug = tagSlug(tag);
  return allTags(posts).find((t) => t.slug === slug)?.tag;
}
