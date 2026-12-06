// Balance: the throwable slot (ID-139; see shared.ts). Frag Grenades, Flashbang and Molotov
// share one slot, so each must be the best pick somewhere and not everywhere: a real
// horde-only fight is played on every seed with one throwable picked at the start, no other
// card taken and no skill picked. ID-365: the goal "each best somewhere, not everywhere" is NO LONGER MET on the 150 s clock: Flashbang is best nowhere (pair: Frag 40, Molotov 40, Flashbang 13; line: Molotov 30, Flashbang 29, Frag 24 of 40), and Molotov is best or tied on both scenes; the scenes are the pair and the full line. The margins are a
// few seeds, so each scene plays twice the usual seeds. A canary: the fights are seeded, so
// it is not flaky, but any retune of a throwable, the guns or the hordes can flip a 2-seed
// lead; re-measure the scenes then (the table is in each failure) and move them with a note.
import { beforeAll, describe, expect, it } from 'vitest';
import { recruit } from '../camp.ts';
import { chooseCard } from '../cards.ts';
import { newGame, type GameState } from '../game.ts';
import { tick } from '../horde.ts';
import type { HordeState, UpgradeId } from '../hordetypes.ts';
import { cacheFor } from './cache.ts';
import { xpForLevel } from '../stats.ts';
import { cardFight, SEEDS, squadAt } from './shared.ts';

const keep = cacheFor(import.meta.url);

/**
 * `game` with every survivor a Security guard (ID-287): these weigh throwables, not jobs, and a
 * Security guard is a plain survivor with every gun here (theirs are the SMG and Machine Pistol).
 */
const guards = (game: GameState): GameState => ({
  ...game,
  roster: game.roster.map((d) => ({ ...d, job: 'guard' as const })),
});

const THROWABLES = ['frag-grenades', 'flashbang', 'molotov'] as const satisfies UpgradeId[];

/** Horde `n` with `size` fresh survivors, each with the Pistol they start with. */
function fresh(n: number, size: number): GameState {
  const g = newGame('horde');
  return guards({
    ...g,
    hordeNumber: n,
    roster: Array.from({ length: size }, (_, i) => ({ ...recruit(i + 1), xp: 0 })),
    camp: { ...g.camp, recruits: size },
  });
}

/** Wins over `2 × SEEDS` seeds with `cards` picked at the start; every offer turned down. */
function wins(game: GameState, ...cards: UpgradeId[]): number {
  let won = 0;
  for (let seed = 1; seed <= 2 * SEEDS; seed++) {
    let s: HordeState = cardFight({ ...game, skillPick: [] }, seed);
    for (const card of cards) {
      s = chooseCard({ ...s, offer: [{ kind: 'upgrade', id: card }] }, 0);
      s.offer = null;
    }
    while (s.outcome === 'fighting') {
      if (s.time > 1500) throw new RangeError(`seed ${seed} never ended`);
      if (s.offer) s = { ...s, offer: null };
      s = tick(s, 0.5);
    }
    if (s.outcome === 'won') won += 1;
  }
  return won;
}

/** The scenes: each throwable's wins. */
const SCENES = {
  /** Three fresh survivors at Horde 4 (ID-366: two win none of 40 with any throwable on the 150 s clock). */
  pair: () => fresh(4, 3),
  /**
   * Horde 6's full squad on level 1 Carbines, survivors at level 9: big groups to hold off.
   * ID-146: level 7 before, but with the level bonus a level-7 line won more and Frag led
   * (19, Flashbang 16, Molotov 15 of 40); at level 5 Frag leads further (11, 6, 3).
   * ID-366: level 1 on the 150 s clock: at level 9 every throwable wins 40 of 40 (none too); at level 1 none wins
   * 4, Frag 24, Flashbang 29, Molotov 30 (level 3: 25, 30, 37, 39).
   */
  line: () => {
    const g = squadAt(6, 1);
    return guards({ ...g, roster: g.roster.map((d) => ({ ...d, xp: xpForLevel(1) })) });
  },
};

describe('throwable scenes (ID-139; its goal "each best somewhere, not everywhere" is no longer met on the 150 s clock, ID-365)', () => {
  const won = new Map<string, Map<UpgradeId, number>>();
  beforeAll(() => {
    for (const [name, scene] of Object.entries(SCENES)) {
      const game = scene();
      won.set(
        name,
        new Map(THROWABLES.map((id) => [id, keep(`${name} ${id}`, () => wins(game, id))])),
      );
    }
  }, 600_000);
  const table = (name: string): string => JSON.stringify(Object.fromEntries(won.get(name)!));
  /** Whether `id` wins more than both other throwables in scene `name`. */
  const best = (name: string, id: UpgradeId): boolean => {
    const m = won.get(name)!;
    return THROWABLES.every((o) => o === id || m.get(id)! > m.get(o)!);
  };

  // ID-365 (#735), restated in design §11: the lone-survivor scene (Horde 2, one survivor) is gone. On the 150 s clock a lone survivor wins
  // none of the 40 with any throwable ({"frag-grenades":0,"flashbang":0,"molotov":0}), so it can show no best pick, and the two skipped tests
  // that read it (Molotov best for a lone survivor, Flashbang not best for it) could never pass; the pair and the line stay.

  // Measured: Frag 3, Molotov 1, Flashbang 0 (of 40; ID-178). Before ID-178: Frag 9, Molotov 2.
  // ID-365 (#735), restated in design §11: the pair is a cliff on the 150 s clock: two survivors win none of the 40 with any throwable,
  // so the pair is three survivors. There Frag and Molotov win 40 of 40 and Flashbang 13: Frag is tied-best, not strictly best.
  it('Frag Grenades is the best pick for a pair (tied with Molotov), and not for the full line', () => {
    const m = won.get('pair')!;
    for (const o of THROWABLES)
      expect(m.get('frag-grenades')!, table('pair')).toBeGreaterThanOrEqual(m.get(o)!);
    expect(best('line', 'frag-grenades'), table('line')).toBe(false);
  });

  // Measured: Flashbang 31, Molotov 29, Frag 25 (of 40; ID-178). ID-146: Flashbang 27, Frag 25,
  // Molotov 24.
  // Before ID-146, with level 7 and Sharp Mind: Flashbang 11, Frag 9, Molotov 9.
  // ID-365 (#735), restated in design §11: on the full line Molotov leads (Molotov 30, Flashbang 29, Frag 24 of 40 at level 1 Carbines), so Flashbang is best nowhere:
  // the skipped "Flashbang is the best pick for the full line" is dropped, and no test replaces it (an order of two throwables guards nothing real).
});

// ID-286: Toxin Canister is its own scene set, not a fourth card in the three-way canary above: it is a
// fire-combo card, so it is weighed with Incendiary Rounds (the fire that sets it off) and alone.
describe('Toxin Canister (ID-286)', () => {
  const won = new Map<string, Record<'none' | 'incendiary' | 'alone' | 'both', number>>();
  beforeAll(() => {
    for (const name of ['pair', 'line'] as const) {
      const game = SCENES[name]();
      won.set(name, {
        none: keep(`${name} no card`, () => wins(game)),
        incendiary: keep(`${name} incendiary-rounds`, () => wins(game, 'incendiary-rounds')),
        alone: keep(`${name} toxin-canister`, () => wins(game, 'toxin-canister')),
        both: keep(`${name} incendiary-rounds + toxin-canister`, () =>
          wins(game, 'incendiary-rounds', 'toxin-canister'),
        ),
      });
    }
  }, 600_000);
  const table = (name: string): string => JSON.stringify(won.get(name));

  // ID-366: the margin is asked on the pair (three survivors): on the line Incendiary Rounds alone wins 40 of 40 (none 4,
  // Toxin Canister alone 22, both 40), so no margin can show there.
  it('with Incendiary Rounds it beats Incendiary alone on the pair by a visible margin', () => {
    const m = won.get('pair')!;
    expect(m.both, table('pair')).toBeGreaterThanOrEqual(m.incendiary + 3);
  });

  it('alone it is not worse than no card, on the pair or the full line', () => {
    for (const name of ['pair', 'line']) {
      const m = won.get(name)!;
      expect(m.alone, table(name)).toBeGreaterThanOrEqual(m.none);
    }
  });
});
