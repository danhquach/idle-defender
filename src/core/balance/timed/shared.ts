// Fixtures of the timed twins (ID-341); a test fixture, never imported by game code. The shared
// `balance/shared.ts` and `refplayer.ts` are not edited: the clock's own helpers live here.
import type { GameState } from '../../game.ts';
import type { HordeState } from '../../hordetypes.ts';
import { effHorde, type Mode } from '../../modes.ts';
import { playSquadHorde } from '../../sim.ts';
import { recommendedPower, squadPower } from '../../squadpower.ts';
import { clockOf, overtimeOf } from '../../timedhorde.ts';
import { squadAbove, squadAt, withRef } from '../shared.ts';

/** Seconds of the clock in one window of the wall-damage log (design part 7, Pressure). */
export const WINDOW = 15;

/** Horde `n`'s expected squad whose Squad Power is nearest `target` (the Recommended Power test's pick). */
export function squadNear(n: number, target: number): GameState {
  let best = squadAt(n, 1);
  for (let lv = 2; lv <= 200; lv++) {
    const g = squadAt(n, lv);
    if (Math.abs(squadPower(g) - target) < Math.abs(squadPower(best) - target)) best = g;
  }
  return best;
}

/** The expected squad at `share` of `mode` Horde `n`'s Recommended Power, with the reference player's research when `ref`. */
export function atRecommended(mode: Mode, n: number, share: number, ref: boolean): GameState {
  const game =
    mode === 'normal'
      ? squadNear(n, recommendedPower(effHorde(mode, n)) * share)
      : squadAbove(mode, n, share);
  return ref ? withRef(game, n) : game;
}

/** What one watched timed fight showed. */
export interface Watched {
  won: boolean;
  /** Seconds past the clock's end. */
  overtime: number;
  /** Wall HP lost in each `WINDOW` s of the clock (overtime in the windows past it), as a share of the wall. */
  lost: number[];
  /** Toxic Bomb drums thrown, and throws broken (a harmless cloud). */
  drums: number;
  breaks: number;
}

const wallOf = (s: HordeState): number =>
  s.layers
    .flatMap((l) => l.segments)
    .reduce((sum, g) => sum + (g.kind !== null ? Math.max(0, g.hp) : 0), 0);

/** Plays Horde `n` with `game` on seed `seed`, looking at the wall and the boss's drums every half second. */
export function watched(game: GameState, n: number, seed: number): Watched {
  const drums = new Set<number>();
  const breaks = new Set<number>();
  const lost: number[] = [];
  let wall0 = -1;
  let last = 0;
  const s = playSquadHorde(game, seed, undefined, { nearest: Infinity }, n, false, false, (f) => {
    const wall = wallOf(f);
    if (wall0 < 0) wall0 = last = wall;
    const w = Math.floor(clockOf(f) / WINDOW);
    while (lost.length <= w) lost.push(0);
    lost[w]! += Math.max(0, last - wall) / (wall0 || 1);
    last = wall;
    for (const g of f.drums ?? []) drums.add(g.at);
    for (const x of f.fumes ?? []) if (x.harmless) breaks.add(x.at);
  });
  return {
    won: s.outcome === 'won',
    overtime: Math.round(overtimeOf(s)),
    lost,
    drums: drums.size,
    breaks: breaks.size,
  };
}
