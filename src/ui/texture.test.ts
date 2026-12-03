// Where a tiling texture's images go to cover a face (ID-328).
import { describe, expect, it } from 'vitest';
import { drawBlocks, SHEET, textureBlocks, type Blocks } from './texture.ts';

const img = { width: 256, height: 256 };

/** The texel at screen x for a texture whose origin is at `origin` and one texel is `s` px. */
const texel = (x: number, origin: number, s: number): number => (x - origin) / s;

describe('textureBlocks', () => {
  it("puts the blocks on the texture's own tile grid, so every texel lands where the pattern put it", () => {
    for (const [ox, oy, s, sy] of [
      [0, 0, 0.25, 0.25 * 0.8],
      [137.3, 52.71, 0.1875, 0.1875 * 0.62],
      [-913.42, -1201.5, 0.4, 0.3],
      [1e6 + 0.37, -1e6 - 0.61, 0.33, 0.21],
    ] as const) {
      const r = { sx: 140.2, sy: 190.6, w: 25.1, h: 57.2 };
      const b = textureBlocks(img, r, { sx: ox, sy: oy }, s, sy, SHEET.tiles)!;
      const tx = texel(b.x, ox, s) / img.width;
      const ty = texel(b.y, oy, sy) / img.height;
      expect(Math.abs(tx - Math.round(tx))).toBeLessThan(1e-6);
      expect(Math.abs(ty - Math.round(ty))).toBeLessThan(1e-6);
      expect(b.w).toBeCloseTo(img.width * s * SHEET.tiles, 9);
      expect(b.h).toBeCloseTo(img.height * sy * SHEET.tiles, 9);
      // The face and its pad lie inside the blocks.
      expect(b.x).toBeLessThanOrEqual(r.sx - SHEET.pad);
      expect(b.y).toBeLessThanOrEqual(r.sy - SHEET.pad);
      expect(b.x + b.across * b.w).toBeGreaterThanOrEqual(r.sx + r.w + SHEET.pad);
      expect(b.y + b.down * b.h).toBeGreaterThanOrEqual(r.sy + r.h + SHEET.pad);
      // A wall face is small: one sheet covers it, so it is one draw with no seam.
      expect([b.across, b.down]).toEqual([1, 1]);
    }
  });

  it('starts the pad a whole tile back when the face starts right at a tile edge', () => {
    const b = textureBlocks(
      img,
      { sx: 64, sy: 64, w: 10, h: 10 },
      { sx: 0, sy: 0 },
      0.25,
      0.25,
      1,
    )!;
    // Tiles are 64 px: the face at 64 needs the pad from 62, in the tile from 0.
    expect([b.x, b.y]).toEqual([0, 0]);
    expect([b.across, b.down]).toEqual([2, 2]);
  });

  it('covers a face bigger than a block with several blocks, and no more', () => {
    const r = { sx: 10, sy: 10, w: 600, h: 100 };
    const b = textureBlocks(img, r, { sx: 0, sy: 0 }, 0.25, 0.25, 1)!;
    expect(b.x + b.across * b.w).toBeGreaterThanOrEqual(r.sx + r.w + SHEET.pad);
    expect(b.x + (b.across - 1) * b.w).toBeLessThan(r.sx + r.w + SHEET.pad);
  });

  it('a long face takes several sheets, each overlapping the one before by a tile', () => {
    const r = { sx: 3.37, sy: 20.5, w: 1290.3, h: 30.2 };
    const s = 0.47;
    const b = textureBlocks(img, r, { sx: -3.13, sy: 2.71 }, s, s * 0.8, SHEET.tiles)!;
    const tile = img.width * s;
    expect(b.stepX).toBeCloseTo(b.w - tile, 9);
    expect(b.across).toBeGreaterThan(1);
    // The last block reaches past the face and its pad; one fewer would not.
    expect(b.x + (b.across - 1) * b.stepX + b.w).toBeGreaterThanOrEqual(r.sx + r.w + SHEET.pad);
    expect(b.x + (b.across - 2) * b.stepX + b.w).toBeLessThan(r.sx + r.w + SHEET.pad);
    expect(b.down).toBe(1);
  });

  it('draws nothing for an empty face or a scale that is no scale', () => {
    const o = { sx: 0, sy: 0 };
    expect(textureBlocks(img, { sx: 0, sy: 0, w: 0, h: 10 }, o, 1, 1, 1)).toBeNull();
    expect(textureBlocks(img, { sx: 0, sy: 0, w: 10, h: -1 }, o, 1, 1, 1)).toBeNull();
    expect(textureBlocks(img, { sx: 0, sy: 0, w: 10, h: 10 }, o, 0, 1, 1)).toBeNull();
    expect(textureBlocks(img, { sx: 0, sy: 0, w: 10, h: 10 }, o, NaN, 1, 1)).toBeNull();
  });
});

/** A stand-in context that records the calls drawBlocks makes, under a device transform. */
function recorder(m: { a: number; d: number; e: number; f: number }) {
  const calls: [string, ...number[]][] = [];
  const log =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push([name, ...(a.filter((v) => typeof v === 'number') as number[])]);
    };
  const ctx = {
    save: log('save'),
    restore: log('restore'),
    beginPath: log('beginPath'),
    rect: log('rect'),
    clip: log('clip'),
    drawImage: log('drawImage'),
    getTransform: () => m,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('drawBlocks', () => {
  const src = {} as CanvasImageSource;
  const face = { sx: 3.37, sy: 20.5, w: 1290.3, h: 30.2 };

  it('draws one block as one image, clipped to the face', () => {
    const { ctx, calls } = recorder({ a: 2, d: 2, e: 0, f: 0 });
    const b: Blocks = { x: 1, y: 2, w: 300, h: 300, stepX: 200, stepY: 200, across: 1, down: 1 };
    drawBlocks(ctx, src, { sx: 5, sy: 6, w: 20, h: 30 }, b);
    expect(calls).toEqual([
      ['save'],
      ['beginPath'],
      ['rect', 5, 6, 20, 30],
      ['clip'],
      ['drawImage', 1, 2, 300, 300],
      ['restore'],
    ]);
  });

  it('cuts several blocks halfway through their overlap, on whole device pixels, with no gap or overlap', () => {
    const m = { a: 2, d: 2, e: 0.3, f: 0.7 };
    const { ctx, calls } = recorder(m);
    const b = textureBlocks(img, face, { sx: -3.13, sy: 2.71 }, 0.47, 0.47 * 0.8, SHEET.tiles)!;
    drawBlocks(ctx, src, face, b);
    const rects = calls.filter(([n]) => n === 'rect').slice(1);
    const draws = calls.filter(([n]) => n === 'drawImage');
    expect(rects).toHaveLength(b.across);
    expect(draws).toHaveLength(b.across);
    const tile = img.width * 0.47;
    for (let i = 0; i < b.across; i++) {
      const [, left, , width] = rects[i]!;
      const right = left! + width!;
      const at = b.x + i * b.stepX;
      expect(draws[i]!.slice(1)).toEqual([at, b.y, b.w, b.h]);
      if (i > 0) {
        // On a whole device pixel, inside this block, half a tile from its edge (less a pixel).
        expect(Math.abs(left! * m.a + m.e - Math.round(left! * m.a + m.e))).toBeLessThan(1e-6);
        expect(left! - at).toBeGreaterThan(tile / 2 - 1);
        const [, prevLeft, , prevWidth] = rects[i - 1]!;
        expect(prevLeft! + prevWidth!).toBeCloseTo(left!, 9);
      } else expect(left).toBe(b.x);
      if (i < b.across - 1) expect(at + b.w - right).toBeGreaterThan(tile / 2 - 1);
      else expect(right).toBeCloseTo(at + b.w, 9);
    }
  });
});
