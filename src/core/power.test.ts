import { describe, expect, it } from 'vitest';
import { BANK_CAP, BATTERIES, START_POWER } from './data.ts';
import { newGame, type GameState } from './game.ts';
import { loadBatteries, type Power } from './power.ts';

const NONE = { makeshift: 0, standard: 0, 'high-capacity': 0, military: 0 };

/** A new game with `power` changed by `p`. */
function withPower(p: Partial<Power>): GameState {
  const g = newGame();
  return { ...g, power: { ...g.power, ...p } };
}

describe('battery bank (ID-015)', () => {
  it('a new game loads its starting batteries into the bank and keeps its Gas', () => {
    const { power } = newGame();
    expect(power).toEqual({
      bank: 2 * BATTERIES.makeshift.charge,
      gas: START_POWER.gas,
      batteries: NONE,
      generator: null,
    });
  });

  it('loads whole batteries largest first while each fits under the cap', () => {
    const g = withPower({
      bank: 900,
      batteries: { makeshift: 3, standard: 1, 'high-capacity': 1, military: 1 },
    });
    // Military (250) and High-capacity (160) would overflow; the Standard fills it exactly.
    expect(loadBatteries(g).power).toMatchObject({
      bank: BANK_CAP,
      batteries: { makeshift: 3, standard: 0, 'high-capacity': 1, military: 1 },
    });
    const empty = withPower({ bank: 0, batteries: { ...NONE, military: 5 } });
    expect(loadBatteries(empty).power).toMatchObject({
      bank: BANK_CAP,
      batteries: { ...NONE, military: 1 },
    });
    // Smaller ones fill the gap the large ones leave: 10 + 3 × 250 leaves room for 4 × 60.
    const mixed = withPower({ bank: 10, batteries: { ...NONE, makeshift: 9, military: 3 } });
    expect(loadBatteries(mixed).power).toMatchObject({
      bank: 10 + 3 * 250 + 4 * 60,
      batteries: { ...NONE, makeshift: 5, military: 0 },
    });
  });

  it('loading with nothing to load or no room returns the same game', () => {
    const none = withPower({ bank: 0, batteries: NONE });
    expect(loadBatteries(none)).toBe(none);
    const full = withPower({ bank: BANK_CAP - 59, batteries: { ...NONE, makeshift: 4 } });
    expect(loadBatteries(full)).toBe(full);
  });
});
