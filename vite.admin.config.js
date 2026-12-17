import { defineConfig } from 'vite';
import path from 'node:path';

// Builds the admin CMS single-page app into dist/admin (separate visual
// identity, same palette and fonts as the public site).
export default defineConfig({
  root: path.resolve(process.cwd(), 'admin'),
  base: '/admin/',
  publicDir: false,
  build: {
    outDir: path.resolve(process.cwd(), 'dist/admin'),
    emptyOutDir: false,
    rollupOptions: {
      input: path.resolve(process.cwd(), 'admin/index.html'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
