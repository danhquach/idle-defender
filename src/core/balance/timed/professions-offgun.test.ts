// Timed twin of core/balance/professions-offgun.test.ts (ID-341): the same test with the timed flag on (`./on.ts`), pinned to the
// clock path's numbers. Taken from core/balance/professions-offgun.test.ts on main 5b4ec38; the original is pinned flag off (../off.ts) since ID-343.
// Balance: a fighting job off its guns (ID-149, split out of professions.test.ts by ID-323 so
// each runs in its own CI job). A fighting job holding a gun that is not theirs is never
// below a plain survivor holding that gun, on the same seeds. Setup: professions-shared.ts.
import './on.ts';
import { describe, expect, it } from 'vitest';
import { JOB_IDS, JOBS, type Job } from '../../data.ts';
import { cacheFor } from '../cache.ts';
import { baseSquad, offGun, winsFor, withJob } from '../professions-shared.ts';

const wins = winsFor(cacheFor(import.meta.url));

describe('professions off gun (ID-149, ID-323)', () => {
  const base = baseSquad();
  const fighting = JOB_IDS.filter((j) => (JOBS[j] as Job).kind === 'fight');

  it('a fighting job off its guns is never below a plain survivor with that gun', () => {
    for (const job of fighting) {
      const off = offGun(base, job);
      const plainRate = wins(`plain off ${off.base}`, withJob(base, null, off));
      expect(wins(`off ${job}`, withJob(base, job, off)), job).toBeGreaterThanOrEqual(plainRate);
    }
  }, 1_200_000);
});
