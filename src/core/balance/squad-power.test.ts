// Balance: Recommended Power (ID-098, ID-102, ID-128). A squad at a horde's Recommended
// Power, with the scripted player's cards and skills (an average build; no player fights
// without cards), wins about half its fights there (see shared.ts for the seeds).
import { describe, expect, it } from 'vitest';
import type { GameState } from '../game.ts';
import { playSquadHorde } from '../sim.ts';
import { recommendedPower, squadPower } from '../squadpower.ts';
import { cacheFor } from './cache.ts';
import { squadAt } from './shared.ts';

const SEEDS = 10;

/** Horde `n`'s expected squad whose Squad Power is nearest `target`. */
function squadNear(n: number, target: number): GameState {
  let best = squadAt(n, 1);
  for (let lv = 2; lv <= 200; lv++) {
    const g = squadAt(n, lv);
    if (Math.abs(squadPower(g) - target) < Math.abs(squadPower(best) - target)) best = g;
  }
  return best;
}

const keep = cacheFor(import.meta.url);

/**
 * Fights won at horde `n` over `seeds` seeds, played with the scripted player's cards and
 * skills, by the squad nearest `share` of its Recommended Power.
 */
function wins(n: number, share: number, seeds: number): number {
  return keep(`${n} ${share} ${seeds}`, () => {
    const game = squadNear(n, recommendedPower(n) * share);
    let won = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      if (playSquadHorde(game, seed * 101, undefined, undefined, n).outcome === 'won') won++;
    }
    return won;
  });
}

describe('Recommended Power (ID-098, ID-128)', () => {
  const HORDES = [9, 12, 15, 20];
  it('a squad at Recommended Power, with the scripted player’s cards, wins about half the time', () => {
    const rates = HORDES.map((n) => wins(n, 1, SEEDS) / SEEDS);
    // ID-365 (#735): measured 8 / 4 / 6 / 6 of 10 at Hordes 9 / 12 / 15 / 20 (mean 0.60) after the Recommended refit
    // (`late`, `boss`, `early` Hordes 9, 10, 15). The squads step coarsely (a gun level is a 6% step), so a horde can read 0.8.
    // Headroom: the floor 0.2 fails at 1 win, 3 under Horde 12's 4 (2 wins of drift to cross it); the mean's bounds are 0.20 and 0.15 either side of 0.60
    // (8 and 6 wins of 40). The pooled late-plain row below is the real guard of the fit across Hordes 16-49.
    for (const [i, rate] of rates.entries()) {
      expect(rate, `Horde ${HORDES[i]}`).toBeGreaterThanOrEqual(0.2);
    }
    const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
    expect(mean, rates.join(' ')).toBeGreaterThanOrEqual(0.4);
    expect(mean, rates.join(' ')).toBeLessThanOrEqual(0.75);
  }, 600_000);

  // ID-365 (#735): plain Normal hordes 16-49 asked about 1.17x too little (1 to 9 of 20 won at Recommended); `late` 1.12 fits them.
  // The first 10 seeds of Hordes 24, 38 and 48 measured 7 / 3 / 4 of 10 (pooled 14 of 30, 0.47).
  it('a squad at Recommended Power wins about half of a late plain horde too: Hordes 24, 38, 48', () => {
    const won = [24, 38, 48].map((n) => wins(n, 1, SEEDS));
    // Headroom: each horde's bounds are 3 wins either side of its measured count (38: 3 against a floor that fails at 0; 24: 7 against a cap that fails at 10);
    // the pool's are 7 wins (14 of 30 against 0.25 / 0.75).
    for (const [i, w] of won.entries()) {
      expect(w / SEEDS, `Horde ${[24, 38, 48][i]}: ${won.join(' ')}`).toBeGreaterThan(0);
      expect(w / SEEDS, `Horde ${[24, 38, 48][i]}: ${won.join(' ')}`).toBeLessThan(1);
    }
    const pooled = won.reduce((a, b) => a + b, 0) / (won.length * SEEDS);
    expect(pooled, won.join(' ')).toBeGreaterThanOrEqual(0.25);
    expect(pooled, won.join(' ')).toBeLessThanOrEqual(0.75);
  }, 600_000);

  it('a squad well under Recommended Power loses, and one well over wins', () => {
    for (const n of [10, 15]) {
      // ID-365 (#735): at 70% 0 of 5 win at Hordes 10 and 15 (60%: 0 of 5 too), at 130% 5 of 5; two more wins at 70% or two fewer at 130% fail it.
      expect(wins(n, 0.7, 5), `Horde ${n} at 70%`).toBeLessThanOrEqual(1);
      expect(wins(n, 1.3, 5), `Horde ${n} at 130%`).toBeGreaterThanOrEqual(4);
    }
  }, 600_000);
});
