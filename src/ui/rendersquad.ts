// The squad skills' tells (ID-340, design "Timed hordes" part 5): what a boss's Toxic Bomb, Howl and
// Fling look like on the field. A drum's target ring from the wind-up's start, the drum in the air and
// the cloud it leaves (the harmless one of a broken throw too); Howl's pulsing range ring and the
// daze on the survivors it stunned; Fling's outlined enemy, its flight and the dust where it lands.
// All of it is code-drawn like Poison pool's pool and the Canister's cloud (their equivalents here);
// the bosses' wind-up poses are pictures (sprites.ts).
import { BOSS_SKILL, ENEMIES, ENEMY_RADIUS, type BossSkill } from '../core/data.ts';
import { windingUp, toxicTarget } from '../core/hordeboss.ts';
import { flungLanding } from '../core/horde.ts';
import { radiusOf } from '../core/hordefield.ts';
import type { Defender, Enemy, Flung, Fume, Glob } from '../core/hordetypes.ts';
import { HEIGHT_SCALE, project, TILT, type Camera } from './projection.ts';
import { FLING_DUST, STILL, type Dust, type HeldSpot, type Pose } from './anim.ts';
import { ART_PX, ENEMY_ART, WIND_ART, type Art, type ArtId, type EnemyArt } from './sprites.ts';
import {
  COLOR,
  DEFENDER_TOP,
  ENEMY,
  groundCircle,
  STAND,
  type Scene,
  withAlpha,
  WIND_COLOUR,
} from './renderbase.ts';
import { bossPose, drawEnemy, drawShadow, enemyArtOf, windCue } from './renderenemy.ts';
import { cloudFade, cloudLook, drawStars, paintCloud } from './rendereffects.ts';

/** The squad skills' looks: px at zoom 1; colours beside each skill's wind-up glow (`WIND_COLOUR`). */
export const SQUAD_LOOK = {
  /** A thrown drum: its body, its bands, its size and its arc's height (a slab's). */
  drum: '#3f7d52',
  drumBand: '#15261b',
  drumSize: { w: 21, h: 27 },
  arc: 120,
  /** The cloud of a throw broken in the boss's hand: grey, so it reads as nothing to fear. */
  harmless: '#aab5ad',
  /** A flung enemy's arc: its peak height, and how far it lifts while it is held (at full wind-up). */
  flight: 90,
  lift: 30,
  /** Dust where a flung enemy lands (a slab's colour). */
  dust: '#b9b2a6',
  /** How long Howl's ring flashes full once it goes off, in fight s. */
  flash: 0.5,
} as const;

/** Toxic Bomb's target ring, drawn once per frame: where each drum about to land will fall. */
export function drawToxicMarks(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'time' | 'enemies' | 'defenders' | 'drums'>,
  clock: number,
  cam: Camera,
): void {
  const marks: { x: number; y: number }[] = [];
  for (const g of scene.drums ?? []) marks.push({ x: g.x, y: g.y });
  for (const e of scene.enemies) {
    if (windingUp(scene, e) !== 'toxic') continue;
    const at = toxicTarget(scene, e);
    if (at) marks.push(at);
  }
  for (const m of marks) {
    groundCircle(ctx, m.x, m.y, BOSS_SKILL.toxic.radius, cam);
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = WIND_COLOUR.toxic;
    ctx.fill();
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(clock * 12);
    ctx.strokeStyle = WIND_COLOUR.toxic;
    ctx.lineWidth = Math.max(2, 3 * cam.zoom);
    // Longer dashes than the Poison pool's ring, so the two never read alike.
    ctx.setLineDash([16 * cam.zoom, 6 * cam.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}

/**
 * Where a wind-up frame's hand is, as shares of the picture from its left and from its feet: Toxic
 * Bomb's raised palm (the drum sits on the fingers, a little forward of the wrist) and Fling's
 * clasped fists. Measured on the keyed sprites (the picture is 207 x 199 px).
 */
export const HANDS: Readonly<Partial<Record<ArtId, { x: number; up: number }>>> = {
  'horror-toxic': { x: 0.76, up: 0.88 },
  'horror-fling': { x: 0.46, up: 0.95 },
};

/** How high above the ground (world z) a plain Horror's raised hand holds the drum when it lets go. */
const HAND_Z =
  (STAND.enemy * (ENEMIES.horror.radius / ENEMY_RADIUS) * HANDS['horror-toxic']!.up) /
    HEIGHT_SCALE -
  ENEMY.z;

/** The share of a flight a flung enemy takes to leave the fists for its arc. */
const FLING_LET_GO = 0.2;
/** How far through the wind-up a held enemy has reached the fists (the rest it hangs there). */
const HOLD_BY = 0.8;
/** How much of a held enemy hangs below the fists that grip it (0.5 is its middle). */
const HOLD_BELOW = 0.45;

/** The wind-up frame `e` shows while `wind` runs (its plain look only), or null for its usual frames. */
export function windArtOf(
  e: Pick<Enemy, 'kind' | 'horror'>,
  wind: { skill: BossSkill } | null,
): ArtId | null {
  if (!wind) return null;
  const looks: Partial<Record<string, ArtId>> | undefined = WIND_ART[e.kind];
  const id = looks?.[wind.skill];
  return id && enemyArtOf(e) === ENEMY_ART[e.kind] ? id : null;
}

/** The point on screen of hand `id` of a sprite on `feet` (`height` px at zoom 1, in `pose`), or null. */
export function handOf(
  img: { width: number; height: number },
  id: ArtId,
  feet: { sx: number; sy: number },
  height: number,
  cam: Camera,
  pose: Readonly<Pose>,
): { sx: number; sy: number } | null {
  const spot = HANDS[id];
  if (!spot) return null;
  const dh = ((height * img.height) / ART_PX) * cam.zoom;
  const dw = (img.width / img.height) * dh;
  const lx = (spot.x - 0.5) * dw * pose.sx;
  const ly = -spot.up * dh * pose.sy;
  const c = Math.cos(pose.rot);
  const s = Math.sin(pose.rot);
  return {
    sx: feet.sx + pose.dx * cam.zoom + lx * c - ly * s,
    sy: feet.sy - pose.lift * cam.zoom + lx * s + ly * c,
  };
}

/**
 * A fixed spot above a boss's head (a plated or broken Horror, with no wind-up frame): its middle, a
 * little over the top of its walk frame, where the held drum floats.
 */
export function overheadOf(
  img: { height: number },
  feet: { sx: number; sy: number },
  height: number,
  cam: Camera,
  pose: Readonly<Pose>,
): { sx: number; sy: number } {
  const dh = ((height * img.height) / ART_PX) * cam.zoom;
  return {
    sx: feet.sx + pose.dx * cam.zoom,
    sy: feet.sy - pose.lift * cam.zoom - dh * pose.sy * 1.08,
  };
}

/** A drum held up in the hand of a Toxic Bomb's wind-up, fading in as it nears. */
export function drawHeldDrum(
  ctx: CanvasRenderingContext2D,
  hand: { sx: number; sy: number },
  k: number,
  cam: Camera,
): void {
  ctx.globalAlpha = Math.min(1, k * 4);
  paintDrum(ctx, hand, 0, cam);
  ctx.globalAlpha = 1;
}

/** A Toxic Bomb's drum arcing from its boss to the slot (like a Poison glob, a barrel), spinning. */
export function drawDrum(
  ctx: CanvasRenderingContext2D,
  g: Glob,
  time: number,
  cam: Camera,
  still: boolean,
): void {
  const t = Math.min(1, Math.max(0, (time - g.at) / (g.lands - g.at)));
  const x = g.fromX + (g.x - g.fromX) * t;
  const y = g.fromY + (g.y - g.fromY) * t;
  const shadow = project({ x, y }, cam);
  ctx.fillStyle = COLOR.shadow;
  ctx.beginPath();
  ctx.ellipse(shadow.sx, shadow.sy, 10 * cam.zoom, 4 * cam.zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  // It leaves the hand it was held in (the wind-up's frame), settling onto its arc.
  const z = ENEMY.z + 4 * SQUAD_LOOK.arc * t * (1 - t) + HAND_Z * (1 - t);
  const c = project({ x, y, z }, cam);
  paintDrum(ctx, c, still ? 0 : -t * Math.PI * 3, cam);
}

/**
 * A drum, centred on `c`, turned `turn` radians: a rounded barrel with a broad teal hazard band and a
 * drip under it, in a soft teal halo (so it never reads as a battery, ID-340 review).
 */
function paintDrum(
  ctx: CanvasRenderingContext2D,
  c: { sx: number; sy: number },
  turn: number,
  cam: Camera,
): void {
  const { w, h } = SQUAD_LOOK.drumSize;
  const bw = w * cam.zoom;
  const bh = h * cam.zoom;
  ctx.save();
  ctx.translate(c.sx, c.sy);
  ctx.save();
  ctx.scale(bh * 0.95, bh * 0.95);
  ctx.globalAlpha *= 0.45;
  ctx.fillStyle = unitGlow(ctx, WIND_COLOUR.toxic);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.rotate(turn);
  ctx.fillStyle = SQUAD_LOOK.drum;
  ctx.strokeStyle = SQUAD_LOOK.drumBand;
  ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bw * 0.3);
  ctx.fill();
  ctx.stroke();
  // The hazard band, round the middle, and a lid ring at each end.
  ctx.fillStyle = WIND_COLOUR.toxic;
  ctx.fillRect(-bw / 2, -bh * 0.17, bw, bh * 0.34);
  ctx.strokeRect(-bw / 2, -bh * 0.17, bw, bh * 0.34);
  ctx.beginPath();
  ctx.moveTo(-bw / 2, -bh * 0.36);
  ctx.lineTo(bw / 2, -bh * 0.36);
  ctx.moveTo(-bw / 2, bh * 0.36);
  ctx.lineTo(bw / 2, bh * 0.36);
  ctx.stroke();
  // A drip hanging under it.
  ctx.fillStyle = WIND_COLOUR.toxic;
  ctx.beginPath();
  ctx.ellipse(bw * 0.18, bh / 2 + 3 * cam.zoom, 2 * cam.zoom, 3.5 * cam.zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * A Toxic Bomb's cloud on the ground, under every sprite: the Canister's soft puffs in the drum's
 * teal at the cloud's 130 px, inside a thin ring so the edge reads; a harmless one (the boss was
 * made to drop the drum) is grey, fainter and dashed. Held still with Reduce motion (`clock` 0).
 */
export function drawFume(
  ctx: CanvasRenderingContext2D,
  f: Fume,
  time: number,
  clock: number,
  cam: Camera,
): void {
  const look = cloudLook(f, time, clock, cam, BOSS_SKILL.toxic.radius);
  if (!look) return;
  const colour = f.harmless ? SQUAD_LOOK.harmless : WIND_COLOUR.toxic;
  const fade = cloudFade(time, f);
  ctx.globalAlpha = f.harmless ? 0.5 : 1;
  paintCloud(ctx, look, colour);
  groundCircle(ctx, f.x, f.y, BOSS_SKILL.toxic.radius, cam);
  ctx.globalAlpha = (f.harmless ? 0.35 : 0.6) * fade;
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
  if (f.harmless) ctx.setLineDash([6 * cam.zoom, 6 * cam.zoom]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/**
 * Howl's tell (design part 5): from the wind-up's start, rings pulse out from the boss to the
 * 600 px range, a dashed range ring brightening as it nears; for `SQUAD_LOOK.flash` s after it
 * goes off the range ring holds full. With Reduce motion (`clock` 0) the pulses stand still as
 * three faint rings, and the range ring still brightens with the wind-up.
 */
export function drawHowls(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'time' | 'enemies'>,
  clock: number,
  cam: Camera,
): void {
  const R = BOSS_SKILL.howl.radius;
  for (const e of scene.enemies) {
    if (!e.horror?.skills.includes('howl')) continue;
    const wind = windCue(scene, e);
    const since = scene.time - (e.horror.fired.howl ?? -Infinity);
    const k = wind?.skill === 'howl' ? wind.k : since >= 0 && since < SQUAD_LOOK.flash ? 1 : null;
    if (k === null) continue;
    const fade = wind?.skill === 'howl' ? 1 : 1 - since / SQUAD_LOOK.flash;
    ctx.strokeStyle = WIND_COLOUR.howl;
    ctx.lineWidth = Math.max(2, 3 * cam.zoom);
    // A plated or broken boss has no wind-up frame to show it: a brighter range ring and a solid ring at its feet.
    const plain = wind?.skill !== 'howl' || windArtOf(e, wind) !== null;
    if (!plain) {
      groundCircle(ctx, e.x, e.y, 1.3 * radiusOf(e), cam);
      ctx.globalAlpha = 0.9;
      ctx.stroke();
    }
    groundCircle(ctx, e.x, e.y, R, cam);
    ctx.globalAlpha = (plain ? 0.25 + 0.5 * k : 0.45 + 0.5 * k) * fade;
    ctx.setLineDash([14 * cam.zoom, 8 * cam.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const p = clock === 0 ? (i + 1) / 3 : (clock * 1.2 + i / 3) % 1;
      groundCircle(ctx, e.x, e.y, R * p, cam);
      ctx.globalAlpha = (clock === 0 ? 0.22 : 0.7 * (1 - p)) * (0.35 + 0.65 * k) * fade;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** An enemy a boss's Fling holds for its wind-up: how far along it is, and who holds it. */
export interface Grab {
  k: number;
  boss: Enemy;
}

/** The enemies bosses are lifting now (Fling's wind-up), by id; built once a frame, bosses only. */
export function grabsOf(scene: Pick<Scene, 'time' | 'enemies'>): Map<number, Grab> {
  const out = new Map<number, Grab>();
  for (const b of scene.enemies) {
    if (b.horror?.grab === undefined) continue;
    const w = windCue(scene, b);
    if (w?.skill === 'fling') out.set(b.horror.grab, { k: w.k, boss: b });
  }
  return out;
}

/** The pose of an enemy held aloft: lifted off the ground as the wind-up nears its end. */
export const heldPose = (k: number) => ({ ...STILL, lift: SQUAD_LOOK.lift * k });

/** A held enemy's place: its feet and its ground shadow, between where it stood and the boss's fists. */
export interface HeldAt {
  feet: { sx: number; sy: number };
  ground: { sx: number; sy: number };
  /** Its feet in the world (between where it stood and the boss, and how high up): where its stars circle. */
  world: { x: number; y: number; z: number };
}

const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;

/**
 * Where the enemy Fling holds is drawn (ID-340): lifted from where it stood to the boss's raised
 * fists over the wind-up (with Reduce motion, at the fists at once), hanging so the fists grip it
 * about its middle, and kept under the top of the view. Null where the boss has no Fling frame
 * (a plated or broken Horror), which lifts it where it stands (`heldPose`) instead.
 */
export function heldAt(
  art: Art,
  scene: Pick<Scene, 'time' | 'enemies'>,
  grab: Grab,
  prey: Enemy,
  cam: Camera,
  reduced: boolean,
  memo?: Map<number, HeldSpot>,
): HeldAt | null {
  const boss = grab.boss;
  const wind = windCue(scene, boss);
  const id = windArtOf(boss, wind);
  const img = id ? art[id] : undefined;
  if (!wind || !id || !img) return null;
  const bossGround = project({ x: boss.x, y: boss.y }, cam);
  const pose = bossPose(STILL, boss, wind);
  const hand = handOf(
    img,
    id,
    bossGround,
    STAND.enemy * (radiusOf(boss) / ENEMY_RADIUS),
    cam,
    pose,
  );
  if (!hand) return null;
  const preyGround = project({ x: prey.x, y: prey.y }, cam);
  const preyImg = art[enemyArtOf(prey).walk[1]];
  const preyH =
    ((STAND.enemy * (radiusOf(prey) / ENEMY_RADIUS) * preyImg.height) / ART_PX) * cam.zoom;
  const target = { sx: hand.sx, sy: Math.max(hand.sy + HOLD_BELOW * preyH, preyH + 2) };
  const p = reduced ? 1 : Math.min(1, grab.k / HOLD_BY);
  const e = p * p * (3 - 2 * p);
  memo?.set(prey.id, {
    x: boss.x,
    y: boss.y,
    dx: (target.sx - bossGround.sx) / cam.zoom,
    dy: (target.sy - bossGround.sy) / cam.zoom,
  });
  const feet = { sx: lerp(preyGround.sx, target.sx, e), sy: lerp(preyGround.sy, target.sy, e) };
  const ground = {
    sx: lerp(preyGround.sx, bossGround.sx, e),
    sy: lerp(preyGround.sy, bossGround.sy, e),
  };
  return {
    feet,
    ground,
    world: {
      x: lerp(prey.x, boss.x, e),
      y: lerp(prey.y, boss.y, e),
      z: (ground.sy - feet.sy) / cam.zoom / HEIGHT_SCALE,
    },
  };
}

/**
 * A grabbed or flying enemy's outline in Fling's pink: a solid ring at its feet and a pulsing halo
 * round its body, so it reads at any size and under Reduce motion (`clock` 0 holds the pulse).
 */
export function drawOutlined(
  ctx: CanvasRenderingContext2D,
  feet: { sx: number; sy: number },
  size: number,
  clock: number,
  cam: Camera,
  foot = true,
): void {
  const r = ENEMY.shadow * size * 1.6 * cam.zoom;
  ctx.strokeStyle = WIND_COLOUR.fling;
  ctx.lineWidth = Math.max(2, 3 * cam.zoom);
  // The ring at its feet is for an enemy on the ground; one held in the fists has only its halo.
  if (foot) {
    ctx.beginPath();
    ctx.ellipse(feet.sx, feet.sy, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.7 + 0.3 * Math.sin(clock * 14);
  ctx.beginPath();
  ctx.ellipse(feet.sx, feet.sy - r * 1.1, r * 0.55, r * 0.95, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** A pink tether on the ground from each lifting boss to the enemy it holds. */
export function drawTethers(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'time' | 'enemies'>,
  grabs: ReadonlyMap<number, Grab>,
  cam: Camera,
): void {
  for (const [id, g] of grabs) {
    // A boss with a Fling frame lifts its prey to its fists, so there is nothing to tether.
    if (windArtOf(g.boss, windCue(scene, g.boss))) continue;
    const prey = scene.enemies.find((e) => e.id === id);
    if (!prey) continue;
    const a = project({ x: g.boss.x, y: g.boss.y }, cam);
    const b = project({ x: prey.x, y: prey.y }, cam);
    ctx.globalAlpha = 0.35 + 0.4 * g.k;
    ctx.strokeStyle = WIND_COLOUR.fling;
    ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
    ctx.setLineDash([6 * cam.zoom, 5 * cam.zoom]);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}

/** Where flung enemy `f` is `time` s into the fight: along its arc to the wall, `t` of the way. */
export function flungAt(
  scene: Pick<Scene, 'layers'>,
  f: Flung,
  time: number,
): { x: number; y: number; z: number; t: number } {
  const t = Math.min(1, Math.max(0, (time - f.at) / (f.lands - f.at)));
  const land = flungLanding(scene, f);
  return {
    x: f.fromX + (land.x - f.fromX) * t,
    y: f.fromY + (land.y - f.fromY) * t,
    z: ENEMY.z + 4 * SQUAD_LOOK.flight * t * (1 - t),
    t,
  };
}

/** An enemy in flight (Fling): its shadow on the ground, then the body on its arc, outlined, turning once. */
export function drawFlung(
  ctx: CanvasRenderingContext2D,
  art: Art,
  scene: Pick<Scene, 'layers'>,
  f: Flung,
  time: number,
  clock: number,
  cam: Camera,
  still: boolean,
  held?: Map<number, HeldSpot>,
  at: ReturnType<typeof flungAt> = flungAt(scene, f, time),
): void {
  const size = radiusOf(f.enemy) / ENEMY_RADIUS;
  let ground = project({ x: at.x, y: at.y }, cam);
  let feet = project(at, cam);
  // It leaves the boss's fists, not where it stood: it settles onto its arc over the first fifth.
  const spot = held?.get(f.enemy.id);
  if (spot) {
    const q = Math.min(1, at.t / FLING_LET_GO);
    if (q >= 1) held?.delete(f.enemy.id);
    const from = project({ x: spot.x, y: spot.y }, cam);
    feet = {
      ...feet,
      sx: lerp(from.sx + spot.dx * cam.zoom, feet.sx, q),
      sy: lerp(from.sy + spot.dy * cam.zoom, feet.sy, q),
    };
    ground = { ...ground, sx: lerp(from.sx, ground.sx, q), sy: lerp(from.sy, ground.sy, q) };
  }
  drawShadow(ctx, ground, 1, cam, size);
  const frames: EnemyArt = enemyArtOf(f.enemy);
  drawEnemy(ctx, art, f.enemy.kind, frames, 1, feet, cam, {
    ...STILL,
    rot: still ? 0 : at.t * Math.PI * 2,
  });
  drawOutlined(ctx, feet, size, clock, cam);
}

/**
 * The dust where a flung enemy landed on the wall (a slab's dust, code-drawn like it, with a few
 * puffs rising): a ring growing on the ground, `FLING_DUST.time` s of fight time.
 */
export function drawDust(ctx: CanvasRenderingContext2D, d: Dust, time: number, cam: Camera): void {
  const age = (time - d.at) / FLING_DUST.time;
  if (!(age >= 0 && age < 1)) return;
  groundCircle(ctx, d.x, d.y, 14 + 34 * age, cam);
  ctx.globalAlpha = 0.6 * (1 - age);
  ctx.fillStyle = SQUAD_LOOK.dust;
  ctx.fill();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = project(
      { x: d.x + Math.cos(a) * 26 * age, y: d.y + Math.sin(a) * 26 * age, z: 6 + 22 * age },
      cam,
    );
    ctx.globalAlpha = 0.75 * (1 - age);
    ctx.beginPath();
    ctx.ellipse(
      c.sx,
      c.sy,
      (5 + 7 * age) * cam.zoom,
      (5 + 7 * age) * cam.zoom * (1 - TILT / 2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Whether survivor `d` stands in a Toxic Bomb's cloud now (a harmless one doesn't count): the view's
 * poison tint. A Poison pool keeps its own look (ID-222), untinted.
 */
export function gassed(scene: Pick<Scene, 'fumes'>, d: Pick<Defender, 'x' | 'y' | 'hp'>): boolean {
  if (d.hp <= 0) return false;
  return !!scene.fumes?.some(
    (f) => !f.harmless && Math.hypot(d.x - f.x, d.y - f.y) <= BOSS_SKILL.toxic.radius,
  );
}

/**
 * The one soft glow (unit radius, `colour` solid at its heart and clear at its rim) each context
 * builds once per colour; every use places it with a transform and sets its strength with
 * `globalAlpha`, so no gradient is built per frame.
 */
const GLOWS = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();
function unitGlow(ctx: CanvasRenderingContext2D, colour: string): CanvasGradient {
  let glows = GLOWS.get(ctx);
  if (!glows) GLOWS.set(ctx, (glows = new Map()));
  let glow = glows.get(colour);
  if (!glow) {
    glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, withAlpha(colour, 1));
    glow.addColorStop(1, withAlpha(colour, 0));
    glows.set(colour, glow);
  }
  return glow;
}

/** The poison tint under a survivor in a cloud: a sick glow on the ground round their feet. */
export function drawPoisonTint(
  ctx: CanvasRenderingContext2D,
  feet: { sx: number; sy: number },
  clock: number,
  cam: Camera,
): void {
  const r = 26 * cam.zoom;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(feet.sx, feet.sy - r * 0.6);
  ctx.scale(r * 1.1, r * 1.4);
  ctx.globalAlpha = 0.5 + 0.12 * Math.sin(clock * 6);
  ctx.fillStyle = unitGlow(ctx, WIND_COLOUR.toxic);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The daze mark over a stunned survivor's head (Howl): the same ring of stars a Flashbang puts on an enemy. */
export function drawDaze(
  ctx: CanvasRenderingContext2D,
  d: Pick<Defender, 'x' | 'y'>,
  index: number,
  z0: number,
  clock: number,
  cam: Camera,
): void {
  drawStars(ctx, { id: index }, { x: d.x, y: d.y, z: z0 + DEFENDER_TOP }, clock, cam);
}
