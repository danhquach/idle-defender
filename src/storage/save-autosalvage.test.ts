// Design "Research Center: Logistics", Save (ID-318): save version 30. Auto Salvage's setting
// (`autoSalvage`) is saved only while set: exactly 'rusty', 'common' or 'military'. Any other value,
// hostile or not, loads with it off and copies nothing, and never refuses the save; so does a value
// whose node is not in the cleaned `tech`. A v29 or older save has it off, and one marked so that
// carries the key is refused (it never wrote one).
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { AUTO_SALVAGE, SQUAD_CAP } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import { setAutoSalvage } from '../core/autosalvage.ts';
import { decodeSave, encodeSave, MAX_SAVE_CHARS, SAVE_VERSION } from './save.ts';
import { NOW } from './testing.ts';

/** A parsed save, poked at freely to build hostile ones. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

function camp(tech: GameState['tech'] = ['auto-salvage']): GameState {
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

const withSetting = (value: string | null, g = camp()): GameState => {
  const r = setAutoSalvage(g, value);
  if (!r.ok) throw new Error(r.code);
  return r.game;
};

function reread(game: GameState, change: (g: Loose) => void = () => {}, v = SAVE_VERSION) {
  const save = JSON.parse(encodeSave(game, NOW));
  save.v = v;
  change(save.game);
  return decodeSave(JSON.stringify(save));
}

describe('save: Auto Salvage (ID-318)', () => {
  it('came in at version 30 (Auto Best Gun, ID-319, is 31)', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(30);
  });

  it.each(AUTO_SALVAGE)('%s round-trips and survives a reload', (value) => {
    const on = withSetting(value);
    expect(JSON.parse(encodeSave(on, NOW)).game.autoSalvage).toBe(value);
    const back = reread(on);
    expect(back?.game.autoSalvage).toBe(value);
    expect(back?.game).toEqual(on);
    // And a second round trip of what was loaded.
    expect(reread(back!.game)?.game.autoSalvage).toBe(value);
  });

  it('Off writes no field, and loads with none', () => {
    const off = withSetting(null);
    expect('autoSalvage' in JSON.parse(encodeSave(off, NOW)).game).toBe(false);
    expect('autoSalvage' in reread(off)!.game).toBe(false);
    const was = withSetting('common');
    const cleared = withSetting('off', was);
    expect('autoSalvage' in JSON.parse(encodeSave(cleared, NOW)).game).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', 1],
    ['0', 0],
    ['null', null],
    ['a number for the index of a rarity', 2],
    ['the text "off"', 'off'],
    ['an empty text', ''],
    ['capitals', 'Rusty'],
    ['a trailing space', 'rusty '],
    ['another rarity', 'prototype'],
    ['a rarity above Military', 'relic'],
    ['Legendary', 'legendary'],
    ['an object', { rusty: true }],
    ['a __proto__ object', JSON.parse('{"__proto__":{"polluted":true},"on":true}')],
    ['an array', ['rusty']],
    ['a long text', 'x'.repeat(40_000)],
    ['a long text that starts right', 'rusty' + 'y'.repeat(40_000)],
    ['look-alike text', 'rust' + String.fromCharCode(0x443)],
    ['bidi text', String.fromCharCode(0x202e) + 'rusty'],
    ['zero-width text', 'rus' + String.fromCharCode(0x200b) + 'ty'],
    ['a constructor key', 'constructor'],
    ['a prototype key', '__proto__'],
  ])('%s loads with Auto Salvage off and the rest of the save intact', (_, value) => {
    const g = camp();
    const back = reread(g, (j) => {
      j.autoSalvage = value;
    });
    expect(back).not.toBeNull();
    expect('autoSalvage' in back!.game).toBe(false);
    expect(back!.game.roster).toEqual(g.roster);
    expect(back!.game.tech).toEqual(['auto-salvage']);
    expect(Object.getPrototypeOf(back!.game)).toBe(Object.prototype);
    expect(({} as Loose).autoSalvage).toBeUndefined();
  });

  it('a value whose node is not researched reads as off (the node is checked on the cleaned tech)', () => {
    const g = camp();
    for (const tech of [undefined, [] as string[], ['bulk-upgrade']]) {
      const back = reread(g, (j) => {
        j.autoSalvage = 'military';
        if (tech === undefined) delete j.tech;
        else j.tech = tech;
      });
      expect(back, String(tech)).not.toBeNull();
      expect('autoSalvage' in back!.game).toBe(false);
    }
    // An unknown id in the tech list is dropped, so it never counts either.
    const junk = reread(g, (j) => {
      j.autoSalvage = 'rusty';
      j.tech = ['auto-salvag'];
    });
    expect('autoSalvage' in junk!.game).toBe(false);
  });

  it('a v29 save has it off, and one marked so that carries the key is refused (it never wrote one)', () => {
    expect('autoSalvage' in reread(camp(), () => {}, 29)!.game).toBe(false);
    expect(reread(camp(), (j) => (j.autoSalvage = 'rusty'), 29)).toBeNull();
    expect(reread(camp(), (j) => (j.autoSalvage = 'rusty'), 20)).toBeNull();
    expect(reread(camp(), (j) => (j.autoSalvage = 'rusty'), 30)?.game.autoSalvage).toBe('rusty');
  });

  it('a hostile key beside it does not slip through, and an oversized save is still refused whole', () => {
    expect(reread(camp(), (j) => (j.autoSalvage2 = 'rusty'))).toBeNull();
    const big = JSON.stringify({
      v: SAVE_VERSION,
      savedAt: NOW,
      game: { pad: 'x'.repeat(MAX_SAVE_CHARS) },
    });
    expect(decodeSave(big)).toBeNull();
  });
});
