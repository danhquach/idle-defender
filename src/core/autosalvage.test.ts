// ID-318 (design "Research Center: Logistics", Tools): Auto Salvage. Guns of the chosen rarity or
// lower that ARRIVE (a win's drop and bonus guns, a patrol report's guns) turn into Scrap and never
// enter the stash; never an upgrade for a squad survivor, a theme's first-clear gun, a gun already
// owned or anything above Military. The rolls are made first, so no draw, uid or bad-luck count moves.
import { describe, expect, it } from 'vitest';
import { rollWeapon, type OwnedWeapon } from './armoury.ts';
import { asAutoSalvage, autoSalvageOf, setAutoSalvage, splitSalvage } from './autosalvage.ts';
import { recruit } from './camp.ts';
import { AUTO_SALVAGE, RARITIES, STASH_CAP, type AutoSalvage, type Rarity } from './data.ts';
import { TECH, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import {
  dropGuns,
  finishSquadHorde,
  salvageOf,
  squadDrop,
  squadGain,
  squadResult,
  squadScrap,
  startSquadHorde,
  winStash,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { patrolReport, sendMapPatrol, takeReport, withMap } from './scout.ts';
import { xpForLevel } from './stats.ts';
import { withTheme } from './balance/shared.ts';

const NODE: TechId = 'auto-salvage';
const NOW = 1_700_000_000_000;

const gun = (uid: string, rarity: Rarity, level = 1, step = 0): OwnedWeapon => ({
  uid,
  base: 'smg',
  rarity,
  affixes: [],
  level,
  ...(step ? { step } : {}),
});

/** A survivor holding a strong gun, so the low-grade guns a horde drops are no upgrade for them. */
const veteran = (no: number): RosterDefender => ({
  ...recruit(no),
  xp: xpForLevel(30),
  loadout: {
    primary: rollWeapon(createRng(no), `v${no}`, 'rifle', 'relic', 40),
    secondary: null,
    item: null,
  },
});

/** A horde-only camp at Normal Horde `horde`, the node researched and `setting` chosen. */
function camp(
  squad: RosterDefender[],
  setting: AutoSalvage | null,
  extra: Partial<GameState> = {},
  horde = 20,
): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: horde,
    roster: squad,
    camp: { ...g.camp, recruits: squad.length },
    tech: [NODE],
    ...(setting ? { autoSalvage: setting } : {}),
    ...extra,
  };
}

const strong = (setting: AutoSalvage | null, extra: Partial<GameState> = {}) =>
  camp([1, 2, 3, 4].map(veteran), setting, extra);

const won = (game: GameState, seed: number, horde = game.hordeNumber) => ({
  ...startSquadHorde(game, seed, NOW, horde),
  outcome: 'won' as const,
});

/** The seeds 1..400 whose drop (with the setting on) salvaged something. */
const salvagingSeeds = (setting: AutoSalvage, game = strong(setting)): number[] =>
  Array.from({ length: 400 }, (_, i) => i + 1).filter(
    (s) => squadDrop(game, won(game, s))?.salvaged !== undefined,
  );

describe('the node (ID-318)', () => {
  it('is Tools slot 4: 800 Scrap, nothing needed, appended last', () => {
    expect(TECH[NODE]).toEqual({ branch: 'tools', tier: 4, cost: 800, needs: [] });
    expect(TECH_TABS.logistics.at(-1)).toBe('tools');
    // (ID-319 appends the Auto Best Gun tool after it.)
    expect(TECH_IDS.at(-14)).toBe(NODE);
  });
});

describe('the setting (ID-318)', () => {
  it('has exactly three values above Off, Rusty, Common and Military; anything else is none', () => {
    expect(AUTO_SALVAGE).toEqual(['rusty', 'common', 'military']);
    for (const s of AUTO_SALVAGE) expect(asAutoSalvage(s)).toBe(s);
    for (const bad of [
      'prototype',
      'relic',
      'Rusty',
      'rusty ',
      'off',
      '',
      1,
      null,
      undefined,
      {},
      ['rusty'],
    ]) {
      expect(asAutoSalvage(bad)).toBeNull();
    }
  });

  it('reads as Off without the node, whatever the game holds', () => {
    expect(autoSalvageOf({ tech: [], autoSalvage: 'military' })).toBeNull();
    expect(autoSalvageOf({ autoSalvage: 'military' })).toBeNull();
    expect(autoSalvageOf({ tech: [NODE], autoSalvage: 'military' })).toBe('military');
    expect(autoSalvageOf({ tech: [NODE] })).toBeNull();
  });

  it('is changed by setAutoSalvage: refused before the node, Off writes no field, and nothing owned is swept', () => {
    const stash = [gun('h1', 'rusty'), gun('h2', 'common')];
    const locked = { ...strong(null, { armoury: stash }), tech: [] };
    expect(setAutoSalvage(locked, 'rusty')).toEqual({ ok: false, code: 'kit-locked' });
    const g = strong(null, { armoury: stash, stock: { ...newGame('horde').stock, scrap: 7 } });
    const on = setAutoSalvage(g, 'military');
    expect(on.ok && on.game.autoSalvage).toBe('military');
    // Changing it sweeps nothing: the stash and the Scrap are as they were.
    expect(on.ok && on.game.armoury).toEqual(stash);
    expect(on.ok && on.game.stock.scrap).toBe(7);
    const off = setAutoSalvage((on as { game: GameState }).game, 'off');
    expect(off.ok && 'autoSalvage' in off.game).toBe(false);
    const bad = setAutoSalvage((on as { game: GameState }).game, 'prototype');
    expect(bad.ok && 'autoSalvage' in bad.game).toBe(false);
  });
});

describe('splitSalvage (ID-318), the one filter', () => {
  const never = () => 0;
  const gain = (w: OwnedWeapon) => (w.uid.startsWith('up') ? 5 : 0);
  const arrivals = [
    gun('a1', 'rusty'),
    gun('a2', 'common'),
    gun('a3', 'military'),
    gun('a4', 'prototype'),
    gun('a5', 'relic'),
    gun('a6', 'legendary'),
    gun('a7', 'mythic'),
  ];

  it.each([
    ['rusty', ['a1']],
    ['common', ['a1', 'a2']],
    ['military', ['a1', 'a2', 'a3']],
  ] as const)(
    '%s salvages that grade and lower, never anything above Military',
    (setting, uids) => {
      const r = splitSalvage({ tech: [NODE], autoSalvage: setting }, arrivals, never);
      expect(r.salvaged.map((w) => w.uid)).toEqual(uids);
      expect([...r.kept, ...r.salvaged].map((w) => w.uid).sort()).toEqual(
        arrivals.map((w) => w.uid).sort(),
      );
      expect(r.kept.map((w) => w.uid)).toEqual(
        arrivals.map((w) => w.uid).filter((u) => !uids.includes(u as never)),
      );
    },
  );

  it('keeps a gun that is an upgrade for a squad survivor, whatever its grade', () => {
    const list = [gun('up1', 'rusty'), gun('x', 'rusty'), gun('up2', 'military')];
    const r = splitSalvage({ tech: [NODE], autoSalvage: 'military' }, list, gain);
    expect(r.salvaged.map((w) => w.uid)).toEqual(['x']);
    expect(r.kept.map((w) => w.uid)).toEqual(['up1', 'up2']);
  });

  it('salvages nothing when off or without the node', () => {
    expect(splitSalvage({ tech: [NODE] }, arrivals, never).salvaged).toEqual([]);
    expect(splitSalvage({ tech: [], autoSalvage: 'military' }, arrivals, never).salvaged).toEqual(
      [],
    );
  });

  it('keeps a blade or a tool, whatever its grade, and still salvages the guns beside them', () => {
    const knife: OwnedWeapon = { ...gun('k1', 'rusty'), base: 'knife' };
    const list = [knife, gun('g1', 'rusty')];
    const r = splitSalvage({ tech: [NODE], autoSalvage: 'military' }, list, never);
    expect(r.kept.map((w) => w.uid)).toEqual(['k1']);
    expect(r.salvaged.map((w) => w.uid)).toEqual(['g1']);
  });

  it('salvages a gun that is an upgrade only for a benched survivor: only the squad is read', () => {
    const squad = [1, 2].map(veteran);
    const bench = [11, 12].map((n) => recruit(n));
    const g = camp(squad, 'military', { reserve: bench });
    const w = gun('b1', 'common');
    expect(squadGain(g)(w)).toBeLessThanOrEqual(0);
    // It would be a step up for the bench (that is what makes the case), yet it goes.
    expect(squadGain({ roster: bench })(w)).toBeGreaterThan(0);
    const r = splitSalvage(g, [w], squadGain(g));
    expect(r.salvaged.map((x) => x.uid)).toEqual(['b1']);
    expect(r.kept).toEqual([]);
  });
});

describe('a win (ID-318)', () => {
  it('each setting salvages exactly the drop and bonus guns of its grade or lower that are no upgrade', () => {
    for (const setting of AUTO_SALVAGE) {
      const g = strong(setting);
      const seeds = salvagingSeeds(setting, g);
      expect(seeds.length, setting).toBeGreaterThan(0);
      const top = ['rusty', 'common', 'military'].indexOf(setting);
      const gain = squadGain(g);
      for (const s of seeds.slice(0, 40)) {
        const h = won(g, s);
        const drop = squadDrop(g, h)!;
        for (const w of drop.salvaged!) {
          expect(['rusty', 'common', 'military'].indexOf(w.rarity)).toBeLessThanOrEqual(top);
          expect(w.rarity).not.toBe('prototype');
          expect(gain(w)).toBeLessThanOrEqual(0);
        }
        // What it kept is what the stash receives; the salvaged are not in it.
        const next = finishSquadHorde(g, h);
        for (const w of drop.salvaged!) expect(next.armoury.map((x) => x.uid)).not.toContain(w.uid);
        for (const w of dropGuns(drop)) expect(next.armoury.map((x) => x.uid)).toContain(w.uid);
      }
    }
  });

  it('salvages a bonus gun on its own: the drop is kept, the bonus gun is paid as Scrap', () => {
    const g = strong('military');
    let found = 0;
    for (const s of salvagingSeeds('military', g)) {
      const drop = squadDrop(g, won(g, s))!;
      const uids = drop.salvaged!.map((w) => w.uid);
      if (!drop.bonus.some((b) => uids.includes(b.uid)) || uids.includes(drop.weapon.uid)) continue;
      found += 1;
      const next = finishSquadHorde(g, won(g, s));
      expect(next.armoury.map((x) => x.uid)).toContain(drop.weapon.uid);
      for (const b of drop.bonus.filter((x) => uids.includes(x.uid)))
        expect(next.armoury.map((x) => x.uid)).not.toContain(b.uid);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('rolls exactly as with the setting off: same guns, uids, kind, bad-luck count, blueprint and joiners; only the stash and the Scrap differ', () => {
    const on = strong('military');
    const off = strong(null);
    let compared = 0;
    for (let s = 1; s <= 120; s++) {
      const a = squadDrop(off, won(off, s))!;
      const b = squadDrop(on, won(on, s))!;
      const { salvaged } = b;
      // The same drop but for what the stash threw away and what the setting took.
      const bare = (d: typeof a): Partial<typeof a> => {
        const c: Partial<typeof a> = { ...d };
        delete c.thrown;
        delete c.salvaged;
        return c;
      };
      expect(bare(b), String(s)).toEqual(bare(a));
      const nextOff = finishSquadHorde(off, won(off, s));
      const nextOn = finishSquadHorde(on, won(on, s));
      expect(nextOn.farm).toEqual(nextOff.farm);
      expect(nextOn.camp).toEqual(nextOff.camp);
      expect(nextOn.craft).toEqual(nextOff.craft);
      expect(nextOn.joining).toEqual(nextOff.joining);
      expect(nextOn.themes).toEqual(nextOff.themes);
      // The stash holds the same guns less the salvaged; the Scrap is more by what they pay.
      const gone = new Set((salvaged ?? []).map((w) => w.uid));
      expect(nextOn.armoury.map((w) => w.uid)).toEqual(
        nextOff.armoury.map((w) => w.uid).filter((u) => !gone.has(u)),
      );
      expect(nextOn.stock.scrap - nextOff.stock.scrap).toBe(salvageOf(salvaged ?? []));
      if (salvaged) compared += 1;
    }
    expect(compared).toBeGreaterThan(5);
  });

  it('an unresearched game, and one with the setting off, are byte for byte what they were', () => {
    const base = strong(null);
    const locked = { ...strong('military'), tech: [] as TechId[] };
    for (let s = 1; s <= 60; s++) {
      const h = won(base, s);
      const bare = { ...base, tech: [] as TechId[] };
      // The setting field itself stays in the game (the save reader drops it), but nothing it does is read.
      const kept = finishSquadHorde(locked, won(locked, s));
      delete kept.autoSalvage;
      expect(kept).toEqual(finishSquadHorde(bare, won(bare, s)));
      expect(finishSquadHorde(base, h).armoury).toEqual(
        finishSquadHorde(bare, won(bare, s)).armoury,
      );
      expect(squadDrop(base, h)).not.toHaveProperty('salvaged');
    }
  });

  it('never salvages a gun that is an upgrade: a weak squad keeps every gun that beats theirs', () => {
    const weak = camp([recruit(1), recruit(2)], 'military');
    const gain = squadGain(weak);
    let any = 0;
    for (let s = 1; s <= 200; s++) {
      const drop = squadDrop(weak, won(weak, s, 12))!;
      for (const w of drop.salvaged ?? []) expect(gain(w)).toBeLessThanOrEqual(0);
      for (const w of dropGuns(drop)) any += gain(w) > 0 ? 1 : 0;
    }
    expect(any).toBeGreaterThan(0);
  });

  it('never salvages a theme’s first-clear gun, even at Rusty and Common and Military', () => {
    const g0 = withTheme(
      camp([1, 2, 3, 4].map(veteran), 'military', {}, 15),
      'normal',
      15,
      'crawl',
    );
    for (let s = 1; s <= 30; s++) {
      const h = won(g0, s, 15);
      const plan = winStash(g0, h);
      expect(plan.theme).not.toBeNull();
      expect(plan.guns.map((w) => w.uid)).toContain('t3');
      expect(plan.salvaged.map((w) => w.uid)).not.toContain('t3');
      expect(finishSquadHorde(g0, h).armoury.map((w) => w.uid)).toContain('t3');
    }
  });

  it('a gun already owned is never touched: the stash keeps its low-grade guns and the setting sweeps none', () => {
    const owned = [gun('h1', 'rusty'), gun('h2', 'common'), gun('h3', 'military')];
    const g = strong('military', { armoury: owned });
    for (let s = 1; s <= 20; s++) {
      const next = finishSquadHorde(g, won(g, s));
      for (const w of owned) expect(next.armoury).toContain(w);
    }
  });

  it('a full stash pays once: a kept gun pushes out the weakest, salvaged as ever, and an auto-salvaged gun is never paid again', () => {
    const full = Array.from({ length: STASH_CAP }, (_, i) => gun(`h${i + 1}`, 'rusty'));
    const g = strong('common', { armoury: full });
    let checked = 0;
    for (let s = 1; s <= 200 && checked < 15; s++) {
      const h = won(g, s);
      const plan = winStash(g, h);
      if (plan.salvaged.length === 0) continue;
      checked += 1;
      const next = finishSquadHorde(g, h);
      expect(next.armoury.length).toBeLessThanOrEqual(STASH_CAP);
      // No gun is in both lists: a gun is paid once.
      const both = plan.thrown.filter((w) => plan.salvaged.includes(w));
      expect(both).toEqual([]);
      expect(squadScrap(g, h).total).toBe(next.stock.scrap - g.stock.scrap);
      expect(squadScrap(g, h).salvage).toBe(salvageOf(plan.thrown) + salvageOf(plan.salvaged));
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('the result screen and the finish agree: the same salvaged guns and the same Scrap (one filter)', () => {
    const g = strong('military');
    const seeds = salvagingSeeds('military', g).slice(0, 25);
    for (const s of seeds) {
      const h = won(g, s);
      const r = squadResult(g, h);
      const next = finishSquadHorde(g, h);
      expect(r.drop!.salvaged).toEqual(winStash(g, h).salvaged);
      expect(r.next).toEqual(next);
      expect(r.scrap.total).toBe(next.stock.scrap - g.stock.scrap);
      expect(r.scrap.salvage).toBeGreaterThanOrEqual(salvageOf(r.drop!.salvaged!));
      // Each pays its rarity's salvage, so the Scrap line's salvage part has it.
      expect(salvageOf(r.drop!.salvaged!)).toBe(
        r.drop!.salvaged!.reduce((t, w) => t + RARITIES[w.rarity].salvage, 0),
      );
    }
  });
});

describe('a patrol report (ID-318)', () => {
  const MIN = 60_000;
  const patrolled = (setting: AutoSalvage | null, seed: number): GameState => {
    const squad = [1, 2].map(veteran);
    const bench = [11, 12, 13, 14].map((n) => ({ ...recruit(n) }));
    const base = camp(squad, setting, { reserve: bench }, 20);
    const g0 = withMap({ ...base, camp: { ...base.camp, recruits: 6 } }, 7);
    const map = g0.map!;
    const areas = [{ kind: 'police' as const, danger: 'safe' as const }, ...map.areas.slice(1)];
    const r = sendMapPatrol(
      { ...g0, map: { ...map, areas } },
      'police',
      bench.map((d) => d.id),
      seed,
      NOW,
    );
    if (!r.ok) throw new Error(r.code);
    return r.game;
  };

  it('salvages the guns a report brings, and rolls them exactly as with the setting off', () => {
    let salvagedSome = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const off = patrolled(null, seed);
      const on = patrolled('military', seed);
      const a = patrolReport(off, off.map!.patrols[0]!);
      const b = patrolReport(on, on.map!.patrols[0]!);
      // Every gun that was found is either kept or auto-salvaged, in roll order.
      const all = [...b.weapons, ...(b.salvaged ?? [])].map((w) => w.uid).sort();
      expect(all).toEqual(a.weapons.map((w) => w.uid).sort());
      expect(b.members).toEqual(a.members);
      expect(b.blueprints).toEqual(a.blueprints);
      expect(b.scrap).toBe(a.scrap);
      expect(b.medicine).toBe(a.medicine);
      expect(a).not.toHaveProperty('salvaged');
      const gain = squadGain(on);
      for (const w of b.salvaged ?? []) {
        expect(gain(w)).toBeLessThanOrEqual(0);
        expect(['rusty', 'common', 'military']).toContain(w.rarity);
      }
      expect(b.salvage).toBe(salvageOf(b.thrown) + salvageOf(b.salvaged ?? []));
      if (b.salvaged) {
        salvagedSome += 1;
        // Taking the report pays them and puts the rest in the stash: the report's own numbers.
        const t = takeReport(on, 'police', NOW + 200 * MIN);
        expect(t.ok).toBe(true);
        if (t.ok) {
          expect(t.game.stock.scrap - on.stock.scrap).toBe(b.scrap + b.salvage);
          for (const w of b.salvaged) expect(t.game.armoury.map((x) => x.uid)).not.toContain(w.uid);
          for (const w of b.weapons) expect(t.game.armoury.map((x) => x.uid)).toContain(w.uid);
        }
      }
    }
    expect(salvagedSome).toBeGreaterThan(0);
  });
});
