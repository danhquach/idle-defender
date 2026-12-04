// Whether a CI run needs the balance jobs (ID-268, ID-344): the `changes` job in
// .github/workflows/ci.yml pipes the pull request's changed files in and writes the answer to
// $GITHUB_OUTPUT.
//   git diff --name-only HEAD^1 HEAD | EVENT=pull_request LABELS='["skip-balance"]' node tools/balance-needed.mjs
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The label that skips the balance jobs on a flag-off simulation change (ID-344). */
export const SKIP_LABEL = 'skip-balance';

const SIM = /^src\/core\/.+\.ts$/;
const TEST = /\.test\.ts$/;
// Changes the label never hides: the balance tests themselves, CI, this rule, and the test runner's setup.
const GUARD =
  /^(src\/core\/balance\/|\.github\/workflows\/ci\.yml$|tools\/balance-needed\.mjs$|vite(st)?\.config\.ts$)/;

/**
 * A push (to main) always runs balance. A pull request runs it when it touches a non-test file in
 * src/core or a guarded file, unless it carries `skip-balance` and touches no guarded file.
 */
export function balanceNeeded({ event, files, labels }) {
  if (event !== 'pull_request') return { balance: true, why: 'not a pull request: always run' };
  const sim = files.filter((f) => SIM.test(f) && !TEST.test(f));
  const guard = files.filter((f) => GUARD.test(f));
  const skip = labels.includes(SKIP_LABEL);
  if (sim.length === 0 && guard.length === 0)
    return { balance: false, why: 'no simulation change', sim, guard };
  if (skip && guard.length > 0)
    return { balance: true, why: `${SKIP_LABEL} label ignored: guarded files changed`, sim, guard };
  if (skip)
    return { balance: false, why: `${SKIP_LABEL} label: flag-off simulation change`, sim, guard };
  return { balance: true, why: 'simulation change', sim, guard };
}

/** The labels from the workflow's toJSON(...) text; anything but an array of strings is no labels. */
export function parseLabels(text) {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v.filter((l) => typeof l === 'string') : [];
  } catch {
    return [];
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = readFileSync(0, 'utf8').split('\n').filter(Boolean);
  const r = balanceNeeded({
    event: process.env.EVENT ?? '',
    files,
    labels: parseLabels(process.env.LABELS),
  });
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `balance=${r.balance}\n`);
  // JSON-quoted on lines that never start with "::", so a file name can't read as a workflow command.
  console.log(`balance=${r.balance} (${r.why})`);
  console.log(`sim: ${JSON.stringify(r.sim ?? [])}`);
  console.log(`guard: ${JSON.stringify(r.guard ?? [])}`);
}
