// ID-304 (design ID-303): save v29. The two gun grades join the weapon allow-list: a gun may be
// legendary or mythic (with exactly its grade's affixes), the two nodes join `tech` (a node is
// kept only once its mode is open), and any other rarity string refuses the whole save as hostile
// data. A v28 or older save holding either new rarity is refused: those versions never wrote one.
import { describe, expect, it } from 'vitest';
import { rollWeapon, type OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import type { WeaponId } from '../core/data.ts';
import type { TechId } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import { equipGun } from '../core/hordeonly.ts';
import { createRng } from '../core/rng.ts';
import { decodeSave, encodeSave, SAVE_VERSION } from './save.ts';
import { NOW } from './testing.ts';

// Hostile saves are built loosely on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

const BOTH: TechId[] = ['grade-legendary', 'grade-mythic'];

const grade = (uid: string, base: WeaponId, rarity: 'legendary' | 'mythic'): OwnedWeapon =>
  rollWeapon(createRng(uid.length * 31 + base.length), uid, base, rarity);

/** Horde 51 with Nightmare and Hell open, one survivor, a Legendary, a Mythic and a Relic in the stash. */
function open(extra: Partial<GameState> = {}): GameState {
  const g = newGame('horde');
  const stash = [
    grade('h2', 'smg', 'legendary'),
    grade('h3', 'machinepistol', 'mythic'),
    rollWeapon(createRng(5), 'h4', 'rifle', 'relic'),
  ];
  return {
    ...Object.assign({ hordeNumber: 51, modes: { nightmare: 51, hell: 1 } }, g, {
      hordeNumber: 51,
    }),
    roster: [recruit(1)],
    camp: { ...g.camp, recruits: 1 },
    armoury: stash,
    ...extra,
  };
}

/** `open` with recruit-1 holding the Mythic Machine Pistol. */
function grades(extra: Partial<GameState> = {}): GameState {
  const r = equipGun(open(extra), 'recruit-1', 'h3');
  if (!r.ok) throw new Error(r.code);
  return r.game;
}

/** The game as a save of version `v`, with `change` applied to the parsed game. */
function at(game: GameState, v: number, change: (g: Loose) => void = () => {}) {
  const save = JSON.parse(encodeSave(game, NOW));
  save.v = v;
  change(save.game);
  return decodeSave(JSON.stringify(save));
}

describe('save v29: the gun grades (ID-304)', () => {
  it('is version 29, and round-trips Legendary and Mythic guns, in the stash and in hands, byte for byte', () => {
    expect(SAVE_VERSION).toBe(34);
    const g = grades({ tech: BOTH });
    expect(g.roster[0]!.loadout.primary).toMatchObject({ uid: 'h3', rarity: 'mythic' });
    expect(g.armoury.map((w) => w.rarity)).toEqual(['legendary', 'relic']);
    const text = encodeSave(g, NOW);
    expect(JSON.parse(text).v).toBe(34);
    const loaded = decodeSave(text)!;
    expect(loaded.game).toEqual(g);
    expect(encodeSave(loaded.game, NOW)).toBe(text);
  });

  it('keeps a Legendary or Mythic gun even when its node is not in the save', () => {
    const g = grades();
    expect(g.tech).toBeUndefined();
    expect(decodeSave(encodeSave(g, NOW))!.game).toEqual(g);
  });

  it('refuses any other rarity string, look-alikes and hostile values included, in the stash and in hands', () => {
    const bad: unknown[] = [
      'epic',
      'Legendary',
      'LEGENDARY',
      ' legendary',
      'legendary ',
      'legendary\u{200b}',
      'leg\u{200d}endary',
      'l\u{435}gendary',
      '\u{202e}mythic',
      'mythic\u{0}',
      'mythical',
      'legendary,mythic',
      '__proto__',
      'constructor',
      'toString',
      'hasOwnProperty',
      '',
      'x'.repeat(10_000),
      7,
      null,
      true,
      ['legendary'],
      { toString: 'legendary' },
    ];
    const g = grades({ tech: BOTH });
    expect(at(g, SAVE_VERSION)).not.toBeNull();
    for (const rarity of bad) {
      const label = JSON.stringify(rarity).slice(0, 30);
      expect(
        at(g, SAVE_VERSION, (x) => (x.armoury[0].rarity = rarity)),
        `stash ${label}`,
      ).toBeNull();
      expect(
        at(g, SAVE_VERSION, (x) => (x.roster[0].loadout.primary.rarity = rarity)),
        `hands ${label}`,
      ).toBeNull();
    }
  });

  it('wants exactly the grade’s affixes: 4 at Legendary, 5 at Mythic (fewer where the weapon fits fewer)', () => {
    const g = grades({ tech: BOTH });
    const one = (x: Loose) => x.armoury[0]; // a Legendary SMG: 4
    expect(one(JSON.parse(encodeSave(g, NOW)).game).affixes).toHaveLength(4);
    expect(at(g, SAVE_VERSION, (x) => one(x).affixes.pop())).toBeNull();
    expect(at(g, SAVE_VERSION, (x) => (one(x).rarity = 'mythic'))).toBeNull();
    const hand = (x: Loose) => x.roster[0].loadout.primary; // a Mythic Machine Pistol: all 5
    expect(hand(JSON.parse(encodeSave(g, NOW)).game).affixes).toHaveLength(5);
    expect(at(g, SAVE_VERSION, (x) => hand(x).affixes.pop())).toBeNull();
    expect(at(g, SAVE_VERSION, (x) => (hand(x).rarity = 'relic'))).toBeNull();
    // The same affix twice is refused, as at any grade.
    expect(at(g, SAVE_VERSION, (x) => (one(x).affixes[1] = { ...one(x).affixes[0] }))).toBeNull();
  });

  it('refuses a v28 or older save holding either new rarity; the same save without one loads', () => {
    // (An older version also refuses the keys it never had, so only v28 and v27 test the rarity alone.)
    const plain = open({ armoury: [rollWeapon(createRng(5), 'h2', 'rifle', 'relic')] });
    for (const v of [28, 27]) expect(at(plain, v), `v${v} control`).not.toBeNull();
    for (const rarity of ['legendary', 'mythic'] as const) {
      const g: GameState = { ...plain, armoury: [grade('h2', 'smg', rarity)] };
      for (const v of [28, 27]) expect(at(g, v), `v${v} ${rarity} in the stash`).toBeNull();
      expect(at(g, SAVE_VERSION), `v29 ${rarity}`).not.toBeNull();
    }
    // A Mythic in hands on a v28 save is refused too.
    expect(at(grades(), 28)).toBeNull();
  });

  it('a v28 save loads with neither node and no gun above Relic', () => {
    const plain = open({ armoury: [rollWeapon(createRng(5), 'h2', 'rifle', 'relic')] });
    const old = at(plain, 28)!;
    expect(old.game.tech).toBeUndefined();
    const ranks = [...old.game.armoury, ...old.game.roster.map((d) => d.loadout.primary)].flatMap(
      (h) => (typeof h === 'object' && h !== null ? [h.rarity] : []),
    );
    expect(ranks).toEqual(['relic']);
  });

  it('keeps a grade node only where its mode is open, and Mythic only with Legendary; never refuses for it', () => {
    const normal = newGame('horde');
    const open = (hordeNumber: number, modes?: GameState['modes']): GameState => ({
      ...Object.assign({ hordeNumber, ...(modes ? { modes } : {}) }, normal, { hordeNumber }),
      roster: [recruit(1)],
      camp: { ...normal.camp, recruits: 1 },
    });
    const tech = (g: GameState, list: unknown) => at(g, SAVE_VERSION, (x) => (x.tech = list));
    expect(tech(open(5), BOTH)!.game.tech).toBeUndefined();
    expect(tech(open(51), BOTH)!.game.tech).toEqual(['grade-legendary']);
    expect(tech(open(51, { nightmare: 51 }), BOTH)!.game.tech).toEqual(BOTH);
    // Mythic without Legendary is dropped (its parent is missing); the save still loads.
    expect(tech(open(51, { nightmare: 51 }), ['grade-mythic'])!.game.tech).toBeUndefined();
    // Junk beside them changes nothing.
    const junk = ['__proto__', 'grade-mythic', 7, null, 'Grade-Legendary', 'grade-legendary'];
    expect(tech(open(51, { nightmare: 51 }), junk)!.game.tech).toEqual(BOTH);
  });

  it('a v28 or older save drops the grade nodes from tech (they are v29 ids), and still loads', () => {
    const g = grades({ tech: [...BOTH, 'razor-wire'] });
    const plain = open({ tech: [...BOTH, 'razor-wire'], armoury: [] });
    expect(at(plain, SAVE_VERSION)!.game.tech).toEqual(['razor-wire', ...BOTH]);
    for (const v of [28, 27]) expect(at(plain, v)!.game.tech, `v${v}`).toEqual(['razor-wire']);
    expect(at(g, 28)).toBeNull(); // the Mythic in hands is still refused
  });

  it('prototype pollution and oversized lists beside the new ids do nothing', () => {
    const g = grades({ tech: BOTH });
    const before = Object.getOwnPropertyNames(Object.prototype).sort();
    const polluted = encodeSave(g, NOW).replace('"tech":', '"__proto__":{"polluted":1},"tech":');
    expect(decodeSave(polluted)).toBeNull();
    const big = at(
      g,
      SAVE_VERSION,
      (x) => (x.tech = Array.from({ length: 2000 }, () => 'grade-mythic')),
    );
    expect(big).not.toBeNull();
    expect(big!.game.tech).toBeUndefined();
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
    expect(({} as Loose).polluted).toBeUndefined();
  });
});
