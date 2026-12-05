// Balance: campaign pace and earned floors (ID-364 #730, ID-360 #726; design §11 "Pace", "Earned floors"). Five worst-luck
// scripted campaigns to Normal Horde 50 (`playSquadCampaign(i x 1000, 50, { worstLuck: true })`, the default fight cap);
// hours = fight seconds plus a fixed minute a fight, as the design counts them. Asserted: the total between 0.8 x the wave
// path's measured hours and 55 h, the median try count at Hordes 20, 30, 40 and 50, every seed reaching Horde 50 with room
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
 * The hours window. The design's pace figure is the average-luck one, 44.9 h over these seeds (measured in #734; the window
 * for it was x0.8 to x1.2 of the wave campaign's `WAVE_HOURS`, 32.4 to 48.6 h). These campaigns play at the worst luck
 * (ID-360: one campaign set covers the pace and the earned floors), which measures 50.7 h, 1.13x the average. The top is
 * the old window's 48.6 h x 1.13, rounded: 55 h. The bottom is unchanged: 0.8 x `WAVE_HOURS`.
 */
const WINDOW = [0.8 * WAVE_HOURS, 55] as const;
/** Most tries the median seed spends at a horde, by horde. */
const MAX_TRIES = { 20: 6, 30: 6, 40: 25, 50: 15 } as const;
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
  it('five worst-luck campaigns to Normal Horde 50 take 32.4 to 55 h (the wave campaign’s x0.8, and the worst-luck top)', () => {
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
