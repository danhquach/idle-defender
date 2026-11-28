// ID-107: explosions. A fireball is a flip-book of generated frames (pop, fireball, smoke)
// over the scorch; a flashbang's white pop is drawn as live shapes.
import { describe, expect, it } from 'vitest';
import { BLAST, blastLook, blastSeed, fireFrames, FIREBALL, TOXFIRE } from './explosion.ts';
import { project } from './projection.ts';
import { ART_IDS } from './sprites.ts';

const CAM = { x: 0, y: 0, zoom: 1 };
const white = (u: number, zoom = 1, still = false) =>
  blastLook('white', 800, 300, 100, u, blastSeed(800, 300, 2), { ...CAM, zoom }, still);
const arts = (u: number) => fireFrames(u).map((f) => f.art);

describe('fireball flip-book (ID-107)', () => {
  it('uses bundled art for every frame', () => {
    for (const a of Object.values(FIREBALL.art)) expect(ART_IDS).toContain(a);
  });

  it('runs pop, fireball, smoke in order, cross-fading, and is gone at the end', () => {
    expect(arts(0)).toEqual([FIREBALL.art.pop]);
    expect(arts((FIREBALL.pop + FIREBALL.ball[0]) / 2)).toEqual([
      FIREBALL.art.ball,
      FIREBALL.art.pop,
    ]);
    expect(arts(0.25)).toEqual([FIREBALL.art.ball]);
    expect(arts((FIREBALL.ball[1] + FIREBALL.smoke) / 2)).toEqual([
      FIREBALL.art.ball,
      FIREBALL.art.smoke,
    ]);
    expect(arts(0.9)).toEqual([FIREBALL.art.smoke]);
    expect(fireFrames(1)).toEqual([]);
    expect(fireFrames(-0.01)).toEqual([]);
  });

  it('a cross-fade’s two frames add up to fully there', () => {
    for (const u of [0.08, 0.5]) {
      const total = fireFrames(u).reduce((s, f) => s + f.alpha, 0);
      expect(total).toBeCloseTo(1, 9);
    }
  });

  it('grows, never shrinks, while burning; the smoke rises and fades out', () => {
    const grows = [0.15, 0.25, 0.35].map((u) => fireFrames(u)[0]!.grow);
    expect(grows[1]!).toBeGreaterThan(grows[0]!);
    expect(grows[2]!).toBeGreaterThan(grows[1]!);
    const [late, later] = [fireFrames(0.8)[0]!, fireFrames(0.95)[0]!];
    expect(later.alpha).toBeLessThan(late.alpha);
    expect(later.rise).toBeGreaterThan(late.rise);
    expect(later.rise).toBeLessThanOrEqual(FIREBALL.rise + 1e-9);
  });

  it('with Reduce motion it holds the fireball and only fades', () => {
    const [a, b] = [fireFrames(0.2, true), fireFrames(0.8, true)];
    expect(a.map((f) => f.art)).toEqual([FIREBALL.art.ball]);
    expect(b.map((f) => f.art)).toEqual([FIREBALL.art.ball]);
    expect(b[0]!.alpha).toBeLessThan(a[0]!.alpha);
    expect(b[0]!.grow).toBe(1);
  });

  it('its look is only the scorch, which fades over the end', () => {
    const at = (u: number) => blastLook('fire', 800, 300, 60, u, 1, CAM)!;
    expect(at(0.3)).toMatchObject({ ring: null, air: [] });
    expect(at(0.3).scorch!.r).toBeCloseTo(60 * BLAST.scorch.r, 9);
    expect(at(0.3).scorch!.alpha).toBeCloseTo(BLAST.scorch.alpha, 9);
    expect(at(0.99).scorch!.alpha).toBeLessThan(0.05);
    expect(blastLook('fire', 800, 300, 60, 1, 1, CAM)).toBeNull();
  });
});

describe('Toxin burst (ID-285)', () => {
  const toxic = (u: number, still = false) =>
    blastLook('toxic', 800, 300, 50, u, blastSeed(800, 300, 2), CAM, still);

  it('is the white pop’s shape in green: a ring, puffs, a flash, no scorch, gone at the end', () => {
    const start = toxic(0.02)!;
    expect(start.scorch).toBeNull();
    expect(start.ring!.colour).toBe(BLAST.toxic.ring);
    expect(start.air.find((d) => d.colour === BLAST.toxic.flash[0])).toBeDefined();
    const late = toxic(0.6)!;
    expect(late.ring).toBeNull();
    expect(late.air.every((d) => d.colour === BLAST.toxic.smoke)).toBe(true);
    expect(toxic(1)).toBeNull();
    expect(toxic(0.4)).toEqual(toxic(0.4));
  });

  it('its colours are not the flashbang’s, and the ring stays within about its reach', () => {
    expect(BLAST.toxic.ring).not.toBe(BLAST.white.ring);
    expect(BLAST.toxic.flash[0]).not.toBe(BLAST.white.flash[0]);
    expect(toxic(0.02)!.ring!.r).toBeLessThanOrEqual(50 * BLAST.ring.r[1] + 1e-9);
    for (const u of [0, 0.05, 0.09]) {
      const flash = toxic(u)!.air.find((d) => d.colour === BLAST.toxic.flash[0])!;
      expect(flash.r).toBeLessThanOrEqual(50 + 1e-9);
    }
  });

  it('Reduce motion holds its pop and only fades it', () => {
    const a = toxic(0.02, true)!;
    const b = toxic(0.5, true)!;
    expect(a.ring!.r).toBe(b.ring!.r);
    expect(b.ring!.alpha).toBeLessThan(a.ring!.alpha);
  });
});

describe('flashbang white pop (ID-107)', () => {
  it('a dimmed flash, a soft ring and pale smoke; no scorch', () => {
    const start = white(0.02)!;
    expect(start.scorch).toBeNull();
    const flash = start.air.find((d) => d.colour === BLAST.white.flash[0])!;
    expect(flash.alpha).toBeLessThanOrEqual(BLAST.flash.alpha);
    expect(BLAST.flash.alpha).toBeLessThan(1);
    expect(start.ring!.colour).toBe(BLAST.white.ring);
    const late = white(0.6)!;
    expect(late.ring).toBeNull();
    expect(late.air.every((d) => d.colour === BLAST.white.smoke)).toBe(true);
    expect(white(1)).toBeNull();
  });

  it('the flash stays within the stun reach', () => {
    for (const u of [0, 0.05, 0.09]) {
      const flash = white(u)!.air.find((d) => d.colour === BLAST.white.flash[0])!;
      expect(flash.r).toBeLessThanOrEqual(100 + 1e-9);
    }
  });

  it('the ring races out along the ground, fading', () => {
    const [a, b] = [white(0.02)!.ring!, white(0.1)!.ring!];
    expect(b.r).toBeGreaterThan(a.r);
    expect(b.alpha).toBeLessThan(a.alpha);
    const c = project({ x: 800, y: 300 }, CAM);
    expect([a.x, a.y]).toEqual([c.sx, c.sy]);
  });

  it('the same pop looks the same every replay', () => {
    expect(white(0.4)).toEqual(white(0.4));
  });

  it('reads from 0.5× to 2× zoom: sizes never drop under the minimum', () => {
    for (const zoom of [0.5, 1, 2]) {
      const l = white(0.05, zoom)!;
      for (const d of l.air) expect(d.r).toBeGreaterThanOrEqual(BLAST.min);
      expect(l.ring!.width).toBeGreaterThanOrEqual(BLAST.min);
    }
  });

  it('with Reduce motion it holds one shape and only fades', () => {
    const [a, b] = [white(0.2, 1, true)!, white(0.7, 1, true)!];
    expect(b.air.map((d) => [d.x, d.y, d.r])).toEqual(a.air.map((d) => [d.x, d.y, d.r]));
    expect(b.ring!.alpha).toBeLessThan(a.ring!.alpha);
  });
});

describe('Toxin Canister fireball (ID-286)', () => {
  const R = 70;
  const fire = (u: number, still = false) =>
    blastLook('toxfire', 800, 300, R, u, blastSeed(800, 300, 3), CAM, still);
  const pop = (u: number) => blastLook('toxic', 800, 300, R, u, blastSeed(800, 300, 3), CAM)!;
  const hue = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };

  it('is a ring, a fireball disc, a flash and puffs, no scorch, gone at the end', () => {
    const start = fire(0.05)!;
    expect(start.scorch).toBeNull();
    expect(start.ring!.colour).toBe(BLAST.toxfire.ring);
    expect(start.air.find((d) => d.colour === TOXFIRE.ball.colour)).toBeDefined();
    expect(start.air.find((d) => d.colour === BLAST.toxfire.flash[0])).toBeDefined();
    const late = fire(0.7)!;
    expect(late.ring).toBeNull();
    expect(late.air.every((d) => d.colour === BLAST.toxfire.smoke)).toBe(true);
    expect(fire(1)).toBeNull();
    expect(fire(0.3)).toEqual(fire(0.3));
  });

  it('is bigger, brighter and longer than Toxin’s pop, so the two read apart', () => {
    // The flash is dimmer than the pop's (0.55 against 0.6): the core carries the brightness.
    expect(TOXFIRE.flash.r[1]).toBeGreaterThan(BLAST.flash.r[1]);
    expect(TOXFIRE.ring.until).toBeGreaterThan(BLAST.ring.until);
    expect(TOXFIRE.ring.width).toBeGreaterThan(BLAST.ring.width);
    // At 0.2 of its life the pop is only puffs; the fireball still has its ring and disc.
    expect(pop(0.2).ring).toBeNull();
    expect(fire(0.2)!.ring).not.toBeNull();
    expect(fire(0.2)!.air.some((d) => d.colour === TOXFIRE.ball.colour)).toBe(true);
    const big = (d: { r: number }) => d.r;
    expect(Math.max(...fire(0.05)!.air.map(big))).toBeGreaterThan(
      Math.max(...pop(0.05).air.map(big)),
    );
  });

  it('has an orange-centred hot core drawn last, over the flash and a strong violet ball, and a wide pale ring', () => {
    const early = fire(0.08)!;
    const core = early.air[early.air.length - 1]!;
    expect(core.stops).toBe(TOXFIRE.core.stops);
    expect(core.alpha).toBe(1);
    // White-hot at the heart, an orange band for most of the disc, clear at the rim.
    const stops = TOXFIRE.core.stops;
    expect(stops[0]).toEqual([0, '#fff6d8']);
    expect(stops.some(([at, c]) => at === 0.45 && c === '#ffa03a')).toBe(true);
    expect(stops.some(([at, c]) => at === 0.8 && c === '#ff5a00')).toBe(true);
    expect(stops[stops.length - 1]![1]).toBe('#ff5a0000');
    // 0.35 R growing to 0.55 R, never under 6 px; over the flash and the ball.
    expect(core.r).toBeGreaterThanOrEqual(0.35 * R - 1e-9);
    expect(core.r).toBeLessThanOrEqual(0.55 * R + 1e-9);
    const ball = early.air.find((d) => d.colour === TOXFIRE.ball.colour)!;
    expect(ball.r).toBeGreaterThan(core.r);
    expect(blastLook('toxfire', 800, 300, 5, 0.08, 1, CAM)!.air.at(-1)!.r).toBeGreaterThanOrEqual(
      6,
    );
    // Full alpha to 0.12, fading linearly to 0 by 0.30, then gone.
    expect(fire(0.12)!.air.at(-1)!.alpha).toBe(1);
    expect(fire(0.21)!.air.at(-1)!.alpha).toBeCloseTo(0.5, 9);
    expect(fire(0.3)!.air.some((d) => d.stops)).toBe(false);
    expect(TOXFIRE.flash.alpha).toBe(0.55);
    expect(TOXFIRE.ball.alpha).toBeGreaterThanOrEqual(0.85);
    // The ring is thicker and near-white, out to 1.35 R.
    expect(TOXFIRE.ring.width).toBeGreaterThanOrEqual(0.16);
    expect(TOXFIRE.ring.r[1]).toBeGreaterThanOrEqual(1.35);
    expect(BLAST.toxfire.ring).toBe('#f6e6ff');
  });

  it('is violet, far from Toxin’s green, and not a fire orange', () => {
    for (const c of [
      BLAST.toxfire.flash[1],
      BLAST.toxfire.ring,
      BLAST.toxfire.smoke,
      TOXFIRE.ball.colour,
    ]) {
      expect(hue(c), c).toBeGreaterThanOrEqual(260);
      expect(hue(c), c).toBeLessThanOrEqual(300);
    }
    expect(Math.abs(hue(BLAST.toxfire.ring) - hue(BLAST.toxic.ring))).toBeGreaterThan(100);
  });

  it('Reduce motion holds its pop and only fades it', () => {
    const a = fire(0.02, true)!;
    const b = fire(0.5, true)!;
    expect(a.ring!.r).toBe(b.ring!.r);
    expect(b.ring!.alpha).toBeLessThan(a.ring!.alpha);
  });
});
