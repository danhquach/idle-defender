// Balance: campaign pace and earned floors (ID-364 #730, ID-360 #726; design §11 "Pace", "Earned floors"). Five worst-luck
// scripted campaigns to Normal Horde 50 (`playSquadCampaign(i x 1000, 50, { worstLuck: true })`, the default fight cap);
// hours = fight seconds plus a fixed minute a fight, as the design counts them. Asserted: the total between 0.8 x the wave
// path's measured hours and 48.6 h, the median try count at Hordes 20, 30, 40 and 50, every seed reaching Horde 50 with room
// under the fight cap, and the Scrap measured on first reaching Hordes 20 / 30 / 40 / 50 at or above `REF_EARNED_FLOOR`.
// The earned floor is stated as tries and hours, not as the wave path's Scrap factor (design §11). No per-seed pins.
// Seeds 1000 and 2000 are also the farming guard's (the old farming.test.ts worst-luck test, ID-102): the replays
// before Horde 13 is won are checked below.
import { describe, expect, it } from 'vitest';
import { cacheFor } from './cache.ts';
import {
  FIGHT_HEADROOM,
  FLOOR_HORDES,
  hoursOf,
  LAST,
  MAX_FIGHTS,
  median,
  WAVE_HOURS,
  worstLuckCampaign,
  type WorstLuck,
} from './campaign-shared.ts';
import { refEarnedFactor } from './refplayer.ts';

const keep = cacheFor(import.meta.url);

const SEEDS = 5;
/**
 * The hours window: x0.8 to x1.2 of the wave campaign's `WAVE_HOURS`, 32.4 to 48.6 h. These campaigns play at the worst luck
 * (ID-360: one campaign set covers the pace and the earned floors). ID-366 (#736), measured on the real tree over these five
 * seeds on the 150 s / 210 s clock: 38.5 h at the worst luck (564 fights), 39.4 h at average luck (581 fights), so the worst
 * is 0.98x the average and no longer 1.13x it (the 60 s clock measured 50.7 h and 44.9 h; five seeds, so the ratio is noise
 * around 1). The ID-360 widening of the top to 55 h is dropped with it: the window is the design's own.
 */
const WINDOW = [0.8 * WAVE_HOURS, 1.2 * WAVE_HOURS] as const;
/**
 * Most tries the median seed spends at a horde, by horde. ID-366: measured medians 2 / 1 / 4 / 3 at Hordes 20 / 30 / 40 / 50
 * (tries per seed: 20: 2,2,1,3,1; 30: 2,1,1,1,1; 40: 1,4,7,7,2; 50: 1,7,4,1,3), the bounds about twice them (the 60 s clock's
 * boss walls took 25 and 15 tries).
 */
const MAX_TRIES = { 20: 4, 30: 3, 40: 8, 50: 6 } as const;
/** Most replays at any one horde before Horde 13 is won: half as many again as with average luck (30). */
const MAX_REPLAYS = 45;

const runs: WorstLuck[] = [];
const all = (): WorstLuck[] => {
  if (runs.length === 0)
    for (let i = 1; i <= SEEDS; i++)
      runs.push(keep(`worst ${i}`, () => worstLuckCampaign(i * 1000)));
  return runs;
};

describe('campaign pace and earned floors (ID-364, ID-360)', () => {
  it('five worst-luck campaigns to Normal Horde 50 take 32.4 to 48.6 h (the wave campaign’s x0.8 to x1.2)', () => {
    const hours = hoursOf(all());
    console.log(
      `pace: ${hours.toFixed(1)} h over ${SEEDS} worst-luck campaigns (wave path ${WAVE_HOURS} h)`,
    );
    expect(hours, `${hours.toFixed(1)} h`).toBeGreaterThanOrEqual(WINDOW[0]);
    expect(hours, `${hours.toFixed(1)} h`).toBeLessThanOrEqual(WINDOW[1]);
  }, 1_200_000);

  it.each(FLOOR_HORDES)(
    'the median seed’s tries at Horde %i stay within the bound',
    (n) => {
      const tries = all().map((c) => c.tries[n]!);
      expect(median(tries), `tries at Horde ${n}: ${JSON.stringify(tries)}`).toBeLessThanOrEqual(
        MAX_TRIES[n],
      );
    },
    1_200_000,
  );

  it('every seed wins Horde 50 with at least 30% of the fight cap to spare', () => {
    for (const c of all()) {
      expect(c.end, JSON.stringify(c)).toEqual([LAST, 'won']);
      expect(c.fights, JSON.stringify(c)).toBeLessThanOrEqual(FIGHT_HEADROOM * MAX_FIGHTS);
    }
  }, 1_200_000);

  it('the Scrap earned stays at or above REF_EARNED_FLOOR at Hordes 20, 30, 40 and 50', () => {
    for (const n of FLOOR_HORDES) {
      const lowest = Math.min(...all().map((c) => c.factor[n]!));
      console.log(
        `pace: lowest Scrap factor at Horde ${n}: ${lowest.toFixed(3)} (floor ${refEarnedFactor(n)})`,
      );
      expect(lowest, `Horde ${n}`).toBeGreaterThanOrEqual(refEarnedFactor(n));
    }
  }, 1_200_000);

  it('at the worst luck, the bad-luck guarantee still gets seeds 1000 and 2000 past Horde 13 (ID-102)', () => {
    for (const [i, c] of all().slice(0, 2).entries()) {
      expect(c.past13, `seed ${(i + 1) * 1000}`).toBe(true);
      for (const [n, k] of Object.entries(c.replays))
        expect(k, `seed ${(i + 1) * 1000}, Horde ${n}`).toBeLessThanOrEqual(MAX_REPLAYS);
    }
  }, 1_200_000);
});
