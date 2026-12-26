// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  // Served from https://0-draft.github.io/aws-notes/bill/ on GitHub Pages.
  // localePath() adds the base to every internal link and stripLocale() removes it.
  site: 'https://0-draft.github.io',
  base: '/aws-notes/bill',
  trailingSlash: 'always',

  // Routing is hand-rolled: English is served unprefixed from src/pages/, and
  // each additional locale gets a src/pages/<lang>/ directory plus an entry in
  // LANGS (src/i18n/strings.ts). Astro's built-in `i18n` option is deliberately
  // not used. It would duplicate that with a second source of truth.
  integrations: [
    mdx(),
    sitemap({
      i18n: {
        defaultLocale: 'en',
        locales: { en: 'en', ja: 'ja' },
      },
    }),
  ],
});
