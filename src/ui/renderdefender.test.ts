// Defenders in the horde-only fight: ammo bars, name tags, reload pies (renderdefender.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Held } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { newGame, startHorde } from '../core/game.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import { magazineOf } from '../core/hordelookup.ts';
import { tick } from '../core/horde.ts';
import type { Defender } from '../core/hordetypes.ts';
import { CARD, STEP, SQUAD_CAP } from '../core/data.ts';
import type { Enemy, HordeState } from '../core/hordetypes.ts';
import { type Bubble } from './chatter.ts';
import { reloadTime, xpForLevel } from '../core/stats.ts';
import { ANIM, Animator } from './anim.ts';
import { frameCamera, postFloor, project, type Camera } from './projection.ts';
import { bubbleTag } from './renderpops.ts';
import { THROW, throwFrame } from './rendershots.ts';
import {
  NAME_TAG_GAP,
  PLATE_H,
  RELOAD_PIE,
  ammoLook,
  SURVIVOR_BAR,
  type BuildOverlay,
  type Scene,
} from './renderbase.ts';
import { drawScene } from './render.ts';
import { reloadShare } from './renderdefender.ts';
import { BASE_ART, GUNNER_LOOKS, THROW_LOOKS, lookOf, type ArtId } from './sprites.ts';
import { recorder, CAM, VIEW, stubCanvas, geometry, PUFF } from './rendertesting.ts';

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
