// @ts-check
import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { site } from './src/config/site.ts';

/** Add native lazy-loading to images rendered from Markdown. */
function rehypeLazyImages() {
  /**
   * @param {import('hast').Root} tree
   */
  return (tree) => {
    /**
     * @param {import('hast').Root | import('hast').RootContent} node
     */
    const visit = (node) => {
      if (node.type === 'element' && node.tagName === 'img') {
        node.properties ||= {};
        node.properties.loading ||= 'lazy';
        node.properties.decoding ||= 'async';
      }
      if ('children' in node) node.children.forEach(visit);
    };
    visit(tree);
  };
}

// https://astro.build/config
export default defineConfig({
  site: site.url,
  integrations: [sitemap()],
  build: {
    inlineStylesheets: 'always',
  },
  vite: {
    resolve: {
      alias: {
        'astro/entrypoints/prerender': fileURLToPath(
          import.meta.resolve('astro/entrypoints/prerender'),
        ),
      },
    },
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex, rehypeLazyImages],
    }),
  },
});
