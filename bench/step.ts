// The step benchmark (ID-329): what one simulation step costs as the crowd grows, in Node, on the
// crowd bench's fight (`bench/crowd-fight.ts`: a full squad with its effects, the crowd held
// at N). Each count plays 30 steps to settle, then times 120; the best of 3 is kept. The
// crowd's upkeep (`keep`) is timed with the step, as the drawn bench times it.
//
//   npm run bench:step                      100, 400 and 800 enemies
//   npm run bench:step -- 200 1600          other counts
import { STEP } from '../src/core/data.ts';
import { tickInPlace } from '../src/core/horde.ts';
import { createRng } from '../src/core/rng.ts';
import { crowdTemplates, fight, keep } from './crowd-fight.ts';

const SEED = 328;

/** ms per step with the crowd held at `n`, the best of 3 runs of `steps` steps. */
function msPerStep(n: number, steps = 120): number {
  let best = Infinity;
  for (let run = 0; run < 3; run++) {
    const rng = createRng(SEED);
    const { s, templates } = crowdTemplates(fight(SEED), rng);
    const step = (): void => {
      tickInPlace(s, STEP);
      keep(s, n, templates, rng);
    };
    keep(s, n, templates, rng);
    for (let i = 0; i < 30; i++) step();
    const start = performance.now();
    for (let i = 0; i < steps; i++) step();
    best = Math.min(best, (performance.now() - start) / steps);
  }
  return best;
}

const args = process.argv.slice(2);
const counts = args.map(Number);
if (!counts.every((n) => Number.isInteger(n) && n > 0)) {
  console.error(`bench:step: enemy counts are whole numbers above 0, not "${args.join(' ')}"`);
  process.exit(1);
}
const enemies = counts.length > 0 ? counts : [100, 400, 800];
// A first pass warms the JIT, so the first count isn't timed cold.
msPerStep(enemies[0]!);
for (const n of enemies) {
  const ms = msPerStep(n);
  console.log(
    `${String(n).padStart(5)} enemies  ${ms.toFixed(3)} ms/step  ${((ms * 1000) / n).toFixed(2)} µs per enemy`,
  );
}
