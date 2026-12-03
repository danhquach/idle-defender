// Fire, poison, bleeding and toxin cloud looks (rendereffects.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD, ENEMIES } from '../core/data.ts';
import type { Enemy, HordeState } from '../core/hordetypes.ts';
import { enemy } from '../core/testing.ts';
import { ANIM, Animator, STILL } from './anim.ts';
import { TILT } from './projection.ts';
import { BLAST } from './explosion.ts';
import { BOSS_LOOK } from './renderenemy.ts';
import {
  BURN,
  burnHeat,
  fireLook,
  CLOUD,
  cloudFade,
  cloudLook,
  SHOCK,
  TOXIN,
  BLEED,
  bleedHeat,
  bleedLook,
  toxHeat,
  toxinLook,
  twitch,
} from './rendereffects.ts';
import { COLOR, type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { ART_PX, ENEMY_ART, SCORCH_ART, type ArtId } from './sprites.ts';
import { recorder, CAM, VIEW, blank, stubCanvas } from './rendertesting.ts';

describe('a burning enemy’s fire (ID-089)', () => {
  const feet = { sx: 400, sy: 300 };
  const body = { h: 34, w: 30 };
  const look = (over: Partial<{ id: number; size: number; heat: number; clock: number }> = {}) =>
    fireLook(over.id ?? 3, over.size ?? 1, body, feet, STILL, over.heat ?? 1, over.clock ?? 2, CAM);
  const flames = (f: ReturnType<typeof fireLook>) => f.licks;
  const tall = (f: ReturnType<typeof fireLook>) => flames(f).reduce((n, k) => n + k.h, 0);

  it('flares up as it catches fire, burns steady, then dies down instead of popping off', () => {
    expect(burnHeat(5, {}, -Infinity)).toBe(0);
    expect(burnHeat(5, { burnUntil: 0 }, -Infinity)).toBe(0);
    // Alight with no known start (no animator): steady, no flare.
    expect(burnHeat(5, { burnUntil: 8 }, -Infinity)).toBe(1);
    // Just lit: it flares up over 1, then settles to 1.
    expect(burnHeat(5, { burnUntil: 8 }, 5)).toBe(1 + BURN.boost);
    const flare = burnHeat(5 + BURN.flare / 2, { burnUntil: 8 }, 5);
    expect(flare).toBeGreaterThan(1);
    expect(flare).toBeLessThan(1 + BURN.boost);
    expect(burnHeat(5 + BURN.flare, { burnUntil: 8 }, 5)).toBe(1);
    // Out: it fades over BURN.out.
    expect(burnHeat(8 + BURN.out / 2, { burnUntil: 8 }, 5)).toBeCloseTo(0.5, 9);
    expect(burnHeat(8 + BURN.out, { burnUntil: 8 }, 5)).toBe(0);
    expect(burnHeat(20, { burnUntil: 8 }, 5)).toBe(0);
    // Hit again while it dies down: it flares straight back up, never blinking out first.
    const dying = burnHeat(8 + BURN.out / 2, { burnUntil: 8 }, 5);
    const relit = 8 + BURN.out / 2;
    expect(burnHeat(relit, { burnUntil: relit + 3 }, relit)).toBeGreaterThan(dying);
  });

  it('is the same on a replay, differs from enemy to enemy, and moves over time', () => {
    expect(look()).toEqual(look());
    expect(look({ id: 4 })).not.toEqual(look());
    expect(look({ clock: 2.1 })).not.toEqual(look());
  });

  it('has more flames on a bigger body, from Crawler to Brute to the Horror', () => {
    const count = (kind: keyof typeof ENEMIES) =>
      flames(look({ size: ENEMIES[kind].radius / ENEMIES.shambler.radius })).length;
    expect(count('crawler')).toBeGreaterThanOrEqual(BURN.licks.min);
    expect(count('crawler')).toBeLessThan(count('shambler'));
    expect(count('shambler')).toBeLessThan(count('brute'));
    expect(count('brute')).toBeLessThanOrEqual(count('horror'));
    expect(count('horror')).toBe(BURN.licks.max);
  });

  it('sits on the body: within its width, above its feet, rising straight up', () => {
    for (let clock = 0; clock < 3; clock += 0.37) {
      const f = look({ clock });
      for (const k of flames(f)) {
        expect(Math.abs(k.x - feet.sx)).toBeLessThanOrEqual(body.w * BURN.body);
        expect(k.y).toBeLessThan(feet.sy);
        expect(k.y).toBeGreaterThanOrEqual(feet.sy - body.h);
        expect(k.h).toBeGreaterThanOrEqual(0);
      }
      expect(f.glow.y).toBeLessThan(feet.sy);
    }
  });

  it('follows the sprite as it flinches, bobs and falls', () => {
    const at = (pose: typeof STILL) => fireLook(3, 1, body, feet, pose, 1, 2, { ...CAM, zoom: 2 });
    const still = at(STILL);
    const moved = at({ ...STILL, dx: 3, lift: 2 });
    flames(moved).forEach((k, i) => {
      expect(k.x).toBeCloseTo(flames(still)[i]!.x + 6, 9);
      expect(k.y).toBeCloseTo(flames(still)[i]!.y - 4, 9);
    });
    // Fallen over (a quarter turn): the flames lie along the body, still rising up.
    const fallen = at({ ...STILL, rot: Math.PI / 2 });
    for (const k of flames(fallen)) {
      expect(Math.abs(k.y - feet.sy)).toBeLessThanOrEqual(body.w * BURN.body * 2);
      expect(k.x).toBeGreaterThan(feet.sx);
      expect(k.h).toBeGreaterThanOrEqual(0);
    }
  });

  it('flares bigger as it catches fire and shrinks as it dies down', () => {
    const steady = look();
    expect(tall(look({ heat: 1.5 }))).toBeGreaterThan(tall(steady));
    const dying = look({ heat: 0.4 });
    expect(tall(dying)).toBeLessThan(tall(steady));
    dying.layers.forEach((l, i) => expect(l.alpha).toBeCloseTo(steady.layers[i]!.alpha * 0.4, 9));
  });

  it('never fully covers the sprite: every layer is see-through, even in the flare-up', () => {
    const f = look({ heat: 1 + BURN.boost });
    for (const l of f.layers) expect(l.alpha).toBeLessThan(1);
    expect(f.glow.alpha).toBeLessThan(1);
    for (const s of f.smoke) expect(s.alpha).toBeLessThanOrEqual(BURN.smoke.alpha);
  });

  it('still shows at 0.5× zoom: every flame at least BURN.lick.least wide', () => {
    const small = fireLook(3, 0.75, { h: 8, w: 9 }, feet, STILL, 1, 2, { ...CAM, zoom: 0.5 });
    for (const k of flames(small)) expect(k.w).toBeGreaterThanOrEqual(BURN.lick.least);
    // A squat body's fire is sized to its width, not its short height.
    const squat = fireLook(3, 1, { h: 10, w: 40 }, feet, STILL, 1, 2, CAM);
    expect(squat.glow.r).toBeCloseTo(40 * BURN.squat * BURN.glow.r, 9);
  });

  describe('in the fight', () => {
    // A falling body's white flash needs a canvas.
    beforeEach(stubCanvas);
    afterEach(() => vi.unstubAllGlobals());
    function record() {
      const r = recorder();
      const ctx = r.ctx as unknown as Record<string, unknown> & {
        fillStyle: unknown;
        globalCompositeOperation: string;
      };
      const fills: { style: unknown; comp: string; alpha: number }[] = [];
      const curves: number[][] = [];
      Object.assign(ctx, {
        fillStyle: '',
        globalCompositeOperation: 'source-over',
        fill: () =>
          fills.push({
            style: ctx.fillStyle,
            comp: ctx.globalCompositeOperation,
            alpha: ctx.globalAlpha as number,
          }),
        bezierCurveTo: (...p: number[]) => curves.push(p),
        fillRect: () =>
          fills.push({
            style: ctx.fillStyle,
            comp: ctx.globalCompositeOperation,
            alpha: ctx.globalAlpha as number,
          }),
      });
      return { r, ctx, fills, curves };
    }
    const burningScene = (time: number, burnUntil: number, alive = true): Scene => {
      const s = blank();
      s.time = time;
      if (alive) enemy(s as unknown as HordeState, { id: 7, burnUntil });
      return s;
    };
    const flameFills = (fills: { style: unknown }[]) =>
      fills.filter((x) => x.style === BURN.layers[1][0]);

    it('draws its flames adding light, then puts the canvas back', () => {
      const { r, ctx, fills } = record();
      drawScene(r.ctx, r.art, burningScene(1, 3), CAM, VIEW);
      const at = fills.findIndex((x) => x.style === BURN.layers[0][0]);
      expect(at).toBeGreaterThan(0);
      // Its glow (a gradient), its three flame layers and its embers add light; the smoke doesn't.
      const fire = fills.slice(at - 1, at + 4);
      expect(fire.map((x) => (typeof x.style === 'string' ? x.style : 'glow'))).toEqual([
        'glow',
        ...BURN.layers.map((l) => l[0]),
        BURN.ember,
      ]);
      expect(fire.every((x) => x.comp === 'lighter')).toBe(true);
      expect(
        fills.filter((x) => x.style === BURN.smokeColour).every((x) => x.comp === 'source-over'),
      ).toBe(true);
      expect(ctx.globalCompositeOperation).toBe('source-over');
      // Its HP bar, drawn next, is as solid as ever.
      const bar = fills.slice(at).find((x) => x.style === '#c43b3b');
      expect(bar?.alpha).toBe(1);
    });

    it('holds its flames still with Reduce motion', () => {
      const flamesAt = (time: number, reduced: boolean) => {
        const anim = new Animator();
        anim.reduced = reduced;
        const { r, curves } = record();
        drawScene(r.ctx, r.art, burningScene(time, 9), CAM, VIEW, null, null, null, anim);
        return curves;
      };
      expect(flamesAt(2.7, true)).toEqual(flamesAt(2, true));
      expect(flamesAt(2.7, false)).not.toEqual(flamesAt(2, false));
    });

    it('keeps burning on a body as it falls, and is gone once it has', () => {
      const anim = new Animator();
      const { r, fills } = record();
      // It caught fire this frame: it flares up at once.
      drawScene(r.ctx, r.art, burningScene(1, 3), CAM, VIEW, null, null, null, anim);
      expect(flameFills(fills)).toHaveLength(1);
      fills.length = 0;
      drawScene(r.ctx, r.art, burningScene(1.1, 3), CAM, VIEW, null, null, null, anim);
      expect(flameFills(fills)).toHaveLength(1);
      fills.length = 0;
      drawScene(r.ctx, r.art, burningScene(1.2, 3, false), CAM, VIEW, null, null, null, anim);
      expect(anim.corpses).toHaveLength(1);
      expect(flameFills(fills)).toHaveLength(1);
      fills.length = 0;
      const gone = 1.2 + ANIM.fall.time;
      drawScene(r.ctx, r.art, burningScene(gone, 3, false), CAM, VIEW, null, null, null, anim);
      expect(flameFills(fills)).toHaveLength(0);
    });

    it('a poisoned enemy gets a green wash and rising bubbles; reduce motion holds them still; none once it has faded (ID-285)', () => {
      const scene = (time: number, toxUntil?: number): Scene => {
        const s = blank();
        s.time = time;
        enemy(s as unknown as HordeState, { id: 7, ...(toxUntil ? { toxUntil } : {}) });
        return s;
      };
      const count = (s: Scene, reduced = false): number => {
        const { r, fills } = record();
        const anim = new Animator();
        anim.reduced = reduced;
        drawScene(r.ctx, r.art, s, CAM, VIEW, null, null, null, anim);
        return fills.length;
      };
      const plain = count(scene(1));
      // The wash (one gradient fill) and up to three bubbles on top of the plain scene.
      expect(count(scene(1, 3))).toBeGreaterThanOrEqual(plain + 2);
      expect(count(scene(1, 3))).toBeLessThanOrEqual(plain + 1 + TOXIN.bubbles);
      // Still under Reduce motion, and gone once its fade (TOXIN.out) is over.
      expect(count(scene(1, 3), true)).toBeGreaterThanOrEqual(plain + 2);
      expect(count(scene(3 + TOXIN.out + 0.1, 3))).toBe(plain);
    });

    describe('a shocked enemy (ID-097, art ID-120)', () => {
      const shockScene = (time: number, shockUntil?: number, e: Partial<Enemy> = {}): Scene => {
        const s = blank();
        s.time = time;
        enemy(s as unknown as HordeState, {
          id: 7,
          ...(shockUntil ? { shockUntil } : {}),
          ...e,
        });
        return s;
      };
      /** Every draw of shock art (with its size, place and turn) and everything drawn, in order. */
      const zaps = (
        scene: Scene,
        reduced = false,
        cam = CAM,
        sizes: Partial<Record<string, readonly [number, number]>> = {},
      ) => {
        const r = recorder();
        for (const [id, [width, height]] of Object.entries(sizes) as [ArtId, [number, number]][])
          Object.assign(r.art[id], { width, height });
        const ctx = r.ctx as unknown as Record<string, unknown>;
        const order: string[] = [];
        const out: { id: string; w: number; h: number; at: number[]; turn: number }[] = [];
        let at = [0, 0];
        let turn = 0;
        ctx.save = () => {};
        ctx.translate = (x: number, y: number) => (at = [x, y]);
        ctx.rotate = (a: number) => (turn = a);
        ctx.drawImage = (img: { id: string }, _x: number, _y: number, w: number, h: number) => {
          order.push(img.id);
          if ((SHOCK.art as readonly string[]).includes(img.id))
            out.push({ id: img.id, w, h, at, turn });
        };
        const anim = new Animator();
        anim.reduced = reduced;
        drawScene(r.ctx, r.art, scene, cam, VIEW, null, null, null, anim);
        return { out, order };
      };

      it('crackles with the shock art only while paralysed', () => {
        const on = zaps(shockScene(1, 1.3)).out;
        expect(on).toHaveLength(SHOCK.crackles);
        expect(zaps(shockScene(1.3, 1.3)).out).toHaveLength(0);
        expect(zaps(shockScene(1)).out).toHaveLength(0);
      });

      it('jumps to new spots each flicker, and holds still with Reduce motion', () => {
        const a = zaps(shockScene(1, 2)).out;
        const b = zaps(shockScene(1 + SHOCK.every, 2)).out;
        expect(b).not.toEqual(a);
        const still = zaps(shockScene(1, 2), true).out;
        expect(zaps(shockScene(1 + SHOCK.every * 3, 2), true).out).toEqual(still);
      });

      it('sizes to the body: bigger on a heavy kind, never too small to see', () => {
        const small = zaps(shockScene(1, 2, { kind: 'runner' })).out[0]!;
        const heavy = zaps(shockScene(1, 2, { kind: 'brute' })).out[0]!;
        const scale = (z: { id: string; w: number }) => z.w / ART_PX;
        expect(scale(heavy)).toBeGreaterThan(scale(small));
        const far = zaps(shockScene(1, 2, { kind: 'crawler' }), false, { ...CAM, zoom: 0.25 }).out;
        for (const z of far) expect(Math.max(z.w, z.h)).toBeGreaterThanOrEqual(SHOCK.least - 1e-9);
        // A body that small on screen gets one crackle, not two, so it isn't buried.
        expect(far).toHaveLength(1);
      });

      it('draws its frames at one scale, the smallest frame never under the floor', () => {
        // Frames of different trimmed sizes, as the built art is.
        const sizes = {
          'shock-a': [142, 158],
          'shock-b': [158, 192],
          'shock-c': [145, 148],
        } as const;
        const seen = new Map<string, number>();
        for (let t = 0; t < 40; t++) {
          const scene = shockScene(1 + t * SHOCK.every, 9, { kind: 'crawler' });
          for (const z of zaps(scene, false, { ...CAM, zoom: 0.25 }, sizes).out)
            seen.set(z.id, z.w / sizes[z.id as keyof typeof sizes][0]);
        }
        expect(seen.size).toBe(SHOCK.art.length);
        const scales = [...seen.values()];
        for (const s of scales) expect(s).toBeCloseTo(scales[0]!, 9);
        expect(Math.max(...sizes['shock-c']) * scales[0]!).toBeCloseTo(SHOCK.least, 6);
        // On a burning body the floor is higher, so the flames don't swamp it.
        const lit = zaps(
          shockScene(1, 9, { kind: 'crawler', burnUntil: 9 }),
          false,
          { ...CAM, zoom: 0.25 },
          { 'shock-a': [100, 100], 'shock-b': [100, 100], 'shock-c': [100, 100] },
        ).out;
        for (const z of lit) expect(z.w).toBeCloseTo(SHOCK.burningLeast, 6);
      });

      it('draws over a burning body, after its sprite', () => {
        const { order } = zaps(shockScene(1, 2, { burnUntil: 3 }));
        const body = order.indexOf(ENEMY_ART.shambler.walk[1]);
        const zap = order.findIndex((id) => (SHOCK.art as readonly string[]).includes(id));
        expect(body).toBeGreaterThanOrEqual(0);
        expect(zap).toBeGreaterThan(body);
      });

      it('still twitches side to side each flicker, held still with Reduce motion', () => {
        const a = twitch(STILL, 7, 1);
        const b = twitch(STILL, 7, 1 + SHOCK.every);
        expect(Math.abs(a.dx)).toBe(SHOCK.dx);
        expect(b.dx).toBe(-a.dx);
        expect(twitch(STILL, 7, 0)).toEqual(STILL);
      });
    });

    it('fades out after the burn ends rather than stopping at once', () => {
      const { r, fills } = record();
      drawScene(r.ctx, r.art, burningScene(3 + BURN.out / 2, 3), CAM, VIEW);
      expect(flameFills(fills)).toHaveLength(1);
      fills.length = 0;
      drawScene(r.ctx, r.art, burningScene(3 + BURN.out, 3), CAM, VIEW);
      expect(flameFills(fills)).toHaveLength(0);
    });
  });
});

describe('a poisoned enemy’s look (ID-285)', () => {
  const feet = { sx: 400, sy: 300 };
  const look = (over: Partial<{ id: number; k: number; clock: number; zoom: number }> = {}) =>
    toxinLook(over.id ?? 3, feet, 34, 30, STILL, over.k ?? 1, over.clock ?? 2, {
      ...CAM,
      zoom: over.zoom ?? 1,
    });
  const hue = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(((h * 60 + 360) % 360) * 10) / 10;
  };

  it('is strong while the poison runs, fades over TOXIN.out after it, and is 0 when never poisoned', () => {
    expect(toxHeat(5, {})).toBe(0);
    expect(toxHeat(5, { toxUntil: 0 })).toBe(0);
    expect(toxHeat(5, { toxUntil: 8 })).toBe(1);
    expect(toxHeat(8 + TOXIN.out / 2, { toxUntil: 8 })).toBeCloseTo(0.5, 9);
    expect(toxHeat(8 + TOXIN.out, { toxUntil: 8 })).toBe(0);
    expect(toxHeat(20, { toxUntil: 8 })).toBe(0);
  });

  it('is the same on a replay, differs from enemy to enemy, and the bubbles rise over time', () => {
    expect(look()).toEqual(look());
    expect(look({ id: 4 })).not.toEqual(look());
    const [a, b] = [look({ clock: 2 }), look({ clock: 2.1 })];
    expect(b.bubbles.some((x, i) => x.y !== a.bubbles[i]!.y)).toBe(true);
    // Held still with Reduce motion (clock 0): the same every frame, still drawn.
    expect(look({ clock: 0 })).toEqual(look({ clock: 0 }));
    expect(look({ clock: 0 }).bubbles).toHaveLength(TOXIN.bubbles);
  });

  it('bubbles stay over the body and fade with the strength', () => {
    const l = look();
    for (const b of l.bubbles) {
      expect(b.r).toBeGreaterThanOrEqual(TOXIN.least);
      expect(b.alpha).toBeLessThanOrEqual(TOXIN.alpha);
      expect(Math.abs(b.x - l.x)).toBeLessThanOrEqual(30 * 0.35 + 1e-9);
    }
    expect(look({ k: 0.5 }).alpha).toBeCloseTo(l.alpha / 2, 9);
    expect(look({ k: 0 }).bubbles.every((b) => b.alpha === 0)).toBe(true);
  });

  it('is a cooler green than the acid, the boss’s poison and the wall gun’s mint (hue 125 to 140)', () => {
    for (const c of [TOXIN.tint, TOXIN.bubble, BLAST.toxic.ring, BLAST.toxic.flash[1]]) {
      expect(hue(c), c).toBeGreaterThanOrEqual(125);
      expect(hue(c), c).toBeLessThanOrEqual(140);
    }
    for (const other of [COLOR.acid, BOSS_LOOK.poison, COLOR.wallGunTracer]) {
      expect(Math.abs(hue(TOXIN.tint) - hue(other)), other).toBeGreaterThanOrEqual(25);
    }
  });
});

describe('a bleeding enemy’s look (ID-296)', () => {
  const feet = { sx: 400, sy: 300 };
  const look = (over: Partial<{ id: number; k: number; clock: number }> = {}) =>
    bleedLook(over.id ?? 3, feet, 34, 30, STILL, over.k ?? 1, over.clock ?? 2, CAM);
  const hue = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(((h * 60 + 360) % 360) * 10) / 10;
  };

  it('counts a stack as 1 until its last BLEED.out s, easing to 0 at its end, and is 0 with none', () => {
    expect(bleedHeat(5, {})).toBe(0);
    expect(bleedHeat(5, { bleeds: [] })).toBe(0);
    expect(bleedHeat(5, { bleeds: [8, 9, 10] })).toBe(3);
    expect(bleedHeat(8 - BLEED.out / 2, { bleeds: [8] })).toBeCloseTo(0.5, 9);
    expect(bleedHeat(8, { bleeds: [8] })).toBe(0);
    expect(bleedHeat(20, { bleeds: [8] })).toBe(0);
  });

  it('deepens with each stack, up to the cap, and never fully covers the body', () => {
    const alphas = [1, 2, 3, 4, 5].map((k) => look({ k }).alpha);
    for (let i = 1; i < alphas.length; i++) expect(alphas[i]).toBeGreaterThan(alphas[i - 1]!);
    expect(alphas[0]).toBeCloseTo(BLEED.base, 9);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(BLEED.cap);
    expect(look({ k: 0 }).alpha).toBe(0);
    expect(look({ k: 5 }).drops.length).toBeGreaterThan(look({ k: 1 }).drops.length);
  });

  it('is the same on a replay, differs enemy to enemy, the drops fall, and hold still with Reduce motion', () => {
    expect(look()).toEqual(look());
    expect(look({ id: 4 })).not.toEqual(look());
    const [a, b] = [look({ clock: 2 }), look({ clock: 2.1 })];
    expect(b.drops.some((d, i) => d.y > a.drops[i]!.y)).toBe(true);
    expect(look({ clock: 0 })).toEqual(look({ clock: 0 }));
    for (const d of look().drops) {
      expect(d.r).toBeGreaterThanOrEqual(BLEED.least);
      expect(d.alpha).toBeLessThanOrEqual(BLEED.alpha);
    }
  });

  it('draws dark, outlined, teardrop drops that stay readable on red skin', () => {
    expect(BLEED.drop).toBe('#9e1016');
    expect(BLEED.outline).toBe('rgba(25, 0, 0, 0.9)');
    expect(BLEED.least).toBe(2.2);
    expect(BLEED.tip).toBe(1.6);
    // Darker than the wash's blood red, so the drop reads over a red body.
    const lum = (hex: string): number =>
      [1, 3, 5].reduce((a, i) => a + parseInt(hex.slice(i, i + 2), 16), 0);
    expect(lum(BLEED.drop)).toBeLessThan(lum(BLEED.tint));
    for (const d of look({ k: 3 }).drops) expect(d.r).toBeGreaterThanOrEqual(2.2);
  });

  it('lets the drops fall about 0.7 of the body, across its edge', () => {
    expect(BLEED.fall).toBe(0.7);
    const ys = [0, 0.2, 0.4, 0.6, 0.8].map((c) => look({ clock: c }).drops[0]!.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.3 * 34);
  });

  it('is a red of the blood family, apart from the burn’s orange and the poison’s green', () => {
    expect(BLEED.tint).toBe(COLOR.blood);
    for (const c of [BLEED.tint, BLEED.drop]) {
      const h = hue(c);
      expect(h === 0 || h <= 12 || h >= 350, c).toBe(true);
    }
    for (const other of [TOXIN.tint, BURN.glow.colour]) {
      expect(Math.abs(hue(BLEED.tint) - hue(other)), other).toBeGreaterThanOrEqual(25);
    }
  });
});

describe('Toxin Canister’s look (ID-286)', () => {
  const cloud = { x: 800, y: 300, at: 2, until: 10 };
  const hue = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(((h * 60 + 360) % 360) * 10) / 10;
  };

  it('fades in as it lands, holds, fades out as it ends, and is gone either side', () => {
    expect(cloudFade(1, cloud)).toBe(0);
    expect(cloudFade(2 + CLOUD.in / 2, cloud)).toBeCloseTo(0.5, 9);
    expect(cloudFade(5, cloud)).toBe(1);
    expect(cloudFade(10 - CLOUD.out / 2, cloud)).toBeCloseTo(0.5, 9);
    expect(cloudFade(10, cloud)).toBe(0);
    expect(cloudLook(cloud, 10, 10, CAM)).toBeNull();
  });

  it('is drawn as wide as it hits, flat by TILT, at any zoom', () => {
    for (const zoom of [0.5, 1, 2]) {
      const l = cloudLook(cloud, 5, 5, { ...CAM, zoom })!;
      expect(l.rx).toBeCloseTo(CARD.canister.radius * zoom, 9);
      expect(l.ry).toBeCloseTo(l.rx * TILT, 9);
    }
  });

  it('keeps its puffs’ cores inside the edge, the rim ones reaching it, drifting with the clock and held still at clock 0', () => {
    const [a, b] = [cloudLook(cloud, 5, 5, CAM)!, cloudLook(cloud, 5, 5.5, CAM)!];
    expect(a.puffs).toHaveLength(CLOUD.puffs.count);
    for (const k of [a, b]) {
      // How far out each puff's core reaches, as a share of the edge (its core box's far corner
      // along the line from the middle, on the flat ground: y unsquashed by TILT).
      const reach = k.puffs.map((p) => {
        const [dx, dy] = [p.x - k.x, (p.y - k.y) / TILT];
        const [cx, cy] = [p.rx / CLOUD.puffs.wide, p.ry / TILT / CLOUD.puffs.wide];
        const d = Math.hypot(dx, dy) || 1;
        return (d + Math.hypot((cx * dx) / d, (cy * dy) / d)) / k.rx;
      });
      for (const r of reach) expect(r).toBeLessThanOrEqual(1 + 1e-9);
      // The rim's cores touch the edge, so the soft puffs alone show how far it reaches (ID-300).
      const rim = reach.slice(0, CLOUD.puffs.rim);
      for (const r of rim) expect(r).toBeGreaterThan(0.9);
      // Spread all the way round: no gap of more than twice the even spacing.
      const angles = k.puffs
        .slice(0, CLOUD.puffs.rim)
        .map((p) => Math.atan2((p.y - k.y) / TILT, p.x - k.x))
        .sort((x, y) => x - y);
      const gaps = angles.map((x, i) => (angles[i + 1] ?? angles[0]! + 2 * Math.PI) - x);
      expect(Math.max(...gaps)).toBeLessThan((2 * (2 * Math.PI)) / CLOUD.puffs.rim);
    }
    expect(b.puffs.some((p, i) => p.x !== a.puffs[i]!.x)).toBe(true);
    expect(cloudLook(cloud, 5, 0, CAM)).toEqual(cloudLook(cloud, 9, 0, CAM));
    expect(cloudLook(cloud, 5, 5, CAM)).toEqual(cloudLook(cloud, 5, 5, CAM));
  });

  it('draws 8 to 10 soft puffs of 0.18 to 0.32 of the radius (drawn wider, their rim a fade) that never line up', () => {
    const l = cloudLook(cloud, 5, 5, CAM)!;
    expect(l.puffs.length).toBeGreaterThanOrEqual(8);
    expect(l.puffs.length).toBeLessThanOrEqual(10);
    const R = CARD.canister.radius;
    for (const p of l.puffs) {
      const core = p.rx / CLOUD.puffs.wide;
      expect(core).toBeGreaterThanOrEqual(0.18 * R * (1 - CLOUD.puffs.squash) - 1e-9);
      expect(core).toBeLessThanOrEqual(0.32 * R * (1 + CLOUD.puffs.squash) + 1e-9);
    }
    // Squashes differ from puff to puff and drift with the clock.
    const sq = (k: typeof l) => k.puffs.map((p) => p.rx / p.ry);
    expect(new Set(sq(l).map((x) => x.toFixed(3))).size).toBeGreaterThan(3);
    expect(sq(cloudLook(cloud, 5, 6, CAM)!)).not.toEqual(sq(l));
    // One shared unit-radius fade per context, scaled to each puff by the transform: no gradient
    // per puff or per cloud, and none per frame.
    const r = recorder();
    let grads = 0;
    const scales: number[][] = [];
    Object.assign(r.ctx, {
      createRadialGradient: () => (grads++, { addColorStop: () => {} }),
      scale: (...m: number[]) => scales.push(m),
    });
    const three = [0, 1, 2].map((i) => ({ ...cloud, x: 600 + i * 150, share: 0.04, burst: 0.3 }));
    const scene = { ...blank(), time: 5, clouds: three };
    drawScene(r.ctx, r.art, scene, CAM, VIEW);
    expect(grads).toBe(1);
    expect(scales.filter(([sx, sy]) => sx! > 1 && sy! < sx!)).toHaveLength(3 * CLOUD.puffs.count);
    drawScene(r.ctx, r.art, scene, CAM, VIEW);
    expect(grads, 'a second frame builds none').toBe(1);
  });

  it('is see-through: no filled disc and no ring, only faint puffs', () => {
    const l = cloudLook(cloud, 5, 5, CAM)!;
    expect('fill' in l).toBe(false);
    expect('edge' in l).toBe(false);
    for (const p of l.puffs) expect(p.alpha).toBeLessThanOrEqual(0.3);
  });

  it('is a violet clearly apart from Toxin green, acid, the boss’s poison, the wall gun’s mint and fire', () => {
    for (const c of [CLOUD.colour, CLOUD.puffs.colour, BLAST.toxfire.ring]) {
      expect(hue(c), c).toBeGreaterThanOrEqual(260);
      expect(hue(c), c).toBeLessThanOrEqual(300);
    }
    for (const other of [
      TOXIN.tint,
      COLOR.acid,
      BOSS_LOOK.poison,
      COLOR.wallGunTracer,
      COLOR.flame,
    ]) {
      expect(Math.abs(hue(CLOUD.colour) - hue(other)), other).toBeGreaterThanOrEqual(60);
    }
  });

  it('a cloud on the ground draws no ring and no art: no ellipse, no stroke, only its puffs (ID-300)', () => {
    const tally = () => {
      const r = recorder();
      const n = { ellipse: 0, stroke: 0, arc: 0 };
      Object.assign(r.ctx, {
        ellipse: () => n.ellipse++,
        stroke: () => n.stroke++,
        arc: () => n.arc++,
      });
      return { r, n };
    };
    const cloudy = tally();
    drawScene(
      cloudy.r.ctx,
      cloudy.r.art,
      { ...blank(), time: 5, clouds: [{ ...cloud, share: 0.04, burst: 0.3 }] },
      CAM,
      VIEW,
    );
    const plain = tally();
    drawScene(plain.r.ctx, plain.r.art, { ...blank(), time: 5 }, CAM, VIEW);
    expect(cloudy.n.ellipse).toBe(plain.n.ellipse);
    expect(cloudy.n.stroke).toBe(plain.n.stroke);
    expect(cloudy.n.arc - plain.n.arc).toBe(CLOUD.puffs.count);
    expect(cloudy.r.drawn).toEqual(plain.r.drawn);
  });

  it('a thrown canister flies as its own look, not the Flashbang’s or the Molotov’s icon', () => {
    const r = recorder();
    const grenade = {
      item: 'canister' as const,
      seconds: 8,
      by: 's1',
      fromX: 420,
      fromY: 360,
      x: 900,
      y: 300,
      at: 0.8,
      lands: 1.4,
      burst: false,
    };
    let rects = 0;
    Object.assign(r.ctx, { roundRect: () => rects++ });
    drawScene(r.ctx, r.art, { ...blank(), time: 1.1, grenades: [grenade] }, CAM, VIEW);
    expect(rects).toBe(1);
    expect(r.drawn).not.toContain('icon-molotov');
    expect(r.drawn).not.toContain(SCORCH_ART);
  });
});
