import { defineConfig } from 'vite';
import path from 'node:path';
import { pages, site } from './site.config.js';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? site.base : '/',
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    rollupOptions: {
      input: Object.fromEntries(
        pages.map((page) => [page.slug, path.resolve(process.cwd(), `${page.slug}.html`)])
      ),
    },
  },
}));
