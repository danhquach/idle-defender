// ID-067: every horde-only win drops a gun, seeded from the horde's seed and banded by horde
// number; the stash holds STASH_CAP and throws the weakest away; a survivor's gun is picked
// from the stash between hordes, the old one going back.
import { describe, expect, it } from 'vitest';
import {
  DROP_GUNS,
  dropRarity,
  gunPower,
  rollSquadGun,
  rollUpgrade,
  rollWeapon,
  squadDropWeights,
  isOwned,
  type Held,
  type OwnedWeapon,
} from './armoury.ts';
import { ratedDps, maxHpOf, xpForLevel } from './stats.ts';
import { recruit } from './camp.ts';
import {
  DEFENDER_HP,
  PISTOL_DROP_FLOOR,
  POWER,
  BASE_RARITY_ORDER,
  RARITY_ORDER,
  SQUAD_CAP,
  SQUAD_DROP,
  STASH_CAP,
  WEAPONS,
  type JobId,
  type BaseRarity,
  type Rarity,
} from './data.ts';
import { newGame, type GameState } from './game.ts';
import { tick } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import {
  bestGuns,
  campOf,
  equipGun,
  finishSquadHorde,
  powerOf,
  squadDrop,
  squadResult,
  squadOf,
  squadSpec,
  startSquadHorde,
  type SquadDrop,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { answerOffer } from './sim.ts';

const NOW = 1_700_000_000_000;

/** A horde-only game with `n` survivors at Horde `horde` and `stash` in the stash. */
function squadGame(n: number, horde = 1, stash: OwnedWeapon[] = []): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: horde,
    roster: Array.from({ length: n }, (_, i) => recruit(i + 1)),
    camp: { ...g.camp, recruits: n },
    armoury: stash,
  };
}

/** Horde `game.hordeNumber` from `seed`, forced to `outcome`. */
const ended = (game: GameState, outcome: 'won' | 'lost', seed = 1): HordeState => ({
  ...startSquadHorde(game, seed, NOW),
  outcome,
});

/** A `rarity` `base` gun with no affixes rolled, uid `uid`. */
const gun = (uid: string, base: keyof typeof WEAPONS, rarity: Rarity): OwnedWeapon => ({
  uid,
  base,
  rarity,
  affixes: [],
});

/** A held weapon's uid, or the free weapon's id. */
const idOf = (h: Held): string => (isOwned(h) ? h.uid : h);

/** `n` Common SMGs, uids c1…cn, as a stash. */
const smgs = (n: number): OwnedWeapon[] =>
  Array.from({ length: n }, (_, i) => gun(`c${i + 1}`, 'smg', 'common'));

/**
 * The rarities horde `n` dropped over `seeds` replay wins: a replay rolls the band itself,
 * less half its top share (ID-098); a first clear moves it up one rarity (farm.test.ts).
 */
/** The rarities Horde `n` drops over 400 seeds; `noPistols` leaves out dropped Pistols (ID-135). */
function rarities(n: number, noPistols = false): Set<Rarity> {
  const g = squadGame(1, n + 1);
  const seen = new Set<Rarity>();
  for (let seed = 1; seed <= 400; seed++) {
    const w = squadDrop(g, { ...startSquadHorde(g, seed, NOW, n), outcome: 'won' })!.weapon;
    if (!noPistols || w.base !== 'pistol') seen.add(w.rarity);
  }
  return seen;
}

describe('the drop table by horde band (ID-067)', () => {
  it('Hordes 1–3 drop only the two lowest tiers', () => {
    for (const n of [1, 2, 3]) {
      expect(squadDropWeights(n)).toEqual(SQUAD_DROP[0]!.rarity);
      // A dropped Pistol is at least Military (ID-135); every other gun is Rusty or Common.
      expect([...rarities(n, true)].sort()).toEqual(['common', 'rusty']);
    }
  });

  it('better tiers come from later hordes: Military from 4, Relic from 7, Rusty gone at 10', () => {
    expect(rarities(4).has('military')).toBe(true);
    expect(rarities(4).has('relic')).toBe(false);
    expect(rarities(7).has('relic')).toBe(true);
    expect(rarities(10).has('rusty')).toBe(false);
    expect(squadDropWeights(50)).toEqual(SQUAD_DROP.at(-1)!.rarity);
  });

  it('every band only ever adds weight at the top: the best tier on offer never falls', () => {
    const best = (w: Record<BaseRarity, number>) =>
      BASE_RARITY_ORDER.findLastIndex((r) => w[r] > 0);
    for (let i = 1; i < SQUAD_DROP.length; i++) {
      expect(SQUAD_DROP[i]!.from).toBeGreaterThan(SQUAD_DROP[i - 1]!.from);
      expect(best(SQUAD_DROP[i]!.rarity)).toBeGreaterThanOrEqual(best(SQUAD_DROP[i - 1]!.rarity));
    }
  });

  it('drops guns only, every gun in reach, duplicates allowed; uid from the horde number', () => {
    const g = squadGame(1, 5);
    const bases = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const { weapon } = squadDrop(g, ended(g, 'won', seed))!;
      expect(weapon.uid).toBe('h5');
      bases.add(weapon.base);
    }
    expect([...bases].sort()).toEqual([...DROP_GUNS].sort());
    expect(DROP_GUNS).not.toContain('knife');
    expect(DROP_GUNS).not.toContain('toolkit');
    // ID-135: every gun drops, the sidearms and the Pistol included.
    for (const g of ['pistol', 'handcannon', 'machinepistol', 'assault', 'cartridge']) {
      expect(DROP_GUNS).toContain(g);
    }
  });

  it('a dropped Pistol is never below Military (ID-135); other guns keep their rolled rarity', () => {
    const below = (r: Rarity) => RARITY_ORDER.indexOf(r) < RARITY_ORDER.indexOf(PISTOL_DROP_FLOOR);
    expect(dropRarity('pistol', 'rusty')).toBe(PISTOL_DROP_FLOOR);
    expect(dropRarity('pistol', 'common')).toBe(PISTOL_DROP_FLOOR);
    expect(dropRarity('pistol', 'relic')).toBe('relic');
    expect(dropRarity('smg', 'rusty')).toBe('rusty');
    // Every drop path: a band of only Rusty and Common still drops Pistols at Military.
    const low = squadDropWeights(1);
    let pistols = 0;
    let rusty = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const w = rollSquadGun(createRng(seed), 'h1', low, 1);
      if (w.base === 'pistol') {
        pistols++;
        expect(below(w.rarity), w.rarity).toBe(false);
      } else if (w.rarity === 'rusty') rusty++;
    }
    expect(pistols).toBeGreaterThan(0);
    expect(rusty).toBeGreaterThan(0);
    // A guaranteed upgrade over a weak gun can be a Pistol, never a low one.
    for (let seed = 1; seed <= 200; seed++) {
      const up = rollUpgrade(createRng(seed), 'g1', low, 1, 1, 'rusty');
      if (up?.base === 'pistol') expect(below(up.rarity)).toBe(false);
    }
  });

  it('refuses a horde number no band covers', () => {
    expect(() => squadDropWeights(0)).toThrow(RangeError);
    expect(() => squadDropWeights(1.5)).toThrow(RangeError);
  });
});

describe('seeded from the horde seed (ID-067)', () => {
  it('the same seed drops the same gun, however the fight went', () => {
    const g = squadGame(2, 6);
    const early = ended(g, 'won', 99);
    const later = { ...early, time: 300, rng: { s: 12345 } };
    expect(squadDrop(g, later)).toEqual(squadDrop(g, early));
    // Other seeds drop other guns.
    const others = [100, 101, 102, 103, 104].map((seed) => squadDrop(g, ended(g, 'won', seed)));
    expect(others.some((d) => JSON.stringify(d) !== JSON.stringify(squadDrop(g, early)))).toBe(
      true,
    );
  });

  /**
   * Horde 1's squad: one survivor with a levelled Military Rifle, so the fight is won on the clock (ID-342:
   * a lone survivor with a pistol loses it).
   */
  function lone(): GameState {
    const g = squadGame(1);
    return {
      ...g,
      roster: [
        {
          ...g.roster[0]!,
          xp: xpForLevel(10),
          loadout: {
            primary: rollWeapon(createRng(1), 'h1', 'rifle', 'military', 10),
            secondary: null,
            item: null,
          },
        },
      ],
    };
  }

  /** Horde 1 played out as the game loop does at `speed` (ID-062's test, horde-only). */
  function play(speed: number): HordeState {
    let s = startSquadHorde(lone(), 7, NOW);
    for (let frames = 0; s.outcome === 'fighting'; frames++) {
      s = s.offer || s.replace ? answerOffer(s) : tick(s, (1 / 20) * speed);
      if (frames > 100_000) throw new Error('never ended');
    }
    return s;
  }

  it('a replay drops the same weapon at 1×, 3× and 5×', () => {
    const [one, three, five] = [1, 3, 5].map(play);
    expect(one!.outcome).toBe('won');
    const g = lone();
    const drop = squadDrop(g, one!);
    expect(drop).not.toBeNull();
    for (const run of [three!, five!]) {
      expect({ ...run, acc: 0 }).toEqual({ ...one!, acc: 0 });
      expect(squadDrop(g, run)).toEqual(drop);
      expect(finishSquadHorde(g, run).armoury).toEqual(finishSquadHorde(g, one!).armoury);
    }
  });
});

describe('a win, a loss and the stash (ID-067)', () => {
  it('a win’s drop, then its bonus guns, go into the stash', () => {
    const g = squadGame(2, 3);
    const won = ended(g, 'won');
    const next = finishSquadHorde(g, won);
    const drop = squadDrop(g, won)!;
    expect(next.armoury).toEqual([drop.weapon, ...drop.bonus]);
    expect(squadResult(g, won).drop).toMatchObject({
      weapon: next.armoury[0],
      thrown: [],
      kind: 'first',
    });
  });

  it('nothing drops after a loss', () => {
    const g = squadGame(2, 3, smgs(2));
    const lost = ended(g, 'lost');
    expect(squadDrop(g, lost)).toBeNull();
    expect(squadResult(g, lost).drop).toBeNull();
    expect(finishSquadHorde(g, lost).armoury).toBe(g.armoury);
  });

  it('at the cap the weakest stash weapon is thrown away for a stronger drop', () => {
    const stash = [...smgs(STASH_CAP - 1), gun('p1', 'pistol', 'rusty')];
    const g = squadGame(1, 9, stash);
    let seed = 1;
    // Find a seed whose drop beats a Rusty Pistol, with no bonus gun.
    const fits = (d: SquadDrop): boolean =>
      d.bonus.length === 0 && gunPower(d.weapon) > gunPower(stash.at(-1)!);
    while (!fits(squadDrop(g, ended(g, 'won', seed))!)) seed++;
    const won = ended(g, 'won', seed);
    const { weapon, thrown } = squadDrop(g, won)!;
    expect(thrown).toEqual([stash.at(-1)]);
    const next = finishSquadHorde(g, won);
    expect(next.armoury).toHaveLength(STASH_CAP);
    expect(next.armoury.map((w) => w.uid)).not.toContain('p1');
    expect(next.armoury.at(-1)).toEqual(weapon);
  });

  it('at the cap a drop weaker than everything is the one thrown away', () => {
    // Relic Pump Shotguns: nothing Horde 2 drops beats them.
    const stash = Array.from({ length: STASH_CAP }, (_, i) => gun(`c${i + 1}`, 'shotgun', 'relic'));
    const g = squadGame(1, 2, stash);
    const won = ended(g, 'won');
    const { weapon, bonus, thrown } = squadDrop(g, won)!;
    expect(thrown).toEqual([weapon, ...bonus]);
    expect(finishSquadHorde(g, won).armoury).toEqual(stash);
  });

  it('a tie throws away the later one, so an equal drop goes and the stash stays', () => {
    const g0 = squadGame(1, 2);
    const drop = squadDrop(g0, ended(g0, 'won'))!.weapon;
    const twin = { ...drop, uid: 'c99' };
    const stash = [
      twin,
      ...Array.from({ length: STASH_CAP - 1 }, (_, i) => gun(`c${i + 1}`, 'shotgun', 'relic')),
    ];
    const g = squadGame(1, 2, stash);
    expect(squadDrop(g, ended(g, 'won'))!.thrown[0]!.uid).toBe('h2');
  });

  it('a blade or tool an older save left in a full stash is thrown away first', () => {
    const stash = [
      ...Array.from({ length: STASH_CAP - 2 }, (_, i) => gun(`c${i + 1}`, 'lmg', 'relic')),
      {
        uid: 'p1-0',
        base: 'knife' as const,
        rarity: 'military' as const,
        affixes: [{ id: 'damage' as const, value: 5 }],
      },
      gun('p2-0', 'toolkit', 'relic'),
    ];
    const g = squadGame(1, 2, stash);
    const won = ended(g, 'won');
    expect(squadDrop(g, won)!.thrown[0]!.uid).toBe('p2-0');
    expect(squadResult(g, won).drop!.thrown[0]!.uid).toBe('p2-0');
    const next = finishSquadHorde(g, won);
    expect(next.armoury).toHaveLength(STASH_CAP);
    expect(next.armoury.map((w) => w.uid)).not.toContain('p2-0');
    // A knife alone among relics: the knife itself goes, not the drop.
    const knifed = squadGame(1, 2, [
      ...stash.slice(0, STASH_CAP - 2),
      gun('c99', 'lmg', 'relic'),
      stash[STASH_CAP - 2]!,
    ]);
    expect(knifed.armoury).toHaveLength(STASH_CAP);
    expect(knifed.armoury.at(-1)!.base).toBe('knife');
    expect(squadDrop(knifed, ended(knifed, 'won'))!.thrown[0]!.base).toBe('knife');
  });

  it('an older stash past the cap never grows: one in, one out', () => {
    const g = squadGame(1, 2, smgs(STASH_CAP + 3));
    expect(finishSquadHorde(g, ended(g, 'won')).armoury).toHaveLength(STASH_CAP + 3);
  });

  it('gunPower is damage per second through a magazine and its reload', () => {
    // Pistol: 6.2 × 10 / (10 × 0.6 + 1.5).
    expect(gunPower('pistol')).toBeCloseTo(62 / 7.5, 9);
    expect(gunPower(gun('a', 'shotgun', 'common'))).toBeCloseTo((10 * 4 * 6) / (6 * 0.8 + 5.4), 9);
    expect(gunPower(gun('a', 'rifle', 'military'))).toBeGreaterThan(
      gunPower(gun('b', 'rifle', 'common')),
    );
    expect(() => gunPower('knife')).toThrow(RangeError);
  });
});

describe('equip and swap (ID-067)', () => {
  const rifle = gun('h1', 'rifle', 'military');
  const sniper = gun('h2', 'sniper', 'common');

  it('every survivor starts with a pistol', () => {
    const g = squadGame(3);
    for (const d of g.roster) expect(d.loadout.primary).toBe('pistol');
  });

  it('a stash gun goes into their hands and out of the stash; they fight with it', () => {
    const g = squadGame(2, 3, [rifle, sniper]);
    const r = equipGun(g, 'recruit-2', 'h1');
    if (!r.ok) throw new Error(r.code);
    expect(r.game.roster[1]!.loadout.primary).toEqual(rifle);
    expect(r.game.armoury).toEqual([sniper]);
    expect(squadSpec(r.game.roster[1]!).loadout.primary).toEqual(rifle);
    expect(g.armoury).toEqual([rifle, sniper]);
  });

  it('a swap puts the gun they had back in the stash', () => {
    const g = squadGame(1, 3, [rifle, sniper]);
    const a = equipGun(g, 'recruit-1', 'h1');
    if (!a.ok) throw new Error(a.code);
    const b = equipGun(a.game, 'recruit-1', 'h2');
    if (!b.ok) throw new Error(b.code);
    expect(b.game.roster[0]!.loadout.primary).toEqual(sniper);
    expect(b.game.armoury).toEqual([rifle]);
  });

  it('back to the pistol: the gun goes to the stash; refused into a full stash', () => {
    const g = squadGame(1, 3, [rifle]);
    const a = equipGun(g, 'recruit-1', 'h1');
    if (!a.ok) throw new Error(a.code);
    const b = equipGun(a.game, 'recruit-1', 'pistol');
    if (!b.ok) throw new Error(b.code);
    expect(b.game.roster[0]!.loadout.primary).toBe('pistol');
    expect(b.game.armoury).toEqual([rifle]);
    const full = { ...a.game, armoury: smgs(STASH_CAP) };
    expect(equipGun(full, 'recruit-1', 'pistol')).toEqual({
      ok: false,
      code: 'stash-full',
      cap: STASH_CAP,
    });
  });

  it('the gun they already hold, or the pistol they already hold, changes nothing', () => {
    const g = squadGame(1, 3, [rifle]);
    expect(equipGun(g, 'recruit-1', 'pistol')).toEqual({ ok: true, game: g });
    const a = equipGun(g, 'recruit-1', 'h1');
    if (!a.ok) throw new Error(a.code);
    expect(equipGun(a.game, 'recruit-1', 'h1')).toEqual({ ok: true, game: a.game });
  });

  it('another survivor’s gun, an unknown uid or survivor, or a hostile key is refused', () => {
    const g = squadGame(2, 3, [rifle]);
    const a = equipGun(g, 'recruit-1', 'h1');
    if (!a.ok) throw new Error(a.code);
    for (const choice of ['h1', 'h9', '', '__proto__', 'constructor', 'knife', 'toolkit']) {
      expect(equipGun(a.game, 'recruit-2', choice).ok).toBe(false);
    }
    expect(equipGun(a.game, 'nobody', 'pistol').ok).toBe(false);
    expect(equipGun(a.game, '__proto__', 'pistol').ok).toBe(false);
  });

  it('the role is the gun’s: the same survivor fights as the gun they hold', () => {
    const g = squadGame(1, 3, [rollWeapon(createRng(1), 'h1', 'shotgun', 'common')]);
    const r = equipGun(g, 'recruit-1', 'h1');
    if (!r.ok) throw new Error(r.code);
    const s = startSquadHorde(r.game, 1, NOW);
    expect(s.defenders[0]!.loadout.primary).toMatchObject({ base: 'shotgun' });
  });
});

describe('best gun for everyone (ID-108)', () => {
  const weak = gun('a', 'smg', 'rusty');
  const mid = gun('b', 'smg', 'military');
  // A Relic LMG: the Carbine lost its crit, so a Relic one no longer outranks a Military SMG.
  const top = gun('c', 'lmg', 'relic');

  it('hands the strongest stash guns to the weakest hands, the pistol included', () => {
    const g = squadGame(3, 3, [weak, mid, top]);
    const r = bestGuns(g);
    expect(r.moves.map((m) => [m.id, m.from, idOf(m.to)])).toEqual([
      ['recruit-1', 'pistol', 'c'],
      ['recruit-2', 'pistol', 'b'],
      ['recruit-3', 'pistol', 'a'],
    ]);
    expect(r.game.armoury).toEqual([]);
    for (const m of r.moves) {
      expect(r.game.roster.find((d) => d.id === m.id)!.loadout.primary).toEqual(m.to);
    }
  });

  it('a better stash gun swaps with a held one, which goes to the stash', () => {
    const g0 = squadGame(2, 3, [weak, mid, top]);
    const a = equipGun(g0, 'recruit-1', 'a');
    if (!a.ok) throw new Error(a.code);
    const r = bestGuns(a.game);
    // Both survivors end with the two strongest; the Rusty SMG is left in the stash.
    const holds = r.game.roster.map((d) => (d.loadout.primary as OwnedWeapon).uid).sort();
    expect(holds).toEqual(['b', 'c']);
    expect(r.game.armoury.map((w) => w.uid)).toEqual(['a']);
  });

  it('is idempotent: a second call moves nothing', () => {
    const once = bestGuns(squadGame(3, 3, [weak, mid, top]));
    const twice = bestGuns(once.game);
    expect(twice.moves).toEqual([]);
    expect(twice.game).toEqual(once.game);
  });

  it('never gives a gun for the pistol, so a full stash stays within the cap', () => {
    const full = Array.from({ length: STASH_CAP }, (_, i) => gun(`s${i}`, 'smg', 'common'));
    const g = squadGame(2, 3, [...full, top]);
    const r = bestGuns(g);
    expect(r.game.armoury.length).toBeLessThanOrEqual(g.armoury.length);
    expect(r.moves.length).toBeGreaterThan(0);
    for (const d of r.game.roster) expect(d.loadout.primary).not.toBe('pistol');
  });

  it('nothing to hand out: an empty stash, or guns no better than the pistol', () => {
    expect(bestGuns(squadGame(2, 3)).moves).toEqual([]);
    const g = squadGame(1, 3, [top]);
    const held = equipGun(g, 'recruit-1', 'c');
    if (!held.ok) throw new Error(held.code);
    expect(gunPower(top)).toBeGreaterThan(gunPower(weak));
    expect(bestGuns(held.game).moves).toEqual([]);
  });
});

describe('best gun for everyone counts professions (ID-152)', () => {
  const LV21 = xpForLevel(21);
  /** `game` with survivor `id` set to profession `job` at `xp`, holding `primary`. */
  const as = (
    game: GameState,
    id: string,
    job: JobId,
    primary: Held = 'pistol',
    xp = LV21,
  ): GameState => ({
    ...game,
    roster: game.roster.map((d) =>
      d.id === id ? { ...d, job, xp, loadout: { ...d.loadout, primary } } : d,
    ),
  });
  // What best gun for everyone maximises (ID-247): the survivor's Squad Power share with `h`.
  const dps = (game: GameState, id: string, h: Held): number => {
    const s = squadSpec(game.roster.find((d) => d.id === id)!);
    return ratedDps(s, h) * (1 + POWER.tough * (maxHpOf(s) / DEFENDER_HP - 1)) * POWER.scale;
  };
  const squadTotal = (game: GameState): number =>
    game.roster.reduce((s, d) => s + dps(game, d.id, squadSpec(d).loadout.primary), 0);
  const uidOf = (game: GameState, id: string): string | undefined => {
    const p = game.roster.find((d) => d.id === id)!.loadout.primary;
    return isOwned(p) ? p.uid : undefined;
  };

  it('a fighting profession takes its own gun over a stronger off-profession one', () => {
    const sniper = gun('s', 'sniper', 'common');
    // ID-233: the LMG; the Assault Rifle no longer out-hits the Sniper rifle on its own.
    const lmg = gun('a', 'lmg', 'common');
    const g = as(squadGame(1, 3, [lmg, sniper]), 'recruit-1', 'hunter');
    // The premise: the LMG hits harder on its own, the Sniper rifle in a Hunter's hands.
    expect(gunPower(lmg)).toBeGreaterThan(gunPower(sniper));
    expect(dps(g, 'recruit-1', sniper)).toBeGreaterThan(dps(g, 'recruit-1', lmg));
    const r = bestGuns(g);
    expect(r.moves.map((m) => [m.id, m.from, m.to])).toEqual([['recruit-1', 'pistol', sniper]]);
    expect(r.game.armoury).toEqual([lmg]);
  });

  it('swaps guns between survivors when each suits the other (the ticket’s case)', () => {
    const carbine = gun('c', 'rifle', 'common');
    // ID-247: the Hand Cannon (0.9 in Squad Power); the Pump Shotgun at 0.47 no longer wins.
    const cannon = gun('p', 'handcannon', 'common');
    const sniper = gun('s', 'sniper', 'common');
    let g = squadGame(2, 3, [sniper]);
    g = as(g, 'recruit-1', 'police', carbine);
    g = as(g, 'recruit-2', 'hunter', cannon);
    const before = squadTotal(g);
    const r = bestGuns(g);
    // The Police officer ends with the Hand Cannon, the Hunter with the Sniper rifle (their
    // best of the Hunter's guns); the Carbine goes to the stash.
    expect(uidOf(r.game, 'recruit-1')).toBe('p');
    expect(uidOf(r.game, 'recruit-2')).toBe('s');
    expect(r.game.armoury).toEqual([carbine]);
    expect(squadTotal(r.game)).toBeGreaterThan(before);
    // Net moves, one per survivor who changed, from what they held to what they hold.
    for (const m of r.moves) {
      const d = r.game.roster.find((x) => x.id === m.id)!;
      expect(d.loadout.primary).toEqual(m.to);
      expect(m.from).toEqual(g.roster.find((x) => x.id === m.id)!.loadout.primary);
    }
    expect(new Set(r.moves.map((m) => m.id)).size).toBe(r.moves.length);
    // Every gun is still somewhere, once: in a hand or in the stash.
    const all = [
      ...r.game.armoury.map((w) => w.uid),
      ...r.game.roster.map((d) => uidOf(r.game, d.id)),
    ];
    expect(all.sort()).toEqual(['c', 'p', 's']);
  });

  it('swaps two held guns with an empty stash', () => {
    const pump = gun('p', 'shotgun', 'common');
    const sniper = gun('s', 'sniper', 'common');
    let g = squadGame(2, 3);
    g = as(g, 'recruit-1', 'police', sniper);
    g = as(g, 'recruit-2', 'hunter', pump);
    const r = bestGuns(g);
    expect([uidOf(r.game, 'recruit-1'), uidOf(r.game, 'recruit-2')]).toEqual(['p', 's']);
    expect(r.game.armoury).toEqual([]);
    expect(r.moves.map((m) => m.id)).toEqual(['recruit-1', 'recruit-2']);
  });

  it('a survivor holding no gun only takes from the stash; the bench and stash items stay', () => {
    const knife: OwnedWeapon = { uid: 'k', base: 'knife', rarity: 'common', affixes: [] };
    const sniper = gun('s', 'sniper', 'common');
    const lmg = gun('l', 'lmg', 'common');
    const kit: OwnedWeapon = { uid: 'k2', base: 'knife', rarity: 'common', affixes: [] };
    // A full squad plus one on the bench, who holds the LMG and is left alone.
    let g = squadGame(SQUAD_CAP + 1, 3, [kit]);
    g = as(g, 'recruit-1', 'hunter', knife);
    g = as(g, 'recruit-2', 'police', sniper);
    g = as(g, `recruit-${SQUAD_CAP + 1}`, 'hunter', lmg);
    const r = bestGuns(g);
    // Trading the Sniper rifle for the knife-holder's (pistol) hand would suit them, but would
    // put the knife in the stash with nothing taken out: no trade, so nothing moves.
    expect(r.moves).toEqual([]);
    expect(r.game).toEqual(g);
    // With a stash gun to take, the knife goes back as the gun comes out: the stash keeps its size.
    const g2 = { ...g, armoury: [kit, gun('a', 'assault', 'common')] };
    const r2 = bestGuns(g2);
    expect(r2.game.armoury.length).toBeLessThanOrEqual(g2.armoury.length);
    expect(r2.game.armoury.map((w) => w.uid)).toContain('k');
    expect(r2.game.armoury.map((w) => w.uid)).toContain('k2');
    expect(r2.game.roster[SQUAD_CAP]!.loadout.primary).toEqual(lmg);
  });

  it('an any-gun profession ranks guns by the level alone, as before', () => {
    const stash = [gun('a', 'smg', 'rusty'), gun('b', 'smg', 'military'), gun('c', 'lmg', 'relic')];
    // A squad job (no gun stat at all) and a self job with only HP and armour.
    let p = squadGame(3, 3, stash);
    let g = squadGame(3, 3, stash);
    for (const id of ['recruit-1', 'recruit-2', 'recruit-3']) {
      p = as(p, id, 'mechanic');
      g = as(g, id, 'builder');
    }
    const mechanics = bestGuns(p);
    const builders = bestGuns(g);
    expect(mechanics.moves.map((m) => [m.id, m.from, m.to])).toEqual([
      ['recruit-1', 'pistol', stash[2]!],
      ['recruit-2', 'pistol', stash[1]!],
      ['recruit-3', 'pistol', stash[0]!],
    ]);
    expect(builders.moves).toEqual(mechanics.moves);
  });

  it('ends at a squad no single swap or stash take can improve, and a second call moves nothing', () => {
    const stash = (
      ['smg', 'rifle', 'shotgun', 'lmg', 'sniper', 'assault', 'cartridge'] as const
    ).map((b, i) => gun(`g${i}`, b, BASE_RARITY_ORDER[i % BASE_RARITY_ORDER.length]!));
    let g = squadGame(4, 3, stash);
    const jobs: JobId[] = ['police', 'soldier', 'hunter', 'guard'];
    jobs.forEach((j, i) => (g = as(g, `recruit-${i + 1}`, j)));
    const r = bestGuns(g);
    const once = r.game;
    const hands = once.roster.map((d) => squadSpec(d).loadout.primary);
    for (let i = 0; i < hands.length; i++) {
      const id = once.roster[i]!.id;
      for (const w of once.armoury)
        expect(dps(once, id, w)).toBeLessThanOrEqual(dps(once, id, hands[i]!) + 1e-9);
      for (let j = i + 1; j < hands.length; j++) {
        const jd = once.roster[j]!.id;
        const now = dps(once, id, hands[i]!) + dps(once, jd, hands[j]!);
        const swapped = dps(once, id, hands[j]!) + dps(once, jd, hands[i]!);
        expect(swapped).toBeLessThanOrEqual(now + 1e-9);
      }
    }
    expect(once.armoury.length).toBeLessThanOrEqual(g.armoury.length);
    const twice = bestGuns(once);
    expect(twice.moves).toEqual([]);
    expect(twice.game).toEqual(once);
  });
});

describe('best gun for everyone arms the bench too (ID-188)', () => {
  const weak = gun('a', 'smg', 'rusty');
  const mid = gun('b', 'smg', 'military');
  const top = gun('c', 'lmg', 'relic');
  /** `squadGame` with the last `bench` survivors moved to the bench, holding `benchGuns`. */
  const withBench = (
    n: number,
    bench: number,
    stash: OwnedWeapon[],
    benchGuns: Held[] = [],
  ): GameState => {
    const g = squadGame(n, 3, stash);
    const out = g.roster.slice(n - bench).map((d, i) => ({
      ...d,
      loadout: { ...d.loadout, primary: benchGuns[i] ?? d.loadout.primary },
    }));
    return { ...g, roster: g.roster.slice(0, n - bench), reserve: out };
  };
  const held = (g: GameState, id: string): string => {
    const d = [...g.roster, ...g.reserve].find((x) => x.id === id)!;
    return idOf(d.loadout.primary);
  };

  it('the squad picks first, then the bench gets the best guns left; its moves come last, marked', () => {
    const r = bestGuns(withBench(3, 1, [weak, mid, top]));
    expect(r.moves.map((m) => [m.id, idOf(m.to), m.bench ?? false])).toEqual([
      ['recruit-1', 'c', false],
      ['recruit-2', 'b', false],
      ['recruit-3', 'a', true],
    ]);
    expect(held(r.game, 'recruit-3')).toBe('a');
    expect(r.game.reserve.map((d) => d.id)).toEqual(['recruit-3']);
    expect(r.game.armoury).toEqual([]);
  });

  it('a bench survivor never takes a squad survivor’s gun, and the squad never takes theirs', () => {
    // The squad holds the Relic; the bench has only the pistol and the stash is empty.
    const g0 = withBench(2, 1, [top]);
    const eq = equipGun(g0, 'recruit-1', 'c');
    if (!eq.ok) throw new Error(eq.code);
    expect(bestGuns(eq.game).moves).toEqual([]);
    // A bench survivor holding the Relic keeps it: the squad takes the stash's weaker gun.
    const g1 = withBench(2, 1, [weak], [top]);
    const r = bestGuns(g1);
    expect(held(r.game, 'recruit-2')).toBe('c');
    expect(held(r.game, 'recruit-1')).toBe('a');
    expect(r.moves.map((m) => m.id)).toEqual(['recruit-1']);
  });

  it('with no gun left over, the bench keeps what it holds', () => {
    const r = bestGuns(withBench(3, 1, [weak, mid]));
    expect(r.moves.every((m) => !m.bench)).toBe(true);
    expect(held(r.game, 'recruit-3')).toBe('pistol');
  });

  it('a bench gun given back that suits the squad better goes to the squad; a second call moves nothing', () => {
    // A Hunter on the squad; on the bench a Soldier holds a Sniper rifle, the stash an
    // Assault Rifle. The Soldier swaps theirs for the stash's, and the Hunter takes the Sniper.
    const sniper = gun('s', 'sniper', 'common');
    const assault = gun('r', 'assault', 'military');
    let g = withBench(2, 1, [assault], [sniper]);
    const LV21 = xpForLevel(21);
    g = {
      ...g,
      roster: g.roster.map((d) => (d.id === 'recruit-1' ? { ...d, job: 'hunter', xp: LV21 } : d)),
      reserve: g.reserve.map((d) => ({ ...d, job: 'soldier' as JobId, xp: LV21 })),
    };
    const once = bestGuns(g);
    const twice = bestGuns(once.game);
    expect(twice.moves).toEqual([]);
    expect(twice.game).toEqual(once.game);
    // Every gun held or stashed once, none lost or doubled.
    const uids = [
      ...[...once.game.roster, ...once.game.reserve].map((d) => d.loadout.primary).filter(isOwned),
      ...once.game.armoury,
    ].map((w) => w.uid);
    expect(uids.sort()).toEqual(['r', 's']);
  });

  it('a bench survivor holding a non-gun weapon takes a stash gun; the weapon goes to the stash', () => {
    const knife = gun('k', 'knife', 'common');
    const r = bestGuns(withBench(2, 1, [weak, mid], [knife]));
    // The squad's one survivor takes the Military SMG; the bench the Rusty one.
    expect(held(r.game, 'recruit-1')).toBe('b');
    expect(held(r.game, 'recruit-2')).toBe('a');
    expect(r.game.armoury.map((w) => w.uid)).toEqual(['k']);
    expect(bestGuns(r.game).moves).toEqual([]);
  });

  it('many camps: idempotent, no gun lost or doubled, and the squad never weaker than squad-only', () => {
    const bases = ['smg', 'rifle', 'shotgun', 'lmg', 'sniper', 'assault', 'cartridge'] as const;
    const jobs: JobId[] = ['police', 'soldier', 'hunter', 'guard', 'builder', 'student'];
    const rng = createRng(188);
    for (let k = 0; k < 40; k++) {
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
      const guns = Array.from({ length: 1 + Math.floor(rng() * 8) }, (_, i) =>
        gun(`k${k}g${i}`, pick(bases), pick(BASE_RARITY_ORDER)),
      );
      // Odd camps keep the bench on the reserve; even ones leave it on the roster past the
      // squad's cap (an older save's shape), so both places a bench survivor sits are armed.
      const onRoster = k % 2 === 1;
      const n = onRoster ? SQUAD_CAP + 1 + Math.floor(rng() * 2) : 3 + Math.floor(rng() * 4);
      const bench = onRoster ? n - SQUAD_CAP : 1 + Math.floor(rng() * 2);
      // Some guns start in hands, the rest in the stash.
      const inHand = guns.slice(0, Math.min(n, Math.floor(rng() * guns.length)));
      let g = squadGame(n, 3, guns.slice(inHand.length));
      g = {
        ...g,
        roster: g.roster.map((d, i) => ({
          ...d,
          job: pick(jobs),
          xp: xpForLevel(1 + Math.floor(rng() * 20)),
          loadout: { ...d.loadout, primary: inHand[i] ?? 'pistol' },
        })),
      };
      if (!onRoster)
        g = { ...g, roster: g.roster.slice(0, n - bench), reserve: g.roster.slice(n - bench) };
      const squadIds = new Set(squadOf(g).map((d) => d.id));
      expect(squadIds.size).toBe(n - bench);
      const group = (x: GameState, squad: boolean) =>
        campOf(x).filter((d) => squadIds.has(d.id) === squad);
      // What Best gun weighs (ID-248): Squad Power with the gun in hand, not paper dmg/s (ID-287:
      // with a non-fighting job's slower reload the two part ways on some camps).
      const total = (x: GameState, squad: boolean): number =>
        group(x, squad).reduce(
          (s, d) => s + powerOf(squadSpec(d), squadSpec(d).loadout.primary),
          0,
        );
      const squadOnly = bestGuns({ ...g, roster: squadOf(g), reserve: [] }).game;
      const once = bestGuns(g);
      const twice = bestGuns(once.game);
      expect(twice.moves).toEqual([]);
      // Nobody changed places: the squad is the squad, the bench the bench.
      expect(squadOf(once.game).map((d) => d.id)).toEqual([...squadIds]);
      for (const m of once.moves) expect(m.bench === true).toBe(!squadIds.has(m.id));
      const all = [
        ...campOf(once.game)
          .map((d) => d.loadout.primary)
          .filter(isOwned),
        ...once.game.armoury,
      ].map((w) => w.uid);
      expect([...all].sort()).toEqual(guns.map((w) => w.uid).sort());
      expect(total(once.game, true)).toBeGreaterThanOrEqual(total(squadOnly, true) - 1e-9);
      // The bench takes nothing from the squad: a squad gun reaches the bench only once its
      // holder swapped it into the stash, so the squad never ends weaker than it started.
      expect(total(once.game, true)).toBeGreaterThanOrEqual(total(g, true) - 1e-9);
      // The bench as a whole never ends weaker either (a trade inside it may cost one of them).
      expect(total(once.game, false)).toBeGreaterThanOrEqual(total(g, false) - 1e-9);
    }
  });
});
