// @ts-check
import { defineConfig } from 'astro/config';
import remarkRequireAlt from './src/plugins/remark-require-alt.mjs';
import remarkVideo from './src/plugins/remark-video.mjs';
import remarkYoutube from './src/plugins/remark-youtube.mjs';
import recorder from './src/plugins/vite-recorder.mjs';

// https://astro.build/config
export default defineConfig({
  // Final public URL (used for sitemap/SEO absolute links). The custom domain
  // itself is connected last (via public/CNAME + DNS) so the live Wix site is
  // not interrupted during development. No `base` needed for an apex domain.
  site: 'https://hyeyoungjo.com',
  markdown: {
    // Every image needs alt text (the build fails otherwise).
    // Authoring magic: `![](./x.mp4|.gif)` -> <video>; a bare YouTube URL -> embed.
    remarkPlugins: [remarkRequireAlt, remarkVideo, remarkYoutube],
  },
  // /record saves blog readings through this; it runs in `npm run dev` only.
  vite: { plugins: [recorder()] },
});
