import { defineCollection, z } from 'astro:content';
import { glob, file } from 'astro/loaders';

// "projects" collection.
// Auto-discovery: every folder with an `index.md` under src/content/projects/
// is picked up automatically — adding a project needs ZERO code edits here.
// The entry id (and therefore the URL slug) equals the folder name.
const projects = defineCollection({
  loader: glob({ pattern: '**/index.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      // Drives the gallery type filter.
      type: z.enum(['research', 'art', 'film', 'xr', 'tool']),
      year: z.number().int(),
      date: z.coerce.date().optional(),
      authors: z.array(z.string()).default([]),
      venue: z.string().optional(),
      abstract: z.string().optional(),
      // Medium, shown before the abstract on the home page (e.g. "Acrylic painting on paper").
      medium: z.string().optional(),
      // My role on a film (e.g. "VFX compositor"), shown like an artwork's medium.
      role: z.string().optional(),
      // Box office reach for a film, e.g. "Over 12 million viewers in South Korea".
      viewers: z.string().optional(),
      // Co-located image (e.g. ./teaser.png) — auto-optimized because it lives under src/.
      teaser: image().optional(),
      teaserAlt: z.string().optional(),
      tags: z.array(z.string()).default([]),
      award: z.string().optional(),
      acceptanceRate: z.string().optional(),
      links: z
        .object({
          pdf: z.string().url().optional(),
          doi: z.string().url().optional(),
          youtube: z.string().url().optional(),
          teaser: z.string().url().optional(),
          preview: z.string().url().optional(),
          presentation: z.string().url().optional(),
          supplement: z.string().url().optional(),
          website: z.string().url().optional(),
          github: z.string().url().optional(),
          // Press coverage and a store page (e.g. Steam) for released work.
          article: z.string().url().optional(),
          store: z.string().url().optional(),
        })
        .default({}),
      // Citation formats, mirroring ACM DL's "Export Citations" menu. Each is
      // pasted verbatim from the publisher; only the ones present are offered.
      bibtex: z.string().optional(),
      endnote: z.string().optional(),
      acmref: z.string().optional(),
      // Optional full-resolution original (e.g. a Google Drive link for artworks).
      originalLink: z.string().url().optional(),
      // Show in the home page "Selected Work" rows (one row per type).
      featured: z.boolean().default(false),
      // Position within that row; lower comes first. Entries without an
      // order fall back to newest-first after the ordered ones.
      order: z.number().int().optional(),
      // Hide from the site without deleting the folder.
      draft: z.boolean().default(false),
    })
    // A teaser is the card image everywhere, so it needs its own alt text.
    .refine((d) => !d.teaser || d.teaserAlt?.trim(), {
      message: '`teaser` needs a `teaserAlt` describing the image',
    }),
});

// "news" collection — a single YAML data file of dated updates.
const news = defineCollection({
  loader: file('./src/content/news/news.yaml'),
  schema: ({ image }) =>
    z.object({
      date: z.coerce.date(),
      text: z.string(),
      link: z.string().url().optional(),
      // Optional — the words in `text` that carry the link; without it the whole sentence does.
      linkText: z.string().optional(),
      // Optional — only when the photo is part of the update, not decoration.
      image: image().optional(),
      images: z.array(image()).optional(),
      imageAlt: z.string().optional(),
      // Org marks sit before the institution name — they never replace the words.
      marks: z.array(z.enum(['autodesk', 'cau', 'cuboulder', 'dexter', 'fujitsu', 'kaist', 'prl', 'snu'])).optional(),
    })
    .refine((n) => !(n.image || n.images?.length) || n.imageAlt?.trim(), {
      message: 'a news photo needs `imageAlt` describing it',
    })
    .refine((n) => !n.linkText || (n.link && n.text.includes(n.linkText)), {
      message: '`linkText` needs a `link` and must appear verbatim in `text`',
    }),
});

// "blog" collection — one folder per post, one file per language:
//   src/content/blog/<slug>/en.md and ko.md
// Entry ids are "<slug>/en" and "<slug>/ko"; the post page pairs them by folder.
// "Reviews", not "notes": the site also lists films she worked on, and these are about other people's films.
export const BLOG_TAGS = {
  movie: { en: 'Film reviews', ko: '영화 감상' },
  essay: { en: 'Essays', ko: '에세이' },
} as const;

const blog = defineCollection({
  loader: glob({ pattern: '**/{en,ko}.md', base: './src/content/blog' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    // One sentence under the title in the blog grid: what the post is about.
    summary: z.string().optional(),
    // A short line under the title, e.g. the director of a film; `year` (of the film) goes before it.
    subtitle: z.string().optional(),
    year: z.number().int().optional(),
    date: z.coerce.date(),
    tags: z.array(z.enum(Object.keys(BLOG_TAGS) as [keyof typeof BLOG_TAGS])).default([]),
    // Her own reading of this version, under public/ (e.g. /blog/<slug>/en.mp3).
    // Leave it out until the recording exists; no player is shown without it.
    audio: z.string().optional(),
    // Length of the reading, written by /record when it joins the takes; shown on the Listen button.
    audioSeconds: z.number().optional(),
    // Co-located image (e.g. ./poster.jpg): shown beside the title and as the thumbnail in the list.
    cover: image().optional(),
    // The work the post is about, shown as a button under the title (e.g. its IMDb page).
    imdb: z.string().url().optional(),
    trailer: z.string().url().optional(),
    coverAlt: z.string().optional(),
    draft: z.boolean().default(false),
  })
  .refine((d) => !d.cover || d.coverAlt?.trim(), {
    message: '`cover` needs a `coverAlt` describing the image',
  }),
});

export const collections = { projects, news, blog };
