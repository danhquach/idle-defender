// Gunship Run's helicopter (ID-291): where it is on screen and how it looks. Drawn only: the fight's
// numbers are core/hordegunship.ts. No Math.random: the tracers' spots come from a hash of the fight time.
import { FIELD, SKILLS } from '../core/data.ts';
import type { Gunship, HordeState } from '../core/hordetypes.ts';
import { wallFront } from '../core/skills.ts';
import { HUD_SPACE, project, type Camera, type View } from './projection.ts';

/** How the helicopter is drawn: its world size, its hover height, and the art's own marks. */
export const COPTER = {
  /** World px across (the art is 192 x 131). */
  w: 210,
  /** World height of the hover. */
  lift: 150,
  /** The rotor's hub on the art, as a share across and down (the art has static blades; the blur is drawn). */
  hub: { x: 0.52, y: 0.27 },
  /** The gatling's muzzle on the art, as a share across and down. */
  muzzle: { x: 0.93, y: 0.66 },
  /** The turn the art's nose already points: lower right, so a shot at the right-lower field needs none. */
  noseTurn: 0.5,
  /** The most it turns toward its fire point, in radians. */
  maxTurn: 0.35,
  /** Tracers a step shows, and how often their spots change (per second). */
  tracers: 3,
  flicker: 24,
} as const;

/** The art's size ratio (height over width). */
const RATIO = 131 / 192;

export interface CopterLook {
  /** Screen centre of the sprite. */
  sx: number;
  sy: number;
  /** Screen size of the sprite. */
  w: number;
  h: number;
  /** Radians the sprite is turned toward its target. */
  turn: number;
  /** 0 flying in or out, 1 hovering: only a hovering one fires. */
  firing: boolean;
  /** Where its ground shadow is, with its strength 0-1. */
  shadow: { x: number; y: number; alpha: number };
  /** The box the helicopter fills, screen px, kept inside the view clear of the HUD. */
  box: { left: number; top: number; right: number; bottom: number };
}

const ease = (p: number): number => {
  const c = Math.min(1, Math.max(0, p));
  return c * c * (3 - 2 * c);
};

/** Where the helicopter hovers in the world: over the middle of the field past the outer wall. */
export function hoverPoint(s: Pick<HordeState, 'layers'>): { x: number; y: number } {
  return { x: (wallFront(s) + FIELD.right) / 2, y: FIELD.height / 2 };
}

/**
 * The helicopter at fight time `time` (ID-291), or null before it is called, once it has gone. It flies in
 * from above the view for `arrive` s, hovers while it fires, flies off the top for `leave` s. Its whole
 * box stays inside `view`, under the top bar and over the skill bar (`HUD_SPACE`, or `space`).
 */
export function gunshipAt(
  s: Pick<HordeState, 'layers' | 'time'>,
  g: Gunship,
  cam: Camera,
  view: View,
  space: { top: number; bottom: number } = HUD_SPACE,
): CopterLook | null {
  const t = s.time;
  const start = g.from - SKILLS.gunship.arrive;
  const end = g.until + SKILLS.gunship.leave;
  if (t < start || t > end) return null;
  const home = hoverPoint(s);
  const c = project({ x: home.x, y: home.y, z: COPTER.lift }, cam);
  const w = COPTER.w * cam.zoom;
  const h = w * RATIO;
  const hw = (w / 2) * 1.08;
  const hh = (h / 2) * 1.35;
  const minY = space.top + hh;
  const maxY = Math.max(minY, view.h - space.bottom - hh);
  const hoverY = Math.min(maxY, Math.max(minY, c.sy));
  const hoverX = Math.min(Math.max(hw, view.w - hw), Math.max(hw, c.sx));
  // Away it is above the top edge of the view.
  const away = -hh;
  const inP = ease((t - start) / SKILLS.gunship.arrive);
  const outP = ease((t - g.until) / SKILLS.gunship.leave);
  const sy = t < g.from ? away + (hoverY - away) * inP : hoverY + (away - hoverY) * outP;
  const firing = t >= g.from && t <= g.until;
  let turn = 0;
  if (firing && g.x !== undefined && g.y !== undefined) {
    const f = project({ x: g.x, y: g.y }, cam);
    const want = Math.atan2(f.sy - hoverY, f.sx - hoverX) - COPTER.noseTurn;
    turn = Math.max(-COPTER.maxTurn, Math.min(COPTER.maxTurn, want));
  }
  const presence = t < g.from ? inP : 1 - outP;
  return {
    sx: hoverX,
    sy,
    w,
    h,
    turn,
    firing,
    shadow: { x: home.x, y: home.y, alpha: presence },
    box: { left: hoverX - hw, top: sy - hh, right: hoverX + hw, bottom: sy + hh },
  };
}

/** A hash of two integers to [0, 1): the tracers' seeded spots, so a frame draws the same twice. */
export function spot(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
