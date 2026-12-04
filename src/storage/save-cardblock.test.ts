// Design "Research Center: Logistics", Save (ID-334): save version 32. Card Block's list (`cardBlock`) is an
// array of card ids in `BLOCK_POOL` order, written only while non-empty. The reader is an allow-list: it
// keeps exact strings that are in `BLOCK_POOL`, at most 6, in pool order, and reads anything else as none
// without ever refusing the save; so does a list whose node is not in the cleaned `tech`. A v31 or older
// save has none, and one marked so that carries the key is refused (it never wrote one).
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { CARD_BLOCK, SQUAD_CAP } from '../core/data.ts';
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

function camp(tech: GameState['tech'] = ['card-block']): GameState {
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
const SIX = LEVELLED.slice(0, CARD_BLOCK.max);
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
  it('came in at version 32', () => {
    expect(SAVE_VERSION).toBe(32);
    expect(JSON.parse(encodeSave(camp(), NOW)).v).toBe(32);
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
  });

  it('a list whose node is not in the cleaned tech loads empty and does not refuse the save', () => {
    for (const tech of [undefined, [] as string[], ['bulk-upgrade'], ['card-bloc']]) {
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
