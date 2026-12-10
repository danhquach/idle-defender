// Gunship Run's helicopter (ID-291): where it is on screen and how it looks. Drawn only: the fight's
// numbers are core/hordegunship.ts. No Math.random: the tracers' spots come from a hash of the fight time.
import { FIELD, SKILLS } from '../core/data.ts';
import type { Gunship, HordeState } from '../core/hordetypes.ts';
import { wallFront } from '../core/skills.ts';
import { HUD_SPACE, HUD_SPACE_SHORT, project, type Camera, type View } from './projection.ts';

/**
 * How the helicopter is drawn (ID-371): its world size, its hover height, and the art's own marks in px
 * of `gunship.png` (192 x 151: nose to the left, the open side door toward the field, no rotor blades
 * and no gun painted on). It never turns: its rotors spin in code and a door gun turns in its doorway.
 */
export const COPTER = {
  /** World px across. */
  w: 210,
  /** World height of the hover. */
  lift: 150,
  /** The art's size. */
  art: { w: 192, h: 151 },
  /**
   * The main rotor: its hub (the mast's top), its blades' reach (art px) and how flat its disc lies
   * (the camera looks down at an angle), with `blades` blades at `spin` turns a second.
   */
  rotor: { u: 86, v: 27, r: 112, squash: 0.42, blades: 2, spin: 2.4 },
  /** The tail rotor: its hub on the fin and its disc's half width and half height (art px), standing up. */
  tail: { u: 181, v: 15, rx: 5, ry: 17, spin: 9 },
  /**
   * The door gun: where its pedestal stands on the cabin floor in the doorway (art px), and its height
   * in art px (the Wall Machine Gun's art, drawn smaller than on the wall).
   */
  door: { u: 93, v: 106, height: 28 },
  /** The gentle hover bob: world px up and down, and how often (per second). */
  bob: { amp: 3, hz: 0.35 },
  /** Tracers a step shows, and how often their spots change (per second). */
  tracers: 3,
  flicker: 24,
} as const;

/** The art px the helicopter's box reaches past its sprite: the rotor disc out to the sides and up. */
const REACH = {
  left: Math.min(0, COPTER.rotor.u - COPTER.rotor.r),
  right: Math.max(COPTER.art.w, COPTER.rotor.u + COPTER.rotor.r),
  top: Math.min(0, COPTER.rotor.v - COPTER.rotor.r * COPTER.rotor.squash),
  bottom: COPTER.art.h,
} as const;

export interface CopterLook {
  /** Screen centre of the sprite. */
  sx: number;
  sy: number;
  /** Screen size of the sprite. */
  w: number;
  h: number;
  /** Hovering (it fires), not flying in or out. */
  firing: boolean;
  /** Screen px per art px of the sprite. */
  px: number;
  /** Where the door gun's pedestal stands on screen (its feet), and its height on screen. */
  mount: { sx: number; sy: number; h: number };
  /** Where its ground shadow is, with its strength 0-1. */
  shadow: { x: number; y: number; alpha: number };
  /** The box the helicopter fills, screen px, kept inside the view clear of the HUD. */
  box: { left: number; top: number; right: number; bottom: number };
}

const ease = (p: number): number => {
  const c = Math.min(1, Math.max(0, p));
  return c * c * (3 - 2 * c);
};

/** Where the helicopter hovers in the world (ID-371): just past the outer wall's front, mid-field. */
export function hoverPoint(s: Pick<HordeState, 'layers'>): { x: number; y: number } {
  return { x: wallFront(s) + COPTER.w / 2, y: FIELD.height / 2 };
}

/**
 * The helicopter at fight time `time` (ID-291), or null before it is called, once it has gone. It flies in
 * from above the view for `arrive` s, hovers by the wall while it fires (bobbing gently, unless `still`:
 * reduced motion), flies off the top for `leave` s. It never turns (ID-371). Its whole box, rotor disc
 * included, stays inside `view`, under the top bar and over the skill bar (`HUD_SPACE`, or `space`), and
 * clear of the phone shell's side rails (`HUD_SPACE_SHORT`).
 */
export function gunshipAt(
  s: Pick<HordeState, 'layers' | 'time'>,
  g: Gunship,
  cam: Camera,
  view: View,
  space: { top: number; bottom: number } = HUD_SPACE,
  still = false,
): CopterLook | null {
  const t = s.time;
  const start = g.from - SKILLS.gunship.arrive;
  const end = g.until + SKILLS.gunship.leave;
  if (t < start || t > end) return null;
  const home = hoverPoint(s);
  const c = project({ x: home.x, y: home.y, z: COPTER.lift }, cam);
  const w = COPTER.w * cam.zoom;
  const px = w / COPTER.art.w;
  const h = COPTER.art.h * px;
  // The box's reach from the sprite's centre, rotor included; the bob's room below and above.
  const bob = COPTER.bob.amp * cam.zoom;
  const left = (REACH.left - COPTER.art.w / 2) * px;
  const right = (REACH.right - COPTER.art.w / 2) * px;
  const top = (REACH.top - COPTER.art.h / 2) * px - bob;
  const bottom = (REACH.bottom - COPTER.art.h / 2) * px + bob;
  const minY = space.top - top;
  const maxY = Math.max(minY, view.h - space.bottom - bottom);
  const hoverY = Math.min(maxY, Math.max(minY, c.sy));
  // By the wall its box would reach the view's left edge: it keeps clear of the phone shell's side rails
  // on every shell (the render does not know the shell; on a desktop the wall stands further in anyway).
  const side = HUD_SPACE_SHORT.left;
  const hoverX = Math.min(
    Math.max(side - left, view.w - HUD_SPACE_SHORT.right - right),
    Math.max(side - left, c.sx),
  );
  // Away its whole box is above the top edge of the view.
  const away = -bottom;
  const inP = ease((t - start) / SKILLS.gunship.arrive);
  const outP = ease((t - g.until) / SKILLS.gunship.leave);
  const lift = still ? 0 : Math.sin(t * Math.PI * 2 * COPTER.bob.hz) * bob;
  const sy = (t < g.from ? away + (hoverY - away) * inP : hoverY + (away - hoverY) * outP) + lift;
  const firing = t >= g.from && t <= g.until;
  const presence = t < g.from ? inP : 1 - outP;
  const at = (u: number, v: number) => ({
    sx: hoverX + (u - COPTER.art.w / 2) * px,
    sy: sy + (v - COPTER.art.h / 2) * px,
  });
  return {
    sx: hoverX,
    sy,
    w,
    h,
    px,
    firing,
    mount: { ...at(COPTER.door.u, COPTER.door.v), h: COPTER.door.height * px },
    shadow: { x: home.x, y: home.y, alpha: presence },
    box: {
      left: hoverX + left,
      top: sy + top - lift,
      right: hoverX + right,
      bottom: sy + bottom - lift,
    },
  };
}

/** A hash of two integers to [0, 1): the tracers' seeded spots, so a frame draws the same twice. */
export function spot(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
