// ID-231: the scripted player uses Field Repairs once the wall is low. Each fight starts
// with the card held and one built segment at 20%, so only the player's own use spends it.
import { describe, expect, it, vi } from 'vitest';
import type { HordeState } from './hordetypes.ts';

const hurt = (s: HordeState): HordeState => {
  s.repairsReady = true;
  const seg = s.layers.flatMap((l) => l.segments).find((g) => g.kind !== null)!;
  seg.hp = seg.maxHp * 0.2;
  return s;
};

vi.mock('./hordeonly.ts', async (load) => {
  const real = await load<typeof import('./hordeonly.ts')>();
  return {
    ...real,
    startSquadHorde: (...a: Parameters<typeof real.startSquadHorde>) =>
      hurt(real.startSquadHorde(...a)),
  };
});

const { newGame } = await import('./game.ts');
const { playSquadHorde } = await import('./sim.ts');
const { repairsState } = await import('./skills.ts');

describe('the scripted player uses Field Repairs (ID-231)', () => {
  it('the horde-only player', () => {
    expect(repairsState(playSquadHorde(newGame('horde'), 1))).toBe('spent');
  });
});
