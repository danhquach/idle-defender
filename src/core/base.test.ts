// Design §6: the base a horde is fought on. Building, upgrading and repairing it went with
// the full game (ID-376).
import { describe, expect, it } from 'vitest';
import { newBase, postXY, segmentMaxHp, type BasePost, type SegmentKind } from './base.ts';
import { SEGMENTS, START_BASE, type Tier } from './data.ts';

describe('newBase', () => {
  it('is the starting base: one wood layer with a gate and two towers', () => {
    const base = newBase();
    expect(base.layers).toHaveLength(1);
    const layer = base.layers[0]!;
    expect(layer.column).toBe(0);
    const gate = START_BASE.gate;
    expect(layer.slots).toHaveLength(SEGMENTS);
    expect(layer.slots.map((s) => s?.kind)).toEqual(
      Array.from({ length: SEGMENTS }, (_, row) => (row === gate ? 'gate' : 'wall')),
    );
    expect(layer.slots.every((s) => s?.tier === 'wood')).toBe(true);
    expect(layer.slots.map((s) => s?.hp)).toEqual(
      Array.from({ length: SEGMENTS }, (_, row) => (row === gate ? 150 : 200)),
    );
    expect(base.posts).toEqual([
      { kind: 'tower', column: 0, row: 4 },
      { kind: 'tower', column: 0, row: 6 },
    ]);
    expect(base.posts.map(postXY)).toEqual([
      { x: 420, y: 360 },
      { x: 420, y: 520 },
    ]);
  });

  it('segment max HP by kind and tier', () => {
    expect(segmentMaxHp('wall', 'reinforced')).toBe(1600);
    expect(segmentMaxHp('gate', 'metal')).toBe(300);
  });

  it('post positions per kind', () => {
    // A wall-walk's two spots split the 80 px segment: spot 0 above the middle, spot 1 below.
    expect(postXY({ kind: 'wall-walk', column: 1, row: 0 })).toEqual({ x: 770, y: 20 });
    expect(postXY({ kind: 'wall-walk', column: 1, row: 0, spot: 1 })).toEqual({ x: 770, y: 60 });
    expect(postXY({ kind: 'ground', column: 2, row: 4 })).toEqual({ x: 860, y: 360 });
  });

  it('throws RangeError for a post off the grid, on a bad spot or of an unknown kind', () => {
    const bad: [string, unknown, RegExp][] = [
      ['column -1', { kind: 'ground', column: -1, row: 0 }, /bad column/],
      ['column 3', { kind: 'ground', column: 3, row: 0 }, /bad column/],
      ['column 0.5', { kind: 'ground', column: 0.5, row: 0 }, /bad column/],
      ['row -1', { kind: 'ground', column: 0, row: -1 }, /bad row/],
      ['row past the last', { kind: 'ground', column: 0, row: SEGMENTS }, /bad row/],
      ['row 0.5', { kind: 'ground', column: 0, row: 0.5 }, /bad row/],
      ['a third wall-walk spot', { kind: 'wall-walk', column: 0, row: 0, spot: 2 }, /bad spot/],
      ['spot -1', { kind: 'wall-walk', column: 0, row: 0, spot: -1 }, /bad spot/],
      ['spot 0.5', { kind: 'wall-walk', column: 0, row: 0, spot: 0.5 }, /bad spot/],
      ['a second tower spot', { kind: 'tower', column: 0, row: 0, spot: 1 }, /bad spot/],
      ['a second ground spot', { kind: 'ground', column: 0, row: 0, spot: 1 }, /bad spot/],
      ['unknown kind', { kind: 'turret', column: 0, row: 0 }, /unknown post kind/],
    ];
    for (const [why, post, error] of bad) {
      expect(() => postXY(post as BasePost), why).toThrow(RangeError);
      expect(() => postXY(post as BasePost), why).toThrow(error);
    }
  });

  it('throws RangeError for a segment of an unknown kind or tier', () => {
    expect(() => segmentMaxHp('fence' as SegmentKind, 'wood')).toThrow(RangeError);
    expect(() => segmentMaxHp('fence' as SegmentKind, 'wood')).toThrow(/unknown segment kind/);
    expect(() => segmentMaxHp('wall', 'gold' as Tier)).toThrow(RangeError);
    expect(() => segmentMaxHp('wall', 'gold' as Tier)).toThrow(/unknown tier/);
  });
});
