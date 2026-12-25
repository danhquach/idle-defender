// Drawing the ground under the field, and the name plate drawn over a survivor.
import { FIELD } from '../core/data.ts';
import { project, TILT, type Camera, type View } from './projection.ts';
import { GROUND_TILE, groundCanvas, SURROUND_BLOCK, surroundCanvas } from './ground.ts';
import { fillTexture, faces, MARK, OFF_FRAME, PLATE_H, COLOR } from './renderbase.ts';
import { type Art } from './sprites.ts';

/** The ground's block (ground.ts) repeated over the whole view, so no sky shows round the frame. */
export function drawSurround(
  ctx: CanvasRenderingContext2D,
  art: Art,
  cam: Camera,
  view: View,
): void {
  const surround = surroundCanvas(art);
  if (!surround) return;
  const all = { sx: 0, sy: 0, w: view.w, h: view.h };
  fillTexture(ctx, surround, all, SURROUND_BLOCK * GROUND_TILE, TILT, cam);
}

/**
 * The field's ground with the camp's yard in it (ground.ts), behind every sprite. The
 * fixed fight frame (ID-064) clips the yard away.
 */
export function drawGround(ctx: CanvasRenderingContext2D, art: Art, cam: Camera): void {
  const field = faces({ x0: 0, x1: FIELD.right, y0: 0, y1: FIELD.height, z0: 0, height: 0 }, cam);
  const ground = groundCanvas(art);
  if (ground) ctx.drawImage(ground, field.top.sx, field.top.sy, field.top.w, field.top.h);
}

/**
 * A name plate over `(x, y, z)`: fixed-size text on a see-through
 * plate, centred; `lift` screen px higher still.
 */
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  text: string,
  at: { x: number; y: number; z: number },
  cam: Camera,
  lift = 0,
): void {
  if (text === '') return;
  const p = project(at, cam);
  ctx.font = MARK.plate;
  const w = ctx.measureText(text).width + 2 * OFF_FRAME.pad;
  const h = PLATE_H;
  const top = p.sy - h - lift;
  ctx.fillStyle = COLOR.plate;
  ctx.fillRect(p.sx - w / 2, top, w, h);
  ctx.fillStyle = COLOR.plateText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, p.sx, top + h / 2);
}
