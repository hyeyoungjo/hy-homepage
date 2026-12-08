import { getCollection, type CollectionEntry } from 'astro:content';

export type Lang = 'en' | 'ko';
export type BlogEntry = CollectionEntry<'blog'>;
export interface Post {
  slug: string;
  en?: BlogEntry;
  ko?: BlogEntry;
  /** Whichever version exists, English first — used for date and tags. */
  main: BlogEntry;
}

/** Pair <slug>/en.md and <slug>/ko.md into one post, newest first. */
export async function loadPosts(): Promise<Post[]> {
  const entries = await getCollection('blog', ({ data }) => !data.draft);
  const bySlug = new Map<string, Partial<Record<Lang, BlogEntry>>>();
  for (const e of entries) {
    const [slug, lang] = e.id.split('/') as [string, Lang];
    bySlug.set(slug, { ...bySlug.get(slug), [lang]: e });
  }
  return [...bySlug]
    .map(([slug, v]) => ({ slug, ...v, main: (v.en ?? v.ko)! }))
    .sort((a, b) => +b.main.data.date - +a.main.data.date);
}
