import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/** The commit being built: GitHub Actions says so, otherwise ask git. */
function commitSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execSync('git rev-parse HEAD', { cwd: projectRoot }).toString().trim();
  } catch {
    return '';
  }
}

export default defineConfig({
  // index.html lives in src/, so that is Vite's root.
  root: 'src',
  // Relative asset URLs work on GitHub Pages whatever the repository is called.
  base: './',
  // Shown in the status bar.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMMIT_SHA__: JSON.stringify(commitSha()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __REPO_URL__: JSON.stringify('https://github.com/milesburton/checkout-simulator'),
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  test: {
    root: projectRoot,
    include: ['tests/**/*.test.ts'],
    // Some tests simulate several hours.
    testTimeout: 90_000,
    environment: 'node',
    coverage: {
      // json-summary feeds the README badges (scripts/badges.mjs).
      reporter: ['text', 'html', 'json-summary'],
      // The drawing code is covered by the browser test instead.
      include: ['src/sim/**', 'src/buildInfo.ts', 'src/utils.ts', 'src/tileMap.ts', 'src/data.ts'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
