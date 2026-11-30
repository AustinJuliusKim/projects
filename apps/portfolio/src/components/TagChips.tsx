import { tagSlug } from "../tag-utils.mjs";

/** Tag chips that link to /blog/tag/:tag. Renders nothing for a post with no tags. */
export default function TagChips({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="chips">
      {tags.map((tag) => (
        <a key={tag} className="chip chip-link" href={`/blog/tag/${tagSlug(tag)}`}>
          {tag}
        </a>
      ))}
    </div>
  );
}
