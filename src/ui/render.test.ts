// Design §15: a turret's and a trap's state reads from its sprite: lit, dark, jammed, worn, broken.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTurret, newBase, type Base } from '../core/base.ts';
import type { Held } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { newGame, startHorde, type GameState } from '../core/game.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import {
  layoutOf,
  magazineOf,
  SAVE_CUE,
  tick,
  type Defender,
  type Layer,
  type Post,
  WALL_GUN,
} from '../core/horde.ts';
import {
  CAMP,
  DAMAGE_POP,
  CARD,
  CARD_MAX_LEVEL,
  ENEMIES,
  FIELD,
  IMPACT_FLASH,
  MUZZLE_FLASH,
  SKILL_FLASH,
  SKILLS,
  SPEWER,
  STEP,
  THROW_FALL,
  TURRET,
  WEAPONS,
  SEGMENT_HEIGHT,
  SEGMENTS,
  SQUAD_CAP,
  WALK_SPOTS,
  WALL,
  type EnemyKind,
  type TechId,
  type Tracer,
  stockOf,
} from '../core/data.ts';
import type { Tier } from '../core/base.ts';
import type { Bullet, Enemy, HordeState, Pop, Spit } from '../core/horde.ts';
import { CHAT, CHAT_LINES, type Bubble } from './chatter.ts';
import { SPEEDS } from '../storage/settings.ts';
import { throwArea, wallFront } from '../core/skills.ts';
import { reloadTime, xpForLevel } from '../core/stats.ts';
import { enemy, horror } from '../core/testing.ts';
import { ANIM, Animator, PLATE_BURST, STILL } from './anim.ts';
import {
  FIGHT_FRAME,
  frameCamera,
  HEIGHT_SCALE,
  HUD_SPACE,
  postFloor,
  project,
  TILT,
  unproject,
  WALL_CARD,
  WALL_HIT,
  wallHeight,
  wallPulse,
  RESEARCH_LOOK,
  type Camera,
  type View,
} from './projection.ts';
import { GROUND_TILE, SURROUND_BLOCK, WIRE } from './ground.ts';
import { BLAST, FIREBALL } from './explosion.ts';
import { SPIT } from './spit.ts';
import { BOMB, bombAt } from './bomb.ts';
import { CUTS, DEATH, deathOf, type Cut, type Death } from './death.ts';
import { BOSS_LOOK, limbPose, crackLook, enemyArtOf } from './renderenemy.ts';
import {
  BUBBLE,
  bubbleLayout,
  bubbleLines,
  bubbleLook,
  bubbleSide,
  bubbleTag,
  POP,
  popLook,
  shownPops,
} from './renderpops.ts';
import {
  BULLET,
  thrownFall,
  FIREBALL_WIDTH,
  bulletShape,
  tracerColour,
  FLASH,
  FLASH_STYLE,
  flashShape,
  GRENADE,
  grenadeAt,
  THROW,
  throwFrame,
  launchOf,
  TAIL,
  tailPace,
} from './rendershots.ts';
import {
  BURN,
  burnHeat,
  fireLook,
  MOLOTOV_FIRE,
  molotovFade,
  molotovHeat,
  molotovLook,
  CLOUD,
  cloudFade,
  cloudLook,
  STARS,
  SHOCK,
  TOXIN,
  BLEED,
  bleedHeat,
  bleedLook,
  toxHeat,
  toxinLook,
  twitch,
  SLICK,
  slickLook,
} from './rendereffects.ts';
import {
  COLOR,
  DUSK,
  EDGE_LIP,
  NAME_TAG_GAP,
  PLATE_H,
  RELOAD_PIE,
  ammoLook,
  SURVIVOR_BAR,
  type BuildOverlay,
  type Scene,
} from './renderbase.ts';
import { drawScene, forgetBackdrop, offFrame } from './render.ts';
import {
  forgetWallAim,
  turnToward,
  wallGunAim,
  wallGunTip,
  WALL_GUN_AIM,
  WALL_GUN_ART_CUT,
  trapLook,
  turretLook,
  wireLook,
} from './renderwall.ts';
import { reloadShare, SAVE_LOOK, saveLook } from './renderdefender.ts';
import { ghostsOf, NEEDS_WALL, plotsOf } from './buildscene.ts';
import {
  ART_IDS,
  ART_PX,
  BASE_ART,
  ENEMY_ART,
  PLATED_ART,
  PLATE_DEBRIS_ART,
  GUNNER_ART,
  GUNNER_LOOKS,
  THROW_LOOKS,
  LOOKS,
  SCORCH_ART,
  BOMB_ART,
  lookOf,
  TIER_ART,
  type Art,
  type ArtId,
  type GunId,
} from './sprites.ts';

function scene(condition: number, energy: number, wallHp?: number) {
  const r = buildTurret(
    newBase(),
    stockOf({ scrap: 99, wood: 99, metal: 0, concrete: 0 }),
    true,
    'wall-walk',
    0,
    0,
  );
  if (!r.ok) throw new Error(r.code);
  r.base.turrets[0]!.condition = condition;
  const { layers, turrets } = layoutOf(r.base);
  if (wallHp !== undefined) layers[0]!.segments[0]!.hp = wallHp;
  return { s: { layers, energy }, t: turrets[0]! };
}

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

/**
 * A 2D context that records which art it was asked to draw: `drawImage` for sprites,
 * `createPattern` for textures. Everything else is a no-op.
 */
function recorder() {
  const drawn: ArtId[] = [];
  const textured: ArtId[] = [];
  const alphas: number[] = [];
  const transforms: number[][] = [];
  const noop = () => {};
  const ctx = {
    globalAlpha: 1,
    drawImage(img: { id: ArtId }) {
      drawn.push(img.id);
      alphas.push(ctx.globalAlpha);
    },
    createPattern(img: { id: ArtId }) {
      textured.push(img.id);
      return { setTransform: noop };
    },
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    bezierCurveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    closePath: noop,
    clip: noop,
    setLineDash: noop,
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 0 }),
    save: noop,
    restore: noop,
    translate: noop,
    transform: (...m: number[]) => transforms.push(m),
    rotate: noop,
    scale: noop,
    roundRect: noop,
  };
  // Fresh images each time, so the renderer's pattern cache never hides a texture.
  const art = Object.fromEntries(
    ART_IDS.map((id) => [id, { id, width: ART_PX, height: ART_PX }]),
  ) as unknown as Art;
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    art,
    drawn,
    textured,
    alphas,
    transforms,
  };
}

const CAM = { x: 0, y: 0, zoom: 1 };
const VIEW = { w: 1600, h: 900 };

/** A fight's scene with only what a test puts in it. */
function blank(): Scene {
  const game = newGame();
  const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
  const empty = (l: Layer): Layer => ({
    ...l,
    segments: l.segments.map((s) => ({ ...s, kind: null, tier: null, hp: 0, maxHp: 0 })),
  });
  return {
    ...h,
    layers: h.layers.map(empty),
    posts: [],
    turrets: [],
    traps: [],
    defenders: [],
    enemies: [],
    strikes: [],
    bullets: [],
    energy: 10,
  };
}
const withSegment = (s: Scene, seg: Partial<Layer['segments'][number]>): Scene => ({
  ...s,
  layers: s.layers.map((l, i) =>
    i === 0 ? { ...l, segments: l.segments.map((x, r) => (r === 0 ? { ...x, ...seg } : x)) } : l,
  ),
});

function stubCanvas() {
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
  // The ground is painted once into its own canvas (ground.test.ts); here it only
  // needs to be drawn, under a name the recorder can see.
  const noop = () => {};
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      id: string = 'ground-canvas';
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        // The block repeated past the field is square, SURROUND_BLOCK tiles a side.
        if (width === SURROUND_BLOCK * ART_PX && height === width) this.id = 'surround-canvas';
      }
      getContext() {
        return {
          drawImage: noop,
          fillRect: noop,
          save: noop,
          restore: noop,
          translate: noop,
          scale: noop,
          createPattern: () => ({ setTransform: noop }),
          createLinearGradient: () => ({ addColorStop: noop }),
        };
      }
    },
  );
}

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

    it('with Sandbags held the tar starts past the bags', () => {
      const x = (taken: string[]) =>
        placed({ ...wall, taken, moat: {} } as unknown as Scene).transforms[0]![4]!;
      expect(x(['tar-moat', 'sandbags'])).toBeGreaterThan(x(['tar-moat']));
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

/** Lines and dots the renderer drew, with their colour and alpha, and the sprites between them. */
function geometry(
  cam: { x: number; y: number; zoom: number },
  scene: Scene,
  anim: Animator | null = null,
) {
  const r = recorder();
  type Mark =
    | { kind: 'line'; a: [number, number]; b: [number, number]; colour: string; width: number }
    | { kind: 'dot'; x: number; y: number; r: number; colour: string; alpha: number }
    | { kind: 'art'; id: ArtId };
  const marks: Mark[] = [];
  let from: [number, number] = [0, 0];
  const ctx = r.ctx as unknown as Record<string, unknown> & {
    strokeStyle: string;
    fillStyle: string;
    lineWidth: number;
    globalAlpha: number;
  };
  Object.assign(ctx, {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    drawImage: (img: { id: ArtId }) => marks.push({ kind: 'art', id: img.id }),
    moveTo: (x: number, y: number) => (from = [x, y]),
    lineTo: (x: number, y: number) =>
      marks.push({
        kind: 'line',
        a: from,
        b: [x, y],
        colour: ctx.strokeStyle,
        width: ctx.lineWidth,
      }),
    arc: (x: number, y: number, rad: number) =>
      marks.push({ kind: 'dot', x, y, r: rad, colour: ctx.fillStyle, alpha: ctx.globalAlpha }),
  });
  drawScene(r.ctx, r.art, scene, cam, VIEW, null, null, null, anim);
  const lines = marks.filter((m) => m.kind === 'line');
  const dots = marks.filter((m) => m.kind === 'dot');
  return { marks, lines, dots, alpha: ctx.globalAlpha };
}

const PUFF = {
  blood: '#8e1f1a',
  dust: '#a8987c',
  // A muzzle flash's white-hot dot at the barrel tip (ID-088; its flames reach ahead).
  flash: '#fffdf2',
  slug: '#fffbe8',
} as const;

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

describe('bullet visuals (ID-045)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  /** A fight with defender 0 on their post, one enemy out in the field, nothing else moving. */
  function fight() {
    const game = newGame();
    const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    const d = h.defenders[0]!;
    const post = h.posts[d.postId]!;
    const target: Enemy = {
      id: 1,
      kind: 'shambler',
      x: post.x + 400,
      y: post.y + 30,
      hp: 20,
      maxHp: 20,
      nextAttackAt: 0,
      inCamp: false,
      stunnedUntil: 0,
      vx: 0,
      vy: 0,
      climbUntil: 0,
      climbed: false,
    };
    const scene: Scene = { ...h, enemies: [target], bullets: [], shots: [], impacts: [] };
    return { scene, d, post, target };
  }
  /** A bullet from `post` toward `target`, `flown` px out. */
  function flying(
    from: { x: number; y: number },
    to: { x: number; y: number },
    flown: number,
    tracer: Tracer = WEAPONS.pistol.tracer,
  ): Bullet {
    const aim = Math.hypot(to.x - from.x, to.y - from.y);
    const dx = (to.x - from.x) / aim;
    const dy = (to.y - from.y) / aim;
    return {
      x: from.x + dx * flown,
      y: from.y + dy * flown,
      dx,
      dy,
      speed: 1800,
      damage: 6,
      owner: 'a',
      fromX: from.x,
      fromY: from.y,
      aim,
      left: 600 - flown,
      pierce: 0,
      hit: [],
      tracer,
    };
  }

  it.each([0.5, 1, 2])(
    'no laser at %s× zoom: every bullet is a short tail, none joins shooter and target',
    (zoom) => {
      const cam = { x: 0, y: 0, zoom };
      const { scene, post, target } = fight();
      // Just fired, midway, and about to land.
      const bullets = [5, 60, 200, 370].map((f) => flying(post, target, f));
      const shooter = project(post, cam);
      const enemyAt = project(target, cam);
      // The gun's tracer plus one 60 fps frame of flight at 1× (ID-070).
      const tail = WEAPONS.pistol.tracer.length + 1800 * TAIL.frame;
      for (const b of bullets) {
        const s = bulletShape(scene, b, cam);
        const len = Math.hypot(s.head.sx - s.tail.sx, s.head.sy - s.tail.sy);
        // The tail drops toward body height too, so a hair over its flat length.
        expect(len).toBeLessThanOrEqual(tail * zoom * 1.1);
        const near = (p: { sx: number; sy: number }, q: { sx: number; sy: number }) =>
          Math.hypot(p.sx - q.sx, p.sy - q.sy) < 1;
        expect(near(s.tail, shooter) && near(s.head, enemyAt)).toBe(false);
      }
    },
  );

  it('a tail counts the game speed up to 2 at 1× and 3×, and 3 at 5× (ID-070, ID-145)', () => {
    expect([undefined, 0, 1, 3, 5, 9].map(tailPace)).toEqual([1, 1, 1, 2, 3, 3]);
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, post, target } = fight();
    const b = flying(post, { x: target.x, y: post.y }, 300);
    const at = (pace: number) => bulletShape({ ...scene, pace }, b, cam).length;
    const flight = 1800 * TAIL.frame;
    expect(at(3)).toBeCloseTo(WEAPONS.pistol.tracer.length + 2 * flight, 6);
    expect(at(5)).toBeCloseTo(WEAPONS.pistol.tracer.length + 3 * flight, 6);
    // Still shorter than a 5× frame's jump (5 frames of flight): separate bullets, no beam.
    expect(at(5)).toBeLessThan(5 * flight);
  });

  it('draws each bullet as a white head at its simulated position, through the depth sort', () => {
    const cam = { x: 37, y: 12, zoom: 1.5 };
    const { scene, post, target } = fight();
    const b = flying(post, target, 150);
    // An enemy in front of the bullet (lower on screen) draws over it.
    const front: Enemy = { ...target, id: 2, x: b.x + 5, y: b.y + 40 };
    const g = geometry(cam, { ...scene, enemies: [target, front], bullets: [b] });
    const heads = g.lines.filter((m) => m.kind === 'line' && m.colour === PUFF.slug);
    expect(heads).toHaveLength(1);
    const slug = heads[0]!;
    if (slug.kind !== 'line') throw new Error('not a line');
    // The capsule ends at the bullet's spot (no time since the step: nothing to carry on).
    expect(slug.b[0]).toBeCloseTo((b.x - cam.x) * cam.zoom, 9);
    // On screen it sits between the ground under it and the muzzle height.
    const ground = project({ x: b.x, y: b.y }, cam).sy;
    expect(slug.b[1]).toBeLessThan(ground);
    const at = g.marks.indexOf(slug);
    const shamblers = g.marks.flatMap((m, i) =>
      m.kind === 'art' && m.id === 'shambler-walk-b' ? [i] : [],
    );
    expect(shamblers).toHaveLength(2);
    expect(shamblers[1]).toBeGreaterThan(at); // the enemy in front
  });

  it("takes each bullet's streak length and colour from its gun", () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, post, target } = fight();
    const long: Tracer = { length: 40, colour: '#123456' };
    const flat = { x: target.x, y: post.y };
    const pistol = flying(post, flat, 200);
    const other = flying(post, flat, 200, long);
    // Each gun's tracer, plus the same frame of flight at its speed (ID-070).
    const flight = 1800 * TAIL.frame;
    expect(bulletShape(scene, pistol, cam).length).toBeCloseTo(
      WEAPONS.pistol.tracer.length + flight,
      6,
    );
    expect(bulletShape(scene, other, cam).length).toBeCloseTo(40 + flight, 6);
    // The tail fades from white through the gun's colour to clear.
    const r = recorder();
    const stops: string[][] = [];
    Object.assign(r.ctx, {
      createLinearGradient: () => {
        const g: string[] = [];
        stops.push(g);
        return { addColorStop: (_at: number, c: string) => g.push(c) };
      },
    });
    drawScene(r.ctx, r.art, { ...scene, bullets: [pistol, other] }, cam, VIEW);
    expect(stops).toContainEqual(['#ffffff', 'rgba(255, 211, 106, 0.9)', 'rgba(255, 211, 106, 0)']);
    expect(stops).toContainEqual(['#ffffff', 'rgba(18, 52, 86, 0.9)', 'rgba(18, 52, 86, 0)']);
    expect(TURRET.tracer).not.toEqual(WEAPONS.pistol.tracer);
  });

  it('a Frag Grenade leaves a Gunner’s open hand at the release, from their post (ID-119)', () => {
    const { scene, d, post } = fight();
    const floor = postFloor(scene.layers, post);
    expect(floor).toBeGreaterThan(0); // up on the tower
    const g = { by: d.id, fromX: post.x, fromY: post.y, x: 900, y: 300, at: 1, lands: 1.6 };
    // A Gunner: their look's release hand, ahead and up from the post, once the wind-up is over.
    const gunner = { ...d, loadout: recruit(1).loadout };
    const s = { ...scene, defenders: [gunner] };
    const { hand } = THROW_LOOKS[lookOf(d.id)]!;
    const l = launchOf(s, { ...g, burst: false }, true);
    expect(l.at).toBe(1 + THROW.wind);
    expect(l.dx).toBeGreaterThan(0);
    expect(l.z).toBeGreaterThan(floor);
    // Both offsets are the hand's sprite px at one scale (z is a height, so over HEIGHT_SCALE).
    expect(((l.z - floor) * HEIGHT_SCALE) / l.dx).toBeCloseTo(hand.y / hand.x, 9);
    // Its arc starts there and still lands on time.
    expect(grenadeAt({ ...g, burst: false }, l.at, l)).toEqual({
      x: post.x + l.dx,
      y: post.y,
      z: l.z,
    });
    expect(grenadeAt({ ...g, burst: false }, 1.6, l)).toEqual({ x: 900, y: 300, z: 0 });
    // Out of a fight, a thrower gone, or one with no throw art: from their feet on the post, at once.
    const feet = { dx: 0, z: floor, at: 1 };
    expect(launchOf(s, { ...g, burst: false }, false)).toEqual(feet);
    expect(launchOf({ ...s, defenders: [] }, { ...g, burst: false }, true)).toEqual(feet);
    const engineer = { ...d, loadout: { ...d.loadout, secondary: 'toolkit' as const } };
    expect(launchOf({ ...s, defenders: [engineer] }, { ...g, burst: false }, true)).toEqual(feet);
    // Thrown from somewhere that is no post: from the ground.
    expect(launchOf(s, { ...g, fromX: -5, burst: false }, false)).toEqual({ ...feet, z: 0 });
  });

  it('flashes at the barrel for MUZZLE_FLASH s after a shot, fading', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, d, post } = fight();
    const at = (time: number) =>
      geometry(cam, { ...scene, time, shots: [{ owner: d.id, at: 1 }] }).dots.filter(
        (m) => m.kind === 'dot' && m.colour === PUFF.flash,
      );
    const fresh = at(1);
    expect(fresh).toHaveLength(1);
    const flash = fresh[0]!;
    if (flash.kind !== 'dot') throw new Error('not a dot');
    // Ahead of the shooter's spot and up at the weapon, not on the ground.
    expect(flash.x).toBeGreaterThan(project(post, cam).sx);
    expect(flash.y).toBeLessThan(project(post, cam).sy);
    expect(flash.alpha).toBe(1);
    // Full bright through its flare, then a fast fade (ID-088): under half by its middle.
    const flare = at(1 + MUZZLE_FLASH * FLASH.rise * 0.9)[0]!;
    expect(flare.kind === 'dot' && flare.alpha).toBe(1);
    const half = at(1 + MUZZLE_FLASH / 2)[0]!;
    if (half.kind !== 'dot') throw new Error('not a dot');
    expect(half.alpha).toBeGreaterThan(0);
    expect(half.alpha).toBeLessThan(0.5);
    expect(at(1 + MUZZLE_FLASH)).toEqual([]);
    // Someone else's shot flashes nothing here.
    expect(geometry(cam, { ...scene, time: 1, shots: [{ owner: 'zz', at: 1 }] }).dots).toEqual([]);
  });

  it("lights the flash at each gun's aimed barrel tip (ID-069)", () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, d, post } = fight();
    const flashOf = (gun: GunId, age = 0) => {
      const primary = { uid: `g-${gun}`, base: gun, rarity: 'common' as const, affixes: [] };
      const shooter = { ...d, loadout: { ...d.loadout, primary } };
      const dots = geometry(cam, {
        ...scene,
        defenders: [shooter],
        time: 1 + age * MUZZLE_FLASH,
        shots: [{ owner: d.id, at: 1 }],
      }).dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.flash);
      expect(dots, gun).toHaveLength(1);
      const dot = dots[0]!;
      if (dot.kind !== 'dot') throw new Error('not a dot');
      return dot;
    };
    const guns = Object.keys(GUNNER_ART) as GunId[];
    const spot = project(post, cam);
    // One scale for every gun: the sprite's px to the screen's.
    const scale = (flashOf('smg').x - spot.sx) / GUNNER_ART.smg.barrel.x;
    expect(scale).toBeGreaterThan(0);
    for (const gun of guns) {
      const f = flashOf(gun);
      expect(f.x - spot.sx, gun).toBeCloseTo(GUNNER_ART[gun].barrel.x * scale, 6);
      // Higher on screen as the barrel is higher on the sprite, by the same scale.
      const up = GUNNER_ART[gun].barrel.y - GUNNER_ART.smg.barrel.y;
      expect(flashOf('smg').y - f.y, gun).toBeCloseTo(up * scale, 6);
    }
    // The sniper's long barrel reaches further than the pistol held out.
    expect(flashOf('sniper').x).toBeGreaterThan(flashOf('pistol').x);
    // And a pistol's flash is smaller than an LMG's, sized to the gun (ID-088), once flared.
    expect(flashOf('pistol', FLASH.rise).r).toBeLessThan(flashOf('lmg', FLASH.rise).r);
  });

  it('shows a real shot at full flash on the first frame after the step that fired it', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene } = fight();
    const game = newGame();
    const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    const d = h.defenders[0]!;
    const post = h.posts[d.postId]!;
    h.toSpawn = 0;
    h.enemies = [{ ...scene.enemies[0]!, x: post.x + 300 }];
    d.nextShotAt = 0;
    const fired = tick(h, STEP);
    expect(fired.shots.map((k) => k.owner)).toEqual([d.id]);
    const flashes = (t: Scene) =>
      geometry(cam, t).dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.flash);
    const first = flashes(fired);
    expect(first).toHaveLength(1);
    expect(first[0]!.kind === 'dot' && first[0]!.alpha).toBe(1);
    // Still showing, fading, on the next frame: about MUZZLE_FLASH in all.
    expect(flashes(tick(fired, STEP))).toHaveLength(1);
  });

  it('flashes at a walking defender and starts their bullet at a standing height', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, d, target } = fight();
    const walker = { ...d, walking: true, x: 300, y: 500 };
    const g = geometry(cam, {
      ...scene,
      posts: [],
      defenders: [walker],
      time: 1,
      shots: [{ owner: d.id, at: 1 }],
      bullets: [flying(walker, target, 30)],
    });
    const flash = g.dots.find((m) => m.kind === 'dot' && m.colour === PUFF.flash);
    expect(flash).toBeDefined();
    const feet = project(walker, cam).sy;
    if (flash?.kind !== 'dot') throw new Error('not a dot');
    // Up at the weapon, well under a tower's height.
    expect(feet - flash.y).toBeGreaterThan(5);
    expect(feet - flash.y).toBeLessThan(30);
    const s = bulletShape(
      { ...scene, posts: [], defenders: [walker] },
      flying(walker, target, 30),
      cam,
    );
    expect(feet - s.tail.sy).toBeGreaterThan(5);
    expect(feet - s.tail.sy).toBeLessThan(30);
  });

  it("flashes at a turret's barrel when it fires", () => {
    const built = buildTurret(
      newBase(),
      stockOf({ scrap: 99, wood: 99, metal: 0, concrete: 0 }),
      true,
      'tower',
      0,
      5,
    );
    if (!built.ok) throw new Error(built.code);
    const { turrets, layers } = layoutOf(built.base);
    const { scene } = fight();
    const g = geometry(
      { x: 0, y: 0, zoom: 1 },
      { ...scene, layers, turrets, time: 2, shots: [{ owner: `turret:${turrets[0]!.id}`, at: 2 }] },
    );
    expect(g.dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.flash)).toHaveLength(1);
  });

  it('a hit puffs blood at body height, a miss kicks dust on the ground; both fade out', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene } = fight();
    const impacts = [
      { x: 900, y: 300, hit: true, at: 1 },
      { x: 1100, y: 500, hit: false, at: 1 },
    ];
    const g = geometry(cam, { ...scene, enemies: [], time: 1.05, impacts });
    const blood = g.dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.blood);
    const dust = g.dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.dust);
    expect(blood.length).toBeGreaterThan(0);
    expect(dust.length).toBeGreaterThan(0);
    const lowest = (ds: typeof blood) => Math.max(...ds.map((m) => (m.kind === 'dot' ? m.y : 0)));
    // Blood sits well up the body; dust hugs the ground.
    expect(project({ x: 900, y: 300 }, cam).sy - lowest(blood)).toBeGreaterThan(5);
    expect(project({ x: 1100, y: 500 }, cam).sy - lowest(dust)).toBeLessThan(5);
    expect(g.alpha).toBe(1);
    const gone = geometry(cam, { ...scene, enemies: [], time: 1 + IMPACT_FLASH, impacts });
    expect(gone.dots).toEqual([]);
  });

  it('keeps the melee slash: one short line across the enemy, no bullet marks', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const { scene, target } = fight();
    const g = geometry(cam, {
      ...scene,
      strikes: [{ x: target.x, y: target.y, at: 0, owner: 'a' }],
    });
    expect(g.lines).toHaveLength(1);
    expect(g.dots).toEqual([]);
  });

  it('keeps every effect at least 1 px on screen at 0.5× zoom, and scales it up at 2×', () => {
    const { scene, d, post, target } = fight();
    const busy = (zoom: number) =>
      geometry(
        { x: 0, y: 0, zoom },
        {
          ...scene,
          time: 1,
          bullets: [flying(post, target, 100)],
          shots: [{ owner: d.id, at: 1 }],
          impacts: [{ x: 900, y: 300, hit: true, at: 1 }],
        },
      );
    const small = busy(0.5);
    const big = busy(2);
    // The fixed frame's zoom at 1280×720 (ID-064), about 0.98×, keeps the minimum too.
    const framed = busy(frameCamera({ w: 1280, h: 720 }).zoom);
    for (const m of [...small.marks, ...framed.marks]) {
      if (m.kind === 'dot') expect(m.r).toBeGreaterThanOrEqual(1);
      if (m.kind === 'line') expect(m.width).toBeGreaterThanOrEqual(1);
    }
    const sizes = (g: typeof small) => g.dots.map((m) => (m.kind === 'dot' ? m.r : 0));
    sizes(big).forEach((r, i) => expect(r).toBeGreaterThan(sizes(small)[i]!));
  });

  describe('easy to see, bullets not beams (ID-070)', () => {
    const SPARK = '#ffffff';
    const FRAME = 1 / 60;
    type Paint = {
      op: 'fill' | 'stroke';
      style: unknown;
      width: number;
      path: [number, number][];
    };
    /** Every fill and stroke `drawScene` makes, in order, with its style and path. */
    function paints(scene: Scene, cam: Camera): Paint[] {
      const r = recorder();
      const out: Paint[] = [];
      let path: [number, number][] = [];
      const ctx = r.ctx as unknown as Record<string, unknown> & {
        fillStyle: unknown;
        strokeStyle: unknown;
        lineWidth: number;
      };
      Object.assign(ctx, {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        beginPath: () => (path = []),
        moveTo: (x: number, y: number) => path.push([x, y]),
        lineTo: (x: number, y: number) => path.push([x, y]),
        fill: () => out.push({ op: 'fill', style: ctx.fillStyle, width: 0, path }),
        stroke: () =>
          out.push({ op: 'stroke', style: ctx.strokeStyle, width: ctx.lineWidth, path }),
      });
      drawScene(r.ctx, r.art, scene, cam, VIEW);
      return out;
    }
    const gap = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);

    it('draws the head as a white capsule over a darker, wider backing, with no rim on the tail', () => {
      const cam = frameCamera({ w: 1280, h: 720 });
      const { scene, post, target } = fight();
      const p = paints({ ...scene, bullets: [flying(post, target, 200)] }, cam);
      const strokes = p.filter((x) => x.op === 'stroke');
      const backing = strokes.findIndex((x) => x.style === BULLET.head.backing);
      const head = strokes.findIndex((x) => x.style === PUFF.slug);
      expect(backing).toBeGreaterThanOrEqual(0);
      expect(head).toBeGreaterThan(backing);
      const w = strokes[head]!.width;
      expect(w).toBeCloseTo(Math.max(1.5, BULLET.head.w * cam.zoom), 9);
      expect(strokes[backing]!.width).toBeCloseTo(w + 2 * BULLET.head.edge, 9);
      // A capsule (round caps add half its width at each end) BULLET.head.len long.
      const [a, b] = strokes[head]!.path;
      expect(gap(a!, b!) + w).toBeCloseTo(BULLET.head.len * cam.zoom, 6);
      // Those are the bullet's only strokes: nothing outlines the tail.
      expect(strokes).toHaveLength(2);
    });

    it('thins the tail from the head to a point, with its shadow on the ground under it', () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      const b = flying(post, target, 200);
      const p = paints({ ...scene, bullets: [b] }, cam);
      const quads = p.filter((x) => x.op === 'fill' && x.path.length === 4);
      const shadow = quads.find((x) => x.style === BULLET.shadow.colour);
      const tail = quads.find((x) => typeof x.style !== 'string');
      if (!shadow || !tail) throw new Error('no tail or shadow');
      // Points: head side, tail side, tail other side, head other side.
      const widths = (q: Paint) => [gap(q.path[0]!, q.path[3]!), gap(q.path[1]!, q.path[2]!)];
      expect(widths(tail)[0]).toBeCloseTo(BULLET.head.w, 9);
      expect(widths(tail)[1]).toBeCloseTo(BULLET.tail.end, 9);
      expect(widths(shadow)[0]).toBeCloseTo(BULLET.shadow.w, 9);
      expect(widths(shadow)[1]).toBeCloseTo(BULLET.tail.end, 9);
      // The shadow lies on the ground, the tail up in the air above it.
      const s = bulletShape(scene, b, cam);
      // Its head end is centred on the ground under the bullet's head.
      expect((shadow.path[0]![1] + shadow.path[3]![1]) / 2).toBeCloseTo(s.groundHead.sy, 9);
      expect(s.groundHead.sy - s.head.sy).toBeGreaterThan(5);
      expect(p.indexOf(shadow)).toBeLessThan(p.indexOf(tail));
    });

    it.each([
      [undefined, 1],
      [1, 1],
      [2, 2],
      [3, 2],
    ])('at game speed %s the tail is the tracer plus %s frame(s) of flight', (pace, frames) => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      const b = flying(post, target, 300);
      const s = bulletShape({ ...scene, pace }, b, cam);
      expect(s.length).toBeCloseTo(WEAPONS.pistol.tracer.length + 1800 * FRAME * frames, 9);
    });

    it.each([1, 3])(
      'carries the head on smoothly between the fight steps at %s×, so it never jumps',
      (pace) => {
        const cam = { x: 0, y: 0, zoom: 1 };
        const { scene } = fight();
        const game = newGame();
        const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
        const d = h.defenders[0]!;
        const post = h.posts[d.postId]!;
        h.toSpawn = 0;
        // Straight across the field and far: every frame below is mid-flight.
        h.enemies = [{ ...scene.enemies[0]!, x: post.x + 700, y: post.y }];
        d.nextShotAt = 0;
        let t = tick(h, STEP);
        const heads: number[] = [];
        for (let f = 0; f < 6; f++) {
          t = tick(t, pace * FRAME);
          const b = t.bullets[0]!;
          heads.push(bulletShape({ ...t, pace }, b, cam).head.sx);
        }
        // The sim moves bullets a whole step at a time (0 or 2 frames' travel at 1×); drawn,
        // each frame moves the head the same distance: its speed over one frame (across the
        // screen, the share of it along x, as the gun's spread turns it a little).
        const { speed, dx } = t.bullets[0]!;
        for (let i = 1; i < heads.length; i++) {
          expect(heads[i]! - heads[i - 1]!).toBeCloseTo(speed * dx * pace * FRAME * cam.zoom, 6);
        }
      },
    );

    it('never carries the head past the aimed spot before it gets there, nor past its flight', () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      const flat = { x: target.x, y: post.y };
      const near = flying(post, flat, 395);
      const at = (b: Bullet) => bulletShape({ ...scene, acc: STEP }, b, cam).head.sx;
      // Aimed 400 px out: 5 px short, it is drawn at the aimed spot, not 60 px past it.
      expect(at(near)).toBeCloseTo(project(flat, cam).sx, 9);
      // A miss flies on past the aim, but no further than it has left to fly.
      const last = { ...flying(post, flat, 450), left: 7 };
      expect(at(last)).toBeCloseTo(project({ x: last.x + 7, y: last.y }, cam).sx, 9);
    });

    it('never trails back past the muzzle, so a fresh shot draws no line to the shooter', () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      const s = bulletShape(scene, flying(post, { x: target.x, y: post.y }, 5), cam);
      expect(s.length).toBeCloseTo(5, 9);
      expect(Math.abs(s.head.sx - s.tail.sx)).toBeCloseTo(5, 6);
    });

    it('joins shooter and a close target only while the bullet is still short of it', () => {
      // An enemy at the wall, 60 px out: for the frame or two the bullet takes, its tail
      // runs from the muzzle to the head (a point-blank flicker); once it lands it is gone.
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post } = fight();
      const close = { x: post.x + 60, y: post.y };
      const s = bulletShape(scene, flying(post, close, 40), cam);
      expect(s.length).toBeCloseTo(40, 9);
      expect(s.head.sx).toBeLessThan(project(close, cam).sx);
    });

    it("lays every shadow and backing of a shotgun's pellets under every pellet's tail and head", () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      const fan = [-40, -20, 0, 20, 40].map((dy) =>
        flying(post, { x: target.x, y: target.y + dy }, 60, WEAPONS.shotgun.tracer),
      );
      const p = paints({ ...scene, bullets: fan }, cam);
      const under = p.flatMap((x, i) =>
        x.style === BULLET.shadow.colour || x.style === BULLET.head.backing ? [i] : [],
      );
      const over = p.flatMap((x, i) =>
        x.style === PUFF.slug ||
        (x.op === 'fill' && x.path.length === 4 && typeof x.style !== 'string')
          ? [i]
          : [],
      );
      expect(under).toHaveLength(fan.length * 2);
      expect(over).toHaveLength(fan.length * 2);
      expect(Math.max(...under)).toBeLessThan(Math.min(...over));
    });

    it('points the muzzle flash along the shot, lit for at least one 60 fps frame at 3×', () => {
      expect(MUZZLE_FLASH).toBeGreaterThan(3 * FRAME);
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, d } = fight();
      const shot = { ...scene, enemies: [], time: 1, shots: [{ owner: d.id, at: 1 }] };
      /** Which way the flash's main flame points: from its back, at the barrel, to its tip. */
      const pointing = (s: Scene) => {
        const flames = paints(s, cam).filter((x) => x.style === FLASH_STYLE.pistol.edge);
        expect(flames).toHaveLength(1);
        const [back, , tip] = flames[0]!.path;
        return Math.atan2(tip![1] - back![1], tip![0] - back![0]);
      };
      // Ahead, into the field, with no bullet; turned up to `FLASH.spin` per shot.
      expect(Math.abs(pointing(shot))).toBeLessThanOrEqual(FLASH.spin + 1e-9);
      // Aimed off to one side, it turns with the shot (its newest bullet).
      const post = scene.posts[d.postId]!;
      const b = { ...flying(post, { x: post.x + 300, y: post.y + 300 }, 20), owner: d.id };
      const p0 = project(post, cam);
      const p1 = project({ x: post.x + b.dx, y: post.y + b.dy }, cam);
      const want = Math.atan2(p1.sy - p0.sy, p1.sx - p0.sx);
      expect(want).toBeGreaterThan(0.2);
      expect(Math.abs(pointing({ ...shot, bullets: [b] }) - want)).toBeLessThanOrEqual(
        FLASH.spin + 1e-9,
      );
    });

    describe('the muzzle flash (ID-088)', () => {
      const at = { sx: 100, sy: 100 };
      const CAM1 = { x: 0, y: 0, zoom: 1 };
      const guns = Object.keys(FLASH_STYLE) as (keyof typeof FLASH_STYLE)[];
      const tipOf = (f: ReturnType<typeof flashShape>) => f.flames[0]![2]!;
      const reach = (f: ReturnType<typeof flashShape>) =>
        Math.hypot(tipOf(f).sx - at.sx, tipOf(f).sy - at.sy);

      it('adds light: every part of it is drawn lighter, and the canvas is put back after', () => {
        const { scene, d } = fight();
        const r = recorder();
        const ctx = r.ctx as unknown as Record<string, unknown> & {
          fillStyle: unknown;
          globalCompositeOperation: string;
        };
        const fills: { style: unknown; comp: string }[] = [];
        Object.assign(ctx, {
          fillStyle: '',
          globalCompositeOperation: 'source-over',
          fill: () => fills.push({ style: ctx.fillStyle, comp: ctx.globalCompositeOperation }),
        });
        const shot = { ...scene, time: 1, shots: [{ owner: d.id, at: 1 }] };
        drawScene(r.ctx, r.art, shot, CAM1, VIEW);
        // Its halo (a gradient), then its flames, their hot centres and the white-hot dot.
        const flames = fills.findIndex((x) => x.style === FLASH_STYLE.pistol.edge);
        expect(flames).toBeGreaterThan(0);
        const flash = fills.slice(flames - 1, flames + 3);
        expect(flash.map((x) => (typeof x.style === 'string' ? x.style : 'glow'))).toEqual([
          'glow',
          FLASH_STYLE.pistol.edge,
          FLASH.centre,
          FLASH.white,
        ]);
        expect(flash.every((x) => x.comp === 'lighter')).toBe(true);
        // Put back after: whatever is drawn next covers as usual.
        expect(fills[flames + 3]?.comp ?? ctx.globalCompositeOperation).toBe('source-over');
        expect(ctx.globalCompositeOperation).toBe('source-over');
      });

      it('rolls its own look each shot from the seeded RNG, the same on a replay', () => {
        const look = (seed: number) => flashShape(at, 0, 0.1, FLASH_STYLE.rifle, seed, CAM1);
        expect(look(7)).toEqual(look(7));
        const tips = new Set(
          Array.from({ length: 30 }, (_, i) => {
            const t = tipOf(look(i));
            return `${t.sx.toFixed(2)},${t.sy.toFixed(2)}`;
          }),
        );
        expect(tips.size).toBe(30);
        // Turned and sized only a little: it still points along the shot.
        for (let i = 0; i < 30; i++) {
          const t = tipOf(look(i));
          expect(Math.abs(Math.atan2(t.sy - at.sy, t.sx - at.sx))).toBeLessThanOrEqual(
            FLASH.spin + 1e-9,
          );
        }
        // Each flame's length rolls within its range, with the whole flash's size: an SMG's
        // spikier than the rest.
        expect(FLASH_STYLE.smg.roll).toBeGreaterThan(FLASH.tongue);
        for (const g of guns) {
          const style = FLASH_STYLE[g];
          const spread = style.roll ?? FLASH.tongue;
          const len = style.tongues[0]![1];
          const reaches = Array.from({ length: 200 }, (_, i) =>
            reach(flashShape(at, 0, FLASH.rise, style, i, CAM1)),
          );
          expect(Math.max(...reaches), g).toBeLessThanOrEqual(
            len * (1 + FLASH.size) * (1 + spread) + 1e-9,
          );
          expect(Math.min(...reaches), g).toBeGreaterThanOrEqual(
            len * (1 - FLASH.size) * (1 - spread) - 1e-9,
          );
          // And it really varies: the longest well past the shortest.
          expect(Math.max(...reaches) / Math.min(...reaches), g).toBeGreaterThan(1 + spread);
        }
        // In the fight: one scene draws the same twice; another shot draws another flash.
        const { scene, d } = fight();
        const flames = (s: Scene) =>
          paints(s, CAM1)
            .filter((x) => x.style === FLASH_STYLE.pistol.edge)
            .map((x) => x.path);
        const first = { ...scene, time: 1.02, shots: [{ owner: d.id, at: 1 }] };
        const next = { ...scene, time: 1.52, shots: [{ owner: d.id, at: 1.5 }] };
        expect(flames(first)).toEqual(flames(first));
        expect(flames(first)).not.toEqual(flames(next));
      });

      it("fits each gun: sized and shaped for it, and a turret's unlike a survivor's", () => {
        const len = (g: keyof typeof FLASH_STYLE) => FLASH_STYLE[g].tongues[0]![1];
        expect(len('pistol')).toBeLessThan(len('smg'));
        expect(len('smg')).toBeLessThan(len('rifle'));
        expect(len('rifle')).toBeLessThan(len('sniper'));
        // An SMG's thinner than a pistol's; a sniper's a needle, thinner than a rifle's.
        const width = (g: keyof typeof FLASH_STYLE) => FLASH_STYLE[g].tongues[0]![2];
        expect(width('smg')).toBeLessThan(width('pistol'));
        expect(width('sniper')).toBeLessThan(width('rifle'));
        const halo = (g: keyof typeof FLASH_STYLE) => FLASH_STYLE[g].halo;
        for (const g of ['pistol', 'smg', 'rifle', 'sniper'] as const) {
          expect(halo(g)).toBeLessThan(halo('lmg'));
          expect(halo(g)).toBeLessThanOrEqual(halo('shotgun'));
        }
        // A shotgun's is a wide fan: three big flames forward, not one.
        const forward = FLASH_STYLE.shotgun.tongues.filter(
          ([off, l]) => Math.abs(off) < 0.5 && l > 5,
        );
        expect(forward).toHaveLength(3);
        // An LMG's main flame is the broadest of any gun, bar the Hand Cannon's short, fat
        // blast (ID-135), which is broader but shorter.
        expect(FLASH_STYLE.handcannon.tongues[0]![1]).toBeLessThan(FLASH_STYLE.lmg.tongues[0]![1]);
        for (const g of guns) {
          if (g !== 'lmg' && g !== 'handcannon' && g !== 'wallGun')
            expect(FLASH_STYLE[g].tongues[0]![2]).toBeLessThanOrEqual(
              FLASH_STYLE.lmg.tongues[0]![2],
            );
        }
        // A turret's is a cold cross, with a flame out the back: no survivor's is.
        for (const g of guns) {
          if (g === 'turret') continue;
          expect(FLASH_STYLE[g].edge).not.toBe(FLASH_STYLE.turret.edge);
          expect(FLASH_STYLE[g].tongues.some(([off]) => Math.abs(off) > 3)).toBe(false);
        }
        expect(FLASH_STYLE.turret.tongues.some(([off]) => Math.abs(off) > 3)).toBe(true);
        // The same roll draws a pistol's smaller than a shotgun's.
        const pistol = flashShape(at, 0, 0.1, FLASH_STYLE.pistol, 3, CAM1);
        const shotgun = flashShape(at, 0, 0.1, FLASH_STYLE.shotgun, 3, CAM1);
        expect(pistol.halo).toBeLessThan(shotgun.halo);
        expect(pistol.flames).toHaveLength(3);
        expect(shotgun.flames).toHaveLength(5);
      });

      it('the Wall Machine Gun flashes in gunfire, bigger than any squad gun (ID-280)', () => {
        const { scene } = fight();
        const p = paints(
          { ...scene, taken: ['wall-machine-gun'], time: 2, shots: [{ owner: WALL_GUN, at: 2 }] },
          CAM1,
        );
        expect(p.filter((x) => x.style === FLASH_STYLE.wallGun.edge)).toHaveLength(1);
        expect(p.filter((x) => x.style === FLASH_STYLE.turret.edge)).toHaveLength(0);
        // The same roll draws it longer and with a wider glow than every squad gun's.
        const big = flashShape(at, 0, 0.1, FLASH_STYLE.wallGun, 3, CAM1);
        for (const g of guns) {
          if (g === 'wallGun' || g === 'turret') continue;
          const f = flashShape(at, 0, 0.1, FLASH_STYLE[g], 3, CAM1);
          expect(reach(big), g).toBeGreaterThan(reach(f));
          expect(big.halo, g).toBeGreaterThan(f.halo);
        }
      });

      it("draws a turret's flash in its own colour", () => {
        const built = buildTurret(
          newBase(),
          stockOf({ scrap: 99, wood: 99, metal: 0, concrete: 0 }),
          true,
          'tower',
          0,
          5,
        );
        if (!built.ok) throw new Error(built.code);
        const { turrets, layers } = layoutOf(built.base);
        const { scene } = fight();
        const p = paints(
          {
            ...scene,
            layers,
            turrets,
            time: 2,
            shots: [{ owner: `turret:${turrets[0]!.id}`, at: 2 }],
          },
          CAM1,
        );
        expect(p.filter((x) => x.style === FLASH_STYLE.turret.edge)).toHaveLength(1);
        expect(p.filter((x) => x.style === FLASH_STYLE.pistol.edge)).toHaveLength(0);
      });

      it('flares up at full brightness, then shrinks and fades fast to nothing', () => {
        const shape = (age: number) => flashShape(at, 0, age, FLASH_STYLE.rifle, 5, CAM1);
        expect(shape(0).alpha).toBe(1);
        expect(shape(FLASH.rise * 0.99).alpha).toBe(1);
        expect(reach(shape(0))).toBeLessThan(reach(shape(FLASH.rise)));
        expect(shape(0).halo).toBeLessThan(shape(FLASH.rise).halo);
        const later = [0.3, 0.5, 0.7, 0.9].map(shape);
        later.reduce((a, b) => {
          expect(b.alpha).toBeLessThan(a.alpha);
          expect(reach(b)).toBeLessThan(reach(a));
          return b;
        }, shape(FLASH.rise));
        expect(shape(0.5).alpha).toBeLessThan(0.5);
        expect(shape(0.999).alpha).toBeLessThan(0.001);
        // Its glow is full through the flare, then goes before the flames: an ember, not a smudge.
        expect(shape(0).glow).toBe(1);
        for (const age of [0.3, 0.5, 0.7]) {
          expect(shape(age).glow).toBeLessThan(shape(age).alpha);
          expect(shape(age).glow).toBeCloseTo(shape(age).alpha ** 1.5, 9);
        }
      });

      it('reads from 0.5× to 2× zoom: in proportion, never under the smallest effect size', () => {
        for (const g of guns) {
          const half = flashShape(at, 0, 0.5, FLASH_STYLE[g], 9, { ...CAM1, zoom: 0.5 });
          const one = flashShape(at, 0, 0.5, FLASH_STYLE[g], 9, CAM1);
          const two = flashShape(at, 0, 0.5, FLASH_STYLE[g], 9, { ...CAM1, zoom: 2 });
          expect(reach(two) / reach(one), g).toBeCloseTo(2, 6);
          expect(reach(half), g).toBeGreaterThanOrEqual(1.5);
          expect(half.halo, g).toBeGreaterThanOrEqual(1.5);
          expect(half.core, g).toBeGreaterThanOrEqual(1.5);
          // Its main flame keeps a point, so it still shows which way the shot went.
          expect(reach(half), g).toBeGreaterThanOrEqual(FLASH.reach - 1e-9);
          for (const f of half.flames) {
            // Every flame at least the smallest effect across.
            expect(Math.hypot(f[1]!.sx - f[3]!.sx, f[1]!.sy - f[3]!.sy), g).toBeGreaterThanOrEqual(
              1.5 - 1e-9,
            );
          }
        }
      });

      it("stays clear of the next survivor's flash along the wall, for shots across the field", () => {
        // The closest two posts survivors fire from: a wall walk's spots, side by side.
        const step = SEGMENT_HEIGHT / WALK_SPOTS;
        const gap = project({ x: 0, y: step }, CAM1).sy - project({ x: 0, y: 0 }, CAM1).sy;
        expect(gap).toBeGreaterThan(0);
        // Shots up to 0.4 rad off straight across on screen: an enemy up to 0.7× as far off
        // the shooter's row as it is out in the field.
        const aim = 0.4;
        // The Wall Machine Gun stands alone mid-wall, not between two survivors' posts.
        for (const g of guns.filter((x) => x !== 'wallGun')) {
          const style = FLASH_STYLE[g];
          const roll = style.roll ?? FLASH.tongue;
          // The most any flame can reach up or down: its longest roll, at its steepest turn,
          // plus half its widest width.
          const bound = Math.max(
            ...style.tongues.map(([off, len, w]) => {
              let steep = 0;
              for (let a = -aim - FLASH.spin; a <= aim + FLASH.spin + 1e-9; a += 0.01) {
                steep = Math.max(steep, Math.abs(Math.sin(a + off)));
              }
              const big = 1 + FLASH.size;
              return len * big * (1 + roll) * steep + Math.max(w * big, 1.5) / 2;
            }),
          );
          // One reaching down and the next reaching up still leave a gap between them.
          expect(bound * 2, g).toBeLessThan(gap);
          // And the bound holds for real flashes at their biggest (the end of the flare).
          for (let seed = 0; seed < 60; seed++) {
            for (const turn of [-aim, 0, aim]) {
              const f = flashShape(at, turn, FLASH.rise, style, seed, CAM1);
              for (const p of f.flames.flat()) {
                expect(Math.abs(p.sy - at.sy), g).toBeLessThanOrEqual(bound + 1e-9);
              }
            }
          }
        }
      });
    });

    it("sorts each of a shooter's shots on its own: only one shot's pellets draw together", () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene, post, target } = fight();
      // Two shots in the air from one gun: one just fired, one far out.
      const shots = [60, 300].map((f) => flying(post, target, f));
      const p = paints({ ...scene, bullets: shots }, cam);
      const backings = p.flatMap((x, i) => (x.style === BULLET.head.backing ? [i] : []));
      const heads = p.flatMap((x, i) => (x.style === PUFF.slug ? [i] : []));
      expect(backings).toHaveLength(2);
      expect(heads).toHaveLength(2);
      // Each shot's backing then head, not both backings first.
      expect(backings[1]).toBeGreaterThan(heads[0]!);
    });

    it('takes every tracer colour as #rrggbb, so its fade stops are real colours', () => {
      const guns = [...Object.values(WEAPONS).flatMap((w) => ('tracer' in w ? [w] : [])), TURRET];
      for (const g of guns) expect(g.tracer.colour).toMatch(/^#[0-9a-f]{6}$/i);
    });

    it('flashes a white spark on the body for a hit, not a miss, shrinking and fading', () => {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { scene } = fight();
      const sparks = (time: number, hit: boolean) =>
        geometry(cam, {
          ...scene,
          enemies: [],
          time,
          impacts: [{ x: 900, y: 300, hit, at: 1 }],
        }).dots.flatMap((m) => (m.kind === 'dot' && m.colour === SPARK ? [m] : []));
      const fresh = sparks(1, true);
      expect(fresh).toHaveLength(1);
      expect(fresh[0]!.alpha).toBe(1);
      // At body height, not on the ground.
      expect(project({ x: 900, y: 300 }, cam).sy - fresh[0]!.y).toBeGreaterThan(5);
      const later = sparks(1 + IMPACT_FLASH * 0.2, true);
      expect(later).toHaveLength(1);
      expect(later[0]!.alpha).toBeLessThan(1);
      expect(later[0]!.r).toBeLessThan(fresh[0]!.r);
      expect(sparks(1 + IMPACT_FLASH * 0.45, true)).toEqual([]);
      expect(sparks(1, false)).toEqual([]);
    });
  });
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

describe('the horde-only fight (ID-068)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  const squadScene = (n: number): Scene => {
    const g = newGame('horde');
    const roster = Array.from({ length: n }, (_, i) => ({ ...recruit(i + 1), xp: 0 }));
    return startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: n } }, 7, 0);
  };

  it('draws no tower, ground post or wall-walk platform: survivors stand on bare ground', () => {
    const r = recorder();
    drawScene(r.ctx, r.art, squadScene(SQUAD_CAP), frameCamera({ w: 1280, h: 720 }), {
      w: 1280,
      h: 720,
    });
    const all = [...r.drawn, ...r.textured];
    for (const id of [
      'tower',
      'ground-post',
      'turret-lit',
      'turret-dark',
      'turret-jammed',
    ] as const) {
      expect(all).not.toContain(id);
    }
    expect(r.textured).not.toContain(BASE_ART.walk.top);
    // Each survivor's sprite is drawn, in their own look (ID-074).
    const scene = squadScene(SQUAD_CAP);
    const own = scene.defenders.map((d) => GUNNER_LOOKS[lookOf(d.id)]!.pistol.idle);
    expect(new Set(own).size).toBe(4);
    expect(r.drawn.filter((id) => id.startsWith('gunner-')).sort()).toEqual(own.sort());
  });

  it("sits each HP bar wholly over its sprite's head, a survivor's and an enemy's (ID-069)", () => {
    const scene = squadScene(1);
    const survivor = scene.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const enemy: Enemy = {
      id: 9,
      kind: 'brute',
      x: 1000,
      y: survivor.y,
      hp: 5,
      maxHp: 20,
      nextAttackAt: 0,
      inCamp: false,
      stunnedUntil: 0,
      vx: 0,
      vy: 0,
      climbUntil: 0,
      climbed: false,
    };
    const r = recorder();
    const tops = new Map<string, number>();
    const rects: { x: number; y: number; w: number; h: number }[] = [];
    Object.assign(r.ctx as unknown as Record<string, unknown>, {
      drawImage: (img: { id: ArtId }, _x: number, y: number) =>
        tops.set(img.id, Math.min(tops.get(img.id) ?? Infinity, y)),
      fillRect: (x: number, y: number, w: number, h: number) => rects.push({ x, y, w, h }),
    });
    drawScene(r.ctx, r.art, { ...scene, enemies: [enemy] }, cam, { w: 1280, h: 720 });
    const barOver = (sx: number) =>
      rects.filter((b) => b.x < sx && b.x + b.w > sx && b.w < 60 && b.h < 10);
    for (const [id, who] of [
      ['gunner-pistol-idle', survivor],
      ['brute-walk-b', enemy],
    ] as const) {
      const top = tops.get(id);
      expect(top, id).toBeDefined();
      const bars = barOver(project(who, cam).sx);
      expect(bars.length, id).toBeGreaterThan(0);
      for (const b of bars) expect(b.y + b.h, id).toBeLessThanOrEqual(top! + 1e-6);
    }
  });

  it('draws a survivor aiming while they fire and at rest once they stop (ID-069)', () => {
    const scene = squadScene(2);
    const [a, b] = scene.defenders;
    const anim = new Animator();
    const at = (time: number, shots: Scene['shots'] = []) => {
      const r = recorder();
      drawScene(
        r.ctx,
        r.art,
        { ...scene, time, shots },
        frameCamera({ w: 1280, h: 720 }),
        {
          w: 1280,
          h: 720,
        },
        null,
        null,
        null,
        anim,
      );
      return r.drawn.filter((id) => id.startsWith('gunner-'));
    };
    // a and b, in two different looks (ID-074).
    const [pa, pb] = [a!, b!].map((d) => GUNNER_LOOKS[lookOf(d.id)]!.pistol);
    expect(pa!.idle).not.toBe(pb!.idle);
    // Survivor a fires at 1, their next shot due at 1.5; b never fires.
    a!.nextShotAt = 1.5;
    expect(at(1, [{ owner: a!.id, at: 1 }]).sort()).toEqual([pa!.aim, pb!.idle].sort());
    expect(at(1.5 + ANIM.aim.hold)).toContain(pa!.aim);
    // No shot when the gun was ready: nothing was in range, so the gun drops.
    expect(at(1.5 + ANIM.aim.hold + 0.1).sort()).toEqual([pa!.idle, pb!.idle].sort());
    expect(b!.id).not.toBe(a!.id);
  });

  it('only the survivor who throws a Frag Grenade plays the throw, then goes back (ID-119)', () => {
    const scene = squadScene(2);
    const [a, b] = scene.defenders;
    const anim = new Animator();
    const grenade = { by: a!.id, fromX: a!.x, fromY: a!.y, x: 900, y: 300, at: 1, lands: 1.6 };
    const cam = frameCamera({ w: 1280, h: 720 });
    const feet = project({ x: a!.x, y: a!.y }, cam);
    const at = (time: number, shots: Scene['shots'] = []) => {
      const g = { ...grenade, burst: time >= grenade.lands };
      const { marks, dots } = geometry(cam, { ...scene, time, shots, grenades: [g] }, anim);
      return {
        sprites: marks
          .flatMap((m) => (m.kind === 'art' && m.id.startsWith('gunner-') ? [m.id] : []))
          .sort(),
        balls: dots.flatMap((m) => (m.kind === 'dot' && m.colour === '#8a9a4a' ? [m] : [])),
        flashes: dots.filter((m) => m.kind === 'dot' && m.colour === PUFF.flash).length,
      };
    };
    const [ta, tb] = [a!, b!].map((d) => THROW_LOOKS[lookOf(d.id)]!);
    const pb = GUNNER_LOOKS[lookOf(b!.id)]!.pistol;
    const pa = GUNNER_LOOKS[lookOf(a!.id)]!.pistol;
    expect(ta!.wind).not.toBe(tb!.wind);
    // The wind-up: the grenade is in the drawn-back hand, behind the head, not yet flying.
    const wind = at(1.05);
    expect(wind.sprites).toEqual([ta!.wind, pb.idle].sort());
    expect(wind.balls).toHaveLength(1);
    expect(wind.balls[0]!.x).toBeLessThan(feet.sx);
    expect(wind.balls[0]!.y).toBeLessThan(feet.sy - 20 * cam.zoom);
    // The release: the grenade leaves the open hand, ahead and up, not the feet.
    const release = at(1 + THROW.wind + 1e-6);
    expect(release.sprites).toEqual([ta!.release, pb.idle].sort());
    expect(release.balls).toHaveLength(1);
    expect(release.balls[0]!.x).toBeGreaterThan(feet.sx + 5 * cam.zoom);
    expect(release.balls[0]!.y).toBeLessThan(feet.sy - 20 * cam.zoom);
    // Only one ball at a time: the held one is the smaller, and gone once it flies.
    expect(wind.balls[0]!.r).toBeLessThan(release.balls[0]!.r);
    // Over: back to their own pose.
    expect(at(1 + THROW.total + 1e-6).sprites).toEqual([pa.idle, pb.idle].sort());
    // Firing mid-throw keeps the throw, with no muzzle flash (no gun in hand); b's still shows.
    const firing = at(1.3, [{ owner: a!.id, at: 1.3 }]);
    expect(firing.sprites).toContain(ta!.release);
    expect(firing.flashes).toBe(0);
    expect(at(1.3, [{ owner: b!.id, at: 1.3 }]).flashes).toBe(1);
    // A Molotov winds up as its bottle in the hand (ID-139), not a frag ball.
    const molotov = { ...grenade, item: 'molotov' as const, seconds: 4, burst: false };
    const bottle = geometry(cam, { ...scene, time: 1.05, grenades: [molotov] }, anim);
    expect(bottle.marks.some((m) => m.kind === 'art' && m.id === 'icon-molotov')).toBe(true);
    expect(bottle.dots.filter((m) => m.kind === 'dot' && m.colour === '#8a9a4a')).toHaveLength(0);
    // Out of a fight (no animator) nobody poses.
    const r = recorder();
    drawScene(
      r.ctx,
      r.art,
      { ...scene, time: 1.05, grenades: [{ ...grenade, burst: false }] },
      CAM,
      VIEW,
    );
    expect(r.drawn).not.toContain(ta!.wind);
  });

  it('a throw shows the wind-up, then the release, for its newest grenade only (ID-119)', () => {
    const g = (by: string, at: number) => ({ by, at });
    expect(throwFrame({ id: 's1' }, [], 1)).toBeNull();
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 0.99)).toBeNull();
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 1)).toBe('wind');
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 1 + THROW.wind - 1e-6)).toBe('wind');
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 1 + THROW.wind + 1e-6)).toBe('release');
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 1 + THROW.total - 1e-6)).toBe('release');
    expect(throwFrame({ id: 's1' }, [g('s1', 1)], 1 + THROW.total + 1e-6)).toBeNull();
    // Someone else's grenade is not theirs.
    expect(throwFrame({ id: 's2' }, [g('s1', 1)], 1.1)).toBeNull();
    // A new throw before the last one ends restarts it from the wind-up, never stuck.
    const many = [g('s1', 1), g('s1', 1.3)];
    expect(throwFrame({ id: 's1' }, many, 1.35)).toBe('wind');
    expect(throwFrame({ id: 's1' }, many, 1.5)).toBe('release');
    expect(throwFrame({ id: 's1' }, many, 1.3 + THROW.total + 1e-6)).toBeNull();
    // Six on the line share one grenade every `every` ÷ 6 s (the sim's pace): each throw poses
    // only its own thrower, and each throw is over before the next.
    const gap = CARD.frag.every / 6;
    expect(THROW.total).toBeLessThan(gap);
    const squad = ['s1', 's2', 's3', 's4', 's5', 's6'].map((id, i) => g(id, 1 + gap * i));
    const posing = (t: number) => squad.filter((x) => throwFrame({ id: x.by }, squad, t));
    for (let t = 0.9; t < 9; t += 0.05) expect(posing(t).length).toBeLessThanOrEqual(1);
    expect(THROW.wind).toBeLessThan(THROW.total);
    expect(THROW.total).toBeLessThan(CARD.frag.flight);
  });

  it('each survivor’s HP bar always shows, at least its readable size on screen, with a dark edge', () => {
    const r = recorder();
    const fills: { style: string; w: number; h: number }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    Object.assign(r.ctx, {
      fillRect: (_x: number, _y: number, w: number, h: number) =>
        fills.push({ style: ctx.fillStyle, w, h }),
    });
    const scene = squadScene(3);
    // Full HP and a small zoom: the bar still shows at its minimum size.
    drawScene(r.ctx, r.art, scene, { x: 0, y: 0, zoom: 0.5 }, VIEW);
    const backs = fills.filter((f) => f.style === '#c43b3b');
    expect(backs).toHaveLength(3);
    for (const b of backs) {
      expect(b.w).toBeGreaterThanOrEqual(SURVIVOR_BAR.min.w);
      expect(b.h).toBeGreaterThanOrEqual(SURVIVOR_BAR.min.h);
    }
    // The HP bar's edge (the ammo bar's, ID-143, is thinner).
    const hpEdge = (f: { style: string; w: number; h: number }) =>
      f.style === '#1b1a18' && f.w > SURVIVOR_BAR.min.w && f.h >= SURVIVOR_BAR.min.h;
    expect(fills.filter(hpEdge)).toHaveLength(3);
    // At the 1280×720 frame's zoom it is bigger than an enemy's bar.
    fills.length = 0;
    const cam = frameCamera({ w: 1280, h: 720 });
    drawScene(r.ctx, r.art, scene, cam, { w: 1280, h: 720 });
    const bar = fills.find((f) => f.style === '#c43b3b')!;
    expect(bar.w).toBeCloseTo(SURVIVOR_BAR.w * cam.zoom, 9);
    expect(bar.h).toBeGreaterThanOrEqual(5);
  });

  describe('ammo bar (ID-143)', () => {
    const shotgun: Held = { uid: 'pump', base: 'shotgun', rarity: 'common', affixes: [] };
    const smg: Held = { uid: 'smg', base: 'smg', rarity: 'common', affixes: [] };
    const holding = (d: Defender, primary: Held, rounds: number) => ({
      ...d,
      loadout: { ...d.loadout, primary },
      ammo: { ...d.ammo, primary: rounds },
    });
    const cam = frameCamera({ w: 1280, h: 720 });
    /** Every fill drawn, in order (`arc` for a reload pie's). */
    const fillsOf = (scene: Scene, at = cam) => {
      const r = recorder();
      const out: { style: string; x: number; y: number; w: number; h: number }[] = [];
      const ctx = r.ctx as unknown as { fillStyle: string };
      Object.assign(r.ctx, {
        arc: () => out.push({ style: 'arc', x: 0, y: 0, w: 0, h: 0 }),
        fillRect: (x: number, y: number, w: number, h: number) =>
          out.push({ style: ctx.fillStyle, x, y, w, h }),
        measureText: (t: string) => ({ width: t.length * 6 }),
      });
      drawScene(r.ctx, r.art, scene, at, { w: 1280, h: 720 });
      return out;
    };
    const AMBER = '#e8b04a';
    const DARK = '#4a443a';
    const ammoFills = (f: { style: string }) => f.style === AMBER || f.style === DARK;

    it('reads the primary over its magazine: a slot a shell for the Pump Shotgun, none without a gun', () => {
      const d = squadScene(1).defenders[0]!;
      expect(ammoLook(holding(d, smg, 15))).toEqual({ share: 0.5, slots: 0 });
      expect(ammoLook(holding(d, smg, 99))!.share).toBe(1);
      expect(ammoLook(holding(d, shotgun, 4))).toEqual({ share: 4 / 6, slots: 6 });
      const mags = { taken: ['extended-mags' as const], cardLevels: { 'extended-mags': 3 } };
      expect(ammoLook(holding(d, shotgun, 4), mags)).toEqual({ share: 4 / 12, slots: 12 });
      expect(ammoLook(holding(d, 'knife', 0))).toBeNull();
      const sidearm = { ...holding(d, smg, 15), ammo: { primary: 15, secondary: 0 } };
      expect(ammoLook(sidearm)).toEqual(ammoLook(holding(d, smg, 15)));
    });

    it('a Soldier’s bigger magazine with their guns fills the bar (ID-149)', () => {
      const d = squadScene(1).defenders[0]!;
      const ar: Held = { uid: 'ar', base: 'assault', rarity: 'common', affixes: [] };
      const soldier = { ...holding(d, ar, 30), job: 'soldier' as const, xp: xpForLevel(21) };
      const mag = magazineOf({ taken: [], cardLevels: {} }, ar, soldier);
      expect(mag).toBeGreaterThan(30);
      expect(ammoLook(soldier)).toEqual({ share: 30 / mag, slots: 0 });
      // Off their guns, the gun's own magazine.
      expect(
        ammoLook({ ...holding(d, smg, 15), job: 'soldier' as const, xp: xpForLevel(21) }),
      ).toEqual({ share: 0.5, slots: 0 });
    });

    it('draws under the HP bar, as wide, after every reload pie', () => {
      const base = squadScene(3);
      const [a, b, c] = base.defenders as [Defender, Defender, Defender];
      const reloading = {
        ...holding(b, smg, 0),
        reloadedAt: { primary: base.time + 1, secondary: 0 },
      };
      const scene = {
        ...base,
        defenders: [holding(a, shotgun, 4), reloading, holding(c, 'knife', 0)],
      };
      const fills = fillsOf(scene);
      const hp = fills.find((f) => f.style === '#c43b3b')!;
      // The shotgun's 6 slots, lit from the left, spanning the HP bar just under it.
      const slots = fills.filter(
        (f) => ammoFills(f) && Math.abs(f.y - fills.find(ammoFills)!.y) < 1e-9,
      );
      expect(slots.map((f) => f.style)).toEqual([AMBER, AMBER, AMBER, AMBER, DARK, DARK]);
      expect(slots[0]!.x).toBeCloseTo(hp.x, 9);
      expect(slots[5]!.x + slots[5]!.w).toBeCloseTo(hp.x + hp.w, 9);
      // Flush: the ammo bar's 1 px edge starts where the HP bar's 1 px edge ends.
      expect(slots[0]!.y - 1).toBeCloseTo(hp.y + hp.h + 1, 9);
      // The empty SMG: one dark bar; the knife: none. 6 + 1 + 1 (its zero-width fill).
      expect(fills.filter(ammoFills)).toHaveLength(8);
      // Every bar after the last pie, so a crowded neighbour's pie never covers one.
      const bars = fills.flatMap((f, i) => (ammoFills(f) || f.style === '#c43b3b' ? [i] : []));
      expect(Math.min(...bars)).toBeGreaterThan(fills.map((f) => f.style).lastIndexOf('arc'));
    });

    it("shows a full-game defender's only while their HP bar does", () => {
      const game = newGame();
      const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
      const d = holding(
        h.defenders.find((x) => h.posts.some((p) => p.id === x.postId))!,
        smg,
        15,
      );
      expect(fillsOf({ ...h, defenders: [d] }).filter(ammoFills)).toEqual([]);
      const hurt = fillsOf({ ...h, defenders: [{ ...d, hp: d.maxHp / 2 }] });
      expect(hurt.find((f) => f.style === DARK)!.w).toBeCloseTo(
        hurt.find((f) => f.style === '#c43b3b')!.w,
        9,
      );
    });

    it('lifts the name plate and its bubble box clear of both bars at any zoom', () => {
      const base = squadScene(1);
      const d = holding(base.defenders[0]!, shotgun, 6);
      const scene = { ...base, defenders: [d] };
      const said: Bubble = {
        ...{ by: d.id, event: 'reload', line: 'Reloading!', at: 0, x: d.x, y: d.y },
        ...{ postId: d.walking ? null : d.postId, plain: true },
      };
      for (const zoom of [0.5, 1, cam.zoom, 2]) {
        const at = { ...cam, zoom };
        const fills = fillsOf(scene, at);
        const plate = fills.find((f) => f.style === 'rgba(21, 23, 26, 0.6)' && f.h === PLATE_H)!;
        const top = Math.min(...fills.filter((f) => f.style === '#1b1a18').map((f) => f.y));
        expect(top - (plate.y + plate.h)).toBeCloseTo(NAME_TAG_GAP, 9);
        const box = bubbleTag(said, scene.layers, scene.posts, at, d.name.length * 6);
        expect(box.y1).toBeCloseTo(plate.y + plate.h, 9);
      }
    });
  });

  describe('name tags (ID-074)', () => {
    type Rect = { style: string; x: number; y: number; w: number; h: number };
    /** Every rect filled, every text drawn with where, and the order of images and texts. */
    const tagged = (scene: Scene, cam: Camera, build: BuildOverlay | null = null) => {
      const r = recorder();
      const rects: Rect[] = [];
      const texts: { text: string; x: number; y: number }[] = [];
      const order: string[] = [];
      const ctx = r.ctx as unknown as { fillStyle: string };
      Object.assign(r.ctx, {
        fillRect: (x: number, y: number, w: number, h: number) =>
          rects.push({ style: ctx.fillStyle, x, y, w, h }),
        fillText: (text: string, x: number, y: number) => {
          texts.push({ text, x, y });
          order.push(`text:${text}`);
        },
        measureText: (t: string) => ({ width: t.length * 6 }),
        drawImage: (img: { id: ArtId }) => order.push(img.id),
      });
      drawScene(r.ctx, r.art, scene, cam, { w: 1280, h: 720 }, build);
      return { rects, texts, order };
    };

    it("shows each survivor's roster name once, centred over them and wholly above their HP bar", () => {
      const scene = squadScene(SQUAD_CAP);
      const cam = frameCamera({ w: 1280, h: 720 });
      const { rects, texts } = tagged(scene, cam);
      const names = scene.defenders.map((d) => d.name);
      expect(names.every((n) => n.length > 0)).toBe(true);
      expect(texts.map((t) => t.text).sort()).toEqual([...names].sort());
      for (const d of scene.defenders) {
        const feet = project(d, cam);
        const text = texts.find((t) => t.text === d.name && Math.abs(t.x - feet.sx) < 1e-6);
        expect(text, d.name).toBeDefined();
        // Its plate holds the text; the bar's dark edge right under it, at the same x.
        const plate = rects.find(
          (p) => p.style === 'rgba(21, 23, 26, 0.6)' && p.y < text!.y && p.y + p.h > text!.y,
        )!;
        expect(plate, d.name).toBeDefined();
        // The nearest edge under the plate: the bars all draw in one pass (ID-143).
        const edge = rects
          .filter(
            (b) => b.style === '#1b1a18' && b.x < feet.sx && b.x + b.w > feet.sx && b.y > plate.y,
          )
          .sort((a, b) => a.y - b.y)[0]!;
        expect(edge, d.name).toBeDefined();
        expect(edge.y - (plate.y + plate.h)).toBeCloseTo(NAME_TAG_GAP, 9);
      }
    });

    it('draws the tags after every sprite, so nothing covers a name', () => {
      const { order } = tagged(squadScene(3), frameCamera({ w: 1280, h: 720 }));
      const lastImage = order.findLastIndex((o) => !o.startsWith('text:'));
      const firstText = order.findIndex((o) => o.startsWith('text:'));
      expect(firstText).toBeGreaterThan(lastImage);
    });

    it('tags a full-game defender over their title badge spot too, and none in the build scene', () => {
      const game = newGame();
      const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
      const cam = frameCamera({ w: 1280, h: 720 });
      const fight = tagged(h, cam);
      const shown = h.defenders.filter((d) => h.posts.some((p) => p.id === d.postId) || d.walking);
      expect(shown.length).toBeGreaterThan(0);
      expect(fight.texts.map((t) => t.text).sort()).toEqual(shown.map((d) => d.name).sort());
      const overlay: BuildOverlay = {
        selected: null,
        hover: null,
        ghosts: { slots: [], lines: [] },
      };
      const build = tagged(h, cam, overlay);
      for (const d of h.defenders) expect(build.texts.map((t) => t.text)).not.toContain(d.name);
    });

    it('names every defender by name alone, whatever their level: titles are parked (ID-084)', () => {
      const game = newGame();
      const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
      const d = h.defenders.find((x) => h.posts.some((p) => p.id === x.postId))!;
      const statted = { ...d, xp: 1e6 };
      const cam = frameCamera({ w: 1280, h: 720 });
      const full = tagged({ ...h, defenders: [statted] }, cam).texts.map((t) => t.text);
      expect(full).toEqual([d.name]);
      const plain = tagged({ ...h, defenders: [{ ...statted, plain: true }] }, cam).texts;
      expect(plain.map((t) => t.text)).toEqual([d.name]);
    });
  });

  describe('reload pie (ID-078)', () => {
    /** `scene` with survivor `i` out of rounds, their reload ending `left` s after its time. */
    const reloading = (scene: Scene, i: number, left: number): Scene => ({
      ...scene,
      defenders: scene.defenders.map((d, j) =>
        j === i
          ? {
              ...d,
              ammo: { ...d.ammo, primary: 0 },
              reloadedAt: { ...d.reloadedAt, primary: scene.time + left },
            }
          : d,
      ),
    });
    type Arc = { x: number; y: number; r: number; a0: number; a1: number; style: string };
    /** Every arc traced with the fill or stroke style then set; plate rects; draw order. */
    const pies = (scene: Scene, cam: Camera) => {
      const r = recorder();
      const arcs: Arc[] = [];
      const plates: { x: number; y: number; w: number; h: number }[] = [];
      const order: string[] = [];
      const ctx = r.ctx as unknown as { fillStyle: string; strokeStyle: string };
      Object.assign(r.ctx, {
        arc: (x: number, y: number, rad: number, a0: number, a1: number) => {
          arcs.push({ x, y, r: rad, a0, a1, style: `${ctx.fillStyle}|${ctx.strokeStyle}` });
          order.push('arc');
        },
        fillRect: (x: number, y: number, w: number, h: number) => {
          if (ctx.fillStyle === 'rgba(21, 23, 26, 0.6)') plates.push({ x, y, w, h });
        },
        fillText: (text: string) => order.push(`text:${text}`),
        measureText: (t: string) => ({ width: t.length * 6 }),
        drawImage: (img: { id: ArtId }) => order.push(img.id),
      });
      drawScene(r.ctx, r.art, scene, cam, { w: 1280, h: 720 });
      return { arcs, plates, order };
    };
    const cam = frameCamera({ w: 1280, h: 720 });
    const fill = (a: Arc) => a.style.split('|')[0];
    const stroke = (a: Arc) => a.style.split('|')[1];
    // The wedge: filled in the reload colour at the disc's radius.
    const wedges = (arcs: Arc[]) =>
      arcs.filter((a) => fill(a) === '#ffc94d' && a.r === RELOAD_PIE.r);
    /** A pie's arcs: its see-through disc, its wedge and its pale ring just outside. */
    const pieArcs = (arcs: Arc[]) =>
      arcs.filter(
        (a) =>
          (a.r === RELOAD_PIE.r && ['rgba(21, 23, 26, 0.6)', '#ffc94d'].includes(fill(a)!)) ||
          (a.r === RELOAD_PIE.r + RELOAD_PIE.edge / 2 && stroke(a) === 'rgba(216, 212, 204, 0.7)'),
      );
    /** The name plate nearest over a point's feet: the defender's own. */
    const plateOver = (
      plates: { x: number; y: number; w: number; h: number }[],
      feet: { sx: number; sy: number },
    ) =>
      plates
        .filter((p) => p.x < feet.sx && p.x + p.w > feet.sx && p.h === PLATE_H && p.y < feet.sy)
        .sort((a, b) => b.y - a.y)[0];

    it('shows nothing while every survivor has rounds', () => {
      const scene = squadScene(3);
      for (const d of scene.defenders) expect(reloadShare(d, scene.time)).toBeNull();
      const { arcs } = pies(scene, cam);
      expect(pieArcs(arcs)).toEqual([]);
    });

    it('fills over the reload time, from empty to full, then goes once the gun is ready', () => {
      const scene = squadScene(1);
      const d = scene.defenders[0]!;
      const total = reloadTime(d, d.loadout.primary);
      expect(total).toBeGreaterThan(0);
      const at = (left: number, t = scene.time) =>
        reloadShare(reloading(scene, 0, left).defenders[0]!, t);
      expect(at(total)).toBeCloseTo(0, 9);
      expect(at(total / 2)).toBeCloseTo(0.5, 9);
      expect(at(total / 4)).toBeCloseTo(0.75, 9);
      expect(at(0)).toBeNull(); // ready now
      expect(at(-1)).toBeNull(); // ready since
      // Rounds back in: no pie, whatever the clock says.
      const refilled = {
        ...reloading(scene, 0, 1).defenders[0]!,
        ammo: { primary: 1, secondary: 0 },
      };
      expect(reloadShare(refilled, scene.time)).toBeNull();
    });

    it('with Speed Loaders, fills over the shorter reload at its level: empty when it starts (ID-077, ID-097)', () => {
      const scene = squadScene(1);
      const d = scene.defenders[0]!;
      for (const level of [1, 2, 3]) {
        const total = reloadTime(d, d.loadout.primary) * CARD.loaders[level - 1]!;
        const cards = { taken: ['speed-loaders' as const], cardLevels: { 'speed-loaders': level } };
        const at = (left: number) =>
          reloadShare(reloading(scene, 0, left).defenders[0]!, scene.time, cards);
        expect(at(total)).toBeCloseTo(0, 9);
        expect(at(total / 2)).toBeCloseTo(0.5, 9);
      }
    });

    it("tracks a Gunner's primary while their sidearm fires", () => {
      const scene = squadScene(1);
      const d = reloading(scene, 0, 1).defenders[0]!;
      const share = reloadShare(d, scene.time);
      expect(share).not.toBeNull();
      for (const secondary of [0, 3, 12]) {
        const firing = {
          ...d,
          ammo: { ...d.ammo, secondary },
          reloadedAt: { ...d.reloadedAt, secondary: scene.time + 0.3 },
        };
        expect(reloadShare(firing, scene.time)).toBe(share);
      }
      // A loaded primary shows nothing even with the sidearm reloading.
      const sidearmOnly = {
        ...scene.defenders[0]!,
        ammo: { ...scene.defenders[0]!.ammo, secondary: 0 },
        reloadedAt: { ...scene.defenders[0]!.reloadedAt, secondary: scene.time + 1 },
      };
      expect(reloadShare(sidearmOnly, scene.time)).toBeNull();
    });

    it("draws one pie, over the reloading survivor's name and clear of it, after every sprite", () => {
      const base = squadScene(3);
      const d0 = base.defenders[1]!;
      const total = reloadTime(d0, d0.loadout.primary);
      const scene = reloading(base, 1, total / 2);
      const { arcs, plates, order } = pies(scene, cam);
      const feet = project(scene.defenders[1]!, cam);
      // One wedge, half way round clockwise from the top.
      const wedge = wedges(arcs);
      expect(wedge).toHaveLength(1);
      expect(wedge[0]!.x).toBeCloseTo(feet.sx, 9);
      expect(wedge[0]!.a0).toBeCloseTo(-Math.PI / 2, 9);
      expect(wedge[0]!.a1 - wedge[0]!.a0).toBeCloseTo(Math.PI, 9);
      // Its disc, wedge and edge all on one spot: the only pie drawn.
      const pie = pieArcs(arcs);
      expect(pie).toHaveLength(3);
      for (const a of pie) expect([a.x, a.y]).toEqual([wedge[0]!.x, wedge[0]!.y]);
      // Its bottom edge `gap` over the top of this survivor's own name plate (the nearest
      // over their feet), so it hides no name.
      const plate = plateOver(plates, feet)!;
      expect(plate).toBeDefined();
      expect(wedge[0]!.y).toBeLessThan(plate.y);
      const bottom = wedge[0]!.y + RELOAD_PIE.r + RELOAD_PIE.edge;
      expect(plate.y - bottom).toBeCloseTo(RELOAD_PIE.gap, 9);
      // After the last sprite, and before every name, so where survivors crowd together a
      // name is never under a pie.
      const lastImage = order.findLastIndex((o) => o !== 'arc' && !o.startsWith('text:'));
      expect(order.lastIndexOf('arc')).toBeGreaterThan(lastImage);
      expect(order.findIndex((o) => o.startsWith('text:'))).toBeGreaterThan(
        order.lastIndexOf('arc'),
      );
    });

    it("sits over a full-game defender's titled name plate the same way", () => {
      const game = newGame();
      const h = startHorde(game, 1, game.roster[0]!.id, 0, 0);
      const i = h.defenders.findIndex((x) => h.posts.some((p) => p.id === x.postId));
      const d = h.defenders[i]!;
      expect(d.plain).toBeFalsy();
      const scene = reloading(h, i, reloadTime(d, d.loadout.primary) / 4);
      const { arcs, plates } = pies({ ...scene, defenders: [scene.defenders[i]!] }, cam);
      const wedge = wedges(arcs);
      expect(wedge).toHaveLength(1);
      expect(wedge[0]!.a1 - wedge[0]!.a0).toBeCloseTo(1.5 * Math.PI, 9);
      const post = h.posts.find((p) => p.id === d.postId)!;
      const feet = project({ x: d.x, y: d.y, z: postFloor(h.layers, post) }, cam);
      const plate = plateOver(plates, feet)!;
      expect(plate).toBeDefined();
      const bottom = wedge[0]!.y + RELOAD_PIE.r + RELOAD_PIE.edge;
      expect(plate.y - bottom).toBeCloseTo(RELOAD_PIE.gap, 9);
    });

    it('draws an empty disc at the start of a reload, and none in the build scene', () => {
      const scene = squadScene(1);
      const d = scene.defenders[0]!;
      const start = reloading(scene, 0, reloadTime(d, d.loadout.primary));
      const { arcs } = pies(start, cam);
      expect(wedges(arcs)).toEqual([]);
      expect(pieArcs(arcs)).toHaveLength(2);
      const r = recorder();
      const traced: Arc[] = [];
      const c = r.ctx as unknown as { fillStyle: string; strokeStyle: string };
      Object.assign(r.ctx, {
        arc: (x: number, y: number, rad: number, a0: number, a1: number) =>
          traced.push({ x, y, r: rad, a0, a1, style: `${c.fillStyle}|${c.strokeStyle}` }),
      });
      drawScene(
        r.ctx,
        r.art,
        start,
        cam,
        { w: 1280, h: 720 },
        {
          selected: null,
          hover: null,
          ghosts: { slots: [], lines: [] },
        },
      );
      expect(pieArcs(traced)).toEqual([]);
    });

    it('shows while a survivor really reloads in a fight, and goes when they are loaded again', () => {
      let s: HordeState = squadScene(SQUAD_CAP) as HordeState;
      const empty = () => s.defenders.find((d) => d.ammo.primary === 0);
      while (!empty() && s.time < 120) s = tick(s, STEP);
      const d = empty();
      expect(d, 'a survivor emptied their magazine').toBeDefined();
      const first = reloadShare(d!, s.time)!;
      expect(first).not.toBeNull();
      expect(first).toBeLessThan(0.1);
      const id = d!.id;
      let last = first;
      // It grows every step until the gun is ready (the refill lands on the next step).
      for (;;) {
        s = tick(s, STEP);
        const now = s.defenders.find((x) => x.id === id);
        if (!now || now.ammo.primary > 0) break;
        const share = reloadShare(now, s.time);
        if (share === null) {
          expect(s.time).toBeGreaterThanOrEqual(now.reloadedAt.primary - 1e-6);
          break;
        }
        expect(share).toBeGreaterThan(last);
        last = share;
      }
      expect(last).toBeGreaterThan(0.9);
      // Loaded again: no pie.
      while (s.defenders.find((x) => x.id === id)?.ammo.primary === 0) s = tick(s, STEP);
      const after = s.defenders.find((x) => x.id === id);
      if (after) expect(reloadShare(after, s.time)).toBeNull();
    });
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

describe('damage numbers (ID-082)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  const pop = (p: Partial<Pop> = {}): Pop => ({
    x: 600,
    y: 360,
    amount: 6,
    crit: false,
    on: 'shambler',
    key: 'e1',
    at: 1,
    ...p,
  });

  it('a near-ceiling crit is orange with its "!" and crit size; a trait colour still wins (ID-262)', () => {
    const crit = popLook(pop({ amount: 12, crit: true }), 1, 1, false)!;
    const top = popLook(pop({ amount: 12, crit: true, top: true }), 1, 1, false)!;
    expect(top).toMatchObject({ text: '12!', colour: COLOR.popTopCrit, px: crit.px });
    expect(COLOR.popTopCrit).toBe('#ff8c1a');
    expect(new Set([COLOR.popTopCrit, COLOR.popCrit, COLOR.popWall, COLOR.popHit]).size).toBe(4);
    expect(popLook(pop({ crit: true, top: true, fit: 'weak' }), 1, 1, false)!.colour).toBe(
      COLOR.popWeak,
    );
    expect(popLook(pop({ crit: true, top: true, fit: 'resist' }), 1, 1, false)!.colour).toBe(
      COLOR.popResist,
    );
  });

  it('shows a hit rounded (at least 1), a crit bigger, gold and with "!", a blow on the wall as a loss', () => {
    const plain = popLook(pop({ amount: 6.2 }), 1, 1, false)!;
    expect(plain).toMatchObject({ text: '6', colour: '#f4f1ea', alpha: 1, rise: 0 });
    expect(popLook(pop({ amount: 0.2 }), 1, 1, false)!.px).toBe(POP.size);
    expect(popLook(pop({ amount: 0.2 }), 1, 1, false)!.text).toBe('1');
    const crit = popLook(pop({ amount: 12, crit: true }), 1, 1, false)!;
    expect(crit.text).toBe('12!');
    expect(crit.colour).toBe('#ffd23f');
    expect(crit.px).toBeGreaterThan(popLook(pop({ amount: 12 }), 1, 1, false)!.px);
    const wall = popLook(pop({ amount: 5, on: 'wall', key: 'w0:5' }), 1, 1, false)!;
    expect(wall).toMatchObject({ text: '−5', colour: '#ff8a7a' });
  });

  it('a bigger hit is a bigger number, up to POP.big at POP.bigAt', () => {
    const px = (amount: number) => popLook(pop({ amount }), 1, 1, false)!.px;
    expect(px(4)).toBeLessThanOrEqual(px(20));
    expect(px(20)).toBeLessThan(px(POP.bigAt));
    expect(px(POP.bigAt)).toBe(POP.big);
    expect(px(10 * POP.bigAt)).toBe(POP.big);
  });

  it('rises and fades over POP.life real seconds at any game speed, then is gone', () => {
    const at = (age: number, pace = 1) => popLook(pop({ at: 0 }), age, pace, false);
    expect(at(-0.01)).toBeNull();
    expect(at(POP.life / 4)!).toMatchObject({ alpha: 1, rise: POP.rise / 4 });
    expect(at(POP.life * 0.75)!.alpha).toBeCloseTo(0.5, 9);
    expect(at(POP.life)).toBeNull();
    // At 3× the same look comes three times the fight time later.
    expect(at((3 * POP.life) / 4, 3)).toEqual(at(POP.life / 4));
    expect(at(3 * POP.life, 3)).toBeNull();
  });

  it('is kept by the sim at least as long as it shows at the top speed', () => {
    expect(POP.life * Math.max(...SPEEDS)).toBeLessThanOrEqual(DAMAGE_POP.keep);
  });

  it('a crit is POP.crit times bigger, and lands bigger still, settling over POP.punch.time', () => {
    const px = (crit: boolean, age: number, still = false) =>
      popLook(pop({ amount: 12, crit, at: 0 }), age, 1, still)!.px;
    const settled = px(true, POP.punch.time);
    // Sizes are whole px, so each is within 1 of the exact scale.
    expect(Math.abs(settled - px(false, POP.punch.time) * POP.crit)).toBeLessThanOrEqual(1);
    expect(settled).toBeGreaterThanOrEqual(px(false, 0) * 1.5);
    expect(Math.abs(px(true, 0) - settled * (1 + POP.punch.extra))).toBeLessThanOrEqual(1);
    expect(px(true, POP.punch.time / 2)).toBeLessThan(px(true, 0));
    expect(px(true, POP.punch.time / 2)).toBeGreaterThan(settled);
    expect(px(true, POP.life / 2)).toBe(settled);
    // Reduce motion: no punch, just the bigger size.
    expect(px(true, 0, true)).toBe(settled);
  });

  it("a wall's loss grows to POP.big by POP.wallBigAt and never staggers", () => {
    const wall = (amount: number, at = 1) =>
      popLook(pop({ amount, on: 'wall', key: 'w0:1', at }), at, 1, false)!;
    expect(wall(POP.wallBigAt).px).toBe(POP.big);
    expect(wall(5).px).toBeLessThan(wall(POP.wallBigAt).px);
    for (let k = 0; k < 3; k++) expect(wall(5, k * DAMAGE_POP.merge).dx).toBe(0);
  });

  it('numbers from one spot in the next merge windows sit apart: left, centre, right', () => {
    const dx = (at: number) => popLook(pop({ at }), at, 1, false)!.dx;
    const w = DAMAGE_POP.merge;
    const xs = [0, 1, 2, 3].map((k) => dx(k * w));
    expect(new Set(xs.slice(0, 3))).toEqual(new Set([-POP.stagger, 0, POP.stagger]));
    expect(xs[3]).toBe(xs[0]);
    // Anywhere in one window, the same place.
    expect(dx(w * 1.01)).toBe(dx(w * 1.99));
    // A crit, being bigger, sits further out.
    const critDx = (at: number) => popLook(pop({ at, crit: true }), at, 1, false)!.dx;
    expect(new Set([0, 1, 2].map((k) => critDx(k * w)))).toEqual(
      new Set([-POP.critStagger, 0, POP.critStagger]),
    );
    expect(POP.critStagger).toBeGreaterThan(POP.stagger);
  });

  it('reduce motion: fades in place instead of rising', () => {
    const look = popLook(pop({ at: 0 }), POP.life * 0.75, 1, true)!;
    expect(look.rise).toBe(0);
    expect(look.alpha).toBeCloseTo(0.5, 9);
  });

  it('shows at most POP.cap, the newest, and none gone', () => {
    const many = Array.from({ length: POP.cap + 6 }, (_, i) => pop({ key: `e${i}`, at: 1 }));
    const gone = pop({ key: 'old', at: 0 });
    const shown = shownPops([gone, ...many], 0.5 + POP.life, 1);
    expect(shown).toEqual(many.slice(6));
  });

  /** Every text drawn (filled or edged) with its y, in order, and the fill colour then set. */
  const texts = (scene: Scene, anim: Animator | null = null) => {
    const r = recorder();
    type Drawn = { text: string; x: number; y: number; fill: string; how: string; align: string };
    const drawn: Drawn[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string; textAlign: string };
    Object.assign(r.ctx, {
      fillText: (text: string, x: number, y: number) =>
        drawn.push({ text, x, y, fill: ctx.fillStyle, how: 'fill', align: ctx.textAlign }),
      strokeText: (text: string, x: number, y: number) =>
        drawn.push({ text, x, y, fill: ctx.fillStyle, how: 'stroke', align: ctx.textAlign }),
      measureText: (t: string) => ({ width: t.length * 6 }),
    });
    const cam = frameCamera({ w: 1280, h: 720 });
    drawScene(r.ctx, r.art, scene, cam, { w: 1280, h: 720 }, null, null, null, anim);
    return drawn;
  };
  const squad = (): Scene => {
    const g = newGame('horde');
    const roster = [{ ...recruit(1), xp: 0 }];
    return startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 1 } }, 7, 0);
  };

  it('draws each number on a dark edge, under every name tag so none is hidden', () => {
    const base = squad();
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 7, at: base.time }),
        pop({ amount: 9, on: 'wall', key: 'w0:3', at: base.time }),
      ],
    };
    const drawn = texts(scene);
    const name = base.defenders[0]!.name;
    const order = drawn.map((d) => `${d.how}:${d.text}`);
    expect(order).toEqual(['stroke:7', 'fill:7', 'stroke:−9', 'fill:−9', `fill:${name}`]);
    expect(drawn[1]!.fill).toBe('#f4f1ea');
    expect(drawn[3]!.fill).toBe('#ff8a7a');
  });

  it('draws every crit after the plain hits, so a newer plain number never paints over one', () => {
    const base = squad();
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 6, key: 'e1', at: base.time - 0.3 }),
        pop({ amount: 12, crit: true, key: 'e1', at: base.time - 0.2 }),
        pop({ amount: 7, key: 'e1', at: base.time }),
      ],
    };
    const fills = texts(scene).filter((d) => d.how === 'fill' && /^\d/.test(d.text));
    expect(fills.map((d) => d.text)).toEqual(['6', '7', '12!']);
  });

  it("puts a wall's loss right-aligned just on the camp side of the wall, an enemy's centred", () => {
    const base = squad();
    const layer = base.layers[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const y = 3.5 * SEGMENT_HEIGHT;
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 9, on: 'wall', key: 'w0:3', x: layer.x, y, at: base.time }),
        pop({ amount: 7, x: 600, y: 360, at: base.time }),
      ],
    };
    const drawn = texts(scene).filter((d) => d.how === 'fill');
    const wall = drawn.find((d) => d.text === '−9')!;
    expect(wall.align).toBe('right');
    const face = project({ x: layer.x, y, z: 0 }, cam).sx;
    expect(wall.x).toBeCloseTo(face - POP.gap, 6);
    expect(drawn.find((d) => d.text === '7')!.align).toBe('center');
  });

  it('none in the build scene or with no numbers', () => {
    expect(texts(squad()).filter((d) => d.how === 'stroke')).toEqual([]);
  });

  it('floats up as it ages, but stays put with reduce motion on', () => {
    const base = squad();
    const yAt = (age: number, reduced: boolean) => {
      const anim = new Animator();
      anim.reduced = reduced;
      const scene: Scene = { ...base, time: base.time + age, pops: [pop({ at: base.time })] };
      return texts(scene, anim).find((d) => d.text === '6')!.y;
    };
    expect(yAt(POP.life / 2, false)).toBeCloseTo(yAt(0, false) - POP.rise / 2, 6);
    expect(yAt(POP.life / 2, true)).toBeCloseTo(yAt(0, true), 6);
  });
});

describe('speech bubbles (ID-085)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());
  const squad = (): Scene => {
    const g = newGame('horde');
    const roster = [{ ...recruit(1), xp: 0 }];
    return startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 1 } }, 7, 0);
  };
  const bubble = (d: Defender, over: Partial<Bubble> = {}): Bubble => ({
    by: d.id,
    event: 'reload',
    line: 'Reloading!',
    at: 0,
    x: d.x,
    y: d.y,
    postId: d.walking ? null : d.postId,
    plain: d.plain === true,
    ...over,
  });

  it('grows in, holds, then fades over its last moment, gone after 1.5 s', () => {
    const b = { at: 1 } as Bubble;
    expect(bubbleLook(b, 0.99, false)).toBeNull();
    expect(bubbleLook(b, 1, false)).toEqual({ scale: BUBBLE.from, alpha: 1 });
    expect(bubbleLook(b, 1 + BUBBLE.grow / 2, false)!.scale).toBeCloseTo((1 + BUBBLE.from) / 2, 9);
    expect(bubbleLook(b, 1.7, false)).toEqual({ scale: 1, alpha: 1 });
    expect(bubbleLook(b, 1 + CHAT.life - BUBBLE.fade / 2, false)!.alpha).toBeCloseTo(0.5, 9);
    expect(bubbleLook(b, 1 + CHAT.life, false)).toBeNull();
  });

  it('with reduce motion it just shows for its life and goes', () => {
    const b = { at: 1 } as Bubble;
    for (const t of [1, 1.01, 2, 1 + CHAT.life - 0.01]) {
      expect(bubbleLook(b, t, true)).toEqual({ scale: 1, alpha: 1 });
    }
    expect(bubbleLook(b, 1 + CHAT.life, true)).toBeNull();
  });

  /** Every text drawn and every name plate rect, in draw order. */
  const draw = (
    scene: Scene,
    cam: Camera,
    view: View = { w: 1280, h: 720 },
    clip: number | null = null,
  ) => {
    const r = recorder();
    const order: string[] = [];
    const ys: Record<string, number> = {};
    const at: Record<string, { x: number; y: number }> = {};
    const plates: { y: number; h: number }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    // A bubble draws about its tail's point: the last translate before its text.
    let moved = { x: 0, y: 0 };
    Object.assign(r.ctx, {
      translate: (x: number, y: number) => (moved = { x, y }),
      fillText: (text: string, _x: number, y: number) => {
        order.push(text);
        ys[text] = y;
        at[text] = moved;
      },
      fillRect: (_x: number, y: number, _w: number, h: number) => {
        if (ctx.fillStyle === 'rgba(21, 23, 26, 0.6)' && h === PLATE_H) plates.push({ y, h });
      },
      measureText: (t: string) => ({ width: t.length * 6 }),
    });
    drawScene(r.ctx, r.art, scene, cam, view, null, null, null, null, null, clip);
    return { order, ys, at, plates };
  };

  it('on a wide view, a survivor at the wall still shows the whole line (ID-094)', () => {
    const base = squad();
    const d = base.defenders[0]!;
    // Wider than the frame: nothing left of the frame's edge shows.
    const view = { w: 2000, h: 600 };
    const cam = frameCamera(view);
    const edge = project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx;
    expect(edge).toBeGreaterThan(100);
    for (const line of Object.values(CHAT_LINES).flatMap((p) => Object.values(p).flat())) {
      const scene: Scene = { ...base, chat: { bubbles: [bubble(d, { line })], clock: 0.5 } };
      const { order, at } = draw(scene, cam, view);
      // Every word of the line is drawn, on one line or two.
      const lines = bubbleLines(line, (t) => t.length * 6);
      expect(order.slice(0, lines.length).join(' ')).toBe(line);
      const x = at[lines[0]!]!.x;
      const half = Math.max(...lines.map((t) => t.length * 6)) / 2 + BUBBLE.padX;
      expect(x - half).toBeGreaterThanOrEqual(Math.round(edge) + BUBBLE.margin);
      expect(x + half).toBeLessThanOrEqual(view.w - BUBBLE.margin);
    }
  });

  it('a line wider than the wrap width goes onto two even lines in a taller card (ID-094)', () => {
    const width = (t: string) => t.length * 6;
    expect(bubbleLines('Reloading!', width)).toEqual(['Reloading!']);
    // 23 chars, 138 px: split where the wider half is narrowest.
    expect(bubbleLines('Right between the eyes!', width)).toEqual(['Right between', 'the eyes!']);
    expect(bubbleLines("I can't take much more!", width)).toEqual(["I can't take", 'much more!']);
    // One long word has nowhere to split.
    expect(bubbleLines('Aaaaaaaaaaaaaaaaaaaaaaaaa!', width)).toEqual([
      'Aaaaaaaaaaaaaaaaaaaaaaaaa!',
    ]);
    // At the wrap width exactly it stays on one line.
    const fits = 'x'.repeat(BUBBLE.wrap / 6);
    expect(bubbleLines(fits, width)).toEqual([fits]);
    // Drawn: two lines one line-height apart about the card's centre.
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const line = 'Right between the eyes!';
    const scene: Scene = { ...base, chat: { bubbles: [bubble(d, { line })], clock: 0.5 } };
    const { order, ys } = draw(scene, cam);
    expect(order.slice(0, 2)).toEqual(['Right between', 'the eyes!']);
    expect(ys['Right between']).toBe(-BUBBLE.lineH / 2);
    expect(ys['the eyes!']).toBe(BUBBLE.lineH / 2);
    // A two-line card stacks by its own height: the one under it rises past all of it.
    const tall = BUBBLE.h + BUBBLE.lineH;
    const [low, high] = bubbleLayout([
      { x0: 400, y0: 300 - BUBBLE.h, w: 80, h: BUBBLE.h, rank: 1 },
      { x0: 400, y0: 300 - tall, w: 80, h: tall, rank: 9 },
    ]);
    expect(high!.lift).toBe(0);
    expect(low!.lift).toBe(tall + BUBBLE.gap);
  });

  it("sits beside its speaker's name tag, level with it, its tail pointing back at the name (ID-094)", () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const scene: Scene = {
      ...base,
      chat: { bubbles: [bubble(d)], clock: 0.5 },
      pops: [
        {
          x: d.x + 100,
          y: d.y,
          amount: 7,
          crit: false,
          on: 'shambler',
          key: 'e1',
          at: base.time,
        },
      ],
    };
    const { order, ys, at, plates } = draw(scene, cam);
    // Under the damage numbers and the names.
    expect(order).toEqual(['Reloading!', '7', d.name]);
    // The tag it reads is the plate drawn for the name.
    const tag = bubbleTag(bubble(d), base.layers, base.posts, cam, d.name.length * 6);
    expect(plates.map((p) => p.y)).toContain(tag.y0);
    expect(tag.y1 - tag.y0).toBe(PLATE_H);
    // Card right of the plate, a gap and a tail's length off it, its middle on the plate's.
    const w = 'Reloading!'.length * 6 + 2 * BUBBLE.padX;
    expect(at['Reloading!']).toEqual({
      x: tag.x1 + BUBBLE.gap + BUBBLE.tail + w / 2,
      y: (tag.y0 + tag.y1) / 2,
    });
    expect(ys['Reloading!']).toBe(0);
  });

  it('goes left of the tag when the right has no room, unless that leaves the frame (ID-094)', () => {
    const tag = { x0: 500, x1: 540, y0: 300, y1: 314 };
    const { gap, tail } = BUBBLE;
    // Room on the right: right of it, level with it.
    expect(bubbleSide(tag, 80, BUBBLE.h, 1280)).toEqual({
      x0: 540 + gap + tail,
      y0: 307 - BUBBLE.h / 2,
      tipX: 540 + gap,
      tipY: 307,
    });
    // At the view's right edge: left of it.
    const flipped = bubbleSide(tag, 80, BUBBLE.h, 600);
    expect(flipped.tipX).toBe(500 - gap);
    expect(flipped.x0 + 80).toBe(500 - gap - tail);
    // No room left either (the frame starts at 450): slides inside the frame, still aiming
    // at the plate.
    const squeezed = bubbleSide(tag, 80, BUBBLE.h, 600, 450);
    expect(squeezed.x0).toBe(600 - BUBBLE.margin - 80);
    expect(squeezed.x0).toBeGreaterThanOrEqual(450 + BUBBLE.margin);
    expect(squeezed.tipX).toBe(540 + gap);
    // Narrower than the card: never left of the frame.
    expect(bubbleSide(tag, 200, BUBBLE.h, 600, 450).x0).toBe(450 + BUBBLE.margin);
  });

  it("near the view's right edge goes left of the tag, but never left of the fight's frame (ID-094)", () => {
    const base = squad();
    const d = base.defenders[0]!;
    const view = { w: 1280, h: 720 };
    const cam = frameCamera(view);
    // Said near the right edge of the view: no room on the right.
    const said = bubble(d, { x: unproject({ sx: 1260, sy: 0 }, cam).x });
    const tag = bubbleTag(said, base.layers, base.posts, cam, d.name.length * 6);
    expect(tag.x1).toBeGreaterThan(1200);
    const half = 'Reloading!'.length * 3 + BUBBLE.padX;
    const scene: Scene = { ...base, chat: { bubbles: [said], clock: 0.5 } };
    const flipped = draw(scene, cam, view).at['Reloading!']!.x;
    expect(flipped + half).toBe(tag.x0 - BUBBLE.gap - BUBBLE.tail);
    // The frame's clip (as in Start Horde's ease) starts past where that card would go:
    // it slides inside the frame instead of being cut.
    const clip = Math.round(flipped);
    const clipped = draw(scene, cam, view, clip).at['Reloading!']!.x;
    expect(clipped - half).toBeGreaterThanOrEqual(clip + BUBBLE.margin);
    expect(clipped + half).toBeLessThanOrEqual(view.w - BUBBLE.margin);
  });

  it('still draws a line whose speaker has left the fight', () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const gone = bubble(d, { by: 'nobody' });
    const { order } = draw({ ...base, chat: { bubbles: [gone], clock: 0.5 } }, cam);
    expect(order).toContain('Reloading!');
  });

  it('in a crowded squad on a phone, every bubble stays on its own speaker (ID-094)', () => {
    const g = newGame('horde');
    const roster = [1, 2, 3].map((n) => ({ ...recruit(n), xp: 0 }));
    const base = startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 3 } }, 7, 0);
    expect(base.defenders.length).toBe(3);
    const view = { w: 375, h: 812 };
    const cam = frameCamera(view);
    // The three longest lines at once (the chat's cap), each on two lines.
    const lines = ['Right between the eyes!', "I can't take much more!", 'Keep going without me!'];
    const bubbles = base.defenders.map((d, i) => bubble(d, { line: lines[i]! }));
    const { at } = draw({ ...base, chat: { bubbles, clock: 0.5 } }, cam, view);
    base.defenders.forEach((d, i) => {
      const first = bubbleLines(lines[i]!, (t) => t.length * 6)[0]!;
      const tag = bubbleTag(bubbles[i]!, base.layers, base.posts, cam, d.name.length * 6);
      // Level with its own speaker's name: nobody was pushed onto another's row.
      expect(at[first]!.y).toBe((tag.y0 + tag.y1) / 2);
      expect(at[first]!.x).toBeGreaterThan(tag.x1);
    });
  });

  it('stacks bubbles that would overlap: the higher rank keeps its spot, the other rises clear', () => {
    const spot = (x0: number, y0: number, rank: number) => ({ x0, y0, w: 80, h: BUBBLE.h, rank });
    // Two cards one over the other, 20 px apart.
    const [low, high] = bubbleLayout([spot(400, 300, 1), spot(410, 280, 9)]);
    expect(high).toEqual({ lift: 0, hidden: false });
    // The lower one's card ends a gap over the higher one's card top.
    expect(300 + BUBBLE.h - low!.lift).toBe(280 - BUBBLE.gap);
    // Far apart: neither moves; a third pushed past both stacks over both.
    expect(bubbleLayout([spot(100, 300, 1), spot(600, 300, 1)]).map((l) => l.lift)).toEqual([0, 0]);
    const three = bubbleLayout([spot(400, 300, 5), spot(400, 300, 5), spot(400, 300, 5)]);
    const step = BUBBLE.h + BUBBLE.gap;
    expect(three.map((l) => l.lift)).toEqual([0, step, 2 * step]);
  });

  it("a bubble keeps off other survivors' name tags; one pushed past the top hides", () => {
    const spot = (x0: number, y0: number, rank: number) => ({ x0, y0, w: 80, h: BUBBLE.h, rank });
    // A name tag over the card's lower half: the card rises clear of it.
    const tag = { x0: 380, x1: 440, y0: 310, y1: 330 };
    const [one] = bubbleLayout([spot(400, 300, 1)], [tag]);
    expect(300 + BUBBLE.h - one!.lift).toBe(tag.y0 - BUBBLE.gap);
    expect(one!.hidden).toBe(false);
    // Its own tag, beside it: no lift.
    const own = { x0: 340, x1: 400 - BUBBLE.gap, y0: 302, y1: 316 };
    expect(bubbleLayout([spot(400, 300, 1)], [own])[0]!.lift).toBe(0);
    // Near the top, a second card has nowhere to go: hidden, and the first keeps its spot.
    const top = bubbleLayout([spot(400, 10, 9), spot(400, 10, 1)]);
    expect(top.map((l) => l.hidden)).toEqual([false, true]);
  });

  it('a bubble on a raised post sits higher than one on the ground', () => {
    const game = newGame();
    const base = startHorde(game, 1, game.roster[0]!.id, 0, 0);
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const raised = base.posts.find((p) => postFloor(base.layers, p) > 0);
    expect(raised).toBeDefined();
    const onPost = bubbleTag(bubble(d, { postId: raised!.id }), base.layers, base.posts, cam, 30);
    const walking = bubbleTag(bubble(d, { postId: null }), base.layers, base.posts, cam, 30);
    expect(walking.y0 - onPost.y0).toBeCloseTo(
      project({ x: 0, y: 0, z: 0 }, cam).sy -
        project({ x: 0, y: 0, z: postFloor(base.layers, raised!) }, cam).sy,
      9,
    );
  });

  it('draws nothing for a bubble past its life, or with no chat (build mode)', () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const old = draw({ ...base, chat: { bubbles: [bubble(d)], clock: CHAT.life } }, cam);
    expect(old.order).toEqual([d.name]);
    expect(draw({ ...base }, cam).order).toEqual([d.name]);
  });
});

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
