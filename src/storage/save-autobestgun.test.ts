// Design "Research Center: Logistics", Save (ID-319): save version 31. Auto Best Gun's switch
// (`autoBestGun`) is saved only while on: exactly `true`. Any other value, hostile or not, loads with
// it off and copies nothing, and never refuses the save; so does a value whose node is not in the
// cleaned `tech`. A v30 or older save has it off, and one marked so that carries the key is refused
// (it never wrote one).
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { SQUAD_CAP } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import { setAutoBestGun } from '../core/autobestgun.ts';
import { decodeSave, encodeSave, MAX_SAVE_CHARS, SAVE_VERSION } from './save.ts';
import { NOW } from './testing.ts';

/** A parsed save, poked at freely to build hostile ones. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

function camp(tech: GameState['tech'] = ['auto-best-gun']): GameState {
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

const withSwitch = (on: boolean, g = camp()): GameState => {
  const r = setAutoBestGun(g, on);
  if (!r.ok) throw new Error(r.code);
  return r.game;
};

function reread(game: GameState, change: (g: Loose) => void = () => {}, v = SAVE_VERSION) {
  const save = JSON.parse(encodeSave(game, NOW));
  save.v = v;
  change(save.game);
  return decodeSave(JSON.stringify(save));
}

describe('save: Auto Best Gun (ID-319)', () => {
  it('came in at version 31', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(31);
  });

  it('on round-trips and survives a reload', () => {
    const on = withSwitch(true);
    expect(JSON.parse(encodeSave(on, NOW)).game.autoBestGun).toBe(true);
    const back = reread(on);
    expect(back?.game.autoBestGun).toBe(true);
    expect(back?.game).toEqual(on);
    // And a second round trip of what was loaded.
    expect(reread(back!.game)?.game.autoBestGun).toBe(true);
  });

  it('off writes no field, and loads with none', () => {
    const off = withSwitch(false);
    expect('autoBestGun' in JSON.parse(encodeSave(off, NOW)).game).toBe(false);
    expect('autoBestGun' in reread(off)!.game).toBe(false);
    const cleared = withSwitch(false, withSwitch(true));
    expect('autoBestGun' in JSON.parse(encodeSave(cleared, NOW)).game).toBe(false);
  });

  it('an older save has it off, and an unresearched game never writes it', () => {
    expect('autoBestGun' in reread(camp(), () => {}, 30)!.game).toBe(false);
    expect('autoBestGun' in JSON.parse(encodeSave(camp(), NOW)).game).toBe(false);
  });

  it.each([
    ['the text "true"', 'true'],
    ['false', false],
    ['1', 1],
    ['0', 0],
    ['null', null],
    ['the text "on"', 'on'],
    ['an empty text', ''],
    ['a capitalised text', 'True'],
    ['an object', { on: true }],
    ['a __proto__ object', JSON.parse('{"__proto__":{"polluted":true},"on":true}')],
    ['an array', [true]],
    ['a long text', 'x'.repeat(40_000)],
    ['a long text that starts right', 'true' + 'e'.repeat(40_000)],
    ['look-alike text', 'tru' + String.fromCharCode(0x435)],
    ['bidi text', String.fromCharCode(0x202e) + 'true'],
    ['zero-width text', 'tr' + String.fromCharCode(0x200b) + 'ue'],
    ['a constructor key', 'constructor'],
    ['a prototype key', '__proto__'],
  ])('%s loads with Auto Best Gun off and the rest of the save intact', (_, value) => {
    const g = camp();
    const back = reread(g, (j) => {
      j.autoBestGun = value;
    });
    expect(back).not.toBeNull();
    expect('autoBestGun' in back!.game).toBe(false);
    expect(back!.game.roster).toEqual(g.roster);
    expect(back!.game.tech).toEqual(['auto-best-gun']);
    expect(Object.getPrototypeOf(back!.game)).toBe(Object.prototype);
    expect(({} as Loose).autoBestGun).toBeUndefined();
  });

  it('a value whose node is not researched reads as off (the node is checked on the cleaned tech)', () => {
    const g = camp();
    for (const tech of [undefined, [] as string[], ['bulk-upgrade']]) {
      const back = reread(g, (j) => {
        j.autoBestGun = true;
        if (tech === undefined) delete j.tech;
        else j.tech = tech;
      });
      expect(back, String(tech)).not.toBeNull();
      expect('autoBestGun' in back!.game).toBe(false);
    }
    // An unknown id in the tech list is dropped, so it never counts either.
    const junk = reread(g, (j) => {
      j.autoBestGun = true;
      j.tech = ['auto-best-gu'];
    });
    expect('autoBestGun' in junk!.game).toBe(false);
  });

  it('a v30 save has it off, and one marked so that carries the key is refused (it never wrote one)', () => {
    expect(reread(camp(), (j) => (j.autoBestGun = true), 30)).toBeNull();
    expect(reread(camp(), (j) => (j.autoBestGun = true), 29)).toBeNull();
    expect(reread(camp(), (j) => (j.autoBestGun = true), 20)).toBeNull();
    expect(reread(camp(), (j) => (j.autoBestGun = true), 31)?.game.autoBestGun).toBe(true);
  });

  it('a hostile key beside it does not slip through, and an oversized save is still refused whole', () => {
    expect(reread(camp(), (j) => (j.autoBestGun2 = true))).toBeNull();
    const big = JSON.stringify({
      v: SAVE_VERSION,
      savedAt: NOW,
      game: { pad: 'x'.repeat(MAX_SAVE_CHARS) },
    });
    expect(decodeSave(big)).toBeNull();
  });
});
