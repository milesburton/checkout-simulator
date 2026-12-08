# Checkout Shift

A browser simulation of what self-checkouts do to a supermarket. `README.md` says what it models.

## Stack and commands

TypeScript (strict), Vite, Canvas 2D, Vitest. Node 22.12 or later. No runtime dependencies.

```sh
npm ci
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

## Rules

- `src/sim` never touches the DOM and is deterministic: fixed 0.1 s ticks, seeded generators, no
  `Math.random()`. Give a new source of chance its own generator, so that the same customers still
  arrive when a setting changes.
- `CarPark` (everything outside) must never affect what happens inside the store.
- Numbers belong in `src/data.ts`. They are illustrative assumptions: never present them as retailer
  data.
- After a visual change, run the app and look at a screenshot.
- British English in the interface and the docs. Conventional Commits.
- See `REPO_STANDARDS.md`, including its Deviations section.

## Deployment

The repository is private, but the GitHub Pages site is public. Every push to `main` that passes CI
is deployed, so nothing private may go into `src/`.
