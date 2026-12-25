// ID-378: what a save of each version has, by name. Written out here on its own, so a wrong
// number in `save.ts` fails a test instead of misreading a player's save.
import { describe, expect, it } from 'vitest';
import { newGame } from '../core/game.ts';
import { decodeSave, featuresOf, SAVE_VERSION, type SaveFeatures } from './save.ts';
import { oldStock, prePatrol } from './testing.ts';

/** What each version added. */
const ADDED: Readonly<Record<number, readonly (keyof SaveFeatures)[]>> = {
  1: [],
  2: ['grid'],
  3: [],
  4: ['allMaterials'],
  5: ['patrols'],
  6: ['risk'],
  7: ['camp'],
  8: ['plazas'],
  9: ['survivors'],
  10: ['cars'],
  11: ['queue'],
  12: ['reserve'],
  13: ['noGrit'],
  14: [],
  15: ['farm'],
  16: ['skillPick'],
  17: ['noPoints'],
  18: ['jobs'],
  19: ['rest'],
  20: ['joining'],
  21: ['autoSquad'],
  22: ['startHp'],
  23: ['slots'],
  24: ['modes'],
  25: ['map'],
  26: ['themes'],
  27: ['tech'],
  28: ['kit'],
  29: ['grades'],
  30: ['autoSalvage'],
  31: ['autoBestGun'],
  32: ['cardBlock'],
  33: ['cardTiers'],
  34: ['skills'],
};

describe('save versions (ID-378)', () => {
  it('lists every version up to today’s', () => {
    expect(Object.keys(ADDED).map(Number)).toEqual(
      Array.from({ length: SAVE_VERSION }, (_, i) => i + 1),
    );
  });

  it('gives each version what it and every version before it added, and nothing newer', () => {
    const have: string[] = [];
    for (let v = 1; v <= SAVE_VERSION; v++) {
      have.push(...ADDED[v]!);
      const on = Object.entries(featuresOf(v)).filter(([, yes]) => yes);
      expect(on.map(([name]) => name).sort(), `version ${v}`).toEqual([...have].sort());
    }
    // Today's version has everything there is.
    expect(Object.values(featuresOf(SAVE_VERSION)).every(Boolean)).toBe(true);
  });

  it('refuses a version that is not a whole number from 1 to today’s', () => {
    const start = newGame();
    // The 5-row starting base a version 1 save held.
    const wall = { kind: 'wall', tier: 'wood', hp: 200, maxHp: 200 };
    const gate = { kind: 'gate', tier: 'wood', hp: 150, maxHp: 150 };
    const slots = [wall, wall, gate, wall, wall];
    const base = { layers: [{ column: 0, slots }], posts: [], turrets: [], traps: [] };
    // Today's save, and a version 1 one: a version misread as an old one must not get through
    // just because today's fields give it away.
    const bodies: [number, unknown][] = [
      [1, { ...prePatrol(start), base, stock: oldStock(start) }],
      [SAVE_VERSION, start],
    ];
    const bad: unknown[] = [0, -1, 0.5, 1.5, 33.5, SAVE_VERSION + 1, 1e21, true, null, [1], {}];
    const texts = ['1', '34', '', '__proto__', 'constructor', '３４', '34\u{200b}'];
    for (const [good, game] of bodies) {
      const raw = (v: unknown) => JSON.stringify({ v, savedAt: 1_800_000_000_000, game });
      expect(decodeSave(raw(good)), `version ${good}`).not.toBeNull();
      for (const v of [...bad, ...texts, [34]]) {
        expect(decodeSave(raw(v)), `${JSON.stringify(v)} on version ${good}`).toBeNull();
      }
      // No version at all: JSON leaves `undefined` out.
      expect(decodeSave(raw(undefined))).toBeNull();
      // A number too big for JSON to hold reads as infinity.
      expect(decodeSave(raw('HUGE').replace('"HUGE"', '1e999'))).toBeNull();
    }
  });
});
