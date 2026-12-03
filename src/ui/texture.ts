// Where a tiling texture's images go on screen to cover a face, and drawing them there (ID-328).
// Shared by `fillTexture` (renderbase.ts), the sheets' making (sprites.ts) and the browser test
// that checks the faces look as the pattern fill drew them. `drawBlocks` uses nothing but its
// arguments, so that test runs this very function in the page (from its source).

/**
 * A texture tiled `SHEET.tiles` × `SHEET.tiles` into one image (ID-328), so a wall face is one
 * whole-image `drawImage`, clipped to the face, instead of a pattern fill. In Chrome a pattern
 * fill on the scene canvas puts its raster on a slow path for good: with the wall's 32 a frame,
 * 400 enemies at 5× ran at 13 fps; drawn from images, over 120. A source rect is no better than
 * the pattern, so the whole sheet is drawn. `pad` is how far (screen px) the drawn texture
 * reaches past the face, so the face's edge pixels are filtered from texels on both sides, as
 * the pattern's are, never from the image's own edge.
 */
export const SHEET = { tiles: 3, pad: 2 } as const;

/** A face on screen: top-left and size, in CSS px. */
export interface FaceRect {
  sx: number;
  sy: number;
  w: number;
  h: number;
}

/**
 * The blocks that cover a face: the first block's top-left (on the texture's own tile grid),
 * a block's size, how far apart blocks start (`stepX`, `stepY`) and how many across and down.
 */
export interface Blocks {
  x: number;
  y: number;
  w: number;
  h: number;
  stepX: number;
  stepY: number;
  across: number;
  down: number;
}

/**
 * The blocks that cover face `r` (and `SHEET.pad` round it) with a texture `img` big, `tiles`
 * tiles to a block (its sheet's, or 1 for the image itself), when the texture's origin is at
 * screen `origin` and one texel is `sx` × `sy` screen px. A face longer than a block (a fence
 * run, a camp building) takes several; a block of more than one tile overlaps the one before by
 * a tile, so the cut between them (`drawBlocks`) falls inside both, away from either image's
 * edge. Null for an empty face or a scale that is no scale.
 */
export function textureBlocks(
  img: { width: number; height: number },
  r: FaceRect,
  origin: { sx: number; sy: number },
  sx: number,
  sy: number,
  tiles: number,
): Blocks | null {
  const { pad } = SHEET;
  if (!(sx > 0 && sy > 0) || !(r.w > 0 && r.h > 0)) return null;
  const tw = img.width * sx;
  const th = img.height * sy;
  const x = origin.sx + Math.floor((r.sx - pad - origin.sx) / tw) * tw;
  const y = origin.sy + Math.floor((r.sy - pad - origin.sy) / th) * th;
  const w = tw * tiles;
  const h = th * tiles;
  const stepX = tiles > 1 ? w - tw : w;
  const stepY = tiles > 1 ? h - th : h;
  return {
    x,
    y,
    w,
    h,
    stepX,
    stepY,
    across: Math.max(1, Math.ceil((r.sx + r.w + pad - x - w) / stepX) + 1),
    down: Math.max(1, Math.ceil((r.sy + r.h + pad - y - h) / stepY) + 1),
  };
}

/**
 * Draws `src` as `b`'s blocks, clipped to face `r`. One block is one `drawImage`. Several are
 * each clipped to their own share, cut halfway through the tile they overlap (on the boundary
 * itself for 1-tile blocks) and snapped to a device pixel: a cut on a whole pixel is no blend,
 * so no ground shows through the join, and each side is filtered from its own block's inside.
 */
// Must stay self-contained (nothing but its arguments): e2e/crowd-perf.spec.ts runs it from its source.
export function drawBlocks(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  r: FaceRect,
  b: Blocks,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.sx, r.sy, r.w, r.h);
  ctx.clip();
  if (b.across === 1 && b.down === 1) {
    ctx.drawImage(src, b.x, b.y, b.w, b.h);
  } else {
    const m = ctx.getTransform();
    const cut = (
      start: number,
      step: number,
      size: number,
      i: number,
      scale: number,
      shift: number,
    ): number =>
      (Math.round((start + (i + 1) * step + (size - step) / 2) * scale + shift) - shift) / scale;
    for (let i = 0; i < b.across; i++) {
      const left = i === 0 ? b.x : cut(b.x, b.stepX, b.w, i - 1, m.a, m.e);
      const right =
        i === b.across - 1 ? b.x + i * b.stepX + b.w : cut(b.x, b.stepX, b.w, i, m.a, m.e);
      for (let j = 0; j < b.down; j++) {
        const top = j === 0 ? b.y : cut(b.y, b.stepY, b.h, j - 1, m.d, m.f);
        const bottom =
          j === b.down - 1 ? b.y + j * b.stepY + b.h : cut(b.y, b.stepY, b.h, j, m.d, m.f);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, right - left, bottom - top);
        ctx.clip();
        ctx.drawImage(src, b.x + i * b.stepX, b.y + j * b.stepY, b.w, b.h);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}
