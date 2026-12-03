// ID-294: the chain-lightning arc's look.
import { describe, expect, it } from 'vitest';
import { ARC_FLASH } from '../core/data.ts';
import type { Arc } from '../core/hordetypes.ts';
import { project } from './projection.ts';
import { ARC, arcLook, drawArcs } from './renderwall.ts';

const arc: Arc = { fromX: 300, fromY: 200, x: 360, y: 230, at: 1 };
const cam = (zoom: number) => ({ x: 0, y: 0, zoom });

describe('arcLook (ID-294)', () => {
  it('runs chest to chest and is nothing before it starts or after ARC_FLASH', () => {
    const look = arcLook(arc, 1, cam(1), false)!;
    const from = look.points[0]!;
    const to = look.points[look.points.length - 1]!;
    expect(from.sx).toBeCloseTo(project({ x: 300, y: 200, z: 10 }, cam(1)).sx, 9);
    expect(to.sy).toBeCloseTo(project({ x: 360, y: 230, z: 10 }, cam(1)).sy, 9);
    expect(look.points.length).toBeGreaterThanOrEqual(ARC.bends.min + 1);
    expect(arcLook(arc, 0.9, cam(1), false)).toBeNull();
    expect(arcLook(arc, 1 + ARC_FLASH, cam(1), false)).toBeNull();
  });

  it('bends scale with screen length, clamped to 3..8 segments', () => {
    const at = (len: number) =>
      arcLook({ ...arc, fromX: 100, fromY: 200, x: 100 + len, y: 200 }, 1, cam(1), false)!.points
        .length - 1;
    expect(at(10)).toBe(ARC.bends.min);
    expect(at(100)).toBeGreaterThan(at(10));
    expect(at(80)).toBeGreaterThan(ARC.bends.min);
    expect(at(2000)).toBe(ARC.bends.max);
    for (const len of [5, 40, 80, 160, 400]) {
      const n = at(len);
      expect(n).toBeGreaterThanOrEqual(ARC.bends.min);
      expect(n).toBeLessThanOrEqual(ARC.bends.max);
    }
  });

  it('is full strength early and fades out at the end', () => {
    expect(arcLook(arc, 1.01, cam(1), false)!.alpha).toBe(1);
    const late = arcLook(arc, 1 + ARC_FLASH * 0.95, cam(1), false)!.alpha;
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(1);
  });

  it('re-forks every ARC.every s, and holds one shape with Reduce motion', () => {
    const a = arcLook(arc, 1.01, cam(1), false)!.points;
    const b = arcLook(arc, 1.01 + ARC.every, cam(1), false)!.points;
    expect(b).not.toEqual(a);
    expect(arcLook(arc, 1.01, cam(1), true)!.points).toEqual(
      arcLook(arc, 1.2, cam(1), true)!.points,
    );
  });
});

describe('drawArcs (ID-294)', () => {
  const record = () => {
    const strokes: { style: unknown; width: number; alpha: number }[] = [];
    const c: Record<string, unknown> = {
      globalAlpha: 1,
      strokeStyle: '',
      lineWidth: 0,
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () =>
        strokes.push({
          style: c.strokeStyle,
          width: c.lineWidth as number,
          alpha: c.globalAlpha as number,
        }),
    };
    return { ctx: c as unknown as CanvasRenderingContext2D, strokes };
  };

  it('strokes the outline, then the edge, then the core, each at least its minimum wide at 0.5x', () => {
    const r = record();
    drawArcs(r.ctx, { arcs: [arc], time: 1.01 }, false, cam(0.5));
    expect(r.strokes.map((x) => x.style)).toEqual([ARC.outline, ARC.edge, ARC.core]);
    expect(r.strokes.map((x) => x.width)).toEqual([
      Math.max(ARC.min.outline, ARC.width.outline * 0.5),
      Math.max(ARC.min.edge, ARC.width.edge * 0.5),
      Math.max(ARC.min.core, ARC.width.core * 0.5),
    ]);
    expect(r.strokes[0]!.width).toBeGreaterThan(r.strokes[2]!.width);
  });

  it('draws nothing with no arcs, or with only an expired one', () => {
    const none = record();
    drawArcs(none.ctx, { time: 1 }, false, cam(1));
    drawArcs(none.ctx, { arcs: [arc], time: 5 }, false, cam(1));
    expect(none.strokes).toHaveLength(0);
  });
});
