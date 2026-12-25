import { describe, expect, it } from 'vitest';
import { newBase } from './base.ts';
import { START_STOCK, START_TIERS } from './data.ts';
import { levelGains, newGame, equip, xpGains, type GameState } from './game.ts';
import { standing } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import { fieldHorde } from './testing.ts';
import { maxHpOf, xpForLevel } from './stats.ts';
import { loadoutFrom, type Loadout } from './loadout.ts';

const NOW = 1_000_000;

/** Horde `game.hordeNumber` fought to `outcome`. */
function fought(game: GameState, outcome: 'won' | 'lost'): HordeState {
  const h = fieldHorde(game, 1);
  h.outcome = outcome;
  return h;
}

/** `h` with the start defender injured (out of the fight) and `recruit` sent in from the bench. */
function withInjuryAndRecruit(h: HordeState, recruit: string): HordeState {
  const [d] = h.defenders.splice(0, 1);
  h.posts[d!.postId]!.defenderId = null;
  h.injured.push({
    defender: { id: d!.id, name: d!.name, loadout: { ...d!.loadout } },
    postId: d!.postId,
    at: h.time,
    offered: true,
    by: null,
  });
  const spec = h.bench.find((b) => b.id === recruit)!;
  h.bench = h.bench.filter((b) => b !== spec);
  h.defenders.push(standing(spec, h.posts[1]!, 0));
  h.posts[1]!.defenderId = recruit;
  h.tookPart.push(recruit);
  return h;
}

describe('game', () => {
  it('starts at horde 1 on the starting base and stock, everyone fit with no XP', () => {
    const g = newGame();
    expect(g.hordeNumber).toBe(1);
    expect(g.base).toEqual(newBase());
    expect(g.stock).toEqual(START_STOCK);
    expect(g.tiers).toEqual(START_TIERS);
    // One per profession, each with a pistol (design §6, §11).
    expect(g.roster.map((d) => [d.name, d.loadout])).toEqual([
      ['Bob', { primary: 'pistol', secondary: null, item: null }],
      ['Jack', { primary: 'pistol', secondary: 'knife', item: null }],
      ['John', { primary: 'pistol', secondary: 'toolkit', item: null }],
    ]);
    expect(g.roster.every((d) => d.xp === 0 && d.injuredUntil === null)).toBe(true);
  });

  it('XP goes in full to everyone who took part, injured or not; bench-only gets none', () => {
    const g = newGame();
    const h = withInjuryAndRecruit(fought(g, 'won'), 'john');
    expect(xpGains(h)).toEqual([
      { id: 'bob', name: 'Bob', xp: 15, injured: true },
      { id: 'john', name: 'John', xp: 15, injured: false },
    ]);
    expect(xpGains(fought(g, 'lost'))).toEqual([]);
  });

  it('levelGains: the level after a win, XP into it, and the levels it brought', () => {
    const g = newGame();
    g.roster[0]!.xp = 20; // Bob: 5 short of level 2
    g.roster[2]!.xp = 70; // John: level 2, 5 short of 3
    const h = withInjuryAndRecruit(fought(g, 'won'), 'john');
    expect(levelGains(g, h)).toEqual([
      {
        id: 'bob',
        name: 'Bob',
        xp: 15,
        injured: true,
        level: 2,
        into: 10,
        next: 50,
        levels: 1,
      },
      {
        id: 'john',
        name: 'John',
        xp: 15,
        injured: false,
        level: 3,
        into: 10,
        next: 75,
        levels: 1,
      },
    ]);
    g.roster[0]!.xp = 0;
    expect(levelGains(g, h)[0]).toMatchObject({
      level: 1,
      into: 15,
      next: 25,
      levels: 0,
    });
    expect(levelGains(g, fought(g, 'lost'))).toEqual([]);
  });

  it('equip swaps a loadout, injured or not, and leaves the game untouched', () => {
    const g = newGame();
    g.roster[0]!.injuredUntil = NOW + 1000;
    const r = equip(g, 'bob', { primary: 'pistol', secondary: 'knife', item: 'shield' });
    if (!r.ok) throw new Error(r.code);
    expect(r.game.roster[0]!.loadout).toEqual({
      primary: 'pistol',
      secondary: 'knife',
      item: 'shield',
    });
    expect(r.game.roster.slice(1)).toEqual(g.roster.slice(1));
    expect(g.roster[0]!.loadout).toEqual(loadoutFrom('pistol'));
    // Back to a Gunner: the shield has to go with the knife.
    const back = equip(r.game, 'bob', { primary: 'pistol', secondary: null, item: null });
    expect(back.ok && back.game.roster[0]!.loadout).toEqual(loadoutFrom('pistol'));
  });

  it('equip refuses a defender out on a patrol, and names them', () => {
    const g = newGame();
    g.patrols = [
      {
        no: 1,
        location: 'gas-station',
        buildings: ['gas-station'],
        focus: 'anything',
        order: 'balanced',
        members: ['bob'],
        sentAt: NOW,
        sentHorde: 3,
        strength: 1.8,
        seed: 0,
        car: null,
      },
    ];
    expect(equip(g, 'bob', loadoutFrom('knife'))).toEqual({
      ok: false,
      code: 'on-patrol',
      who: 'Bob',
    });
    expect(equip(g, 'jack', g.roster[1]!.loadout).ok).toBe(true); // at home
  });

  it('equip refuses what the game does not allow; unknown ids throw', () => {
    const g = newGame();
    expect(equip(g, 'jack', { primary: 'pistol', secondary: null, item: 'shield' })).toEqual({
      ok: false,
      code: 'shield-blade',
    });
    expect(equip(g, 'jack', { primary: 'knife', secondary: null, item: null })).toEqual({
      ok: false,
      code: 'primary-gun',
    });
    expect(() => equip(g, 'nobody', loadoutFrom('pistol'))).toThrow(RangeError);
    for (const bad of [
      { primary: 'railgun', secondary: null, item: null },
      { primary: 'pistol', secondary: 'toString', item: null },
      { primary: 'pistol', secondary: 'knife', item: 'cape' },
      { primary: null, secondary: null, item: null },
      { primary: 'pistol', secondary: '__proto__', item: null },
      { primary: 'pistol', secondary: 'knife', item: 'constructor' },
      { primary: 'pist\u043el', secondary: null, item: null }, // Cyrillic о
      { primary: 'pis\u200btol', secondary: null, item: null }, // zero-width space
      { primary: 'Pistol', secondary: null, item: null },
      { primary: 1, secondary: null, item: null },
      { primary: 'a'.repeat(100_000), secondary: null, item: null },
    ]) {
      expect(
        () => equip(g, 'bob', bad as unknown as Loadout),
        JSON.stringify(bad).slice(0, 80),
      ).toThrow(RangeError);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });

  it('a horde fights with the roster level (ID-146)', () => {
    const g = newGame();
    g.roster[0]!.xp = xpForLevel(10);
    const h = fieldHorde(g, 7, 'bob');
    const hp = maxHpOf(g.roster[0]!);
    expect(hp).toBeGreaterThan(100);
    expect(h.defenders[0]).toMatchObject({ hp, maxHp: hp, xp: xpForLevel(10) });
    h.defenders[0]!.xp = 0;
    expect(g.roster[0]!.xp).toBe(xpForLevel(10));
  });
});
