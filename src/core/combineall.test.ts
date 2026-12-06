// ID-316 (design "Research Center: Logistics", Tools): Combine all. The planner combines the stash's
// sets of 3 again and again, in the hand Combine's own order, at +0 only; nothing in a survivor's
// hands, no blade or tool, grades only as researched; the stash only shrinks; no RNG of the game's.
import { describe, expect, it } from 'vitest';
import { gunStep, type OwnedWeapon } from './armoury.ts';
import { recruit } from './camp.ts';
import { planCombineAll } from './combineall.ts';
import { COMBINE_COUNT, STASH_CAP, type Rarity, type WeaponId } from './data.ts';
import { TECH, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import { combineGuns, combineSets, stashCap } from './hordeonly.ts';

const TOOL: TechId = 'auto-combine';

/** A `rarity` `base` weapon, uid `uid`, with `affixes`. */
const gun = (
  uid: string,
  base: WeaponId,
  rarity: Rarity,
  extra: Partial<OwnedWeapon> = {},
): OwnedWeapon => ({ uid, base, rarity, affixes: [], ...extra });

/** A horde-only game at Horde 9, two survivors, `stash` in the stash and Auto Combine researched (plus `tech`). */
function game(stash: OwnedWeapon[], tech: TechId[] = [TOOL]): GameState {
  const g = newGame('horde');
  return {
    ...g,
    tech,
    hordeNumber: 9,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    armoury: stash,
  };
}

const many = (n: number, base: WeaponId, rarity: Rarity, from = 1): OwnedWeapon[] =>
  Array.from({ length: n }, (_, i) => gun(`${base}${rarity}${from + i}`, base, rarity));

/** The hand Combine, as a player would press it: the first set of 3 or more, its 3 weakest, again. */
function byHand(g: GameState): GameState {
  for (;;) {
    const set = combineSets(g).find((s) => s.next !== null && s.guns.length >= COMBINE_COUNT);
    if (!set) return g;
    const r = combineGuns(
      g,
      set.guns.slice(0, COMBINE_COUNT).map((w) => w.uid),
    );
    if (!r.ok) throw new Error(r.code);
    g = r.game;
  }
}

const plan = (g: GameState) => {
  const p = planCombineAll(g);
  if (!p.ok) throw new Error(p.code);
  return p;
};

describe('the node (ID-316)', () => {
  it('is Tools slot 3: 600 Scrap, nothing needed, in the Logistics tab', () => {
    expect(TECH[TOOL]).toEqual({ branch: 'tools', tier: 3, cost: 600, needs: [] });
    expect(TECH_TABS.logistics.at(-1)).toBe('tools');
  });

  it('is refused until researched, and the stash is not touched', () => {
    const g = game(many(3, 'smg', 'rusty'), []);
    expect(planCombineAll(g)).toEqual({ ok: false, code: 'kit-locked' });
    expect(g.armoury).toHaveLength(3);
  });
});

describe('Combine all: what it combines', () => {
  it('cascades: 9 Common SMGs make 3 Military, which make 1 Prototype', () => {
    const p = plan(game(many(9, 'smg', 'common')));
    expect(p.combines).toBe(4);
    expect(p.game.armoury.map((w) => [w.base, w.rarity])).toEqual([['smg', 'prototype']]);
    expect(p.used).toHaveLength(9);
    expect(p.made).toHaveLength(1);
  });

  it('a set of 7 combines twice and leaves 1', () => {
    const p = plan(game(many(7, 'smg', 'rusty')));
    expect(p.combines).toBe(2);
    expect(p.game.armoury.map((w) => w.rarity).sort()).toEqual(['common', 'common', 'rusty']);
    expect(p.used).toHaveLength(6);
    expect(p.made).toHaveLength(2);
  });

  it('a gun made joins its set like any other: 2 Common plus 3 Rusty make 3 Common, then 1 Military', () => {
    const p = plan(game([...many(2, 'smg', 'common'), ...many(3, 'smg', 'rusty')]));
    expect(p.combines).toBe(2);
    expect(p.game.armoury.map((w) => w.rarity)).toEqual(['military']);
    // The made Common was used again: it is not in what the stash was left with, nor in what was used.
    expect(p.used).toHaveLength(5);
    expect(p.made).toHaveLength(1);
  });

  it("uses a set's 3 weakest and keeps the better guns", () => {
    const strong = gun('keep', 'smg', 'rusty', { affixes: [{ id: 'damage', value: 15 }] });
    const p = plan(game([strong, ...many(3, 'smg', 'rusty')]));
    expect(p.combines).toBe(1);
    expect(p.used.map((w) => w.uid)).not.toContain('keep');
    expect(p.game.armoury.find((w) => w.uid === 'keep')).toBe(strong);
  });

  it('leaves out a gun with an upgrade step: no set of 3 at +0 means nothing to combine', () => {
    const up = many(3, 'smg', 'rusty').map((w, i) => (i === 0 ? { ...w, step: 1 } : w));
    expect(planCombineAll(game(up))).toEqual({ ok: false, code: 'combine-all-none' });
    // With a fourth at +0 the set of 3 at +0 combines and the +1 gun stays, still +1.
    const p = plan(game([...up, gun('plain', 'smg', 'rusty')]));
    expect(p.combines).toBe(1);
    const left = p.game.armoury.filter((w) => w.rarity === 'rusty');
    expect(left).toHaveLength(1);
    expect(gunStep(left[0]!)).toBe(1);
    expect(p.used.every((w) => gunStep(w) === 0)).toBe(true);
  });

  it("never takes a gun in a survivor's hands, a blade or a tool (the free pistol is a loadout string, never in the stash)", () => {
    const g = game([...many(2, 'smg', 'rusty'), gun('blade', 'knife', 'rusty')]);
    g.roster[0]!.loadout.primary = gun('held', 'smg', 'rusty');
    g.roster[1]!.loadout.secondary = gun('side', 'smg', 'rusty');
    expect(planCombineAll(g)).toEqual({ ok: false, code: 'combine-all-none' });
    const more = { ...g, armoury: [...g.armoury, gun('third', 'smg', 'rusty')] };
    const p = plan(more);
    expect(p.used.map((w) => w.uid).sort()).toEqual(['smgrusty1', 'smgrusty2', 'third']);
    expect(p.game.armoury.find((w) => w.uid === 'blade')).toBeDefined();
    expect(p.game.roster[0]!.loadout.primary).toMatchObject({ uid: 'held' });
    expect(p.game.roster[1]!.loadout.secondary).toMatchObject({ uid: 'side' });
  });

  it('works through the sets in WEAPONS order, then from the lowest rarity', () => {
    const g = game([
      ...many(3, 'rifle', 'rusty'),
      ...many(3, 'smg', 'common'),
      ...many(3, 'smg', 'rusty'),
    ]);
    const p = plan(g);
    // Equal to pressing Combine by hand in that order, uids and affixes included.
    expect(p.game.armoury).toEqual(byHand(g).armoury);
    expect(p.combines).toBe(3);
  });

  it('equals the hand combines, in order, on a mixed stash with cascades', () => {
    const g = game([
      ...many(5, 'smg', 'common'),
      ...many(4, 'rifle', 'rusty'),
      ...many(4, 'rifle', 'common'),
      ...many(2, 'shotgun', 'military'),
      gun('a', 'smg', 'rusty', { affixes: [{ id: 'damage', value: 12 }], level: 4 }),
    ]);
    const p = plan(g);
    expect(p.game.armoury).toEqual(byHand(g).armoury);
    expect(p.game).toEqual({ ...g, armoury: p.game.armoury });
  });

  it("is the same stash, the same guns, every time (no RNG of the game's)", () => {
    const g = game([...many(9, 'smg', 'common'), ...many(3, 'rifle', 'rusty')]);
    expect(plan(structuredClone(g))).toEqual(plan(g));
  });

  it('leaves the game it was given as it was', () => {
    const g = game(many(9, 'smg', 'common'));
    const before = structuredClone(g);
    plan(g);
    expect(g).toEqual(before);
  });

  it('keeps the highest level of each three, as the hand Combine does', () => {
    const lv = [3, 9, 5].map((level, i) => gun(`l${i}`, 'smg', 'rusty', { level }));
    expect(plan(game(lv)).game.armoury[0]).toMatchObject({ rarity: 'common', level: 9 });
  });
});

describe('Combine all: grades', () => {
  it('a Relic set combines only with Legendary guns researched', () => {
    const relics = many(3, 'smg', 'relic');
    expect(planCombineAll(game(relics))).toEqual({ ok: false, code: 'combine-all-none' });
    expect(plan(game(relics, [TOOL, 'grade-legendary'])).game.armoury[0]!.rarity).toBe('legendary');
  });

  it('a Legendary set only with Mythic guns researched; Mythic never', () => {
    const leg = many(3, 'smg', 'legendary');
    expect(planCombineAll(game(leg, [TOOL, 'grade-legendary']))).toEqual({
      ok: false,
      code: 'combine-all-none',
    });
    expect(plan(game(leg, [TOOL, 'grade-legendary', 'grade-mythic'])).game.armoury[0]!.rarity).toBe(
      'mythic',
    );
    expect(
      planCombineAll(game(many(6, 'smg', 'mythic'), [TOOL, 'grade-legendary', 'grade-mythic'])),
    ).toEqual({ ok: false, code: 'combine-all-none' });
  });

  it('cascades up to a researched grade and stops there', () => {
    const p = plan(game(many(81, 'smg', 'rusty'), [TOOL, 'grade-legendary']));
    // 81 → 27 → 9 → 3 Prototype → 1 Relic → stop (no 3 Relics, a single gun).
    expect(p.game.armoury.map((w) => w.rarity)).toEqual(['relic']);
  });
});

describe('Combine all: the stash', () => {
  it('shrinks: 3 in, 1 out, at most floor((cap - 1) / 2) combines from a full stash', () => {
    const g = game(many(STASH_CAP, 'smg', 'rusty'));
    expect(g.armoury).toHaveLength(stashCap(g));
    const p = plan(g);
    expect(p.game.armoury.length).toBe(g.armoury.length - 2 * p.combines);
    expect(p.combines).toBeLessThanOrEqual(Math.floor((stashCap(g) - 1) / 2));
    expect(p.game.armoury.length).toBeLessThan(stashCap(g));
  });

  it('an older save with the stash over its cap is not refused and nothing is thrown away', () => {
    const over = game(many(STASH_CAP + 11, 'rifle', 'common'));
    expect(over.armoury.length).toBeGreaterThan(stashCap(over));
    const p = plan(over);
    expect(p.game.armoury.length).toBe(over.armoury.length - 2 * p.combines);
    // Every gun that left was one of the plan's used guns, every new one one it made.
    expect(p.used.length + p.game.armoury.filter((w) => !p.made.includes(w)).length).toBe(
      over.armoury.length,
    );
    expect(p.game.armoury).toEqual(byHand(over).armoury);
  });

  it('nothing to combine: no sets of 3, an empty stash, a stash of singles', () => {
    for (const stash of [
      [],
      many(2, 'smg', 'rusty'),
      [gun('x', 'smg', 'rusty'), gun('y', 'rifle', 'rusty')],
    ]) {
      expect(planCombineAll(game(stash))).toEqual({ ok: false, code: 'combine-all-none' });
    }
  });
});
