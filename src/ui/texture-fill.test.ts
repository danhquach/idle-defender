// @vitest-environment jsdom
// fillTexture (ID-328): an image texture is drawn as whole images clipped to the face, never a
// pattern fill, which put Chrome's whole scene canvas on a slow raster path.
import { describe, expect, it, vi } from 'vitest';
import { fillTexture } from './renderbase.ts';
import { project, type Camera } from './projection.ts';
import { sheetOf } from './sprites.ts';
import { SHEET, textureBlocks } from './texture.ts';

function ctx() {
  const calls: [string, ...unknown[]][] = [];
  const log =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push([name, ...a]);
    };
  const pattern = { setTransform: vi.fn() };
  const c = {
    fillStyle: '' as unknown,
    save: log('save'),
    restore: log('restore'),
    beginPath: log('beginPath'),
    rect: log('rect'),
    clip: log('clip'),
    drawImage: log('drawImage'),
    fillRect: log('fillRect'),
    getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
    createPattern: (...a: unknown[]) => (calls.push(['createPattern', ...a]), pattern),
  };
  return { c: c as unknown as CanvasRenderingContext2D, calls };
}

const cam: Camera = { x: 13.7, y: -4.2, zoom: 1.37 } as unknown as Camera;

function texture(): HTMLImageElement {
  const img = new Image();
  img.width = 256;
  img.height = 256;
  return img;
}

describe('fillTexture', () => {
  it('draws an image texture tile by tile, clipped to the face, with no pattern, while its sheet is not ready', () => {
    const img = texture();
    expect(sheetOf(img)).toBeNull();
    const { c, calls } = ctx();
    const r = { sx: 140.2, sy: 190.6, w: 25.1, h: 57.2 };
    fillTexture(c, img, r, 48, 0.62, cam);
    const names = calls.map(([n]) => n);
    expect(names).not.toContain('createPattern');
    expect(names).not.toContain('fillRect');
    expect(names.slice(0, 4)).toEqual(['save', 'beginPath', 'rect', 'clip']);
    expect(names.at(-1)).toBe('restore');
    expect(calls.find(([n]) => n === 'rect')!.slice(1)).toEqual([r.sx, r.sy, r.w, r.h]);
    const s = (48 * cam.zoom) / 256;
    const b = textureBlocks(img, r, project({ x: 0, y: 0 }, cam), s, s * 0.62, 1)!;
    const draws = calls.filter(([n]) => n === 'drawImage');
    expect(draws).toHaveLength(b.across * b.down);
    expect(draws[0]).toEqual(['drawImage', img, b.x, b.y, b.w, b.h]);
    for (const [, src, x, y, w, h] of draws) {
      expect(src).toBe(img);
      expect([w, h]).toEqual([b.w, b.h]);
      expect(
        Math.abs(((x as number) - b.x) / b.w - Math.round(((x as number) - b.x) / b.w)),
      ).toBeLessThan(1e-9);
      expect(
        Math.abs(((y as number) - b.y) / b.h - Math.round(((y as number) - b.y) / b.h)),
      ).toBeLessThan(1e-9);
    }
  });

  it('a face with a negative size covers the same box, as fillRect does; an empty one draws nothing', () => {
    const img = texture();
    const { c, calls } = ctx();
    fillTexture(c, img, { sx: 165.3, sy: 247.8, w: -25.1, h: -57.2 }, 48, 0.62, cam);
    expect(
      calls
        .find(([n]) => n === 'rect')!
        .slice(1)
        .map((n) => Number((n as number).toFixed(6))),
    ).toEqual([140.2, 190.6, 25.1, 57.2]);
    const empty = ctx();
    fillTexture(empty.c, img, { sx: 1, sy: 1, w: 0, h: 9 }, 48, 0.62, cam);
    expect(empty.calls).toEqual([]);
  });

  it('a painted canvas (the surround, on the backdrop canvas) is still a pattern fill', () => {
    vi.stubGlobal('DOMMatrix', function () {
      const m = { translate: () => m, scale: () => m };
      return m;
    } as unknown as typeof DOMMatrix);
    const { c, calls } = ctx();
    const painted = { width: 512, height: 512 } as unknown as OffscreenCanvas;
    fillTexture(c, painted, { sx: 0, sy: 0, w: 100, h: 100 }, 160, 0.62, cam);
    expect(calls.map(([n]) => n)).toEqual(['createPattern', 'fillRect']);
  });

  it('makes no sheet for an image that has not loaded, and asks again later', () => {
    const img = texture();
    expect(sheetOf(img)).toBeNull();
    expect(sheetOf(img)).toBeNull();
  });
});

/** jsdom loads no images: an Image made from here on "loads" as soon as it gets its URL. */
function stubImageLoads(): void {
  vi.stubGlobal('Image', function () {
    const el = document.createElement('img');
    Object.defineProperty(el, 'src', {
      get: () => el.getAttribute('src') ?? '',
      set: (url: string) => {
        el.setAttribute('src', url);
        queueMicrotask(() => el.onload?.(new Event('load')));
      },
    });
    return el;
  });
}

describe('the sheet', () => {
  it('once made, is what fillTexture draws: whole, 3 x 3 tiles to a block', async () => {
    const tiled: [number, number][] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        width: number;
        height: number;
        constructor(width: number, height: number) {
          this.width = width;
          this.height = height;
        }
        getContext() {
          return { drawImage: (_: unknown, x: number, y: number) => tiled.push([x, y]) };
        }
        convertToBlob() {
          return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
        }
      },
    );
    // jsdom loads no images: the sheet's Image "loads" as soon as it gets its data URL.
    stubImageLoads();
    const img = new Image();
    img.width = 256;
    img.height = 256;
    Object.defineProperty(img, 'complete', { value: true });
    Object.defineProperty(img, 'naturalWidth', { value: 256 });
    try {
      expect(sheetOf(img)).toBeNull();
      expect(tiled).toHaveLength(SHEET.tiles * SHEET.tiles);
      await vi.waitFor(() => expect(sheetOf(img)).not.toBeNull());
      const sheet = sheetOf(img)!;
      expect(sheet.src.startsWith('data:image/png')).toBe(true);
      const { c, calls } = ctx();
      const r = { sx: 140.2, sy: 190.6, w: 25.1, h: 57.2 };
      fillTexture(c, img, r, 48, 0.62, cam);
      const s = (48 * cam.zoom) / 256;
      const b = textureBlocks(img, r, project({ x: 0, y: 0 }, cam), s, s * 0.62, SHEET.tiles)!;
      expect(calls.filter(([n]) => n === 'drawImage')).toEqual([
        ['drawImage', sheet, b.x, b.y, 256 * s * SHEET.tiles, 256 * s * 0.62 * SHEET.tiles],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is made on a page canvas where there is no OffscreenCanvas', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const tiled: [number, number][] = [];
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (_: unknown, x: number, y: number) => tiled.push([x, y]),
    } as unknown as CanvasRenderingContext2D);
    const toDataURL = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,AAAA');
    stubImageLoads();
    const img = new Image();
    img.width = 128;
    img.height = 128;
    Object.defineProperty(img, 'complete', { value: true });
    Object.defineProperty(img, 'naturalWidth', { value: 128 });
    try {
      expect(sheetOf(img)).toBeNull();
      expect(tiled).toHaveLength(SHEET.tiles * SHEET.tiles);
      expect(tiled).toContainEqual([128 * (SHEET.tiles - 1), 128 * (SHEET.tiles - 1)]);
      await vi.waitFor(() => expect(sheetOf(img)).not.toBeNull());
      expect(sheetOf(img)!.src).toBe('data:image/png;base64,AAAA');
    } finally {
      getContext.mockRestore();
      toDataURL.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
