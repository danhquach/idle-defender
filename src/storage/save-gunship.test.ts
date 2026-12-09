// ID-291: Gunship Run in the save (v34). `tech` is read first; a pick naming a skill whose node is not
// researched is dropped (the save still loads), an empty result falls back to Airstrike, a pick saved empty
// stays empty; hostile picks and tech lists are refused or dropped, never trusted.
import { describe, expect, it } from 'vitest';
import { SKILL_IDS } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import { SKILL_NODES, TECH_IDS, type TechId } from '../core/techdata.ts';
import { decodeSave, encodeSave, SAVE_VERSION } from './save.ts';
import { NOW } from './testing.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

const cp = (...n: number[]): string => String.fromCodePoint(...n);

const base = (pick: GameState['skillPick'], tech: TechId[] = []): GameState => ({
  ...newGame('horde'),
  skillPick: pick,
  ...(tech.length > 0 ? { tech } : {}),
});

function reread(game: GameState, change: (g: Loose) => void = () => {}, v: number = SAVE_VERSION) {
  const save = JSON.parse(encodeSave(game, NOW));
  change(save.game);
  save.v = v;
  return decodeSave(JSON.stringify(save));
}

describe('save v34: Gunship Run and the Skills nodes (ID-291)', () => {
  it('is version 34, and a pick with the unlock round-trips', () => {
    expect(SAVE_VERSION).toBe(34);
    expect(SKILL_NODES[0]).toBe('gunship');
    // The nine come after every id an older save can hold (appended only), each a known id.
    const first = TECH_IDS.indexOf('gunship');
    expect(SKILL_NODES.every((id) => TECH_IDS.indexOf(id) >= first)).toBe(true);
    expect(new Set(SKILL_NODES).size).toBe(9);
    const g = base(['airstrike', 'gunship'], ['gunship', 'gunship-ready-1', 'airstrike-fire-1']);
    const back = decodeSave(encodeSave(g, NOW))!.game;
    expect(back.skillPick).toEqual(['airstrike', 'gunship']);
    expect(back.tech).toEqual(['gunship', 'gunship-ready-1', 'airstrike-fire-1']);
  });

  it('every skill alone round-trips with its unlock, and the empty pick stays empty', () => {
    for (const k of SKILL_IDS) {
      const g = base([k], ['gunship']);
      expect(decodeSave(encodeSave(g, NOW))?.game.skillPick).toEqual([k]);
    }
    expect(decodeSave(encodeSave(base([], ['gunship']), NOW))?.game.skillPick).toEqual([]);
  });

  it('a Gunship pick without its node is dropped and the save still loads', () => {
    expect(reread(base(['gunship']))?.game.skillPick).toEqual(['airstrike']);
    expect(reread(base(['gunship', 'airstrike']))?.game.skillPick).toEqual(['airstrike']);
    expect(reread(base(['airstrike', 'gunship']))?.game.skillPick).toEqual(['airstrike']);
  });

  it('a Gunship node without its unlock is dropped from tech and so is the pick', () => {
    const g = base(['gunship'], ['gunship', 'gunship-ready-1']);
    const back = reread(g, (x) => (x.tech = ['gunship-ready-1']))!.game;
    expect(back.tech ?? []).toEqual([]);
    expect(back.skillPick).toEqual(['airstrike']);
  });

  it('a second tier without its first is dropped; the Airstrike nodes need no unlock', () => {
    const back = reread(
      base(['airstrike']),
      (x) => (x.tech = ['airstrike-ready-2', 'airstrike-fire-1']),
    )!;
    expect(back.game.tech).toEqual(['airstrike-fire-1']);
  });

  it('a pick saved empty stays empty, even with nothing researched', () => {
    expect(reread(base([]))?.game.skillPick).toEqual([]);
  });

  it('a v33 save loads with none of the nodes and no Gunship pick', () => {
    const g = base(['gunship'], ['gunship', 'airstrike-ready-1']);
    const back = reread(g, () => {}, 33)!.game;
    expect(back.tech ?? []).toEqual([]);
    expect(back.skillPick).toEqual(['airstrike']);
    expect(JSON.parse(encodeSave(back, NOW)).v).toBe(SAVE_VERSION);
  });

  it('refuses hostile picks: unknown, look-alike, prototype, twice, too many, mistyped, huge', () => {
    const g = base(['airstrike'], ['gunship']);
    const bad: unknown[] = [
      ['Gunship'],
      [' gunship'],
      ['gunship' + cp(0x200b)],
      [cp(0x202e) + 'gunship'],
      ['gunsh' + cp(0x456) + 'p'], // Cyrillic i
      ['gunsh' + cp(0xff49) + 'p'], // full-width i
      ['gunship-ready-1'],
      ['__proto__'],
      ['constructor'],
      ['gunship', 'gunship'],
      ['airstrike', 'gunship', 'airstrike'],
      ['airstrike', 'gunship', 'gunship'],
      new Array(10_000).fill('gunship'),
      ['x'.repeat(100_000)],
      [1],
      [null],
      [['gunship']],
      [{ gunship: true }],
      'gunship',
      { 0: 'gunship', length: 1 },
    ];
    for (const v of bad) {
      expect(
        reread(g, (x) => (x.skillPick = v)),
        JSON.stringify(v).slice(0, 40),
      ).toBeNull();
    }
  });

  it('drops hostile tech entries without refusing, keeps only exact ids, and never pollutes', () => {
    const g = base(['airstrike']);
    const junk = [
      'gunship' + cp(0x200b),
      'Gunship',
      'gunsh' + cp(0x456) + 'p',
      cp(0x202e) + 'gunship',
      '__proto__',
      'constructor',
      1,
      null,
      { id: 'gunship' },
      ['gunship'],
    ];
    const back = reread(g, (x) => (x.tech = [...junk, 'gunship', 'gunship']))!.game;
    expect(back.tech).toEqual(['gunship']);
    expect(({} as Record<string, unknown>).gunship).toBeUndefined();
    // Not a list at all: none researched.
    for (const v of [null, 'gunship', { 0: 'gunship', length: 1 }, 7]) {
      expect(reread(g, (x) => (x.tech = v))?.game.tech ?? []).toEqual([]);
    }
  });

  it('an oversized tech list costs nothing and keeps only the real nodes in table order', () => {
    const g = base(['airstrike']);
    const huge = new Array(2500).fill('gunship');
    const back = reread(g, (x) => (x.tech = huge))!.game;
    expect(back.tech).toEqual(['gunship']);
    const all = [...SKILL_NODES].reverse();
    expect(reread(g, (x) => (x.tech = all))?.game.tech).toEqual([...SKILL_NODES]);
  });

  it('a prototype-smuggled pick or tech is refused and leaves Object.prototype alone', () => {
    const raw = encodeSave(base([]), NOW).replace(
      '"skillPick":[]',
      '"skillPick":[],"__proto__":{"skillPick":["gunship"],"tech":["gunship"]}',
    );
    expect(raw).toContain('__proto__');
    expect(decodeSave(raw)).toBeNull();
    expect(({} as Record<string, unknown>).skillPick).toBeUndefined();
    expect(({} as Record<string, unknown>).tech).toBeUndefined();
  });
});
