// Drawing the defenders: the body, the held gun and throw, the rush glow, the name tag and the reload pie.
import { CARD } from '../core/data.ts';
import { reloadIn, rushEnd } from '../core/hordelookup.ts';
import { SAVE_CUE } from '../core/hordeshots.ts';
import type { Defender, Grenade, HordeState } from '../core/hordetypes.ts';
import { professionOf } from '../core/loadout.ts';
import { HEIGHT_SCALE, project, type Camera } from './projection.ts';
import { STILL, type Pose } from './anim.ts';
import { BASE_ART, DEFENDER_ART, lookOf, THROW_LOOKS, ART_PX, type Art } from './sprites.ts';
import {
  type ThrowFrame,
  drawItem,
  THROWN,
  drawGrenadeBall,
  GRENADE,
  type Point,
} from './rendershots.ts';
import {
  type AmmoLook,
  DEFENDER,
  COLOR,
  drawStanding,
  STAND,
  SURVIVOR_BAR,
  HP_BAR,
  DEFENDER_TOP,
  ammoStack,
  drawHpBar,
  AMMO_BAR,
  tagSpot,
  RELOAD_PIE,
  PLATE_H,
  type Scene,
} from './renderbase.ts';
import { gunOf } from './renderwall.ts';
import { drawPlate } from './rendercamp.ts';
import { BOSS_LOOK } from './renderenemy.ts';

/**
 * A defender standing `z0` up at `(x, y)`: their profession's sprite (the weapon tells
 * it, design §15; a Gunner's shows their primary, or their throw frame mid-throw, ID-119)
 * in `pose`, a shield in front if they carry one, a ring at their feet when selected, and
 * with `bars` their HP and ammo bars (ID-143).
 */
export function drawDefender(
  ctx: CanvasRenderingContext2D,
  art: Art,
  d: Pick<Defender, 'id' | 'x' | 'y' | 'hp' | 'maxHp' | 'loadout' | 'plain'>,
  z0: number,
  selected: boolean,
  cam: Camera,
  pose: Readonly<Pose> = STILL,
  aim = false,
  throwing: ThrowFrame | null = null,
  /** What the throw is (ID-139): a Flashbang or Molotov; undefined, a Frag Grenade. */
  item?: Grenade['item'],
  /** How full their primary is (ID-143); null, no ammo bar. */
  ammo: AmmoLook | null = null,
  /**
   * Whether their bars draw with the sprite. In a fight they draw later, over every reload
   * pie (ID-143), so a crowded neighbour's pie never covers them.
   */
  bars = true,
  /** Adrenaline's look while a boost runs (ID-245): a glow under them, speed lines at the gun. */
  rush: RushLook | null = null,
): void {
  const feet = project({ x: d.x, y: d.y, z: z0 }, cam);
  if (rush) drawRushGlow(ctx, feet, rush, cam);
  if (selected) {
    const r = DEFENDER.halfDepth * 1.8 * cam.zoom;
    ctx.strokeStyle = COLOR.selected;
    ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
    ctx.beginPath();
    ctx.ellipse(feet.sx, feet.sy, r, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const gun = gunOf(d);
  const sprite = !gun
    ? DEFENDER_ART[professionOf(d.loadout)]
    : throwing
      ? THROW_LOOKS[lookOf(d.id)]![throwing]
      : gun[aim ? 'aim' : 'idle'];
  drawStanding(ctx, art[sprite], feet, STAND.defender, cam, pose);
  if (gun && throwing === 'wind') {
    // The grenade in the drawn-back hand (ID-119), the ball it flies as, so it reads at any zoom.
    // It follows the pose's shift and lift only; a tilt or fade lasts a few frames at most.
    const { held } = THROW_LOOKS[lookOf(d.id)]!;
    const px = (STAND.defender / ART_PX) * cam.zoom;
    const c = {
      sx: feet.sx + held.x * px + pose.dx * cam.zoom,
      sy: feet.sy - held.y * px - pose.lift * cam.zoom,
    };
    // A Flashbang or Molotov shows as what flies (ID-139), smaller in the hand.
    if (item) drawItem(ctx, art, item, c, 0, cam, THROWN.held);
    else drawGrenadeBall(ctx, c, cam, GRENADE.held);
  }
  if (d.loadout.item === 'shield') {
    const front = project({ x: d.x + DEFENDER.halfWidth + 2, y: d.y + 2, z: z0 }, cam);
    drawStanding(ctx, art[BASE_ART.shield], front, STAND.shield, cam, pose);
  }
  if (rush && gun && throwing === null) {
    const px = STAND.defender / ART_PX;
    const muzzle = {
      x: d.x + gun.barrel.x * px,
      y: d.y,
      z: z0 + (gun.barrel.y * px) / HEIGHT_SCALE,
    };
    drawRushLines(ctx, project(muzzle, cam), rush, cam);
  }
  if (bars) drawBars(ctx, d, z0, cam, ammo);
}

/**
 * A defender's HP bar and, right under it, their ammo bar (ID-143). A survivor's bars always
 * show (ID-068); any other defender's (not `plain`) once hurt. The HP bar sits the ammo bar's height
 * higher, gun or not.
 */
export function drawBars(
  ctx: CanvasRenderingContext2D,
  d: Pick<Defender, 'x' | 'y' | 'hp' | 'maxHp' | 'plain'>,
  z0: number,
  cam: Camera,
  ammo: AmmoLook | null,
): void {
  if (!d.plain && !(d.hp < d.maxHp)) return;
  const size: { w: number; h: number; min?: { w: number; h: number } } = d.plain
    ? SURVIVOR_BAR
    : HP_BAR;
  const bar = { x: d.x, y: d.y, z: z0 + DEFENDER_TOP + HP_BAR.gap / 2 };
  const hp = { ...bar, z: bar.z + ammoStack(cam) / (cam.zoom * HEIGHT_SCALE) };
  drawHpBar(ctx, hp, d.hp, d.maxHp, cam, undefined, size, true);
  if (ammo) drawAmmoBar(ctx, bar, ammo, Math.max(size.min?.w ?? 0, size.w * cam.zoom), cam);
}

/**
 * An ammo bar (ID-143) `w` px wide sitting on `at`, its dark edge round it: amber for the
 * rounds left, dark for the rest; a gun loaded shell by shell shows a slot a shell, while
 * the slots stay at least 1 px wide.
 */
function drawAmmoBar(
  ctx: CanvasRenderingContext2D,
  at: { x: number; y: number; z: number },
  look: AmmoLook,
  w: number,
  cam: Camera,
): void {
  const { edge, slotGap } = AMMO_BAR;
  const h = Math.max(AMMO_BAR.min, AMMO_BAR.h * cam.zoom);
  const on = project(at, cam);
  const x0 = on.sx - w / 2;
  const y0 = on.sy - edge - h;
  ctx.fillStyle = COLOR.hpEdge;
  ctx.fillRect(x0 - edge, y0 - edge, w + 2 * edge, h + 2 * edge);
  const n = look.slots;
  const slot = n > 0 ? (w - slotGap * (n - 1)) / n : 0;
  if (slot >= 1) {
    const full = Math.round(look.share * n);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i < full ? COLOR.ammo : COLOR.ammoBack;
      ctx.fillRect(x0 + i * (slot + slotGap), y0, slot, h);
    }
    return;
  }
  ctx.fillStyle = COLOR.ammoBack;
  ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = COLOR.ammo;
  ctx.fillRect(x0, y0, w * look.share, h);
}

/**
 * A defender's name tag in a fight (ID-074), by name: a survivor's just over their HP
 * bar; a defender that is not `plain` a little higher (`TAG_SPOT`). Either way clear of the head.
 */
export function drawNameTag(
  ctx: CanvasRenderingContext2D,
  d: Pick<Defender, 'x' | 'y' | 'name' | 'plain'>,
  z0: number,
  cam: Camera,
): void {
  const { at, lift } = tagSpot(d, z0, cam);
  drawPlate(ctx, d.name, at, cam, lift);
}

/**
 * Scavenged Ammo's cue (ID-132): `text` in brass, `gap` px over the name plate, rising
 * `rise` world px as it fades over `SAVE_CUE.keep` s (held still with Reduce motion).
 */
export const SAVE_LOOK = { text: '+1', colour: '#e8c25a', gap: 2, rise: 10 } as const;

/** How a saved round's cue shows `age` s after it: alpha and rise; null once gone. */
export function saveLook(age: number, still: boolean): { alpha: number; rise: number } | null {
  const u = age / SAVE_CUE.keep;
  if (!(u >= 0 && u < 1)) return null;
  return { alpha: u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4, rise: still ? 0 : SAVE_LOOK.rise * u };
}

/**
 * How far `d`'s primary is through its reload at `time` (ID-078), 0 to 1, or null while it
 * has rounds or is ready. Only the primary counts: a Gunner's sidearm firing meanwhile
 * doesn't change it. The length is today's reload time, Speed Loaders (`cards`, design §8)
 * included, so a stat change mid-reload moves the pie (the sim keeps only the reload's end).
 */
export function reloadShare(
  d: Pick<Defender, 'ammo' | 'reloadedAt' | 'loadout' | 'xp' | 'plain'>,
  time: number,
  cards: Pick<HordeState, 'taken' | 'cardLevels'> = { taken: [], cardLevels: {} },
): number | null {
  const end = d.reloadedAt.primary;
  if (d.ammo.primary > 0 || !(time < end)) return null;
  const total = reloadIn(cards, d, d.loadout.primary);
  if (!(total > 0)) return null;
  return Math.min(1, Math.max(0, 1 - (end - time) / total));
}

/**
 * A reload pie (ID-078) just over a defender's name plate: a dark disc in a pale ring,
 * whose wedge fills clockwise from the top as the reload runs. `grey` (a survivor a boss's Howl
 * holds, ID-340): the wedge and ring in grey, so a reload that runs on reads as no shot to come.
 */
export function drawReloadPie(
  ctx: CanvasRenderingContext2D,
  d: Pick<Defender, 'x' | 'y' | 'plain'>,
  share: number,
  z0: number,
  cam: Camera,
  grey = false,
): void {
  const { at, lift } = tagSpot(d, z0, cam);
  const p = project(at, cam);
  const { r, gap, edge } = RELOAD_PIE;
  const cx = p.sx;
  const cy = p.sy - lift - PLATE_H - gap - edge - r;
  // A see-through disc, so what is behind it still shows.
  ctx.fillStyle = COLOR.plate;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  if (share > 0) {
    const start = -Math.PI / 2;
    ctx.fillStyle = grey ? COLOR.reloadGrey : COLOR.reload;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + share * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
  // A pale ring, so even an empty disc reads on the dark ground.
  ctx.strokeStyle = grey ? COLOR.reloadGreyRing : COLOR.reloadRing;
  ctx.lineWidth = edge;
  ctx.beginPath();
  ctx.arc(cx, cy, r + edge / 2, 0, Math.PI * 2);
  ctx.stroke();
}

/** Adrenaline's look now (ID-245): its size, how faded it is, and the pulse clock. */
interface RushLook {
  heavy: boolean;
  /** 1 until the last `CARD.rush.fade` s of the boost, then down to 0. */
  alpha: number;
  clock: number;
}

/** The boost's look at fight time `scene.time`, or null with none running; `clock` 0 holds it still. */
export function rushLook(scene: Pick<Scene, 'time' | 'rush'>, clock: number): RushLook | null {
  const r = scene.rush;
  if (!r) return null;
  const heavy = r.heavyUntil !== undefined && scene.time < r.heavyUntil;
  // Size and colour follow the heavy window; the fade follows the whole boost, so a light
  // refresh during a heavy boost never fades the glow and pops it back.
  const left = rushEnd(r) - scene.time;
  if (!(left > 0)) return null;
  return { heavy, alpha: Math.min(1, left / CARD.rush.fade), clock };
}

/**
 * Adrenaline's glow (ID-245): a soft pulsing ellipse on the ground at a survivor's feet,
 * added to the light under it; amber for the 20% boost, bigger and red-orange for 35%. One
 * fill; held steady with Reduce motion.
 */
function drawRushGlow(
  ctx: CanvasRenderingContext2D,
  feet: Point,
  look: RushLook,
  cam: Camera,
): void {
  const r = DEFENDER.halfDepth * (look.heavy ? 2.6 : 2.1) * cam.zoom;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = ((look.heavy ? 0.5 : 0.45) + 0.1 * Math.sin(look.clock * 8)) * look.alpha;
  ctx.fillStyle = look.heavy ? BOSS_LOOK.rushHeavy : BOSS_LOOK.rush;
  ctx.beginPath();
  ctx.ellipse(feet.sx, feet.sy, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Adrenaline's speed lines (ID-245): three short strokes in one path trailing a gun's muzzle at `at`. */
function drawRushLines(
  ctx: CanvasRenderingContext2D,
  at: Point,
  look: RushLook,
  cam: Camera,
): void {
  const len = 12 * cam.zoom;
  ctx.save();
  ctx.globalAlpha = (look.heavy ? 0.7 : 0.45) * look.alpha;
  ctx.strokeStyle = look.heavy ? BOSS_LOOK.rushHeavy : BOSS_LOOK.rush;
  ctx.lineWidth = Math.max(1, 1.5 * cam.zoom);
  ctx.beginPath();
  for (const dy of [-1, 0, 1]) {
    const y = at.sy + dy * 4 * cam.zoom;
    ctx.moveTo(at.sx - 3 * cam.zoom, y);
    ctx.lineTo(at.sx - 3 * cam.zoom - len * (dy === 0 ? 1 : 0.7), y);
  }
  ctx.stroke();
  ctx.restore();
}
