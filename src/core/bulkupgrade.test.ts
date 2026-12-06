// ID-317 (design "Research Center: Logistics", Tools): Upgrade squad. The planner raises each squad
// survivor's primary gun one step through the single Upgrade's own rules; the free pistol, a gun at
// +5, a secondary, the bench and the stash are left alone; short of Scrap the cheapest steps go
// first; one function for the button, the confirm and the commit; no RNG.
import { describe, expect, it } from 'vitest';
import { gunStep, type OwnedWeapon } from './armoury.ts';
import { recruit } from './camp.ts';
import { planUpgradeSquad, squadGuns } from './bulkupgrade.ts';
import { GUN_UPGRADE, SQUAD_CAP, type Rarity, type WeaponId } from './data.ts';
import { TECH, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import { squadOf, upgradeCost, upgradeGun } from './hordeonly.ts';

const TOOL: TechId = 'bulk-upgrade';

const gun = (
  uid: string,
  level: number,
  step = 0,
  base: WeaponId = 'smg',
  rarity: Rarity = 'common',
): OwnedWeapon => ({ uid, base, rarity, affixes: [], level, ...(step ? { step } : {}) });

/** A horde-only camp: one survivor per entry of `squad` (a gun, or null for the free pistol), `bench` and `stash` as given. */
function camp(
  squad: (OwnedWeapon | null)[],
  scrap: number,
  extra: {
    bench?: OwnedWeapon[];
    stash?: OwnedWeapon[];
    tech?: TechId[];
    secondary?: boolean;
  } = {},
): GameState {
  const g = newGame('horde');
  const arm = (who: ReturnType<typeof recruit>, w: OwnedWeapon | null) =>
    w ? { ...who, loadout: { ...who.loadout, primary: w } } : who;
  const roster = squad.map((w, i) => arm(recruit(i + 1), w));
  const reserve = (extra.bench ?? []).map((w, i) => arm(recruit(i + 20), w));
  return {
    ...g,
    tech: extra.tech ?? [TOOL],
    hordeNumber: 20,
    roster,
    reserve,
    camp: { ...g.camp, recruits: roster.length + reserve.length },
    armoury: extra.stash ?? [],
    stock: { ...g.stock, scrap },
  };
}

const plan = (g: GameState) => {
  const p = planUpgradeSquad(g);
  if (!p.ok) throw new Error(p.code);
  return p;
};
const primaryOf = (g: GameState, i: number) => g.roster[i]!.loadout.primary as OwnedWeapon;

describe('the node (ID-317)', () => {
  it('is Tools slot 2: 400 Scrap, nothing needed, in the Logistics tab beside Auto Combine', () => {
    expect(TECH[TOOL]).toEqual({ branch: 'tools', tier: 2, cost: 400, needs: [] });
    expect(TECH_TABS.logistics.at(-1)).toBe('tools');
  });

  it('is refused until researched, and nothing is touched', () => {
    const g = camp([gun('a', 3)], 5000, { tech: [] });
    expect(planUpgradeSquad(g)).toEqual({ ok: false, code: 'kit-locked' });
    expect(g.stock.scrap).toBe(5000);
  });
});

describe('Upgrade squad: what it raises', () => {
  it("raises each squad survivor's primary one step, each for its own upgradeCost", () => {
    const g = camp([gun('a', 3), gun('b', 7, 2), gun('c', 10, 4)], 10_000);
    const p = plan(g);
    // +1 at Lv 3: 10 x 1 x 3 = 30; +3 at Lv 7: 10 x 3 x 7 = 210; +5 at Lv 10: 10 x 5 x 10 = 500.
    expect(p.steps.map((s) => s.cost)).toEqual([30, 210, 500]);
    expect(p.total).toBe(740);
    expect([0, 1, 2].map((i) => gunStep(primaryOf(p.game, i)))).toEqual([1, 3, 5]);
    expect(p.game.stock.scrap).toBe(10_000 - 740);
    expect(p.eligible).toBe(3);
    expect(p.top).toBe(0);
    // The same step, price and gun as the single Upgrade gives.
    const one = upgradeGun(g, 'b');
    if (!one.ok) throw new Error(one.code);
    expect(p.steps[1]!.weapon).toEqual(one.weapon);
    expect(p.steps[1]!.cost).toBe(one.cost);
  });

  it('one press is one step: planning again from the result raises the next step', () => {
    const g = camp([gun('a', 4)], 10_000);
    const p = plan(g);
    expect(gunStep(primaryOf(p.game, 0))).toBe(1);
    expect(gunStep(primaryOf(plan(p.game).game, 0))).toBe(2);
  });

  it('skips a gun at +5, the free pistol, a secondary, the bench and the stash', () => {
    const second = gun('sec', 5);
    const who = recruit(9);
    const g = camp([gun('top', 8, GUN_UPGRADE.max), null, gun('a', 2)], 10_000, {
      bench: [gun('bench', 5)],
      stash: [gun('stash', 5)],
    });
    g.roster = g.roster.map((d, i) =>
      i === 2 ? { ...d, loadout: { ...d.loadout, secondary: second } } : d,
    );
    g.roster.push({ ...who, loadout: { ...who.loadout, primary: gun('x', 3) } });
    const p = plan(g);
    expect(p.steps.map((s) => s.weapon.uid)).toEqual(['a', 'x']);
    expect(p.top).toBe(1);
    expect(p.eligible).toBe(2);
    expect(primaryOf(p.game, 0)).toBe(g.roster[0]!.loadout.primary);
    expect(p.game.roster[1]!.loadout.primary).toBe('pistol');
    expect(p.game.roster[2]!.loadout.secondary).toBe(second);
    expect(p.game.reserve[0]!.loadout.primary).toBe(g.reserve[0]!.loadout.primary);
    expect(p.game.armoury).toEqual(g.armoury);
    // What it looks at: the squad's primaries only (not the secondary, the bench or the stash), in squad order.
    expect(squadGuns(g).map((w) => w.uid)).toEqual(['top', 'a', 'x']);
  });

  it('only the squad: a survivor past the squad cap is the bench', () => {
    const g = camp(
      Array.from({ length: SQUAD_CAP + 2 }, (_, i) => gun(`g${i}`, 2)),
      10_000,
    );
    const squad = squadOf(g).map((d) => (d.loadout.primary as OwnedWeapon).uid);
    expect(squad).toHaveLength(SQUAD_CAP);
    expect(plan(g).steps.map((s) => s.weapon.uid)).toEqual(squad);
  });

  it('no RNG and no change to anything but the guns and the Scrap', () => {
    const g = camp([gun('a', 3), gun('b', 5)], 1000);
    const p = plan(g);
    expect(planUpgradeSquad(g)).toEqual(p);
    expect({ ...p.game, roster: g.roster, stock: g.stock }).toEqual(g);
    // The old game is untouched.
    expect(gunStep(primaryOf(g, 0))).toBe(0);
    expect(g.stock.scrap).toBe(1000);
  });
});

describe('Upgrade squad: Scrap short', () => {
  it('takes the cheapest steps first, until the next does not fit', () => {
    // Prices 120 (Lv 12), 30 (Lv 3), 70 (Lv 7), 50 (Lv 5).
    const g = camp([gun('a', 12), gun('b', 3), gun('c', 7), gun('d', 5)], 160);
    const p = plan(g);
    // 30 + 50 + 70 = 150 fits, 120 does not (270 > 160): three guns, in squad order.
    expect(p.steps.map((s) => s.weapon.uid)).toEqual(['b', 'c', 'd']);
    expect(p.total).toBe(150);
    expect(p.eligible).toBe(4);
    expect(p.game.stock.scrap).toBe(10);
    expect(gunStep(primaryOf(p.game, 0))).toBe(0);
  });

  it('upgrades the most guns the Scrap allows, not the first that fit', () => {
    // 100 + 30 + 30 + 30: with 100 Scrap, the three 30s (90) beat the 100.
    const g = camp([gun('big', 10), gun('s1', 3), gun('s2', 3), gun('s3', 3)], 100);
    expect(plan(g).steps.map((s) => s.weapon.uid)).toEqual(['s1', 's2', 's3']);
  });

  it('ties go in squad order', () => {
    const g = camp([gun('a', 4), gun('b', 4), gun('c', 4)], 80);
    expect(plan(g).steps.map((s) => s.weapon.uid)).toEqual(['a', 'b']);
  });

  it('spends it all when it fits exactly', () => {
    const g = camp([gun('a', 4), gun('b', 6)], 100);
    const p = plan(g);
    expect(p.steps).toHaveLength(2);
    expect(p.game.stock.scrap).toBe(0);
  });

  it('is refused with the cheapest step when not even that fits', () => {
    const g = camp([gun('a', 12), gun('b', 7)], 69);
    expect(planUpgradeSquad(g)).toEqual({ ok: false, code: 'upgrade-squad-scrap', need: 70 });
    expect(g.stock.scrap).toBe(69);
    // One Scrap more and it fits.
    expect(plan({ ...g, stock: { ...g.stock, scrap: 70 } }).steps).toHaveLength(1);
  });

  it('the price of the dearest step: +5 at Lv 50 is 2,500', () => {
    expect(upgradeCost(gun('z', 50, 4))).toBe(2500);
    expect(planUpgradeSquad(camp([gun('z', 50, 4)], 2499))).toEqual({
      ok: false,
      code: 'upgrade-squad-scrap',
      need: 2500,
    });
  });
});

describe('Upgrade squad: nothing to do', () => {
  it('every squad gun at +5', () => {
    const g = camp([gun('a', 3, 5), gun('b', 4, 5)], 10_000);
    expect(planUpgradeSquad(g)).toEqual({ ok: false, code: 'upgrade-squad-top', max: 5 });
  });

  it('only the free pistol: no squad gun, so no claim that they are at +5', () => {
    expect(planUpgradeSquad(camp([null, null], 10_000))).toEqual({
      ok: false,
      code: 'upgrade-squad-none',
    });
  });

  it('a gun at +5 beside the pistol is at the top', () => {
    const p = planUpgradeSquad(camp([gun('a', 3, 5), null], 10_000));
    expect(p).toEqual({ ok: false, code: 'upgrade-squad-top', max: 5 });
  });
});
