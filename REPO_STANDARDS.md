# Repo Standards

A shared baseline for Miles's own repositories (homelab-docs,
veta-trading-platform, and others going forward). Framework-specific
detail belongs in each repo's own `CLAUDE.md`/`AGENTS.md` — this file is
the stack-agnostic contract every repo should meet, regardless of
whether it's Astro, React/Vite, a Deno script collection, or something
else.

Individual repos may already exceed this — this doc is the floor, not a
replacement for repo-specific detail.

## 1. Testing: full coverage where it makes sense

"Full coverage" does not mean 100% line coverage everywhere, or testing
things that can't meaningfully be tested in CI. It means:

- **Pure logic gets unit tests.** Parsing, data transforms, status
  computation, anything with inputs/outputs and no external
  dependency — e.g. `computeUptime()`/`lastOnline()` in
  `homelab-docs/src/pages/api/status.ts`, or `flatten()` in
  `network-topology.ts`. Target ~80%+ coverage on this class of code,
  matching the existing target in `VETA_STANDARDS.md`.
- **Components with real logic get component tests.** Not "does this
  div render" — Vitest/Testing-Library or equivalent for things with
  actual branching, state, or user interaction.
- **Build/render gets a smoke test**, minimum: does the project build,
  does the app boot, do the main routes/pages return 200 with no
  console errors. `homelab-docs/.github/workflows/build-check.yml`
  already does the build half of this.
- **Live infrastructure is not unit-tested.** Pi-hole, Caddy, step-ca,
  Proxmox, physical hosts — these get documentation (service docs,
  incident logs, the `backups/` convention already used in
  homelab-docs), not CI assertions. Don't try to mock a homelab.
  Where it's valuable, a *manual* smoke-test script (like
  `zoo-stability-smoke-test.sh`) is the right tool, run by hand or on
  a schedule against real hardware — not part of `npm test`.
- **No coverage theater.** A test that always passes regardless of the
  code under test is worse than no test — it's actively reviewed and
  removed on sight, same standard as a code review would apply to
  any other repo.

## 2. CI: minimum bar per repo

Every repo gets, at minimum:

1. **Build check** — the project builds cleanly on push/PR to main.
2. **Lint** — whatever linter the stack uses (Biome, ESLint, etc.),
   recommended rules enabled at minimum.
3. **Typecheck**, if the language has one (TypeScript `strict: true`).
4. **Unit tests**, once any exist for the repo (see §1) — CI should
   fail the build on a failing test, not just report it.
5. **Secret scanning** (gitleaks or equivalent) — cheap, high value,
   add to every repo regardless of size.

Beyond that (CodeQL, E2E/Playwright, release-please, Pages
deploy) — add per-repo as the repo's risk profile and size justify it.
A scratch/docs repo like homelab-docs doesn't need all of them on day
one.

## 3. Issues: GitHub is the system of record for problems

Anything that's a defect, a gap, or a "this should be fixed" — not a
vague idea or open design question — gets filed as a GitHub issue on
the relevant repo, not just left in chat, a memory file, or a TODO
comment buried in code.

- **File the issue as soon as the problem is identified**, even if the
  fix isn't happening in the same session. A memory file
  (`homelab_docs_todo.md` etc.) can track *planning* context and
  cross-session handoff notes, but the issue itself is the durable,
  shareable, closeable record — memory is not a substitute for it.
- **Use labels** consistently: at minimum `bug` / `enhancement` /
  `chore`, plus a `homelab` label on infra-only repos to distinguish
  "the docs site has a bug" from "a physical host needs attention."
- **Link commits/PRs to issues** (`Fixes #12`, `Closes #12`) so closure
  is automatic and traceable.
- **A memory TODO item that names a concrete actionable problem should
  become a GitHub issue**, with the memory entry updated to point at
  the issue number rather than duplicating the description.

## 4. Commits: Conventional Commits

Same format across all repos:

```
<type>(<scope>): <subject>

<body>

<footer>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`chore`.

## 5. Backups for anything with a config that can't be `git clone`'d back

Established in homelab-docs this session (`backups/opnsense/`,
`backups/pihole/`, `backups/caddy-home/`, `backups/step-ca/`) — any
repo that documents/manages real infrastructure should have a
`scripts/backup-<service>-config.sh` + `backups/<service>/` pair for
every service whose config lives outside git (router, DNS, CA,
reverse proxy, etc.). Timestamped snapshots plus a `-latest` pointer,
committed raw into the private repo (small, low-value secrets like
hashed passwords are acceptable per-repo judgment call — document the
reasoning once, as `opnsense.md` does, rather than re-litigating it
per file).

## 6. Documentation

- `README.md`: overview, status, quick start.
- `CLAUDE.md` (or `AGENTS.md`): the thing this file complements —
  repo-specific conventions, stack, and any deviation from this
  standards doc (with a one-line reason).
- For infra-documentation repos specifically (homelab-docs): a service
  doc per component, following the existing pattern (`Where it runs`,
  `How it was built`, `Known issues`, `Incident log`) — this is
  already working well, keep it.

## 7. Pull requests: show visible changes with screenshots

Any PR that changes something a person sees (UI, a rendered page, a
chart, a game, a generated image) includes screenshots **inline in the
PR description**, not only as a CI artifact to download.

- **Show before and after** for changes to existing UI; for new UI,
  "after" alone is enough. Crop to the area that changed, and include a
  full-page shot when layout could be affected.
- **Capture them by running the app** (Playwright or the repo's
  screenshot spec). Never mock them up. Look at them before posting:
  they also serve as the visual check that the change works.
- **Host them so they render inline:** attach to the PR, or commit to the
  PR branch and link by commit SHA. Never put private network details in
  screenshots on a public repo.
- **CI screenshot bots don't replace this.** A bot comment that lists
  changed files with a download link (as in veta-trading-platform) is
  useful for regressions, but it doesn't show the reviewer the intended
  change.
- Non-visual PRs (backend, CI, deps) need no screenshots; say so
  in one line if the change might look visual.

## 8. Working with AI agents: checkpoint as you go

Agent sessions drop, run out of context or get summarised. Work must be
resumable from what was written down, not from the conversation.

- **Checkpoint after every meaningful step**, not at the end: a decision,
  a commit, a PR, a merge, a finding, a change of plan.
- **Each checkpoint records both:**
  1. what was done: actions, commits/PRs, what was deliberately *not*
     done, and any in-flight state (running jobs, open branches);
  2. the next steps **the user** asked for, in their own words, kept
     separate from the agent's own suggestions.
- **Where:** the agent's memory (resume note) and, for anything durable,
  the repo's docs or homelab-docs, committed. Problems that need fixing
  become GitHub issues (§3); the checkpoint points at the issue.
- **Small slices.** Pick one well-bounded piece, finish it to a merged PR,
  checkpoint, then move on. Don't widen scope mid-task without asking.
- **Outward-facing actions** (merges, deploys, firewall/DNS changes,
  deletes) only with the user's explicit go-ahead; record that go-ahead
  in the checkpoint.

## Rollout status

| Repo | Status |
|---|---|
| homelab-docs | Baseline applied 2026-09-23 — see its own `CLAUDE.md`/issues for current state |
| veta-trading-platform | Not yet reviewed against this baseline (not checked out locally as of 2026-09-23) |

Adopting this in a new repo: copy this file in, add a repo-specific
`## Deviations` section at the bottom naming anything that doesn't
apply and why, and open the first-pass CI/testing/issues work as
tracked GitHub issues rather than doing it silently.

## Deviations

- **Coverage is measured on the simulation only (§1).** It must stay above 80%. The drawing code and the
  panel have a Playwright smoke test instead, and are checked by eye in screenshots on each pull
  request (§7).
- **No backups (§5).** There is nothing to back up outside git.
