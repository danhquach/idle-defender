// ID-291: where the helicopter is on screen. Its whole box stays inside the view, under the top bar and
// over the skill bar, at every size; it is absent before the call and after it has gone; its tracer spots
// are a hash, the same twice.
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../core/data.ts';
import type { Gunship } from '../core/hordetypes.ts';
import { frameCamera, HUD_SPACE } from './projection.ts';
import { gunshipAt, hoverPoint, spot } from './gunship.ts';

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
      expect(look.box.left, `${w}x${h}`).toBeGreaterThanOrEqual(0);
      expect(look.box.right, `${w}x${h}`).toBeLessThanOrEqual(w);
      expect(look.box.top, `${w}x${h}`).toBeGreaterThanOrEqual(HUD_SPACE.top - 0.5);
      expect(look.box.bottom, `${w}x${h}`).toBeLessThanOrEqual(h - HUD_SPACE.bottom + 0.5);
    }
  });

  it('turns toward its fire point by a little, never more than its limit', () => {
    const look = at(13)!;
    expect(Math.abs(look.turn)).toBeLessThanOrEqual(0.35);
  });

  it('hovers over the middle of the field past the outer wall', () => {
    const p = hoverPoint({ layers });
    expect(p.x).toBeGreaterThan(220);
    expect(p.x).toBeLessThan(1600);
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
});
