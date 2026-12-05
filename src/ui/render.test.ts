// drawScene with art, the backdrop layer, the build scene, sprite animation and the field’s edges (render.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTurret, newBase, type Base } from '../core/base.ts';
import { newGame, startHorde, type GameState } from '../core/game.ts';
import { layoutOf, tick } from '../core/horde.ts';
import type { Defender, Layer, Post } from '../core/hordetypes.ts';
import { WALL_GUN } from '../core/hordeshots.ts';
import {
  CAMP,
  CARD,
  ENEMIES,
  FIELD,
  SKILL_FLASH,
  SKILLS,
  SPEWER,
  STEP,
  THROW_FALL,
  TURRET,
  WEAPONS,
  SEGMENT_HEIGHT,
  SEGMENTS,
  WALL,
  type EnemyKind,
  stockOf,
} from '../core/data.ts';
import type { Tier } from '../core/base.ts';
import type { Bullet, Enemy, HordeState, Spit } from '../core/hordetypes.ts';
import { throwArea, wallFront } from '../core/skills.ts';
import { enemy } from '../core/testing.ts';
import { ANIM, Animator } from './anim.ts';
import {
  FIGHT_FRAME,
  frameCamera,
  HEIGHT_SCALE,
  HUD_SPACE,
  project,
  TILT,
  WALL_HIT,
  wallHeight,
  type Camera,
} from './projection.ts';
import { GROUND_TILE, SURROUND_BLOCK } from './ground.ts';
import { BLAST, FIREBALL } from './explosion.ts';
import { SPIT } from './spit.ts';
import { BOMB, bombAt } from './bomb.ts';
import {
  thrownFall,
  FIREBALL_WIDTH,
  bulletShape,
  tracerColour,
  GRENADE,
  grenadeAt,
} from './rendershots.ts';
import {
  BURN,
  MOLOTOV_FIRE,
  molotovFade,
  molotovHeat,
  molotovLook,
  STARS,
  SHOCK,
} from './rendereffects.ts';
import { COLOR, DUSK, EDGE_LIP, type BuildOverlay, type Scene } from './renderbase.ts';
import { drawScene, forgetBackdrop, offFrame } from './render.ts';
import {
  forgetWallAim,
  turnToward,
  wallGunAim,
  wallGunTip,
  WALL_GUN_AIM,
  WALL_GUN_ART_CUT,
} from './renderwall.ts';
import { ghostsOf, NEEDS_WALL, plotsOf } from './buildscene.ts';
import {
  ART_PX,
  ENEMY_ART,
  LOOKS,
  SCORCH_ART,
  BOMB_ART,
  lookOf,
  TIER_ART,
  type ArtId,
} from './sprites.ts';
import { recorder, CAM, VIEW, blank, withSegment, stubCanvas } from './rendertesting.ts';

describe('the backdrop on its own canvas (ID-087)', () => {
  beforeEach(() => {
    stubCanvas();
    forgetBackdrop();
  });
  afterEach(() => vi.unstubAllGlobals());

  /** A scene and an under context, each recording what it drew and cleared. */
  const pair = () => {
    const scene = recorder();
    const under = recorder();
    const cleared: number[][] = [];
    Object.assign(scene.ctx, { clearRect: (...a: number[]) => cleared.push(a) });
    Object.assign(under.ctx, { clearRect: () => {} });
    return { scene, under, cleared };
  };

  it('paints the ground and surround under the scene, which is cleared see-through', () => {
    const { scene, under, cleared } = pair();
    drawScene(
      scene.ctx,
      scene.art,
      blank(),
      CAM,
      VIEW,
      null,
      null,
      null,
      null,
      null,
      null,
      under.ctx,
    );
    expect(under.drawn).toEqual(['ground-canvas']);
    expect(under.textured).toEqual(['surround-canvas']);
    expect(scene.drawn).toEqual([]);
    expect(scene.textured).toEqual([]);
    expect(cleared).toEqual([[0, 0, VIEW.w, VIEW.h]]);
  });

  it('repaints the steady fight backdrop only when the camera or view changes, or after forgetBackdrop', () => {
    const { scene, under } = pair();
    const draw = (cam = CAM, view = VIEW) =>
      drawScene(
        scene.ctx,
        scene.art,
        blank(),
        cam,
        view,
        null,
        null,
        null,
        null,
        null,
        null,
        under.ctx,
      );
    draw();
    draw();
    expect(under.drawn).toEqual(['ground-canvas']);
    draw({ ...CAM, x: 10 });
    expect(under.drawn).toHaveLength(2);
    draw({ ...CAM, x: 10 }, { w: 800, h: 600 });
    expect(under.drawn).toHaveLength(3);
    forgetBackdrop();
    draw({ ...CAM, x: 10 }, { w: 800, h: 600 });
    expect(under.drawn).toHaveLength(4);
  });

  it('repaints every frame while the camera eases in (a clip) or the camp shows', () => {
    const { scene, under } = pair();
    const s = blank();
    const camp = { fence: 'wood' as const, plots: plotsOf(newGame()) };
    for (let i = 0; i < 2; i++) {
      drawScene(scene.ctx, scene.art, s, CAM, VIEW, null, null, null, null, null, 100, under.ctx);
    }
    expect(under.drawn).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      drawScene(scene.ctx, scene.art, s, CAM, VIEW, null, null, null, null, camp, null, under.ctx);
    }
    expect(under.drawn).toHaveLength(4);
  });
});

describe('drawScene with art', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  const draw = (scene: Scene) => {
    const r = recorder();
    drawScene(r.ctx, r.art, scene, CAM, VIEW);
    return r;
  };

  it('draws the painted ground (field and yard) first and skips an unbuilt slot; a fight draws no camp (ID-065)', () => {
    const r = draw(blank());
    expect(r.textured).toEqual(['surround-canvas']);
    expect(r.drawn).toEqual(['ground-canvas']);
  });

  it('fills the whole view with the repeating ground before the field (ID-057)', () => {
    const r = recorder();
    const order: string[] = [];
    const fills: number[][] = [];
    const ctx = r.ctx as unknown as Record<string, unknown>;
    let matrix: number[] = [];
    // translate(e, f) then scale(a, d): all a texture's transform uses.
    vi.stubGlobal(
      'DOMMatrix',
      class {
        m = [1, 1, 0, 0];
        translate(e: number, f: number) {
          this.m = [this.m[0]!, this.m[1]!, e, f];
          return this;
        }
        scale(a: number, d: number) {
          this.m = [a, d, this.m[2]!, this.m[3]!];
          return this;
        }
      },
    );
    Object.assign(ctx, {
      createPattern: () => ({ setTransform: (t: { m: number[] }) => (matrix = t.m) }),
      fillRect: (...args: number[]) => {
        order.push('fill');
        fills.push(args);
      },
      drawImage: (img: { id: string }) => order.push(img.id),
    });
    drawScene(r.ctx, r.art, blank(), CAM, VIEW);
    // The sky, then the repeating block over the same whole view, then the fight's dusk
    // over it (ID-071), then the painted field.
    expect(order.slice(0, 4)).toEqual(['fill', 'fill', 'fill', 'ground-canvas']);
    expect(fills[1]).toEqual([0, 0, VIEW.w, VIEW.h]);
    // Fixed to the world: its origin is the field's top left, a block of tiles at their
    // own resolution per SURROUND_BLOCK tiles of ground.
    const origin = project({ x: 0, y: 0 }, CAM);
    const s = (SURROUND_BLOCK * GROUND_TILE * CAM.zoom) / (SURROUND_BLOCK * ART_PX);
    expect(matrix).toEqual([s, s * TILT, origin.sx, origin.sy]);
  });

  describe('the fight’s dusk (ID-071)', () => {
    type Step = { what: string; style?: unknown; alpha: number; rect?: number[] };
    /** The scene's draws in order: images by id, whole-view fills with their style and alpha. */
    function steps(scene: Scene, cam: Camera, build: BuildOverlay | null = null): Step[] {
      const r = recorder();
      const out: Step[] = [];
      const ctx = r.ctx as unknown as Record<string, unknown> & {
        fillStyle: unknown;
        globalAlpha: number;
      };
      Object.assign(ctx, {
        fillStyle: '',
        fillRect: (...rect: number[]) =>
          out.push({ what: 'fill', style: ctx.fillStyle, alpha: ctx.globalAlpha, rect }),
        drawImage: (img: { id: string }) => out.push({ what: img.id, alpha: ctx.globalAlpha }),
      });
      drawScene(r.ctx, r.art, scene, cam, VIEW, build);
      return out;
    }
    const dusks = (s: Step[]) => s.filter((x) => x.style === DUSK);
    const whole = [0, 0, VIEW.w, VIEW.h];

    it('is dark: well under half the ground’s light gets through', () => {
      const [r, g, b, a] = DUSK.match(/[\d.]+/g)!.map(Number);
      expect(Math.max(r!, g!, b!)).toBeLessThan(32);
      expect(a).toBeGreaterThanOrEqual(0.5);
      expect(a).toBeLessThan(0.8); // the ground's cracks and decals still show through
    });

    it('washes the surround and the field’s ground in a fight, under every sprite', () => {
      const game = newGame();
      const s = steps(startHorde(game, 1, game.roster[0]!.id, 0, 0), frameCamera(VIEW));
      const d = dusks(s);
      expect(d).toHaveLength(2);
      const cam = frameCamera(VIEW);
      const top = project({ x: 0, y: 0 }, cam).sy;
      const bottom = project({ x: 0, y: FIELD.height }, cam).sy;
      // The surround's over the whole view; the field's over its rows only (ID-081).
      expect(d[0]).toMatchObject({ alpha: 1, rect: whole });
      expect(d[1]).toMatchObject({ alpha: 1, rect: [0, top, VIEW.w, bottom - top] });
      const ground = s.findIndex((x) => x.what === 'ground-canvas');
      // One over the surround before the field's ground, one over the field right after it.
      expect(s.indexOf(d[0]!)).toBeLessThan(ground);
      expect(s.indexOf(d[1]!)).toBe(ground + 1);
      // Every sprite (wall, survivors, enemies) draws over it, at full brightness.
      const sprites = s.filter((x, i) => i > ground + 1 && x.what !== 'fill');
      expect(sprites.length).toBeGreaterThan(0);
      for (const x of sprites) expect(x.alpha).toBe(1);
      expect(s.slice(s.indexOf(d[1]!) + 1).some((x) => x.style === DUSK)).toBe(false);
    });

    it('stays out of the build scene', () => {
      const { layers, posts, turrets, traps } = layoutOf(newBase());
      const base = { ...blank(), layers, posts, turrets, traps };
      const s = steps(base, CAM, { selected: null, hover: null, ghosts: ghostsOf(newBase()) });
      expect(dusks(s)).toHaveLength(0);
    });
  });

  it('clips everything but the surround at the frame’s left edge, so the yard and huts never show (ID-064)', () => {
    const r = recorder();
    const calls: string[] = [];
    const rects: number[][] = [];
    const cam = frameCamera({ w: 1600, h: 900 });
    Object.assign(r.ctx, {
      rect: (...args: number[]) => rects.push(args),
      clip: () => calls.push('clip'),
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      drawImage: (img: { id: string }) => calls.push(img.id),
    });
    drawScene(r.ctx, r.art, blank(), cam, VIEW);
    // Saved and clipped before the field's ground, the huts after it; restored at the end.
    expect(calls.slice(0, 3)).toEqual(['save', 'clip', 'ground-canvas']);
    expect(calls.at(-1)).toBe('restore');
    const left = Math.round(project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx);
    expect(rects[0]).toEqual([left, 0, VIEW.w - left, VIEW.h]);
    // The huts stand left of the frame, so the clip hides them.
    expect(project({ x: CAMP.x, y: 0 }, cam).sx).toBeLessThan(left);
  });

  describe('enemies left of the frame (ID-064)', () => {
    const at = (id: number, x: number, y: number): Enemy => ({
      id,
      kind: 'shambler',
      x,
      y,
      hp: 20,
      maxHp: 20,
      nextAttackAt: 0,
      inCamp: false,
      stunnedUntil: 0,
      vx: 0,
      vy: 0,
      climbUntil: 0,
      climbed: false,
    });

    it('counts them per row, top to bottom; none inside the frame', () => {
      const row = (r: number) => (r + 0.5) * SEGMENT_HEIGHT;
      const enemies = [
        at(1, FIGHT_FRAME.left - 1, row(7)),
        at(2, CAMP.x, row(2)),
        at(3, 200, row(7)),
        at(4, FIGHT_FRAME.left, row(3)),
        at(5, 900, row(0)),
        // Off the field's depth: kept on its nearest row; a NaN spot is dropped.
        at(6, 100, -40),
        at(7, 100, FIELD.height + 40),
        at(8, 100, NaN),
      ];
      expect(offFrame(enemies)).toEqual([
        { row: 0, count: 1 },
        { row: 2, count: 1 },
        { row: 7, count: 2 },
        { row: 9, count: 1 },
      ]);
      expect(offFrame([])).toEqual([]);
    });

    it('marks each row at the frame’s left edge with its count, over everything', () => {
      const r = recorder();
      const texts: { text: string; x: number; y: number }[] = [];
      const order: string[] = [];
      const cam = frameCamera({ w: 1280, h: 720 });
      Object.assign(r.ctx, {
        restore: () => order.push('restore'),
        fillText: (text: string, x: number, y: number) => {
          order.push('text');
          texts.push({ text, x, y });
        },
      });
      const scene = {
        ...blank(),
        enemies: [
          at(1, 200, 4.5 * SEGMENT_HEIGHT),
          at(2, 150, 4.2 * SEGMENT_HEIGHT),
          at(3, 900, 50),
        ],
      };
      drawScene(r.ctx, r.art, scene, cam, VIEW);
      expect(texts).toHaveLength(1);
      expect(texts[0]!.text).toBe('2');
      const left = project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx;
      expect(texts[0]!.x).toBeGreaterThan(left);
      expect(texts[0]!.x).toBeLessThan(left + 40);
      expect(texts[0]!.y).toBeCloseTo(project({ x: 0, y: 4.5 * SEGMENT_HEIGHT }, cam).sy, 9);
      // Drawn after the clip is lifted, so the marker itself is never clipped.
      expect(order.indexOf('restore')).toBeLessThan(order.indexOf('text'));
    });
  });

  it("draws a whole wall in its tier's textures, with no cracks", () => {
    const r = draw(withSegment(blank(), { kind: 'wall', tier: 'metal', hp: 100, maxHp: 100 }));
    expect(r.textured).toEqual(expect.arrayContaining(['metal-top', 'metal-front']));
    expect(r.drawn).not.toContain('cracks');
  });

  it('shows damage as cracks, then puts the alpha back', () => {
    const scene = withSegment(blank(), { kind: 'wall', tier: 'wood', hp: 80, maxHp: 100 });
    // An enemy in front of the wall draws after it, and must draw opaque.
    const enemy = { id: 1, kind: 'shambler' as const, x: 600, y: 300 };
    const r = draw({
      ...scene,
      enemies: [
        {
          ...enemy,
          hp: 20,
          maxHp: 20,
          nextAttackAt: 0,
          inCamp: false,
          stunnedUntil: 0,
          vx: 0,
          vy: 0,
          climbUntil: 0,
          climbed: false,
        },
      ],
    });
    const i = r.drawn.indexOf('cracks');
    expect(r.drawn.indexOf('shambler-walk-b')).toBeGreaterThan(i);
    expect(i).toBeGreaterThanOrEqual(0);
    // Cracked (ID-072): faint over its top and front, then full alpha for the rest.
    const last = r.drawn.lastIndexOf('cracks');
    expect(last).toBe(i + 1);
    expect(r.alphas[i]).toBeLessThan(1);
    expect(r.alphas[last]).toBeLessThan(1);
    expect(r.alphas.slice(last + 1).every((a) => a === 1)).toBe(true);
  });

  it('a wall looks worse in stages: cracks, then edge chips, then a broken band (ID-072)', () => {
    const at = (hp: number) =>
      draw(withSegment(blank(), { kind: 'wall', tier: 'concrete', hp, maxHp: 300 })).drawn;
    const count = (d: ArtId[], id: ArtId) => d.filter((x) => x === id).length;
    const whole = at(300);
    expect(['cracks', 'wall-chips', 'wall-breach'].some((id) => whole.includes(id as ArtId))).toBe(
      false,
    );
    // Cracked: top and front, nothing more.
    const cracked = at(200);
    expect(count(cracked, 'cracks')).toBe(2);
    expect(cracked).not.toContain('wall-chips');
    // Chipped: a gouge on each long edge of the top.
    const chipped = at(100);
    expect(count(chipped, 'wall-chips')).toBe(2);
    expect(chipped).not.toContain('wall-breach');
    // Broken through: the band over the chips; then rubble alone at 0.
    const breaking = at(99);
    expect(breaking.indexOf('wall-breach')).toBeGreaterThan(breaking.lastIndexOf('wall-chips'));
    const broken = at(0);
    expect(broken).toContain('concrete-rubble');
    expect(broken).not.toContain('cracks');
  });

  it('a gate segment shows the same stages over its gate art (ID-072)', () => {
    const d = draw(withSegment(blank(), { kind: 'gate', tier: 'wood', hp: 10, maxHp: 150 })).drawn;
    expect(d.indexOf('wall-breach')).toBeGreaterThan(d.indexOf('wood-gate'));
  });

  /** A fight's fills by colour, with the alpha each was drawn at. */
  const fillsOf = (scene: Scene) => {
    const r = recorder();
    const fills: { style: string; alpha: number }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string; globalAlpha: number };
    Object.assign(r.ctx, {
      fillRect: () => fills.push({ style: ctx.fillStyle, alpha: ctx.globalAlpha }),
    });
    drawScene(r.ctx, r.art, scene, CAM, VIEW);
    return fills;
  };

  it('a wall segment’s HP bar shows in a fight only once it is hit, and not once broken (ID-072)', () => {
    const bars = (hp: number) =>
      fillsOf(withSegment(blank(), { kind: 'wall', tier: 'concrete', hp, maxHp: 300 })).filter(
        (f) => f.style === '#c43b3b',
      ).length;
    expect(bars(300)).toBe(0);
    expect(bars(299)).toBe(1);
    expect(bars(1)).toBe(1);
    expect(bars(0)).toBe(0);
    // An unbuilt slot has none either.
    expect(fillsOf(blank()).filter((f) => f.style === '#c43b3b')).toHaveLength(0);
  });

  it('a segment just hit flashes white, fading out, and then puts the alpha back (ID-072)', () => {
    const scene = (hitAt: number | undefined) => ({
      ...withSegment(blank(), { kind: 'wall', tier: 'concrete', hp: 250, maxHp: 300, hitAt }),
      time: 10,
    });
    const flashes = (hitAt: number | undefined) =>
      fillsOf(scene(hitAt)).filter((f) => f.style === '#ffb070');
    // Top and front, at full strength as it lands.
    const now = flashes(10);
    expect(now).toHaveLength(2);
    expect(now[0]!.alpha).toBeCloseTo(WALL_HIT.flash, 9);
    expect(flashes(10 - WALL_HIT.time / 2)[0]!.alpha).toBeCloseTo(WALL_HIT.flash / 2, 9);
    expect(flashes(10 - WALL_HIT.time)).toHaveLength(0);
    expect(flashes(undefined)).toHaveLength(0);
    // A broken segment (its last blow) is rubble, with no flash.
    const rubble = fillsOf({
      ...withSegment(blank(), { kind: 'wall', tier: 'concrete', hp: 0, maxHp: 300, hitAt: 10 }),
      time: 10,
    });
    expect(rubble.filter((f) => f.style === '#ffb070')).toHaveLength(0);
    const r = recorder();
    drawScene(r.ctx, r.art, scene(10), CAM, VIEW);
    expect(r.ctx.globalAlpha).toBe(1);
  });

  it('a segment just hit shakes sideways, then stops, its saves all restored (ID-072)', () => {
    const shakes = (hitAt: number | undefined) => {
      const r = recorder();
      const moves: number[][] = [];
      let depth = 0;
      Object.assign(r.ctx, {
        save: () => depth++,
        restore: () => depth--,
        translate: (x: number, y: number) => moves.push([x, y]),
      });
      const s = withSegment(blank(), {
        kind: 'wall',
        tier: 'concrete',
        hp: 250,
        maxHp: 300,
        hitAt,
      });
      drawScene(r.ctx, r.art, { ...s, time: 10 }, CAM, VIEW);
      expect(depth).toBe(0);
      return moves.filter(([x, y]) => y === 0 && x !== 0);
    };
    // Mid-shake: a sideways move within WALL_HIT.shake.
    const mid = shakes(10 - WALL_HIT.time / 12);
    expect(mid).toHaveLength(1);
    expect(Math.abs(mid[0]![0]!)).toBeLessThanOrEqual(WALL_HIT.shake);
    expect(shakes(10 - WALL_HIT.time)).toHaveLength(0);
    expect(shakes(undefined)).toHaveLength(0);
  });

  it('the build scene shows only its own bar for a damaged segment, not the fight’s too (ID-072)', () => {
    const r = recorder();
    const fills: string[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    Object.assign(r.ctx, { fillRect: () => fills.push(ctx.fillStyle) });
    const scene = withSegment(blank(), { kind: 'wall', tier: 'concrete', hp: 150, maxHp: 300 });
    const overlay = { selected: null, hover: null, ghosts: { slots: [], lines: [] } };
    drawScene(r.ctx, r.art, scene, CAM, VIEW, overlay);
    expect(fills.filter((f) => f === '#c43b3b')).toHaveLength(1);
  });

  it('draws every enemy kind’s art and a Spewer glob without a throw (ID-023)', () => {
    const kinds = Object.keys(ENEMIES) as EnemyKind[];
    const base = blank();
    const r = draw({
      ...base,
      time: 1,
      enemies: kinds.map((kind, i) => ({
        id: i,
        kind,
        x: 700 + i * 40,
        y: 300,
        hp: 10,
        maxHp: 10,
        nextAttackAt: 0,
        inCamp: false,
        stunnedUntil: 0,
        vx: 0,
        vy: 0,
        climbUntil: 0,
        climbed: false,
      })),
      spits: [{ fromX: 900, fromY: 300, x: 520, y: 300, at: 0.9 }],
    });
    // Each kind stands in its passing frame (no animator: nothing walks or strikes).
    for (const kind of kinds) {
      expect(
        r.drawn.filter((id) => id === ENEMY_ART[kind].walk[1]),
        kind,
      ).toHaveLength(1);
    }
  });

  it('rings the focused enemy only, on a dark edge, and outlines its HP bar (ID-160)', () => {
    const r = recorder();
    const strokes: unknown[] = [];
    const rects: unknown[] = [];
    const c = r.ctx as unknown as { strokeStyle: unknown } & Record<
      'stroke' | 'strokeRect',
      () => void
    >;
    c.stroke = () => strokes.push(c.strokeStyle);
    c.strokeRect = () => rects.push(c.strokeStyle);
    // blank() is a horde's state with the field emptied.
    const s = blank() as unknown as HordeState;
    enemy(s, { x: 700, y: 300 });
    const target = enemy(s, { x: 760, y: 300 });
    drawScene(r.ctx, r.art, { ...s, focusId: target.id }, CAM, VIEW);
    // One ring: its dark edge first, then the yellow over it.
    expect(strokes.filter((k) => k === COLOR.focus)).toHaveLength(1);
    const edge = strokes.indexOf(COLOR.focusEdge);
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(strokes[edge + 1]).toBe(COLOR.focus);
    expect(rects.filter((k) => k === COLOR.focus)).toHaveLength(1);
    strokes.length = 0;
    rects.length = 0;
    drawScene(r.ctx, r.art, { ...s, focusId: null }, CAM, VIEW);
    expect(strokes).not.toContain(COLOR.focus);
    expect(strokes).not.toContain(COLOR.focusEdge);
    expect(rects).not.toContain(COLOR.focus);
  });

  it('draws a burning enemy (ID-022) and a Frag Grenade in the air, then its blast (ID-077)', () => {
    const r = recorder();
    const strokes: unknown[] = [];
    const fills: unknown[] = [];
    const c = r.ctx as unknown as { strokeStyle: unknown; fillStyle: unknown } & Record<
      'stroke' | 'fill',
      () => void
    >;
    c.stroke = () => strokes.push(c.strokeStyle);
    c.fill = () => fills.push(c.fillStyle);
    const shambler = (id: number, burnUntil?: number): Enemy => ({
      id,
      kind: 'shambler',
      x: 700 + id * 60,
      y: 300,
      hp: 10,
      maxHp: 10,
      nextAttackAt: 0,
      inCamp: false,
      stunnedUntil: 0,
      vx: 0,
      vy: 0,
      climbUntil: 0,
      climbed: false,
      ...(burnUntil === undefined ? {} : { burnUntil }),
    });
    const scene = (time: number, burnUntil: number): Scene => ({
      ...blank(),
      time,
      enemies: [shambler(0, burnUntil)],
      grenades: [
        {
          // No such defender here: it flies from the feet at the throw (ID-119's fallback).
          by: 's1',
          fromX: 420,
          fromY: 360,
          x: 760,
          y: 320,
          at: 0.8,
          lands: 1.4,
          burst: time >= 1.4,
        },
      ],
    });
    // A fireball leaves its scorch (ID-107): one per explosion drawn.
    const blasts = () => r.drawn.filter((id) => id === SCORCH_ART).length;
    // In the air: the grenade's dark olive ball; no blast yet.
    drawScene(r.ctx, r.art, scene(1, 2), CAM, VIEW);
    expect(fills).toContain('#8a9a4a');
    expect(fills).toContain('#ff7a1a');
    expect(blasts()).toBe(0);
    // Landed: its explosion, no ball.
    fills.length = 0;
    drawScene(r.ctx, r.art, scene(1.5, 2), CAM, VIEW);
    expect(fills).not.toContain('#8a9a4a');
    expect(blasts()).toBe(1);
    // Later: the blast has faded, the burn is out.
    fills.length = 0;
    drawScene(r.ctx, r.art, scene(3, 2), CAM, VIEW);
    expect(fills).not.toContain('#8a9a4a');
    expect(fills).not.toContain('#ff7a1a');
    expect(blasts()).toBe(1);
  });

  it('a Frag Grenade flies from its thrower to where it lands, highest at the middle', () => {
    const g = { by: 's1', fromX: 400, fromY: 300, x: 800, y: 500, at: 1, lands: 2, burst: false };
    expect(grenadeAt(g, 1)).toEqual({ x: 400, y: 300, z: 0 });
    expect(grenadeAt(g, 1.5)).toEqual({ x: 600, y: 400, z: GRENADE.arc });
    expect(grenadeAt(g, 2)).toEqual({ x: 800, y: 500, z: 0 });
    expect(grenadeAt(g, 5)).toEqual({ x: 800, y: 500, z: 0 });
    // From the thrower's hand at the release (ID-119): ahead and up, still landing on time.
    const hand = { dx: 20, z: 40, at: 1.2 };
    expect(grenadeAt(g, 1, hand)).toEqual({ x: 420, y: 300, z: 40 });
    expect(grenadeAt(g, 1.2, hand)).toEqual({ x: 420, y: 300, z: 40 });
    const mid = grenadeAt(g, 1.6, hand);
    expect(mid.x).toBeCloseTo(610, 9);
    expect(mid.z).toBeCloseTo(20 + GRENADE.arc, 9);
    expect(grenadeAt(g, 2, hand)).toEqual({ x: 800, y: 500, z: 0 });
  });

  it("draws a broken gate as its tier's rubble only, in every tier", () => {
    for (const tier of Object.keys(TIER_ART) as Tier[]) {
      const r = draw(withSegment(blank(), { kind: 'gate', tier, hp: 0, maxHp: 100 }));
      expect(r.drawn).toContain(TIER_ART[tier].rubble);
      expect(r.textured).not.toContain(TIER_ART[tier].top);
      expect(r.drawn.some((id) => id.endsWith('-gate'))).toBe(false);
    }
  });

  /** Where each sprite was drawn, in order. */
  const placed = (scene: Scene, cam = CAM) => {
    const r = recorder();
    const at: { id: ArtId; x: number; y: number; w: number; h: number }[] = [];
    Object.assign(r.ctx, {
      drawImage: (img: { id: ArtId }, ...n: number[]) => {
        r.drawn.push(img.id);
        r.alphas.push(r.ctx.globalAlpha);
        const [x, y, w, h] = n.length === 8 ? n.slice(4) : n;
        at.push({ id: img.id, x: x!, y: y!, w: w!, h: h! });
      },
    });
    drawScene(r.ctx, r.art, scene, cam, VIEW);
    return { ...r, at };
  };

  describe('the Tier 4 cards (ID-264)', () => {
    const wall = withSegment(blank(), { kind: 'wall', tier: 'wood', hp: 100, maxHp: 100 });
    const count = (r: { drawn: ArtId[] }, id: ArtId) => r.drawn.filter((d) => d === id).length;

    it('the wall gun stands on its segment with its own sprite, and nothing is drawn without the card', () => {
      expect(placed(wall).drawn).not.toContain('wall-gun');
      const gun = placed({ ...wall, taken: ['wall-machine-gun'] });
      // Two source rectangles of the one image: the still pedestal and the turning gun (ID-271).
      expect(count(gun, 'wall-gun')).toBe(2);
      expect(gun.drawn).not.toContain('turret-lit');
      // Firing: its shot and bullet draw a flash from its own muzzle without a throw.
      const firing = {
        ...wall,
        taken: ['wall-machine-gun'],
        shots: [{ owner: 'turret:wall-gun', at: wall.time }],
        bullets: [
          {
            x: 540,
            y: 400,
            dx: 1,
            dy: 0,
            speed: 1800,
            damage: 1,
            owner: 'turret:wall-gun',
            fromX: 510,
            fromY: 400,
            aim: 100,
            left: 900,
            pierce: 0,
            hit: [],
            tracer: { colour: '#fff', length: 10, width: 1 },
          },
        ],
      } as unknown as Scene;
      expect(() => placed(firing)).not.toThrow();
    });

    it('the gun stands on the nearest built segment, not on rubble or a gap in the middle row', () => {
      const guns = (mutate: (rows: Layer['segments']) => Layer['segments']) => {
        const base = withSegment(blank(), { kind: 'wall', tier: 'wood', hp: 100, maxHp: 100 });
        const scene = {
          ...base,
          taken: ['wall-machine-gun'],
          layers: base.layers.map((l, i) => (i === 0 ? { ...l, segments: mutate(l.segments) } : l)),
        } as Scene;
        // The pedestal is the first of the sprite's two draws.
        return placed(scene)
          .at.filter((a) => a.id === 'wall-gun' && a.h > 0)
          .slice(0, 1);
      };
      const built = { kind: 'wall', tier: 'wood', hp: 100, maxHp: 100 } as const;
      // Only rows 0 and 9 built: the gun is drawn once, on row 0 (the nearer to the middle ties to the first).
      const edge = guns((rows) =>
        rows.map((s, i) => (i === 0 || i === 9 ? { ...s, ...built } : s)),
      );
      expect(edge).toHaveLength(1);
      // Only row 7 built: it moves down to it, below where the row-0 gun stood.
      const low = guns((rows) => rows.map((s, i) => (i === 7 ? { ...s, ...built } : s)));
      const top = guns((rows) => rows.map((s, i) => (i === 0 ? { ...s, ...built } : s)));
      expect(low).toHaveLength(1);
      expect(low[0]!.y).toBeGreaterThan(top[0]!.y);
      // The middle row built (rubble beside it): it stays at the middle.
      const mid = guns((rows) => rows.map((s, i) => (i === 5 ? { ...s, ...built } : s)));
      expect(mid[0]!.y).toBeGreaterThan(top[0]!.y);
      expect(mid[0]!.y).toBeLessThan(low[0]!.y);
    });

    describe('the wall gun aims where it shoots (ID-271)', () => {
      const round = (dx: number, dy: number, at = 0, owner = WALL_GUN): Bullet => {
        const len = Math.hypot(dx, dy);
        return {
          x: 500 + (dx / len) * at,
          y: 400 + (dy / len) * at,
          dx: dx / len,
          dy: dy / len,
          speed: 2000,
          damage: 1,
          owner,
          fromX: 500,
          fromY: 400,
          aim: 600,
          left: 1400,
          pierce: 0,
          hit: [],
          tracer: { colour: '#ffe9a0', length: 14 },
        };
      };
      const aimed = (time: number, ...bullets: Bullet[]) => wallGunAim({ time, bullets });
      beforeEach(() => forgetWallAim());

      it('points along its newest round, as the screen sees the line: down the field is down, up is up', () => {
        expect(aimed(1, round(1, 0))).toBeCloseTo(0, 9);
        forgetWallAim();
        const d = project({ x: 3, y: 4 }, { x: 0, y: 0, zoom: 1 });
        expect(aimed(1, round(3, 4))).toBeCloseTo(Math.atan2(d.sy, d.sx), 9);
        forgetWallAim();
        expect(aimed(1, round(3, -4))).toBeLessThan(0);
        // Another owner's round never steers it.
        forgetWallAim();
        expect(aimed(1, round(3, 4, 0, 'turret:1'))).toBe(0);
      });

      it('turns at a limited speed, not a snap, and arrives', () => {
        const up = round(1, -1);
        expect(aimed(1, round(1, 0))).toBe(0);
        const a = aimed(1 + 1 / 60, up);
        expect(a).toBeLessThan(0);
        expect(Math.abs(a)).toBeCloseTo(WALL_GUN_AIM.speed / 60, 9);
        // Calling again at the same time doesn't turn it further.
        expect(aimed(1 + 1 / 60, up)).toBe(a);
        let t = 1 + 1 / 60;
        let last = a;
        for (let i = 0; i < 2; i++) {
          t += 1 / 60;
          const next = aimed(t, up);
          expect(next).toBeLessThan(last);
          last = next;
        }
        const goal = Math.atan2(
          project({ x: 1, y: -1 }, { x: 0, y: 0, zoom: 1 }).sy,
          project({ x: 1, y: -1 }, { x: 0, y: 0, zoom: 1 }).sx,
        );
        expect(aimed(t + 1, up)).toBeCloseTo(goal, 9);
        expect(turnToward(0, 1, 0)).toBe(0);
        expect(turnToward(1, 0, 10)).toBe(0);
      });

      it('holds its last aim with no round in flight, and starts level in a new fight', () => {
        const goal = aimed(1, round(1, -1));
        const held = aimed(5, round(1, -1));
        expect(held).toBeCloseTo(goal, 9);
        expect(aimed(9)).toBe(held);
        // The fight's clock starts over: level again.
        expect(aimed(0.5)).toBe(0);
      });

      it('never turns past its arc, even for a target straight up, down or behind it', () => {
        expect(aimed(1, round(0, -1))).toBeCloseTo(-WALL_GUN_AIM.max, 9);
        forgetWallAim();
        expect(aimed(1, round(0, 1))).toBeCloseTo(WALL_GUN_AIM.max, 9);
        forgetWallAim();
        expect(aimed(1, round(-1, -0.2))).toBeCloseTo(-WALL_GUN_AIM.max, 9);
      });

      it("the barrel end follows the turn: higher aimed up, lower aimed down, and its tip is the art's at rest", () => {
        const up = wallGunTip(-WALL_GUN_AIM.max);
        const level = wallGunTip(0);
        const down = wallGunTip(WALL_GUN_AIM.max);
        expect(up.z).toBeGreaterThan(level.z);
        expect(level.z).toBeGreaterThan(down.z);
        // Turned steeply it reaches less far ahead than level.
        expect(up.dx).toBeLessThan(level.dx);
        expect(down.dx).toBeLessThan(level.dx);
        // At the art's own slope the tip is where the art has it: its tip px, off the sprite's centre.
        const { size, tip } = WALL_GUN_ART_CUT;
        const rest = wallGunTip(WALL_GUN_ART_CUT.rest);
        expect(rest.dx).toBeCloseTo(((tip.u - size.w / 2) * 46) / ART_PX, 9);
        expect(rest.z).toBeCloseTo(((size.h - tip.v) * 46) / ART_PX / HEIGHT_SCALE, 9);
      });

      it('a round leaves the barrel tip wherever it points, and joins its line at the aim', () => {
        const cam = { x: 0, y: 0, zoom: 1 };
        const base = withSegment(blank(), { kind: 'wall', tier: 'wood', hp: 100, maxHp: 100 });
        const scene = (time: number, bullets: Bullet[]): Scene =>
          ({ ...base, time, taken: ['wall-machine-gun'], bullets }) as Scene;
        const floor = wallHeight(100, 100);
        const first = round(1, -0.3, 0);
        forgetWallAim();
        const s0 = bulletShape(scene(1, [first]), first, cam);
        const tip = wallGunTip(wallGunAim(scene(1, [first])));
        // The gun stands on row 0 (y = half a segment), not on the row its rounds start from (400).
        const row = 0.5 * SEGMENT_HEIGHT;
        const at = project({ x: 500 + tip.dx, y: row, z: floor + tip.z }, cam);
        expect(s0.head.sx).toBeCloseTo(at.sx, 6);
        expect(s0.head.sy).toBeCloseTo(at.sy, 6);
        expect(s0.inBarrel).toBe(false);
        // At the aim it is on its true line; a round still behind the muzzle isn't drawn.
        const landed = round(1, -0.3, 600);
        expect(bulletShape(scene(1, [landed]), landed, cam).head.sx).toBeCloseTo(
          project({ x: landed.x, y: landed.y }, cam).sx,
          6,
        );
        const behind = round(1, -0.3, -70);
        expect(bulletShape(scene(1, [behind]), behind, cam).inBarrel).toBe(true);
        // Other guns' rounds are never held back.
        const squad = round(1, 0, 0, 'defender-1');
        expect(bulletShape(scene(1, [squad]), squad, cam).inBarrel).toBe(false);
      });

      it("its tracer is its own colour, apart from the squad's, the turret's and every warm or status colour", () => {
        const wallGun = round(1, 0);
        const squad = round(1, 0, 0, 'defender-1');
        expect(tracerColour(wallGun)).toBe(COLOR.wallGunTracer);
        expect(tracerColour(squad)).toBe('#ffe9a0');
        const rival = [
          TURRET.tracer.colour,
          ...Object.values(WEAPONS).map((w) => ('tracer' in w ? w.tracer.colour : '')),
          COLOR.popCrit,
          COLOR.popTopCrit,
          COLOR.flame,
          COLOR.acid,
          SHOCK.glow,
          COLOR.popWeak,
          COLOR.wallRepair,
        ].filter((c) => c !== '');
        expect(rival).not.toContain(COLOR.wallGunTracer);
        // At least 45 degrees of hue from the nearest of them.
        const hue = (hex: string): number => {
          const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
            number,
            number,
            number,
          ];
          const max = Math.max(r, g, b);
          const d = max - Math.min(r, g, b);
          if (d === 0) return 0;
          const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
          return (h * 60 + 360) % 360;
        };
        const gap = (a: number, b: number): number =>
          Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
        const own = hue(COLOR.wallGunTracer);
        const cool: string[] = [COLOR.popWeak, SHOCK.glow, COLOR.wallRepair];
        for (const c of rival.filter((c) => !cool.includes(c))) {
          expect(gap(own, hue(c)), c).toBeGreaterThan(45);
        }
        // The cool ones are no tracer: a damage number, a shock glow, a wall's repair pulse.
        for (const c of cool) expect(gap(own, hue(c)), c).toBeGreaterThan(20);
      });

      it('the split rows sit inside the 192 x 157 art: the gun over the pedestal, overlapping on the neck', async () => {
        const { readFileSync } = await import('node:fs');
        const png = readFileSync(new URL('../assets/art/wall-gun.png', import.meta.url));
        expect(png.readUInt32BE(16)).toBe(WALL_GUN_ART_CUT.size.w);
        expect(png.readUInt32BE(20)).toBe(WALL_GUN_ART_CUT.size.h);
        expect(WALL_GUN_ART_CUT.pedestal).toBeLessThan(WALL_GUN_ART_CUT.gun);
        expect(WALL_GUN_ART_CUT.gun).toBeLessThan(WALL_GUN_ART_CUT.size.h);
      });
    });

    it('the net lies faintly across the band all fight, flaring while a pulse fires (ID-283)', () => {
      const at = (age: number) =>
        placed({ ...wall, taken: ['shock-net'], nextNetAt: wall.time - age + CARD.net.every });
      const net = (r: { drawn: ArtId[]; alphas: number[] }) =>
        r.alphas.filter((_, i) => r.drawn[i] === 'shock-net');
      // Between pulses, and before the first one nets anyone (nextNetAt is the pick time).
      for (const r of [at(1), at(0.6), at(CARD.net.every + 30)]) {
        expect(net(r).length).toBeGreaterThan(1);
        expect(net(r).every((a) => a === 0.2)).toBe(true);
      }
      // No card, or no wall to put the band in front of: nothing.
      expect(count(placed({ ...wall, taken: ['shock-net'] }), 'shock-net')).toBe(0);
      expect(
        count(placed({ ...blank(), taken: ['shock-net'], nextNetAt: CARD.net.every }), 'shock-net'),
      ).toBe(0);
      const peak = Math.max(...net(at(0.25)));
      expect(peak).toBeGreaterThan(0.6);
      expect(peak).toBeLessThanOrEqual(0.65);
      // The flare starts and ends at the resting strength, with no jump.
      expect(Math.max(...net(at(0.02)))).toBeLessThan(0.3);
      expect(Math.min(...net(at(0.02)))).toBeGreaterThanOrEqual(0.2);
      expect(Math.max(...net(at(0.49)))).toBeLessThan(0.3);
    });

    it('the moat tiles its art along the wall face, every other tile mirrored, faint once gone', () => {
      const moat = (m: object, extra: Partial<Scene> = {}) =>
        placed({ ...wall, taken: ['tar-moat'], moat: m, ...extra } as Scene);
      expect(count(placed(wall), 'tar-moat')).toBe(0);
      for (const m of [
        {},
        { litAt: wall.time },
        { litAt: wall.time - 9, refillAt: wall.time + 5 },
      ]) {
        // The plain pass and two added gloss passes, four tiles each.
        expect(count(moat(m), 'tar-moat')).toBe(12);
      }
      // The strip's own axis (the b of each tile's transform) runs the same way for tiles 0, 2
      // and the opposite way for 1, 3: a mirrored tile meets its neighbour at the seam.
      const all = moat({}).transforms;
      expect(all).toHaveLength(12);
      const tiles = all.slice(0, 4);
      const dir = tiles.map((m) => Math.sign(m[1]!));
      expect(dir[0]).not.toBe(0);
      expect(dir).toEqual([dir[0], -dir[0]!, dir[0], -dir[0]!]);
      // Each tile starts where the last one ends along the strip.
      const along = tiles.map((m) => m[5]! + (m[1]! > 0 ? 0 : 0));
      expect(along[1]!).toBeGreaterThan(along[0]!);
      expect(moat({ litAt: wall.time - 9, refillAt: wall.time + 5 }).alphas).toContain(0.2);
      expect(moat({}).alphas.slice(0, 4)).toEqual([1, 1, 1, 1]);
    });

    it('the tar is drawn under the wire coils that share its band (ID-353)', () => {
      const r = recorder();
      const order: string[] = [];
      Object.assign(r.ctx, {
        drawImage: (img: { id?: ArtId }) => {
          order.push(img.id === 'tar-moat' ? 'tar' : img.id === undefined ? 'wire' : 'other');
        },
        stroke: () => order.push('wire'),
      });
      const scene = { ...wall, taken: ['tar-moat', 'barbed-wire'], moat: {} } as unknown as Scene;
      drawScene(r.ctx, r.art, scene, CAM, VIEW);
      const lastTar = order.lastIndexOf('tar');
      const firstWire = order.indexOf('wire');
      expect(lastTar).toBeGreaterThanOrEqual(0);
      expect(firstWire).toBeGreaterThan(lastTar);
    });

    it('the tar lies in the wire band whatever else is held, Bulwark included (ID-353)', () => {
      const x = (taken: string[]) =>
        placed({ ...wall, taken, moat: {} } as unknown as Scene).transforms[0]![4]!;
      expect(x(['tar-moat', 'bulwark'])).toBe(x(['tar-moat']));
      expect(x(['tar-moat', 'barbed-wire'])).toBe(x(['tar-moat']));
    });
  });

  it("lays a standing gate over its segment's top in its tier: a closed sliding gate, flush with the wall (ID-075)", () => {
    for (const zoom of [0.5, 1, 2]) {
      for (const tier of Object.keys(TIER_ART) as Tier[]) {
        const scene = withSegment(blank(), { kind: 'gate', tier, hp: 100, maxHp: 100 });
        const cam = { x: 0, y: 0, zoom };
        const r = placed(scene, cam);
        const gate = r.at.filter((a) => a.id === TIER_ART[tier].gate);
        expect(gate).toHaveLength(1);
        const x0 = scene.layers[0]!.x;
        const z = wallHeight(100, 100);
        const back = project({ x: x0, y: 2, z }, cam);
        const front = project({ x: x0 + WALL.depth, y: SEGMENT_HEIGHT - 2, z }, cam);
        expect(gate[0]!.x).toBeCloseTo(back.sx);
        expect(gate[0]!.y).toBeCloseTo(back.sy);
        expect(gate[0]!.h).toBeCloseTo(front.sy - back.sy);
        // Closed and in line with the wall: exactly the top's width, nothing over the field.
        expect(gate[0]!.w).toBeCloseTo(front.sx - back.sx);
        expect(r.textured).toEqual(expect.arrayContaining([TIER_ART[tier].front]));
        expect(r.drawn).not.toContain('cracks');
      }
    }
  });

  it('lowers a damaged gate with its wall and shows cracks over it', () => {
    const at = (hp: number) =>
      placed(withSegment(blank(), { kind: 'gate', tier: 'wood', hp, maxHp: 100 }));
    const whole = at(100).at.find((a) => a.id === 'wood-gate')!;
    const hurt = at(40);
    const gate = hurt.at.find((a) => a.id === 'wood-gate')!;
    const drop = (wallHeight(100, 100) - wallHeight(40, 100)) * HEIGHT_SCALE;
    expect(gate.y - whole.y).toBeCloseTo(drop);
    expect(gate.h).toBeCloseTo(whole.h);
    expect(hurt.drawn.indexOf('cracks')).toBeGreaterThan(hurt.drawn.indexOf('wood-gate'));
  });

  it('draws a defender on a gate post over the gate, where a wall-walk defender stands, with no platform', () => {
    // Metal segments, so the only plank texture is a wall-walk platform's.
    const gate = withSegment(blank(), { kind: 'gate', tier: 'metal', hp: 100, maxHp: 100 });
    const wall = withSegment(blank(), { kind: 'wall', tier: 'metal', hp: 100, maxHp: 100 });
    const d0 = startHorde(newGame(), 1, newGame().roster[0]!.id, 0, 0).defenders[0]!;
    const post: Post = {
      id: 0,
      kind: 'wall-walk',
      column: 0,
      row: 0,
      x: gate.layers[0]!.x + WALL.depth / 2,
      y: SEGMENT_HEIGHT / 4,
      defenderId: d0.id,
    };
    const defender = { ...d0, x: post.x, y: post.y, walking: false, postId: post.id };
    const onGate = placed({ ...gate, posts: [post], defenders: [defender] });
    const onWall = placed({ ...wall, posts: [post], defenders: [defender] });
    const sprite = (r: ReturnType<typeof placed>) =>
      r.at.filter((a) => a.id.startsWith('gunner') || a.id === 'ripper' || a.id === 'engineer');
    expect(sprite(onGate)).toHaveLength(1);
    expect(sprite(onGate)).toEqual(sprite(onWall));
    const order = onGate.at.map((a) => a.id);
    expect(order.indexOf(sprite(onGate)[0]!.id)).toBeGreaterThan(order.indexOf('metal-gate'));
    expect(onWall.textured).toContain('wood-top');
    expect(onGate.textured).not.toContain('wood-top');
    // A turret on a gate's spot sits on the gate the same way.
    const turret = {
      id: 0,
      mount: 'wall-walk' as const,
      column: 0,
      row: 0,
      x: post.x,
      y: post.y,
      condition: 100,
      nextShotAt: 0,
    };
    const mounted = placed({ ...gate, turrets: [turret] });
    expect(mounted.drawn).toContain('turret-lit');
    expect(mounted.textured).not.toContain('wood-top');
    // A broken gate's rubble gets its platform back, as a broken wall's does.
    const broken = withSegment(blank(), { kind: 'gate', tier: 'metal', hp: 0, maxHp: 100 });
    expect(placed({ ...broken, posts: [post] }).textured).toContain('wood-top');
  });

  it('draws each mount, each turret state, and both trap states', () => {
    const scene = withSegment(blank(), { kind: 'wall', tier: 'wood', hp: 100, maxHp: 100 });
    const post = (kind: Post['kind'], id: number): Post => ({
      id,
      kind,
      column: 0,
      row: 1,
      x: 300 + id * 40,
      y: 100,
      defenderId: null,
    });
    const turret = (id: number, condition: number) => ({
      id,
      mount: 'tower' as const,
      column: 1,
      row: id,
      x: 600,
      y: 40 + id * 80,
      condition,
      nextShotAt: 0,
    });
    const r = draw({
      ...scene,
      posts: [post('tower', 0), post('ground', 1), post('wall-walk', 2)],
      turrets: [turret(0, 100), turret(1, 0)],
      traps: [
        { id: 0, kind: 'spikes', row: 0, durability: 30, hit: [] },
        { id: 1, kind: 'wire', row: 1, durability: 0, hit: [] },
      ],
    });
    expect(r.drawn).toEqual(
      expect.arrayContaining(['tower', 'ground-post', 'turret-lit', 'turret-jammed']),
    );
    expect(r.drawn).toEqual(expect.arrayContaining(['spikes', 'wire-broken']));
    expect(r.textured).toEqual(expect.arrayContaining(['wood-top', 'wood-front']));
    const dark = draw({ ...scene, energy: 0, turrets: [turret(0, 100)] });
    expect(dark.drawn).toContain('turret-dark');
  });

  it('draws each profession by its weapon, a Gunner by their gun, a shield in front, and the Shambler', () => {
    const base = blank();
    const game = newGame();
    const d0 = startHorde(game, 1, game.roster[0]!.id, 0, 0).defenders[0]!;
    const at = (i: number, loadout: Defender['loadout']): Defender => ({
      ...d0,
      // Ids in the soldier's look (ID-074), so a Gunner draws the soldier's sprites.
      id: `t${LOOKS * i + 1}`,
      x: 200,
      y: 60 + i * 80,
      walking: true,
      loadout,
    });
    for (const i of [0, 1, 2, 3, 4]) expect(lookOf(at(i, d0.loadout).id)).toBe(0);
    const r = draw({
      ...base,
      defenders: [
        at(0, d0.loadout),
        at(1, { ...d0.loadout, secondary: 'knife', item: 'shield' }),
        at(2, { ...d0.loadout, secondary: 'toolkit' }),
        at(3, {
          ...d0.loadout,
          primary: { uid: 'h1', base: 'rifle', rarity: 'common', affixes: [] },
        }),
        at(4, {
          ...d0.loadout,
          primary: { uid: 'h2', base: 'sniper', rarity: 'rusty', affixes: [] },
        }),
      ],
      enemies: [
        {
          id: 1,
          kind: 'shambler',
          x: 1400,
          y: 100,
          hp: 5,
          maxHp: 20,
          nextAttackAt: 0,
          inCamp: false,
          stunnedUntil: 0,
          vx: 0,
          vy: 0,
          climbUntil: 0,
          climbed: false,
        },
      ],
    });
    expect(r.drawn).toEqual(
      expect.arrayContaining([
        'gunner-pistol-idle',
        'gunner-rifle-idle',
        'gunner-sniper-idle',
        'ripper',
        'engineer',
        'shield',
        'shambler-walk-b',
      ]),
    );
  });

  it('draws a molotov fire’s scorch and an explosion’s scorch from the scorch art (ID-107)', () => {
    const r = recorder();
    const scene: Scene = {
      ...blank(),
      time: 0.3,
      fires: [{ x: 900, y: 200, at: 0, until: 5 }],
      blasts: [{ skill: 'airstrike', x: 700, y: 100, at: 0.1 }],
    };
    drawScene(r.ctx, r.art, scene, CAM, VIEW);
    const scorches = r.drawn.flatMap((id, i) => (id === SCORCH_ART ? [r.alphas[i]!] : []));
    expect(scorches).toHaveLength(2);
    expect(scorches[0]).toBeCloseTo(MOLOTOV_FIRE.scorchAlpha, 9);
    expect(scorches[1]).toBeCloseTo(BLAST.scorch.alpha, 9);
    expect(r.ctx.globalAlpha).toBe(1);
  });

  it('fades a fire in as it lights and out as it dies, and not at all once out (ID-041, ID-107)', () => {
    const alphaAt = (time: number): number | undefined => {
      const r = recorder();
      const fires = [{ x: 900, y: 200, at: 1, until: 7 }];
      drawScene(r.ctx, r.art, { ...blank(), time, fires }, CAM, VIEW);
      const i = r.drawn.indexOf(SCORCH_ART);
      return i < 0 ? undefined : r.alphas[i];
    };
    expect(alphaAt(1)).toBeUndefined(); // just lit: nothing yet
    expect(alphaAt(1.075)).toBeCloseTo(MOLOTOV_FIRE.scorchAlpha / 2, 6);
    expect(alphaAt(4)).toBeCloseTo(MOLOTOV_FIRE.scorchAlpha, 6);
    expect(alphaAt(6.75)).toBeCloseTo(MOLOTOV_FIRE.scorchAlpha / 2, 6);
    expect(alphaAt(7)).toBeUndefined();
  });

  it('shows an armed airstrike as its area round the hover, and one bomb’s reach (ID-107, ID-139)', () => {
    const skill = 'airstrike' as const;
    const r = recorder();
    const rings: number[][] = [];
    Object.assign(r.ctx, {
      ellipse: (x: number, y: number, rx: number) => rings.push([x, y, rx]),
    });
    const scene = blank();
    drawScene(r.ctx, r.art, scene, CAM, VIEW, null, null, { skill, x: 1000, y: 400 });
    const c = project({ x: 1000, y: 400 }, CAM);
    expect(rings).toEqual([
      [c.sx, c.sy, SKILLS[skill].area],
      [c.sx, c.sy, SKILLS[skill].radius],
    ]);
    // Aimed behind the wall, it shows where it will really land: just past it.
    rings.length = 0;
    drawScene(r.ctx, r.art, scene, CAM, VIEW, null, null, { skill, x: 0, y: 400 });
    const a = throwArea(scene, skill, 0, 400);
    expect(a.x).toBe(wallFront(scene));
    expect(rings[0]).toEqual([project(a, CAM).sx, project(a, CAM).sy, SKILLS[skill].area]);
  });

  it('an airstrike bomb falls from the sky with a growing shadow; none once landed (ID-107)', () => {
    const bomb = { skill: 'airstrike' as const, x: 1, y: 1, at: 2 };
    const fallShare = (u: number) => thrownFall(bomb, 2 - (1 - u) * THROW_FALL);
    expect(fallShare(0)).toBeCloseTo(0, 9);
    expect(fallShare(0.5)).toBeCloseTo(0.5, 9);
    expect(fallShare(1)).toBeCloseTo(1, 9);
    expect(thrownFall(bomb, 2 - THROW_FALL - 0.1)).toBeNull();
    expect(thrownFall(bomb, 2.01)).toBeNull();
    // The bomb is drawn from its art, high up; the shadow grows on the ground under it.
    const r = recorder();
    const shadows: number[] = [];
    Object.assign(r.ctx, { ellipse: (_x: number, _y: number, rx: number) => shadows.push(rx) });
    const incoming = [{ skill: 'airstrike' as const, x: 1000, y: 400, at: 1 }];
    for (const time of [1 - THROW_FALL * 0.9, 1 - THROW_FALL * 0.1]) {
      drawScene(r.ctx, r.art, { ...blank(), time, incoming }, CAM, VIEW);
    }
    expect(r.drawn.filter((id) => id === BOMB_ART)).toHaveLength(2);
    expect(shadows).toHaveLength(2);
    expect(shadows[1]!).toBeGreaterThan(shadows[0]!);
  });

  it('a survivor’s thrown Molotov flies as its icon, a Flashbang as a canister, and neither bursts as a frag (ID-139)', () => {
    const throwOf = (item: 'flashbang' | 'molotov' | undefined, burst: boolean) => ({
      ...(item ? { item, seconds: 4 } : {}),
      by: 's1',
      fromX: 420,
      fromY: 360,
      x: 900,
      y: 300,
      at: 0.8,
      lands: 1.4,
      burst,
    });
    const draw = (item: 'flashbang' | 'molotov' | undefined, time: number, burst: boolean) => {
      const r = recorder();
      drawScene(r.ctx, r.art, { ...blank(), time, grenades: [throwOf(item, burst)] }, CAM, VIEW);
      return r;
    };
    // In the air: a molotov is its icon, spinning on its arc; a frag has none.
    expect(draw('molotov', 1.1, false).drawn.filter((id) => id === 'icon-molotov')).toHaveLength(1);
    expect(draw(undefined, 1.1, false).drawn).not.toContain('icon-molotov');
    expect(draw('flashbang', 1.1, false).drawn).not.toContain('icon-molotov');
    // Landed: a frag explodes (its scorch); a flashbang or molotov shows nothing of the kind,
    // its own blast or fire taking over.
    const booms = (item: 'flashbang' | 'molotov' | undefined) =>
      draw(item, 1.4 + 0.3 * CARD.frag.flash, true).drawn.filter((id) => id === SCORCH_ART).length;
    expect(booms(undefined)).toBe(1);
    expect(booms('flashbang')).toBe(0);
    expect(booms('molotov')).toBe(0);
  });

  it("an airstrike bomb drops straight down from the field's top edge, nose down, speeding up (ID-290)", () => {
    const bomb = { skill: 'airstrike' as const, x: 1000, y: 300, at: 2 };
    const land = project({ x: 1000, y: 300 }, CAM);
    const top = project({ x: 1000, y: 0 }, CAM).sy;
    const half = BOMB.length / 2;
    const at = (u: number, still = false) => bombAt(bomb, u, CAM, still);
    // Straight down over its spot: never sideways.
    for (const u of [0, 0.3, 0.7, 1]) expect(at(u).sx).toBeCloseTo(land.sx, 9);
    // Its tail on the field's top edge at the drop, its nose on the spot at the landing.
    expect(at(0).sy - half).toBeCloseTo(top, 9);
    expect(at(1).sy + half).toBeCloseTo(land.sy, 9);
    // Speeding up: the second half of the time covers more ground than the first.
    expect(at(1).sy - at(0.5).sy).toBeGreaterThan(at(0.5).sy - at(0).sy);
    // A spot by the top edge still gets a fall onto it, from at most half a bomb over the edge.
    const high = { ...bomb, y: 60 };
    expect(bombAt(high, 0, CAM).sy - half).toBeCloseTo(top - half, 9);
    expect(bombAt(high, 1, CAM).sy).toBeGreaterThan(bombAt(high, 0, CAM).sy);
    // Right on the edge there is no room: it shows on its spot, never falling upward.
    const edge = { ...bomb, y: 0 };
    expect(bombAt(edge, 0, CAM)).toEqual(bombAt(edge, 1, CAM));
    // Reduce motion: only the last short drop, landing on the same spot.
    expect(at(1, true)).toEqual(at(1));
    expect(at(1, true).sy - at(0, true).sy).toBeCloseTo(BOMB.shortDrop, 9);
    // Zoomed, the bomb and its drop scale with the camera.
    const zoomed = { ...CAM, zoom: 0.5 };
    expect(bombAt(bomb, 1, zoomed).sy + half / 2).toBeCloseTo(project(bomb, zoomed).sy, 9);
    // Drawn with the bomb art at the same turn all the way down: nose down (the art's nose
    // points up-right, −45°).
    const angles: number[] = [];
    for (const u of [0.05, 0.95]) {
      const r = recorder();
      Object.assign(r.ctx, { rotate: (a: number) => angles.push(a) });
      drawScene(
        r.ctx,
        r.art,
        { ...blank(), time: 2 - (1 - u) * THROW_FALL, incoming: [bomb] },
        CAM,
        VIEW,
      );
      expect(r.drawn).toContain(BOMB_ART);
    }
    for (const a of angles) expect(a - Math.PI / 4).toBeCloseTo(Math.PI / 2, 9);
  });

  it('draws a fireball as its flip-book frames standing on its spot, a frag smaller (ID-107)', () => {
    const sizes = (blast: Partial<Scene>) => {
      const r = recorder();
      const boxes: { id: ArtId; w: number; cx: number; bottom: number }[] = [];
      Object.assign(r.ctx, {
        drawImage: (img: { id: ArtId }, x: number, y: number, w: number, h: number) =>
          boxes.push({ id: img.id, w, cx: x + w / 2, bottom: y + h }),
      });
      drawScene(r.ctx, r.art, { ...blank(), ...blast }, CAM, VIEW);
      return boxes.filter((b) => (Object.values(FIREBALL.art) as ArtId[]).includes(b.id));
    };
    const air = sizes({ time: 0.3, blasts: [{ skill: 'airstrike', x: 900, y: 300, at: 0 }] });
    expect(air.map((b) => b.id)).toEqual([FIREBALL.art.ball]);
    const c = project({ x: 900, y: 300 }, CAM);
    expect(air[0]!.cx).toBeCloseTo(c.sx, 6);
    expect(air[0]!.bottom).toBeGreaterThanOrEqual(c.sy); // standing on the spot
    expect(air[0]!.w).toBeGreaterThan(FIREBALL_WIDTH.airstrike * CAM.zoom);
    const frag = sizes({
      time: 1.4 + 0.3 * CARD.frag.flash,
      grenades: [
        { by: 's1', fromX: 420, fromY: 300, x: 900, y: 300, at: 0.8, lands: 1.4, burst: true },
      ],
    });
    expect(frag.map((b) => b.id)).toEqual([FIREBALL.art.ball]);
    expect(frag[0]!.w / air[0]!.w).toBeCloseTo(FIREBALL_WIDTH.frag / FIREBALL_WIDTH.airstrike, 1);
    expect(FIREBALL_WIDTH.frag).toBeLessThan(FIREBALL_WIDTH.airstrike);
  });

  it('a molotov fire burns as upright flames over its scorch, lit and dying with it (ID-107)', () => {
    const f = { x: 900, y: 300, at: 1, until: 7 };
    expect(molotovLook(f, 1, 0, CAM)).toBeNull();
    expect(molotovLook(f, 7, 0, CAM)).toBeNull();
    const look = molotovLook(f, 3, 3, CAM)!;
    expect(look.licks).toHaveLength(MOLOTOV_FIRE.licks);
    const c = project(f, CAM);
    const R = CARD.molotov.radius;
    for (const k of look.licks) {
      // Every flame stands inside the fire's circle on the ground, rising up.
      expect(Math.abs(k.x - c.sx)).toBeLessThanOrEqual(R + 1e-6);
      expect(k.h).toBeGreaterThanOrEqual(0);
      expect(k.h).toBeLessThanOrEqual(R * MOLOTOV_FIRE.lick.h * 1.2 * (1 + BURN.boost));
    }
    // Back to front, so nearer flames cover farther ones.
    expect(look.licks.map((k) => k.y)).toEqual(
      [...look.licks.map((k) => k.y)].sort((a, b) => a - b),
    );
    // The same moment looks the same; the next moment the flames have moved.
    expect(molotovLook(f, 3, 3, CAM)).toEqual(look);
    expect(molotovLook(f, 3, 3.2, CAM)!.licks).not.toEqual(look.licks);
    // Dying down, it is dimmer.
    expect(molotovLook(f, 6.75, 3, CAM)!.layers[0]!.alpha).toBeLessThan(look.layers[0]!.alpha);
    expect(molotovHeat(1.05, f)).toBeGreaterThan(molotovFade(1.05, f));
  });

  it('rings a dazed enemy’s head with stars, never too small to read; none once the daze ends (ID-107)', () => {
    const starsAt = (time: number, zoom: number, dazedUntil?: number): number => {
      const r = recorder();
      let stars = 0;
      const ctx = r.ctx as unknown as { fillStyle: unknown; fill: () => void };
      ctx.fill = () => {
        if (ctx.fillStyle === STARS.fill) stars++;
      };
      const scene = blank();
      const e = enemy(scene as unknown as HordeState, { x: 1000, y: 400 });
      if (dazedUntil !== undefined) e.dazedUntil = dazedUntil;
      e.stunnedUntil = dazedUntil ?? 0;
      drawScene(r.ctx, r.art, { ...scene, time }, { ...CAM, zoom }, VIEW);
      return stars;
    };
    for (const zoom of [0.5, 1, 2]) expect(starsAt(1, zoom, 3)).toBe(STARS.count);
    expect(starsAt(3, 1, 3)).toBe(0);
    // A stun with no daze (Shock Rounds' paralysis) shows its own spark, not stars.
    expect(starsAt(1, 1)).toBe(0);
  });

  it('an explosion lays its scorch flat across its reach; a flashbang’s white pop leaves none; both gone after SKILL_FLASH (ID-107)', () => {
    const r = recorder();
    const boxes: { w: number; cx: number; cy: number }[] = [];
    Object.assign(r.ctx, {
      drawImage: (img: { id: ArtId }, x: number, y: number, w: number, h: number) => {
        if (img.id === SCORCH_ART) boxes.push({ w, cx: x + w / 2, cy: y + h / 2 });
      },
    });
    const bomb = { skill: 'airstrike' as const, x: 700, y: 100, at: 0 };
    drawScene(r.ctx, r.art, { ...blank(), time: 0.2, blasts: [bomb] }, CAM, VIEW);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.w).toBeCloseTo(2 * SKILLS.airstrike.radius * BLAST.scorch.r * CAM.zoom, 6);
    const c = project(bomb, CAM);
    expect(boxes[0]!.cx).toBeCloseTo(c.sx, 6);
    expect(boxes[0]!.cy).toBeCloseTo(c.sy, 6);
    const pop = { skill: 'flashbang' as const, x: 700, y: 100, at: 0 };
    drawScene(r.ctx, r.art, { ...blank(), time: 0.2, blasts: [pop] }, CAM, VIEW);
    expect(boxes).toHaveLength(1);
    drawScene(r.ctx, r.art, { ...blank(), time: SKILL_FLASH, blasts: [bomb, pop] }, CAM, VIEW);
    expect(boxes).toHaveLength(1);
  });

  it('a Spewer’s spit flies as the acid glob, splashes where it lands, stains and is gone (ID-118)', () => {
    const spit = { fromX: 900, fromY: 300, x: 520, y: 300, at: 1 };
    const at = (u: number, zoom = 1, reduced = false) => {
      const r = recorder();
      const boxes: { id: ArtId; w: number; cx: number; cy: number }[] = [];
      Object.assign(r.ctx, {
        drawImage: (img: { id: ArtId }, x: number, y: number, w: number, h: number) => {
          if (Object.values(SPIT.art).includes(img.id as never))
            boxes.push({ id: img.id, w, cx: x + w / 2, cy: y + h / 2 });
        },
      });
      const anim = new Animator();
      anim.reduced = reduced;
      const time = spit.at + u * SPEWER.splash;
      const scene = { ...blank(), time, spits: [spit] };
      drawScene(r.ctx, r.art, scene, { ...CAM, zoom }, VIEW, null, null, null, anim);
      return boxes;
    };
    // In flight: only the glob, no flat dot, sized with the zoom.
    expect(at(0.25).map((b) => b.id)).toEqual([SPIT.art.glob]);
    expect(at(0.25)[0]!.w).toBeCloseTo(SPIT.glob, 6);
    expect(at(0.25, 2)[0]!.w).toBeCloseTo(SPIT.glob * 2, 6);
    // Landed: the splash on the spot it hit, then the stain, then nothing.
    const land = at(0.51);
    expect(land.map((b) => b.id)).toEqual([SPIT.art.splash]);
    // On the spot it hit, at body height (above the ground point).
    const ground = project({ x: spit.x, y: spit.y }, CAM);
    expect(land[0]!.cx).toBeCloseTo(ground.sx, 6);
    expect(land[0]!.cy).toBeLessThan(ground.sy);
    expect(at(0.95).map((b) => b.id)).toEqual([SPIT.art.stain]);
    expect(at(1)).toEqual([]);
    // The glob points along its path on screen, drips down: flying left the art (which
    // flies left) turns by the path's angle less a half turn; flying right it is turned by
    // the angle and mirrored; with no path at all it is drawn as it is.
    const turns = (fromX: number, x: number, u: number) => {
      const calls: string[] = [];
      const run = (spits: Spit[]) => {
        const r = recorder();
        const out: string[] = [];
        Object.assign(r.ctx, {
          rotate: (a: number) => out.push(`rotate ${a.toFixed(4)}`),
          scale: (sx: number, sy: number) => out.push(`scale ${sx} ${sy}`),
        });
        drawScene(
          r.ctx,
          r.art,
          { ...blank(), time: spit.at + u * SPEWER.splash, spits },
          CAM,
          VIEW,
        );
        return out;
      };
      const without = run([]);
      const all = run([{ ...spit, fromX, x }]);
      // Only the calls the spit added (the rest of the scene draws the same either way).
      for (const c of all) {
        const i = without.indexOf(c);
        if (i >= 0) without.splice(i, 1);
        else calls.push(c);
      }
      return calls;
    };
    // The path's on-screen angle `fly` along a spit's arc from fromX to x (z offset cancels).
    const pathAngle = (fromX: number, x: number, fly: number) => {
      const at = (f: number) =>
        project({ x: fromX + (x - fromX) * f, y: spit.y, z: Math.sin(Math.PI * f) * 40 }, CAM);
      const [a, b] = [at(fly + 0.02), at(fly - 0.02)];
      return Math.atan2(a.sy - b.sy, a.sx - b.sx);
    };
    // u 0.1 is fly 0.2: still rising, so the path is sloped.
    const left = pathAngle(900, 520, 0.2);
    expect(left).toBeLessThan(-Math.PI / 2); // up and to the left
    expect(turns(900, 520, 0.1)).toEqual([`rotate ${(left - Math.PI).toFixed(4)}`]);
    const right = pathAngle(520, 900, 0.2);
    expect(right).toBeLessThan(0); // up and to the right
    expect(turns(520, 900, 0.1)).toEqual([`rotate ${right.toFixed(4)}`, 'scale -1 1']);
    // From and to the same spot, at the top of its arc: no path, no turn.
    expect(turns(520, 520, 0.25)).toEqual([]);
    // Reduce motion: the splash holds full size, no stain.
    const still = at(0.95, 1, true);
    expect(still.map((b) => b.id)).toEqual([SPIT.art.splash]);
    expect(still[0]!.w).toBeCloseTo(SPIT.splash, 6);
  });
});

describe('the build scene (ID-065)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  /** The base laid out as build mode draws it. */
  const laid = (base: Base): Scene => {
    const { layers, posts, turrets, traps } = layoutOf(base);
    return { ...blank(), layers, posts, turrets, traps };
  };
  /** A recorder that also keeps every text drawn, every stroke colour and every clip rect. */
  function build(
    base: Base,
    game: GameState = newGame(),
    hover: BuildOverlay['hover'] = null,
    fence: Tier = 'wood',
  ) {
    const r = recorder();
    const texts: string[] = [];
    const strokes: string[] = [];
    const rects: number[][] = [];
    const ctx = r.ctx as unknown as Record<string, unknown>;
    Object.defineProperty(ctx, 'strokeStyle', {
      set: (v: string) => strokes.push(v),
      get: () => '',
    });
    Object.assign(ctx, {
      fillText: (t: string) => texts.push(t),
      measureText: (t: string) => ({ width: t.length * 5 }),
      rect: (...a: number[]) => rects.push(a),
    });
    const overlay: BuildOverlay = { selected: null, hover, ghosts: ghostsOf(base) };
    const camp = { fence, plots: plotsOf(game) };
    drawScene(r.ctx, r.art, laid(base), CAM, VIEW, overlay, null, null, null, camp);
    return { ...r, texts, strokes, rects };
  }

  it('shows the whole camp: no clip, and no off-frame marker even with an enemy in the camp', () => {
    const r = recorder();
    const rects: number[][] = [];
    const texts: string[] = [];
    Object.assign(r.ctx, {
      rect: (...a: number[]) => rects.push(a),
      fillText: (t: string) => texts.push(t),
    });
    const base = newBase();
    const scene = {
      ...laid(base),
      enemies: [
        {
          id: 1,
          kind: 'shambler',
          x: 50,
          y: 50,
          hp: 20,
          maxHp: 20,
          nextAttackAt: 0,
          inCamp: true,
          stunnedUntil: 0,
          vx: 0,
          vy: 0,
          climbUntil: 0,
          climbed: false,
        } satisfies Enemy,
      ],
    };
    const overlay = { selected: null, hover: null, ghosts: { slots: [], lines: [] } };
    const cam = frameCamera({ w: 1280, h: 720 });
    drawScene(r.ctx, r.art, scene, cam, VIEW, overlay);
    expect(rects[0]).toEqual([0, 0, VIEW.w, VIEW.h]);
    expect(texts).not.toContain('1');
  });

  it('draws the fence in its tier, built huts in their art, a built Lab and Generator; a fight draws none', () => {
    const none = build(newBase(), newGame(), null, 'metal');
    expect(none.textured).toEqual(expect.arrayContaining(['metal-top', 'metal-front']));
    expect(none.drawn).not.toContain('shack');
    expect(none.drawn).not.toContain('tent');
    const g = newGame();
    const grown: GameState = {
      ...g,
      lab: 2,
      power: { ...g.power, generator: { at: 1 } },
      camp: { ...g.camp, upgrades: 2 },
    };
    const r = build(newBase(), grown, null, 'concrete');
    expect(r.textured).toEqual(expect.arrayContaining(['concrete-top', 'concrete-front']));
    expect(r.drawn.filter((id) => id === 'shack' || id === 'tent')).toHaveLength(2);
    expect(r.texts).toEqual(
      expect.arrayContaining(['Research Lab · Lv 2', 'Generator · running', 'Hut']),
    );
    // A fight's scene with no camp: no fence textures past the wall's own.
    const fight = recorder();
    drawScene(fight.ctx, fight.art, laid(newBase()), CAM, VIEW);
    expect(fight.textured).not.toContain('concrete-top');
    expect(fight.drawn).not.toContain('shack');
  });

  it('a ghost "+" on every empty slot; a post slot with no wall is dimmed, its reason once per unbuilt column', () => {
    const r = build(newBase());
    // Columns 1 and 2 have no wall: one plate each, not one per post slot.
    expect(r.texts.filter((t) => t === NEEDS_WALL)).toHaveLength(2);
    const ghost = 'rgba(240, 236, 226, 0.85)';
    const dim = 'rgba(232, 228, 218, 0.4)';
    const slots = ghostsOf(newBase()).slots;
    const blocked = slots.filter((g) => 'needsWall' in g && g.needsWall).length;
    expect(blocked).toBe(40);
    expect(r.strokes.filter((s) => s === dim)).toHaveLength(blocked + 1); // + the Workbench's plot
    expect(r.strokes.filter((s) => s === ghost).length).toBeGreaterThan(slots.length - blocked);
    // With no ghost there is no reason.
    const full: Base = { ...newBase(), layers: [], posts: [], turrets: [], traps: [] };
    expect(drawWith(full, { slots: [], lines: [] }).texts).not.toContain(NEEDS_WALL);
  });

  it('hovering a post slot with no wall shows why on it', () => {
    // On the slot, in place of its column's plate.
    const r = build(newBase(), newGame(), { slot: { column: 2, row: 5, what: 'tower' } });
    expect(r.texts.filter((t) => t === NEEDS_WALL)).toHaveLength(2);
    const open = build(newBase(), newGame(), { slot: { column: 0, row: 5, what: 'ground' } });
    expect(open.texts.filter((t) => t === NEEDS_WALL)).toHaveLength(2);
    // A trap cell sits in the outer column's area, but isn't a post slot: both plates stay.
    const trap = build(newBase(), newGame(), { slot: { column: 2, row: 5, what: 'trap' } });
    expect(trap.texts.filter((t) => t === NEEDS_WALL)).toHaveLength(2);
  });

  it('hovering a wall-walk spot rings that spot', () => {
    const hoverColour = '#cfe3fa';
    const r = recorder();
    const strokes: string[] = [];
    const ellipses: number[][] = [];
    const ctx = r.ctx as unknown as Record<string, unknown>;
    Object.defineProperty(ctx, 'strokeStyle', {
      set: (v: string) => strokes.push(v),
      get: () => '',
    });
    Object.assign(ctx, { ellipse: (...a: number[]) => ellipses.push(a) });
    const hover = { slot: { column: 0, row: 2, what: 'segment' as const }, spot: 1 };
    const overlay = { selected: null, hover, ghosts: { slots: [], lines: [] } };
    drawScene(r.ctx, r.art, laid(newBase()), CAM, VIEW, overlay);
    expect(strokes).toContain(hoverColour);
    expect(ellipses).toHaveLength(1);
  });

  it('a tier badge per segment; a damaged one’s bar, a broken one’s cross', () => {
    const base = newBase();
    base.layers[0]!.slots[2] = { ...base.layers[0]!.slots[2]!, hp: 50 };
    base.layers[0]!.slots[3] = { ...base.layers[0]!.slots[3]!, hp: 0 };
    base.layers[0]!.slots[4] = { ...base.layers[0]!.slots[4]!, tier: 'metal', hp: 400, maxHp: 400 };
    const r = build(base);
    expect(r.texts.filter((t) => t === 'W')).toHaveLength(SEGMENTS - 1);
    expect(r.texts.filter((t) => t === 'M')).toHaveLength(1);
    expect(r.strokes.filter((s) => s === '#e0483e')).toHaveLength(1);
    const whole = build(newBase());
    expect(whole.strokes).not.toContain('#e0483e');
  });

  it('crosses a jammed turret and a broken trap', () => {
    let base = newBase();
    const t = buildTurret(base, stockOf({ scrap: 99, wood: 99 }), true, 'tower', 0, 0);
    if (!t.ok) throw new Error(t.code);
    base = t.base;
    base.turrets[0]!.condition = 0;
    base.traps = [
      { kind: 'spikes', row: 1, durability: 0 },
      { kind: 'wire', row: 2, durability: 3 },
    ];
    expect(build(base).strokes.filter((s) => s === '#e0483e')).toHaveLength(2);
  });

  it('highlights the hovered slot or plot', () => {
    const hoverColour = '#cfe3fa';
    expect(build(newBase()).strokes).not.toContain(hoverColour);
    const slot = build(newBase(), newGame(), { slot: { column: 1, row: 0, what: 'segment' } });
    expect(slot.strokes).toContain(hoverColour);
    const plot = build(newBase(), newGame(), { plot: plotsOf(newGame())[0]! });
    expect(plot.strokes).toContain(hoverColour);
  });

  /** The build scene with `ghosts` and no camp. */
  function drawWith(base: Base, ghosts: BuildOverlay['ghosts']) {
    const r = recorder();
    const texts: string[] = [];
    Object.assign(r.ctx, { fillText: (t: string) => texts.push(t) });
    drawScene(r.ctx, r.art, laid(base), CAM, VIEW, { selected: null, hover: null, ghosts });
    return { texts };
  }
});

describe('sprite animation (ID-049)', () => {
  beforeEach(() => {
    stubCanvas();
    // A hit's white silhouette is a sprite-sized canvas; the ground's is field-sized.
    const Ground = globalThis.OffscreenCanvas as unknown as new (
      w: number,
      h: number,
    ) => { id: string };
    vi.stubGlobal(
      'OffscreenCanvas',
      class extends Ground {
        constructor(w: number, h: number) {
          super(w, h);
          if (w === ART_PX && h === ART_PX) this.id = 'white';
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Each sprite drawn, with the move, turn and alpha it was drawn under. */
  function poses(scene: Scene, anim: Animator) {
    const r = recorder();
    type Draw = { id: ArtId | 'white'; tx: number; ty: number; rot: number; alpha: number };
    const draws: Draw[] = [];
    let t = { tx: 0, ty: 0, rot: 0 };
    const stack: (typeof t)[] = [];
    const ctx = r.ctx as unknown as Record<string, unknown> & { globalAlpha: number };
    Object.assign(ctx, {
      save: () => stack.push({ ...t, alpha: ctx.globalAlpha } as typeof t),
      restore: () => {
        const top = stack.pop() as typeof t & { alpha: number };
        t = { tx: top.tx, ty: top.ty, rot: top.rot };
        ctx.globalAlpha = top.alpha;
      },
      translate: (x: number, y: number) => (t = { ...t, tx: t.tx + x, ty: t.ty + y }),
      rotate: (a: number) => (t = { ...t, rot: t.rot + a }),
      scale: () => {},
      drawImage: (img: { id: ArtId }) => draws.push({ id: img.id, ...t, alpha: ctx.globalAlpha }),
    });
    drawScene(r.ctx, r.art, scene, CAM, VIEW, null, null, null, anim);
    return {
      draws,
      shambler: draws.filter((d) => d.id.startsWith('shambler-')),
      flashes: draws.filter((d) => d.id === 'white'),
      balanced: stack.length === 0 && ctx.globalAlpha === 1,
    };
  }
  /** A fight with one Shambler walking up the field. */
  function walking() {
    const game = newGame();
    const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    const e: Enemy = {
      id: 7,
      kind: 'shambler',
      x: 900,
      y: 60,
      hp: 20,
      maxHp: 20,
      nextAttackAt: 0,
      inCamp: false,
      stunnedUntil: 0,
      vx: -30,
      vy: 0,
      climbUntil: 0,
      climbed: false,
    };
    return { ...h, time: 3, enemies: [e], bullets: [], shots: [], impacts: [], strikes: [] };
  }

  it('a hit makes the enemy flinch back and flash white', () => {
    const anim = new Animator();
    const s = walking();
    const before = poses(s, anim).shambler[0]!;
    const hurt = { ...s, time: s.time + STEP, enemies: [{ ...s.enemies[0]!, hp: 12 }] };
    const hit = poses(hurt, anim);
    const unhurt = poses({ ...hurt, enemies: [s.enemies[0]!] }, new Animator());
    expect(hit.shambler[0]!.tx).toBeCloseTo(unhurt.shambler[0]!.tx + ANIM.flinch.px, 6);
    expect(hit.flashes).toHaveLength(1);
    expect(unhurt.flashes).toHaveLength(0);
    expect(before.tx).not.toBe(hit.shambler[0]!.tx);
    expect(hit.balanced).toBe(true);
  });

  it('a dead enemy falls and fades where it stood before it is removed', () => {
    const anim = new Animator();
    const s = walking();
    poses(s, anim);
    const gone = (dt: number) => poses({ ...s, time: s.time + dt, enemies: [] }, anim);
    const first = gone(STEP);
    expect(first.shambler).toHaveLength(1);
    expect(first.shambler[0]!.rot).toBeCloseTo(0, 6);
    // The killing blow flashes it, though it never flinched.
    expect(first.flashes).toHaveLength(1);
    const mid = gone(STEP + 0.3);
    expect(mid.shambler[0]!.rot).toBeGreaterThan(0.5);
    const fading = gone(STEP + ANIM.fall.time - 0.1);
    expect(fading.shambler[0]!.alpha).toBeLessThan(0.5);
    expect(gone(STEP + ANIM.fall.time).shambler).toHaveLength(0);
  });

  it("given no real clock after the fight's last kill, its corpse is gone", () => {
    const anim = new Animator();
    const s = walking();
    poses(s, anim);
    const won = poses({ ...s, time: s.time + STEP, enemies: [], outcome: 'won' }, anim);
    expect(won.shambler).toHaveLength(0);
    expect(anim.corpses).toHaveLength(1);
  });

  it('pause freezes motion; running the fight moves it again', () => {
    const anim = new Animator();
    const game = newGame();
    let h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    while (h.enemies.length === 0) h = tick(h, 0.1);
    h = tick(h, 0.5);
    // An open card pick pauses the fight (any offer, even an empty one).
    const paused = { ...h, offer: [] as typeof h.offer };
    const a = poses(tick(paused, 0.5), anim).draws;
    const b = poses(tick(tick(paused, 0.5), 0.5), anim).draws;
    expect(b).toEqual(a);
    expect(poses(tick(h, 0.2), anim).draws).not.toEqual(a);
  });

  it('follows game speed: the same fight time gives the same pose however it was stepped', () => {
    const game = newGame();
    let h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    while (h.enemies.length === 0) h = tick(h, 0.1);
    const fast = tick(h, 1);
    const slow = tick(tick(tick(tick(h, 0.25), 0.25), 0.25), 0.25);
    expect(poses(fast, new Animator()).draws).toEqual(poses(slow, new Animator()).draws);
  });

  it('without an animator (build mode) nothing moves, the Horror included', () => {
    const w = walking();
    const s = {
      ...w,
      enemies: [...w.enemies, { ...w.enemies[0]!, id: 8, kind: 'horror' as const }],
    };
    const r = recorder();
    const moved: unknown[] = [];
    Object.assign(r.ctx, { save: () => moved.push('save') });
    drawScene(r.ctx, r.art, s, CAM, VIEW);
    // The frame's clips (ID-064), the backdrop's and the scene's, are the only saves: no
    // sprite is posed.
    expect(moved).toEqual(['save', 'save']);
  });
});

describe('the field’s edges in a fight (ID-068)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  it('shades the ground above and below the field, not the field itself', () => {
    const r = recorder();
    const fills: { style: string; y: number; h: number }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    Object.assign(r.ctx, {
      fillRect: (_x: number, y: number, _w: number, h: number) =>
        fills.push({ style: ctx.fillStyle, y, h }),
    });
    const view = { w: 1440, h: 900 };
    const cam = frameCamera(view);
    drawScene(r.ctx, r.art, blank(), cam, view);
    const top = project({ x: 0, y: 0 }, cam).sy;
    const bottom = project({ x: 0, y: FIELD.height }, cam).sy;
    const shades = fills.filter((f) => f.style === 'rgba(0, 0, 0, 0.3)');
    expect(shades).toEqual([
      { style: 'rgba(0, 0, 0, 0.3)', y: 0, h: top },
      { style: 'rgba(0, 0, 0, 0.3)', y: bottom, h: view.h - bottom },
    ]);
    expect(bottom).toBeLessThan(view.h);
  });

  // A window taller than the frame (ID-081): Firefox's shorter toolbars gave 1440×900
  // a width-bound fit, and the spare rows showed as near-black bands.
  it('shows dim ground past the field on a tall window, with a dark lip fading out from each edge', () => {
    const r = recorder();
    const fills: { style: unknown; y: number; h: number }[] = [];
    const grads: { y0: number; y1: number; stops: [number, string][] }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: unknown };
    Object.assign(r.ctx, {
      fillRect: (_x: number, y: number, _w: number, h: number) =>
        fills.push({ style: ctx.fillStyle, y, h }),
      createLinearGradient: (_x0: number, y0: number, _x1: number, y1: number) => {
        const g = { y0, y1, stops: [] as [number, string][] };
        grads.push(g);
        // The gradient itself stands in for the fill style, so a fill can be traced to it.
        return Object.defineProperty(g, 'addColorStop', {
          value: (at: number, c: string) => g.stops.push([at, c]),
        });
      },
    });
    const view = { w: 1440, h: 900 };
    const cam = frameCamera(view);
    drawScene(r.ctx, r.art, blank(), cam, view);
    const top = project({ x: 0, y: 0 }, cam).sy;
    const bottom = project({ x: 0, y: FIELD.height }, cam).sy;
    const lip = project({ x: 0, y: EDGE_LIP.depth }, cam).sy - top;
    // Width-bound: spare rows above the strip and below the field.
    expect(view.h - bottom).toBeGreaterThan(HUD_SPACE.bottom + 20);
    // Past the field the ground takes one dusk, not two: the second covers the field's rows.
    const dusks = fills.filter((f) => f.style === DUSK);
    expect(dusks.map((f) => [f.y, f.h])).toEqual([
      [0, view.h],
      [top, bottom - top],
    ]);
    // A lip at each edge: dark at the edge, clear `lip` px out, filled over just that strip.
    expect(lip).toBeGreaterThan(0);
    const isLip = (g: unknown) => grads.some((x) => x === g && x.stops[0]?.[1] === EDGE_LIP.color);
    expect(grads.filter(isLip)).toEqual([
      {
        y0: top,
        y1: top - lip,
        stops: [
          [0, EDGE_LIP.color],
          [1, EDGE_LIP.clear],
        ],
      },
      {
        y0: bottom,
        y1: bottom + lip,
        stops: [
          [0, EDGE_LIP.color],
          [1, EDGE_LIP.clear],
        ],
      },
    ]);
    expect(fills.filter((f) => isLip(f.style)).map((f) => [f.y, f.h])).toEqual([
      [top - lip, lip],
      [bottom, lip],
    ]);
  });

  it('draws no lip where an edge is off the view', () => {
    const r = recorder();
    let grads = 0;
    const dusks: number[][] = [];
    const ctx = r.ctx as unknown as { fillStyle: unknown };
    Object.assign(r.ctx, {
      createLinearGradient: () => ({
        addColorStop: (_at: number, c: string) => {
          if (c === EDGE_LIP.color) grads++;
        },
      }),
      fillRect: (...rect: number[]) => {
        if (ctx.fillStyle === DUSK) dusks.push(rect);
      },
    });
    // Zoomed in on the field's middle: neither edge shows.
    const cam = { x: 600, y: 300, zoom: 2 };
    const view = { w: 800, h: 400 };
    drawScene(r.ctx, r.art, blank(), cam, view);
    const top = project({ x: 0, y: 0 }, cam).sy;
    const bottom = project({ x: 0, y: FIELD.height }, cam).sy;
    expect(top).toBeLessThan(0);
    expect(bottom).toBeGreaterThan(view.h);
    expect(grads).toBe(0);
    // The field's dusk still covers its rows, past both ends of the view.
    expect(dusks).toEqual([
      [0, 0, view.w, view.h],
      [0, top, view.w, bottom - top],
    ]);
  });
});
