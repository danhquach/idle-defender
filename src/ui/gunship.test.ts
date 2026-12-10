// ID-291, ID-371: where the helicopter is on screen. Its whole box, rotor disc included, stays inside the
// view, under the top bar and over the skill bar, at every size; it is absent before the call and after it
// has gone; it hovers by the wall and never turns; its door gun stands in its doorway; its tracer spots
// are a hash, the same twice. The door gun's tip and aim are in gunshipdraw.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../core/data.ts';
import { wallFront } from '../core/skills.ts';
import type { Gunship } from '../core/hordetypes.ts';
import { frameCamera, HUD_SPACE, HUD_SPACE_SHORT } from './projection.ts';
import { COPTER, gunshipAt, hoverPoint, spot } from './gunship.ts';

const g: Gunship = { from: 10.8, until: 16.8, lookAt: 11.3, x: 900, y: 400 };
const layers = [{ x: 200 }] as never;
const at = (time: number, w = 1280, h = 720) => {
  const view = { w, h };
  return gunshipAt({ layers, time }, g, frameCamera(view), view);
};

describe('the helicopter on screen (ID-291)', () => {
  it('is absent before the call and once it has left', () => {
    expect(at(9.9)).toBeNull();
    expect(at(g.until + SKILLS.gunship.leave + 0.01)).toBeNull();
  });

  it('flies in from above the view, hovers firing, flies off above it', () => {
    const early = at(g.from - SKILLS.gunship.arrive + 0.01)!;
    expect(early.box.bottom).toBeLessThan(HUD_SPACE.top + 1);
    expect(early.firing).toBe(false);
    const hover = at(13)!;
    expect(hover.firing).toBe(true);
    const out = at(g.until + SKILLS.gunship.leave - 0.01)!;
    expect(out.firing).toBe(false);
    expect(out.box.bottom).toBeLessThan(hover.box.bottom);
  });

  it('hovers with its whole box inside the view, clear of the top bar and the skill bar, at every size', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1440, 900],
      [2560, 1080],
      [1024, 768],
      [844, 390],
      [667, 375],
    ] as const) {
      const look = at(13, w, h)!;
      expect(look.box.left, `${w}x${h}`).toBeGreaterThanOrEqual(HUD_SPACE_SHORT.left - 0.5);
      expect(look.box.right, `${w}x${h}`).toBeLessThanOrEqual(w - HUD_SPACE_SHORT.right + 0.5);
      expect(look.box.top, `${w}x${h}`).toBeGreaterThanOrEqual(HUD_SPACE.top - 0.5);
      expect(look.box.bottom, `${w}x${h}`).toBeLessThanOrEqual(h - HUD_SPACE.bottom + 0.5);
    }
  });

  it('never turns: its box is the same wherever it fires, and it has no turn to give', () => {
    const view = { w: 1280, h: 720 };
    const cam = frameCamera(view);
    const near = gunshipAt(
      { layers, time: 13 },
      { ...g, x: 300, y: 100 },
      cam,
      view,
      HUD_SPACE,
      true,
    )!;
    const far = gunshipAt(
      { layers, time: 13 },
      { ...g, x: 1500, y: 700 },
      cam,
      view,
      HUD_SPACE,
      true,
    )!;
    expect(near.box).toEqual(far.box);
    expect(near.sx).toBe(far.sx);
    const a = gunshipAt({ layers, time: 13 }, { ...g, x: 300, y: 100 }, cam, view)!;
    const b = gunshipAt({ layers, time: 13 }, { ...g, x: 1500, y: 700 }, cam, view)!;
    expect(a.box).toEqual(b.box);
    expect(a.sx).toBe(b.sx);
    expect(a.sy).toBe(b.sy);
  });

  it('hovers by the outer wall, mid-field', () => {
    const p = hoverPoint({ layers });
    expect(p.x).toBe(wallFront({ layers }) + COPTER.w / 2);
  });

  it('bobs gently while it hovers, inside its box; held still with reduced motion', () => {
    const view = { w: 1280, h: 720 };
    const cam = frameCamera(view);
    const ys = [12, 12.7, 13.4, 14.1].map((time) => gunshipAt({ layers, time }, g, cam, view)!);
    expect(new Set(ys.map((l) => l.sy.toFixed(3))).size).toBeGreaterThan(1);
    for (const l of ys) {
      expect(l.sy - l.h / 2).toBeGreaterThanOrEqual(l.box.top - 0.01);
      expect(l.sy + l.h / 2).toBeLessThanOrEqual(l.box.bottom + 0.01);
    }
    const still = [12, 12.7, 13.4].map(
      (time) => gunshipAt({ layers, time }, g, cam, view, HUD_SPACE, true)!.sy,
    );
    expect(new Set(still).size).toBe(1);
  });

  it('its box takes in the rotor disc, wider than the body and above it', () => {
    const look = at(13)!;
    expect(look.box.left).toBeLessThan(look.sx - look.w / 2);
    expect(look.box.top).toBeLessThan(look.sy - look.h / 2);
  });

  it('stands its door gun on the cabin floor inside the sprite, sized to its art', () => {
    const look = at(13)!;
    expect(look.mount.sx).toBeGreaterThan(look.sx - look.w / 2);
    expect(look.mount.sx).toBeLessThan(look.sx + look.w / 2);
    expect(look.mount.sy).toBeGreaterThan(look.sy - look.h / 2);
    expect(look.mount.sy).toBeLessThan(look.sy + look.h / 2);
    expect(look.mount.h).toBeCloseTo(COPTER.door.height * look.px);
  });

  it('a tracer spot is a hash in [0, 1), the same twice and not all alike', () => {
    expect(spot(3, 1)).toBe(spot(3, 1));
    const seen = new Set([0, 1, 2, 3, 4].map((k) => spot(7, k)));
    expect(seen.size).toBe(5);
    for (const v of seen) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('its marks are in px of the art it draws: gunship.png is COPTER.art, and every mark lies on it', () => {
    const png = readFileSync(new URL('../assets/art/gunship.png', import.meta.url));
    expect({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) }).toEqual(COPTER.art);
    for (const [u, v] of [
      [COPTER.rotor.u, COPTER.rotor.v],
      [COPTER.tail.u, COPTER.tail.v],
      [COPTER.door.u, COPTER.door.v],
    ] as const) {
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(COPTER.art.w);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(COPTER.art.h);
    }
  });
});
