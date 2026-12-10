// Drawing shots and throws: muzzle flashes, bullets and tracers, impacts, grenades, mortars and thrown items, blasts.
import {
  IMPACT_FLASH,
  MUZZLE_FLASH,
  SKILL_FLASH,
  IGNITE_FLASH,
  SKILLS,
  CARD,
  THROW_FALL,
} from '../core/data.ts';
import { WALL_GUN } from '../core/hordeshots.ts';
import type { Bullet, Defender, Grenade, Impact, Incoming, Throwable } from '../core/hordetypes.ts';
import { createRng } from '../core/rng.ts';
import {
  BLAST,
  blastLook,
  blastSeed,
  FIREBALL,
  fireFrames,
  paintDiscs,
  paintRing,
  type BlastKind,
  type BlastLook,
} from './explosion.ts';
import { BOMB, bombAt } from './bomb.ts';
import { HEIGHT_SCALE, postFloor, project, type Camera } from './projection.ts';
import {
  lookOf,
  SCORCH_ART,
  BOMB_ART,
  CARD_ICON,
  THROW_LOOKS,
  type GunId,
  ART_PX,
  type Art,
} from './sprites.ts';
import {
  type Scene,
  MUZZLE,
  STAND,
  sized,
  withAlpha,
  COLOR,
  ENEMY,
  EFFECT,
  groundCircle,
  groundArt,
} from './renderbase.ts';
import {
  wallGunAt,
  wallGunTip,
  wallGunAim,
  TURRET_OWNER,
  turretFloor,
  gunOf,
  gunIdOf,
} from './renderwall.ts';

/**
 * An airstrike bomb (ID-107): the Heavy Rounds shell, `BOMB.length` long, dropped from the
 * sky straight down onto its spot over `THROW_FALL` (`bombAt` in bomb.ts, ID-290); its
 * shadow (`bombShadow` radius, darkening to `shadowAlpha`) grows under it as it nears the
 * ground. A survivor's thrown Flashbang or Molotov (ID-139; they
 * fell from the sky as skills before) is `item` across, spinning `spin` turns a second: a
 * flashbang a grey canister, a molotov its icon's bottle.
 */
export const THROWN = {
  spin: 2.5,
  item: 26,
  /** A thrown Flashbang or Molotov in the thrower's hand at the wind-up, across. */
  held: 11,
  shadowAlpha: 0.9,
  can: '#8a9097',
  canEdge: '#1d1f22',
  canShine: '#c9ced4',
  /** A thrown Toxin Canister's body and band (ID-286). */
  toxin: '#a64fe0',
  toxinBand: '#e2b4ff',
  bombShadow: 18,
} as const;

/**
 * How far airstrike bomb `i` has fallen at `time` (ID-107): 0 just
 * dropped, 1 landing; null before it drops or once it has landed.
 */
export function thrownFall(i: Incoming, time: number): number | null {
  const u = 1 - (i.at - time) / THROW_FALL;
  return u >= 0 && u <= 1 ? u : null;
}
/**
 * A bullet in flight (ID-070), in px at zoom 1: a white `head` capsule `len` long and `w`
 * wide on a dark backing `edge` px wider each side, with a `glow` halo; a `tail` that thins
 * from `w` to `end` and fades from white through its gun's colour to clear; and a `shadow`
 * of the same shape on the ground under it, `w` wide at its head. Only the head has a rim.
 */
export const BULLET = {
  head: { len: 6, w: 2.5, edge: 1, backing: 'rgba(20, 14, 6, 0.5)' },
  glow: { r: 5, alpha: 0.35 },
  tail: { end: 0.5, white: 0.2, alpha: 0.9 },
  shadow: { w: 1.5, colour: 'rgba(0, 0, 0, 0.22)' },
} as const;
/**
 * A bullet's tail is its gun's `tracer` length plus one 60 fps frame of its flight at the
 * game speed, counted up to `pace` 2 (ID-070): about a frame's travel, so it reads as a
 * bullet and not a beam. At 3× the bright head carries the eye over the small gap. At 5×
 * and up it is counted as `fast` 3 (ID-145): a bullet then jumps five frames' flight a
 * frame, and a 2× tail left gaps as long as itself, read as flicker; 3 keeps the gaps
 * short and the bullets still separate.
 */
export const TAIL = { frame: 1 / 60, pace: 2, fast: 3 } as const;

/** The game speed a bullet's tail is counted at (`TAIL`), from the speed it is shown at. */
export function tailPace(pace: number | undefined): number {
  const p = Math.max(pace ?? 1, 1);
  return p >= 5 ? TAIL.fast : Math.min(p, TAIL.pace);
}
/**
 * A muzzle flash's look (ID-088), in px at zoom 1. Fire leaves the barrel end as `tongues`,
 * each `[turn off the shot in rad, length, width]`: the long one along the shot, short ones
 * flaring out to the sides. Each tongue is an `edge`-coloured flame with a hot pale centre,
 * on a soft `halo` of that colour, with a white-hot dot at the muzzle. A pistol's is small,
 * an SMG's thin and spiky (its flames' lengths vary more, `roll`), a rifle's long, a
 * sniper's a long needle, a shotgun's a wide fan, an LMG's a big star (ID-135's guns below); a turret's is a
 * cold, electric cross, unlike any survivor's; the Wall Machine Gun's (ID-280) a bigger star
 * than the LMG's.
 */
export type FlashStyle = {
  readonly tongues: readonly (readonly [number, number, number])[];
  readonly halo: number;
  readonly edge: string;
  /** Each flame's length × 1 ± this per shot; `FLASH.tongue` when unset. */
  readonly roll?: number;
};
const GUNFIRE = '#ff9a3c';
export const FLASH_STYLE: Readonly<Record<GunId | 'turret' | 'wallGun', FlashStyle>> = {
  pistol: {
    tongues: [
      [0, 6, 3],
      [-1.1, 2.5, 1.5],
      [1.1, 2.5, 1.5],
    ],
    halo: 3,
    edge: GUNFIRE,
  },
  smg: {
    tongues: [
      [0, 8, 2.4],
      [-0.9, 3, 1.5],
      [0.9, 3, 1.5],
    ],
    halo: 3.5,
    edge: GUNFIRE,
    roll: 0.4,
  },
  rifle: {
    tongues: [
      [0, 10, 3],
      [-0.9, 3.5, 1.5],
      [0.9, 3.5, 1.5],
    ],
    halo: 4,
    edge: GUNFIRE,
  },
  sniper: {
    tongues: [
      [0, 13, 2.5],
      [-1.2, 2.8, 1.5],
      [1.2, 2.8, 1.5],
    ],
    halo: 4.5,
    edge: GUNFIRE,
  },
  shotgun: {
    tongues: [
      [0, 9, 4],
      [-0.4, 7.5, 3.5],
      [0.4, 7.5, 3.5],
      [-1.2, 3, 1.5],
      [1.2, 3, 1.5],
    ],
    halo: 5,
    edge: GUNFIRE,
  },
  lmg: {
    tongues: [
      [0, 11, 4],
      [-0.8, 5, 2],
      [0.8, 5, 2],
      [-2.2, 2.5, 1.5],
      [2.2, 2.5, 1.5],
    ],
    halo: 5,
    edge: GUNFIRE,
  },
  // ID-135: the Hand Cannon's a short, fat blast; the Machine Pistol's a small, spiky
  // flicker; the Assault Rifle's between the rifle's and the LMG's.
  handcannon: {
    tongues: [
      [0, 8, 4.5],
      [-1, 4, 2.5],
      [1, 4, 2.5],
    ],
    halo: 5,
    edge: GUNFIRE,
  },
  machinepistol: {
    tongues: [
      [0, 6, 2],
      [-1, 2.5, 1.2],
      [1, 2.5, 1.2],
    ],
    halo: 3,
    edge: GUNFIRE,
    roll: 0.5,
  },
  assault: {
    tongues: [
      [0, 10, 3.5],
      [-0.9, 4, 1.8],
      [0.9, 4, 1.8],
    ],
    halo: 4.5,
    edge: GUNFIRE,
  },
  // The Cartridge Shotgun's: the pump's fan, a little smaller.
  cartridge: {
    tongues: [
      [0, 8, 3.5],
      [-0.4, 6.5, 3],
      [0.4, 6.5, 3],
      [-1.2, 2.5, 1.5],
      [1.2, 2.5, 1.5],
    ],
    halo: 4.5,
    edge: GUNFIRE,
  },
  turret: {
    tongues: [
      [0, 9, 3],
      [-Math.PI / 2, 4, 2],
      [Math.PI / 2, 4, 2],
      [Math.PI, 2.5, 1.5],
    ],
    halo: 4,
    edge: '#8fd3ff',
  },
  // The Wall Machine Gun (ID-280): a heavy mounted gun, so a bigger, hotter star than the
  // LMG's, in gunfire, not the turrets' cold cross its `turret:` owner id would give it.
  wallGun: {
    tongues: [
      [0, 17, 6],
      [-0.75, 8, 3],
      [0.75, 8, 3],
      [-2.1, 4, 2],
      [2.1, 4, 2],
    ],
    halo: 8,
    edge: '#ffb347',
  },
};
/**
 * A muzzle flash over its `MUZZLE_FLASH` (ID-088): it flares up from `from` of its size
 * over the first `rise` of its life at full brightness, then shrinks by `shrink` and fades
 * fast (squared) to nothing; its glow fades faster still (cubed), so the tail is a thin
 * ember, not a smudge. Each shot rolls its own look (seeded by who fired and when, so a
 * replay matches): the whole flash × 1 ± `size`, turned up to `spin` rad, and each
 * tongue's length × 1 ± `tongue` (or its style's `roll`). The tongues' hot centre (`hot`)
 * is that share of each; the `core` dot's radius is that share of the main tongue's
 * width; the halo peaks at `halo`. The main flame reaches at least `reach` px on screen,
 * so it still points at 0.5× zoom. All of it adds light (drawn `lighter`), so it never
 * covers the sprites behind it.
 */
export const FLASH = {
  rise: 0.15,
  from: 0.6,
  shrink: 0.3,
  size: 0.15,
  spin: 0.12,
  tongue: 0.3,
  hot: 0.55,
  core: 0.6,
  halo: 0.6,
  reach: 2.5,
  edgeAlpha: 0.8,
  centre: '#fff2b0',
  white: '#fffdf2',
} as const;
/** The share of `IMPACT_FLASH` a hit's white spark shows for, shrinking and fading (ID-070). */
const SPARK_SHARE = 0.4;

/**
 * The barrel end of whoever shoots from `(x, y)`: a turret there, else the defender on
 * the post there (bullets leave their post's or turret's exact coordinates), else a
 * defender walking on the ground.
 */
function muzzleAt(
  scene: Scene,
  x: number,
  y: number,
  owner: string,
): { x: number; y: number; z: number } {
  // The Wall Machine Gun (ID-264) fires from its own spot on the wall.
  if (owner === WALL_GUN) {
    const g = wallGunAt(scene);
    const tip = wallGunTip(wallGunAim(scene));
    // On its own segment's row, which is not always the row its rounds start from (the field's middle).
    return { x: x + tip.dx, y: g?.y ?? y, z: (g?.z ?? 0) + tip.z };
  }
  // Found by who fired (`turret:<id>`, as the shot and its sound name it), like its flash.
  const turret = scene.turrets.find((t) => `${TURRET_OWNER}${t.id}` === owner);
  if (turret) {
    const floor = turretFloor(scene.layers, turret) + MUZZLE.turret.z;
    return { x: x + MUZZLE.turret.dx, y, z: floor };
  }
  const post = scene.posts.find((p) => p.x === x && p.y === y);
  const floor = post ? postFloor(scene.layers, post) : 0;
  // A Gunner fires with their gun aimed: its muzzle is where the aim sprite's barrel ends.
  // Found by who fired, since a shooter walking between posts has moved on from `(x, y)`.
  const shooter = scene.defenders.find((d) => d.id === owner);
  const gun = shooter ? gunOf(shooter) : null;
  if (!gun) return { x: x + MUZZLE.defender.dx, y, z: floor + MUZZLE.defender.z };
  const px = STAND.defender / ART_PX;
  return { x: x + gun.barrel.x * px, y, z: floor + (gun.barrel.y * px) / HEIGHT_SCALE };
}

/** The newest of `owner`'s shots still flashing and how far into `MUZZLE_FLASH` it is, 0…1. */
function flashOf(scene: Scene, owner: string): { at: number; age: number } | null {
  let shot: { at: number; age: number } | null = null;
  for (const k of scene.shots) {
    const a = (scene.time - k.at) / MUZZLE_FLASH;
    if (k.owner === owner && a >= 0 && a < 1 && (shot === null || a < shot.age)) {
      shot = { at: k.at, age: a };
    }
  }
  return shot;
}

/**
 * Whose flash look `owner` fires with (ID-088): the Wall Machine Gun's own (ID-280); a
 * turret's own; a Gunner's primary's, as
 * their sprite holds it (the rifle's for any other gun); anyone else's sidearm, a pistol's.
 */
function flashStyleOf(scene: Scene, owner: string): FlashStyle {
  if (owner === WALL_GUN) return FLASH_STYLE.wallGun;
  if (owner.startsWith(TURRET_OWNER)) return FLASH_STYLE.turret;
  const d = scene.defenders.find((s) => s.id === owner);
  const gun = d ? gunIdOf(d) : null;
  return gun ? FLASH_STYLE[gun] : FLASH_STYLE.pistol;
}

/** A seed for one shot's flash from who fired it and when, so a replay draws it the same. */
function flashSeed(owner: string, at: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < owner.length; i++) h = Math.imul(h ^ owner.charCodeAt(i), 0x01000193);
  return (h ^ Math.round(at * 1000)) >>> 0;
}

/** A muzzle flash as drawn on screen (ID-088): see `FLASH`. */
export interface FlashShape {
  /** The barrel end. */
  at: Point;
  /** How bright its flames are now, 0…1, and its glow (fading faster). */
  alpha: number;
  glow: number;
  halo: number;
  /** Each tongue's outer flame and hot centre, as 4-point outlines. */
  flames: Point[][];
  centres: Point[][];
  /** The white-hot dot's radius at the barrel end. */
  core: number;
  edge: string;
}

/**
 * One shot's muzzle flash (design §15, ID-088) at the barrel end `at` on screen, pointing
 * `turn` rad along the shot, `age` into its `MUZZLE_FLASH` (0…1), in `style` and with the
 * look its `seed` rolls. Every size stays at least `EFFECT.min` px on screen.
 */
export function flashShape(
  at: Point,
  turn: number,
  age: number,
  style: FlashStyle,
  seed: number,
  cam: Camera,
): FlashShape {
  const rng = createRng(seed);
  const roll = (spread: number): number => 1 + (rng() * 2 - 1) * spread;
  const rising = age < FLASH.rise;
  const fade = rising ? 0 : (age - FLASH.rise) / (1 - FLASH.rise);
  const grow =
    (rising ? FLASH.from + ((1 - FLASH.from) * age) / FLASH.rise : 1 - FLASH.shrink * fade) *
    roll(FLASH.size);
  const spin = turn + (rng() * 2 - 1) * FLASH.spin;
  const tongue = (off: number, len: number, w: number, share: number, least: number): Point[] => {
    const a = spin + off;
    const [ux, uy, nx, ny] = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)];
    const l = Math.max(least * share, sized(len * grow * share, cam));
    const half = sized(w * grow * share, cam) / 2;
    const along = (d: number, side: number): Point => ({
      sx: at.sx + ux * d + nx * side,
      sy: at.sy + uy * d + ny * side,
    });
    return [along(-half * 0.6, 0), along(l * 0.3, half), along(l, 0), along(l * 0.3, -half)];
  };
  const flames: Point[][] = [];
  const centres: Point[][] = [];
  style.tongues.forEach(([off, len, w], i) => {
    const l = len * roll(style.roll ?? FLASH.tongue);
    // The main flame keeps its point even at 0.5× zoom.
    const least = i === 0 ? FLASH.reach : 0;
    flames.push(tongue(off, l, w, 1, least));
    centres.push(tongue(off, l, w, FLASH.hot, least));
  });
  const main = style.tongues[0]?.[2] ?? 0;
  const left = 1 - fade;
  return {
    at,
    alpha: rising ? 1 : left ** 2,
    glow: rising ? 1 : left ** 3,
    halo: sized(style.halo * grow, cam),
    flames,
    centres,
    core: sized(main * FLASH.core * grow, cam),
    edge: style.edge,
  };
}

/** Fills each outline in `shapes` as one path. */
function fillOutlines(ctx: CanvasRenderingContext2D, shapes: readonly Point[][]): void {
  ctx.beginPath();
  for (const s of shapes) {
    s.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
    ctx.closePath();
  }
  ctx.fill();
}

/** A muzzle flash at the barrel end of whoever shoots from `(x, y)`, over `MUZZLE_FLASH`. */
export function drawFlash(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  owner: string,
  x: number,
  y: number,
  cam: Camera,
): void {
  const shot = flashOf(scene, owner);
  if (shot === null) return;
  const c = project(muzzleAt(scene, x, y, owner), cam);
  // It points along the shot (its newest bullet; ahead, into the field, with none).
  let newest: Bullet | null = null;
  let least = Infinity;
  for (const b of scene.bullets) {
    const flown = Math.hypot(b.x - b.fromX, b.y - b.fromY);
    if (b.owner === owner && flown < least) [newest, least] = [b, flown];
  }
  const ahead = newest
    ? project({ x: newest.fromX + newest.dx, y: newest.fromY + newest.dy }, cam)
    : null;
  const from = newest ? project({ x: newest.fromX, y: newest.fromY }, cam) : null;
  const turn = ahead && from ? Math.atan2(ahead.sy - from.sy, ahead.sx - from.sx) : 0;
  paintFlash(
    ctx,
    flashShape(c, turn, shot.age, flashStyleOf(scene, owner), flashSeed(owner, shot.at), cam),
  );
}

/** Paints a muzzle flash's shape (`flashShape`); the door gun's (ID-371) is painted the same way. */
export function paintFlash(ctx: CanvasRenderingContext2D, f: FlashShape): void {
  // All of it adds light, so it never covers what's behind it.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = f.glow;
  const halo = ctx.createRadialGradient(f.at.sx, f.at.sy, 0, f.at.sx, f.at.sy, f.halo);
  halo.addColorStop(0, withAlpha(f.edge, FLASH.halo));
  halo.addColorStop(1, withAlpha(f.edge, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(f.at.sx, f.at.sy, f.halo, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = f.alpha * FLASH.edgeAlpha;
  ctx.fillStyle = f.edge;
  fillOutlines(ctx, f.flames);
  ctx.globalAlpha = f.alpha;
  ctx.fillStyle = FLASH.centre;
  fillOutlines(ctx, f.centres);
  ctx.fillStyle = FLASH.white;
  ctx.beginPath();
  ctx.arc(f.at.sx, f.at.sy, f.core, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export type Point = { sx: number; sy: number };
/** Where a bullet is drawn on screen (ID-070): its head and tail, and both on the ground. */
export interface BulletShape {
  head: Point;
  tail: Point;
  groundHead: Point;
  groundTail: Point;
  /** The tail's length in world px along the flight. */
  length: number;
  /** A wall gun round still behind its barrel tip (ID-271): not drawn yet. */
  inBarrel: boolean;
}

/** A bullet's tracer colour: its gun's, but the wall gun's own (ID-271) whatever the core says. */
export function tracerColour(b: Pick<Bullet, 'owner' | 'tracer'>): string {
  return b.owner === WALL_GUN ? COLOR.wallGunTracer : b.tracer.colour;
}

/**
 * A bullet's shape on screen (design §15, ID-070). Its head is carried on from its last
 * step by the fight's `acc` (the sim moves it in whole steps; drawn there, it would jump),
 * never past the spot it was aimed at before it gets there, nor past the end of its
 * flight. It drops from the muzzle to body height over the distance it was aimed. Its tail
 * is its gun's tracer plus one frame of flight at the game speed (counted as `tailPace`),
 * and never reaches back past the muzzle.
 */
export function bulletShape(scene: Scene, b: Bullet, cam: Camera): BulletShape {
  const m = muzzleAt(scene, b.fromX, b.fromY, b.owner);
  const muzzle = m.z;
  // A wall gun's burst is staggered back behind its muzzle (`CARD.wallGun.gap`), so its distance is signed.
  const wall = b.owner === WALL_GUN;
  const flown = wall
    ? (b.x - b.fromX) * b.dx + (b.y - b.fromY) * b.dy
    : Math.hypot(b.x - b.fromX, b.y - b.fromY);
  let lead = Math.max(0, Math.min(b.speed * (scene.acc ?? 0), b.left));
  if (flown < b.aim) lead = Math.min(lead, b.aim - flown);
  const at = flown + lead;
  const pace = tailPace(scene.pace);
  const length = Math.min(b.tracer.length + b.speed * TAIL.frame * pace, Math.max(at, 0));
  const zAt = (d: number): number =>
    muzzle + (ENEMY.z - muzzle) * Math.min(1, b.aim > 0 ? Math.max(d, 0) / b.aim : 1);
  // The wall gun's rounds leave the barrel tip, wherever it points, and join their true line by the
  // spot they were aimed at (ID-271): the tip's offset from where they started shrinks to nothing.
  const reachX = wall ? m.x - b.fromX : 0;
  const reachY = wall ? m.y - b.fromY : 0;
  const left = (d: number): number => 1 - Math.min(1, Math.max(0, b.aim > 0 ? d / b.aim : 1));
  const hx = b.x + b.dx * lead + reachX * left(at);
  const hy = b.y + b.dy * lead + reachY * left(at);
  const tx = hx - b.dx * length + reachX * (left(at - length) - left(at));
  const ty = hy - b.dy * length + reachY * (left(at - length) - left(at));
  return {
    head: project({ x: hx, y: hy, z: zAt(at) }, cam),
    tail: project({ x: tx, y: ty, z: zAt(at - length) }, cam),
    groundHead: project({ x: hx, y: hy }, cam),
    groundTail: project({ x: tx, y: ty }, cam),
    length,
    inBarrel: wall && at < 0,
  };
}

/** A quad from `head` (`wHead` wide) thinning to `tail` (`wTail` wide), filled with `fill`. */
function taper(
  ctx: CanvasRenderingContext2D,
  head: Point,
  tail: Point,
  wHead: number,
  wTail: number,
  fill: string | CanvasGradient,
): void {
  const len = Math.hypot(head.sx - tail.sx, head.sy - tail.sy);
  if (len === 0) return;
  // The unit normal to the flight on screen.
  const nx = -(head.sy - tail.sy) / len;
  const ny = (head.sx - tail.sx) / len;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(head.sx + (nx * wHead) / 2, head.sy + (ny * wHead) / 2);
  ctx.lineTo(tail.sx + (nx * wTail) / 2, tail.sy + (ny * wTail) / 2);
  ctx.lineTo(tail.sx - (nx * wTail) / 2, tail.sy - (ny * wTail) / 2);
  ctx.lineTo(head.sx - (nx * wHead) / 2, head.sy - (ny * wHead) / 2);
  ctx.closePath();
  ctx.fill();
}

/**
 * Bullets in flight (design §15, ID-070), as bullets and not beams: a white head capsule on
 * a dark backing with a soft glow in its gun's colour, a tail that thins and fades to clear,
 * and a faint shadow on the ground under it. `bullets` share a muzzle (a shotgun's pellets):
 * every shadow and backing goes down before any tail or head, so none darkens another.
 */
export function drawBullets(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  bullets: readonly Bullet[],
  cam: Camera,
): void {
  const shapes = bullets
    .map((b) => ({ ...bulletShape(scene, b, cam), colour: tracerColour(b) }))
    .filter((s) => !s.inBarrel);
  const w = sized(BULLET.head.w, cam);
  const end = BULLET.tail.end * cam.zoom;
  const capsule = (s: (typeof shapes)[number], colour: string, width: number): void => {
    const len = Math.hypot(s.head.sx - s.tail.sx, s.head.sy - s.tail.sy);
    const reach = Math.min(Math.max(0, sized(BULLET.head.len, cam) - width), len);
    const ux = len > 0 ? (s.head.sx - s.tail.sx) / len : 1;
    const uy = len > 0 ? (s.head.sy - s.tail.sy) / len : 0;
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.head.sx - ux * reach, s.head.sy - uy * reach);
    ctx.lineTo(s.head.sx, s.head.sy);
    ctx.stroke();
    ctx.restore();
  };
  ctx.globalAlpha = 1;
  for (const s of shapes) {
    taper(ctx, s.groundHead, s.groundTail, sized(BULLET.shadow.w, cam), end, BULLET.shadow.colour);
  }
  for (const s of shapes) capsule(s, BULLET.head.backing, w + 2 * BULLET.head.edge);
  for (const s of shapes) {
    const glow = ctx.createRadialGradient(
      s.head.sx,
      s.head.sy,
      0,
      s.head.sx,
      s.head.sy,
      sized(BULLET.glow.r, cam),
    );
    glow.addColorStop(0, withAlpha(s.colour, BULLET.glow.alpha));
    glow.addColorStop(1, withAlpha(s.colour, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(s.head.sx, s.head.sy, sized(BULLET.glow.r, cam), 0, Math.PI * 2);
    ctx.fill();
    const fade = ctx.createLinearGradient(s.head.sx, s.head.sy, s.tail.sx, s.tail.sy);
    fade.addColorStop(0, '#ffffff');
    fade.addColorStop(BULLET.tail.white, withAlpha(s.colour, BULLET.tail.alpha));
    fade.addColorStop(1, withAlpha(s.colour, 0));
    taper(ctx, s.head, s.tail, w, end, fade);
    capsule(s, COLOR.slug, w);
  }
}

/**
 * Where a bullet ended, fading and spreading over `IMPACT_FLASH`: a blood puff at body
 * height on a hit, a dust kick on the ground where a miss fell. A hit also flashes a white
 * spark on the body for its first `SPARK_SHARE`, shrinking and fading (ID-070).
 */
export function drawImpact(
  ctx: CanvasRenderingContext2D,
  i: Impact,
  time: number,
  cam: Camera,
): void {
  const age = (time - i.at) / IMPACT_FLASH;
  if (age < 0 || age >= 1) return;
  // Three blobs, thrown up and out as they grow.
  const blob = sized((EFFECT.puff / 2) * (0.5 + age), cam);
  const spread = (EFFECT.puff / 2) * (0.5 + age);
  ctx.globalAlpha = 0.8 * (1 - age);
  ctx.fillStyle = i.hit ? COLOR.blood : COLOR.dust;
  for (const [dx, dz] of [
    [-1, 1.2],
    [0, 2.4],
    [1, 0.8],
  ] as const) {
    const at = { x: i.x + dx * spread * 1.2, y: i.y, z: (i.hit ? ENEMY.z : 0) + dz * spread };
    const c = project(at, cam);
    ctx.beginPath();
    ctx.arc(c.sx, c.sy, blob, 0, Math.PI * 2);
    ctx.fill();
  }
  const spark = age / SPARK_SHARE;
  if (i.hit && spark < 1) {
    const c = project({ x: i.x, y: i.y, z: ENEMY.z }, cam);
    ctx.globalAlpha = 1 - spark;
    ctx.fillStyle = COLOR.hitSpark;
    ctx.beginPath();
    ctx.arc(c.sx, c.sy, sized(EFFECT.spark * (1 - spark / 2), cam), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * A Frag Grenade's flight and burst (ID-077): the grenade's arc height and size, in world
 * units; `held`, its smaller size in the thrower's hand through the wind-up (ID-119).
 */
export const GRENADE = { arc: 40, r: 6.5, held: 3.5, edge: 2, shine: 1 } as const;

/**
 * A survivor's Frag Grenade throw (ID-119), in s from the throw: the wind-up shows until
 * `wind`, when the grenade leaves the hand, then the release until `total`. Drawn on fight
 * time only; the grenade still lands when the sim says.
 */
export const THROW = { wind: 0.15, total: 0.4 } as const;
export type ThrowFrame = 'wind' | 'release';

/** Which throw frame `d` shows at `time` (ID-119): their newest Frag Grenade's while it lasts, else null. */
export function throwFrame(
  d: Pick<Defender, 'id'>,
  grenades: readonly Pick<Grenade, 'by' | 'at'>[],
  time: number,
): ThrowFrame | null {
  let newest = -Infinity;
  for (const g of grenades) if (g.by === d.id && g.at <= time && g.at > newest) newest = g.at;
  const t = time - newest;
  if (!(t < THROW.total)) return null;
  return t < THROW.wind ? 'wind' : 'release';
}

/** What `d`'s newest throw is (ID-139): a Flashbang or Molotov, or undefined for a Frag Grenade. */
export function throwItemOf(
  d: Pick<Defender, 'id'>,
  grenades: readonly Pick<Grenade, 'by' | 'at' | 'item'>[],
  time: number,
): Grenade['item'] {
  let newest: Pick<Grenade, 'at' | 'item'> | undefined;
  for (const g of grenades) {
    if (g.by === d.id && g.at <= time && (!newest || g.at > newest.at)) newest = g;
  }
  return newest?.item;
}

/**
 * Where and when a Frag Grenade leaves its thrower (ID-119): `dx` ahead of where they stand
 * and `z` up, at `at`. A Gunner throws from the release sprite's open hand once the wind-up
 * is over; anyone else (or anyone gone, or out of a fight) from their feet, at the throw.
 */
export interface Launch {
  readonly dx: number;
  readonly z: number;
  readonly at: number;
}
export function launchOf(
  scene: Pick<Scene, 'defenders' | 'posts' | 'layers'>,
  g: Grenade,
  posed: boolean,
): Launch {
  const post = scene.posts.find((p) => p.x === g.fromX && p.y === g.fromY);
  const floor = post ? postFloor(scene.layers, post) : 0;
  const d = scene.defenders.find((x) => x.id === g.by);
  if (!posed || !d || !gunOf(d)) return { dx: 0, z: floor, at: g.at };
  const { hand } = THROW_LOOKS[lookOf(d.id)]!;
  const px = STAND.defender / ART_PX;
  return { dx: hand.x * px, z: floor + (hand.y * px) / HEIGHT_SCALE, at: g.at + THROW.wind };
}

/**
 * Where a Frag Grenade in the air is at `time`: from its launch (`from`, by default its
 * thrower's feet at the throw) to where it lands, `GRENADE.arc` over that line at the middle.
 */
export function grenadeAt(
  g: Grenade,
  time: number,
  from: Launch = { dx: 0, z: 0, at: g.at },
  arc: number = GRENADE.arc,
): { x: number; y: number; z: number } {
  const p = Math.min(1, Math.max(0, (time - from.at) / (g.lands - from.at)));
  const x0 = g.fromX + from.dx;
  return {
    x: x0 + (g.x - x0) * p,
    y: g.fromY + (g.y - g.fromY) * p,
    z: from.z * (1 - p) + 4 * arc * p * (1 - p),
  };
}

/**
 * Oil Bomb's mortars (ID-132): drawn `height` px tall (for an `ART_PX`-tall sprite) at
 * each end of the wall; a tar bomb leaves the muzzle `release` px up and lobs `arc` px
 * over its line at the middle, higher than a grenade.
 */
export const MORTAR = { height: 46, release: 22, arc: 140 } as const;

/**
 * Frag Grenades (design §8): in the air, an olive-drab ball with a dark edge on its arc over its own
 * shadow (not yet while still in the thrower's hand, ID-119); landed, its explosion is drawn
 * with the others (`explosions`, ID-107). A thrown Flashbang or Molotov (ID-139) flies the
 * same arc as its own art (`drawItem`), spinning.
 */
export function drawGrenade(
  ctx: CanvasRenderingContext2D,
  g: Grenade,
  time: number,
  cam: Camera,
  from: Launch,
  look: BallLook = FRAG_BALL,
  art?: Art,
): void {
  if (time < from.at) return;
  if (time < g.lands) {
    const at = grenadeAt(g, time, from, look.arc);
    groundCircle(ctx, at.x, at.y, look.r, cam);
    ctx.fillStyle = COLOR.shadow;
    ctx.fill();
    if (g.item !== undefined && art) {
      drawItem(ctx, art, g.item, project(at, cam), (time - g.at) * THROWN.spin, cam);
    } else drawGrenadeBall(ctx, project(at, cam), cam, look.r, look);
    return;
  }
  // Landed: its explosion is drawn with the others (`explosions`).
}

/** A thrown ball's look: its radius in world units, fill, dark edge and pale rim. */
interface BallLook {
  readonly r: number;
  /** Its arc over the line it flies, px at the middle. */
  readonly arc: number;
  readonly fill: string;
  readonly edge: string;
  readonly shine: string;
}
export const FRAG_BALL: BallLook = {
  r: GRENADE.r,
  arc: GRENADE.arc,
  fill: COLOR.grenade,
  edge: COLOR.grenadeEdge,
  shine: COLOR.grenadeShine,
};
/** Oil Bomb's tar bomb in the air (ID-132): bigger than a grenade, tar black with a brown sheen. */
export const TAR_BOMB: BallLook = {
  arc: MORTAR.arc,
  r: 9,
  fill: '#1c1712',
  edge: '#050403',
  // A bright amber rim so the dark shell reads over the dark ground (art review).
  shine: 'rgba(255, 196, 120, 0.95)',
};

/**
 * A Frag Grenade's ball (or a tar bomb's, `look`) centred on screen point `c`, `r` world units
 * round: olive drab, a dark edge, a pale rim, the edge and rim scaled with it.
 */
export function drawGrenadeBall(
  ctx: CanvasRenderingContext2D,
  c: { sx: number; sy: number },
  cam: Camera,
  r: number = GRENADE.r,
  look: BallLook = FRAG_BALL,
): void {
  const k = r / GRENADE.r;
  ctx.beginPath();
  ctx.arc(c.sx, c.sy, sized(r, cam), 0, Math.PI * 2);
  ctx.fillStyle = look.fill;
  ctx.fill();
  ctx.strokeStyle = look.edge;
  ctx.lineWidth = sized(GRENADE.edge * k, cam);
  ctx.stroke();
  // A pale rim on its upper left, so it reads over the mossy ground.
  const rim = sized(r, cam) - sized(GRENADE.edge * k, cam);
  ctx.beginPath();
  ctx.arc(c.sx, c.sy, rim, Math.PI, Math.PI * 1.5);
  ctx.strokeStyle = look.shine;
  ctx.lineWidth = sized(GRENADE.shine * k, cam);
  ctx.stroke();
}

/**
 * How wide a fireball stands on screen (ID-107), world units at zoom 1: an Airstrike bomb's,
 * and a Frag Grenade's, the same blast smaller (PM); an Incendiary Mk III burst's (ID-295) is the size of
 * its 40 px reach, bigger than a body's flames.
 */
export const FIREBALL_WIDTH = { airstrike: 150, frag: 95, ignite: 55 } as const;

/**
 * One explosion on screen (ID-107): its kind, where, its fireball width, life share, and
 * its look this frame (`blastLook`), worked out once for both the ground and air layers.
 */
interface Explosion {
  kind: BlastKind;
  x: number;
  y: number;
  width: number;
  u: number;
  look: BlastLook;
}

/**
 * Every explosion going off in `scene` (ID-107), as `cam` sees it (held still with Reduce
 * motion): each Airstrike bomb's and landed Frag Grenade's fireball, each Flashbang's
 * white pop, each Toxin burst's and Canister's own colour, and each Incendiary Mk III burst's
 * small fireball (ID-295).
 */
export function explosions(
  scene: Pick<Scene, 'blasts' | 'grenades' | 'time'>,
  cam: Camera,
  still: boolean,
): Explosion[] {
  const out: Explosion[] = [];
  const add = (
    kind: BlastKind,
    x: number,
    y: number,
    r: number,
    width: number,
    u: number,
    at: number,
  ) => {
    const look = blastLook(kind, x, y, r, u, blastSeed(x, y, at), cam, still);
    if (look) out.push({ kind, x, y, width, u, look });
  };
  for (const b of scene.blasts) {
    // An Incendiary Mk III burst (ID-295) is a short fire burst the size of its reach.
    if (b.skill === 'ignite') {
      add(
        'fire',
        b.x,
        b.y,
        b.radius ?? CARD.burn.burst.radius,
        FIREBALL_WIDTH.ignite,
        (scene.time - b.at) / IGNITE_FLASH,
        b.at,
      );
      continue;
    }
    const u = (scene.time - b.at) / SKILL_FLASH;
    // A Flashbang's blast is as wide as it was thrown (ID-284); a Toxin burst (ID-285) is green.
    if (b.skill === 'toxin') {
      add('toxic', b.x, b.y, b.radius ?? CARD.toxin.radius, FIREBALL_WIDTH.airstrike, u, b.at);
      continue;
    }
    // A lit Toxin Canister (ID-286) goes up in its own violet fireball, apart from fire and Toxin's pop.
    if (b.skill === 'canister') {
      add('toxfire', b.x, b.y, b.radius ?? CARD.canister.radius, FIREBALL_WIDTH.airstrike, u, b.at);
      continue;
    }
    const flash = b.skill === 'flashbang';
    const r = b.radius ?? (flash ? CARD.flashbang.radius : SKILLS.airstrike.radius);
    add(flash ? 'white' : 'fire', b.x, b.y, r, FIREBALL_WIDTH.airstrike, u, b.at);
  }
  for (const g of scene.grenades) {
    // A landed Flashbang or Molotov shows as its blast or fire (ID-139).
    if (scene.time < g.lands || g.item !== undefined) continue;
    const u = (scene.time - g.lands) / CARD.frag.flash;
    add('fire', g.x, g.y, g.reach ?? CARD.frag.radius, FIREBALL_WIDTH.frag, u, g.lands);
  }
  return out;
}

/** Explosions' ground layer (ID-107): scorch, dust and shockwave, under every sprite. */
export function drawBlastGround(
  ctx: CanvasRenderingContext2D,
  art: Art,
  all: readonly Explosion[],
  cam: Camera,
): void {
  for (const { look, x, y } of all) {
    if (look.scorch && look.scorch.alpha > 0) {
      ctx.globalAlpha = look.scorch.alpha;
      groundArt(ctx, art[SCORCH_ART], x, y, look.scorch.r, cam);
      ctx.globalAlpha = 1;
    }
    if (look.ring) paintRing(ctx, look.ring);
  }
}

/**
 * Explosions' air layer (ID-107), over every sprite: a fireball's flip-book frames standing
 * on its spot (each frame at its own size in the set, the fireball `width` across), a
 * flashbang's white pop.
 */
export function drawBlastAir(
  ctx: CanvasRenderingContext2D,
  art: Art,
  all: readonly Explosion[],
  cam: Camera,
  still: boolean,
): void {
  for (const e of all) {
    if (e.kind !== 'fire') {
      paintDiscs(ctx, e.look.air, BLAST[e.kind].flash[1]);
      continue;
    }
    const base = art[FIREBALL.art.ball];
    const c = project({ x: e.x, y: e.y }, cam);
    for (const f of fireFrames(e.u, still)) {
      if (f.alpha <= 0) continue;
      const img = art[f.art];
      // The smoke takes over at the fireball's width, so the two read as one blast.
      const fit = f.art === FIREBALL.art.smoke ? base.width / img.width : 1;
      const k = (e.width * cam.zoom * f.grow * fit) / base.width;
      const [w, h] = [img.width * k, img.height * k];
      ctx.globalAlpha = Math.min(1, f.alpha);
      // Standing on its spot, its base a little in front so it sits on the ground.
      const foot = c.sy + h * 0.04 - f.rise * e.width * cam.zoom;
      ctx.drawImage(img, c.sx - w / 2, foot - h, w, h);
    }
    ctx.globalAlpha = 1;
  }
}

/** Draws airstrike bomb `i` `fall` of the way down (`thrownFall`), nose down (ID-290). */
export function drawThrown(
  ctx: CanvasRenderingContext2D,
  art: Art,
  i: Incoming,
  fall: number,
  cam: Camera,
  still: boolean,
): void {
  const c = bombAt(i, fall, cam, still);
  ctx.save();
  ctx.translate(c.sx, c.sy);
  // The art lies at 45°, nose to the upper right: a quarter turn and an eighth points it down.
  ctx.rotate((3 * Math.PI) / 4);
  const img = art[BOMB_ART];
  const h = BOMB.length * cam.zoom;
  const w = (img.width / img.height) * h;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/**
 * A thrown Flashbang or Molotov (ID-107, thrown by a survivor since ID-139) centred on screen
 * point `c`, `THROWN.item` across, turned `turn` turns: a molotov its icon's bottle, a
 * flashbang a grey canister, a toxin canister a violet one with a pale band.
 */
export function drawItem(
  ctx: CanvasRenderingContext2D,
  art: Art,
  item: Exclude<Throwable, 'frag'>,
  c: { sx: number; sy: number },
  turn: number,
  cam: Camera,
  across: number = THROWN.item,
): void {
  const size = sized(across, cam);
  ctx.save();
  ctx.translate(c.sx, c.sy);
  ctx.rotate(turn * Math.PI * 2);
  if (item === 'molotov') {
    const img = art[CARD_ICON.molotov];
    const h = size;
    const w = (img.width / img.height) * h;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else if (item === 'canister') {
    // A toxin canister (ID-286): the card's look, a violet body with a pale band, grey cap and nozzle.
    const [w, h] = [size * 0.5, size * 0.85];
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.strokeStyle = THROWN.canEdge;
    ctx.fillStyle = THROWN.toxin;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2 + h * 0.12, w, h * 0.88, w * 0.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = THROWN.toxinBand;
    ctx.fillRect(-w / 2, h * 0.14, w, h * 0.2);
    ctx.fillStyle = THROWN.can;
    ctx.fillRect(-w * 0.4, -h / 2, w * 0.8, h * 0.16);
    ctx.strokeRect(-w * 0.4, -h / 2, w * 0.8, h * 0.16);
  } else {
    // A stun grenade: a short grey canister with a pale shine down one side.
    const [w, h] = [size * 0.45, size * 0.8];
    ctx.fillStyle = THROWN.can;
    ctx.strokeStyle = THROWN.canEdge;
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = THROWN.canShine;
    ctx.fillRect(-w * 0.28, -h * 0.35, w * 0.16, h * 0.7);
    ctx.fillStyle = THROWN.canEdge;
    ctx.fillRect(-w * 0.15, -h / 2 - h * 0.15, w * 0.3, h * 0.15);
  }
  ctx.restore();
}
