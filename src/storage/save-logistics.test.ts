// ID-312: the Logistics nodes join `tech` with no version bump (read by id, as ID-285's were): they
// load, a node whose prerequisite is missing is dropped, and the list cap follows the node count.
import { describe, expect, it } from 'vitest';
import type { TechId } from '../core/techdata.ts';
import { TECH_IDS } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import { decodeSave, encodeSave } from './save.ts';
import { NOW } from './testing.ts';

const all: TechId[] = [
  'extra-reroll-1',
  'extra-reroll-2',
  'extra-reroll-3',
  'extra-ban-1',
  'extra-ban-2',
];

const load = (tech: unknown): readonly unknown[] | undefined => {
  const g = { ...newGame('horde'), tech } as unknown as GameState;
  return decodeSave(encodeSave(g, NOW))?.game.tech;
};

describe('save: Logistics research', () => {
  it('keeps the five nodes, in table order', () => {
    expect(load([...all].reverse())).toEqual(all);
  });

  it('drops a node whose prerequisite is not researched', () => {
    expect(load(['extra-reroll-3'])).toBeUndefined();
    expect(load(['extra-ban-2', 'extra-reroll-1'])).toEqual(['extra-reroll-1']);
  });

  it('reads hostile entries as nothing and never refuses the save', () => {
    expect(
      load(['__proto__', 'Extra-Reroll-1', 7, null, { id: 'extra-ban-1' }, 'extra-ban-1']),
    ).toEqual(['extra-ban-1']);
    const pad = Array.from({ length: TECH_IDS.length * 2 }, (_, i) => 'pad' + i);
    expect(load([...pad, ...all])).toBeUndefined();
    expect(load([...all, ...pad])).toEqual(all);
  });
});
