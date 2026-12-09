// Writes the coverage and test results as shields.io endpoint badges into the built site, so
// the README can show them even though the repository is private. Run after test:coverage and build.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

const coverage = read('coverage/coverage-summary.json').total.statements.pct;
const tests = read('coverage/tests.json');

function colour(percent) {
  if (percent >= 95) return 'brightgreen';
  if (percent >= 80) return 'green';
  if (percent >= 60) return 'yellow';
  return 'red';
}

const badges = {
  'coverage.json': {
    label: 'coverage',
    message: `${Math.floor(coverage)}%`,
    color: colour(coverage),
  },
  'tests.json': {
    label: 'tests',
    message: `${tests.numPassedTests} passed`,
    color: tests.numFailedTests === 0 ? 'brightgreen' : 'red',
  },
};

const out = new URL('dist/badges/', root);
mkdirSync(out, { recursive: true });
for (const [name, badge] of Object.entries(badges)) {
  writeFileSync(new URL(name, out), `${JSON.stringify({ schemaVersion: 1, ...badge })}\n`);
}
console.log(
  Object.values(badges)
    .map((badge) => `${badge.label}: ${badge.message}`)
    .join(', '),
);
