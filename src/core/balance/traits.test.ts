// Balance: enemy traits against gun classes (ID-237, design §11). The older balance checks keep
// the one-class (Carbine) squad and replay it with traits on. These are the mixed squad's
// own: in Hell Horde 1, at the level where the 2 LMG / 2 Carbine / 2 Sniper / 2 Pump Shotgun
// squad wins 15 of 20 with traits off (every squad all Security guards, ID-287; averaged over that
// level and the two above, ID-357), (a) turning traits on leaves the mix about
// where it was; at equal Squad Power (b) an all-Light squad and (c) an all-Heavy squad lose
// wins to the traits, (d) the mix loses fewer than the Light squad, and (e) with traits on the
// mix beats the Light squad. Nightmare Horde 9 is measured the same way and logged, not
// asserted. Medium alone is not asserted: it saturates, and the guns do not match at equal
// Squad Power (follow-up ID-247, #501).
import './off.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GameState } from '../game.ts';
import type { GunBase } from '../data.ts';
import type { HigherMode } from '../modes.ts';
import { playSquadHorde } from '../sim.ts';
import { squadPower } from '../squadpower.ts';
import { cacheFor } from './cache.ts';
import { gunSquad, inMode, mixedSquad, SEEDS, withRef } from './shared.ts';

const keep = cacheFor(import.meta.url);

/**
 * `game` with every survivor a Security guard (ID-287): these weigh gun classes, not jobs, and a
 * Security guard is a plain survivor with every gun here (theirs are the SMG and Machine Pistol).
 */
const guards = (game: GameState): GameState => ({
  ...game,
  roster: game.roster.map((d) => ({ ...d, job: 'guard' as const })),
});

/** `squad` in `mode` at its horde `n` (Hell opens after Nightmare's last horde). */
const inHorde = (squad: GameState, mode: HigherMode, n: number): GameState => {
  const g = inMode(squad, mode, n);
  return mode === 'hell' ? { ...g, modes: { nightmare: 51, hell: n } } : g;
};

/** Fights won out of `seeds` at horde `n`, with the traits `on` or off, with the reference player's research (ID-265). */
function winsWith(game: GameState, n: number, seeds: number, on: boolean): number {
  let won = 0;
  const ref = withRef(game, n);
  for (let s = 1; s <= seeds; s++) {
    if (playSquadHorde(ref, s * 101, undefined, undefined, n, !on).outcome === 'won') won++;
  }
  return won;
}

/**
 * The lowest gun level whose squad wins 15 of `SEEDS` with the traits off (wins never fall with
 * level, so it bisects). ID-287: most of 5 seeds left the job-neutral mix at 9 of 20, with too
 * few wins left for the traits to take.
 */
function holdOff(game: (level: number) => GameState, n: number): number {
  let lo = 1;
  let hi = 400;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (winsWith(game(mid), n, SEEDS, false) >= 15) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The level of a one-gun squad whose Squad Power is nearest `target`, and how far off it is (a share). */
function matched(
  game: (level: number) => GameState,
  target: number,
): { level: number; off: number } {
  let best = { level: 1, off: Infinity };
  for (let level = 1; level <= 400; level++) {
    const off = Math.abs(squadPower(game(level)) / target - 1);
    if (off < best.off) best = { level, off };
    if (squadPower(game(level)) > target * 1.1) break;
  }
  return best;
}

interface Cells {
  level: number;
  off: number;
  mixOff: number;
  mixOn: number;
  lightOff: number;
  lightOn: number;
  heavyOff: number;
  heavyOn: number;
}

/**
 * Every cell of one mode's check: the mix's own hold level, then the squads at its Squad Power.
 * ID-357: each cell is the average over the hold level and the `span` - 1 levels above it, the
 * light and heavy squads matched to the mix at each. Wins climb steeply near the hold, and one
 * level's seed luck decided the check: after the card rework the hold fell on Hell 1 level 105,
 * where the traits-on mix won 6 of 20, then 12 and 16 a level and two up (main: 4, 10, 14 at the
 * same levels; its hold was 108, where it won 17).
 */
function measure(mode: HigherMode, n: number, span = 1): Cells {
  const mix = (level: number): GameState => inHorde(guards(mixedSquad(51, level)), mode, n);
  const one =
    (base: GunBase) =>
    (level: number): GameState =>
      inHorde(guards(gunSquad(51, level, [base])), mode, n);
  const level = holdOff(mix, n);
  const rows = Array.from({ length: span }, (_, i) => {
    const target = squadPower(mix(level + i));
    const light = matched(one('lmg'), target);
    const heavy = matched(one('sniper'), target);
    return {
      off: Math.max(light.off, heavy.off),
      mixOff: winsWith(mix(level + i), n, SEEDS, false),
      mixOn: winsWith(mix(level + i), n, SEEDS, true),
      lightOff: winsWith(one('lmg')(light.level), n, SEEDS, false),
      lightOn: winsWith(one('lmg')(light.level), n, SEEDS, true),
      heavyOff: winsWith(one('sniper')(heavy.level), n, SEEDS, false),
      heavyOn: winsWith(one('sniper')(heavy.level), n, SEEDS, true),
    };
  });
  const avg = (k: Exclude<keyof Cells, 'level' | 'off'>) =>
    rows.reduce((sum, r) => sum + r[k], 0) / span;
  return {
    level,
    off: Math.max(...rows.map((r) => r.off)),
    mixOff: avg('mixOff'),
    mixOn: avg('mixOn'),
    lightOff: avg('lightOff'),
    lightOn: avg('lightOn'),
    heavyOff: avg('heavyOff'),
    heavyOn: avg('heavyOn'),
  };
}

describe('enemy traits against gun classes (ID-237)', () => {
  let hell: Cells;
  let nightmare: Cells;
  beforeAll(() => {
    hell = keep('hell 1 mix, 3 levels', () => measure('hell', 1, 3));
    nightmare = keep('nightmare 9 mix', () => measure('nightmare', 9));
    // Nightmare is reported, not asserted.
    console.log(`traits Nightmare 9 (of ${SEEDS}): ${JSON.stringify(nightmare)}`);
    console.log(`traits Hell 1 (of ${SEEDS}): ${JSON.stringify(hell)}`);
  }, 3_600_000);

  // ID-247: 3%, not 2%: with the LMG counted at 0.74 a gun level is 2.7% of its Squad Power.
  it('the squads compared are within 3% of the mix’s Squad Power', () => {
    expect(hell.off).toBeLessThanOrEqual(0.03);
  });

  // ID-248: 5, not 4: the firing line by gun reach lifts the traits-off mix (13 → 15 of 20)
  // more than the traits-on one (10). Measured 5: zero margin. ID-357: averaged over three levels, 4.3.
  it('(a) Hell 1: the mix with traits on is within 5 wins of the mix with them off', () => {
    expect(Math.abs(hell.mixOn - hell.mixOff), JSON.stringify(hell)).toBeLessThanOrEqual(5);
  });

  it('(b) an all-Light squad at equal Squad Power loses at least 5 wins to the traits', () => {
    expect(hell.lightOff - hell.lightOn, JSON.stringify(hell)).toBeGreaterThanOrEqual(5);
  });

  it('(c) an all-Heavy squad loses at least 3 wins', () => {
    expect(hell.heavyOff - hell.heavyOn, JSON.stringify(hell)).toBeGreaterThanOrEqual(3);
  });

  it('(d) the mix loses fewer wins than the all-Light squad', () => {
    expect(hell.mixOff - hell.mixOn, JSON.stringify(hell)).toBeLessThan(
      hell.lightOff - hell.lightOn,
    );
  });

  it('(e) with traits on, the mix wins at least 3 more than the all-Light squad', () => {
    expect(hell.mixOn, JSON.stringify(hell)).toBeGreaterThanOrEqual(hell.lightOn + 3);
  });
});
