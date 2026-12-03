// @vitest-environment jsdom
// The frame-rate readout (ID-328): its meter and label.
import { describe, expect, it } from 'vitest';
import { createFpsLabel, createFpsMeter, FPS_EVERY, fpsText } from './fps.ts';

describe('the fps meter', () => {
  it('reads nothing until FPS_EVERY ms of frames, then frames a second and the slowest frame', () => {
    const m = createFpsMeter();
    expect(m.frame(1000)).toBeNull();
    let t = 1000;
    let frames = 0;
    // 10 ms frames with one 40 ms stutter among them.
    for (let i = 0; i < 30; i++, frames++) expect(m.frame((t += 10))).toBeNull();
    expect(m.frame((t += 40))).toBeNull();
    frames++;
    let got = null;
    while (got === null) {
      got = m.frame((t += 16));
      frames++;
    }
    expect(t - 1000).toBeGreaterThanOrEqual(FPS_EVERY);
    expect(t - 1000).toBeLessThan(FPS_EVERY + 16);
    expect(got).toEqual({ fps: Math.round((frames * 1000) / (t - 1000)), worst: 40 });
  });

  it('starts each span afresh: the next reading forgets the last slow frame', () => {
    const m = createFpsMeter();
    let t = 0;
    m.frame(t);
    m.frame((t += 200));
    let r = null;
    while (r === null) r = m.frame((t += 10));
    expect(r.worst).toBe(200);
    r = null;
    while (r === null) r = m.frame((t += 10));
    expect(r).toEqual({ fps: 100, worst: 10 });
  });

  it('a reset (hidden tab, pause) never counts the gap as a frame', () => {
    const m = createFpsMeter();
    let t = 0;
    m.frame(t);
    m.frame((t += 10));
    m.reset();
    t += 60_000;
    expect(m.frame(t)).toBeNull();
    let r = null;
    while (r === null) r = m.frame((t += 10));
    expect(r).toEqual({ fps: 100, worst: 10 });
  });

  it('a clock that runs back or is not a number starts over instead of reading nonsense', () => {
    const m = createFpsMeter();
    m.frame(5000);
    expect(m.frame(NaN)).toBeNull();
    expect(m.frame(Infinity)).toBeNull();
    expect(m.frame(100)).toBeNull();
    let t = 100;
    let r = null;
    while (r === null) r = m.frame((t += 20));
    expect(r).toEqual({ fps: 50, worst: 20 });
  });
});

describe('the fps label', () => {
  it('words a reading', () => {
    expect(fpsText({ fps: 61, worst: 18 })).toBe('61 fps · 18 ms');
  });

  it('starts hidden, out of the way of clicks and screen readers', () => {
    const root = document.createElement('div');
    const label = createFpsLabel(root);
    expect(root.contains(label)).toBe(true);
    expect(label.hidden).toBe(true);
    expect(label.className).toBe('fps-readout');
    expect(label.getAttribute('aria-hidden')).toBe('true');
    expect(label.textContent).toBe('');
  });
});
