/// <reference types="node" />
// ID-328: the crowd speed-up and the frame-rate readout, in real Chromium on the built game.
// 1. A wall texture is now drawn as its sheet (the image tiled 3 × 3), whole, clipped to the face,
//    not as a pattern fill: in Chrome a pattern fill put the whole scene canvas on a slow raster
//    path. The look must not change. At each screen shape and pixel ratio, in the real fight's
//    camera, every wall texture fills faces (a top face over its front, as drawBox draws them:
//    wall-sized, and a run longer than a sheet, as fences and camp buildings are) over an opaque
//    ground both ways, within `limits`. The new way is `drawBlocks` itself, run in the page from
//    its source. While a fight runs, no image is made a pattern on the page's canvases and the
//    walls are drawn from their sheets.
// 2. Show FPS (Menu → Settings): off by default; on, a readout of numbers in a corner, on
//    screen, over no control or text, and still on after a reload.
import { expect, test, type Page } from '@playwright/test';
import { HEIGHT_SCALE, project, TILT, type Camera } from '../src/ui/projection.ts';
import { drawBlocks, SHEET, textureBlocks } from '../src/ui/texture.ts';
import { openIntro } from './helpers.ts';
// A wide screen at 2x on CI's software canvas draws slowly; the sheets can land late (checkLivePath).
test.describe.configure({ timeout: 90_000 });

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
  ['iPad portrait 820', 820, 1180],
];
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 932', 932, 430],
];

/** The wall's tile in world units (`TILE.wall`, renderbase.ts). */
const WALL_TILE = 48;
/** The wall textures, by the start of their built file names. */
const TEXTURES = /\/(wood|metal|concrete|reinforced|sandbags)-(top|front)-[^/]*\.png$/;
/** The ground the faces are drawn over (opaque, as in play). */
const GROUND = '#2b2d2a';

async function fight(page: Page, width: number, height: number): Promise<Camera> {
  // Every art file's timing entry is kept: the wall textures are found by their names.
  await page.addInitScript(() => performance.setResourceTimingBufferSize(5000));
  // Counts the draws that matter on the page's canvases: an image made a pattern (the slow
  // path), and a draw from a wall sheet (a 3 × 3 data-URL image, 768 px).
  await page.addInitScript(() => {
    const seen = { imagePatterns: 0, sheetDraws: 0 };
    (window as unknown as { wallDraws: typeof seen }).wallDraws = seen;
    const proto = CanvasRenderingContext2D.prototype;
    const createPattern = proto.createPattern;
    proto.createPattern = function (this: CanvasRenderingContext2D, img, repeat) {
      if (img instanceof HTMLImageElement) seen.imagePatterns++;
      return createPattern.call(this, img, repeat);
    };
    const drawImage = proto.drawImage as (...a: unknown[]) => void;
    proto.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      const src = a[0];
      if (
        src instanceof HTMLImageElement &&
        src.naturalWidth === 768 &&
        src.src.startsWith('data:')
      )
        seen.sheetDraws++;
      drawImage.apply(this, a);
    } as typeof proto.drawImage;
  });
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'New game' }).click();
  const start = page.getByRole('button', { name: /^Start Normal 1$/ });
  await start.click();
  await expect(start).toBeHidden();
  await expect(page.locator('.hud-fight-bar')).toBeVisible();
  return JSON.parse(
    (await page.locator('canvas[data-fight-camera]').getAttribute('data-fight-camera'))!,
  );
}

/** A face at this camera: a box's top (squashed by TILT) or front (by HEIGHT_SCALE). */
function boxFaces(cam: Camera, x: number, y: number, long: number, deep: number) {
  const back = project({ x, y }, cam);
  const w = long * cam.zoom;
  const top = { sx: back.sx, sy: back.sy, w, h: deep * cam.zoom * TILT, squash: TILT };
  const front = {
    sx: back.sx,
    sy: back.sy + top.h,
    w,
    h: 40 * cam.zoom * HEIGHT_SCALE,
    squash: HEIGHT_SCALE,
  };
  return [top, front];
}

/**
 * The faces drawn both ways, as drawBox draws them (a top over its front, sharing an edge), at
 * fractional spots: wall segments (one block each), and a run 900 units long (several blocks
 * with cuts), from the sheet and, as before the sheet loads, from the image itself.
 */
function groups(cam: Camera) {
  const walls = [
    [130.37, 40.21],
    [311.9, 403.55],
    [977.13, 711.8],
  ].map(([x, y]) => ({ faces: boxFaces(cam, x!, y!, 20, 80), tiles: SHEET.tiles, label: '' }));
  const run = boxFaces(cam, 40.37, 300.61, 900, 20);
  return [
    ...walls,
    { faces: run, tiles: SHEET.tiles, label: ' (run)' },
    { faces: run, tiles: 1, label: ' (run, image)' },
  ];
}

type DrawBlocks = typeof drawBlocks;

/**
 * Puts the game's own `drawBlocks` on the page as `window.drawBlocks`, from its source (it uses
 * nothing but its arguments), so the faces are drawn by the code that draws them in play.
 */
async function useDrawBlocks(page: Page): Promise<void> {
  await page.evaluate(`window.drawBlocks = (${drawBlocks.toString()})`);
}

/** A pixel's spot against the faces: well outside them all, on an edge (within a device px), or inside. */
type Where = 'outside' | 'edge' | 'inside';

/**
 * Per wall texture and per spot (`Where`): the most a channel value differs between the faces
 * as the image pattern filled them and as `fillTexture` now draws them (the texture's sheet,
 * whole, clipped to the face), and how many values differ.
 */
async function compare(page: Page, cam: Camera) {
  const origin = project({ x: 0, y: 0 }, cam);
  const sets = groups(cam);
  const found: { url: string; width: number; height: number }[] = await page.evaluate(
    async (textures) => {
      const urls = [
        ...new Set(
          performance
            .getEntriesByType('resource')
            .map((e) => e.name)
            .filter((n) => new RegExp(textures).test(n)),
        ),
      ];
      return Promise.all(
        urls.map(async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          return { url, width: img.width, height: img.height };
        }),
      );
    },
    TEXTURES.source,
  );
  expect(
    found.every((f) => f.width === 256),
    'wall textures are 256 px',
  ).toBe(true);
  // Where fillTexture puts the sheet for each face, by its own code.
  const jobs = found.map(({ url, width, height }) => {
    const s = (WALL_TILE * cam.zoom) / width;
    return {
      url,
      sets: sets.map(({ faces, tiles, label }) => ({
        tiles,
        label,
        faces: faces.map((f) => ({
          ...f,
          s,
          blocks: textureBlocks({ width, height }, f, origin, s, s * f.squash, tiles)!,
        })),
      })),
    };
  });
  await useDrawBlocks(page);
  return page.evaluate(
    async ({ origin, jobs, textures, ground, tiles }) => {
      const { drawBlocks } = window as unknown as { drawBlocks: DrawBlocks };
      const dpr = window.devicePixelRatio || 1;
      const out: Record<
        string,
        Record<Where, { worst: number; count: number; sum: number; n: number }>
      > = {};
      for (const { url, sets } of jobs) {
        const img = new Image();
        img.src = url;
        await img.decode();
        // The sheet, made as sheetOf makes it: the image tiled, through a PNG data URL.
        const oc = new OffscreenCanvas(img.width * tiles, img.height * tiles);
        const g = oc.getContext('2d')!;
        for (let i = 0; i < tiles; i++) {
          for (let j = 0; j < tiles; j++) g.drawImage(img, i * img.width, j * img.height);
        }
        const blob = await oc.convertToBlob();
        const dataUrl = await new Promise<string>((ok) => {
          const fr = new FileReader();
          fr.onload = () => ok(fr.result as string);
          fr.readAsDataURL(blob);
        });
        const sheet = new Image();
        sheet.src = dataUrl;
        await sheet.decode();
        const [, what, face] = new RegExp(textures).exec(url)!;
        for (const { tiles: n, faces: pair, label } of sets) {
          const key = `${what}-${face}${label}`;
          const res = (out[key] ??= {
            outside: { worst: 0, count: 0, sum: 0, n: 0 },
            edge: { worst: 0, count: 0, sum: 0, n: 0 },
            inside: { worst: 0, count: 0, sum: 0, n: 0 },
          });
          const xs = pair.flatMap((f) => [f.sx, f.sx + f.w]);
          const ys = pair.flatMap((f) => [f.sy, f.sy + f.h]);
          const box = {
            x: Math.floor(Math.min(...xs)) - 4,
            y: Math.floor(Math.min(...ys)) - 4,
            w: Math.ceil(Math.max(...xs) - Math.min(...xs)) + 9,
            h: Math.ceil(Math.max(...ys) - Math.min(...ys)) + 9,
          };
          const cw = Math.ceil(box.w * dpr);
          const ch = Math.ceil(box.h * dpr);
          const draw = (paint: (ctx: CanvasRenderingContext2D) => void): Uint8ClampedArray => {
            const cv = document.createElement('canvas');
            cv.width = cw;
            cv.height = ch;
            const ctx = cv.getContext('2d')!;
            ctx.fillStyle = ground;
            ctx.fillRect(0, 0, cw, ch);
            ctx.setTransform(dpr, 0, 0, dpr, -box.x * dpr, -box.y * dpr);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            paint(ctx);
            return ctx.getImageData(0, 0, cw, ch).data;
          };
          const before = draw((ctx) => {
            const p = ctx.createPattern(img, 'repeat')!;
            for (const f of pair) {
              p.setTransform(
                new DOMMatrix().translate(origin.sx, origin.sy).scale(f.s, f.s * f.squash),
              );
              ctx.fillStyle = p;
              ctx.fillRect(f.sx, f.sy, f.w, f.h);
            }
          });
          const after = draw((ctx) => {
            for (const f of pair) drawBlocks(ctx, n === 1 ? img : sheet, f, f.blocks);
          });
          for (let py = 0; py < ch; py++) {
            for (let px = 0; px < cw; px++) {
              // The pixel's centre in CSS px, and its distance (device px) to each face's edge.
              const x = box.x + (px + 0.5) / dpr;
              const y = box.y + (py + 0.5) / dpr;
              let where: Where = 'outside';
              for (const f of pair) {
                const dx = Math.max(f.sx - x, x - f.sx - f.w) * dpr;
                const dy = Math.max(f.sy - y, y - f.sy - f.h) * dpr;
                const d =
                  dx > 0 || dy > 0
                    ? Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
                    : Math.max(dx, dy);
                if (Math.abs(d) < 1) where = 'edge';
                else if (d < 0 && where === 'outside') where = 'inside';
              }
              for (let c = 0; c < 4; c++) {
                const i = (py * cw + px) * 4 + c;
                const diff = Math.abs(before[i]! - after[i]!);
                if (diff > 0) res[where].count++;
                res[where].sum += diff;
                res[where].n++;
                res[where].worst = Math.max(res[where].worst, diff);
              }
            }
          }
        }
      }
      return out;
    },
    {
      origin,
      jobs,
      textures: TEXTURES.source,
      ground: GROUND,
      tiles: SHEET.tiles,
    },
  );
}

/**
 * How much a channel value may change, per spot, for a face whose texels are `d` device px
 * across (ID-328, set with the advisor). Outside the faces nothing changes. On the face's edge
 * ring Chrome's clip rounds the anti-aliased coverage a little differently from fillRect's.
 * Inside, a texel is filtered as the pattern filtered it, give or take rounding; a little more
 * when the texture is shrunk past an eighth. Just above a mipmap boundary (`inMipBand`) the
 * whole-image draw picks the next mip level where the pattern did not, so the face is a level
 * sharper or softer there.
 */
function limits(d: number): Record<Where, number> {
  if (inMipBand(d)) return { outside: 0, inside: 80, edge: 80 };
  return { outside: 0, inside: d < 0.22 ? 16 : 8, edge: 48 };
}

/**
 * Drawn from the image itself, 1 tile to a block: before a texture's sheet has decoded, and for
 * good where the sheet can't be made (no 2D context, a failed decode). A fight never draws it
 * (`checkLivePath`). With no overlap, each tile's edge texels are filtered from its own side
 * only, so a visible join shows at every tile.
 */
const IMAGE_LIMITS: Record<Where, number> = { outside: 0, inside: 64, edge: 48 };

/** The edge ring's mean change, so a line all along a run can't hide under the max. */
const EDGE_MEAN = 8;

/**
 * Just above a power-of-two shrink (1/2, 1/4, 1/8), by under 0.002 (measured by the sweep test
 * below). `d` is the texels' x-scale: both faces are squashed in y (TILT 0.6, HEIGHT_SCALE 0.8),
 * so x is the larger axis, the one the mip level follows; the band does not move with the squash.
 */
function inMipBand(d: number): boolean {
  return [1 / 2, 1 / 4, 1 / 8].some((b) => d >= b && d < b + MIP_BAND);
}
const MIP_BAND = 0.002;

/** The shapes whose wall faces fall in a mip band today: a camera change that moves another in fails. */
const IN_BAND = new Set(['iPad portrait at 1x', 'iPad portrait at 2x']);

async function checkFaces(page: Page, cam: Camera, label: string): Promise<void> {
  const dpr = await page.evaluate(() => window.devicePixelRatio || 1);
  const d = ((WALL_TILE * cam.zoom) / 256) * dpr;
  expect(inMipBand(d), `${label}: texel scale ${d} in a mip band`).toBe(IN_BAND.has(label));
  const diffs = await compare(page, cam);
  const names = [
    'concrete-front',
    'concrete-top',
    'metal-front',
    'metal-top',
    'reinforced-front',
    'reinforced-top',
    'sandbags-front',
    'wood-front',
    'wood-top',
  ];
  expect(
    Object.keys(diffs).sort(),
    'every wall texture checked, from its sheet and its image',
  ).toEqual(names.flatMap((n) => [n, `${n} (run)`, `${n} (run, image)`]).sort());
  for (const [name, diff] of Object.entries(diffs)) {
    const image = name.endsWith('(run, image)');
    const limit = image ? IMAGE_LIMITS : limits(d);
    const said = `${name} at texel scale ${d}: ${JSON.stringify(diff)}`;
    for (const where of ['outside', 'inside', 'edge'] as const) {
      expect.soft(diff[where].worst, `${where}: ${said}`).toBeLessThanOrEqual(limit[where]);
    }
    if (!image) {
      expect.soft(diff.edge.sum / diff.edge.n, `edge mean: ${said}`).toBeLessThanOrEqual(EDGE_MEAN);
    }
  }
}

/**
 * In the fight on screen: no image was made a pattern, and the walls come from their sheets.
 * The sheets are made while the title shows; on a slow machine (CI's software canvas at 2x on
 * a wide screen) they can land some seconds into the fight, so the wait is long.
 */
async function checkLivePath(page: Page): Promise<void> {
  const read = () =>
    page.evaluate(
      () =>
        ({ ...(window as unknown as { wallDraws: object }).wallDraws }) as {
          imagePatterns: number;
          sheetDraws: number;
        },
    );
  await expect
    .poll(async () => (await read()).sheetDraws, {
      message: 'wall draws from sheets',
      timeout: 30_000,
    })
    .toBeGreaterThan(32);
  expect((await read()).imagePatterns, 'images made patterns').toBe(0);
}

/**
 * The readout: on screen, over no control or text. A window that covers the field (the title,
 * the phone shell's camp sheet) covers the readout too; it must still not sit on their controls.
 */
async function checkClear(page: Page, width: number, height: number, where: string): Promise<void> {
  const readout = page.locator('.fps-readout');
  await expect(readout, where).toBeVisible();
  const r = (await readout.boundingBox())!;
  expect(r.x, where).toBeGreaterThanOrEqual(0);
  expect(r.y, where).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width, where).toBeLessThanOrEqual(width);
  expect(r.y + r.height, where).toBeLessThanOrEqual(height);
  const covered = await page.evaluate((b) => {
    // Controls, and every element that shows its own text or a picture (not a box round others);
    // the scene and the title's backdrop picture are the ground the readout sits on.
    const shown = [...document.querySelectorAll<HTMLElement>('body *')].filter(
      (e) =>
        !e.closest('.fps-readout') &&
        e.tagName !== 'CANVAS' &&
        !e.matches('img.intro-art') &&
        (e.matches('button, input, select, a, img, [role="tab"]') ||
          [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== '')),
    );
    const hits: string[] = [];
    for (const e of shown) {
      const q = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      if (q.width === 0 || q.height === 0 || s.visibility === 'hidden' || s.display === 'none')
        continue;
      const x = Math.min(b.x + b.width, q.right) - Math.max(b.x, q.left);
      const y = Math.min(b.y + b.height, q.bottom) - Math.max(b.y, q.top);
      if (x > 0 && y > 0) hits.push(`${e.tagName.toLowerCase()}.${e.className}`);
    }
    return hits;
  }, r);
  expect(covered, `${where}: the readout covers no control or text`).toEqual([]);
}

/**
 * Show FPS: off by default; on, numbers clear of everything in the fight; still on after a
 * reload, and clear of the controls on the screen the reload opens (the title) and in camp.
 */
async function checkFps(page: Page, width: number, height: number): Promise<void> {
  const readout = page.locator('.fps-readout');
  await expect(readout, 'off by default').toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).first().click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  const box = page.locator('#menu-show-fps');
  await expect(box).not.toBeChecked();
  await box.check();
  await page.keyboard.press('Escape');
  await expect(readout).toHaveText(/^\d+ fps · \d+ ms$/);
  await checkClear(page, width, height, 'in the fight');
  await page.reload();
  await expect(page.locator('#menu-show-fps')).toBeChecked();
  await checkClear(page, width, height, 'on the title');
  await page.getByRole('button', { name: 'Continue' }).click();
  await checkClear(page, width, height, 'in camp');
}

for (const scale of [1, 2]) {
  test.describe(`at ${scale}x`, () => {
    test.use({ deviceScaleFactor: scale });
    for (const [name, width, height] of SHAPES) {
      test(`wall faces look as before, and Show FPS sits clear: ${name} (${width}x${height})`, async ({
        page,
      }) => {
        const cam = await fight(page, width, height);
        await checkLivePath(page);
        await checkFaces(page, cam, `${name} at ${scale}x`);
        await checkFps(page, width, height);
      });
    }
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  for (const [name, width, height] of PHONES) {
    test(`wall faces look as before, and Show FPS sits clear: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      const cam = await fight(page, width, height);
      await checkLivePath(page);
      await checkFaces(page, cam, `${name} at 3x`);
      await checkFps(page, width, height);
    });
  }
});

test('the whole-image draw filters as the pattern did at every shrink, but in the mip bands', async ({
  page,
}) => {
  await fight(page, 1440, 900);
  // One wall texture, faces at fractional spots, texel scales swept fine round each mip boundary.
  const face = { sx: 10.37, sy: 11.61, w: 95.3, h: 93.2 };
  const origin = { sx: -3.13, sy: 2.71 };
  const ds: number[] = [];
  for (const b of [1 / 8, 1 / 4, 1 / 2]) for (let p = -5; p <= 20; p++) ds.push(b * (1 + p / 1000));
  for (let d = 0.1; d <= 1.3; d += 0.01) ds.push(d);
  const jobs = ds.flatMap((d) =>
    [TILT, HEIGHT_SCALE].map((squash) => ({
      d,
      squash,
      blocks: textureBlocks({ width: 256, height: 256 }, face, origin, d, d * squash, SHEET.tiles)!,
    })),
  );
  await useDrawBlocks(page);
  const worst: { d: number; squash: number; inside: number }[] = await page.evaluate(
    async ({ jobs, face, origin, textures, ground, tiles }) => {
      const { drawBlocks } = window as unknown as { drawBlocks: DrawBlocks };
      const url = performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .find((n) => new RegExp(textures).test(n))!;
      const img = new Image();
      img.src = url;
      await img.decode();
      const oc = new OffscreenCanvas(img.width * tiles, img.height * tiles);
      const g = oc.getContext('2d')!;
      for (let i = 0; i < tiles; i++) {
        for (let j = 0; j < tiles; j++) g.drawImage(img, i * img.width, j * img.height);
      }
      const blob = await oc.convertToBlob();
      const dataUrl = await new Promise<string>((ok) => {
        const fr = new FileReader();
        fr.onload = () => ok(fr.result as string);
        fr.readAsDataURL(blob);
      });
      const sheet = new Image();
      sheet.src = dataUrl;
      await sheet.decode();
      const size = 120;
      const draw = (paint: (ctx: CanvasRenderingContext2D) => void): Uint8ClampedArray => {
        const cv = document.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const ctx = cv.getContext('2d')!;
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        paint(ctx);
        return ctx.getImageData(0, 0, size, size).data;
      };
      return jobs.map(({ d, squash, blocks: b }) => {
        const before = draw((ctx) => {
          const p = ctx.createPattern(img, 'repeat')!;
          p.setTransform(new DOMMatrix().translate(origin.sx, origin.sy).scale(d, d * squash));
          ctx.fillStyle = p;
          ctx.fillRect(face.sx, face.sy, face.w, face.h);
        });
        const after = draw((ctx) => drawBlocks(ctx, sheet, face, b));
        let inside = 0;
        for (let y = Math.ceil(face.sy) + 2; y < face.sy + face.h - 2; y++) {
          for (let x = Math.ceil(face.sx) + 2; x < face.sx + face.w - 2; x++) {
            for (let c = 0; c < 4; c++) {
              const i = (y * size + x) * 4 + c;
              inside = Math.max(inside, Math.abs(before[i]! - after[i]!));
            }
          }
        }
        return { d, squash, inside };
      });
    },
    { jobs, face, origin, textures: TEXTURES.source, ground: GROUND, tiles: SHEET.tiles },
  );
  expect(worst).toHaveLength(ds.length * 2);
  const over = worst.filter((w) => w.inside > limits(w.d).inside);
  expect(over, 'texel scales whose faces changed more than the limit').toEqual([]);
});
