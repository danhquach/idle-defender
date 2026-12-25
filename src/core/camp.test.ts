// The camp a save still holds: its slots, its level and the recruit a new save gets. The
// full game's upgrades, dismiss, offers and picks went with its rules (ID-376).
import { describe, expect, it } from 'vitest';
import { campLevelOf, campSlots, recruit } from './camp.ts';
import { RECRUIT_NAMES } from './data.ts';
import { newGame } from './game.ts';

describe('the camp', () => {
  it('levels cost 30 × L: level 2 at 30 XP, level 3 at 90', () => {
    expect(campLevelOf(0)).toEqual({ level: 1, into: 0, next: 30 });
    expect(campLevelOf(29)).toEqual({ level: 1, into: 29, next: 30 });
    expect(campLevelOf(30)).toEqual({ level: 2, into: 0, next: 60 });
    expect(campLevelOf(89)).toEqual({ level: 2, into: 59, next: 60 });
    expect(campLevelOf(90)).toEqual({ level: 3, into: 0, next: 90 });
    expect(() => campLevelOf(-1)).toThrow(RangeError);
    expect(() => campLevelOf(Number.NaN)).toThrow(RangeError);
  });
  it('a new camp has 5 slots', () => {
    expect(campSlots(newGame())).toBe(5);
  });

  it('a recruit is level 1 with a Rusty pistol and a name from the list', () => {
    const r = recruit(7);
    expect(r).toMatchObject({
      id: 'recruit-7',
      xp: 0,
      injuredUntil: null,
      loadout: { primary: 'pistol', secondary: null, item: null },
    });
    expect(RECRUIT_NAMES).toContain(r.name);
  });
});
