// Drawing the ground and air effects: fire, molotov, toxin, bleed, cloud, slick, burn, shock and the stars.
import { ELITE, ENEMIES, ENEMY_RADIUS, CARD, type EnemyKind } from '../core/data.ts';
import type { Cloud, Enemy, Fire, Slick } from '../core/hordetypes.ts';
import { roll } from './explosion.ts';
import { project, TILT, type Camera } from './projection.ts';
import { type Pose } from './anim.ts';
import { ENEMY_ART, ART_PX, type Art, type ArtId } from './sprites.ts';
import { COLOR, fireRoll, STAND, withAlpha } from './renderbase.ts';
import { type Point } from './rendershots.ts';

/**
 * Oil Bomb's slick on the ground (ID-132): the tar art spans `art` × its radius, fading in
 * over `in` s as it lands and out over the last `out` s; a lit one burns away across its
 * burn, leaving a scorch at `scorch` alpha that goes with it.
 */
export const SLICK = { in: 0.3, out: 1, art: 1.1, alpha: 0.95, scorch: 0.7 } as const;

/** How the slick `k` shows at `time` (ID-132): its tar's alpha and its scorch's, each 0 to 1. */
export function slickLook(
  time: number,
  k: Pick<Slick, 'at' | 'until' | 'litAt'>,
): { tar: number; scorch: number } {
  const left = k.until - time;
  if (!(time >= k.at) || !(left > 0)) return { tar: 0, scorch: 0 };
  const fade = Math.min(1, (time - k.at) / SLICK.in, left / SLICK.out);
  if (k.litAt === undefined) return { tar: SLICK.alpha * fade, scorch: 0 };
  // Burning: the tar goes as the fire eats it, the scorch shows through.
  const burnt = Math.min(1, Math.max(0, (time - k.litAt) / (k.until - k.litAt)));
  return {
    tar: SLICK.alpha * fade * (1 - burnt),
    scorch: SLICK.scorch * Math.min(1, left / SLICK.out) * Math.min(1, burnt * 3),
  };
}

/**
 * A flashbang's daze (ID-107): `count` stars circle a dazed enemy's head, `spin` turns a
 * second, on a flat ring `rx` × `rx · ry` round a spot `drop` under its HP bar; sizes are
 * at zoom 1, never under `min` px, so they read zoomed out and in a crowd. Pale yellow
 * with a dark edge; the ring's far stars drawn smaller and dimmer.
 */
export const STARS = {
  count: 4,
  spin: 0.7,
  rx: 15,
  ry: 0.35,
  r: 5,
  drop: 6,
  min: { rx: 10, r: 3.5 },
  fill: '#ffe14d',
  edge: '#3a2c00',
} as const;

/** Draws the ring of stars over dazed enemy `e`, whose HP bar sits at `bar`. */
export function drawStars(
  ctx: CanvasRenderingContext2D,
  e: Pick<Enemy, 'id' | 'elite'>,
  bar: { x: number; y: number; z: number },
  clock: number,
  cam: Camera,
): void {
  const c = project({ x: bar.x, y: bar.y, z: bar.z }, cam);
  const big = e.elite ? ELITE.size : 1;
  const rx = Math.max(STARS.min.rx, STARS.rx * big * cam.zoom);
  const cy = c.sy + Math.max(STARS.min.r, STARS.drop * cam.zoom);
  const r0 = Math.max(STARS.min.r, STARS.r * cam.zoom);
  ctx.lineWidth = Math.max(1, r0 * 0.3);
  ctx.strokeStyle = STARS.edge;
  ctx.fillStyle = STARS.fill;
  for (let k = 0; k < STARS.count; k++) {
    const a = (clock * STARS.spin + k / STARS.count + e.id * 0.13) * Math.PI * 2;
    // Nearer the camera (sin > 0) is bigger and brighter.
    const near = (1 + Math.sin(a)) / 2;
    const r = r0 * (0.75 + 0.25 * near);
    ctx.globalAlpha = 0.65 + 0.35 * near;
    starPath(ctx, c.sx + Math.cos(a) * rx, cy + Math.sin(a) * rx * STARS.ry, r);
    ctx.stroke();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Starts a path round a five-point star of outer radius `r` centred on `(x, y)`. */
function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/**
 * A burning enemy's fire (Incendiary Rounds, design §8; ID-089). Sizes are shares of the
 * enemy's body height on screen (at least `squat` × its width, so a low Crawler's fire
 * still shows); times are fight seconds.
 *
 * - Catching fire (or again while still dying down) it flares up: × 1 + `boost` at first,
 *   easing back over `flare`. When the burn ends it shrinks and fades over `out`.
 * - `licks` flames (`per` × (1 + size), `min`…`max`) sit across the middle `body` share of
 *   its width, `low`…`low + span` up its body. Each shoots up and dies away on its own
 *   cycle (`period` × 0.7…1.3), curling by `curl` with a shared `wind`, and moves to a new
 *   spot each cycle. Each is drawn in `layers` (colour, size, alpha): a red edge, an
 *   orange flame, a pale hot centre.
 * - A soft `glow` on the body, `embers` rising off it, and two puffs of light `smoke`
 *   over its head.
 *
 * All of it but the smoke adds light (`lighter`), so the sprite always shows through: the
 * hot layers stay dim enough that a big body (a Brute, the Horror) keeps its colour. Like
 * the muzzle flash (ID-088) it has an edge colour, a pale centre and a halo, but no
 * white-hot core: a fire lasts seconds, and a white core that long would wash the body out.
 * Every flame's spot, size and timing comes from the enemy's id, so a replay matches.
 */
export const BURN = {
  flare: 0.3,
  boost: 0.45,
  out: 0.5,
  squat: 0.75,
  licks: { per: 3, min: 4, max: 8 },
  body: 0.3,
  low: 0.18,
  span: 0.42,
  lick: { h: 0.4, w: 0.2, least: 2, period: 0.6, curl: 0.35, wind: 0.35 },
  layers: [
    ['#d8381a', 1, 0.45],
    [COLOR.flame, 0.72, 0.55],
    ['#fff2b0', 0.42, 0.45],
  ],
  glow: { at: 0.45, r: 0.7, alpha: 0.3, colour: '#ff9a3c' },
  embers: { period: 0.9, rise: 0.7, drift: 0.06, r: 0.028, least: 0.8, alpha: 0.9 },
  ember: '#ffd84a',
  smoke: { puffs: 2, at: 0.85, period: 1.4, rise: 0.6, drift: 0.1, r: 0.22, alpha: 0.22 },
  smokeColour: '#5a5650',
} as const;

/**
 * How strongly an enemy burns at `time` (ID-089): 0 out, 1 alight, over 1 in the flare-up
 * after it caught fire at `litAt` (−∞ when unknown: no flare), falling to 0 over
 * `BURN.out` once its burn ends.
 */
export function burnHeat(time: number, e: { burnUntil?: number }, litAt: number): number {
  const until = e.burnUntil ?? 0;
  if (until <= 0) return 0;
  const left = time < until ? 1 : 1 - (time - until) / BURN.out;
  if (left <= 0) return 0;
  const since = Math.max(0, time - litAt);
  const flare = since < BURN.flare ? 1 + BURN.boost * (1 - since / BURN.flare) ** 2 : 1;
  return flare * left;
}

/** One flame: its base on screen, width, height and how far its tip curls aside. */
export interface Lick {
  x: number;
  y: number;
  w: number;
  h: number;
  curl: number;
}

/**
 * A burning enemy's fire as drawn on screen (ID-089): see `BURN`. Its flames are drawn
 * once per layer, each `share` of their size.
 */
export interface FireLook {
  glow: { x: number; y: number; r: number; alpha: number };
  licks: Lick[];
  layers: { colour: string; share: number; alpha: number }[];
  embers: { x: number; y: number; r: number }[];
  emberAlpha: number;
  smoke: { x: number; y: number; r: number; alpha: number }[];
}

/**
 * Which roll `fireRoll` makes: fixed ones are negative; one a flame makes afresh each
 * cycle is `cycle × ROLLS + its slot`, so no two rolls ever share a key.
 */
const ROLL = {
  period: -1,
  start: -2,
  width: -3,
  emberPeriod: -4,
  emberStart: -5,
  smokePeriod: -6,
  smokeStart: -7,
} as const;
/** Per cycle: a flame's spot across, spot up and height; an ember's spot across. */
const ROLLS = 4;

/**
 * Enemy `id`'s fire at `heat` (`burnHeat`, already × its fade), on a body `h` × `w` screen
 * px standing at `feet` in `pose`, its flames `clock` fight seconds into their cycles. The
 * flames sit on the body as it moves (bob, flinch, fall) but always rise straight up.
 */
export function fireLook(
  id: number,
  size: number,
  body: { h: number; w: number },
  feet: Point,
  pose: Readonly<Pose>,
  heat: number,
  clock: number,
  cam: Camera,
): FireLook {
  const H = Math.max(body.h, body.w * BURN.squat);
  const grow = Math.min(1 + BURN.boost, heat);
  const fade = Math.min(1, heat);
  const [cos, sin] = [Math.cos(pose.rot), Math.sin(pose.rot)];
  const ox = feet.sx + pose.dx * cam.zoom;
  const oy = feet.sy - pose.lift * cam.zoom;
  // A spot on the body, `lx` px across and `ly` px down from its feet, moved with it.
  const at = (lx: number, ly: number): { x: number; y: number } => {
    const [x, y] = [lx * pose.sx, ly * pose.sy];
    return { x: ox + x * cos - y * sin, y: oy + x * sin + y * cos };
  };
  const { per, min, max } = BURN.licks;
  const n = Math.max(min, Math.min(max, Math.round(per * (1 + size))));
  const across = body.w * BURN.body * 2;
  const wind = Math.sin(clock * 1.7 + id) * BURN.lick.wind;
  const licks: Lick[] = [];
  for (let i = 0; i < n; i++) {
    const period = BURN.lick.period * (0.7 + 0.6 * fireRoll(id, i, ROLL.period));
    const cycle = clock / period + fireRoll(id, i, ROLL.start);
    const u = cycle - Math.floor(cycle);
    const round = Math.floor(cycle) * ROLLS;
    const lx = (-0.5 + (i + 0.5 + 0.8 * (fireRoll(id, i, round) - 0.5)) / n) * across;
    const ly = -H * (BURN.low + BURN.span * fireRoll(id, i, round + 1));
    const base = at(lx, ly);
    // It shoots up fast, then thins and shrinks away.
    const life = u < 0.3 ? u / 0.3 : 1 - ((u - 0.3) / 0.7) ** 1.5;
    const h = H * BURN.lick.h * (0.55 + 0.7 * fireRoll(id, i, round + 2)) * life * grow;
    // Wide enough that neighbours merge into one sheet of fire.
    const w = Math.max(
      BURN.lick.least,
      H * BURN.lick.w * (1 + 0.5 * fireRoll(id, i, ROLL.width)) * grow * (0.5 + 0.5 * life),
    );
    const sway = Math.sin((clock / period) * Math.PI * 2 + i * 1.9) * BURN.lick.curl;
    licks.push({ x: base.x, y: base.y, w, h, curl: (sway + wind) * h * 0.5 });
  }
  const layers = BURN.layers.map(([colour, share, alpha]) => ({
    colour,
    share,
    alpha: alpha * fade,
  }));
  const embers: FireLook['embers'] = [];
  for (let i = 0; i < n - 1; i++) {
    const e = BURN.embers;
    const cycle =
      clock / (e.period * (0.8 + 0.4 * fireRoll(id, i, ROLL.emberPeriod))) +
      fireRoll(id, i, ROLL.emberStart);
    const u = cycle - Math.floor(cycle);
    const spot = fireRoll(id, i, Math.floor(cycle) * ROLLS + 3);
    const q = at((spot - 0.5) * across, -H * 0.5);
    embers.push({
      x: q.x + Math.sin(u * 6 + i) * H * e.drift,
      y: q.y - u * H * e.rise,
      r: Math.max(e.least, H * e.r * (1 - u)),
    });
  }
  const smoke: FireLook['smoke'] = [];
  for (let i = 0; i < BURN.smoke.puffs; i++) {
    const s = BURN.smoke;
    const cycle =
      clock / (s.period * (0.85 + 0.3 * fireRoll(id, i, ROLL.smokePeriod))) +
      fireRoll(id, i, ROLL.smokeStart);
    const u = cycle - Math.floor(cycle);
    const q = at(0, -H * s.at);
    smoke.push({
      x: q.x + Math.sin(u * 3 + id) * H * s.drift,
      y: q.y - u * H * s.rise,
      r: H * s.r * (0.4 + 0.6 * u),
      alpha: s.alpha * fade * Math.sin(Math.PI * u),
    });
  }
  const c = at(0, -H * BURN.glow.at);
  return {
    glow: { ...c, r: H * BURN.glow.r * grow, alpha: BURN.glow.alpha * fade },
    licks,
    layers,
    embers,
    emberAlpha: BURN.embers.alpha * fade,
    smoke,
  };
}

/**
 * A molotov fire (ID-107). Its scorch (`SCORCH_ART`) lies flat on the ground under
 * every sprite, across `scorch` × its radius at `scorchAlpha`, darkening in over `in` s and
 * fading over the fire's last `out` s. Over it burn `licks` upright flames (`BURN`'s shape
 * and colours), spread over the fire's circle on the ground: each shoots up to `lick.h` ×
 * the radius on screen and dies away on its own cycle (`lick.period` × 0.7…1.3), moving to
 * a new spot each cycle, the fire flaring by `BURN.boost` as it catches and shrinking as it
 * dies. A ground `glow`, `embers` rising and `smoke` puffs above. Spots and timings come
 * from where the fire lies, so a replay matches.
 */
export const MOLOTOV_FIRE = {
  in: 0.15,
  out: 0.5,
  scorch: 1.15,
  scorchAlpha: 0.8,
  licks: 13,
  lick: { h: 0.95, w: 0.3, period: 0.75, curl: 0.3, least: 2 },
  glow: { r: 1.2, alpha: 0.35 },
  embers: 7,
  ember: { rise: 1.2, r: 0.04, period: 1.1 },
  smoke: { puffs: 3, at: 0.9, rise: 0.9, r: 0.35, alpha: 0.2, period: 1.6 },
} as const;

/**
 * A Toxin Canister's cloud on the ground (ID-286, PM rules of ID-041): flat across its hit radius
 * (squashed by TILT), see-through, no puddle art and no ring round its edge (ID-300): `rim` of the
 * puffs sit round the inside of the edge, their cores touching it, so the soft puffs alone show how
 * far it reaches; the rest drift inside. Faded in over `in` and out over `out` seconds. Violet
 * (hue about 285°): Toxin's green is 135°, acid and boss poison about 75°, the wall gun's mint 160°,
 * fire orange. `puffs` flat patches drift slowly round it, held still by Reduce motion. Only small
 * shapes, no offscreen canvas (a per-frame full-view one cost fps).
 */
export const CLOUD = {
  in: 0.3,
  out: 0.6,
  colour: '#b05ce6',
  // Each puff is a soft radial fade drawn `wide` times its core, so its outer part is the fade and
  // neighbours blend into one haze; its squash drifts within `squash` of 1 so the circles never line
  // up. Rim puffs keep near one size (`rimSize` of `r`, ±10%) so the outline has no gaps.
  puffs: {
    count: 10,
    rim: 7,
    r: 0.25,
    alpha: 0.22,
    period: 9,
    wide: 1.4,
    rimSize: 0.2,
    squash: 0.1,
    colour: '#c985f5',
  },
} as const;

/** How far cloud `c` is shown at `time`: 0 to 1 as it lands, 1, then down to 0 as it ends. */
export function cloudFade(time: number, c: Pick<Cloud, 'at' | 'until'>): number {
  return Math.max(0, Math.min((time - c.at) / CLOUD.in, (c.until - time) / CLOUD.out, 1));
}

/** What a cloud shows: its ground ellipse on screen (`rx` wide, `ry` = `rx` × TILT) and its puffs. */
export interface CloudLook {
  x: number;
  y: number;
  rx: number;
  ry: number;
  puffs: { x: number; y: number; rx: number; ry: number; alpha: number }[];
}

/**
 * Cloud `c` at `time` as `cam` sees it, its drawn radius the hit radius; null once gone.
 * `clock` moves the puffs (0 holds them still).
 */
export function cloudLook(
  c: Pick<Cloud, 'x' | 'y' | 'at' | 'until'>,
  time: number,
  clock: number,
  cam: Camera,
  /** The cloud's radius: a Canister's, or a boss's Toxic Bomb's (ID-340). */
  radius: number = CARD.canister.radius,
): CloudLook | null {
  const fade = cloudFade(time, c);
  if (fade <= 0) return null;
  const o = project({ x: c.x, y: c.y }, cam);
  const R = radius * cam.zoom;
  const seed = Math.round(c.x * 7 + c.y * 13 + c.at * 1000);
  const P = CLOUD.puffs;
  const puffs: CloudLook['puffs'] = [];
  for (let i = 0; i < P.count; i++) {
    const rim = i < P.rim;
    // Rim puffs are spaced evenly round the edge (a little jitter) and turn together; the inner
    // ones turn the other way, so nothing lines up.
    const turn = rim
      ? (i + 0.3 * roll(seed, i, 1)) / P.rim + clock / P.period
      : roll(seed, i, 1) - clock / P.period;
    const a = turn * Math.PI * 2;
    const core =
      P.r *
      R *
      (rim ? 1 - P.rimSize / 2 + P.rimSize * roll(seed, i, 3) : 0.72 + 0.56 * roll(seed, i, 3));
    const sq = 1 + P.squash * Math.sin(turn * Math.PI * 2 + i * 2);
    // A rim puff's core touches the edge (its soft fade just past it); inner ones are spread over
    // the middle by sqrt.
    const d = rim ? R - core / (1 - P.squash) : 0.45 * Math.sqrt(roll(seed, i, 2)) * R;
    const r = core * P.wide;
    puffs.push({
      x: o.sx + Math.cos(a) * d,
      y: o.sy + Math.sin(a) * d * TILT,
      rx: r * sq,
      ry: (r / sq) * TILT,
      alpha: P.alpha * fade,
    });
  }
  return {
    x: o.sx,
    y: o.sy,
    rx: R,
    ry: R * TILT,
    puffs,
  };
}

/** The one soft-puff fade (unit radius) each context builds, once, for every puff of every cloud. */
const PUFF_FADES = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();
function puffFade(ctx: CanvasRenderingContext2D, colour: string): CanvasGradient {
  let fades = PUFF_FADES.get(ctx);
  if (!fades) PUFF_FADES.set(ctx, (fades = new Map()));
  let fade = fades.get(colour);
  if (!fade) {
    fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, colour);
    fade.addColorStop(0.45, colour);
    fade.addColorStop(1, `${colour}00`);
    fades.set(colour, fade);
  }
  return fade;
}

/**
 * Paints a cloud's look on the ground, under every sprite: its soft puffs only, in `colour`
 * (`#rrggbb`; a Canister's violet unless a Toxic Bomb's cloud, ID-340, says otherwise).
 */
export function paintCloud(
  ctx: CanvasRenderingContext2D,
  k: CloudLook,
  colour: string = CLOUD.puffs.colour,
): void {
  const soft = puffFade(ctx, colour);
  ctx.fillStyle = soft;
  for (const p of k.puffs) {
    // A soft puff: solid at its heart, clear at its rim, squashed flat by the ground's tilt. The
    // unit-radius fade is scaled to the puff by the transform, so none is built per puff.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.rx, p.ry);
    ctx.globalAlpha = p.alpha;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** How far a molotov fire is lit at `time`: 0 to 1 as it lights, 1, then down to 0 as it dies. */
export function molotovFade(time: number, f: Pick<Fire, 'at' | 'until'>): number {
  const fade = Math.min((time - f.at) / MOLOTOV_FIRE.in, (f.until - time) / MOLOTOV_FIRE.out, 1);
  return Math.max(0, fade);
}

/** How strongly a molotov fire's flames burn at `time`: its fade, over 1 in the flare as it catches. */
export function molotovHeat(time: number, f: Pick<Fire, 'at' | 'until'>): number {
  const since = time - f.at;
  const flare = since < BURN.flare ? 1 + BURN.boost * (1 - since / BURN.flare) ** 2 : 1;
  return molotovFade(time, f) * flare;
}

/**
 * Molotov fire `f`'s flames at `time` (see `MOLOTOV_FIRE`), as a `FireLook` for
 * `paintFire`; null once it is out. `clock` runs its flames (0 holds them still). `R` is
 * the fire's radius: a molotov's, or a lit Oil Bomb's (ID-132).
 */
export function molotovLook(
  f: Pick<Fire, 'x' | 'y' | 'at' | 'until'>,
  time: number,
  clock: number,
  cam: Camera,
  R: number = CARD.molotov.radius,
): FireLook | null {
  const heat = molotovHeat(time, f);
  if (heat <= 0) return null;
  const M = MOLOTOV_FIRE;
  const id = Math.round(f.x * 7 + f.y * 13);
  const H = R * cam.zoom;
  const grow = Math.min(1 + BURN.boost, heat);
  const fade = Math.min(1, heat);
  // A spot on the fire's ground circle from two rolls, on screen.
  const spot = (a: number, b: number, share = 0.85) => {
    const d = R * share * Math.sqrt(a);
    const t = 2 * Math.PI * b;
    return project({ x: f.x + d * Math.cos(t), y: f.y + d * Math.sin(t) }, cam);
  };
  const licks: Lick[] = [];
  for (let i = 0; i < M.licks; i++) {
    const period = M.lick.period * (0.7 + 0.6 * fireRoll(id, i, ROLL.period));
    const cycle = clock / period + fireRoll(id, i, ROLL.start);
    const u = cycle - Math.floor(cycle);
    const round = Math.floor(cycle) * ROLLS;
    const base = spot(fireRoll(id, i, round), fireRoll(id, i, round + 1));
    const life = u < 0.3 ? u / 0.3 : 1 - ((u - 0.3) / 0.7) ** 1.5;
    // Those near the middle burn taller.
    const h = H * M.lick.h * (0.5 + 0.7 * fireRoll(id, i, round + 2)) * life * grow;
    const w = Math.max(
      M.lick.least,
      H * M.lick.w * (1 + 0.5 * fireRoll(id, i, ROLL.width)) * grow * (0.5 + 0.5 * life),
    );
    const sway = Math.sin((clock / period) * Math.PI * 2 + i * 1.9) * M.lick.curl;
    licks.push({ x: base.sx, y: base.sy, w, h, curl: sway * h * 0.5 });
  }
  // The nearer flames drawn last, over those behind.
  licks.sort((a, b) => a.y - b.y);
  const embers: FireLook['embers'] = [];
  for (let i = 0; i < M.embers; i++) {
    const cycle =
      clock / (M.ember.period * (0.8 + 0.4 * fireRoll(id, i, ROLL.emberPeriod))) +
      fireRoll(id, i, ROLL.emberStart);
    const u = cycle - Math.floor(cycle);
    const round = Math.floor(cycle) * ROLLS;
    const q = spot(fireRoll(id, i, round + 3), fireRoll(id, i, round + 2), 0.7);
    embers.push({
      x: q.sx + Math.sin(u * 6 + i) * H * 0.08,
      y: q.sy - u * H * M.ember.rise,
      r: Math.max(0.8, H * M.ember.r * (1 - u)),
    });
  }
  const smoke: FireLook['smoke'] = [];
  const c = project({ x: f.x, y: f.y }, cam);
  for (let i = 0; i < M.smoke.puffs; i++) {
    const s = M.smoke;
    const cycle =
      clock / (s.period * (0.85 + 0.3 * fireRoll(id, i, ROLL.smokePeriod))) +
      fireRoll(id, i, ROLL.smokeStart);
    const u = cycle - Math.floor(cycle);
    smoke.push({
      x: c.sx + (fireRoll(id, i, ROLL.smokeStart) - 0.5) * H * 0.8 + Math.sin(u * 3 + id) * H * 0.1,
      y: c.sy - H * s.at - u * H * s.rise,
      r: H * s.r * (0.4 + 0.6 * u),
      alpha: s.alpha * fade * Math.sin(Math.PI * u),
    });
  }
  return {
    glow: { x: c.sx, y: c.sy - H * 0.2, r: H * M.glow.r * grow, alpha: M.glow.alpha * fade },
    licks,
    layers: BURN.layers.map(([colour, share, alpha]) => ({ colour, share, alpha: alpha * fade })),
    embers,
    emberAlpha: BURN.embers.alpha * fade,
    smoke,
  };
}

/**
 * Fills each flame in `licks`, `share` of its size, as one path: an S-curved tongue on a
 * round base.
 */
function fillLicks(ctx: CanvasRenderingContext2D, licks: readonly Lick[], share: number): void {
  ctx.beginPath();
  for (const k of licks) {
    const [w, h, curl] = [k.w * share, k.h * share, k.curl * share];
    const [tx, ty] = [k.x + curl, k.y - h];
    ctx.moveTo(k.x - w / 2, k.y);
    ctx.bezierCurveTo(
      k.x - w * 0.7,
      k.y - h * 0.4,
      tx - curl * 0.9 - w * 0.2,
      k.y - h * 0.7,
      tx,
      ty,
    );
    ctx.bezierCurveTo(
      tx - curl * 0.7 + w * 0.25,
      k.y - h * 0.65,
      k.x + w * 0.7,
      k.y - h * 0.35,
      k.x + w / 2,
      k.y,
    );
    ctx.arc(k.x, k.y, w / 2, 0, Math.PI);
  }
  ctx.fill();
}

/**
 * Shock Rounds' cue (ID-097; art ID-120): a paralysed enemy twitches side to side by `dx` px
 * (at zoom 1) and `rot` radians, flipping every `every` s, while electricity crackles over
 * its body: `crackles` of the `art` (forked bolts; one on a body under `smallBody` px tall),
 * each `size` of the body's height (at least `BURN.squat` of its width, as for fire), the
 * smallest frame never under `least` px (`burningLeast` on a burning body, so the flames
 * don't swamp it), at spots on its torso that jump every `every` s, each turned and
 * mirrored at random, over a cool `glow` of radius `glowR` of its height at `glowAlpha`,
 * flickering by `glowFlicker`. No arcs between enemies. With Reduce motion it holds still.
 */
export const SHOCK = {
  dx: 1.5,
  rot: 0.05,
  every: 0.06,
  art: ['shock-a', 'shock-b', 'shock-c'] as const satisfies readonly ArtId[],
  crackles: 2,
  smallBody: 24,
  size: 0.5,
  least: 12,
  burningLeast: 16,
  glow: '#5ab4ff',
  glowR: 0.55,
  glowAlpha: 0.4,
  glowFlicker: 0.3,
} as const;

/** `pose` with a shocked twitch at `clock` (0 holds it still, as with Reduce motion). */
export function twitch(pose: Readonly<Pose>, id: number, clock: number): Pose {
  if (clock === 0) return { ...pose };
  const side = (Math.floor(clock / SHOCK.every) + id) % 2 === 0 ? 1 : -1;
  return { ...pose, dx: pose.dx + side * SHOCK.dx, rot: pose.rot + side * SHOCK.rot };
}

/**
 * The crackle of a shocked enemy (`SHOCK`) over its body, `kind` at `feet` in `pose`,
 * `burning` or not.
 */
export function drawShock(
  ctx: CanvasRenderingContext2D,
  art: Art,
  id: number,
  kind: EnemyKind,
  feet: Point,
  pose: Readonly<Pose>,
  clock: number,
  cam: Camera,
  burning: boolean,
): void {
  const size = ENEMIES[kind].radius / ENEMY_RADIUS;
  const img = art[ENEMY_ART[kind].walk[1]];
  const h = ((STAND.enemy * size * img.height) / ART_PX) * cam.zoom;
  const w = (img.width / img.height) * h;
  // Spots on the torso that jump each flicker; seeded by the enemy and the flicker.
  const tick = Math.floor(clock / SHOCK.every);
  const r = (n: number): number => {
    const x = Math.sin((id * 12.9898 + tick * 78.233 + n * 37.719) * 0.5) * 43758.5453;
    return x - Math.floor(x);
  };
  const mx = feet.sx + pose.dx * cam.zoom;
  const my = feet.sy - pose.lift * cam.zoom - h * 0.55;
  // Sized like a fire: a low, wide Crawler counts as at least `squat` of its width tall.
  const H = Math.max(h, w * BURN.squat);
  ctx.save();
  // A cool glow over the body, flickering a little (steady with Reduce motion).
  const gr = SHOCK.glowR * H;
  const glow = ctx.createRadialGradient(mx, my, 0, mx, my, gr);
  const flick = clock === 0 ? 1 : 1 - SHOCK.glowFlicker * r(0);
  glow.addColorStop(0, withAlpha(SHOCK.glow, SHOCK.glowAlpha * flick));
  glow.addColorStop(1, withAlpha(SHOCK.glow, 0));
  ctx.globalAlpha = pose.alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mx, my, gr, 0, Math.PI * 2);
  ctx.fill();
  // The crackles keep their dark outline, so they read on pale bodies and over fire too.
  ctx.globalCompositeOperation = 'source-over';
  // One art group: every frame shares one scale, set by its biggest, with even the
  // smallest at least `least` px.
  const sides = SHOCK.art.map((a) => Math.max(art[a].width, art[a].height));
  const least = burning ? SHOCK.burningLeast : SHOCK.least;
  const scale = Math.max(least / Math.min(...sides), (SHOCK.size * H) / Math.max(...sides));
  // A small body on screen gets one, so the crackles never bury it.
  const crackles = H < SHOCK.smallBody ? 1 : SHOCK.crackles;
  for (let k = 0; k < crackles; k++) {
    const n = 1 + k * 5;
    const crackle = art[SHOCK.art[Math.floor(r(n) * SHOCK.art.length) % SHOCK.art.length]!];
    const [iw, ih] = [crackle.width * scale, crackle.height * scale];
    ctx.save();
    ctx.translate(mx + (r(n + 1) - 0.5) * w * 0.45, my + (r(n + 2) - 0.5) * h * 0.4);
    ctx.rotate(r(n + 3) * Math.PI * 2);
    if (r(n + 4) < 0.5) ctx.scale(-1, 1);
    ctx.drawImage(crackle, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }
  ctx.restore();
}

/**
 * A burning enemy's fire (ID-089) over its sprite, `kind`'s body at `feet` in `pose`,
 * `heat` strong (see `burnHeat`), its flames `clock` s into their cycles (held at 0 with
 * Reduce motion, so they hold still).
 */
export function drawBurn(
  ctx: CanvasRenderingContext2D,
  art: Art,
  id: number,
  kind: EnemyKind,
  feet: Point,
  pose: Readonly<Pose>,
  heat: number,
  clock: number,
  cam: Camera,
): void {
  const k = heat * pose.alpha;
  if (k <= 0) return;
  const size = ENEMIES[kind].radius / ENEMY_RADIUS;
  // Its frames share one height, so the walk's passing frame sizes every one.
  const img = art[ENEMY_ART[kind].walk[1]];
  const h = ((STAND.enemy * size * img.height) / ART_PX) * cam.zoom;
  paintFire(
    ctx,
    fireLook(id, size, { h, w: (img.width / img.height) * h }, feet, pose, k, clock, cam),
  );
}

/**
 * A poisoned enemy's look (ID-285): a cool, dark green wash over its body (hue about 135°, apart
 * from acid #a6e22e, the boss's poison #b6e03a and the wall gun's mint) and `bubbles` pale green
 * bubbles rising off it, each `period` s from the torso to `rise` of its height above, seeded by
 * the enemy's id so a replay matches. `tint` is the wash's share of the body's height across,
 * `alpha` its strength; `out` the seconds it takes to fade once the poison ends. With Reduce
 * motion (clock 0) the bubbles hold still.
 */
export const TOXIN = {
  tint: '#2aa84a',
  tintR: 0.5,
  tintAlpha: 0.38,
  bubble: '#8be89c',
  bubbles: 3,
  period: 1.2,
  rise: 0.7,
  r: 0.05,
  least: 1.5,
  alpha: 0.8,
  out: 0.4,
} as const;

/** How strongly `e` shows poisoned at `time` (ID-285): 1 while it runs, fading to 0 over `TOXIN.out` after. */
export function toxHeat(time: number, e: { toxUntil?: number }): number {
  const until = e.toxUntil ?? 0;
  if (until <= 0) return 0;
  return time < until ? 1 : Math.max(0, 1 - (time - until) / TOXIN.out);
}

/** One rising bubble on screen: its centre, radius and see-through alpha. */
export interface ToxBubble {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

/**
 * A poisoned body's wash and bubbles (see `TOXIN`) on a body `h` high and `w` wide whose feet
 * are at `feet`, in `pose`, at strength `k` (`toxHeat` × its fade), `clock` s on.
 */
export function toxinLook(
  id: number,
  feet: Point,
  h: number,
  w: number,
  pose: Readonly<Pose>,
  k: number,
  clock: number,
  cam: Camera,
): { x: number; y: number; r: number; alpha: number; bubbles: ToxBubble[] } {
  const x = feet.sx + pose.dx * cam.zoom;
  const y = feet.sy - pose.lift * cam.zoom - h * 0.55;
  const H = Math.max(h, w * BURN.squat);
  const bubbles: ToxBubble[] = [];
  for (let i = 0; i < TOXIN.bubbles; i++) {
    const phase = (clock / TOXIN.period + fireRoll(id, i, 11)) % 1;
    const across = (fireRoll(id, i, 12) - 0.5) * w * 0.7;
    bubbles.push({
      x: x + across,
      y: y + H * 0.2 - phase * TOXIN.rise * H,
      r: Math.max(TOXIN.least, TOXIN.r * H * (0.7 + 0.6 * fireRoll(id, i, 13))),
      alpha: TOXIN.alpha * k * Math.sin(Math.PI * phase),
    });
  }
  return { x, y, r: TOXIN.tintR * H, alpha: TOXIN.tintAlpha * k, bubbles };
}

/** A poisoned enemy's wash and rising bubbles (ID-285) over its sprite; nothing at 0 `heat`. */
export function drawToxin(
  ctx: CanvasRenderingContext2D,
  art: Art,
  id: number,
  kind: EnemyKind,
  feet: Point,
  pose: Readonly<Pose>,
  heat: number,
  clock: number,
  cam: Camera,
): void {
  const k = heat * pose.alpha;
  if (k <= 0) return;
  const size = ENEMIES[kind].radius / ENEMY_RADIUS;
  const img = art[ENEMY_ART[kind].walk[1]];
  const h = ((STAND.enemy * size * img.height) / ART_PX) * cam.zoom;
  const look = toxinLook(id, feet, h, (img.width / img.height) * h, pose, k, clock, cam);
  ctx.save();
  const wash = ctx.createRadialGradient(look.x, look.y, 0, look.x, look.y, look.r);
  wash.addColorStop(0, withAlpha(TOXIN.tint, look.alpha));
  wash.addColorStop(1, withAlpha(TOXIN.tint, 0));
  ctx.fillStyle = wash;
  ctx.beginPath();
  ctx.arc(look.x, look.y, look.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = TOXIN.bubble;
  ctx.fillStyle = withAlpha(TOXIN.bubble, 0.35);
  ctx.lineWidth = Math.max(1, cam.zoom);
  for (const b of look.bubbles) {
    if (b.alpha <= 0) continue;
    ctx.globalAlpha = b.alpha;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A bleeding enemy's look (ID-296): a dark crimson wash over its body in the `COLOR.blood` family (hue
 * about 3°, apart from the burn's orange and the poison's green) that deepens with each stack, and
 * red `drops` falling off the torso, each `period` s, seeded by the enemy's id so a replay matches.
 * `base` is the wash's alpha at one stack and `step` each further one, capped at `cap`; a stack
 * fades over its last `out` s. Barbed Wire's bleed shows as its wire row and red impact puffs;
 * this one shows on the body. With Reduce motion (clock 0) the drops hold still.
 */
export const BLEED = {
  tint: COLOR.blood,
  drop: '#9e1016',
  outline: 'rgba(25, 0, 0, 0.9)',
  /** The drop's point stands this many radii above its centre. */
  tip: 1.6,
  tintR: 0.45,
  base: 0.14,
  step: 0.08,
  cap: 0.5,
  drops: 3,
  period: 0.9,
  fall: 0.7,
  r: 0.035,
  least: 2.2,
  alpha: 0.85,
  out: 0.4,
} as const;

/** How many stacks `e` shows bleeding at `time`, 0 to the cap: each counts 1, easing to 0 over its last `BLEED.out` s. */
export function bleedHeat(time: number, e: { bleeds?: readonly number[] }): number {
  let k = 0;
  for (const until of e.bleeds ?? []) k += Math.min(1, Math.max(0, (until - time) / BLEED.out));
  return k;
}

/** One falling drop on screen: its centre, radius and see-through alpha. */
export interface BleedDrop {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

/**
 * A bleeding body's wash and drops (see `BLEED`) on a body `h` high and `w` wide whose feet are at
 * `feet`, in `pose`, at `stacks` (`bleedHeat`, times its fade), `clock` s on. More stacks, more drops.
 */
export function bleedLook(
  id: number,
  feet: Point,
  h: number,
  w: number,
  pose: Readonly<Pose>,
  stacks: number,
  clock: number,
  cam: Camera,
): { x: number; y: number; r: number; alpha: number; drops: BleedDrop[] } {
  const x = feet.sx + pose.dx * cam.zoom;
  const y = feet.sy - pose.lift * cam.zoom - h * 0.55;
  const H = Math.max(h, w * BURN.squat);
  const alpha = Math.min(
    BLEED.cap,
    BLEED.base * Math.min(1, stacks) + BLEED.step * Math.max(0, stacks - 1),
  );
  const drops: BleedDrop[] = [];
  const n = Math.min(BLEED.drops + Math.ceil(stacks), BLEED.drops + 5);
  for (let i = 0; i < n; i++) {
    const phase = (clock / BLEED.period + fireRoll(id, i, 21)) % 1;
    const across = (fireRoll(id, i, 22) - 0.5) * w * 0.6;
    drops.push({
      x: x + across,
      y: y - H * 0.1 + phase * BLEED.fall * H,
      r: Math.max(BLEED.least, BLEED.r * H * (0.7 + 0.6 * fireRoll(id, i, 23))),
      alpha: BLEED.alpha * Math.min(1, stacks) * Math.sin(Math.PI * phase),
    });
  }
  return { x, y, r: BLEED.tintR * H, alpha, drops };
}

/** A bleeding enemy's wash and falling drops (ID-296) over its sprite; nothing at 0 `stacks`. */
export function drawBleed(
  ctx: CanvasRenderingContext2D,
  art: Art,
  id: number,
  kind: EnemyKind,
  feet: Point,
  pose: Readonly<Pose>,
  stacks: number,
  clock: number,
  cam: Camera,
): void {
  const k = Math.min(CARD.pierceBleed.stacks, stacks) * pose.alpha;
  if (k <= 0) return;
  const size = ENEMIES[kind].radius / ENEMY_RADIUS;
  const img = art[ENEMY_ART[kind].walk[1]];
  const h = ((STAND.enemy * size * img.height) / ART_PX) * cam.zoom;
  const look = bleedLook(id, feet, h, (img.width / img.height) * h, pose, k, clock, cam);
  ctx.save();
  const wash = ctx.createRadialGradient(look.x, look.y, 0, look.x, look.y, look.r);
  wash.addColorStop(0, withAlpha(BLEED.tint, look.alpha));
  wash.addColorStop(1, withAlpha(BLEED.tint, 0));
  ctx.fillStyle = wash;
  ctx.beginPath();
  ctx.arc(look.x, look.y, look.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = BLEED.drop;
  ctx.strokeStyle = BLEED.outline;
  for (const d of look.drops) {
    if (d.alpha <= 0) continue;
    ctx.globalAlpha = d.alpha;
    ctx.lineWidth = Math.max(1, 0.25 * d.r);
    // A teardrop: a circle with a small point above it; outlined first, then filled.
    ctx.beginPath();
    ctx.moveTo(d.x, d.y - BLEED.tip * d.r);
    ctx.lineTo(d.x + d.r * Math.cos(Math.PI / 6), d.y - d.r * Math.sin(Math.PI / 6));
    ctx.arc(d.x, d.y, d.r, -Math.PI / 6, (Math.PI * 7) / 6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
}

/** Paints a fire (ID-089, ID-107): its glow, its flames layer by layer, embers, then smoke. */
export function paintFire(ctx: CanvasRenderingContext2D, f: FireLook): void {
  ctx.globalCompositeOperation = 'lighter';
  const g = f.glow;
  const halo = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
  halo.addColorStop(0, withAlpha(BURN.glow.colour, g.alpha));
  halo.addColorStop(1, withAlpha(BURN.glow.colour, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
  ctx.fill();
  for (const layer of f.layers) {
    ctx.globalAlpha = layer.alpha;
    ctx.fillStyle = layer.colour;
    fillLicks(ctx, f.licks, layer.share);
  }
  ctx.globalAlpha = f.emberAlpha;
  ctx.fillStyle = BURN.ember;
  ctx.beginPath();
  for (const e of f.embers) {
    ctx.moveTo(e.x + e.r, e.y);
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
  }
  ctx.fill();
  // The smoke darkens a touch instead; at its faint alpha it never hides the sprite.
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = BURN.smokeColour;
  for (const s of f.smoke) {
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
