// ID-371: the door gun. Its barrel end is the wall gun's tip formula at the door gun's size, so the flash
// and the tracers start at the barrel at every aim; it aims within the wall gun's limit and eases there.
import { describe, expect, it } from 'vitest';
import type { Gunship } from '../core/hordetypes.ts';
import { HEIGHT_SCALE, frameCamera } from './projection.ts';
import { gunshipAt } from './gunship.ts';
import { doorGunAim, doorGunHeading, doorGunTip } from './gunshipdraw.ts';
import { WALL_GUN_AIM, WALL_GUN_ART_CUT, wallGunTip } from './renderwall.ts';

const g: Gunship = { from: 10.8, until: 16.8, lookAt: 11.3, x: 900, y: 400 };
const view = { w: 1280, h: 720 };
const look = gunshipAt({ layers: [{ x: 200 }] as never, time: 13 }, g, frameCamera(view), view)!;
/** The wall gun tip formula's screen px per art px (`WALL_GUN_LOOK.height` over the art), read back from a level tip. */
const wallScale = (() => {
  const { size, tip, rest } = WALL_GUN_ART_CUT;
  return wallGunTip(rest).dx / (tip.u - size.w / 2);
})();

describe('the door gun (ID-371)', () => {
  it('ends its barrel where the wall gun does, at its own size, at every aim', () => {
    const { size } = WALL_GUN_ART_CUT;
    const k = look.mount.h / size.h;
    for (const aim of [-WALL_GUN_AIM.max, -0.5, 0, 0.3, 0.5, WALL_GUN_AIM.max]) {
      const tip = doorGunTip(look, aim);
      const wall = wallGunTip(aim);
      expect((tip.sx - look.mount.sx) / k, `aim ${aim}`).toBeCloseTo(wall.dx / wallScale, 6);
      expect((look.mount.sy - tip.sy) / k, `aim ${aim}`).toBeCloseTo(
        (wall.z * HEIGHT_SCALE) / wallScale,
        6,
      );
    }
  });

  it('its tip turns with its aim: up for a target up the field, down for one below', () => {
    expect(doorGunTip(look, -0.6).sy).toBeLessThan(doorGunTip(look, 0.6).sy);
    expect(doorGunTip(look, 0).sx).toBeGreaterThan(look.mount.sx);
  });

  it('aims toward a point, never past the wall gun limit', () => {
    const p = { sx: look.mount.sx, sy: look.mount.sy };
    expect(doorGunHeading(look, { sx: p.sx + 300, sy: p.sy - 40 })).toBeLessThan(0);
    expect(doorGunHeading(look, { sx: p.sx + 300, sy: p.sy + 400 })).toBeGreaterThan(0);
    expect(doorGunHeading(look, { sx: p.sx, sy: p.sy - 1000 })).toBe(-WALL_GUN_AIM.max);
    expect(doorGunHeading(look, { sx: p.sx - 500, sy: p.sy + 1 })).toBe(WALL_GUN_AIM.max);
  });

  it('eases toward its heading at the wall gun speed, the same twice at one time', () => {
    expect(doorGunAim(0, 100)).toBe(0);
    const a = doorGunAim(0.9, 100.05);
    expect(a).toBeCloseTo(WALL_GUN_AIM.speed * 0.05, 6);
    expect(doorGunAim(0.9, 100.05)).toBe(a);
    expect(doorGunAim(0.9, 101)).toBe(0.9);
    // A clock gone back (a new fight) starts at its heading.
    expect(doorGunAim(-0.4, 1)).toBe(-0.4);
  });
});
