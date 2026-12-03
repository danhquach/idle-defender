// Bullets, tracers and throws on the canvas (rendershots.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTurret, newBase } from '../core/base.ts';
import { recruit } from '../core/camp.ts';
import { newGame, startHorde } from '../core/game.ts';
import { layoutOf, tick } from '../core/horde.ts';
import { WALL_GUN } from '../core/hordeshots.ts';
import {
  IMPACT_FLASH,
  MUZZLE_FLASH,
  STEP,
  TURRET,
  WEAPONS,
  SEGMENT_HEIGHT,
  WALK_SPOTS,
  type Tracer,
  stockOf,
} from '../core/data.ts';
import type { Bullet, Enemy } from '../core/hordetypes.ts';
import { frameCamera, HEIGHT_SCALE, postFloor, project, type Camera } from './projection.ts';
import {
  BULLET,
  bulletShape,
  FLASH,
  FLASH_STYLE,
  flashShape,
  grenadeAt,
  THROW,
  launchOf,
  TAIL,
  tailPace,
} from './rendershots.ts';
import { type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { GUNNER_ART, THROW_LOOKS, lookOf, type GunId } from './sprites.ts';
import { recorder, VIEW, stubCanvas, geometry, PUFF } from './rendertesting.ts';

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
