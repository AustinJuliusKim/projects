export type Taggable = { slug: string; date: string; tags: string[]; draft?: boolean };
export type TagEntry = { tag: string; slug: string; count: number };

export function tagSlug(tag: string): string;
export function postsForTag<T extends Taggable>(posts: readonly T[], tag: string): T[];
export function allTags(posts: readonly Taggable[]): TagEntry[];
export function tagLabel(posts: readonly Taggable[], tag: string): string | undefined;
