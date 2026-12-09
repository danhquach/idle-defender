// ID-319 (design "Research Center: Logistics", Tools): Auto Best Gun. After each WIN, once the win's
// guns are in the stash (after Auto Salvage) and "Auto" best squad has settled who fights, the
// button's own `handOutGuns` runs; never after a loss, a patrol report, a craft, a combine or an accepted
// joiner; never changes who is in the squad, never salvages, combines or upgrades, never takes a gun
// from a survivor out on patrol, never grows the stash.
import { describe, expect, it } from 'vitest';
import { rollWeapon, type OwnedWeapon } from './armoury.ts';
import { autoBestGunOf, setAutoBestGun } from './autobestgun.ts';
import { recruit } from './camp.ts';
import { CRAFT, type AutoSalvage, type Rarity, type WeaponId } from './data.ts';
import { TECH, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import {
  answerJoin,
  autoSquad,
  bestGuns,
  handOutGuns,
  combineGuns,
  craftGun,
  finishSquadHorde,
  squadOf,
  squadResult,
  startSquadHorde,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { sendMapPatrol, takeReport, withMap } from './scout.ts';
import { xpForLevel } from './stats.ts';

const NODE: TechId = 'auto-best-gun';
const NOW = 1_700_000_000_000;
const MIN = 60_000;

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

const gun = (uid: string, rarity: Rarity, level = 3, base: WeaponId = 'smg'): OwnedWeapon => ({
  uid,
  base,
  rarity,
  affixes: [],
  level,
});

/** A stash with better guns than the free pistol every recruit holds: the button has work to do. */
const stash = (): OwnedWeapon[] => [
  gun('s1', 'relic', 6, 'rifle'),
  gun('s2', 'military', 5, 'shotgun'),
  gun('s3', 'common', 4, 'smg'),
  gun('s4', 'rusty', 3, 'assault'),
  gun('s5', 'military', 4, 'smg'),
  gun('s6', 'common', 3, 'rifle'),
];

/** A horde-only camp at Normal Horde 5: `n` survivors, the node researched, the switch as `on` says. */
function camp(on: boolean, extra: Partial<GameState> = {}, n = 4): GameState {
  const g = newGame('horde');
  const roster = Array.from({ length: n }, (_, i) => recruit(i + 1));
  return {
    ...g,
    hordeNumber: 5,
    roster,
    camp: { ...g.camp, recruits: n },
    tech: [NODE],
    ...(on ? { autoBestGun: true as const } : {}),
    armoury: stash(),
    ...extra,
  };
}
const off = (g: GameState): GameState => {
  const o = { ...g };
  delete o.autoBestGun;
  return o;
};
const horde = (game: GameState, seed: number, outcome: 'won' | 'lost', at = game.hordeNumber) => ({
  ...startSquadHorde(game, seed, NOW, at),
  outcome,
});
const ids = (list: readonly RosterDefender[]): string[] => list.map((d) => d.id);
const held = (g: GameState): Record<string, unknown> =>
  Object.fromEntries([...g.roster, ...g.reserve].map((d) => [d.id, d.loadout.primary]));
const uids = (g: GameState): string[] =>
  [
    ...g.armoury.map((w) => w.uid),
    ...[...g.roster, ...g.reserve].flatMap((d) =>
      typeof d.loadout.primary === 'object' ? [d.loadout.primary.uid] : [],
    ),
  ].sort();
/** The game with every gun taken out, to compare all else. */
const bare = (g: GameState): GameState => {
  const wipe = (d: RosterDefender): RosterDefender => ({
    ...d,
    loadout: { ...d.loadout, primary: 'pistol' },
  });
  return { ...g, armoury: [], roster: g.roster.map(wipe), reserve: g.reserve.map(wipe) };
};

describe('the node (ID-319)', () => {
  it('is Tools slot 1: 300 Scrap, nothing needed, appended last', () => {
    expect(TECH[NODE]).toEqual({ branch: 'tools', tier: 1, cost: 300, needs: [] });
    expect(TECH_TABS.logistics.at(-1)).toBe('tools');
    expect(TECH_IDS.at(-13)).toBe(NODE);
  });
});

describe('the switch (ID-319)', () => {
  it('is off by default, and reads off without the node, whatever the game holds', () => {
    expect(autoBestGunOf(camp(false))).toBe(false);
    expect(autoBestGunOf({ tech: [], autoBestGun: true })).toBe(false);
    expect(autoBestGunOf({ autoBestGun: true })).toBe(false);
    expect(autoBestGunOf({ tech: [NODE], autoBestGun: true })).toBe(true);
    expect(autoBestGunOf({ tech: [NODE] })).toBe(false);
  });

  it('is set by setAutoBestGun: refused before the node, off writes no field, no gun moves', () => {
    const locked = { ...camp(false), tech: [] };
    expect(setAutoBestGun(locked, true)).toEqual({ ok: false, code: 'kit-locked' });
    const g = camp(false);
    const on = setAutoBestGun(g, true);
    expect(on.ok && on.game.autoBestGun).toBe(true);
    // Switching on runs nothing: the guns are where they were.
    expect(on.ok && on.game.armoury).toEqual(g.armoury);
    expect(on.ok && held(on.game)).toEqual(held(g));
    const back = setAutoBestGun((on as { game: GameState }).game, false);
    expect(back.ok && 'autoBestGun' in back.game).toBe(false);
    expect(back.ok && back.game).toEqual(g);
  });

  it('with it off, a win leaves the guns alone: the button still has work to do', () => {
    const g = camp(false);
    expect(bestGuns(g).moves.length).toBeGreaterThan(0);
    const next = finishSquadHorde(g, horde(g, 1, 'won'));
    expect(held(next)).toEqual(held(g));
    expect(squadResult(g, horde(g, 1, 'won'))).not.toHaveProperty('autoGuns');
  });

  it('with it on but the node not researched, a win is byte for byte the unresearched win', () => {
    const on = { ...camp(true), tech: [] };
    const plain = { ...camp(false), tech: [] };
    for (let seed = 1; seed <= 5; seed++) {
      expect(off(finishSquadHorde(on, horde(on, seed, 'won')))).toEqual(
        finishSquadHorde(plain, horde(plain, seed, 'won')),
      );
      // And the result carries no new field (the golden digests hash it).
      expect(squadResult(on, horde(on, seed, 'won'))).not.toHaveProperty('autoGuns');
    }
  });
});

describe('after a win (ID-319)', () => {
  it('equals the button: the win without it, then bestGuns, and a first clear and a replay both', () => {
    for (const at of [5, 3]) {
      for (let seed = 1; seed <= 25; seed++) {
        const g = camp(true);
        const h = horde(g, seed, 'won', at);
        const plain = finishSquadHorde(off(g), { ...h, tech: g.tech });
        const button = handOutGuns(plain).game;
        const next = finishSquadHorde(g, h);
        expect(off(next)).toEqual(button);
        // The result screen says what moved: the button's own moves.
        const r = squadResult(g, h);
        expect(r.next).toEqual(next);
        expect(r.autoGuns).toEqual(handOutGuns(plain).moves);
        expect(r.autoGuns!.length).toBeGreaterThan(0);
      }
    }
  });

  it('a tap on the button afterwards moves nothing, and a second run moves nothing', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g = camp(true);
      const next = finishSquadHorde(g, horde(g, seed, 'won'));
      expect(bestGuns(next).moves).toEqual([]);
      expect(bestGuns(bestGuns(next).game).moves).toEqual([]);
    }
  });

  it('never changes who is in the squad, salvages, combines or upgrades, and never grows the stash', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g = camp(true, {}, 6);
      const h = horde(g, seed, 'won');
      const next = finishSquadHorde(g, h);
      const plain = finishSquadHorde(off(g), { ...h, tech: g.tech });
      expect(ids(squadOf(next))).toEqual(ids(squadOf(plain)));
      expect(ids(next.roster)).toEqual(ids(plain.roster));
      expect(ids(next.reserve)).toEqual(ids(plain.reserve));
      // Every gun is where bestGuns put it and no gun was made, lost or changed.
      expect(uids(next)).toEqual(uids(plain));
      expect(next.armoury.length).toBeLessThanOrEqual(plain.armoury.length);
      const all = (x: GameState): OwnedWeapon[] => [
        ...x.armoury,
        ...[...x.roster, ...x.reserve].flatMap((d) =>
          typeof d.loadout.primary === 'object' ? [d.loadout.primary] : [],
        ),
      ];
      const byUid = (x: GameState) => new Map(all(x).map((w) => [w.uid, w]));
      const after = byUid(next);
      for (const [uid, w] of byUid(plain)) expect(after.get(uid)).toEqual(w);
      // Everything else about the camp (Scrap, XP, camp, farm) is the win without it.
      expect(off(bare(next))).toEqual(bare(plain));
    }
  });

  it('runs after Auto Salvage has taken its guns, so a salvaged gun is never handed out', () => {
    let salvaged = 0;
    let moved = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const setting: AutoSalvage = 'military';
      const g = camp(
        true,
        {
          autoSalvage: setting,
          tech: [NODE, 'auto-salvage'],
          hordeNumber: 20,
          roster: [1, 2].map(veteran),
          reserve: [11, 12, 13, 14].map((no) => recruit(no)),
        },
        2,
      );
      const h = horde(g, seed, 'won');
      const next = finishSquadHorde(g, h);
      const r = squadResult(g, h);
      const gone = (r.drop?.salvaged ?? []).map((w) => w.uid);
      salvaged += gone.length;
      moved += r.autoGuns?.length ?? 0;
      for (const uid of gone) expect(uids(next)).not.toContain(uid);
      const plain = finishSquadHorde(off(g), { ...h, tech: g.tech });
      expect(off(next)).toEqual(handOutGuns(plain).game);
    }
    expect(salvaged).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);
  });

  it('runs after "Auto" best squad has settled who fights: the squad is Auto\'s, the guns are for it', () => {
    let moved = 0;
    for (let seed = 1; seed <= 25; seed++) {
      // Six survivors for four places, the bench's the stronger: Auto re-picks the squad.
      const bench: RosterDefender[] = [5, 6].map((no) => ({ ...recruit(no), xp: xpForLevel(20) }));
      const base = camp(true, { autoSquad: true as const }, 4);
      const g = { ...base, reserve: bench, camp: { ...base.camp, recruits: 6 } };
      const h = horde(g, seed, 'won');
      const plain = finishSquadHorde(off(g), { ...h, tech: g.tech });
      const next = finishSquadHorde(g, h);
      // "Auto" had settled the squad (the same ids, in the same order) before the guns were handed out.
      expect(ids(next.roster)).toEqual(ids(autoSquad(plain).roster));
      expect(ids(next.roster)).toEqual(ids(plain.roster));
      expect(off(next)).toEqual(handOutGuns(plain).game);
      if (ids(plain.roster).join() !== ids(g.roster).join()) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('never takes a gun from a survivor out on patrol', () => {
    const squad = [1, 2].map((no) => ({ ...recruit(no), xp: xpForLevel(10) }));
    const bench = [11, 12, 13, 14, 15].map((no) => recruit(no));
    const base = camp(true, { reserve: bench }, 2);
    const g0 = withMap({ ...base, roster: squad, camp: { ...base.camp, recruits: 7 } }, 7);
    const map = g0.map!;
    const areas = [{ kind: 'police' as const, danger: 'safe' as const }, ...map.areas.slice(1)];
    const sent = sendMapPatrol(
      { ...g0, map: { ...map, areas } },
      'police',
      ['recruit-11', 'recruit-12', 'recruit-13', 'recruit-14'],
      3,
      NOW,
    );
    if (!sent.ok) throw new Error(sent.code);
    // Give a patrolling survivor a gun: the button would give it away if it could.
    const carried = gun('c1', 'rusty', 1);
    const out = {
      ...sent.game,
      reserve: sent.game.reserve.map((d) =>
        d.id === 'recruit-11' ? { ...d, loadout: { ...d.loadout, primary: carried } } : d,
      ),
    };
    for (let seed = 1; seed <= 15; seed++) {
      const next = finishSquadHorde(out, horde(out, seed, 'won'));
      for (const id of ['recruit-11', 'recruit-12', 'recruit-13', 'recruit-14']) {
        expect(held(next)[id]).toEqual(held(out)[id]);
      }
      // Somebody at camp did get a gun, so the run was not a no-op.
      expect(held(next)['recruit-15']).not.toBe('pistol');
    }
  });
});

describe('with "Auto" best squad on the guns follow the squad (ID-319)', () => {
  /**
   * A camp where handing out the guns once is not enough: the bench's strong survivors take the
   * stash's guns, which lifts one of them above a fighter, so "Auto" brings them in and the guns
   * are handed out again for the squad it picked.
   */
  const flipCamp = (): GameState => {
    const xps = [0, 75, 25, 150];
    const hands: (OwnedWeapon | 'pistol')[] = [
      gun('q1', 'rusty', 3, 'smg'),
      gun('q2', 'military', 3, 'rifle'),
      gun('q3', 'rusty', 3, 'rifle'),
      'pistol',
    ];
    const roster = xps.map((xp, i) => ({
      ...recruit(i + 1),
      xp,
      loadout: { primary: hands[i]!, secondary: null, item: null },
    }));
    const reserve = [1375, 1375, 0, 525].map((xp, i) => ({ ...recruit(i + 5), xp }));
    const armoury = [
      gun('h1', 'military', 3, 'sniper'),
      gun('h2', 'relic', 3, 'sniper'),
      gun('h3', 'rusty', 3, 'smg'),
      gun('h4', 'rusty', 3, 'smg'),
      gun('h5', 'rusty', 3, 'assault'),
      gun('h6', 'common', 3, 'smg'),
    ];
    const base = camp(true, { autoSquad: true as const, armoury }, 4);
    return { ...base, roster, reserve, camp: { ...base.camp, recruits: 8 } };
  };

  it('one hand-out then "Auto" changes the squad, so the helper goes on until it stands', () => {
    const settled = autoSquad(flipCamp());
    const single = autoSquad(bestGuns(settled).game);
    expect(ids(single.roster)).not.toEqual(ids(settled.roster));
    const done = handOutGuns(settled);
    // A run on its own result moves nobody and no gun.
    const again = handOutGuns(done.game);
    expect(again.moves).toEqual([]);
    expect(again.game).toEqual(done.game);
    expect(bestGuns(done.game).moves).toEqual([]);
    expect(ids(autoSquad(done.game).roster)).toEqual(ids(done.game.roster));
  });

  it("the win's run is that helper, so a tap on the button afterwards moves nothing and no one", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const g = flipCamp();
      const h = horde(g, seed, 'won');
      const next = finishSquadHorde(g, h);
      const plain = finishSquadHorde(off(g), { ...h, tech: g.tech });
      expect(off(next)).toEqual(handOutGuns(plain).game);
      const again = handOutGuns(next);
      expect(again.moves).toEqual([]);
      expect(again.game).toEqual(next);
    }
  });
});

describe('never outside a win (ID-319)', () => {
  it('not after a loss', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = camp(true);
      const lost = horde(g, seed, 'lost');
      const next = finishSquadHorde(g, lost);
      expect(off(next)).toEqual(finishSquadHorde(off(g), { ...lost, tech: g.tech }));
      expect(held(next)).toEqual(held(g));
      expect(squadResult(g, lost)).not.toHaveProperty('autoGuns');
    }
  });

  it('not after a patrol report', () => {
    const bench = [11, 12].map((no) => recruit(no));
    const base = camp(true, { reserve: bench }, 2);
    const g0 = withMap({ ...base, camp: { ...base.camp, recruits: 4 } }, 7);
    const map = g0.map!;
    const areas = [{ kind: 'police' as const, danger: 'safe' as const }, ...map.areas.slice(1)];
    const sent = sendMapPatrol({ ...g0, map: { ...map, areas } }, 'police', ['recruit-11'], 3, NOW);
    if (!sent.ok) throw new Error(sent.code);
    expect(bestGuns(sent.game).moves.length).toBeGreaterThan(0);
    const back = takeReport(sent.game, 'police', NOW + 24 * 60 * MIN);
    expect(back.ok).toBe(true);
    if (back.ok) {
      // The button would still have had work to do, so the run did not happen.
      expect(bestGuns(back.game).moves.length).toBeGreaterThan(0);
      expect(held(back.game)).toEqual(held(sent.game));
    }
  });

  it('not after a craft', () => {
    const g = camp(true, {
      craft: { blueprints: { rifle: 1 }, made: 0 },
      stock: { ...newGame('horde').stock, scrap: 5000 },
    });
    const r = craftGun(g, 'rifle', CRAFT.min);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(bestGuns(r.game).moves.length).toBeGreaterThan(0);
      expect(held(r.game)).toEqual(held(g));
    }
  });

  it('not after a combine', () => {
    const three = [gun('k1', 'common', 3), gun('k2', 'common', 3), gun('k3', 'common', 3)];
    const g = camp(true, { armoury: [...stash(), ...three] });
    const r = combineGuns(g, ['k1', 'k2', 'k3']);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(bestGuns(r.game).moves.length).toBeGreaterThan(0);
      expect(held(r.game)).toEqual(held(g));
    }
  });

  it('not after an accepted joiner', () => {
    const g = { ...camp(true, {}, 3), joining: [recruit(9)] };
    const r = answerJoin(g, 'recruit-9', true);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(bestGuns(r.game).moves.length).toBeGreaterThan(0);
      expect(held(r.game)['recruit-9']).toBe('pistol');
      for (const id of ['recruit-1', 'recruit-2', 'recruit-3']) {
        expect(held(r.game)[id]).toEqual(held(g)[id]);
      }
    }
  });
});

describe('the hands the button would give (ID-319)', () => {
  it('uses real guns: the precondition holds on seeded rolls too', () => {
    const roll = rollWeapon(createRng(3), 'x1', 'rifle', 'relic', 20);
    const g = camp(true, { armoury: [roll, ...stash()] });
    expect(bestGuns(g).moves.length).toBeGreaterThan(0);
  });
});
