// Design "Research Center: Logistics", Save (ID-334, ID-345): save version 33 (32 for the list itself). Card Block's list (`cardBlock`) is an
// array of card ids in `BLOCK_POOL` order, written only while non-empty. The reader is an allow-list: it
// keeps exact strings that are in `BLOCK_POOL`, at most 6, in pool order, and reads anything else as none
// without ever refusing the save; so does a list whose node is not in the cleaned `tech`. A v31 or older
// save has none, and one marked so that carries the key is refused (it never wrote one).
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { SQUAD_CAP } from '../core/data.ts';
import { CARD_BLOCK } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import { cleanBlocks, toggleBlock } from '../core/cardblock.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { BLOCK_POOL, SQUAD_CARDS } from '../core/hordeonly.ts';
import { UPGRADES } from '../core/cards.ts';
import { exportCode, importCode } from './code.ts';
import { decodeSave, encodeSave, MAX_SAVE_CHARS, SAVE_VERSION } from './save.ts';
import { NOW } from './testing.ts';

/** A parsed save, poked at freely to build hostile ones. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

const ALL: NonNullable<GameState['tech']> = ['card-block', 'card-block-1', 'card-block-2'];
/** A camp that owns all three Card Block tiers (the cap is 6), in table order as a save writes it. */
function camp(tech: GameState['tech'] = ALL): GameState {
  const g = newGame('horde');
  const all = Array.from({ length: SQUAD_CAP }, (_, i) => recruit(i + 1));
  return {
    ...g,
    hordeNumber: 4,
    roster: all,
    camp: { ...g.camp, recruits: all.length },
    ...(tech ? { tech } : {}),
  };
}

/** Levelled cards of the plain pool. */
const LEVELLED = SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null);
const SIX = LEVELLED.slice(0, CARD_BLOCK.tiers[0].cap);
const ch = (code: number): string => String.fromCharCode(code);

/** Orders card ids as the pool does. */
const byPool = (a: string, b: string): number =>
  BLOCK_POOL.indexOf(a as UpgradeId) - BLOCK_POOL.indexOf(b as UpgradeId);

const withBlocks = (ids: readonly UpgradeId[], g = camp()): GameState => {
  let game = g;
  for (const id of ids) {
    const r = toggleBlock(game, id, BLOCK_POOL);
    if (!r.ok) throw new Error(r.code);
    game = r.game;
  }
  return game;
};

function reread(game: GameState, change: (g: Loose) => void = () => {}, v = SAVE_VERSION) {
  const save = JSON.parse(encodeSave(game, NOW));
  save.v = v;
  change(save.game);
  return decodeSave(JSON.stringify(save));
}

/** What `cardBlock` loads as from a payload (none is the absent key), the rest of the save intact. */
function loaded(value: unknown, g = camp()): readonly string[] {
  const back = reread(g, (j) => {
    j.cardBlock = value;
  });
  expect(back, 'the save is not refused').not.toBeNull();
  expect(back!.game.roster).toEqual(g.roster);
  expect(back!.game.tech).toEqual(g.tech);
  expect(Object.getPrototypeOf(back!.game)).toBe(Object.prototype);
  expect(({} as Loose).polluted).toBeUndefined();
  return back!.game.cardBlock ?? [];
}

describe('save: Card Block (ID-334)', () => {
  it('came in at version 32 (the tiers made it 33)', () => {
    expect(SAVE_VERSION).toBe(33);
    expect(JSON.parse(encodeSave(camp(), NOW)).v).toBe(33);
  });

  it('a list round-trips byte for byte, twice, and through the backup code', () => {
    const g = withBlocks(SIX);
    expect(JSON.parse(encodeSave(g, NOW)).game.cardBlock).toEqual(SIX);
    const back = reread(g);
    expect(back?.game).toEqual(g);
    expect(reread(back!.game)?.game).toEqual(g);
    const code = exportCode(encodeSave(g, NOW));
    expect(code.length).toBeLessThan(MAX_SAVE_CHARS);
    const imported = importCode(code);
    expect(imported.ok && imported.save.game.cardBlock).toEqual(SIX);
  });

  it('is absent while empty, in the written save and the loaded game', () => {
    const none = camp();
    expect('cardBlock' in JSON.parse(encodeSave(none, NOW)).game).toBe(false);
    expect('cardBlock' in reread(none)!.game).toBe(false);
    const cleared = withBlocks([SIX[0]!, SIX[0]!]);
    expect('cardBlock' in JSON.parse(encodeSave(cleared, NOW)).game).toBe(false);
  });

  it('an older save has none, and a game without the node never writes it', () => {
    expect('cardBlock' in reread(camp(), () => {}, 31)!.game).toBe(false);
    expect('cardBlock' in JSON.parse(encodeSave(camp(), NOW)).game).toBe(false);
  });

  it('a v31 or older save that carries the key is refused (it never wrote one); a v32 one is read', () => {
    for (const v of [31, 30, 29, 20, 1])
      expect(
        reread(camp(), (j) => (j.cardBlock = [SIX[0]]), v),
        String(v),
      ).toBeNull();
    expect(reread(camp(), (j) => (j.cardBlock = [SIX[0]]), 32)?.game.cardBlock).toEqual([SIX[0]]);
    expect(reread(camp(), (j) => (j.cardBlock = [SIX[0]]), 33)?.game.cardBlock).toEqual([SIX[0]]);
  });

  it('a list whose node is not in the cleaned tech loads empty and does not refuse the save', () => {
    for (const tech of [
      undefined,
      [] as string[],
      ['bulk-upgrade'],
      ['card-bloc'],
      ['card-block'],
    ]) {
      const back = reread(camp(), (j) => {
        j.cardBlock = [SIX[0]];
        if (tech === undefined) delete j.tech;
        else j.tech = tech;
      });
      expect(back, String(tech)).not.toBeNull();
      expect('cardBlock' in back!.game, String(tech)).toBe(false);
    }
  });

  it.each([
    ['null', null],
    ['a number', 7],
    ['the text of a card', 'ricochet'],
    ['true', true],
    ['an empty object', {}],
    ['an array-like object', { length: 3, 0: 'ricochet', 1: 'sharpshooter' }],
    ['an object keyed by card', { ricochet: true }],
    ['a __proto__ object', JSON.parse('{"__proto__":{"polluted":true},"0":"ricochet"}')],
    ['a nested array', [['ricochet']]],
    ['an array of arrays of text', [['ricochet'], ['sharpshooter']]],
  ])('%s loads as none', (_, value) => {
    expect(loaded(value)).toEqual([]);
  });

  it('a sparse array and an array with extra keys are read by index only (the reader, called directly)', () => {
    const tech = ['card-block' as const];
    // JSON can't make a hole or an extra key, so the reader gets values it could not be sent.
    // eslint-disable-next-line no-sparse-arrays
    expect(cleanBlocks([, 'ricochet', , 'sharpshooter'], tech, BLOCK_POOL)).toEqual(
      ['ricochet', 'sharpshooter'].sort(byPool),
    );
    const extra: Loose = ['ricochet'];
    extra.sharpshooter = 'sharpshooter';
    extra.__proto__ = { 0: 'rapid-fire' };
    expect(cleanBlocks(extra, tech, BLOCK_POOL)).toEqual(['ricochet']);
  });

  it.each([
    ['numbers', [1, 2, 3]],
    ['null and zero', [null, 0, false]],
    ['objects with a toString', [{ toString: () => 'ricochet' }]],
    ['a box around the text', [{ id: 'ricochet' }]],
    ['__proto__', ['__proto__']],
    ['constructor', ['constructor']],
    ['toString', ['toString']],
    ['hasOwnProperty', ['hasOwnProperty']],
    ['an empty text', ['']],
    ['upper case', ['RICOCHET']],
    ['a capital first letter', ['Ricochet']],
    ['padded text', [' ricochet ', 'ricochet\n']],
    ['a bidi override', [ch(0x202e) + 'ricochet']],
    ['a zero-width space', ['rico' + ch(0x200b) + 'chet']],
    ['a Cyrillic look-alike', ['ricoch' + ch(0x435) + 't']],
    ['a decomposed form', ['ricoche' + ch(0x301) + 't']],
    ['a long text', ['x'.repeat(30_000)]],
    ['a long text that starts right', ['ricochet' + 'x'.repeat(30_000)]],
  ])('an array of %s keeps nothing', (_, value) => {
    expect(loaded(value)).toEqual([]);
  });

  it('a million-character entry (past the save size limit, so the reader called directly) keeps nothing', () => {
    const tech = ['card-block' as const];
    expect(cleanBlocks(['x'.repeat(1_000_000)], tech, BLOCK_POOL)).toEqual([]);
    expect(cleanBlocks(['ricochet' + 'x'.repeat(1_000_000)], tech, BLOCK_POOL)).toEqual([]);
    expect(
      decodeSave(
        JSON.stringify({
          v: SAVE_VERSION,
          savedAt: NOW,
          game: { cardBlock: ['x'.repeat(1_000_000)] },
        }),
      ),
    ).toBeNull();
  });

  it('a legacy reinforce or sandbags block loads as a block on bulwark, once, beside hostile entries (ID-351)', () => {
    for (const legacy of [
      ['reinforce'],
      ['sandbags'],
      ['sandbags', 'reinforce', 'bulwark', 'reinforce'],
      ['__proto__', 'reinforce', 7, null, 'Sandbags', { toString: 'sandbags' }, 'constructor'],
      ['bulwark', 'reinforce\u{200B}', '\u{202E}sandbags', 'Reinforce'],
    ])
      expect(loaded(legacy), JSON.stringify(legacy)).toEqual(['bulwark']);
    expect(loaded(['reinforce', 'ricochet'])).toEqual(['ricochet', 'bulwark'].sort(byPool));
    expect(BLOCK_POOL).toContain('bulwark');
    expect(BLOCK_POOL).not.toContain('reinforce');
    expect(BLOCK_POOL).not.toContain('sandbags');
  });

  it('a legacy kevlar-vests or first-aid-kits block loads as a block on vests-medkits, once, beside hostile entries (ID-354)', () => {
    for (const legacy of [
      ['kevlar-vests'],
      ['first-aid-kits'],
      ['first-aid-kits', 'kevlar-vests', 'vests-medkits', 'kevlar-vests'],
      [
        '__proto__',
        'kevlar-vests',
        7,
        null,
        'First Aid Kits',
        { toString: 'first-aid-kits' },
        'constructor',
      ],
      ['vests-medkits', 'kevlar-vests\u{200B}', '\u{202E}first-aid-kits', 'Kevlar-Vests'],
      ['hasOwnProperty', 'toString', 'valueOf', 'kevlar-vests'],
    ])
      expect(loaded(legacy), JSON.stringify(legacy)).toEqual(['vests-medkits']);
    // The two legacy ids and the new one fill a single slot, not three.
    expect(loaded(['kevlar-vests', 'first-aid-kits', 'ricochet'])).toEqual(
      ['ricochet', 'vests-medkits'].sort(byPool),
    );
    expect(loaded(['first-aid-kits', 'reinforce'])).toEqual(
      ['bulwark', 'vests-medkits'].sort(byPool),
    );
    expect(BLOCK_POOL).toContain('vests-medkits');
    expect(BLOCK_POOL).not.toContain('kevlar-vests');
    expect(BLOCK_POOL).not.toContain('first-aid-kits');
  });

  it('a legacy patch-up or field-repairs block loads as a block on repair-crew, once, beside hostile entries (ID-352)', () => {
    for (const legacy of [
      ['patch-up'],
      ['field-repairs'],
      ['field-repairs', 'patch-up', 'repair-crew', 'patch-up'],
      ['__proto__', 'patch-up', 7, null, 'Patch Up', { toString: 'field-repairs' }, 'constructor'],
      ['repair-crew', 'patch-up\u{200B}', '\u{202E}field-repairs', 'Field-Repairs'],
      ['hasOwnProperty', 'toString', 'valueOf', 'field-repairs'],
    ])
      expect(loaded(legacy), JSON.stringify(legacy)).toEqual(['repair-crew']);
    // The two legacy ids and the new one fill a single slot, not three.
    expect(loaded(['patch-up', 'field-repairs', 'ricochet'])).toEqual(
      ['ricochet', 'repair-crew'].sort(byPool),
    );
    expect(BLOCK_POOL).toContain('repair-crew');
    expect(BLOCK_POOL).not.toContain('patch-up');
    expect(BLOCK_POOL).not.toContain('field-repairs' as never);
  });

  it('keeps the valid ids beside garbage, once each, in pool order', () => {
    const [a, b] = [SIX[1]!, SIX[0]!];
    expect(loaded([a, 7, null, b, a, 'nope', {}])).toEqual([SIX[0], SIX[1]]);
  });

  it('reads at most 6: 7 or more valid ids in reverse order keep the first 6 in pool order', () => {
    const many = LEVELLED.slice(0, 9);
    expect(loaded([...many].reverse())).toEqual(many.slice(0, 6));
    expect(loaded(many)).toEqual(many.slice(0, 6));
  });

  it('2,500 copies of one id are one id; 6 valid ids followed by garbage keep the 6', () => {
    expect(loaded(new Array(2 * BLOCK_POOL.length).fill(SIX[0]))).toEqual([SIX[0]]);
    expect(loaded([...SIX, ...Array.from({ length: 40 }, (_, i) => `junk-${i}`)])).toEqual(SIX);
  });

  it('a payload longer than twice the pool is none, checked before any entry is read', () => {
    expect(loaded(new Array(2 * BLOCK_POOL.length + 1).fill(SIX[0]))).toEqual([]);
    // A million entries, none read: the length check refuses it first.
    let reads = 0;
    const trap = new Proxy([] as unknown[], {
      get(t, key, r) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads += 1;
        return Reflect.get(t, key, r);
      },
    });
    trap.length = 1_000_000;
    expect(Array.isArray(trap)).toBe(true);
    expect(cleanBlocks(trap, ['card-block'], BLOCK_POOL)).toEqual([]);
    expect(reads).toBe(0);
  });

  it('keeps a repeatable card (blockable, as Ban allows) and a mode and a Tier 4 card; drops a survivor, a power card and a tech node id', () => {
    const repeatable = SQUAD_CARDS.find((id) => UPGRADES[id].levels === null)!;
    const mode = BLOCK_POOL.at(-5)!;
    const tier4 = BLOCK_POOL.at(-1)!;
    expect(loaded([repeatable, mode, tier4])).toEqual([repeatable, mode, tier4].sort(byPool));
    for (const out of [
      'recruit-1',
      'recruit',
      'tank-power',
      'power',
      'card-block',
      'extra-ban-1',
      'auto-best-gun',
    ])
      expect(loaded([out]), out).toEqual([]);
  });

  it('a hostile key beside it does not slip through, and an oversized save is still refused whole', () => {
    expect(reread(camp(), (j) => (j.cardBlock2 = [SIX[0]]))).toBeNull();
    const big = JSON.stringify({
      v: SAVE_VERSION,
      savedAt: NOW,
      game: { pad: 'x'.repeat(MAX_SAVE_CHARS) },
    });
    expect(decodeSave(big)).toBeNull();
  });

  it('a loaded id is the pool’s own text, never the payload’s (so its name is the table’s)', () => {
    const back = loaded(['ricochet', 'ricochet' + ch(0), 'x'.repeat(50)]);
    for (const id of back) expect(BLOCK_POOL).toContain(id);
  });
});

describe('save: Card Block in three tiers (ID-345)', () => {
  const FIRST: NonNullable<GameState['tech']> = ['card-block-1'];
  const SECOND: NonNullable<GameState['tech']> = ['card-block-1', 'card-block-2'];

  it('round-trips each tier, with its blocks, in version 33', () => {
    for (const [tech, n] of [
      [FIRST, 2],
      [SECOND, 4],
      [ALL, 6],
    ] as const) {
      const g = withBlocks(SIX.slice(0, n), camp(tech));
      expect(reread(g)?.game, String(n)).toEqual(g);
      expect(reread(g)?.game.tech).toEqual(tech);
    }
  });

  it('a list over the owned tier’s cap is cut to the cap, in pool order', () => {
    expect(loaded([...SIX].reverse(), camp(FIRST))).toEqual(SIX.slice(0, 2));
    expect(loaded([...SIX].reverse(), camp(SECOND))).toEqual(SIX.slice(0, 4));
    expect(loaded([...SIX].reverse(), camp(ALL))).toEqual(SIX);
    expect(loaded(LEVELLED.slice(0, 20), camp(FIRST))).toEqual(SIX.slice(0, 2));
  });

  it('cleanBlocks reads the cap off the tier owned, and none without one', () => {
    expect(cleanBlocks(SIX, ['card-block-1'], BLOCK_POOL)).toEqual(SIX.slice(0, 2));
    expect(cleanBlocks(SIX, ['card-block-1', 'card-block-2'], BLOCK_POOL)).toEqual(SIX.slice(0, 4));
    expect(cleanBlocks(SIX, [...ALL], BLOCK_POOL)).toEqual(SIX);
    expect(cleanBlocks(SIX, [], BLOCK_POOL)).toEqual([]);
  });

  it('a v32 save owning card-block loads owning I, II and III, with its 6 blocks kept', () => {
    const old = withBlocks(SIX, camp(['card-block']));
    // What v32 wrote: only the one node (it is dropped by the v33 reader's own rules once re-encoded, so poke it in).
    const back = reread(old, (j) => (j.tech = ['card-block']), 32);
    expect(back).not.toBeNull();
    expect(back!.game.tech).toEqual(['card-block', 'card-block-1', 'card-block-2']);
    expect(back!.game.cardBlock).toEqual(SIX);
  });

  it('a v32 save owning nothing of Card Block loads owning none, and a v32 list without the node is none', () => {
    const back = reread(camp(['bulk-upgrade']), (j) => (j.cardBlock = [SIX[0]]), 32);
    expect(back!.game.tech).toEqual(['bulk-upgrade']);
    expect('cardBlock' in back!.game).toBe(false);
  });

  it('a v32 save listing tiers it never had loses them; one listing only I and II is not given III', () => {
    const back = reread(camp(), (j) => (j.tech = ['card-block-1', 'card-block-2']), 32);
    expect(back!.game.tech).toBeUndefined();
    const same = reread(camp(), (j) => (j.tech = ['card-block-1', 'card-block-2']), 33);
    expect(same!.game.tech).toEqual(['card-block-1', 'card-block-2']);
  });

  it('a tier whose prerequisite is missing is dropped (III needs II needs I), the save kept', () => {
    for (const [tech, want] of [
      [['card-block'], undefined],
      [['card-block', 'card-block-2'], undefined],
      [['card-block', 'card-block-1'], ['card-block-1']],
      [['card-block-2'], undefined],
      [
        ['card-block-2', 'card-block-1'],
        ['card-block-1', 'card-block-2'],
      ],
    ] as const) {
      const back = reread(camp(), (j) => (j.tech = [...tech]), 33);
      expect(back, tech.join()).not.toBeNull();
      expect(back!.game.tech, tech.join()).toEqual(want);
    }
  });

  it('hostile payloads beside the tiers never refuse the save or grant a tier', () => {
    for (const tech of [
      ['card-block-3'],
      ['Card-Block-1'],
      ['card-block-1 '],
      ['card-block-1' + ch(0x200b)],
      ['card-block-1'.replace('c', ch(0x0441))],
      [ch(0x202e) + 'card-block-1'],
      [{ toString: () => 'card-block-1' }],
      [['card-block-1']],
      [1, null, true],
      JSON.parse('["__proto__","constructor","card-block-1"]'),
      Array.from({ length: 300 }, () => 'card-block-2'),
    ]) {
      const back = reread(camp(), (j) => (j.tech = tech), 33);
      expect(back, JSON.stringify(tech).slice(0, 40)).not.toBeNull();
      const got = back!.game.tech ?? [];
      // Only the exact ids with their prerequisites survive: II alone (no I) never loads.
      for (const id of got) expect(['card-block-1']).toContain(id);
    }
    expect(({} as Loose).polluted).toBeUndefined();
  });

  it('a list that is hostile is cleaned with the tiers as it is without them', () => {
    expect(loaded(null, camp(FIRST))).toEqual([]);
    expect(loaded('ricochet', camp(FIRST))).toEqual([]);
    expect(loaded([{ toString: () => 'ricochet' }], camp(FIRST))).toEqual([]);
    expect(loaded(new Array(2 * BLOCK_POOL.length + 1).fill(SIX[0]), camp(FIRST))).toEqual([]);
  });
});
