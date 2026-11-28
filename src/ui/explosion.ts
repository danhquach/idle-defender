// Explosions (ID-107). An Airstrike bomb's and a Frag Grenade's blast is a flip-book of
// generated frames (a white-hot pop, the fireball, smoke) standing on the spot,
// with the scorch art under it; a Flashbang's is a white pop drawn as live shapes. Pure
// look functions (testable) and a painter; times are shares of the blast's life on screen.
import { project, TILT, type Camera } from './projection.ts';
import type { ArtId } from './sprites.ts';

/**
 * Which explosion: a fireball (frag, airstrike), a flashbang's white pop, a Toxin burst's green one
 * (ID-285) or a lit Toxin Canister's violet fireball (ID-286).
 */
export type BlastKind = 'fire' | 'white' | 'toxic' | 'toxfire';

/**
 * A fireball's flip-book (ID-107), over its life `u` (0 just gone off, 1 gone): the `pop`
 * alone until `pop`, cross-fading into the `ball` by `ball[0]` and holding it to `ball[1]`,
 * cross-fading into `smoke` by `smoke` (no cooling frame, PM), which then fades out by the
 * end while rising `rise` (× its width) and growing `fade` more. The fire grows
 * `grow` over its first `growBy`. With Reduce motion it holds the ball and only fades.
 */
export const FIREBALL = {
  art: {
    pop: 'explosion-pop',
    ball: 'explosion',
    smoke: 'explosion-smoke',
  },
  pop: 0.05,
  ball: [0.12, 0.35],
  smoke: 0.65,
  grow: 0.08,
  growBy: 0.5,
  rise: 0.15,
  fade: 0.06,
} as const;

/** One frame of a fireball to draw: its art, see-through `alpha`, `grow` × size, `rise` × its width up. */
export interface FireFrame {
  art: ArtId;
  alpha: number;
  grow: number;
  rise: number;
}

/** The fireball frames to draw `u` into its life, back to front; none once gone. */
export function fireFrames(u: number, still = false): FireFrame[] {
  if (u < 0 || u >= 1) return [];
  const F = FIREBALL;
  if (still) return [{ art: F.art.ball, alpha: 1 - u, grow: 1, rise: 0 }];
  const grow = 1 + F.grow * Math.min(1, u / F.growBy);
  const at = (art: ArtId, alpha: number, extra = 0, rise = 0): FireFrame => ({
    art,
    alpha,
    grow: grow + extra,
    rise,
  });
  if (u < F.pop) return [{ art: F.art.pop, alpha: 1, grow: 1, rise: 0 }];
  if (u < F.ball[0]) {
    const k = (u - F.pop) / (F.ball[0] - F.pop);
    return [at(F.art.ball, k), { art: F.art.pop, alpha: 1 - k, grow: 1, rise: 0 }];
  }
  if (u < F.ball[1]) return [at(F.art.ball, 1)];
  const lift = F.rise * 0.3;
  if (u < F.smoke) {
    const k = (u - F.ball[1]) / (F.smoke - F.ball[1]);
    return [at(F.art.ball, 1 - k, 0, lift * k), at(F.art.smoke, k, 0, lift * k)];
  }
  const k = (u - F.smoke) / (1 - F.smoke);
  return [at(F.art.smoke, 1 - k, F.fade * k, lift + (F.rise - lift) * k)];
}

/**
 * A flashbang's white pop over its life `u`, sizes as shares of its reach `R`:
 * `flash` a soft white light swelling from `r[0]` to `r[1]` at `alpha` (dimmed, ID-107),
 * gone by `until`; `ring` a soft shockwave on the ground from `r[0]` to `r[1]`, gone by
 * `until`; `smoke` thin pale puffs rising. A fireball keeps only its `scorch`: the
 * ground's char at `r`, `alpha`, fading from `from` to the end. Screen sizes never drop
 * under `min` px.
 */
export const BLAST = {
  flash: { until: 0.1, r: [0.55, 0.95], alpha: 0.6 },
  ring: { until: 0.14, r: [0.35, 1.3], width: 0.05, alpha: 0.45 },
  smoke: { puffs: 5, from: 0.1, rise: 0.9, r: [0.15, 0.4], alpha: 0.3 },
  scorch: { r: 0.9, alpha: 0.85, from: 0.55 },
  min: 1.5,
  white: {
    flash: ['#f4f8fb', '#cfe0ee'],
    ring: '#e6f1f8',
    smoke: '#c9cfd4',
  },
  // A Toxin burst (ID-285): the same pop in green (hue about 135°), a ring and rising puffs.
  toxic: {
    flash: ['#8be89c', '#2aa84a'],
    // A light ring (PM, ID-285) so the burst's edge holds over dark-green moss on the ground.
    ring: '#7cf29a',
    smoke: '#4fb868',
  },
  // A lit Toxin Canister (ID-286): violet (hue about 285°), unlike fire orange, Toxin's green 135°,
  // acid and boss poison (about 75°).
  toxfire: {
    flash: ['#f3d9ff', '#b05ce6'],
    ring: '#f6e6ff',
    smoke: '#9a4fd0',
  },
} as const;

/**
 * A lit canister's blast over `BLAST`'s: a longer, brighter flash, a thick ring that lasts, and a
 * fireball disc (`ball`, a share of its reach) that swells, holds and fades by `until`.
 */
export const TOXFIRE = {
  flash: { until: 0.16, r: [0.7, 1.2], alpha: 0.55 },
  ring: { until: 0.3, r: [0.4, 1.35], width: 0.16, alpha: 0.9 },
  ball: { from: 0.03, until: 0.55, r: [0.6, 1.1], alpha: 0.9, colour: '#8a2be2' },
  // The fire in it (ID-286): a hot core, white-hot to orange to red, over everything else, full alpha
  // to `full` then fading by `until`; never under `min` px across its radius.
  core: {
    until: 0.3,
    full: 0.12,
    r: [0.35, 0.55],
    min: 6,
    alpha: 1,
    stops: [
      [0, '#fff6d8'],
      [0.15, '#fff6d8'],
      [0.45, '#ffa03a'],
      [0.8, '#ff5a00'],
      [1, '#ff5a0000'],
    ],
  },
} as const;

/** A filled disc on screen: a burst of light or a puff, both a soft radial fade. */
export interface BlastDisc {
  x: number;
  y: number;
  r: number;
  colour: string;
  alpha: number;
  /** Gradient stops from the centre out (0 to 1), in place of the soft fade of `colour`. */
  stops?: readonly (readonly [number, string])[];
}
/** What an explosion shows on the ground at one moment, and in the air. */
export interface BlastLook {
  scorch: { r: number; alpha: number } | null;
  ring: { x: number; y: number; r: number; width: number; colour: string; alpha: number } | null;
  air: BlastDisc[];
}

/** A number in [0, 1) from a blast's seed and two indices: the same every replay. */
export function roll(seed: number, i: number, j: number): number {
  let h =
    Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b) ^ Math.imul(j + 3, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** A blast's seed from where and when it went off. */
export const blastSeed = (x: number, y: number, at: number): number =>
  Math.round(x * 7 + y * 13 + at * 1000);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => 1 - (1 - t) ** 3;

/**
 * Explosion `kind` of reach `R` at `(x, y)` (world), `u` into its life, as seen by `cam`;
 * null once gone. A fireball's look is only its scorch (its frames are `fireFrames`); a
 * flashbang's is its pop. With `still` (Reduce motion) the pop holds its shape and fades.
 */
export function blastLook(
  kind: BlastKind,
  x: number,
  y: number,
  R: number,
  u: number,
  seed: number,
  cam: Camera,
  still = false,
): BlastLook | null {
  if (u < 0 || u >= 1) return null;
  if (kind === 'fire') {
    const S = BLAST.scorch;
    const fade = u < S.from ? 1 : 1 - (u - S.from) / (1 - S.from);
    return {
      scorch: { r: R * S.r, alpha: S.alpha * Math.min(1, u / 0.05) * fade },
      ring: null,
      air: [],
    };
  }
  const fadeOut = still ? 1 - u : 1;
  const t = still ? 0.05 : u;
  const Z = R * cam.zoom;
  const px = (share: number): number => Math.max(BLAST.min, share * Z);
  const c = project({ x, y }, cam);
  const W = BLAST[kind];
  const big = kind === 'toxfire';
  const RING = big ? TOXFIRE.ring : BLAST.ring;
  const FLASH = big ? TOXFIRE.flash : BLAST.flash;
  let ring: BlastLook['ring'] = null;
  if (t < RING.until) {
    const k = t / RING.until;
    ring = {
      x: c.sx,
      y: c.sy,
      r: px(lerp(RING.r[0], RING.r[1], ease(k))),
      width: px(RING.width * (1 - 0.6 * k)),
      colour: W.ring,
      alpha: RING.alpha * (1 - k) * fadeOut,
    };
  }
  const air: BlastDisc[] = [];
  const B = TOXFIRE.ball;
  if (big && t >= B.from && t < B.until) {
    const k = (t - B.from) / (B.until - B.from);
    const p = project({ x, y, z: R * 0.3 }, cam);
    air.push({
      x: p.sx,
      y: p.sy,
      r: px(lerp(B.r[0], B.r[1], ease(Math.min(1, k * 2)))),
      colour: B.colour,
      alpha: B.alpha * (1 - k * k) * fadeOut,
    });
  }
  for (let i = 0; i < BLAST.smoke.puffs; i++) {
    const from = BLAST.smoke.from + 0.15 * roll(seed, i, 4);
    if (t < from) continue;
    const k = (t - from) / (1 - from);
    const dx = (roll(seed, i, 5) - 0.5) * R * 0.8;
    const p = project({ x: x + dx, y, z: R * (0.2 + BLAST.smoke.rise * ease(k)) }, cam);
    air.push({
      x: p.sx,
      y: p.sy,
      r: px(lerp(BLAST.smoke.r[0], BLAST.smoke.r[1], ease(k))),
      colour: W.smoke,
      alpha: BLAST.smoke.alpha * Math.sin(Math.PI * Math.min(1, k * 1.2 + 0.1)) * fadeOut,
    });
  }
  if (t < FLASH.until) {
    const k = t / FLASH.until;
    const p = project({ x, y, z: R * 0.32 }, cam);
    air.push({
      x: p.sx,
      y: p.sy,
      r: px(lerp(FLASH.r[0], FLASH.r[1], ease(k))),
      colour: W.flash[0],
      alpha: FLASH.alpha * (1 - k * k) * fadeOut,
    });
  }
  // The fire in it (ID-286): a hot core drawn last, over the flash and the violet ball.
  const K = TOXFIRE.core;
  if (big && t < K.until) {
    const p = project({ x, y, z: R * 0.25 }, cam);
    const fade = t < K.full ? 1 : 1 - (t - K.full) / (K.until - K.full);
    air.push({
      x: p.sx,
      y: p.sy,
      r: Math.max(K.min, px(lerp(K.r[0], K.r[1], ease(t / K.until)))),
      colour: K.stops[0]![1],
      alpha: K.alpha * fade * fadeOut,
      stops: K.stops,
    });
  }
  return { scorch: null, ring, air };
}

/** Paints `discs` in order, each a soft radial fade from its colour to clear (`glow`). */
export function paintDiscs(
  ctx: CanvasRenderingContext2D,
  discs: readonly BlastDisc[],
  glow: string,
): void {
  for (const d of discs) {
    if (d.alpha <= 0) continue;
    ctx.globalAlpha = Math.min(1, d.alpha);
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
    if (d.stops) {
      for (const [at, colour] of d.stops) g.addColorStop(at, colour);
    } else {
      g.addColorStop(0, d.colour);
      g.addColorStop(0.4, d.colour);
      g.addColorStop(1, `${glow}00`);
    }
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Paints a blast's shockwave ring along the ground. */
export function paintRing(
  ctx: CanvasRenderingContext2D,
  ring: NonNullable<BlastLook['ring']>,
): void {
  if (ring.alpha <= 0) return;
  ctx.globalAlpha = ring.alpha;
  ctx.strokeStyle = ring.colour;
  ctx.lineWidth = ring.width;
  ctx.beginPath();
  ctx.ellipse(ring.x, ring.y, ring.r, ring.r * TILT, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
