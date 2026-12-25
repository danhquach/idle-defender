// ID-377: at Squad Power in the millions, float rounding made a trade that gains nothing look
// like a gain both ways round, so `bestGuns` swapped the same two guns for ever and froze.
import { describe, expect, it, vi } from 'vitest';
import type { OwnedWeapon } from './armoury.ts';
import { recruit } from './camp.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import { bestGuns } from './hordeonly.ts';
import type * as Stats from './stats.ts';

/** How often a gun was scored: a loop that never ends is stopped here, not left to hang. */
const scored = vi.hoisted(() => ({ n: 0 }));
vi.mock('./stats.ts', async (importOriginal) => {
  const real = await importOriginal<typeof Stats>();
  return {
    ...real,
    ratedDps: (...args: Parameters<typeof real.ratedDps>) => {
      if (++scored.n > 10_000) throw new Error('bestGuns does not end');
      return real.ratedDps(...args);
    },
  };
});

const shotgun: OwnedWeapon = {
  uid: 'h14',
  base: 'shotgun',
  rarity: 'relic',
  affixes: [
    { id: 'damage', value: 12 },
    { id: 'pellets', value: 1 },
    { id: 'magazine', value: 42 },
  ],
  level: 201,
};
const lmg: OwnedWeapon = {
  uid: 'h33',
  base: 'lmg',
  rarity: 'relic',
  affixes: [
    { id: 'crit', value: 7 },
    { id: 'magazine', value: 40 },
    { id: 'pierce', value: 1 },
  ],
  level: 199,
};

/** Two survivors whose numbers are the same, each with one of the two guns: a trade gains 0. */
function twins(): GameState {
  const one = (n: number, job: RosterDefender['job'], gun: OwnedWeapon): RosterDefender => ({
    ...recruit(n),
    job,
    xp: 6900,
    loadout: { primary: gun, secondary: null, item: null },
  });
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 222,
    roster: [one(1, 'scavenger', shotgun), one(2, 'mechanic', lmg)],
    camp: { xp: 0, recruits: 2 },
  };
}

describe('Best gun at a very large Squad Power (ID-377)', () => {
  it('ends, and moves nothing when a trade gains nothing', () => {
    expect(bestGuns(twins()).moves).toEqual([]);
  });
});
