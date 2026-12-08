import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  // index.html lives in src/, so that is Vite's root.
  root: 'src',
  // Relative asset URLs work on GitHub Pages whatever the repository is called.
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  test: {
    root: projectRoot,
    include: ['tests/**/*.test.ts'],
    // Some tests simulate several hours.
    testTimeout: 30_000,
    environment: 'node',
  },
});
