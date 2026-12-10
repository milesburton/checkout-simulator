# Checkout Simulator

A browser simulation that visualises how self-service checkouts affect a supermarket's revenue and
customer satisfaction. It is not a joke project: keep the README and docs professional. `README.md` says
what it models, and says plainly that the project was vibe coded.

## Stack and commands

TypeScript (strict), Vite, Canvas 2D, Vitest. Node 22.12 or later. No runtime dependencies.

```sh
npm ci
npm run dev
npm run lint
npm run typecheck
npm run test:coverage
npm run test:e2e
npm run build
```

## Rules

- `src/sim` never touches the DOM and is deterministic: fixed 0.1 s ticks, seeded generators, no
  `Math.random()`. Give a new source of chance its own generator, so that the same customers still
  arrive when a setting changes.
- `CarPark` (everything outside) decides when people reach the door, and whether they do. Nobody is in
  the store before that.
- One seed is noisy. Compare settings over several seeds, in tests as well.
- Numbers belong in `src/config/` (re-exported by `src/data.ts`). They are illustrative assumptions:
  never present them as retailer data.
- Keep files small and single-purpose (SOLID). ESLint's `max-lines` fails any file over 500 lines of
  code. Split before a change would cross it, by responsibility: one class or module per department,
  concern or subject, behind a narrow interface (as `Store` delegates to `src/sim/store/`). Never raise
  the limit or disable the rule to get round it. A behaviour-preserving split must leave full-day
  results for a fixed seed unchanged.
- After a visual change, run the app and look at a screenshot.
- British English in the interface and the docs. Conventional Commits.
- See `REPO_STANDARDS.md`, including its Deviations section.

## Deployment

The repository is private, but the GitHub Pages site is public. Every push to `main` that passes CI
is deployed, so nothing private may go into `src/`.

## Local delegate

Use `route_task` for any bounded text task (commit messages, PR descriptions, summaries,
extraction, classification). It automatically decides whether to run on the local Spark model or
hand back to Claude — no manual judgement needed. Always call `delegate_feedback` afterwards
with `accepted`, `edited` or `rejected`. If `route_task` returns `route: claude` or
`ok: false`, handle it yourself.
