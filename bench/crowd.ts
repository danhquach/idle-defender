// The crowd benchmark's page (ID-328): the real fight view (`drawScene` on the scene and
// backdrop canvases, as `ui/app.ts` draws it) with a full squad, its effects and a crowd kept at
// N enemies, timed frame by frame. `tools/crowd-bench.mjs` builds it, opens it and reads
// `window.crowdBench`. Never part of the game's build.
import { tick } from '../src/core/horde.ts';
import type { HordeState } from '../src/core/hordetypes.ts';
import { createRng } from '../src/core/rng.ts';
import { Animator } from '../src/ui/anim.ts';
import { frameStep } from '../src/ui/app.ts';
import { chatter, newChat, type ChatState } from '../src/ui/chatter.ts';
import { frameCamera } from '../src/ui/projection.ts';
import { drawScene, forgetBackdrop } from '../src/ui/render.ts';
import { createFpsLabel, createFpsMeter, fpsText } from '../src/ui/fps.ts';
import { loadArt, sheetOf, TEXTURE_ART, type Art } from '../src/ui/sprites.ts';
import { crowdTemplates, fight, keep, type Look } from './crowd-fight.ts';

/** What the bench leaves out, to find what costs most (all on by default). */
export interface BenchOptions {
  /** Survivors on the line; the most a squad can have by default. */
  squad?: number;
  /** The squad's cards (throwables, piercing, ricochet). */
  cards?: boolean;
  /** The looks new enemies carry in turn (burning, poisoned, bleeding); all three by default. */
  looks?: readonly Look[];
  /** Draw calls knocked out (`KNOCKS`): none by default. */
  knock?: readonly Knock[];
}

export interface CrowdResult {
  enemies: number;
  speed: number;
  frames: number;
  seconds: number;
  fps: number;
  /** ms per frame of our own JS: the sim's step and drawing the scene. */
  jsMean: number;
  jsP95: number;
  tickMean: number;
  drawMean: number;
  /** ms between frames (what the player sees). */
  frameMean: number;
  frameP95: number;
  /** The crowd actually on the field, on average. */
  crowd: number;
  /** Still fighting at the end (the bench keeps it so). */
  outcome: string;
  /** The GPU Chrome reports (a software one, such as SwiftShader, is no proxy for a real PC). */
  renderer: string;
}

/**
 * Draw calls the bench can knock out, to bound what each kind of drawing costs (never in the
 * game): fills in a gradient or a pattern, paths with curves (the flames), the 'lighter' blend,
 * images cut at run time (a canvas), ellipses (shadows) and plain rectangles (bars).
 */
export const KNOCKS = [
  'gradient',
  'pattern',
  'curves',
  'lighter',
  'canvas',
  'ellipse',
  'rect',
] as const;
export type Knock = (typeof KNOCKS)[number];

function knockOut(knocks: readonly Knock[]): void {
  const on = new Set(knocks);
  if (on.size === 0) return;
  const p = CanvasRenderingContext2D.prototype;
  const marks = new WeakMap<CanvasRenderingContext2D, { curves: boolean; ellipse: boolean }>();
  const mark = (c: CanvasRenderingContext2D) => {
    let m = marks.get(c);
    if (!m) marks.set(c, (m = { curves: false, ellipse: false }));
    return m;
  };
  const { beginPath, bezierCurveTo, quadraticCurveTo, ellipse, fill, stroke, fillRect, drawImage } =
    p;
  p.beginPath = function (this: CanvasRenderingContext2D) {
    const m = mark(this);
    m.curves = m.ellipse = false;
    beginPath.call(this);
  };
  p.bezierCurveTo = function (
    this: CanvasRenderingContext2D,
    ...a: Parameters<typeof bezierCurveTo>
  ) {
    mark(this).curves = true;
    bezierCurveTo.apply(this, a);
  };
  p.quadraticCurveTo = function (
    this: CanvasRenderingContext2D,
    ...a: Parameters<typeof quadraticCurveTo>
  ) {
    mark(this).curves = true;
    quadraticCurveTo.apply(this, a);
  };
  p.ellipse = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof ellipse>) {
    mark(this).ellipse = true;
    ellipse.apply(this, a);
  };
  const skip = (c: CanvasRenderingContext2D, style: unknown): boolean => {
    const m = mark(c);
    return (
      (on.has('gradient') && style instanceof CanvasGradient) ||
      (on.has('pattern') && style instanceof CanvasPattern) ||
      (on.has('curves') && m.curves) ||
      (on.has('ellipse') && m.ellipse) ||
      (on.has('lighter') && c.globalCompositeOperation === 'lighter')
    );
  };
  p.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    if (!skip(this, this.fillStyle)) (fill as (...x: unknown[]) => void).apply(this, a);
  };
  p.stroke = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    if (!skip(this, this.strokeStyle)) (stroke as (...x: unknown[]) => void).apply(this, a);
  };
  p.fillRect = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof fillRect>) {
    if (on.has('rect') && this.canvas.className === 'view') return;
    if (!skip(this, this.fillStyle)) fillRect.apply(this, a);
  };
  p.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    const img = a[0];
    const cut = img instanceof OffscreenCanvas || img instanceof HTMLCanvasElement;
    if (on.has('canvas') && cut && this.canvas.className === 'view') return;
    if (on.has('lighter') && this.globalCompositeOperation === 'lighter') return;
    (drawImage as (...x: unknown[]) => void).apply(this, a);
  };
}

function rendererName(): string {
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
const p95 = (xs: readonly number[]): number => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
};
const round = (x: number, places = 2): number => Number(x.toFixed(places));

async function main(): Promise<void> {
  const app = document.getElementById('app')!;
  // The game's Show FPS readout, always on here, for a run watched headed.
  const fpsLabel = createFpsLabel(document.body);
  fpsLabel.hidden = false;
  const meter = createFpsMeter();
  const art: Art = await loadArt();
  const canvas = document.createElement('canvas');
  canvas.className = 'view';
  const backdrop = document.createElement('canvas');
  backdrop.className = 'view view-under';
  app.append(canvas, backdrop);
  const ctx = canvas.getContext('2d')!;
  const backdropCtx = backdrop.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  const view = { w: window.innerWidth, h: window.innerHeight };
  canvas.width = backdrop.width = Math.round(view.w * dpr);
  canvas.height = backdrop.height = Math.round(view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  backdropCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  forgetBackdrop();
  const cam = frameCamera(view);
  // The wall textures' sheets load while the game's title shows; here, before the first run.
  for (let k = 0; k < 100 && TEXTURE_ART.some((id) => !sheetOf(art[id])); k++) {
    await new Promise((ok) => setTimeout(ok, 100));
  }
  const renderer = rendererName();
  let knocked = false;

  async function run(
    n: number,
    speed: number,
    warm: number,
    secs: number,
    opts: BenchOptions = {},
  ): Promise<CrowdResult> {
    if (opts.knock && opts.knock.length > 0) {
      // Once per page: the runner opens a fresh page for each run.
      if (knocked) throw new Error('crowd bench: knock-outs are set once per page');
      knockOut(opts.knock);
      knocked = true;
    }
    const seed = 328;
    const rng = createRng(seed);
    let s = fight(seed, opts);
    const animator = new Animator();
    let chat: ChatState = newChat();
    let heard: HordeState | null = null;
    // The horde's own first enemies, one of each kind it sends, as the crowd's patterns.
    const made = crowdTemplates(s, rng);
    s = made.s;
    const templates = made.templates;
    keep(s, n, templates, rng, opts.looks);
    const js: number[] = [];
    const ticks: number[] = [];
    const draws: number[] = [];
    const gaps: number[] = [];
    const crowd: number[] = [];
    return new Promise((resolve) => {
      let last: number | null = null;
      let begun: number | null = null;
      let prev: number | null = null;
      const frame = (now: number): void => {
        const dt = frameStep(last, now, false);
        last = now;
        const reading = meter.frame(now);
        if (reading) fpsLabel.textContent = fpsText(reading);
        const t0 = performance.now();
        s = tick(s, dt * speed);
        keep(s, n, templates, rng, opts.looks);
        chat = chatter(chat, heard, s, dt, 'full');
        heard = s;
        const t1 = performance.now();
        drawScene(
          ctx,
          art,
          { ...s, pace: speed, chat },
          cam,
          view,
          null,
          null,
          null,
          animator,
          null,
          null,
          backdropCtx,
        );
        const t2 = performance.now();
        begun ??= now + warm * 1000;
        if (now >= begun) {
          if (prev !== null) gaps.push(now - prev);
          js.push(t2 - t0);
          ticks.push(t1 - t0);
          draws.push(t2 - t1);
          crowd.push(s.enemies.length);
          prev = now;
        }
        if (now - begun < secs * 1000) {
          requestAnimationFrame(frame);
          return;
        }
        const seconds = (now - (begun ?? now)) / 1000;
        resolve({
          enemies: n,
          speed,
          frames: gaps.length,
          seconds: round(seconds),
          fps: round(gaps.length / seconds, 1),
          jsMean: round(mean(js)),
          jsP95: round(p95(js)),
          tickMean: round(mean(ticks)),
          drawMean: round(mean(draws)),
          frameMean: round(mean(gaps)),
          frameP95: round(p95(gaps)),
          crowd: Math.round(mean(crowd)),
          outcome: s.outcome,
          renderer,
        });
      };
      requestAnimationFrame(frame);
    });
  }

  (window as unknown as { crowdBench: { run: typeof run } }).crowdBench = { run };
  document.body.dataset.ready = '1';
}

void main();
