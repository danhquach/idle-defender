// Canvas stand-ins and scene fixtures shared by the render*.test.ts files; never imported by game code.
import { vi } from 'vitest';
import { buildTurret, newBase } from '../core/base.ts';
import { newGame, startHorde } from '../core/game.ts';
import { layoutOf } from '../core/horde.ts';
import type { Layer } from '../core/hordetypes.ts';
import { stockOf } from '../core/data.ts';
import { Animator } from './anim.ts';
import { SURROUND_BLOCK } from './ground.ts';
import { type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { ART_IDS, ART_PX, type Art, type ArtId } from './sprites.ts';

export function scene(condition: number, energy: number, wallHp?: number) {
  const r = buildTurret(
    newBase(),
    stockOf({ scrap: 99, wood: 99, metal: 0, concrete: 0 }),
    true,
    'wall-walk',
    0,
    0,
  );
  if (!r.ok) throw new Error(r.code);
  r.base.turrets[0]!.condition = condition;
  const { layers, turrets } = layoutOf(r.base);
  if (wallHp !== undefined) layers[0]!.segments[0]!.hp = wallHp;
  return { s: { layers, energy }, t: turrets[0]! };
}

/**
 * A 2D context that records which art it was asked to draw: `drawImage` for sprites,
 * `createPattern` for textures. Everything else is a no-op.
 */
export function recorder() {
  const drawn: ArtId[] = [];
  const textured: ArtId[] = [];
  const alphas: number[] = [];
  const transforms: number[][] = [];
  const noop = () => {};
  const ctx = {
    globalAlpha: 1,
    drawImage(img: { id: ArtId }) {
      drawn.push(img.id);
      alphas.push(ctx.globalAlpha);
    },
    createPattern(img: { id: ArtId }) {
      textured.push(img.id);
      return { setTransform: noop };
    },
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    bezierCurveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    closePath: noop,
    clip: noop,
    setLineDash: noop,
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 0 }),
    save: noop,
    restore: noop,
    translate: noop,
    transform: (...m: number[]) => transforms.push(m),
    rotate: noop,
    scale: noop,
    roundRect: noop,
  };
  // Fresh images each time, so the renderer's pattern cache never hides a texture.
  const art = Object.fromEntries(
    ART_IDS.map((id) => [id, { id, width: ART_PX, height: ART_PX }]),
  ) as unknown as Art;
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    art,
    drawn,
    textured,
    alphas,
    transforms,
  };
}

export const CAM = { x: 0, y: 0, zoom: 1 };
export const VIEW = { w: 1600, h: 900 };

/** A fight's scene with only what a test puts in it. */
export function blank(): Scene {
  const game = newGame();
  const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
  const empty = (l: Layer): Layer => ({
    ...l,
    segments: l.segments.map((s) => ({ ...s, kind: null, tier: null, hp: 0, maxHp: 0 })),
  });
  return {
    ...h,
    layers: h.layers.map(empty),
    posts: [],
    turrets: [],
    traps: [],
    defenders: [],
    enemies: [],
    strikes: [],
    bullets: [],
    energy: 10,
  };
}
export const withSegment = (s: Scene, seg: Partial<Layer['segments'][number]>): Scene => ({
  ...s,
  layers: s.layers.map((l, i) =>
    i === 0 ? { ...l, segments: l.segments.map((x, r) => (r === 0 ? { ...x, ...seg } : x)) } : l,
  ),
});

export function stubCanvas() {
  vi.stubGlobal(
    'DOMMatrix',
    class {
      translate() {
        return this;
      }
      scale() {
        return this;
      }
    },
  );
  // The ground is painted once into its own canvas (ground.test.ts); here it only
  // needs to be drawn, under a name the recorder can see.
  const noop = () => {};
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      id: string = 'ground-canvas';
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        // The block repeated past the field is square, SURROUND_BLOCK tiles a side.
        if (width === SURROUND_BLOCK * ART_PX && height === width) this.id = 'surround-canvas';
      }
      getContext() {
        return {
          drawImage: noop,
          fillRect: noop,
          save: noop,
          restore: noop,
          translate: noop,
          scale: noop,
          createPattern: () => ({ setTransform: noop }),
          createLinearGradient: () => ({ addColorStop: noop }),
        };
      }
    },
  );
}

/** Lines and dots the renderer drew, with their colour and alpha, and the sprites between them. */
export function geometry(
  cam: { x: number; y: number; zoom: number },
  scene: Scene,
  anim: Animator | null = null,
) {
  const r = recorder();
  type Mark =
    | { kind: 'line'; a: [number, number]; b: [number, number]; colour: string; width: number }
    | { kind: 'dot'; x: number; y: number; r: number; colour: string; alpha: number }
    | { kind: 'art'; id: ArtId };
  const marks: Mark[] = [];
  let from: [number, number] = [0, 0];
  const ctx = r.ctx as unknown as Record<string, unknown> & {
    strokeStyle: string;
    fillStyle: string;
    lineWidth: number;
    globalAlpha: number;
  };
  Object.assign(ctx, {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    drawImage: (img: { id: ArtId }) => marks.push({ kind: 'art', id: img.id }),
    moveTo: (x: number, y: number) => (from = [x, y]),
    lineTo: (x: number, y: number) =>
      marks.push({
        kind: 'line',
        a: from,
        b: [x, y],
        colour: ctx.strokeStyle,
        width: ctx.lineWidth,
      }),
    arc: (x: number, y: number, rad: number) =>
      marks.push({ kind: 'dot', x, y, r: rad, colour: ctx.fillStyle, alpha: ctx.globalAlpha }),
  });
  drawScene(r.ctx, r.art, scene, cam, VIEW, null, null, null, anim);
  const lines = marks.filter((m) => m.kind === 'line');
  const dots = marks.filter((m) => m.kind === 'dot');
  return { marks, lines, dots, alpha: ctx.globalAlpha };
}

export const PUFF = {
  blood: '#8e1f1a',
  dust: '#a8987c',
  // A muzzle flash's white-hot dot at the barrel tip (ID-088; its flames reach ahead).
  flash: '#fffdf2',
  slug: '#fffbe8',
} as const;
