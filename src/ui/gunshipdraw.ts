// Gunship Run's helicopter drawn (ID-291, ID-371): its shadow, the still body, the spinning rotors, the door
// gun turned toward the fire point, its flash and its tracers. Where it is and its marks are in gunship.ts
// (pure, so a browser test can import them without the art).
import type { Gunship } from '../core/hordetypes.ts';
import { COPTER, spot, type CopterLook } from './gunship.ts';
import { project, type Camera } from './projection.ts';
import { groundCircle } from './renderbase.ts';
import { flashShape, FLASH_STYLE, paintFlash, type FlashStyle, type Point } from './rendershots.ts';
import { turnToward, WALL_GUN_AIM, WALL_GUN_ART_CUT } from './renderwall.ts';
import { WALL_GUN_ART, type Art } from './sprites.ts';

/** The door gun's flash (ID-371): the wall gun's star, drawn `scale` times as big, `rate` flashes a second. */
export const DOOR_FLASH = { scale: 1.8, rate: 12 } as const;
const DOOR_FLASH_STYLE: FlashStyle = {
  ...FLASH_STYLE.wallGun,
  tongues: FLASH_STYLE.wallGun.tongues.map(
    ([off, len, w]) => [off, len * DOOR_FLASH.scale, w * DOOR_FLASH.scale] as const,
  ),
  halo: FLASH_STYLE.wallGun.halo * DOOR_FLASH.scale,
};

/** Its shadow on the ground, under the units (ID-291). */
export function drawCopterShadow(
  ctx: CanvasRenderingContext2D,
  look: CopterLook,
  cam: Camera,
): void {
  ctx.globalAlpha = 0.3 * look.shadow.alpha;
  groundCircle(ctx, look.shadow.x, look.shadow.y, COPTER.w * 0.4, cam);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The door gun's mount on screen: the pivot it turns about and screen px per art px of its art. */
function doorPivot(look: CopterLook): { sx: number; sy: number; k: number } {
  const { size, pivot } = WALL_GUN_ART_CUT;
  const k = look.mount.h / size.h;
  return {
    sx: look.mount.sx + (pivot.u - size.w / 2) * k,
    sy: look.mount.sy - (size.h - pivot.v) * k,
    k,
  };
}

/**
 * The door gun's barrel end on screen when aimed `aim` rad (ID-371): the art's tip turned about its
 * pivot, as the wall gun's (`wallGunTip`), so the flash and the tracers start at the barrel.
 */
export function doorGunTip(look: CopterLook, aim: number): Point {
  const { pivot, tip, rest } = WALL_GUN_ART_CUT;
  const p = doorPivot(look);
  const turn = aim - rest;
  const rx = (tip.u - pivot.u) * p.k;
  const ry = (tip.v - pivot.v) * p.k;
  return {
    sx: p.sx + rx * Math.cos(turn) - ry * Math.sin(turn),
    sy: p.sy + rx * Math.sin(turn) + ry * Math.cos(turn),
  };
}

/** The screen heading from the door gun's pivot to `to`, held within the wall gun's limit. */
export function doorGunHeading(look: CopterLook, to: Point): number {
  const p = doorPivot(look);
  const a = Math.atan2(to.sy - p.sy, to.sx - p.sx);
  return Math.max(-WALL_GUN_AIM.max, Math.min(WALL_GUN_AIM.max, a));
}

/**
 * The door gun's turn as last drawn: it eases toward its heading as the wall gun does. Flying in and off it
 * heads level (0), so a second call in the same fight starts level too.
 */
let doorAim: { angle: number; time: number } | null = null;

/**
 * The door gun's aim at `time` (ID-371), eased toward `heading` at `WALL_GUN_AIM.speed`; the same time
 * gives the same angle, and a clock gone back (a new fight) starts it at its heading.
 */
export function doorGunAim(heading: number, time: number): number {
  if (doorAim === null || time < doorAim.time) doorAim = { angle: heading, time };
  else if (time > doorAim.time)
    doorAim = { angle: turnToward(doorAim.angle, heading, time - doorAim.time), time };
  return doorAim.angle;
}

/** The main rotor (ID-371): a faint disc and its blades, each with a fading trail, lying flat over the hub. */
function drawRotor(
  ctx: CanvasRenderingContext2D,
  look: CopterLook,
  time: number,
  still: boolean,
): void {
  const { u, v, r, squash, blades, spin } = COPTER.rotor;
  const hx = look.sx + (u - COPTER.art.w / 2) * look.px;
  const hy = look.sy + (v - COPTER.art.h / 2) * look.px;
  const rr = r * look.px;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.scale(1, squash);
  const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
  disc.addColorStop(0, 'rgba(170, 176, 160, 0.06)');
  disc.addColorStop(0.8, 'rgba(170, 176, 160, 0.16)');
  disc.addColorStop(1, 'rgba(170, 176, 160, 0)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(0, 0, rr, 0, Math.PI * 2);
  ctx.fill();
  const turn = still ? 0.6 : time * spin * Math.PI * 2;
  const half = Math.max(1, 2.5 * look.px);
  const trail = still ? 0 : 12;
  for (let b = 0; b < blades; b++)
    for (let k = trail; k >= 0; k--) {
      const a = turn + (b * Math.PI * 2) / blades - k * 0.07;
      ctx.fillStyle =
        k === 0
          ? 'rgba(128, 134, 112, 0.85)'
          : `rgba(128, 134, 112, ${0.12 * (1 - k / (trail + 1))})`;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -half * 0.3);
      ctx.lineTo(rr, -half);
      ctx.lineTo(rr, half);
      ctx.lineTo(0, half * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  ctx.restore();
  ctx.fillStyle = '#2f322a';
  ctx.beginPath();
  ctx.ellipse(hx, hy, 4 * look.px, 2.5 * look.px, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The tail rotor (ID-371): a thin standing disc with its blades spinning in it. */
function drawTailRotor(
  ctx: CanvasRenderingContext2D,
  look: CopterLook,
  time: number,
  still: boolean,
): void {
  const { u, v, rx, ry, spin } = COPTER.tail;
  const tx = look.sx + (u - COPTER.art.w / 2) * look.px;
  const ty = look.sy + (v - COPTER.art.h / 2) * look.px;
  ctx.fillStyle = 'rgba(210, 215, 200, 0.18)';
  ctx.beginPath();
  ctx.ellipse(tx, ty, rx * look.px, ry * look.px, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(1, look.px);
  const turn = still ? 0.4 : time * spin * Math.PI * 2;
  for (let k = 0; k < 4; k++) {
    const a = turn + (k * Math.PI) / 2;
    ctx.strokeStyle = k % 2 ? 'rgba(50, 52, 42, 0.35)' : 'rgba(50, 52, 42, 0.7)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + Math.cos(a) * rx * look.px, ty + Math.sin(a) * ry * look.px);
    ctx.stroke();
  }
}

/**
 * The helicopter over everything (ID-291, ID-371): the still body; the door gun, its pedestal on the cabin
 * floor and its gun turned toward the fire point; while it fires, the flash at the barrel end and tracers
 * from there to seeded spots in the fire circle with a spark on each; then the spinning rotors over it all.
 * `still` (reduced motion) holds the rotors and the flicker. The rotors turn on real time (fight time over
 * the game speed `pace`), so they spin as fast at 5× as at 1× instead of strobing.
 */
export function drawCopter(
  ctx: CanvasRenderingContext2D,
  art: Art,
  g: Gunship,
  look: CopterLook,
  time: number,
  cam: Camera,
  radius: number,
  still: boolean,
  pace = 1,
): void {
  ctx.drawImage(art.gunship, look.sx - look.w / 2, look.sy - look.h / 2, look.w, look.h);
  const { x, y } = g;
  const fire = look.firing && x !== undefined && y !== undefined ? project({ x, y }, cam) : null;
  const aim = doorGunAim(fire ? doorGunHeading(look, fire) : 0, time);
  // The door gun: the Wall Machine Gun's art, its pedestal still, its gun turned about its mount.
  const img = art[WALL_GUN_ART];
  const { size, pedestal, gun, pivot, rest } = WALL_GUN_ART_CUT;
  const p = doorPivot(look);
  const left = look.mount.sx - (size.w * p.k) / 2;
  const top = look.mount.sy - size.h * p.k;
  ctx.drawImage(
    img,
    0,
    pedestal,
    size.w,
    size.h - pedestal,
    left,
    top + pedestal * p.k,
    size.w * p.k,
    (size.h - pedestal) * p.k,
  );
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.rotate(aim - rest);
  ctx.drawImage(img, 0, 0, size.w, gun, -pivot.u * p.k, -pivot.v * p.k, size.w * p.k, gun * p.k);
  ctx.restore();
  if (fire && x !== undefined && y !== undefined) {
    const tip = doorGunTip(look, aim);
    const step = still ? 0 : Math.floor(time * COPTER.flicker);
    for (let k = 0; k < COPTER.tracers; k++) {
      const ang = spot(step, k * 2) * Math.PI * 2;
      const dist = Math.sqrt(spot(step, k * 2 + 1)) * radius;
      const t = project({ x: x + Math.cos(ang) * dist, y: y + Math.sin(ang) * dist }, cam);
      ctx.strokeStyle = 'rgba(255, 226, 140, 0.85)';
      ctx.lineWidth = Math.max(1, 1.6 * cam.zoom);
      ctx.beginPath();
      ctx.moveTo(tip.sx, tip.sy);
      ctx.lineTo(t.sx, t.sy);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 190, 80, 0.9)';
      ctx.beginPath();
      ctx.arc(t.sx, t.sy, Math.max(1.5, 3 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    const beat = time * DOOR_FLASH.rate;
    const age = still ? 0.3 : beat - Math.floor(beat);
    paintFlash(ctx, flashShape(tip, aim, age, DOOR_FLASH_STYLE, Math.floor(beat), cam));
  }
  const spun = time / Math.max(1, pace);
  drawTailRotor(ctx, look, spun, still);
  drawRotor(ctx, look, spun, still);
}
