// ID-336: a timed horde's pick rhythm (design "Fight XP and the pick rhythm"), 12 seeds at each of
// Hordes 1, 5, 11, 30 and boss Horde 20 with golden-normal's `squadAt` squad. A unit file, not
// `test:balance`: the gun level is the lowest of 1, 5, 20, 40, 45 that a probe won every seed
// with, so a lost fight never ends the XP early ("a strong squad crushing a horde is fine").
// ID-338: Horde 30's boss carries Howl, so its level went from 40 to 45 (4 of 12 seeds lost at 40).
// Measured locally (Node 25), the 12 seeds of each horde take about 0.5 s (Horde 1, 5), 1 s
// (11), 1 s (20) and 2 s (30), so each `it` has a 120 s budget for a slow CI runner.
import { afterEach, describe, expect, it } from 'vitest';
import { TIMED, TIMED_HORDES } from './data.ts';
import { playSquadHorde } from './sim.ts';
import { picksTarget, setTimedHordes } from './timedhorde.ts';
import { squadAt } from './balance/shared.ts';

afterEach(() => setTimedHordes(TIMED_HORDES));

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

describe('picks over 12 seeds (ID-336)', () => {
  it.each([
    [1, 1],
    [5, 5],
    [11, 20],
    [20, 40],
    [30, 45],
  ] as const)(
    'Horde %i at gun level %i: never above the cap, within one of the target',
    (n, level) => {
      setTimedHordes(true);
      const boss = n % 10 === 0;
      const cap = boss ? TIMED.picks.boss : TIMED.picks.horde;
      const target = picksTarget(n, boss);
      const lost: number[] = [];
      for (const seed of SEEDS) {
        const h = playSquadHorde(squadAt(n, level), seed, undefined, undefined, n);
        const picks = h.level - 1;
        // The cap is on the total (6, boss 9), not a sliding 10 s window.
        expect(picks, `seed ${seed}`).toBeLessThanOrEqual(cap);
        if (h.outcome !== 'won') {
          lost.push(seed);
          continue;
        }
        expect(
          Math.abs(picks - target),
          `seed ${seed}: ${picks} picks, target ${target}`,
        ).toBeLessThanOrEqual(1);
      }
      expect(lost.length, `seeds lost: ${lost.join(', ')}`).toBeLessThanOrEqual(2);
    },
    120_000,
  );
});
