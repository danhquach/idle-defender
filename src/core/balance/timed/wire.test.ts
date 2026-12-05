// Timed twin of core/balance/wire.test.ts (ID-341): the same test with the timed flag on (`./on.ts`), pinned to the
// clock path's numbers. Taken from core/balance/wire.test.ts on main 5b4ec38; the original is pinned flag off (../off.ts) since ID-343.
// Balance: Barbed Wire is worth levelling (ID-133; see shared.ts). Its rows keep their wear
// across wave breaks and are rebuilt only at a level-up, and their HP grows with the wave's
// size. Since ID-236 they heal slowly and a broken row works again at 25%, so the wire lasts
// into the late hordes: a max row holds, and a level 1 row still wears a little late. Measured
// in the scripted horde-only campaign, at the first try of each horde, with the wire held from
// the start at one level for the whole fight (offers of it turned down, so no rebuild).
// Hordes 5, 10 and 15 are played plain (`noTheme`, ID-238): this measures the wire, not a theme
// (a seed-0 Horde 15 is a Crawl), so its numbers are the plain hordes' as before.
import './on.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseCard } from '../../cards.ts';
import { newGame, type GameState } from '../../game.ts';
import { rebuildWire, tick } from '../../horde.ts';
import type { HordeState } from '../../hordetypes.ts';
import { finishSquadHorde, highestBeaten, startSquadHorde } from '../../hordeonly.ts';
import { gearUp, playSquadHorde, restWait, SQUAD_FARM, squadPick, useSkills } from '../../sim.ts';
import { cacheFor } from '../cache.ts';

const keep = cacheFor(import.meta.url);

// 6 (2 before ID-149): at 2 the Horde 15 check swung from 1.0 to 0.84 on squad makeup alone.
const SEEDS = 6;
const HORDES = [5, 10, 15] as const;
const LEVELS = [1, 2, 3] as const;
const LAST = 15;

interface Share {
  /** Time-weighted share of rows working during the last wave fought. */
  last: number;
  /** The same over the whole fight. */
  whole: number;
}

/**
 * Horde `n` of `game` with Barbed Wire held at `level` from the start (offers of it turned
 * down): the share of its rows working during the last wave fought (the horde's last, or the
 * one a lost fight fell in) and during the whole fight.
 */
function working(game: GameState, seed: number, n: number, level: number): Share {
  let s: HordeState = startSquadHorde(game, seed, 0, n, true);
  s.taken = [...s.taken, 'barbed-wire'];
  s.cardLevels = { ...s.cardLevels, 'barbed-wire': level };
  rebuildWire(s);
  let wave = 0;
  let [last, looks, whole, all] = [0, 0, 0, 0];
  while (s.outcome === 'fighting') {
    if (s.time > 3600) throw new RangeError(`seed ${seed}, Horde ${n} never ended`);
    if (s.offer) {
      const i = squadPick(s);
      const c = s.offer[i]!;
      const wire = c.kind === 'upgrade' && c.id === 'barbed-wire';
      // Turning the wire down needs another card to take; one alone would level it up.
      if (wire && s.offer.length < 2) throw new RangeError(`seed ${seed}: a lone wire offer`);
      s = chooseCard(s, wire ? (i + 1) % s.offer.length : i);
      continue;
    }
    s = tick(useSkills(s), 0.5);
    if (s.enemies.length === 0) continue;
    if (s.wave !== wave) [wave, last, looks] = [s.wave, 0, 0];
    const up = s.wire.filter((r) => !r.broken).length / s.wire.length;
    [last, looks, whole, all] = [last + up, looks + 1, whole + up, all + 1];
  }
  return { last: looks > 0 ? last / looks : 1, whole: all > 0 ? whole / all : 1 };
}

describe('Barbed Wire is worth levelling (ID-133)', () => {
  const key = (n: number, lv: number) => `${n} ${lv}`;
  const shares = new Map<string, Share[]>();
  beforeAll(() => {
    for (let k = 1; k <= SEEDS; k++) {
      const seed = k * 1000;
      const measured = keep(`campaign ${k}`, () => {
        const out: [string, Share][] = [];
        let game = newGame('horde');
        let farm = 0;
        const done = new Set<number>();
        for (let i = 0; i < LAST * 12 && game.hordeNumber <= LAST; i++) {
          const replay = farm > 0 || restWait(game);
          const n = replay ? highestBeaten(game) : game.hordeNumber;
          if (!replay && (HORDES as readonly number[]).includes(n) && !done.has(n)) {
            done.add(n);
            for (const lv of LEVELS) out.push([key(n, lv), working(game, seed + i, n, lv)]);
          }
          const horde = playSquadHorde(game, seed + i, 3600, undefined, n, false, true);
          game = gearUp(finishSquadHorde(game, horde));
          if (farm > 0) farm--;
          else if (!replay && horde.outcome !== 'won' && n > 1) farm = SQUAD_FARM.replays;
        }
        return out;
      });
      for (const [at, share] of measured) shares.set(at, [...(shares.get(at) ?? []), share]);
    }
  }, 900_000);

  const mean = (n: number, lv: number, of: keyof Share) => {
    const a = shares.get(key(n, lv)) ?? [];
    expect(a, `Horde ${n}, Lv ${lv} measured on every seed`).toHaveLength(SEEDS);
    return a.reduce((t, x) => t + x[of], 0) / a.length;
  };

  it('a max-level row holds through most of the last wave fought at every horde', () => {
    for (const n of HORDES) expect(mean(n, 3, 'last'), `Horde ${n}`).toBeGreaterThanOrEqual(0.85);
  });

  it('a level 1 row holds most of an early horde', () => {
    expect(mean(5, 1, 'whole')).toBeGreaterThanOrEqual(0.75);
  });

  it('late, each level holds at least as much of the fight as the one below', () => {
    for (const n of [10, 15]) {
      for (const lv of [2, 3]) {
        expect(mean(n, lv, 'whole'), `Horde ${n}, Lv ${lv}`).toBeGreaterThanOrEqual(
          mean(n, lv - 1, 'whole'),
        );
      }
    }
  });

  // ID-236 replaced "a level 1 row wears out: under half of the last wave" (ID-133): with the
  // heal it lasts into the late hordes, but it still breaks now and then, so a level-up is worth it.
  it('late, a level 1 row lasts most of the last wave fought but still breaks at times (ID-236)', () => {
    const last = mean(15, 1, 'last');
    expect(last).toBeGreaterThanOrEqual(0.5);
    expect(last).toBeLessThan(mean(15, 3, 'last'));
  });
});
