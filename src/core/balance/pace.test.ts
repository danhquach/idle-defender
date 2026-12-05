// Balance: campaign pace (ID-364, #730; design §11 "Pace"). The clock campaign to Normal Horde 50 takes about as long
// as the wave campaign did, and a boss horde is not a wall. Five scripted campaigns (`playSquadCampaign(i x 1000, 50)`,
// the default fight cap); hours = fight seconds plus a fixed minute a fight (camp, picks, the walk back), as the design
// counts them. Asserted: the total in a window around the wave path's measured hours, the median try count at Hordes 40
// and 50, and every seed reaching Horde 50 with room under the fight cap. No per-seed pins: the seeds are few.
import { describe, expect, it } from 'vitest';
import { playSquadCampaign } from '../sim.ts';
import { cacheFor } from './cache.ts';

const keep = cacheFor(import.meta.url);

const LAST = 50;
const SEEDS = 5;
/** Fight cap of `playSquadCampaign` for `LAST` hordes (its default, hordes x 10). */
const MAX_FIGHTS = LAST * 10;
/** Seconds a fight adds to a campaign's hours beside its own length. */
const FIXED = 60;
/**
 * The wave campaign's hours to Normal Horde 50 over the same 5 seeds, re-measured with the wave path at commit
 * 16572f2 (the last one that played it as the shipping fight; flag off): 408 fights of 297 s. The design's older
 * figure is 44.1 h (ID-364 issue text). The window is x0.8 to x1.2 of the re-measured one.
 */
const WAVE_HOURS = 40.5;
const WINDOW = [0.8 * WAVE_HOURS, 1.2 * WAVE_HOURS] as const;
/** Most tries the median seed spends on a boss horde that was the old wall (Horde 40 and 50). */
const MAX_TRIES = 25;
/** Fights a campaign may use: 70% of the cap, so the cap is never close. */
const FIGHT_HEADROOM = 0.7;

interface Campaign {
  fights: number;
  seconds: number;
  /** New (not replayed) fights played at Hordes 40 and 50: every try, won or lost. */
  tries: Record<40 | 50, number>;
  end: [horde: number, outcome: string];
}

function campaign(i: number): Campaign {
  return keep(`campaign ${i}`, () => {
    const runs = playSquadCampaign(i * 1000, LAST);
    const tries = (n: number): number =>
      runs.filter((r) => r.hordeNumber === n && !r.replay).length;
    const last = runs.at(-1)!;
    return {
      fights: runs.length,
      seconds: runs.reduce((sum, r) => sum + r.seconds, 0),
      tries: { 40: tries(40), 50: tries(50) },
      end: [last.hordeNumber, last.outcome],
    };
  });
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;

describe('campaign pace (ID-364)', () => {
  const runs: Campaign[] = [];
  const all = (): Campaign[] => {
    if (runs.length === 0) for (let i = 1; i <= SEEDS; i++) runs.push(campaign(i));
    return runs;
  };

  it('five campaigns to Normal Horde 50 take about as many hours as the wave campaign (x0.8 to x1.2)', () => {
    const hours = all().reduce((sum, c) => sum + c.seconds + FIXED * c.fights, 0) / 3600;
    console.log(`pace: ${hours.toFixed(1)} h over ${SEEDS} campaigns (wave path ${WAVE_HOURS} h)`);
    expect(hours, `${hours.toFixed(1)} h`).toBeGreaterThanOrEqual(WINDOW[0]);
    expect(hours, `${hours.toFixed(1)} h`).toBeLessThanOrEqual(WINDOW[1]);
  }, 1_200_000);

  it.each([40, 50] as const)(
    'the median seed needs at most 25 tries at Horde %i',
    (n) => {
      const tries = all().map((c) => c.tries[n]);
      expect(median(tries), `tries at Horde ${n}: ${JSON.stringify(tries)}`).toBeLessThanOrEqual(
        MAX_TRIES,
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
});
