// ID-304 (design ID-303): the gun grades above Relic. Research gates, the drop roll (its own
// stream, only read once Legendary guns is researched), combines, power, affixes and salvage.
import { describe, expect, it, vi } from 'vitest';
import {
  affixCount,
  affixesFor,
  affixRange,
  gunSalvage,
  DROP_GUNS,
  isOwned,
  rollWeapon,
  statsOf,
  type OwnedWeapon,
} from './armoury.ts';
import { recruit } from './camp.ts';
import { GRADES, RARITIES, RARITY_ORDER, STASH_CAP, WEAPONS, type Rarity } from './data.ts';
import { TECH, TECH_IDS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import { bossHorde } from './hordeboss.ts';
import type { HordeState } from './hordetypes.ts';
import {
  combineGuns,
  combineSets,
  GRADE_STREAM,
  gradeOpen,
  salvageGun,
  squadDrop,
  squadGain,
  startSquadHorde,
  winStash,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { cleanTech, researchTech, techReady, techRefusal } from './techtree.ts';

// ID-342: the drop tests start thousands of clock hordes (the wave path was cheaper to start); the heavy ones
// run 8-13 s, over the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

const NOW = 1_700_000_000_000;
const BOTH: TechId[] = ['grade-legendary', 'grade-mythic'];
const LEG: TechId[] = ['grade-legendary'];

/** A horde-only game with two survivors, `next` the next new horde, `tech` researched. */
function squadGame(next: number, tech?: TechId[], stash: OwnedWeapon[] = []): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: next,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    armoury: stash,
    ...(tech ? { tech } : {}),
  };
}

/** Local horde `horde` from `seed`, won (no theme: a theme's gun is never graded). */
const won = (game: GameState, horde: number, seed: number): HordeState => ({
  ...startSquadHorde(game, seed, NOW, horde, true),
  outcome: 'won',
});

/** Every gun a win puts in the stash for the drop (the drop and its bonus guns). */
const gunsOf = (game: GameState, horde: number, seed: number): OwnedWeapon[] => {
  const d = squadDrop(game, won(game, horde, seed))!;
  return [d.weapon, ...d.bonus];
};

/** How many guns of each rarity `seeds` wins drop at local horde `horde` of `game`. */
function tally(game: GameState, horde: number, seeds: number): Record<Rarity, number> {
  const out = Object.fromEntries(RARITY_ORDER.map((r) => [r, 0])) as Record<Rarity, number>;
  for (let seed = 1; seed <= seeds; seed++)
    for (const w of gunsOf(game, horde, seed)) out[w.rarity]++;
  return out;
}
const total = (t: Record<Rarity, number>): number => RARITY_ORDER.reduce((a, r) => a + t[r], 0);

/** A game whose modes are open as far as `open` says. */
const opened = (open: 'normal' | 'nightmare' | 'hell', g: GameState): GameState => ({
  ...g,
  hordeNumber: open === 'normal' ? 1 : 51,
  ...(open === 'normal' ? {} : { modes: { nightmare: open === 'hell' ? 51 : 1 } }),
});

const gun = (
  uid: string,
  base: keyof typeof WEAPONS,
  rarity: Rarity,
  level?: number,
): OwnedWeapon => ({
  uid,
  base,
  rarity,
  affixes: [],
  ...(level ? { level } : {}),
});

describe('the numbers (design ID-303)', () => {
  it('gives each grade its power, affixes and salvage, and orders them after Relic', () => {
    expect(RARITIES.legendary).toEqual({ power: 1.8, affixes: 4, salvage: 250 });
    expect(RARITIES.mythic).toEqual({ power: 2.1, affixes: 5, salvage: 600 });
    expect(RARITY_ORDER.slice(-3)).toEqual(['relic', 'legendary', 'mythic']);
    expect(Object.keys(RARITIES.mythic).sort()).toEqual(['affixes', 'power', 'salvage']);
    expect(GRADES.legendary).toMatchObject({ chance: 0.005, from: 10 });
    expect(GRADES.mythic.chance).toBe(0.002);
  });

  it('a Legendary hits 20% harder than a Relic and a Mythic 40%, damage and a tool’s repair alike', () => {
    for (const base of DROP_GUNS) {
      const relic = statsOf({ ...gun('a', base, 'relic') }).damage;
      expect(statsOf(gun('a', base, 'legendary')).damage / relic).toBeCloseTo(1.8 / 1.5);
      expect(statsOf(gun('a', base, 'mythic')).damage / relic).toBeCloseTo(2.1 / 1.5);
    }
  });

  it('every gun carries 4 affixes at Legendary and 5 at Mythic; a blade fits 2 and a tool 3', () => {
    for (const base of DROP_GUNS) {
      expect(affixesFor(base).length).toBeGreaterThanOrEqual(5);
      expect(affixCount(base, 'legendary')).toBe(4);
      expect(affixCount(base, 'mythic')).toBe(5);
      for (const rarity of ['legendary', 'mythic'] as const) {
        const w = rollWeapon(createRng(7), 'a', base, rarity);
        expect(w.affixes).toHaveLength(affixCount(base, rarity));
        expect(new Set(w.affixes.map((a) => a.id)).size).toBe(w.affixes.length);
      }
    }
    // A Machine Pistol fits exactly five: a Mythic one carries every one.
    expect(affixesFor('machinepistol')).toHaveLength(5);
    expect(affixCount('knife', 'legendary')).toBe(2);
    expect(affixCount('knife', 'mythic')).toBe(2);
    expect(affixCount('toolkit', 'legendary')).toBe(3);
    expect(affixCount('toolkit', 'mythic')).toBe(3);
  });

  it('salvages for 250 and 600 plus half the upgrade steps, and under 3x the grade below', () => {
    expect(gunSalvage(gun('a', 'smg', 'legendary'))).toBe(250);
    expect(gunSalvage(gun('a', 'smg', 'mythic'))).toBe(600);
    expect(RARITIES.legendary.salvage).toBeLessThan(3 * RARITIES.relic.salvage);
    expect(RARITIES.mythic.salvage).toBeLessThan(3 * RARITIES.legendary.salvage);
    const g = {
      ...squadGame(1),
      armoury: [gun('a', 'smg', 'mythic'), { ...gun('b', 'smg', 'legendary'), step: 2 }],
    };
    const first = salvageGun(g, 'a');
    expect(first.ok && first.scrap).toBe(600);
    // Lv 1 at +2: 10 x 1 x 2 x 3 / 2 = 30 Scrap spent, half back.
    const second = salvageGun(g, 'b');
    expect(second.ok && second.scrap).toBe(250 + 15);
  });
});

describe('the research gates (ID-304)', () => {
  const rich = (g: GameState): GameState => ({ ...g, stock: { ...g.stock, scrap: 99_999 } });

  it('a Normal-only save can research neither node: the mode is locked, said before anything else', () => {
    const g = rich(squadGame(5));
    expect(techRefusal(g, 'grade-legendary')).toEqual({
      ok: false,
      code: 'tech-mode',
      mode: 'nightmare',
    });
    expect(techRefusal(g, 'grade-mythic')).toEqual({ ok: false, code: 'tech-mode', mode: 'hell' });
    for (const id of BOTH)
      expect(researchTech(g, id)).toMatchObject({ ok: false, code: 'tech-mode' });
    // Normal 49 is not enough: Horde 50 must be held.
    expect(techRefusal(rich(squadGame(50)), 'grade-legendary')).toMatchObject({
      code: 'tech-mode',
    });
  });

  it('Legendary opens with Nightmare; Mythic needs Hell, then Legendary guns, then the Scrap', () => {
    const night = rich(opened('nightmare', squadGame(1)));
    expect(techRefusal(night, 'grade-legendary')).toBeNull();
    // Hell is still locked: the mode comes first, whether or not Legendary is researched.
    expect(techRefusal(night, 'grade-mythic')).toEqual({
      ok: false,
      code: 'tech-mode',
      mode: 'hell',
    });
    const bought = researchTech(night, 'grade-legendary');
    if (!bought.ok) throw new Error(bought.code);
    expect(bought.cost).toBe(8000);
    expect(bought.game.stock.scrap).toBe(night.stock.scrap - 8000);
    expect(bought.game.tech).toEqual(LEG);
    expect(techRefusal(bought.game, 'grade-legendary')).toEqual({ ok: false, code: 'researched' });
    expect(techRefusal(bought.game, 'grade-mythic')).toMatchObject({
      code: 'tech-mode',
      mode: 'hell',
    });

    const hell = rich(opened('hell', squadGame(1)));
    expect(techRefusal(hell, 'grade-mythic')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'grade-legendary',
    });
    const withLeg = { ...hell, tech: LEG };
    expect(
      techRefusal({ ...withLeg, stock: { ...hell.stock, scrap: 19_999 } }, 'grade-mythic'),
    ).toEqual({
      ok: false,
      code: 'tech-scrap',
      need: 20_000,
    });
    const mythic = researchTech(withLeg, 'grade-mythic');
    expect(mythic.ok && mythic.game.tech).toEqual(BOTH);
    expect(mythic.ok && mythic.cost).toBe(20_000);
  });

  it('costs and places: Guns tier 1 and 2, 28,000 in all', () => {
    expect(TECH['grade-legendary']).toEqual({
      branch: 'grades',
      tier: 1,
      cost: 8000,
      needs: [],
      mode: 'nightmare',
    });
    expect(TECH['grade-mythic']).toEqual({
      branch: 'grades',
      tier: 2,
      cost: 20_000,
      needs: ['grade-legendary'],
      mode: 'hell',
    });
    // Appended after the grades' two ids: the Logistics nodes (ID-312: 5, ID-313: 6, ID-314: 9, ID-315: 8, ID-316: 1, ID-317: 1, ID-318: 1, ID-319: 1, ID-334: 1, ID-345: 2, ID-291: 9) come last, and later tickets' after.
    expect(TECH_IDS.slice(-46, -44)).toEqual(BOTH);
  });

  it('a mode-locked node never lights the top bar dot; an open one does', () => {
    const normal = rich(squadGame(5));
    expect(techReady({ ...normal, tech: undefined })).toBe(true); // the Upgrades tab's own nodes
    const everyUpgrade = TECH_IDS.filter((id) => TECH[id].branch !== 'grades');
    const spent = { ...normal, tech: everyUpgrade };
    expect(techReady(spent)).toBe(false);
    expect(techReady(opened('nightmare', spent))).toBe(true);
    expect(
      techReady({
        ...opened('nightmare', spent),
        tech: [...everyUpgrade, ...LEG],
        stock: spent.stock,
      }),
    ).toBe(false);
  });

  it('cleanTech (the one place a node is dropped for its mode): Legendary needs Nightmare, Mythic Hell and Legendary', () => {
    const normal = { hordeNumber: 5 };
    const night = { hordeNumber: 51 };
    const hell = { hordeNumber: 51, modes: { nightmare: 51 } };
    expect(cleanTech(BOTH, normal)).toEqual([]);
    expect(cleanTech(BOTH, night)).toEqual(LEG);
    expect(cleanTech(BOTH, hell)).toEqual(BOTH);
    expect(cleanTech(['grade-mythic'], hell)).toEqual([]);
    expect(cleanTech(['grade-mythic', 'grade-legendary', 'x', 7], hell)).toEqual(BOTH);
  });

  it('Mythic guns alone (a state the rules never make) gives no grade at all', () => {
    expect(gradeOpen({ tech: ['grade-mythic'] }, 'mythic')).toBe(false);
    expect(gradeOpen({ tech: ['grade-mythic'] }, 'legendary')).toBe(false);
    expect(gradeOpen({ tech: BOTH }, 'mythic')).toBe(true);
    expect(gradeOpen({}, 'legendary')).toBe(false);
    const g = squadGame(10, ['grade-mythic']);
    for (let seed = 1; seed <= 300; seed++) {
      for (const w of gunsOf(g, 10, seed))
        expect(RARITY_ORDER.indexOf(w.rarity)).toBeLessThanOrEqual(4);
    }
  });
});

describe('boss hordes (Mythic hangs on them)', () => {
  it('on Normal, bossHorde is true on every 10th horde and no other', () => {
    for (let n = 1; n <= 60; n++) {
      const h = startSquadHorde(squadGame(n), 1, NOW, n, true);
      expect(bossHorde(h), `Horde ${n}`).toBe(n % 10 === 0);
    }
  });
});

describe('the drop (ID-304)', () => {
  it('unresearched, a drop is the gun it always was, whatever else is researched', () => {
    const plain = squadGame(10);
    const other = squadGame(10, ['razor-wire', 'hand-loads']);
    for (let seed = 1; seed <= 300; seed++) {
      expect(gunsOf(other, 10, seed)).toEqual(gunsOf(plain, 10, seed));
      for (const w of gunsOf(plain, 10, seed))
        expect(RARITY_ORDER.indexOf(w.rarity)).toBeLessThanOrEqual(4);
    }
  });

  it('researched, a gun that misses is exactly the gun it was; a hit keeps its uid, base and level', () => {
    const plain = squadGame(10);
    const grades = squadGame(10, BOTH);
    let hits = 0;
    for (let seed = 1; seed <= 6000; seed++) {
      const before = gunsOf(plain, 10, seed);
      const after = gunsOf(grades, 10, seed);
      expect(after).toHaveLength(before.length);
      after.forEach((w, i) => {
        const was = before[i]!;
        if (w.rarity === was.rarity) return expect(w).toEqual(was);
        hits++;
        expect(['legendary', 'mythic']).toContain(w.rarity);
        expect(RARITY_ORDER.indexOf(w.rarity)).toBeGreaterThan(RARITY_ORDER.indexOf(was.rarity));
        expect(w).toMatchObject({ uid: was.uid, base: was.base, level: was.level });
        expect(w.affixes).toHaveLength(affixCount(w.base, w.rarity));
      });
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('Legendary comes at about 0.5% of gun drops, from effective Horde 10 and never under it', () => {
    const t = tally(squadGame(10, LEG), 10, 8000);
    const rate = t.legendary / total(t);
    expect(rate).toBeGreaterThan(0.003);
    expect(rate).toBeLessThan(0.0075);
    expect(t.mythic).toBe(0);
    for (const n of [1, 5, 9]) {
      const low = tally(squadGame(n, LEG), n, 3000);
      expect(low.legendary + low.mythic, `Horde ${n}`).toBe(0);
    }
  });

  it('effective Horde 10: Nightmare 1 (the strength of Normal 51) already drops Legendary', () => {
    const night: GameState = {
      ...squadGame(51, LEG),
      mode: 'nightmare',
      modes: { nightmare: 1 },
    };
    let found = 0;
    for (let seed = 1; seed <= 4000 && found === 0; seed++) {
      const h = won(night, 1, seed);
      expect(h.hordeNumber).toBe(51);
      found += gunsOf(night, 1, seed).filter((w) => w.rarity === 'legendary').length;
    }
    expect(found).toBeGreaterThan(0);
  });

  it('Mythic only on boss hordes, about 0.2% of gun drops there; none on a plain horde', () => {
    const boss = tally(squadGame(10, BOTH), 10, 30_000);
    const rate = boss.mythic / total(boss);
    expect(rate).toBeGreaterThan(0.0012);
    expect(rate).toBeLessThan(0.0032);
    // Legendary still comes on a boss horde, a little under its own 0.5% (Mythic hits take theirs).
    expect(boss.legendary / total(boss)).toBeGreaterThan(0.003);
    const plain = tally(squadGame(11, BOTH), 11, 8000);
    expect(plain.mythic).toBe(0);
    expect(plain.legendary).toBeGreaterThan(0);
    // ID-366: about 21 s locally on one worker; CI took over 60 s once hordes ran 150 s (limit >= 1.7 x 2 x local).
  }, 180_000);

  it('Mythic without a boss horde, or Legendary researched alone, never comes; researching Mythic changes no Legendary', () => {
    const legOnly = squadGame(10, LEG);
    const both = squadGame(10, BOTH);
    const plainLeg = squadGame(11, LEG);
    const plainBoth = squadGame(11, BOTH);
    for (let seed = 1; seed <= 6000; seed++) {
      const a = gunsOf(legOnly, 10, seed);
      const b = gunsOf(both, 10, seed);
      a.forEach((w, i) => {
        // Every Legendary of the Legendary-only game is a Legendary or a Mythic of the other one.
        if (w.rarity === 'legendary') expect(['legendary', 'mythic']).toContain(b[i]!.rarity);
        expect(w.rarity).not.toBe('mythic');
      });
      // Off a boss horde the two games drop the same guns.
      expect(gunsOf(plainBoth, 11, seed)).toEqual(gunsOf(plainLeg, 11, seed));
    }
    // ID-375: 38 to 44 s on CI, and 65 s once on a slow runner, over the file's 60 s.
  }, 180_000);

  it('the stream takes 6 draws before any affix roll, with 0, 1 or 2 bonus guns', () => {
    const g = squadGame(10, LEG);
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40_000 && seen.size < 3; seed++) {
      const d = squadDrop(g, won(g, 10, seed))!;
      if (d.weapon.rarity !== 'legendary' || d.bonus.some((w) => w.rarity === 'legendary'))
        continue;
      if (seen.has(d.bonus.length)) continue;
      seen.add(d.bonus.length);
      // The drop is place 0: draws 0 and 1, then all six, then its affixes from the same stream.
      const rng = createRng(won(g, 10, seed).seed ^ GRADE_STREAM);
      const draws = Array.from({ length: 6 }, () => rng());
      expect(draws[1]).toBeLessThan(GRADES.legendary.chance);
      const plain = squadDrop(squadGame(10), won(g, 10, seed))!.weapon;
      expect(d.weapon).toEqual(rollWeapon(rng, plain.uid, plain.base, 'legendary', plain.level));
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it('a gun the full stash throws away was rolled first, and is judged as the gun it became', () => {
    const full = Array.from({ length: STASH_CAP }, (_, i) => gun(`m${i}`, 'lmg', 'mythic', 99));
    const g = squadGame(10, LEG, full);
    let checked = 0;
    for (let seed = 1; seed <= 20_000 && checked < 3; seed++) {
      const d = squadDrop(g, won(g, 10, seed))!;
      const hit = [d.weapon, ...d.bonus].filter((w) => w.rarity === 'legendary');
      if (hit.length === 0) continue;
      checked++;
      // Every Mythic Lv 99 stash gun outclasses the drop, so every drop goes, the Legendary as itself.
      expect(d.thrown.filter((w) => w.rarity === 'legendary').map((w) => w.uid)).toEqual(
        hit.map((w) => w.uid),
      );
    }
    expect(checked).toBe(3);
  });

  it('the result reports the guns as they end up: upgrade is judged on the graded guns', () => {
    const g = squadGame(10, LEG);
    const gain = squadGain(g);
    let hit = 0;
    for (let seed = 1; seed <= 20_000 && hit < 3; seed++) {
      const d = squadDrop(g, won(g, 10, seed))!;
      expect(d.upgrade).toBe([d.weapon, ...d.bonus].some((w) => gain(w) > 0));
      if ([d.weapon, ...d.bonus].some((w) => w.rarity === 'legendary')) hit++;
    }
    expect(hit).toBe(3);
  });

  it('a replay with no upgrade to find (noUpgrades) is cleared by a Legendary hit that is one, and untouched by a miss', () => {
    // One survivor holding a maxed Lv 10 Relic Sniper: no gun a replay of Horde 10 can drop beats it.
    const held: OwnedWeapon = {
      uid: 'x1',
      base: 'sniper',
      rarity: 'relic',
      level: 10,
      affixes: affixesFor('sniper')
        .slice(0, 3)
        .map((id) => ({ id, value: affixRange(id, 'sniper').max })),
    };
    const base = squadGame(11, LEG);
    const [first] = base.roster;
    const g: GameState = {
      ...base,
      roster: [{ ...first!, loadout: { ...first!.loadout, primary: held } }],
      armoury: [],
    };
    const plain: GameState = { ...g, tech: undefined };
    const gain = squadGain(g);
    let hit = 0;
    let miss = 0;
    for (let seed = 1; seed <= 20_000 && (hit < 2 || miss < 2); seed++) {
      const d = squadDrop(g, won(g, 10, seed))!;
      const was = squadDrop(plain, won(plain, 10, seed))!;
      expect(was.noUpgrades, 'the setup: nothing to find without a grade').toBe(true);
      const graded = [d.weapon, ...d.bonus].some((w) => w.rarity === 'legendary');
      if (graded && [d.weapon, ...d.bonus].some((w) => gain(w) > 0)) {
        hit++;
        expect(d.upgrade).toBe(true);
        expect(d.noUpgrades).toBe(false);
        expect(d.farmFrom).toBeNull();
      } else if (!graded) {
        miss++;
        expect(d.noUpgrades).toBe(true);
        expect(d.farmFrom).toBe(was.farmFrom);
      }
    }
    expect(hit).toBeGreaterThanOrEqual(2);
    expect(miss).toBeGreaterThanOrEqual(2);
    // Scans seeds for rare hits: about 11 s on a CI runner, so it gets the 30 s budget (as ID-301).
  }, 30_000);

  it('winStash and the finish agree on a graded win (the stash holds the grade)', () => {
    const g = squadGame(10, LEG);
    for (let seed = 1; seed <= 20_000; seed++) {
      const d = squadDrop(g, won(g, 10, seed))!;
      if (d.weapon.rarity !== 'legendary') continue;
      const s = winStash(g, won(g, 10, seed));
      expect(s.guns.map((w) => w.rarity)).toContain('legendary');
      return;
    }
    throw new Error('no Legendary drop found');
  });
});

describe('combine past Relic (ID-304)', () => {
  const three = (rarity: Rarity, base: keyof typeof WEAPONS = 'machinepistol'): OwnedWeapon[] => [
    gun('h1', base, rarity),
    gun('h2', base, rarity),
    gun('h3', base, rarity),
  ];
  const uids = ['h1', 'h2', 'h3'];

  it('3 Relics make a Legendary once Legendary guns is researched, with 4 affixes', () => {
    const r = combineGuns(squadGame(9, LEG, three('relic')), uids);
    if (!r.ok) throw new Error(r.code);
    expect(r.weapon).toMatchObject({ base: 'machinepistol', rarity: 'legendary', uid: 'h1' });
    expect(r.weapon.affixes).toHaveLength(4);
    expect(r.game.armoury).toEqual([r.weapon]);
  });

  it('3 Legendaries make a Mythic once Mythic guns is researched; a Machine Pistol carries all 5 affixes', () => {
    const r = combineGuns(squadGame(9, BOTH, three('legendary')), uids);
    if (!r.ok) throw new Error(r.code);
    expect(r.weapon.rarity).toBe('mythic');
    expect(r.weapon.affixes.map((a) => a.id).sort()).toEqual(
      [...affixesFor('machinepistol')].sort(),
    );
  });

  it('keeps the highest level and the step of the gun that brings it', () => {
    const stash = [
      { ...gun('h1', 'smg', 'relic', 5), step: 2 },
      { ...gun('h2', 'smg', 'relic', 3), step: 5 },
      gun('h3', 'smg', 'relic', 5),
    ];
    const r = combineGuns(squadGame(9, LEG, stash), uids);
    if (!r.ok) throw new Error(r.code);
    expect(r.weapon).toMatchObject({ rarity: 'legendary', level: 5, step: 2 });
  });

  it('refuses a grade whose node is not researched (combine-grade, naming the grade), and a Mythic set (combine-top)', () => {
    expect(combineGuns(squadGame(9, undefined, three('relic')), uids)).toEqual({
      ok: false,
      code: 'combine-grade',
      grade: 'legendary',
    });
    // Mythic guns alone is not enough to combine Relics, and Legendary alone not for Legendaries.
    expect(combineGuns(squadGame(9, LEG, three('legendary')), uids)).toEqual({
      ok: false,
      code: 'combine-grade',
      grade: 'mythic',
    });
    expect(combineGuns(squadGame(9, BOTH, three('mythic')), uids)).toEqual({
      ok: false,
      code: 'combine-top',
    });
    // A Mythic set is the best there is, node or not.
    expect(combineGuns(squadGame(9, undefined, three('mythic')), uids)).toEqual({
      ok: false,
      code: 'combine-top',
    });
  });

  it('the refusal order stays: count, kind and rarity are said before a missing node', () => {
    const mixed = [
      gun('h1', 'smg', 'relic'),
      gun('h2', 'smg', 'relic'),
      gun('h3', 'smg', 'legendary'),
    ];
    expect(combineGuns(squadGame(9, undefined, mixed), uids)).toEqual({
      ok: false,
      code: 'combine-rarity',
    });
    const kinds = [
      gun('h1', 'smg', 'relic'),
      gun('h2', 'smg', 'relic'),
      gun('h3', 'rifle', 'relic'),
    ];
    expect(combineGuns(squadGame(9, undefined, kinds), uids)).toEqual({
      ok: false,
      code: 'combine-kind',
    });
  });

  it('combineSets offers the grade only once it is researched', () => {
    const stash = [
      ...three('relic'),
      ...three('legendary', 'smg'),
      ...three('mythic', 'rifle'),
    ].map((w, i) => ({
      ...w,
      uid: `u${i}`,
    }));
    const nextOf = (tech: TechId[] | undefined, rarity: Rarity): Rarity | null | undefined =>
      combineSets(squadGame(9, tech, stash)).find((s) => s.rarity === rarity)?.next;
    expect([
      nextOf(undefined, 'relic'),
      nextOf(undefined, 'legendary'),
      nextOf(undefined, 'mythic'),
    ]).toEqual([null, null, null]);
    expect([nextOf(LEG, 'relic'), nextOf(LEG, 'legendary')]).toEqual(['legendary', null]);
    expect([nextOf(BOTH, 'relic'), nextOf(BOTH, 'legendary'), nextOf(BOTH, 'mythic')]).toEqual([
      'legendary',
      'mythic',
      null,
    ]);
  });

  it('a combined grade gun is a real gun: owned, and salvage pays its grade', () => {
    const r = combineGuns(squadGame(9, LEG, three('relic')), uids);
    if (!r.ok) throw new Error(r.code);
    expect(isOwned(r.weapon)).toBe(true);
    expect(gunSalvage(r.weapon)).toBe(250);
  });
});
