// The wall, its turrets, traps and barrier cards on the canvas (renderwall.ts).
// Design §15: a turret's and a trap's state reads from its sprite: lit, dark, jammed, worn, broken.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_CUE } from '../core/hordeshots.ts';
import type { Layer } from '../core/hordetypes.ts';
import {
  CARD,
  CARD_MAX_LEVEL,
  FIELD,
  SEGMENT_HEIGHT,
  SEGMENTS,
  WALL,
  type TechId,
} from '../core/data.ts';
import { Animator } from './anim.ts';
import { project, TILT, WALL_CARD, wallPulse, RESEARCH_LOOK } from './projection.ts';
import { WIRE } from './ground.ts';
import { SLICK, slickLook } from './rendereffects.ts';
import { COLOR, type BuildOverlay, type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { trapLook, turretLook, wireLook } from './renderwall.ts';
import { SAVE_LOOK, saveLook } from './renderdefender.ts';
import { BASE_ART, SCORCH_ART, TIER_ART, type ArtId } from './sprites.ts';
import { scene, recorder, CAM, VIEW, blank, withSegment } from './rendertesting.ts';

describe('turret look', () => {
  it('lit when powered and whole, dark with no charge or its wall down', () => {
    const lit = scene(100, 10);
    const dark = scene(100, 0);
    const down = scene(100, 10, 0);
    expect(turretLook(lit.s, lit.t)).toMatchObject({
      art: 'turret-lit',
      glow: true,
      jammed: false,
      sparks: false,
      smoke: false,
    });
    expect(turretLook(dark.s, dark.t)).toMatchObject({ art: 'turret-dark', glow: false });
    expect(turretLook(down.s, down.t)).toMatchObject({ art: 'turret-dark', glow: false });
  });

  it('sparks below 50, smoke below 25, and a distinct jammed look at 0', () => {
    const at = (c: number) => {
      const { s, t } = scene(c, 10);
      return turretLook(s, t);
    };
    expect(at(50)).toMatchObject({ sparks: false, smoke: false });
    expect(at(49)).toMatchObject({ sparks: true, smoke: false });
    expect(at(24)).toMatchObject({ sparks: true, smoke: true });
    const jam = at(0);
    expect(jam).toMatchObject({ art: 'turret-jammed', jammed: true, sparks: false, smoke: false });
    const dark = scene(100, 0);
    const looks = [jam, at(100), turretLook(dark.s, dark.t)];
    expect(new Set(looks.map((l) => l.art)).size).toBe(3);
  });
});

describe('trap look', () => {
  it('draws spikes and wire apart, and each broken in its own broken sprite', () => {
    expect(trapLook({ kind: 'spikes', durability: 1 })).toEqual({ art: 'spikes', broken: false });
    expect(trapLook({ kind: 'wire', durability: 30 })).toEqual({ art: 'wire', broken: false });
    expect(trapLook({ kind: 'spikes', durability: 0 })).toEqual({
      art: 'spikes-broken',
      broken: true,
    });
    expect(trapLook({ kind: 'wire', durability: 0 })).toEqual({ art: 'wire-broken', broken: true });
  });
});

describe('barrier cards on the wall and the sliding gate (ID-075)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'DOMMatrix',
      class {
        translate() {
          return this;
        }
        scale() {
          return this;
        }
      },
    );
    // No painted canvases unless a test paints one.
    vi.stubGlobal('OffscreenCanvas', undefined);
  });
  afterEach(() => vi.unstubAllGlobals());
  type Seg = Partial<Layer['segments'][number]>;
  const fight = (seg: Seg, more: Partial<Scene> = {}): Scene => ({
    ...withSegment(blank(), { kind: 'wall', tier: 'concrete', hp: 300, maxHp: 300, ...seg }),
    time: 10,
    ...more,
  });
  /** Every image, fill and filled path drawn, in order, with its style and alpha. */
  const trace = (scene: Scene, build: BuildOverlay | null = null) => {
    const r = recorder();
    const ops: { op: string; id?: string; style?: string; alpha: number; at?: number[] }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string; globalAlpha: number };
    Object.assign(r.ctx, {
      drawImage: (img: { id: ArtId }, ...n: number[]) =>
        ops.push({ op: 'image', id: img.id, alpha: ctx.globalAlpha, at: n }),
      fillRect: (...n: number[]) =>
        ops.push({ op: 'fill', style: ctx.fillStyle, alpha: ctx.globalAlpha, at: n }),
      fill: () => ops.push({ op: 'path', style: ctx.fillStyle, alpha: ctx.globalAlpha }),
    });
    drawScene(r.ctx, r.art, scene, CAM, VIEW, build);
    return { ops, ctx };
  };
  const images = (s: Scene, id: ArtId, build: BuildOverlay | null = null) =>
    trace(s, build).ops.filter((o) => o.op === 'image' && o.id === id);
  const fills = (s: Scene, style: string) =>
    trace(s).ops.filter((o) => o.op === 'fill' && o.style === style);
  const overlay = (): BuildOverlay => ({
    selected: null,
    hover: null,
    ghosts: { slots: [], lines: [] },
  });

  it('Reinforce: a brace over the top and front, under the damage, at its alpha', () => {
    const hurt = fight({ hp: 90 }, { taken: ['reinforce'] });
    const ops = trace(hurt).ops.filter((o) => o.op === 'image');
    const braces = ops.filter((o) => o.id === BASE_ART.brace);
    expect(braces).toHaveLength(2);
    expect(braces.every((o) => o.alpha === WALL_CARD.brace.alpha)).toBe(true);
    const ids = ops.map((o) => o.id);
    expect(ids.lastIndexOf(BASE_ART.brace)).toBeLessThan(ids.indexOf(BASE_ART.cracks));
    expect(ids.lastIndexOf(BASE_ART.brace)).toBeLessThan(ids.indexOf(BASE_ART.breach));
    expect(images(fight({ hp: 0 }, { taken: ['reinforce'] }), BASE_ART.brace)).toHaveLength(0);
    expect(images(fight({}), BASE_ART.brace)).toHaveLength(0);
    expect(images(fight({}, { taken: ['reinforce'] }), BASE_ART.brace, overlay())).toHaveLength(0);
  });

  it('Sandbags (ID-132): a low layer of bags in front of each standing outer segment', () => {
    /** The front texture filled, then each bag laid on top, for one scene. */
    const bags = (scene: Scene, build: BuildOverlay | null = null): string[] => {
      const r = recorder();
      drawScene(r.ctx, r.art, scene, CAM, VIEW, build);
      return [
        ...r.textured.filter((id) => id === BASE_ART.sandbags.front),
        ...r.drawn.filter((id) => id === BASE_ART.sandbags.bag),
      ];
    };
    // One segment: its front, and whole bags lying flat along its top.
    const one = [BASE_ART.sandbags.front, ...Array(WALL_CARD.sandbags.bags).fill('sandbag')];
    expect(bags(fight({}, { taken: ['sandbags'] }))).toEqual(one);
    // A worn segment keeps its bags; a fallen one, no card or the build scene has none.
    expect(bags(fight({ hp: 90 }, { taken: ['sandbags'] }))).toEqual(one);
    expect(bags(fight({ hp: 0 }, { taken: ['sandbags'] }))).toHaveLength(0);
    expect(bags(fight({}))).toHaveLength(0);
    expect(bags(fight({}, { taken: ['sandbags'] }), overlay())).toHaveLength(0);
  });

  it('Oil Bomb (ID-132): tar on the ground, fading in and out; a lit slick burns away to a scorch', () => {
    const k = { at: 10, until: 20 };
    expect(slickLook(9.9, k)).toEqual({ tar: 0, scorch: 0 });
    expect(slickLook(10 + SLICK.in / 2, k).tar).toBeCloseTo(SLICK.alpha / 2, 9);
    expect(slickLook(15, k)).toEqual({ tar: SLICK.alpha, scorch: 0 });
    expect(slickLook(20 - SLICK.out / 2, k).tar).toBeCloseTo(SLICK.alpha / 2, 9);
    expect(slickLook(20, k)).toEqual({ tar: 0, scorch: 0 });
    const lit = { at: 10, litAt: 12, until: 15 };
    const early = slickLook(12.3, lit);
    const late = slickLook(14.4, lit);
    expect(early.tar).toBeGreaterThan(late.tar);
    expect(early.scorch).toBeGreaterThan(0);
    expect(slickLook(15, lit)).toEqual({ tar: 0, scorch: 0 });
    // Drawn: the tar art, and with it lit, the scorch under it.
    const slicks = [{ x: 700, y: 300, at: 5, until: 15 }];
    expect(images(fight({}, { slicks }), BASE_ART.slick)).toHaveLength(1);
    expect(images(fight({}, { slicks }), SCORCH_ART)).toHaveLength(0);
    const burning = [{ ...slicks[0]!, litAt: 9.5, until: 12 }];
    expect(images(fight({}, { slicks: burning }), BASE_ART.slick)).toHaveLength(1);
    expect(images(fight({}, { slicks: burning }), SCORCH_ART)).toHaveLength(1);
  });

  it('Scavenged Ammo’s saved round (ID-132): a brass +1 that rises and fades, held still with Reduce motion', () => {
    expect(saveLook(-0.1, false)).toBeNull();
    expect(saveLook(0, false)).toEqual({ alpha: 1, rise: 0 });
    const mid = saveLook(0.7 * SAVE_CUE.keep, false)!;
    expect(mid.alpha).toBeLessThan(1);
    expect(mid.rise).toBeCloseTo(0.7 * SAVE_LOOK.rise, 9);
    expect(saveLook(0.7 * SAVE_CUE.keep, true)!.rise).toBe(0);
    expect(saveLook(SAVE_CUE.keep, false)).toBeNull();
  });

  it('a barrier card’s pick pulses every standing segment, swelling and fading back', () => {
    const pulse = (barrierAt: number | undefined, seg: Seg = {}) =>
      fills(fight(seg, { barrierAt }), '#b8f4ec');
    // Top and front, at its peak halfway through.
    const peak = pulse(10 - WALL_CARD.pulse.time / 2);
    expect(peak).toHaveLength(2);
    expect(peak[0]!.alpha).toBeCloseTo(WALL_CARD.pulse.alpha, 9);
    expect(pulse(10 - WALL_CARD.pulse.time / 4)[0]!.alpha).toBeLessThan(WALL_CARD.pulse.alpha);
    expect(pulse(10 - WALL_CARD.pulse.time - 1e-9)).toHaveLength(0);
    expect(pulse(10.1)).toHaveLength(0);
    expect(pulse(undefined)).toHaveLength(0);
    expect(pulse(9.8, { hp: 0 })).toHaveLength(0);
    expect(wallPulse(10, 10)).toBeCloseTo(0, 9);
  });

  it('at 3× the pick pulse and repair glow last as long in real time as at 1×', () => {
    // Fight time runs 3× as fast, so 1.5 fight s is 0.5 real s: still glowing at 3×.
    const at = 10 - 1.5;
    const shown = (pace: number) =>
      trace(fight({ repairAt: at }, { barrierAt: at, pace })).ops.filter(
        (o) => o.op === 'fill' && (o.style === '#b8f4ec' || o.style === '#7fe08c'),
      );
    expect(shown(1)).toHaveLength(0);
    expect(shown(3)).toHaveLength(4);
  });

  it('a repair glows green on the segment it healed, fading, with its alpha put back', () => {
    const glow = (repairAt: number | undefined) => fills(fight({ repairAt }), '#7fe08c');
    expect(glow(10)).toHaveLength(2);
    expect(glow(10)[0]!.alpha).toBeCloseTo(WALL_CARD.repair.alpha, 9);
    expect(glow(10 - WALL_CARD.repair.time / 2)[0]!.alpha).toBeCloseTo(
      WALL_CARD.repair.alpha / 2,
      9,
    );
    expect(glow(10 - WALL_CARD.repair.time - 1e-9)).toHaveLength(0);
    expect(glow(undefined)).toHaveLength(0);
    expect(trace(fight({ repairAt: 10 }, { barrierAt: 9.8 })).ctx.globalAlpha).toBe(1);
  });

  /** An OffscreenCanvas stand-in that records every fill painted into it: its colour and, for a rect, its size. */
  const paintable = () => {
    const fills: { style: string; w?: number; h?: number }[] = [];
    const strokes: string[] = [];
    const Painted = class {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        const noop = () => {};
        const g = {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          lineCap: 'butt',
          fillRect: (_x: number, _y: number, w: number, h: number) =>
            fills.push({ style: g.fillStyle, w, h }),
          fill: () => fills.push({ style: g.fillStyle }),
          stroke: () => strokes.push(g.strokeStyle),
          ...Object.fromEntries(
            ['strokeRect', 'beginPath', 'ellipse', 'moveTo', 'lineTo']
              .concat(['save', 'restore', 'translate', 'rotate'])
              .map((k) => [k, noop]),
          ),
        };
        return g;
      }
    };
    vi.stubGlobal('OffscreenCanvas', Painted);
    return { Painted, fills, strokes };
  };
  /** Every painted canvas drawn, with where. */
  const paintedDraws = (
    s: Scene,
    Painted: new (w: number, h: number) => object,
    build: BuildOverlay | null = null,
  ) => {
    const r = recorder();
    const drawn: { img: { width: number; height: number }; at: number[] }[] = [];
    Object.assign(r.ctx, {
      drawImage: (img: { width: number; height: number }, ...at: number[]) => {
        if (img instanceof Painted) drawn.push({ img, at });
      },
    });
    drawScene(r.ctx, r.art, s, CAM, VIEW, build);
    return drawn;
  };

  it('Barbed Wire: its band 250–400 units in front of the outermost layer, only with the card', () => {
    const { Painted } = paintable();
    try {
      const on = fight({}, { taken: ['barbed-wire'] });
      const band = paintedDraws(on, Painted);
      expect(band).toHaveLength(1);
      // Painted as seen: the view's tilt short down the field.
      expect(band[0]!.img.width).toBe((CARD.wire.to - CARD.wire.from) * WIRE.px);
      expect(band[0]!.img.height).toBe(FIELD.height * TILT * WIRE.px);
      const front = on.layers[0]!.x + WALL.depth;
      const a = project({ x: front + CARD.wire.from, y: 0 }, CAM);
      const b = project({ x: front + CARD.wire.to, y: FIELD.height }, CAM);
      const { width, height } = band[0]!.img;
      expect(band[0]!.at).toEqual([0, 0, width, height, a.sx, a.sy, b.sx - a.sx, b.sy - a.sy]);
      expect(paintedDraws(fight({}), Painted)).toHaveLength(0);
      // The coils are out in the field: they stay when the wall falls; none in the build scene.
      expect(paintedDraws(fight({ hp: 0 }, { taken: ['barbed-wire'] }), Painted)).toHaveLength(1);
      expect(paintedDraws(on, Painted, overlay())).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Barbed Wire: no tint over the ground, only the pickets and a light shadow are filled (ID-090)', () => {
    const { Painted, fills } = paintable();
    try {
      paintedDraws(fight({}, { taken: ['barbed-wire'] }), Painted);
      expect(fills.length).toBeGreaterThan(0);
      const { fill, cap } = WIRE.post;
      expect(new Set(fills.map((f) => f.style))).toEqual(new Set([WIRE.shadow, fill, cap]));
      // No rect wider or taller than a picket: nothing lies over the band's ground.
      for (const f of fills.filter((f) => f.w !== undefined)) {
        expect(Math.abs(f.w!)).toBeLessThanOrEqual(WIRE.post.w * WIRE.px);
        expect(Math.abs(f.h!)).toBeLessThanOrEqual(WIRE.post.h * WIRE.px);
      }
      // A light shadow: see-through black, no stronger than a quarter.
      const alpha = Number(/rgba\(0, 0, 0, ([\d.]+)\)/.exec(WIRE.shadow)![1]);
      expect(alpha).toBeLessThanOrEqual(0.25);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  /**
   * Barbed Wire's rows, whole (full at the card's top level) but for the `broken` ones, and
   * the `worn` ones at half.
   */
  const full = CARD.wire.durability[CARD_MAX_LEVEL - 1]!;
  const rows = (...broken: number[]) => wornRows(broken, []);
  const wornRows = (broken: number[], worn: number[], max = full) =>
    Array.from({ length: SEGMENTS }, (_, i) => ({
      durability: broken.includes(i) ? 0 : worn.includes(i) ? max / 2 : max,
      max,
      broken: broken.includes(i),
      hit: [],
    }));

  it('Barbed Wire: a row looks worn at half its durability or less, by the card’s level (ID-115)', () => {
    for (const max of CARD.wire.durability) {
      expect(wireLook(max, max)).toBe('whole');
      expect(wireLook(max / 2 + 1, max)).toBe('whole');
      expect(wireLook(max / 2, max)).toBe('worn');
      expect(wireLook(1, max)).toBe('worn');
      expect(wireLook(0, max)).toBe('torn');
      expect(wireLook(-3, max)).toBe('torn');
    }
    expect(WIRE.worn.at).toBe(0.5);
  });

  it('Barbed Wire: each row’s look follows its own full durability, by level and wave size (ID-115, ID-123)', () => {
    const { Painted } = paintable();
    try {
      // Each level's, and a big wave's (ID-123); the scene's card level plays no part.
      for (const max of [...CARD.wire.durability, 64]) {
        // Full and just over half whole, half and 1 worn, the rest torn: of the row's max.
        const left = [max, max / 2 + 1, max / 2, 1];
        const wire = Array.from({ length: SEGMENTS }, (_, row) => ({
          durability: left[row] ?? 0,
          max,
          broken: (left[row] ?? 0) <= 0,
          hit: [],
        }));
        const band = paintedDraws(
          fight({}, { taken: ['barbed-wire'], cardLevels: { 'barbed-wire': 1 }, wire }),
          Painted,
        );
        const sh = band[0]!.img.height / SEGMENTS;
        expect(band.map((d) => [d.at[1]! / sh, (d.at[1]! + d.at[3]!) / sh])).toEqual([
          [0, 2],
          [2, 4],
          [4, SEGMENTS],
        ]);
        expect(new Set(band.map((d) => d.img)).size).toBe(3);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Barbed Wire: whole, worn and torn rows side by side, each run from its own band, seamless (ID-115)', () => {
    const { Painted } = paintable();
    try {
      const on = fight({}, { taken: ['barbed-wire'], wire: wornRows([4, 5], [2, 3, 6, 9]) });
      const band = paintedDraws(on, Painted);
      // Rows 0–1 whole, 2–3 worn, 4–5 torn, 6 worn, 7–8 whole, 9 worn.
      const runs = [
        [0, 2, 'whole'],
        [2, 4, 'worn'],
        [4, 6, 'torn'],
        [6, 7, 'worn'],
        [7, 9, 'whole'],
        [9, 10, 'worn'],
      ] as const;
      expect(band).toHaveLength(runs.length);
      const look = { whole: band[0]!.img, worn: band[1]!.img, torn: band[2]!.img };
      expect(new Set(Object.values(look)).size).toBe(3);
      const sh = look.whole.height / SEGMENTS;
      runs.forEach(([from, to, l], i) => {
        expect(band[i]!.img).toBe(look[l]);
        expect(band[i]!.at.slice(0, 4)).toEqual([0, from * sh, look.whole.width, (to - from) * sh]);
        // Each run starts where the one above it ends: no gap, no overlap.
        if (i > 0) expect(band[i]!.at[5]).toBe(band[i - 1]!.at[5]! + band[i - 1]!.at[7]!);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Barbed Wire: a broken row is drawn from the torn band, each run of rows alike in one draw (ID-090)', () => {
    const { Painted } = paintable();
    try {
      const on = fight({}, { taken: ['barbed-wire'], wire: rows(3, 4, 8) });
      const band = paintedDraws(on, Painted);
      const front = on.layers[0]!.x + WALL.depth;
      const a = project({ x: front + CARD.wire.from, y: 0 }, CAM);
      const b = project({ x: front + CARD.wire.to, y: FIELD.height }, CAM);
      const rowH = (b.sy - a.sy) / SEGMENTS;
      // Rows 0–2 whole, 3–4 torn, 5–7 whole, 8 torn, 9 whole.
      const runs = [
        [0, 3],
        [3, 5],
        [5, 8],
        [8, 9],
        [9, 10],
      ];
      expect(band).toHaveLength(runs.length);
      const [whole, torn] = [band[0]!.img, band[1]!.img];
      expect(torn).not.toBe(whole);
      expect([torn.width, torn.height]).toEqual([whole.width, whole.height]);
      const sh = whole.height / SEGMENTS;
      // Seams between runs on whole pixels; the band's own top and bottom where it lies.
      const edge = (row: number) =>
        row === 0 ? a.sy : row === SEGMENTS ? b.sy : Math.round(a.sy + row * rowH);
      runs.forEach(([from, to], i) => {
        expect(band[i]!.img).toBe(i % 2 === 1 ? torn : whole);
        expect(band[i]!.at).toEqual([
          0,
          from! * sh,
          whole.width,
          (to! - from!) * sh,
          a.sx,
          edge(from!),
          b.sx - a.sx,
          edge(to!) - edge(from!),
        ]);
        if (from! > 0) expect(Number.isInteger(edge(from!))).toBe(true);
        // Each run starts where the one above it ends: no gap, no overlap.
        if (i > 0) expect(band[i]!.at[5]).toBe(band[i - 1]!.at[5]! + band[i - 1]!.at[7]!);
      });
      // Every row broken: the torn band alone, whole.
      const all = paintedDraws(
        fight(
          {},
          { taken: ['barbed-wire'], wire: rows(...Array.from({ length: SEGMENTS }, (_, i) => i)) },
        ),
        Painted,
      );
      expect(all).toHaveLength(1);
      expect(all[0]!.at.slice(4)).toEqual([a.sx, a.sy, b.sx - a.sx, b.sy - a.sy]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['torn', rows(1, 3, 5, 7)],
    ['worn (ID-115)', wornRows([], [1, 3, 5, 7])],
  ])(
    'Barbed Wire: at every row edge the %s band’s wire lies where the whole band’s does',
    (_, wire) => {
      /** A canvas stand-in that keeps every point its wire is drawn through. */
      const Traced = class {
        width: number;
        height: number;
        points: [number, number][] = [];
        constructor(w: number, h: number) {
          this.width = w;
          this.height = h;
        }
        getContext() {
          const noop = () => {};
          const at = (x: number, y: number) => this.points.push([x, y]);
          return {
            moveTo: at,
            lineTo: at,
            ...Object.fromEntries(
              ['fillRect', 'strokeRect', 'fill', 'beginPath', 'ellipse', 'stroke']
                .concat(['save', 'restore', 'translate', 'rotate'])
                .map((k) => [k, noop]),
            ),
          };
        }
      };
      vi.stubGlobal('OffscreenCanvas', Traced);
      try {
        const band = paintedDraws(fight({}, { taken: ['barbed-wire'], wire }), Traced);
        const whole = band[0]!.img as InstanceType<typeof Traced>;
        const damaged = band[1]!.img as InstanceType<typeof Traced>;
        const row = whole.height / SEGMENTS;
        // The damaged wire's points in a damaged row (the only part of it drawn), within half a
        // pixel of its edge with a whole row...
        const atEdges = damaged.points.filter(([, y]) => {
          const k = Math.round(y / row);
          return [1, 3, 5, 7].includes(Math.floor(y / row)) && Math.abs(y - k * row) < 0.5;
        });
        expect(atEdges.length).toBeGreaterThan(0);
        // ...each exactly where the whole wire is (a sagging cut end is pixels off).
        for (const [x, y] of atEdges) {
          const off = Math.min(...whole.points.map(([wx, wy]) => Math.hypot(wx - x, wy - y)));
          expect(off, `${x},${y}`).toBeLessThan(1e-9);
        }
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('Barbed Wire: the torn and worn bands keep to the same colours, with no tint', () => {
    const { Painted, fills } = paintable();
    try {
      const band = paintedDraws(
        fight({}, { taken: ['barbed-wire'], wire: wornRows([0], [1]) }),
        Painted,
      );
      expect(band).toHaveLength(3);
      const { fill, cap } = WIRE.post;
      expect(new Set(fills.map((f) => f.style))).toEqual(new Set([WIRE.shadow, fill, cap]));
      for (const f of fills.filter((f) => f.w !== undefined)) {
        expect(Math.abs(f.w!)).toBeLessThanOrEqual(WIRE.post.w * WIRE.px);
        expect(Math.abs(f.h!)).toBeLessThanOrEqual(WIRE.post.h * WIRE.px);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Barbed Wire: where the browser can’t paint, broken rows show no line, worn ones do', () => {
    const r = recorder();
    const ys: number[][] = [];
    const ctx = r.ctx as unknown as { strokeStyle: string };
    let from = 0;
    Object.assign(r.ctx, {
      moveTo: (_x: number, y: number) => (from = y),
      lineTo: (_x: number, y: number) => {
        if (ctx.strokeStyle === WIRE.steel) ys.push([from, y]);
      },
    });
    const on = fight({}, { taken: ['barbed-wire'], wire: wornRows([0, 1, 2, 3, 4], [5, 6]) });
    drawScene(r.ctx, r.art, on, CAM, VIEW);
    const yAt = (row: number) => project({ x: 0, y: row * SEGMENT_HEIGHT }, CAM).sy;
    // Only the lower, working half, worn rows 5–6 then whole 7–9: a line per coil each.
    expect(ys).toHaveLength(2 * WIRE.coils.length);
    for (const [i, [y0, y1]] of ys.entries()) {
      const [from, to] = i < WIRE.coils.length ? [5, 7] : [7, SEGMENTS];
      expect(y0).toBeCloseTo(yAt(from), 9);
      expect(y1).toBeCloseTo(yAt(to), 9);
    }
  });

  it('Barbed Wire: a broken row looks torn while it heals, until it works again (ID-236)', () => {
    for (const max of CARD.wire.durability) {
      expect(wireLook(0.2 * max, max, true)).toBe('torn');
      expect(wireLook(0.25 * max, max, false)).toBe('worn');
      expect(wireLook(max, max, false)).toBe('whole');
    }
  });

  it('Barbed Wire: each damaged row shows a steel HP bar in its row, filled to its share; none at full (ID-236)', () => {
    const r = recorder();
    const bars: { x: number; y: number; w: number; h: number; style: string }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    Object.assign(r.ctx, {
      fillRect: (x: number, y: number, w: number, h: number) =>
        bars.push({ x, y, w, h, style: ctx.fillStyle }),
    });
    const wire = wornRows([3], [6]);
    // Row 3 broken but healing back at 10% of its max.
    wire[3]!.durability = 0.1 * full;
    drawScene(r.ctx, r.art, fight({}, { taken: ['barbed-wire'], wire }), CAM, VIEW);
    const fills = bars.filter((b) => b.style === COLOR.conditionFill);
    const backs = bars.filter((b) => b.style === COLOR.conditionBack);
    // Two damaged rows, two bars: no wall bar uses these colours (turrets are off in this scene).
    expect(fills).toHaveLength(2);
    expect(backs).toHaveLength(2);
    const [b3, b6] = backs.sort((a, b) => a.y - b.y);
    const [f3, f6] = fills.sort((a, b) => a.y - b.y);
    expect(f3!.w / b3!.w).toBeCloseTo(0.1, 9);
    expect(f6!.w / b6!.w).toBeCloseTo(0.5, 9);
    // Each in its own row of the band, the upper one higher on screen.
    expect(b3!.y).toBeLessThan(b6!.y);
    // With no card, or every row full, no bar.
    const none = recorder();
    const nb: string[] = [];
    const nctx = none.ctx as unknown as { fillStyle: string };
    Object.assign(none.ctx, { fillRect: () => nb.push(nctx.fillStyle) });
    drawScene(none.ctx, none.art, fight({}, { taken: ['barbed-wire'], wire: rows() }), CAM, VIEW);
    drawScene(none.ctx, none.art, fight({}, { wire }), CAM, VIEW);
    expect(nb.filter((s) => s === COLOR.conditionFill)).toHaveLength(0);
  });

  it('Barbed Wire: where the browser can’t paint, a steel line down each coil and no fill', () => {
    const r = recorder();
    const fills: unknown[] = [];
    const xs: number[] = [];
    const ctx = r.ctx as unknown as { strokeStyle: string };
    Object.assign(r.ctx, {
      fillRect: (...n: number[]) => fills.push(n),
      moveTo: (x: number) => {
        if (ctx.strokeStyle === WIRE.steel) xs.push(x);
      },
    });
    const on = fight({}, { taken: ['barbed-wire'] });
    const without = recorder();
    const base: unknown[] = [];
    Object.assign(without.ctx, { fillRect: (...n: number[]) => base.push(n) });
    drawScene(without.ctx, without.art, fight({}), CAM, VIEW);
    drawScene(r.ctx, r.art, on, CAM, VIEW);
    // The card adds no fill at all, only the coils' lines.
    expect(fills).toHaveLength(base.length);
    const front = on.layers[0]!.x + WALL.depth;
    const a = project({ x: front + CARD.wire.from, y: 0 }, CAM);
    const b = project({ x: front + CARD.wire.to, y: 0 }, CAM);
    expect(xs).toEqual(WIRE.coils.map((share) => a.sx + (b.sx - a.sx) * share));
  });

  it('a repair’s three crosses float up as they fade, and stay put with Reduce motion', () => {
    /** Each cross's middle, from its horizontal stroke's two ends. */
    const crosses = (repairAt: number, reduced: boolean) => {
      const r = recorder();
      const moves: { x: number; y: number; style: string }[] = [];
      const ctx = r.ctx as unknown as { strokeStyle: string };
      Object.assign(r.ctx, {
        moveTo: (x: number, y: number) => moves.push({ x, y, style: ctx.strokeStyle }),
      });
      const anim = new Animator();
      anim.reduced = reduced;
      drawScene(r.ctx, r.art, fight({ hp: 200, repairAt }), CAM, VIEW, null, null, null, anim);
      return moves.filter((m) => m.style === '#7fe08c').filter((_, k) => k % 2 === 0);
    };
    const fresh = crosses(10, false);
    expect(fresh).toHaveLength(3);
    const later = crosses(10 - WALL_CARD.repair.time / 2, false);
    later.forEach((m, k) => expect(m.y).toBeLessThan(fresh[k]!.y));
    // Reduce motion: the same spots at any age.
    expect(crosses(10 - WALL_CARD.repair.time / 2, true)).toEqual(crosses(10, true));
    expect(crosses(10, true)).toEqual(fresh);
    expect(crosses(10 - WALL_CARD.repair.time - 1e-9, false)).toHaveLength(0);
  });

  it('a game speed under 1× never shortens the pulse below its real time', () => {
    const pulse = (pace: number) =>
      fills(fight({}, { barrierAt: 10 - WALL_CARD.pulse.time / 2, pace }), '#b8f4ec');
    expect(pulse(0.5)).toEqual(pulse(1));
    expect(pulse(0.5)[0]!.alpha).toBeCloseTo(WALL_CARD.pulse.alpha, 9);
  });

  it('the sliding gate shows the barrier cards like any segment', () => {
    const gate = fight({ kind: 'gate', tier: 'wood' }, { taken: ['reinforce'], barrierAt: 9.7 });
    expect(images(gate, TIER_ART.wood.gate)).toHaveLength(1);
    expect(images(gate, BASE_ART.brace)).toHaveLength(2);
    expect(fills(gate, '#b8f4ec')).toHaveLength(2);
  });
  describe('research tier art (ID-270)', () => {
    const WALL_CHAIN = ['reinforced-wall', 'steel-plating', 'spiked-wall'] as const;
    const research: readonly ArtId[] = Object.values(BASE_ART.research);
    const researchIds = (s: Scene, build: BuildOverlay | null = null) =>
      trace(s, build)
        .ops.filter((o) => o.op === 'image' && research.includes(o.id as ArtId))
        .map((o) => o.id);
    const { edge, frame, plates, spikes } = BASE_ART.research;

    it('an unresearched game draws the wall as it does today', () => {
      // As text: a -0 and a 0 draw alike.
      const ops = (s: Scene) => JSON.stringify(trace(s).ops);
      const today = ops(fight({}, { taken: ['reinforce', 'sandbags'] }));
      expect(ops(fight({}, { taken: ['reinforce', 'sandbags'], tech: [] }))).toEqual(today);
      // Nodes of other branches leave the wall alone.
      const other = fight(
        {},
        { taken: ['reinforce', 'sandbags'], tech: ['hand-loads', 'razor-wire'] },
      );
      expect(researchIds(other)).toEqual([]);
    });

    it('the highest researched wall tier is drawn, each on top of the last', () => {
      const ids = (tech: TechId[]) => researchIds(fight({}, { tech }));
      // Tier 1: the strip on the top's outer edge, and the angle along the front's foot.
      expect(ids(['reinforced-wall'])).toEqual([edge, edge]);
      // Tier 2: the frame and the plates instead of the strip; the angle kept.
      expect(ids(['reinforced-wall', 'steel-plating'])).toEqual([frame, plates, edge]);
      // Tier 3: and the spikes. The order the nodes were bought in doesn't matter.
      expect(ids([...WALL_CHAIN])).toEqual([frame, plates, edge, spikes]);
      expect(ids(['spiked-wall', 'reinforced-wall', 'steel-plating'])).toEqual([
        frame,
        plates,
        edge,
        spikes,
      ]);
    });

    it('lies on the edges: the strip on the outer edge, the plates on the front’s lower part', () => {
      const s = fight({}, { tech: ['reinforced-wall', 'steel-plating'] });
      const at = (id: ArtId) => trace(s).ops.find((o) => o.op === 'image' && o.id === id)!.at!;
      const tex = trace(fight({})).ops;
      expect(tex.some((o) => o.op === 'image' && o.id === frame)).toBe(false);
      const [, , fw, fh] = at(frame);
      const [px, py, pw, ph] = at(plates);
      expect(pw).toBeCloseTo(fw!, 9);
      expect(fh).toBeGreaterThan(0);
      expect(ph! / (py! + ph! - (at(frame)[1]! + fh!))).toBeCloseTo(RESEARCH_LOOK.plates, 9);
      expect(px).toBeCloseTo(at(frame)[0]!, 9);
      const one = trace(fight({}, { tech: ['reinforced-wall'] })).ops.find(
        (o) => o.op === 'image' && o.id === edge,
      )!.at!;
      // The strip ends on the top's right (enemy-side) edge, `edge` of its width.
      expect(one[0]! + one[2]!).toBeCloseTo(at(frame)[0]! + fw!, 9);
      expect(one[2]! / fw!).toBeCloseTo(RESEARCH_LOOK.edge, 9);
    });

    it('over the texture and the gate, under Reinforce’s brace and the damage; spikes over the sandbags', () => {
      const s = fight(
        { kind: 'gate', tier: 'wood', hp: 90 },
        { taken: ['reinforce', 'sandbags'], tech: [...WALL_CHAIN] },
      );
      const ids = trace(s)
        .ops.filter((o) => o.op === 'image')
        .map((o) => o.id);
      expect(ids.indexOf(TIER_ART.wood.gate)).toBeLessThan(ids.indexOf(frame));
      expect(ids.lastIndexOf(edge)).toBeLessThan(ids.indexOf(BASE_ART.brace));
      expect(ids.lastIndexOf(BASE_ART.brace)).toBeLessThan(ids.indexOf(BASE_ART.cracks));
      expect(ids.lastIndexOf(BASE_ART.sandbags.bag)).toBeLessThan(ids.indexOf(spikes));
      // Research art draws at full strength; only the brace is faint.
      const ops = trace(s).ops.filter((o) => o.op === 'image' && research.includes(o.id as ArtId));
      expect(ops.every((o) => o.alpha === 1)).toBe(true);
    });

    it('a broken segment shows rubble only, and the build scene none', () => {
      const tech = [...WALL_CHAIN];
      expect(researchIds(fight({ hp: 0 }, { tech }))).toEqual([]);
      expect(researchIds(fight({ hp: 0 }, { tech, taken: ['sandbags'] }))).toEqual([]);
      expect(researchIds(fight({}, { tech }), overlay())).toEqual([]);
      // Every wall tier takes the same art.
      for (const tier of ['wood', 'metal', 'concrete', 'reinforced'] as const) {
        expect(researchIds(fight({ tier }, { tech }))).toEqual([frame, plates, edge, spikes]);
      }
    });

    it('Barbed Wire: a band painted per research tier, the same one again for the same tier', () => {
      const { Painted, fills, strokes } = paintable();
      try {
        const band = (tech: TechId[], wire = rows()) =>
          paintedDraws(fight({}, { taken: ['barbed-wire'], tech, wire }), Painted);
        const none = band([]);
        const t1 = band(['razor-wire']);
        const t3 = band(['razor-wire', 'thick-coils', 'electric-wire']);
        expect([none, t1, t3].map((b) => b.length)).toEqual([1, 1, 1]);
        // Each tier paints differently: Razor Wire lights its barbs, Thick Coils adds a coil
        // beside each, Electric Wire a glow along them. (Fresh art each call: counted per call.)
        const painted = (tech: TechId[]) => {
          strokes.length = 0;
          band(tech);
          return [...strokes];
        };
        const count = (s: string[], style: string) => s.filter((x) => x === style).length;
        const [s0, s1, s2, s3] = [
          painted([]),
          painted(['razor-wire']),
          painted(['razor-wire', 'thick-coils']),
          painted(['razor-wire', 'thick-coils', 'electric-wire']),
        ];
        expect(count(s1, WIRE.shine)).toBeGreaterThan(count(s0, WIRE.shine));
        expect(s2.length).toBeGreaterThan(1.5 * s1.length);
        expect([s0, s1, s2].map((s) => count(s, WIRE.electric.glow))).toEqual([0, 0, 0]);
        expect(count(s3, WIRE.electric.glow)).toBeGreaterThan(0);
        expect([t3[0]!.img.width, t3[0]!.img.height]).toEqual([
          none[0]!.img.width,
          none[0]!.img.height,
        ]);
        // Worn and torn rows still come from their own bands at every tier.
        expect(band(['razor-wire', 'thick-coils'], wornRows([2], [5]))).toHaveLength(5);
        // Electric Wire: white insulators on the posts; no other tier adds a fill.
        fills.length = 0;
        band(['razor-wire', 'thick-coils']);
        expect(fills.some((f) => f.style === WIRE.electric.insulator)).toBe(false);
        band(['razor-wire', 'thick-coils', 'electric-wire']);
        expect(fills.some((f) => f.style === WIRE.electric.insulator)).toBe(true);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
