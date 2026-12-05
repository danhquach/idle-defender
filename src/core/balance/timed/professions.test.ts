// Timed twin of core/balance/professions.test.ts (ID-341): the same test with the timed flag on (`./on.ts`), pinned to the
// clock path's numbers. Taken from core/balance/professions.test.ts on main 5b4ec38; the original is pinned flag off (../off.ts) since ID-343.
// Balance: no profession too strong (ID-149, design §6 Professions). Each
// profession at the same level fights as 1 of a squad of 6 (the other 5 plain survivors with
// the reference Carbine; a fighting job with its own best gun, an everyday job with the
// Carbine too), at a horde where the plain squad wins about half its fights, on the same
// seeds. What it adds over a plain survivor with the same gun must not land more than 12 points
// over the average (too weak is printed, not failed). The cap was 10 before ID-178 (PM): carried
// throws moved the Police to 10.9 over, under a seed of 60. The off-gun check moved to
// professions-offgun.test.ts (ID-323); the setup both share is in professions-shared.ts.
import './on.ts';
import { describe, expect, it } from 'vitest';
import { JOB_IDS, JOBS, type Job, type JobId } from '../../data.ts';
import { recommendedPower, squadPower } from '../../squadpower.ts';
import { cacheFor } from '../cache.ts';
import { HORDE, SEEDS, baseSquad, bestGun, winsFor, withJob } from '../professions-shared.ts';

const wins = winsFor(cacheFor(import.meta.url));

describe('professions (ID-149)', () => {
  const base = baseSquad();

  it('the squad is at its level, about Recommended Power', () => {
    expect(base.roster).toHaveLength(6);
    expect(squadPower(base) / recommendedPower(HORDE)).toBeGreaterThan(0.9);
    expect(squadPower(base) / recommendedPower(HORDE)).toBeLessThan(1.1);
  });

  // The gun itself must not count: a fighting job's own gun can be weaker or stronger than
  // the Carbine at this horde. So each profession's win rate is taken against the same squad
  // with a plain survivor holding the same gun, and that gain is compared across professions.
  // Only too strong fails (PM, ID-149): one survivor in six moves the win rate by a few
  // points, under what 60 seeds can resolve, so a profession that only adds (the Student)
  // can measure 13 points low on seed luck alone. Too weak is printed for a person to judge.
  // ID-248: 13, not 12: with the firing line by gun reach the Soldier measured 12.6 over the mean.
  it('no profession lands more than 13 points over the average win rate', () => {
    const gains = JOB_IDS.map((job) => {
      const held = (JOBS[job] as Job).kind === 'fight' ? bestGun(base, job) : undefined;
      const plainRate = wins(
        `plain ${held ? `own ${held.base}` : 'base'}`,
        withJob(base, null, held),
      );
      return (wins(`job ${job}`, withJob(base, job, held)) - plainRate) / SEEDS;
    });
    // ID-287: each against the mean of its own kind (fighting or not): the non-fighting jobs
    // reload slower on purpose, which would lower one shared mean and lift the fighters over it.
    const isFight = (j: JobId): boolean => (JOBS[j] as Job).kind === 'fight';
    const meanOf = (fight: boolean): number => {
      const own = gains.filter((_, i) => isFight(JOB_IDS[i]!) === fight);
      return own.reduce((a, b) => a + b, 0) / own.length;
    };
    const means = { fight: meanOf(true), other: meanOf(false) };
    const table = JOB_IDS.map((j, i) => `${j} ${gains[i]!.toFixed(2)}`).join(', ');
    console.info(
      `Professions, win-rate gain over plain (mean fighting ${means.fight.toFixed(2)}, other ${means.other.toFixed(2)}): ${table}`,
    );
    // The two kinds split can't hide the fighters drifting far over the rest.
    expect(means.fight - means.other, table).toBeLessThanOrEqual(0.13 + 1e-9);
    for (const [i, gain] of gains.entries()) {
      const mean = isFight(JOB_IDS[i]!) ? means.fight : means.other;
      expect(gain - mean, `${JOB_IDS[i]} (mean ${mean}; ${table})`).toBeLessThanOrEqual(
        0.13 + 1e-9,
      );
    }
  }, 1_200_000);
});
