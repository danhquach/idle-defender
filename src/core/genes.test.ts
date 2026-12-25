import { describe, expect, it } from 'vitest';
import { MUTANTS, START_STOCK, type EnemyKind } from './data.ts';
import { newHorde, removeDead } from './horde.ts';
import { crewGame, enemy, setup } from './testing.ts';

describe('resource inventory (ID-025)', () => {
  it('a new game starts with 60 Scrap and nothing else', () => {
    expect(crewGame().stock).toEqual({ scrap: 60 });
    expect(START_STOCK).toEqual(crewGame().stock);
  });
});

describe('mutant kills (ID-025)', () => {
  it('counts mutant kills only: not Shamblers, Runners or the Horror', () => {
    const s = newHorde(1, setup());
    const kinds: EnemyKind[] = [...MUTANTS, 'shambler', 'runner', 'horror'];
    for (const kind of kinds) enemy(s, { kind, hp: 0 });
    enemy(s, { kind: 'brute', hp: 5 }); // alive: not counted
    removeDead(s);
    expect(s.mutantKills).toBe(MUTANTS.length);
    removeDead(s); // the dead are gone, so nothing counts twice
    expect(s.mutantKills).toBe(MUTANTS.length);
  });
});
