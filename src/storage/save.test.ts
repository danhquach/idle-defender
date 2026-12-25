import { crewGame } from '../core/testing.ts';
import { describe, expect, it } from 'vitest';
import type { OwnedWeapon } from '../core/armoury.ts';
import { newCamp, recruit } from '../core/camp.ts';
import { MAX_COUNT, RECOVERY_MS, SQUAD_JOIN } from '../core/data.ts';
import type { GameState } from '../core/game.ts';
import { type Loadout } from '../core/loadout.ts';
import {
  decodeSave,
  MAX_OWNED,
  encodeSave,
  loadSave,
  MAX_SAVE_CHARS,
  REJECTED_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  writeSave,
  type SaveStorage,
} from './save.ts';
import { joinedSurvivors, NOW, oldStock, played, preCamp, prePatrol, rolled } from './testing.ts';

/** The most guns a camp of the v1 armoury kept: the size the edge cases below fill. */
const OLD_ARMOURY = 30;

/** A parsed save, poked at freely to build hostile ones. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

/** The JSON of a valid save of `played()`, changed by `change`, run through decodeSave. */
function hostile(change: (save: { v: unknown; savedAt: unknown; game: Loose }) => void): unknown {
  const save = JSON.parse(encodeSave(played(), NOW));
  change(save);
  return decodeSave(JSON.stringify(save));
}

function memory(): SaveStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v),
  };
}

describe('save', () => {
  it('round-trips a new game and a played one exactly', () => {
    for (const game of [crewGame(), played()]) {
      const save = decodeSave(encodeSave(game, NOW));
      expect(save).toEqual({ game, savedAt: NOW });
    }
    const g = played();
    expect(g.roster[0]!.injuredUntil).not.toBeNull();
  });

  it('keeps the end of an injury across a reload', () => {
    const save = decodeSave(encodeSave(played(), NOW))!;
    expect(save.game.roster[0]!.injuredUntil).toBe(played().roster[0]!.injuredUntil);
  });

  it('writes and loads through storage', () => {
    const s = memory();
    expect(loadSave(s)).toEqual({ save: null, rejected: false });
    expect(writeSave(s, played(), NOW)).toBe(true);
    expect(loadSave(s)).toEqual({ save: { game: played(), savedAt: NOW }, rejected: false });
  });

  it('keeps an unreadable save aside instead of losing it', () => {
    const s = memory();
    s.items.set(SAVE_KEY, '{"v":1,"broken"');
    expect(loadSave(s)).toEqual({ save: null, rejected: true });
    expect(s.items.get(REJECTED_KEY)).toBe('{"v":1,"broken"');
    // A huge value is not ours and isn't copied.
    s.items.delete(REJECTED_KEY);
    s.items.set(SAVE_KEY, 'x'.repeat(MAX_SAVE_CHARS + 1));
    expect(loadSave(s).rejected).toBe(true);
    expect(s.items.has(REJECTED_KEY)).toBe(false);
  });

  it('survives storage that throws on every call', () => {
    const blocked: SaveStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadSave(blocked)).toEqual({ save: null, rejected: false });
    expect(writeSave(blocked, crewGame(), NOW)).toBe(false);
  });

  describe('refuses hostile or broken saves', () => {
    it('anything not a save', () => {
      for (const raw of [
        null,
        42,
        '',
        'null',
        '[]',
        '"save"',
        '{}',
        'not json',
        '{"v":1,"savedAt":0,"game":{}}',
        'x'.repeat(MAX_SAVE_CHARS + 1),
      ]) {
        expect(decodeSave(raw)).toBeNull();
      }
    });

    it('a wrong version, time or extra key at the top', () => {
      expect(hostile((s) => (s.v = SAVE_VERSION + 1))).toBeNull();
      expect(hostile((s) => (s.v = '1'))).toBeNull();
      expect(hostile((s) => (s.savedAt = -1))).toBeNull();
      expect(hostile((s) => (s.savedAt = 1.5))).toBeNull();
      expect(hostile((s) => (s.savedAt = 1e14))).toBeNull();
      expect(hostile((s) => Object.assign(s, { extra: 1 }))).toBeNull();
    });

    it('prototype keys anywhere, without polluting Object.prototype', () => {
      const raws = [
        '{"__proto__":{"polluted":1},"v":1}',
        encodeSave(played(), NOW).replace(
          '"hordeNumber"',
          '"__proto__":{"polluted":1},"hordeNumber"',
        ),
        encodeSave(played(), NOW).replace('"scrap"', '"constructor":{"polluted":1},"scrap"'),
        encodeSave(played(), NOW).replace('"xp"', '"prototype":{},"xp"'),
      ];
      for (const raw of raws) expect(decodeSave(raw)).toBeNull();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it('numbers out of range, fractional, as text or overflowing to Infinity', () => {
      expect(hostile((s) => (s.game.hordeNumber = 0))).toBeNull();
      expect(hostile((s) => (s.game.hordeNumber = 2.5))).toBeNull();
      expect(hostile((s) => (s.game.hordeNumber = '3'))).toBeNull();
      expect(hostile((s) => (s.game.stock.scrap = -1))).toBeNull();
      expect(hostile((s) => (s.game.stock.wood = 1e13))).toBeNull();
      expect(hostile((s) => (s.game.stock.metal = 0.5))).toBeNull();
      expect(hostile((s) => (s.game.roster[1].xp = -5))).toBeNull();
      expect(
        decodeSave(encodeSave(played(), NOW).replace('"hordeNumber":1', '"hordeNumber":1e999')),
      ).toBeNull();
    });

    it('a stock with a missing or unknown material', () => {
      expect(hostile((s) => delete s.game.stock.scrap)).toBeNull();
      expect(hostile((s) => (s.game.stock.gold = 1))).toBeNull();
    });

    it('roster entries that are hostile text, repeated, unknown or resting too long', () => {
      const bob = (s: Loose) => s.game.roster[0];
      expect(hostile((s) => (s.game.roster = []))).toBeNull();
      expect(hostile((s) => s.game.roster.push({ ...bob(s) }))).toBeNull(); // same id
      expect(hostile((s) => (bob(s).loadout.primary = 'railgun'))).toBeNull();
      // An id naming an object built-in (ID-085: chat state is keyed by id).
      expect(hostile((s) => (bob(s).id = 'constructor'))).toBeNull();
      expect(hostile((s) => (bob(s).id = 'constructor-1'))).not.toBeNull();
      // Weapon and item ids match exactly: no case, padding, look-alikes or prototype names.
      for (const weapon of [
        'Knife',
        ' knife',
        'knife ',
        'kn\u0456fe', // Cyrillic і
        'tool\u200bkit', // zero-width space
        '__proto__',
        'constructor',
        'toString',
        'hasOwnProperty',
        'profession',
        1,
        null,
        ['knife'],
        { knife: true },
      ]) {
        expect(
          hostile((s) => (bob(s).loadout.primary = weapon)),
          String(weapon),
        ).toBeNull();
        expect(
          hostile((s) => (bob(s).loadout.secondary = weapon === null ? 'railgun' : weapon)),
          String(weapon),
        ).toBeNull();
        // The old single `weapon` (before loadouts) goes through the same allow-list.
        expect(
          hostile((s) => {
            for (const d of s.game.roster) {
              delete d.loadout;
              d.weapon = 'pistol';
            }
            bob(s).weapon = weapon;
          }),
          String(weapon),
        ).toBeNull();
        expect(
          hostile((s) => (bob(s).loadout.item = weapon === null ? 'Shield' : weapon)),
          String(weapon),
        ).toBeNull();
      }
      expect(hostile((s) => (bob(s).name = '<img src=x onerror=alert(1)>'))).toBeNull();
      expect(hostile((s) => (bob(s).name = 'Bob\u202egnp.exe'))).toBeNull(); // bidi override
      expect(hostile((s) => (bob(s).name = 'B\u200bob'))).toBeNull(); // zero-width space
      expect(hostile((s) => (bob(s).name = 'Вob'))).toBeNull(); // Cyrillic B
      // The bench reads names the same way: they reach the swap note (ID-148).
      const benched = (name: string) => (s: Loose) =>
        (s.game.reserve = [{ ...bob(s), id: 'bench-1', name }]);
      expect(hostile(benched('Bench'))).not.toBeNull();
      for (const name of [
        '<img src=x onerror=alert(1)>',
        'Bob\u202egnp.exe',
        'B\u200bob',
        '\u0412ob',
      ])
        expect(hostile(benched(name)), name).toBeNull();
      expect(hostile((s) => (bob(s).name = 'B'.repeat(25)))).toBeNull();
      expect(hostile((s) => (bob(s).name = ''))).toBeNull();
      expect(hostile((s) => (bob(s).id = 'Bob'))).toBeNull();
      expect(hostile((s) => (bob(s).id = 'bob"><x'))).toBeNull();
      expect(hostile((s) => (bob(s).injuredUntil = -1))).toBeNull();
      expect(hostile((s) => (bob(s).injuredUntil = 'later'))).toBeNull();
      expect(hostile((s) => delete bob(s).injuredUntil)).toBeNull();
      expect(
        hostile(
          (s) =>
            (s.game.roster = Array.from({ length: 101 }, (_, i) => ({ ...bob(s), id: `d${i}` }))),
        ),
      ).toBeNull();
    });

    it('a deep nest or a long array within the size cap, quickly', () => {
      const deep = '['.repeat(20_000) + ']'.repeat(20_000);
      const wide = `{"v":1,"savedAt":0,"game":{"hordeNumber":1,"base":{"layers":[],"posts":[]},"stock":{},"tiers":[${'"wood",'.repeat(5000)}"wood"],"roster":[]}}`;
      const started = performance.now();
      expect(decodeSave(deep)).toBeNull();
      expect(decodeSave(wide)).toBeNull();
      expect(performance.now() - started).toBeLessThan(500);
    });

    it('long hostile text checks in linear time (no ReDoS)', () => {
      const started = performance.now();
      expect(hostile((s) => (s.game.roster[0].name = 'a'.repeat(40_000) + '!'))).toBeNull();
      expect(hostile((s) => (s.game.roster[0].id = 'a-'.repeat(20_000) + '!'))).toBeNull();
      expect(performance.now() - started).toBeLessThan(500);
    });
  });

  it('cuts a rest to 2 h past the save, never refusing it (clocks differ between devices)', () => {
    const save = hostile((s) => (s.game.roster[0].injuredUntil = NOW + 3 * RECOVERY_MS)) as Loose;
    expect(save.game.roster[0].injuredUntil).toBe(NOW + RECOVERY_MS);
    expect(hostile((s) => (s.game.roster[0].injuredUntil = 1e14))).toBeNull();
  });

  it('round-trips every loadout the game allows', () => {
    const loadouts: Loadout[] = [
      { primary: 'pistol', secondary: null, item: null },
      { primary: 'pistol', secondary: 'pistol', item: null },
      { primary: 'pistol', secondary: 'knife', item: null },
      { primary: 'pistol', secondary: 'knife', item: 'shield' },
      { primary: 'pistol', secondary: 'toolkit', item: null },
    ];
    for (const loadout of loadouts) {
      const g = played();
      g.roster[0]!.loadout = loadout;
      expect(decodeSave(encodeSave(g, NOW)), JSON.stringify(loadout)).toEqual({
        savedAt: NOW,
        game: g,
      });
    }
  });

  it('loads a save from before loadouts: each weapon becomes a pistol plus that weapon', () => {
    const old = hostile((s) => {
      const weapons = ['pistol', 'knife', 'toolkit'];
      s.game.roster.forEach((d: Loose, i: number) => {
        delete d.loadout;
        d.weapon = weapons[i];
      });
    }) as Loose;
    expect(old.game.roster.map((d: Loose) => d.loadout)).toEqual([
      { primary: 'pistol', secondary: null, item: null },
      { primary: 'pistol', secondary: 'knife', item: null },
      { primary: 'pistol', secondary: 'toolkit', item: null },
    ]);
    // A camp from before ID-010: three pistols, still three pistols.
    const pistols = hostile((s) => {
      for (const d of s.game.roster) {
        delete d.loadout;
        d.weapon = 'pistol';
      }
    }) as Loose;
    expect(pistols.game.roster.every((d: Loose) => d.loadout.secondary === null)).toBe(true);
    // Every old weapon was free: a specialised gun there is refused (ID-046).
    for (const never of ['smg', 'sniper', 'constructor']) {
      const forged = hostile((s) => {
        s.game.roster.forEach((d: Loose, i: number) => {
          delete d.loadout;
          d.weapon = i === 0 ? never : 'pistol';
        });
      });
      expect(forged, never).toBeNull();
    }
  });

  it('refuses loadouts the game does not allow, and mixed or hostile shapes', () => {
    const set = (loadout: unknown) => hostile((s) => (s.game.roster[0].loadout = loadout));
    // A blade or tool as primary; a shield without a blade.
    expect(set({ primary: 'knife', secondary: null, item: null })).toBeNull();
    expect(set({ primary: 'toolkit', secondary: 'pistol', item: null })).toBeNull();
    expect(set({ primary: 'pistol', secondary: null, item: 'shield' })).toBeNull();
    expect(set({ primary: 'pistol', secondary: 'toolkit', item: 'shield' })).toBeNull();
    expect(set({ primary: 'pistol', secondary: 'pistol', item: 'shield' })).toBeNull();
    // Exact shape: no missing, extra or prototype keys; an object, not a list.
    expect(set({ primary: 'pistol', secondary: null })).toBeNull();
    expect(set({ primary: 'pistol', secondary: null, item: null, ammo: 99 })).toBeNull();
    expect(set(['pistol', null, null])).toBeNull();
    expect(set('pistol')).toBeNull();
    expect(set(null)).toBeNull();
    const raw = encodeSave(played(), NOW).replace(
      '"primary"',
      '"__proto__":{"polluted":1},"primary"',
    );
    expect(decodeSave(raw)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // Old and new shapes never mix: both keys on one defender, or one of each in a roster.
    expect(hostile((s) => (s.game.roster[0].weapon = 'pistol'))).toBeNull();
    expect(
      hostile((s) => {
        delete s.game.roster[0].loadout;
        s.game.roster[0].weapon = 'knife';
      }),
    ).toBeNull();
    // An old weapon is read through the same allow-list.
    expect(
      hostile((s) => {
        for (const d of s.game.roster) {
          delete d.loadout;
          d.weapon = '__proto__';
        }
      }),
    ).toBeNull();
  });

  it('round-trips XP, the level and its bonus coming from it (ID-146)', () => {
    const g = played();
    g.roster[1]!.xp = 75;
    expect(decodeSave(encodeSave(g, NOW))).toEqual({ savedAt: NOW, game: g });
  });

  it('accepts the edges the rules allow', () => {
    expect(hostile((s) => (s.game.roster[0].injuredUntil = NOW + RECOVERY_MS))).not.toBeNull();
    expect(hostile((s) => (s.game.roster[0].name = "Mary-Jo O'Neil"))).not.toBeNull();
  });
});

describe('save: the armoury (design §6 Gear)', () => {
  const mil = (uid = 'h3'): OwnedWeapon => ({
    uid,
    base: 'pistol',
    rarity: 'military',
    affixes: [{ id: 'damage', value: 12 }],
  });
  /** A played game at horde 10: a Prototype toolkit in the armoury, Bob holding a Military Pistol. */
  function armed(): GameState {
    const g = { ...played(), hordeNumber: 10 };
    g.armoury = [
      {
        uid: 'h7',
        base: 'toolkit',
        rarity: 'prototype',
        affixes: [
          { id: 'repair', value: 25 },
          { id: 'fireRate', value: 5 },
        ],
      },
    ];
    g.roster[0]!.loadout.primary = mil();
    return g;
  }
  const encoded = (): Loose => JSON.parse(encodeSave(armed(), NOW));
  const load = (save: Loose): unknown => decodeSave(JSON.stringify(save));
  const tweaked = (change: (s: Loose) => void): unknown => {
    const save = encoded();
    change(save);
    return load(save);
  };

  it('round-trips owned weapons in the armoury and in hands', () => {
    expect(decodeSave(encodeSave(armed(), NOW))).toEqual({ game: armed(), savedAt: NOW });
  });

  it('round-trips the specialised guns, a sniper with a pierce affix in hands (ID-046)', () => {
    const g = armed();
    g.armoury.push(
      { uid: 'h4', base: 'shotgun', rarity: 'common', affixes: [] },
      { uid: 'h5', base: 'lmg', rarity: 'rusty', affixes: [] },
    );
    g.roster[0]!.loadout.primary = {
      uid: 'h8',
      base: 'sniper',
      rarity: 'military',
      affixes: [{ id: 'pierce', value: 1 }],
    };
    expect(decodeSave(encodeSave(g, NOW))).toEqual({ game: g, savedAt: NOW });
  });

  it('loads a save from before the armoury with an empty one', () => {
    const save = JSON.parse(encodeSave(played(), NOW));
    delete save.game.armoury;
    expect(load(save)).toEqual({ game: played(), savedAt: NOW });
  });

  it('refuses owned weapons the game could not have made', () => {
    const w = (s: Loose): Loose => s.game.armoury[0];
    const held = (s: Loose): Loose => s.game.roster[0].loadout.primary;
    const cases: [string, (s: Loose) => void][] = [
      ['unknown rarity', (s) => (w(s).rarity = 'epic')],
      ['look-alike rarity', (s) => (w(s).rarity = 'milіtary')],
      ['unknown base', (s) => (w(s).base = 'flamethrower')],
      ['prototype key', (s) => (w(s).base = '__proto__')],
      ['constructor as base', (s) => (w(s).base = 'constructor')],
      ['toString as base', (s) => (w(s).base = 'toString')],
      ['too few affixes', (s) => w(s).affixes.pop()],
      ['too many affixes', (s) => w(s).affixes.push({ id: 'damage', value: 5 })],
      ['affix twice', (s) => (w(s).affixes[1] = { id: 'repair', value: 10 })],
      ['affix that does not fit', (s) => (w(s).affixes[1] = { id: 'pierce', value: 1 })],
      ['unknown affix', (s) => (w(s).affixes[1] = { id: 'burning', value: 5 })],
      ['affix too big', (s) => (w(s).affixes[0].value = 26)],
      ['affix too small', (s) => (w(s).affixes[0].value = 9)],
      ['affix not whole', (s) => (w(s).affixes[0].value = 12.5)],
      ['affix as text', (s) => (w(s).affixes[0].value = '12')],
      ['affix extra key', (s) => (w(s).affixes[0].note = 'x')],
      ['weapon extra key', (s) => (w(s).owner = 'bob')],
      ['weapon missing key', (s) => delete w(s).affixes],
      ['uid from a horde not yet won', (s) => (w(s).uid = 'h10')],
      ['uid of another shape', (s) => (w(s).uid = 'pistol')],
      ['uid with a zero-width space', (s) => (w(s).uid = 'h\u200b7')],
      ['uid with a bidi override', (s) => (w(s).uid = '\u202eh7')],
      ['uid oversized', (s) => (w(s).uid = 'h' + '1'.repeat(10_000))],
      ['the same uid in the armoury and in hands', (s) => (w(s).uid = 'h3')],
      ['the same uid in two pairs of hands', (s) => (s.game.roster[1].loadout.primary = held(s))],
      ['held weapon that breaks the rules', (s) => (held(s).base = 'knife')],
      // A specialised gun is only ever an owned item: by id it would be free and unlimited.
      ['specialised gun held by id', (s) => (s.game.roster[0].loadout.primary = 'smg')],
      ['sniper held by id', (s) => (s.game.roster[1].loadout.primary = 'sniper')],
      [
        'specialised gun held by id as secondary',
        (s) => (s.game.roster[1].loadout.secondary = 'smg'),
      ],
      ['constructor held by id', (s) => (s.game.roster[1].loadout.primary = 'constructor')],
      ['toString held by id', (s) => (s.game.roster[1].loadout.secondary = 'toString')],
      ['armoury not a list', (s) => (s.game.armoury = { 0: w(s) })],
      ['armoury entry not an object', (s) => (s.game.armoury = ['h7'])],
      [
        'more than the cap',
        (s) => {
          // One over the most a save holds, each uid its own and each no newer than the horde.
          s.game.hordeNumber = MAX_OWNED + 10;
          s.game.armoury = Array.from({ length: MAX_OWNED + 1 }, (_, i) => ({
            uid: `h${i + 10}`,
            base: 'knife',
            rarity: 'rusty',
            affixes: [],
          }));
        },
      ],
    ];
    for (const [why, change] of cases) expect(tweaked(change), why).toBeNull();
    expect(load({ ...encoded(), game: { ...encoded().game, armoury: null } })).toBeNull();
  });

  it('refuses a polluted owned weapon and leaves Object.prototype alone', () => {
    const raw = encodeSave(armed(), NOW).replace(
      '"uid":"h7"',
      '"__proto__":{"polluted":1},"uid":"h7"',
    );
    expect(raw).toContain('__proto__');
    expect(decodeSave(raw)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('accepts the edges: a full armoury, a Relic, the last horde won', () => {
    expect(
      tweaked((s) => {
        s.game.armoury = Array.from({ length: OLD_ARMOURY - 1 }, (_, i) => ({
          uid: `h${i + 10}`,
          base: 'knife',
          rarity: 'relic',
          affixes: [
            { id: 'damage', value: 15 },
            { id: 'fireRate', value: 5 },
          ],
        }));
        s.game.hordeNumber = 100;
      }),
    ).not.toBeNull();
    expect(tweaked((s) => (s.game.armoury[0].uid = 'h9'))).not.toBeNull();
    // A full armoury of Relic toolkits (three affixes each) stays far under the size cap.
    const full = armed();
    full.armoury = Array.from({ length: OLD_ARMOURY - 1 }, (_, i) => ({
      uid: `h${i + 1000}`,
      base: 'toolkit' as const,
      rarity: 'relic' as const,
      affixes: [
        { id: 'damage' as const, value: 15 },
        { id: 'fireRate' as const, value: 15 },
        { id: 'repair' as const, value: 25 },
      ],
    }));
    full.hordeNumber = 2000;
    expect(decodeSave(encodeSave(full, NOW))).not.toBeNull();
    expect(encodeSave(full, NOW).length).toBeLessThan(MAX_SAVE_CHARS / 5);
  });
});

describe('save: the taller field (ID-047)', () => {
  const wood = (kind: 'wall' | 'gate', hp = kind === 'gate' ? 150 : 200) => ({
    kind,
    tier: 'wood',
    hp,
    maxHp: kind === 'gate' ? 150 : 200,
  });
  /** The 5-row starting base a v1 save held: gate on row 2, towers on rows 1 and 3. */
  const oldStart = () => ({
    layers: [
      { column: 0, slots: [wood('wall'), wood('wall'), wood('gate'), wood('wall'), wood('wall')] },
    ],
    posts: [
      { kind: 'tower', column: 0, row: 1 },
      { kind: 'tower', column: 0, row: 3 },
    ],
    turrets: [],
    traps: [],
  });
  /** `game` as a v1 save JSON with `base` in its place and only the building materials. */
  const v1 = (game: GameState, base: Loose): string =>
    JSON.stringify({
      v: 1,
      savedAt: NOW,
      game: { ...prePatrol(game), base, stock: oldStock(game) },
    });

  it('saves again as the current version and reloads the same', () => {
    const first = decodeSave(v1(crewGame(), oldStart()))!;
    const raw = encodeSave(first.game, NOW);
    expect(JSON.parse(raw).v).toBe(SAVE_VERSION);
    expect(decodeSave(raw)).toEqual({ game: first.game, savedAt: NOW });
  });

  it('loads through storage', () => {
    const s = memory();
    s.setItem(SAVE_KEY, v1(crewGame(), oldStart()));
    const loaded = loadSave(s);
    expect(loaded.rejected).toBe(false);
    expect(loaded.save?.game).toEqual(decodeSave(v1(crewGame(), oldStart()))!.game);
  });
});

describe('save: version 2', () => {
  it('still loads a version 2 save, which saves again as the current version', () => {
    const save = JSON.parse(encodeSave(played(), NOW));
    save.v = 2;
    save.game = prePatrol(played());
    save.game.stock = oldStock(played());
    delete save.game.perks;
    const loaded = decodeSave(JSON.stringify(save));
    expect(loaded?.game).toEqual(rolled(played())); // its new resources are all 0, as a v2 save loads them
    expect(JSON.parse(encodeSave(loaded!.game, NOW)).v).toBe(SAVE_VERSION);
  });
});

describe('save: resource inventory (ID-025)', () => {
  const raw = (v: number, game: Loose) => decodeSave(JSON.stringify({ v, savedAt: NOW, game }));
  const withStock = (stock: Loose) => ({ ...crewGame(), stock });
  const full = { scrap: 99 };

  it('refuses hostile counts and keys', () => {
    for (const scrap of [-1, 1.5, MAX_COUNT + 1, '5', null, NaN, Infinity, [5], { n: 5 }, true]) {
      expect(raw(SAVE_VERSION, withStock({ scrap })), String(scrap)).toBeNull();
    }
    expect(raw(SAVE_VERSION, withStock({ ...full, gold: 1 }))).toBeNull();
    expect(raw(SAVE_VERSION, withStock({ ...full, 'scrap\u200b': 1 }))).toBeNull();
    expect(raw(SAVE_VERSION, withStock({ ...full, '\u202escrap': 1 }))).toBeNull(); // bidi override
    expect(raw(SAVE_VERSION, withStock({ ...full, Scrap: 1 }))).toBeNull();
    expect(raw(SAVE_VERSION, withStock({ ...full, constructor: 1 }))).toBeNull();
    expect(raw(SAVE_VERSION, withStock(Object.entries(full)))).toBeNull();
    const proto = JSON.stringify({ v: SAVE_VERSION, savedAt: NOW, game: withStock(full) }).replace(
      '"scrap":99',
      '"scrap":99,"__proto__":{"polluted":1}',
    );
    expect(decodeSave(proto)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(raw(SAVE_VERSION, withStock({ scrap: MAX_COUNT }))?.game.stock.scrap).toBe(MAX_COUNT);
  });
});

describe('save: the camp (ID-033)', () => {
  /** A camp at level 3 (90 XP), 4 people. */
  function camped(): GameState {
    const g = played();
    return {
      ...g,
      roster: [...g.roster, { ...g.roster[0]!, id: 'recruit-1', name: 'Ava', injuredUntil: null }],
      camp: { xp: 90, recruits: 1 },
    };
  }
  const withCamp = (change: (camp: Loose, game: Loose) => void): unknown => {
    const save = JSON.parse(encodeSave(camped(), NOW));
    change(save.game.camp, save.game);
    return decodeSave(JSON.stringify(save));
  };

  it('round-trips a camp exactly', () => {
    expect(decodeSave(encodeSave(camped(), NOW))?.game).toEqual(camped());
  });

  it('loads a v6 save with a new camp, and refuses a v7 save without one', () => {
    const v6 = JSON.stringify({ v: 6, savedAt: NOW, game: preCamp(played()) });
    expect(decodeSave(v6)?.game.camp).toEqual(newCamp());
    expect(hostile((s) => delete s.game.camp)).toBeNull();
    expect(decodeSave(JSON.stringify({ v: 6, savedAt: NOW, game: played() }))).toBeNull();
  });

  it('a recruit count at or near its cap stops there and still reloads', () => {
    for (const recruits of [MAX_COUNT - 1, MAX_COUNT]) {
      const near = withCamp((c, g) => {
        Object.assign(c, { recruits });
        g.roster = g.roster.slice(0, 1);
      }) as { game: GameState };
      const after: GameState = {
        ...near.game,
        roster: [...near.game.roster, recruit(MAX_COUNT)],
        camp: { ...near.game.camp, recruits: MAX_COUNT },
      };
      expect(decodeSave(encodeSave(near.game, NOW))?.game.camp.recruits).toBe(recruits);
      expect(decodeSave(encodeSave(after, NOW))?.game).toEqual(after);
    }
  });

  it('refuses a camp the game could not have reached', () => {
    const cases: [string, (c: Loose, g: Loose) => void][] = [
      ['not an object', (c, g) => (g.camp = [c])],
      ['extra key', (c) => (c.extra = 1)],
      ['missing key', (c) => delete c.recruits],
      ['xp negative', (c) => (c.xp = -1)],
      ['xp too big', (c) => (c.xp = MAX_COUNT + 1)],
      ['xp NaN-ish', (c) => (c.xp = null)],
      ['recruits negative', (c) => (c.recruits = -1)],
      ['recruits fractional', (c) => (c.recruits = 1.5)],
      ['recruits as text', (c) => (c.recruits = '1')],
      ['recruits past the cap', (c) => (c.recruits = MAX_COUNT + 1)],
      ['recruit not counted', (c) => (c.recruits = 0)],
      [
        'more people than slots',
        (_, g) => {
          // Past the camp's bound (ID-066, ID-147).
          while (g.roster.length <= SQUAD_JOIN.max) {
            g.roster.push({
              ...g.roster[0],
              id: `extra-${'abcdefghijklmnopqrstuvwxyz'[g.roster.length % 26]}${g.roster.length}`,
            });
          }
        },
      ],
    ];
    for (const [name, change] of cases) expect(withCamp(change), name).toBeNull();
  });

  it('refuses a polluted camp and leaves Object.prototype alone', () => {
    const json = encodeSave(camped(), NOW);
    const from = '"camp":{';
    expect(json.includes(from)).toBe(true);
    expect(decodeSave(json.replace(from, `${from}"__proto__":{"polluted":1},`))).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('save: survivors (ID-032)', () => {
  /** Camp level 3, and two survivors who joined: one from a patrol, one from camp level 2. */
  function joined(): GameState {
    const g = played();
    return {
      ...g,
      hordeNumber: 3,
      roster: [...g.roster, ...joinedSurvivors()],
      camp: { xp: 90, recruits: 0 },
    };
  }
  const changed = (change: (game: Loose) => void): unknown => {
    const save = JSON.parse(encodeSave(joined(), NOW));
    change(save.game);
    return decodeSave(JSON.stringify(save));
  };

  it('round-trips survivors who joined', () => {
    expect(decodeSave(encodeSave(joined(), NOW))?.game).toEqual(joined());
  });

  it('refuses survivors the game could not have written', () => {
    const cases: [string, (g: Loose) => void][] = [
      [
        'a try past the last',
        (g) => {
          const { loadout } = g.roster[3];
          g.roster[3].id = 's5-2';
          loadout.primary.uid = 's5-2';
        },
      ],
      ['a joined survivor from a camp level not reached', (g) => (g.roster[4].id = 'c7')],
    ];
    for (const [why, change] of cases) expect(changed(change), why).toBeNull();
  });

  it('loads a survivor who joined and was dismissed, their weapon in the armoury', () => {
    const g = joined();
    const [s5, c2] = g.roster
      .slice(-2)
      .map(
        (d) =>
          [d.loadout.primary, d.loadout.secondary].find(
            (w) => typeof w === 'object' && w !== null,
          ) as OwnedWeapon,
      );
    const gone = { ...g, roster: g.roster.slice(0, -2), armoury: [...g.armoury, s5!, c2!] };
    expect(decodeSave(encodeSave(gone, NOW))?.game).toEqual(gone);
  });
});

describe('save: full-game patrol weapons (ID-029)', () => {
  const raw = (game: Loose, v: unknown = SAVE_VERSION) =>
    decodeSave(JSON.stringify({ v, savedAt: NOW, game }));
  const gun = (uid: string) => ({ uid, base: 'pistol', rarity: 'rusty', affixes: [] });
  const withUid = (uid: string) => ({
    ...crewGame(),
    hordeNumber: 6,
    armoury: [gun(uid)],
  });

  it('reads a patrol weapon uid up to the most three buildings can find, and no other', () => {
    expect(raw(withUid('p1-0'))).not.toBeNull();
    expect(raw(withUid('p1-9'))).not.toBeNull();
    expect(raw(withUid('p1-14'))).not.toBeNull();
    for (const uid of [
      'p1-15',
      'p1-010',
      'p1-01',
      'p1-1\u200b4',
      'p1-\u202e14',
      'p1-',
      'p1--1',
      `p1-${'1'.repeat(10_000)}`,
    ]) {
      expect(raw(withUid(uid)), uid.slice(0, 12)).toBeNull();
    }
  });

  it('round-trips a three-building haul of more than ten weapons', () => {
    const g: GameState = {
      ...crewGame(),
      hordeNumber: 6,
      armoury: Array.from({ length: 13 }, (_, k) => gun(`p1-${k}`)) as GameState['armoury'],
    };
    const back = decodeSave(encodeSave(g, NOW))?.game;
    expect(back).toEqual(g);
    expect(back!.armoury.map((w) => w.uid)).toContain('p1-12');
  });

  it('is version 35 (ID-377)', () => {
    expect(SAVE_VERSION).toBe(35);
  });
});
