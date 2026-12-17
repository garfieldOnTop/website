import { defineConfig } from 'vite';
import path from 'node:path';

// Builds the public storefront client bundle (src/public/main.js + CSS) into
// dist/assets with a manifest the server reads to inject the hashed assets
// into server-rendered pages. Static files from public/ are copied to dist/.
export default defineConfig({
  root: process.cwd(),
  publicDir: 'public',
  base: '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: path.resolve(process.cwd(), 'src/public/main.js'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
