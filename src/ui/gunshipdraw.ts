// Gunship Run's helicopter drawn (ID-291): its shadow, the sprite, the rotor's blur, the tracers. Where it is
// and its marks are in gunship.ts (pure, so a browser test can import them without the art).
import type { Gunship } from '../core/hordetypes.ts';
import { COPTER, spot, type CopterLook } from './gunship.ts';
import { project, type Camera } from './projection.ts';
import { groundCircle } from './renderbase.ts';
import type { Art } from './sprites.ts';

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

/**
 * The helicopter over everything (ID-291): the sprite turned toward its target, the rotor's blur on its
 * hub, and, while it fires, tracers from its gun to seeded spots in the fire circle with a spark on each.
 * `still` (reduced motion) freezes the rotor and the flicker.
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
): void {
  const img = art.gunship;
  ctx.save();
  ctx.translate(look.sx, look.sy);
  ctx.rotate(look.turn);
  const left = -look.w / 2;
  const top = -look.h / 2;
  ctx.drawImage(img, left, top, look.w, look.h);
  // The rotor: a soft disc on the hub with two pale blades smeared across it.
  const hx = left + COPTER.hub.x * look.w;
  const hy = top + COPTER.hub.y * look.h;
  const rx = look.w * 0.46;
  ctx.fillStyle = 'rgba(220, 225, 230, 0.22)';
  ctx.beginPath();
  ctx.ellipse(hx, hy, rx, rx * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 247, 250, 0.5)';
  ctx.lineWidth = Math.max(1, look.w * 0.012);
  const spin = still ? 0 : time * 40;
  for (let k = 0; k < 2; k++) {
    const a = spin + k * Math.PI;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + Math.cos(a) * rx, hy + Math.sin(a) * rx * 0.34);
    ctx.stroke();
  }
  const mx = left + COPTER.muzzle.x * look.w;
  const my = top + COPTER.muzzle.y * look.h;
  ctx.restore();
  if (!look.firing || g.x === undefined || g.y === undefined) return;
  // The muzzle on screen: the sprite's turn applied to its mark.
  const cos = Math.cos(look.turn);
  const sin = Math.sin(look.turn);
  const gx = look.sx + mx * cos - my * sin;
  const gy = look.sy + mx * sin + my * cos;
  const step = still ? 0 : Math.floor(time * COPTER.flicker);
  for (let k = 0; k < COPTER.tracers; k++) {
    const ang = spot(step, k * 2) * Math.PI * 2;
    const dist = Math.sqrt(spot(step, k * 2 + 1)) * radius;
    const t = project({ x: g.x + Math.cos(ang) * dist, y: g.y + Math.sin(ang) * dist }, cam);
    ctx.strokeStyle = 'rgba(255, 226, 140, 0.85)';
    ctx.lineWidth = Math.max(1, 1.6 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(t.sx, t.sy);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 190, 80, 0.9)';
    ctx.beginPath();
    ctx.arc(t.sx, t.sy, Math.max(1.5, 3 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
  }
}
