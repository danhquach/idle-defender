// Design §8, ID-351: Bulwark, one rare card for Reinforce and Sandbags: wall max HP +15 / +30 / +45%, the outer
// wall takes −10 / −20 / −30% damage, and cover: survivors on the line take −5 / −10 / −15% damage while the
// outermost built layer has no broken segment. Offered from the start of a fight; Oil Bomb keeps its gate.
import { describe, expect, it } from 'vitest';
import { UPGRADES, chooseCard, eligible, outerWallHit } from './cards.ts';
import { CARD, CARD_MAX_LEVEL } from './data.ts';
import { coverOf, newHorde, tick } from './horde.ts';
import type { HordeState, UpgradeId } from './hordetypes.ts';
import { SQUAD_CARDS } from './hordeonly.ts';
import { enemy, setup, noSpawns } from './testing.ts';

function quiet(): HordeState {
  const s = newHorde(1, setup());
  noSpawns(s);
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
function picked(s: HordeState, id: UpgradeId, times = 1): HordeState {
  let t = s;
  for (let i = 0; i < times; i++) {
    t = chooseCard({ ...t, offer: [{ kind: 'upgrade', id }] }, 0);
    t.offer = null;
  }
  return t;
}

describe('Bulwark (ID-351)', () => {
  it('is one rare, levelled barrier card; Reinforce and Sandbags are gone', () => {
    expect(UPGRADES.bulwark).toMatchObject({
      category: 'barrier',
      rarity: 'rare',
      levels: CARD_MAX_LEVEL,
    });
    expect(SQUAD_CARDS).toContain('bulwark');
    expect(SQUAD_CARDS).not.toContain('reinforce');
    expect(SQUAD_CARDS).not.toContain('sandbags');
    expect(Object.keys(UPGRADES)).not.toContain('reinforce');
    expect(Object.keys(UPGRADES)).not.toContain('sandbags');
    expect(CARD.bulwark).toEqual({
      hp: [0.15, 0.3, 0.45],
      shield: [0.1, 0.2, 0.3],
      cover: [0.05, 0.1, 0.15],
    });
  });

  it('is offered from the start of a fight, with no wall hit; Oil Bomb still waits', () => {
    const s = quiet();
    s.cardPool = [...SQUAD_CARDS];
    expect(outerWallHit(s)).toBe(false);
    expect(eligible(s, 'bulwark')).toBe(true);
    expect(eligible(s, 'oil-bomb')).toBe(false);
  });

  it('wall max HP is +15%, +30%, +45% of the start, and the segment gains the same HP', () => {
    for (const [n, share] of [
      [1, 0.15],
      [2, 0.3],
      [3, 0.45],
    ] as const) {
      const s = quiet();
      const seg = s.layers[0]!.segments[0]!;
      const start = seg.maxHp;
      const after = picked(s, 'bulwark', n).layers[0]!.segments[0]!;
      expect(after.maxHp, String(n)).toBeCloseTo(start * (1 + share), 9);
      expect(after.hp, String(n)).toBeCloseTo(start * (1 + share), 9);
    }
  });

  it('leaves the pool at level 3', () => {
    expect(eligible(picked(quiet(), 'bulwark', 2), 'bulwark')).toBe(true);
    expect(eligible(picked(quiet(), 'bulwark', 3), 'bulwark')).toBe(false);
  });

  describe('cover', () => {
    /** HP survivor a loses to a Shambler in the camp for 1.5 s, Bulwark at `level`, `breach` breaking a segment first. */
    function loss(level: number, breach = false): number {
      let s = quiet();
      if (level > 0) s = picked(s, 'bulwark', level);
      if (breach) s.layers[0]!.segments[0]!.hp = 0;
      const d = s.defenders[0]!;
      enemy(s, { inCamp: true, x: d.x, y: d.y });
      const before = d.hp;
      return before - tick(s, 1.5).defenders[0]!.hp;
    }

    it('survivors take 5%, 10%, 15% less of each hit', () => {
      const plain = loss(0);
      expect(plain).toBeGreaterThan(0);
      expect(loss(1)).toBeCloseTo(plain * 0.95, 9);
      expect(loss(2)).toBeCloseTo(plain * 0.9, 9);
      expect(loss(3)).toBeCloseTo(plain * 0.85, 9);
    });

    it('is off while a segment of the outermost layer is broken, and back once it is repaired', () => {
      const plain = loss(0, true);
      expect(loss(3, true)).toBeCloseTo(plain, 9);
      const s = picked(quiet(), 'bulwark', 3);
      expect(coverOf(s)).toBe(0.15);
      s.layers[0]!.segments[0]!.hp = 0;
      expect(coverOf(s)).toBe(0);
      s.layers[0]!.segments[0]!.hp = 5;
      expect(coverOf(s)).toBe(0.15);
    });

    it('ignores damage short of a break, an unbuilt slot, and a broken segment of an inner layer', () => {
      const s = picked(quiet(), 'bulwark');
      const outer = s.layers[0]!;
      outer.segments[1]!.hp = 1;
      expect(coverOf(s)).toBe(0.05);
      outer.segments[2]!.kind = null;
      outer.segments[2]!.hp = 0;
      expect(coverOf(s)).toBe(0.05);
      const inner = { column: 1, x: outer.x - 200, segments: structuredClone(outer.segments) };
      inner.segments[0]!.hp = 0;
      s.layers.push(inner);
      expect(coverOf(s)).toBe(0.05);
    });

    it('is 0 without the card', () => {
      expect(coverOf(quiet())).toBe(0);
    });
  });
});
