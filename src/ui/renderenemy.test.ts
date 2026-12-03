// Enemy deaths, plates, boss skills and skill marks on the canvas (renderenemy.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, startHorde } from '../core/game.ts';
import { type EnemyKind } from '../core/data.ts';
import type { Enemy, HordeState } from '../core/hordetypes.ts';
import { enemy, horror } from '../core/testing.ts';
import { ANIM, Animator, PLATE_BURST, STILL } from './anim.ts';
import { CUTS, DEATH, deathOf, type Cut, type Death } from './death.ts';
import { BOSS_LOOK, limbPose, crackLook, enemyArtOf } from './renderenemy.ts';
import { BURN } from './rendereffects.ts';
import { type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { ART_PX, BASE_ART, ENEMY_ART, PLATED_ART, PLATE_DEBRIS_ART } from './sprites.ts';
import { recorder, CAM, VIEW, blank, stubCanvas } from './rendertesting.ts';

describe('death animations (ID-110)', () => {
  /** Sprite-sized canvases named by what was painted into them: a cut body, a cut-off piece or a flash. */
  function stubCuts() {
    stubCanvas();
    const Ground = globalThis.OffscreenCanvas as unknown as new (
      w: number,
      h: number,
    ) => { id: string; width: number; getContext(): Record<string, unknown> };
    vi.stubGlobal(
      'OffscreenCanvas',
      class extends Ground {
        override getContext() {
          if (this.width !== ART_PX) return super.getContext();
          const noop = () => {};
          const name = (op: string) =>
            (this.id =
              op === 'destination-out'
                ? 'cut-body'
                : op === 'destination-in'
                  ? 'cut-piece'
                  : 'white');
          return {
            drawImage: noop,
            fillRect: noop,
            beginPath: noop,
            lineTo: noop,
            closePath: noop,
            fill: noop,
            fillStyle: '',
            set globalCompositeOperation(op: string) {
              name(op);
            },
          };
        }
      },
    );
  }
  afterEach(() => vi.unstubAllGlobals());

  const SEED = 4242;
  /** The first enemy id of `kind` the seed gives `death`. */
  const idFor = (death: Death, kind: EnemyKind = 'shambler'): number => {
    for (let id = 0; ; id++) if (deathOf(SEED, { id, kind }) === death) return id;
  };

  /** What is drawn `since` s after enemy `id` died (alive at 2, gone at 2.1). */
  function died(
    id: number,
    since: number,
    opts: { kind?: EnemyKind; reduced?: boolean; won?: number } = {},
  ) {
    const anim = new Animator();
    anim.reduced = opts.reduced ?? false;
    const base = blank();
    const e = enemy(base as HordeState, { id, kind: opts.kind ?? 'shambler', x: 900, y: 60 });
    const at = (time: number, enemies: Enemy[]) => ({ ...base, seed: SEED, time, enemies });
    if (opts.won !== undefined) {
      // The kill that ends the fight: its clock stops; `won` real seconds pass after.
      drawScene(recorder().ctx, recorder().art, at(2, [e]), CAM, VIEW, null, null, null, anim);
      const r = recorder();
      const over = { ...at(2.1, []), outcome: 'won' as const, ended: opts.won };
      drawScene(r.ctx, r.art, over, CAM, VIEW, null, null, null, anim);
      return r.drawn as string[];
    }
    drawScene(recorder().ctx, recorder().art, at(2, [e]), CAM, VIEW, null, null, null, anim);
    const r = recorder();
    // Later frames only need the animator to see the kill, not the killing blow's flash.
    if (since > 0) anim.observe(at(2.1, []));
    else drawScene(r.ctx, r.art, at(2.1, []), CAM, VIEW, null, null, null, anim);
    if (since > 0) {
      const later = recorder();
      drawScene(later.ctx, later.art, at(2.1 + since, []), CAM, VIEW, null, null, null, anim);
      return later.drawn as string[];
    }
    return r.drawn as string[];
  }

  it('bursts the head: the body cut, a stump at the neck and the spray, never the whole sprite', () => {
    stubCuts();
    const drawn = died(idFor('head'), 0.05);
    expect(drawn).toContain('cut-body');
    expect(drawn).toContain(DEATH.art.stump);
    expect(drawn).toContain(DEATH.art.spray);
    expect(drawn).not.toContain('cut-piece');
    expect(drawn.filter((d) => d.startsWith('shambler-'))).toEqual([]);
    expect(died(idFor('head'), DEATH.head.spray + 0.05)).not.toContain(DEATH.art.breakup);
  });

  it('throws off a limb: the body cut, its stump, and the limb drawn on its own', () => {
    stubCuts();
    const drawn = died(idFor('limb'), 0.2);
    expect(drawn).toEqual(expect.arrayContaining(['cut-body', 'cut-piece', DEATH.art.stump]));
    expect(drawn).not.toContain(DEATH.art.spray);
  });

  it('falls whole, backward or face down, with no gore', () => {
    stubCuts();
    for (const d of ['back', 'face'] as const) {
      const drawn = died(idFor(d), 0.2);
      expect(drawn, d).toContain(ENEMY_ART.shambler.walk[1]);
      expect(
        drawn.filter((x) => x.startsWith('cut-') || x.startsWith('gore-')),
        d,
      ).toEqual([]);
    }
  });

  it('with Reduce motion, keeps one plain death: no limbs, spray or cut', () => {
    stubCuts();
    for (const d of ['head', 'limb'] as const) {
      const drawn = died(idFor(d), 0.05, { reduced: true });
      expect(drawn, d).toContain(ENEMY_ART.shambler.walk[1]);
      expect(
        drawn.filter((x) => x.startsWith('cut-') || x.startsWith('gore-')),
        d,
      ).toEqual([]);
    }
  });

  it('gives the boss its heavy fall, raising dust as it lands', () => {
    stubCuts();
    const lands = DEATH.time.boss - DEATH.fade + 0.05;
    const drawn = died(1, lands, { kind: 'horror' });
    expect(drawn).toContain(ENEMY_ART.horror.walk[1]);
    expect(drawn).toContain(DEATH.art.dust);
    expect(died(1, 0.2, { kind: 'horror' })).not.toContain(DEATH.art.dust);
  });

  it("lets the fight's last kill finish dying after the win, then is gone", () => {
    stubCuts();
    const lands = DEATH.time.boss - DEATH.fade + 0.05;
    const boss = died(1, 0, { kind: 'horror', won: lands });
    expect(boss).toContain(ENEMY_ART.horror.walk[1]);
    expect(boss).toContain(DEATH.art.dust);
    expect(died(1, 0, { kind: 'horror', won: ANIM.fall.time })).not.toContain(
      ENEMY_ART.horror.walk[1],
    );
  });

  it('gives the thrown limb its own bloody end', () => {
    stubCuts();
    const drawn = died(idFor('limb'), 0.2);
    expect(drawn.filter((x) => x === DEATH.art.stump)).toHaveLength(2);
  });

  it('draws the last kill on the very frame the fight ends, flash and all', () => {
    stubCuts();
    const drawn = died(idFor('back'), 0, { won: 0 });
    expect(drawn).toContain(ENEMY_ART.shambler.walk[1]);
    expect(drawn).toContain('white');
  });

  it("falls back to a plain fall where the browser can't cut the sprite", () => {
    stubCanvas();
    vi.stubGlobal('OffscreenCanvas', undefined);
    const drawn = died(idFor('head'), ANIM.flinch.flash + 0.05);
    expect(drawn).toContain(ENEMY_ART.shambler.walk[1]);
    expect(drawn.filter((x) => x.startsWith('gore-'))).toEqual([]);
  });

  it('keeps a burning body burning through every death', () => {
    stubCuts();
    for (const d of ['back', 'face', 'limb', 'head'] as const) {
      const anim = new Animator();
      const base = blank();
      const e = enemy(base as HordeState, { id: idFor(d), x: 900, y: 60, burnUntil: 9 });
      const at = (time: number, enemies: Enemy[]) => ({ ...base, seed: SEED, time, enemies });
      drawScene(recorder().ctx, recorder().art, at(2, [e]), CAM, VIEW, null, null, null, anim);
      anim.observe(at(2.1, []));
      const r = recorder();
      const fills: unknown[] = [];
      const ctx = r.ctx as unknown as { fill: () => void; fillStyle: unknown };
      ctx.fill = () => fills.push(ctx.fillStyle);
      drawScene(r.ctx, r.art, at(2.4, []), CAM, VIEW, null, null, null, anim);
      expect(fills, d).toContain(BURN.layers[1][0]);
    }
  });

  it('swaps the cut canvases for loaded images once they are ready', async () => {
    stubCuts();
    const Cuts = globalThis.OffscreenCanvas as unknown as new (w: number, h: number) => object;
    vi.stubGlobal(
      'OffscreenCanvas',
      class extends Cuts {
        convertToBlob = () => Promise.resolve(new Blob());
      },
    );
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          this.result = 'data:image/png;base64,AA==';
          setTimeout(() => this.onload?.());
        }
      },
    );
    vi.stubGlobal(
      'Image',
      class {
        id = 'loaded';
        width = ART_PX;
        height = ART_PX;
        onload: (() => void) | null = null;
        set src(_: string) {
          setTimeout(() => this.onload?.());
        }
      },
    );
    const anim = new Animator();
    const base = blank();
    const e = enemy(base as HordeState, { id: idFor('limb'), x: 900, y: 60 });
    const at = (time: number, enemies: Enemy[]) => ({ ...base, seed: SEED, time, enemies });
    const art = recorder().art;
    const draw = (time: number) => {
      const r = recorder();
      drawScene(r.ctx, art, at(time, []), CAM, VIEW, null, null, null, anim);
      return r.drawn as string[];
    };
    drawScene(recorder().ctx, art, at(2, [e]), CAM, VIEW, null, null, null, anim);
    anim.observe(at(2.1, []));
    expect(draw(2.2)).toEqual(expect.arrayContaining(['cut-body', 'cut-piece']));
    // Blob, FileReader and Image each settle a tick apart; poll, as a busy runner can take
    // longer than a fixed wait (it flaked on CI at 10 ms).
    await vi.waitFor(() => expect(draw(2.25).filter((x) => x === 'loaded')).toHaveLength(2));
    const later = draw(2.25);
    expect(later.filter((x) => x.startsWith('cut-'))).toEqual([]);
  });

  it('spins a thrown limb about its own middle, out from its side, to rest by the feet', () => {
    const img = { width: 200, height: 192 } as unknown as HTMLImageElement;
    const body = { ...STILL, alpha: 0.6, flash: 0.3 };
    // Where the limb's middle is drawn: the pose's move plus its turn of the middle.
    const middle = (cut: Cut, k: number, big: number, since: number) => {
      const xs = cut.poly.map((p) => p[0]);
      const ys = cut.poly.map((p) => p[1]);
      const cx = ((Math.min(...xs) + Math.max(...xs)) / 2 - img.width / 2) * k;
      const cy = ((Math.min(...ys) + Math.max(...ys)) / 2 - img.height) * k;
      const p = limbPose(cut, img, k, big, since, body);
      return {
        x: p.dx + cx * Math.cos(p.rot) - cy * Math.sin(p.rot),
        y: -p.lift + cx * Math.sin(p.rot) + cy * Math.cos(p.rot),
        cx,
        cy,
        p,
      };
    };
    for (const [cut, side] of [
      [CUTS.shambler!.limb, -1],
      [CUTS.runner!.limb, 1],
    ] as const) {
      for (const big of [1, 1.5]) {
        const k = 0.2 * big;
        const start = middle(cut, k, big, 0);
        expect(start.x).toBeCloseTo(start.cx, 9);
        expect(start.y).toBeCloseTo(start.cy, 9);
        const landed = middle(cut, k, big, DEATH.limb.fly);
        expect(landed.x).toBeCloseTo(start.cx + side * DEATH.limb.throw, 9);
        // It lies on the ground, just over the feet.
        expect(landed.y).toBeLessThan(0);
        expect(landed.y).toBeGreaterThan(start.cy);
        expect(landed.p).toMatchObject({ sx: big, sy: big, alpha: 0.6, flash: 0.3 });
      }
    }
  });

  it('is gone once its death is over', () => {
    stubCuts();
    const drawn = died(idFor('limb'), ANIM.fall.time);
    expect(drawn.filter((x) => x.startsWith('cut-') || x.startsWith('shambler-'))).toEqual([]);
  });
});

describe('Armour Plates (ID-211)', () => {
  const plateBoss = (platesOff: boolean, kind: EnemyKind = 'horror', time = 2): HordeState => {
    const s = blank() as unknown as HordeState;
    const elite = kind === 'horror' ? {} : { elite: true as const };
    const e = horror(s, ['plates', 'roar'], { kind, x: 900, y: 300, ...elite });
    e.horror!.platesOff = platesOff;
    return { ...s, time };
  };

  it('draws each plated kind in its plated look while they hold, and broken after', () => {
    for (const kind of ['horror', 'swollen', 'brute'] as const) {
      const on = recorder();
      drawScene(on.ctx, on.art, plateBoss(false, kind), CAM, VIEW);
      expect(on.drawn, kind).toContain(PLATED_ART[kind]!.plated.walk[1]);
      expect(on.drawn, kind).not.toContain(ENEMY_ART[kind].walk[1]);
      const off = recorder();
      drawScene(off.ctx, off.art, plateBoss(true, kind), CAM, VIEW);
      expect(off.drawn, kind).toContain(PLATED_ART[kind]!.broken.walk[1]);
      expect(off.drawn, kind).not.toContain(PLATED_ART[kind]!.plated.walk[1]);
    }
  });

  it('keeps the plain look for an enemy without plates, or a kind with no plated art', () => {
    const s = blank() as unknown as HordeState;
    const boss = horror(s, ['roar', 'slab']);
    expect(enemyArtOf(boss)).toBe(ENEMY_ART.horror);
    const shambler = enemy(s, { kind: 'shambler' });
    shambler.horror = { ...boss.horror!, skills: ['plates'] };
    expect(enemyArtOf(shambler)).toBe(ENEMY_ART.shambler);
    expect(enemyArtOf(enemy(s, { kind: 'brute' }))).toBe(ENEMY_ART.brute);
  });

  it('bursts the plate pieces on the ground where they broke, then they are gone', () => {
    const anim = new Animator();
    drawScene(recorder().ctx, recorder().art, plateBoss(false), CAM, VIEW, null, null, null, anim);
    const at = recorder();
    drawScene(at.ctx, at.art, plateBoss(true, 'horror', 2.1), CAM, VIEW, null, null, null, anim);
    expect(at.drawn).toContain(PLATE_DEBRIS_ART);
    // Under the sprites: the pieces lie on the ground, the boss stands over them.
    expect(at.drawn.indexOf(PLATE_DEBRIS_ART)).toBeLessThan(
      at.drawn.indexOf(PLATED_ART.horror!.broken.walk[1]),
    );
    const gone = recorder();
    const late = plateBoss(true, 'horror', 2.1 + PLATE_BURST.time);
    drawScene(gone.ctx, gone.art, late, CAM, VIEW, null, null, null, anim);
    expect(gone.drawn).not.toContain(PLATE_DEBRIS_ART);
  });

  it('grows the burst out fast, holds it, then fades it; Reduce motion lies it down at once', () => {
    const c = { at: 5, r: 40 };
    const full = 40 * PLATE_BURST.size;
    expect(crackLook(4.99, c, false)).toBeNull();
    expect(crackLook(5, c, false)).toEqual({ r: full * PLATE_BURST.from, alpha: 1 });
    expect(crackLook(5, c, true)).toEqual({ r: full, alpha: 1 });
    expect(crackLook(5 + PLATE_BURST.spread, c, false)!.r).toBeCloseTo(full, 9);
    const fading = crackLook(5 + PLATE_BURST.time - PLATE_BURST.fade / 2, c, false)!;
    expect(fading.r).toBeCloseTo(full, 9);
    expect(fading.alpha).toBeCloseTo(0.5, 9);
    expect(crackLook(5 + PLATE_BURST.time + 1e-9, c, false)).toBeNull();
    expect(crackLook(Number.NaN, c, false)).toBeNull();
  });

  it('dies in the look it had: a broken boss falls broken', () => {
    // Its death flash paints into a canvas.
    stubCanvas();
    const anim = new Animator();
    const alive = plateBoss(true);
    drawScene(recorder().ctx, recorder().art, alive, CAM, VIEW, null, null, null, anim);
    anim.observe({ ...alive, time: 2.1, enemies: [] });
    const r = recorder();
    const dead = { ...alive, time: 2.3, enemies: [] };
    drawScene(r.ctx, r.art, dead, CAM, VIEW, null, null, null, anim);
    expect(r.drawn).toContain(PLATED_ART.horror!.broken.walk[1]);
    expect(r.drawn).not.toContain(ENEMY_ART.horror.walk[1]);
  });
});

// ID-222: Hell's skills on the canvas (code-drawn: no new art).
describe('Hell boss skills (ID-222)', () => {
  /** A scene with a Hell boss and one survivor, `extra` laid on top. */
  function hell(extra: Partial<Scene> = {}): Scene {
    const s = blank() as unknown as HordeState;
    const boss = horror(s, ['enrage', 'shield', 'poison'], { x: 900, y: 300 }, { nextAt: 50 });
    boss.horror!.enraged = true;
    boss.horror!.shieldOn = true;
    const near = enemy(s, { x: 800, y: 300 });
    near.shielded = true;
    s.defenders = [{ ...game0().defenders[0]!, x: 300, y: 300 }];
    return { ...(s as unknown as Scene), ...extra };
  }
  const game0 = (): HordeState => {
    const g = newGame();
    return startHorde(g, 1, g.roster[0]!.id, 0, 0);
  };

  it('draws a Poison pool flat on the ground with the tar art under it, fading in', () => {
    const r = recorder();
    drawScene(
      r.ctx,
      r.art,
      hell({ pools: [{ x: 300, y: 300, at: 0, until: 6 }], time: 3 }),
      CAM,
      VIEW,
    );
    expect(r.drawn).toContain(BASE_ART.slick);
    const none = recorder();
    drawScene(none.ctx, none.art, hell({ time: 3 }), CAM, VIEW);
    expect(none.drawn).not.toContain(BASE_ART.slick);
    // Expired: nothing is drawn.
    const gone = recorder();
    drawScene(
      gone.ctx,
      gone.art,
      hell({ pools: [{ x: 300, y: 300, at: 0, until: 6 }], time: 6.5 }),
      CAM,
      VIEW,
    );
    expect(gone.drawn).not.toContain(BASE_ART.slick);
  });

  it('paints an enraged, shielding boss, a glob in flight and the next pool’s mark without error', () => {
    const r = recorder();
    const s = hell({
      globs: [{ fromX: 900, fromY: 300, x: 300, y: 300, at: 0, lands: 0.6 }],
      time: 0.3,
    });
    s.enemies[0]!.horror!.next.poison = 1;
    s.enemies[0]!.horror!.longer = { poison: 2 };
    expect(() => drawScene(r.ctx, r.art, s, CAM, VIEW)).not.toThrow();
    expect(r.drawn).toContain(ENEMY_ART.horror.walk[1]);
  });
});

// ID-245: Cauterise's scorch rings and Adrenaline's glow (code-drawn: no new art).
describe('Cauterise and Adrenaline on the canvas (ID-245)', () => {
  /** A recorder that also notes each stroke's colour, dash and alpha, and each fill's colour and blend. */
  function marks() {
    const r = recorder();
    const c = r.ctx as unknown as Record<string, unknown> & { globalAlpha: number };
    let dash: number[] = [];
    const strokes: { style: unknown; dash: number[]; alpha: number }[] = [];
    const fills: { style: unknown; op: unknown; alpha: number }[] = [];
    c.setLineDash = (d: number[]) => {
      dash = d;
    };
    c.stroke = () => strokes.push({ style: c.strokeStyle, dash, alpha: c.globalAlpha });
    c.fill = () =>
      fills.push({ style: c.fillStyle, op: c.globalCompositeOperation, alpha: c.globalAlpha });
    return { r, strokes, fills };
  }
  const base = (): HordeState => {
    const g = newGame();
    return startHorde(g, 1, g.roster[0]!.id, 0, 0);
  };
  const scene = (extra: Partial<Scene> = {}): Scene => ({ ...blank(), time: 5, ...extra });

  it('a crowd of scorched enemies gets one dashed stroke in all; a boss gets its own; none unscorched', () => {
    const crowd = scene();
    const s = crowd as unknown as HordeState;
    for (let i = 0; i < 20; i++)
      enemy(s, { x: 700 + 30 * (i % 5), y: 200 + 40 * Math.floor(i / 5), scorchUntil: 9 });
    const m = marks();
    drawScene(m.r.ctx, m.r.art, crowd, CAM, VIEW);
    const rings = m.strokes.filter((k) => k.style === BOSS_LOOK.scorchRing);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.dash.length).toBeGreaterThan(0);
    expect(rings[0]!.alpha).toBeCloseTo(0.6, 9);
    // Expired: no ring at all.
    const over = marks();
    drawScene(over.r.ctx, over.r.art, { ...crowd, time: 9.5 }, CAM, VIEW);
    expect(over.strokes.filter((k) => k.style === BOSS_LOOK.scorchRing)).toHaveLength(0);
    // A scorched boss keeps its solid orange ring and fill, and adds no dashed one.
    const bossScene = scene();
    const b = horror(
      bossScene as unknown as HordeState,
      ['roar'],
      { x: 800, y: 300 },
      { nextAt: 50 },
    );
    b.scorchUntil = 9;
    const bm = marks();
    drawScene(bm.r.ctx, bm.r.art, bossScene, CAM, VIEW);
    expect(bm.strokes.filter((k) => k.style === BOSS_LOOK.scorchRing)).toHaveLength(0);
    expect(bm.strokes.some((k) => k.style === BOSS_LOOK.scorch && k.dash.length === 0)).toBe(true);
  });

  /** A scene with a gunner on the ground and a boost `rush`, at fight time 5. */
  const boosted = (rush: HordeState['rush'], extra: Partial<Scene> = {}): Scene => {
    const d = { ...base().defenders[0]!, x: 300, y: 300, walking: true };
    return scene({ defenders: [d], rush, ...extra });
  };
  const glow = (m: ReturnType<typeof marks>) =>
    m.fills.filter(
      (f) => f.op === 'lighter' && (f.style === BOSS_LOOK.rush || f.style === BOSS_LOOK.rushHeavy),
    );
  const lines = (m: ReturnType<typeof marks>) =>
    m.strokes.filter((k) => k.style === BOSS_LOOK.rush || k.style === BOSS_LOOK.rushHeavy);

  it('a boosted survivor glows amber, a heavy boost red-orange, with speed lines at the gun', () => {
    const light = marks();
    drawScene(light.r.ctx, light.r.art, boosted({ at: 4, by: 'a', until: 7 }), CAM, VIEW);
    expect(glow(light).map((f) => f.style)).toEqual([BOSS_LOOK.rush]);
    expect(lines(light).map((k) => k.style)).toEqual([BOSS_LOOK.rush]);
    const heavy = marks();
    drawScene(
      heavy.r.ctx,
      heavy.r.art,
      boosted({ at: 4, by: 'a', heavy: true, until: 7, heavyUntil: 7 }),
      CAM,
      VIEW,
    );
    expect(glow(heavy).map((f) => f.style)).toEqual([BOSS_LOOK.rushHeavy]);
    expect(lines(heavy).map((k) => k.style)).toEqual([BOSS_LOOK.rushHeavy]);
  });

  it('fades over the last 0.5 s, and is gone when the boost is; none without one', () => {
    const at = (time: number) => {
      const m = marks();
      drawScene(m.r.ctx, m.r.art, boosted({ at: 4, by: 'a', until: 7 }, { time }), CAM, VIEW);
      return glow(m);
    };
    const full = at(5)[0]!.alpha;
    const fading = at(6.75)[0]!.alpha;
    expect(fading).toBeLessThan(full * 0.6);
    expect(fading).toBeGreaterThan(0);
    expect(at(7)).toHaveLength(0);
    const none = marks();
    drawScene(none.r.ctx, none.r.art, boosted(undefined), CAM, VIEW);
    expect(glow(none)).toHaveLength(0);
    expect(lines(none)).toHaveLength(0);
  });

  it('a light refresh during a heavy boost does not fade the glow: alpha 1 when the heavy window is 0.25 s from its end', () => {
    const m = marks();
    drawScene(
      m.r.ctx,
      m.r.art,
      boosted({ at: 4, by: 'a', heavy: true, until: 9, heavyUntil: 7 }, { time: 6.75 }),
      CAM,
      VIEW,
    );
    const [g] = glow(m);
    expect(g!.style).toBe(BOSS_LOOK.rushHeavy);
    // Pulse is 0.3 ± 0.1, at full alpha: well above what a 0.25 s fade would leave.
    expect(g!.alpha).toBeGreaterThanOrEqual(0.2);
  });

  it('is steady with Reduce motion: the same alpha at any time', () => {
    const alpha = (time: number) => {
      const m = marks();
      const anim = new Animator();
      anim.reduced = true;
      drawScene(
        m.r.ctx,
        m.r.art,
        boosted({ at: 0, by: 'a', until: 99 }, { time }),
        CAM,
        VIEW,
        null,
        null,
        null,
        anim,
      );
      return glow(m)[0]!.alpha;
    };
    expect(alpha(5.3)).toBe(alpha(11.9));
  });

  it('a survivor pulled back in a swap never glows', () => {
    const d = { ...base().defenders[0]!, x: 300, y: 300 };
    const m = marks();
    drawScene(
      m.r.ctx,
      m.r.art,
      scene({ leaving: [d], rush: { at: 4, by: 'a', until: 7 } }),
      CAM,
      VIEW,
    );
    expect(glow(m)).toHaveLength(0);
  });
});
