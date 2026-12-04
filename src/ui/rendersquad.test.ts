// ID-340: the squad skills' tells on the canvas (rendersquad.ts): code-drawn like Poison pool's pool and
// the Canister's cloud, so what is asserted is the strokes, colours and art the context was asked for.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, startHorde } from '../core/game.ts';
import { BOSS_SKILL, ENEMY_RADIUS } from '../core/data.ts';
import { flungLanding } from '../core/horde.ts';
import type { Flung, HordeState } from '../core/hordetypes.ts';
import { enemy, horror } from '../core/testing.ts';
import { Animator, FLING_DUST } from './anim.ts';
import { COLOR, type Scene, WIND_COLOUR } from './renderbase.ts';
import { drawScene } from './render.ts';
import {
  drawDust,
  drawFlung,
  drawPoisonTint,
  flungAt,
  gassed,
  grabsOf,
  handOf,
  heldAt,
  SQUAD_LOOK,
  windArtOf,
} from './rendersquad.ts';
import { STILL } from './anim.ts';
import { ENEMY_ART } from './sprites.ts';
import { blank, CAM, recorder, stubCanvas, VIEW } from './rendertesting.ts';
import { reloadShare } from './renderdefender.ts';

afterEach(() => vi.unstubAllGlobals());

/** A recorder that also notes each stroke's colour, dash and alpha, and each fill's colour. */
function paint() {
  const r = recorder();
  const c = r.ctx as unknown as Record<string, unknown> & { globalAlpha: number };
  let dash: number[] = [];
  const strokes: { style: unknown; dash: number[]; alpha: number }[] = [];
  const fills: { style: unknown; alpha: number }[] = [];
  c.setLineDash = (d: number[]) => {
    dash = d;
  };
  c.stroke = () => strokes.push({ style: c.strokeStyle, dash, alpha: c.globalAlpha });
  c.fill = () => fills.push({ style: c.fillStyle, alpha: c.globalAlpha });
  c.fillRect = () => fills.push({ style: c.fillStyle, alpha: c.globalAlpha });
  const coloured = (colour: string) => strokes.filter((k) => k.style === colour);
  return { r, strokes, fills, coloured };
}

const base = (): HordeState => {
  const g = newGame();
  return startHorde(g, 1, g.roster[0]!.id, 0, 0);
};
/** A scene with one survivor at (300, 300), a boss with `skills` at (900, 300) and `extra` on top. */
function scene(
  skills: Parameters<typeof horror>[1],
  clock = {},
  extra: Partial<Scene> = {},
): Scene {
  const s = blank() as unknown as HordeState;
  // Walking, so the blank scene (no posts) still draws them.
  s.defenders = [{ ...base().defenders[0]!, x: 300, y: 300, walking: true }];
  horror(s, skills, { x: 900, y: 300 }, { nextAt: 5, ...clock });
  return { ...(s as unknown as Scene), time: 4.5, ...extra };
}

describe('Toxic Bomb (ID-340)', () => {
  it('rings the slot the drum will land on from the wind-up start, in teal and long dashes', () => {
    const m = paint();
    drawScene(m.r.ctx, m.r.art, scene('toxic'), CAM, VIEW);
    const rings = m.coloured(WIND_COLOUR.toxic);
    expect(rings.length).toBeGreaterThan(0);
    // Longer dashes than the Poison pool's ring (8 on, 6 off).
    expect(rings.some((k) => k.dash[0]! > 8)).toBe(true);
    // Before the wind-up, and with another skill winding, no ring.
    const early = paint();
    drawScene(early.r.ctx, early.r.art, { ...scene('toxic'), time: 2 }, CAM, VIEW);
    expect(early.coloured(WIND_COLOUR.toxic)).toHaveLength(0);
    const other = paint();
    drawScene(other.r.ctx, other.r.art, scene('roar'), CAM, VIEW);
    expect(other.coloured(WIND_COLOUR.toxic)).toHaveLength(0);
  });

  it('keeps the ring while the drum is in the air, and draws the drum', () => {
    const m = paint();
    const s = scene(
      'toxic',
      { nextAt: 99 },
      {
        drums: [{ fromX: 900, fromY: 300, x: 300, y: 300, at: 4, lands: 4.8 }],
        time: 4.4,
      },
    );
    drawScene(m.r.ctx, m.r.art, s, CAM, VIEW);
    expect(m.coloured(WIND_COLOUR.toxic).length).toBeGreaterThan(0);
    expect(m.fills.some((f) => f.style === SQUAD_LOOK.drum)).toBe(true);
  });

  it('draws the cloud teal, and a broken throw’s grey and dashed, both gone when they end', () => {
    const cloud = paint();
    const s = scene(
      'toxic',
      { nextAt: 99 },
      { fumes: [{ x: 300, y: 300, at: 1, until: 5 }], time: 3 },
    );
    drawScene(cloud.r.ctx, cloud.r.art, s, CAM, VIEW);
    expect(cloud.coloured(WIND_COLOUR.toxic).some((k) => k.dash.length === 0)).toBe(true);
    const dud = paint();
    drawScene(
      dud.r.ctx,
      dud.r.art,
      { ...s, fumes: [{ x: 300, y: 300, at: 1, until: 5, harmless: true }] },
      CAM,
      VIEW,
    );
    expect(dud.coloured(SQUAD_LOOK.harmless).some((k) => k.dash.length > 0)).toBe(true);
    expect(dud.coloured(WIND_COLOUR.toxic)).toHaveLength(0);
    const over = paint();
    drawScene(over.r.ctx, over.r.art, { ...s, time: 5.5 }, CAM, VIEW);
    expect(over.coloured(WIND_COLOUR.toxic)).toHaveLength(0);
  });

  it('tints a survivor standing in a cloud only: not a harmless cloud, a Poison pool or one outside', () => {
    const at = { x: 300, y: 300, hp: 5 };
    const cloud = { x: 330, y: 300, at: 0, until: 9 };
    expect(gassed({ fumes: [cloud] }, at)).toBe(true);
    expect(gassed({ fumes: [{ ...cloud, harmless: true }] }, at)).toBe(false);
    expect(gassed({ fumes: [{ ...cloud, x: 300 + BOSS_SKILL.toxic.radius + 5 }] }, at)).toBe(false);
    expect(gassed({}, at)).toBe(false);
    expect(gassed({ fumes: [cloud] }, { ...at, hp: 0 })).toBe(false);
    // The scene shows it: a gradient glow in the cloud's teal under the survivor.
    const m = paint();
    const stops: string[] = [];
    (m.r.ctx as unknown as { createRadialGradient: unknown }).createRadialGradient = () => ({
      addColorStop: (_: number, c: string) => stops.push(c),
    });
    drawScene(m.r.ctx, m.r.art, scene('toxic', { nextAt: 99 }, { fumes: [cloud] }), CAM, VIEW);
    expect(stops.some((c) => c.startsWith('rgba(47, 214, 184'))).toBe(true);
    // A Poison pool (Hell's shipping look) tints nobody; and the glow's gradient is built once per context.
    const pool = paint();
    let built = 0;
    (pool.r.ctx as unknown as { createRadialGradient: unknown }).createRadialGradient = () => {
      built++;
      return { addColorStop: () => undefined };
    };
    drawScene(
      pool.r.ctx,
      pool.r.art,
      scene('roar', {}, { pools: [{ x: 330, y: 300, at: 0, until: 9 }] as never }),
      CAM,
      VIEW,
    );
    const before = built;
    drawPoisonTint(pool.r.ctx, { sx: 100, sy: 100 }, 0, CAM);
    drawPoisonTint(pool.r.ctx, { sx: 200, sy: 100 }, 1, CAM);
    expect(built - before).toBe(1);
  });
});

describe('Howl (ID-340)', () => {
  const rings = (s: Scene) => {
    const m = paint();
    drawScene(m.r.ctx, m.r.art, s, CAM, VIEW);
    return m.coloured(WIND_COLOUR.howl);
  };

  it('pulses rings out to the range from the wind-up start; none before or with another skill', () => {
    // The dashed range ring and three pulses.
    const s = scene('howl');
    expect(rings(s)).toHaveLength(4);
    expect(rings(s)[0]!.dash.length).toBeGreaterThan(0);
    expect(rings({ ...s, time: 2 })).toHaveLength(0);
    expect(rings(scene('roar'))).toHaveLength(0);
  });

  it('tells a plated boss by a brighter range ring and a solid ring at its feet', () => {
    const plated = scene(['howl', 'plates']);
    const r = rings(plated);
    // The solid ring at its feet, the range ring and three pulses.
    expect(r).toHaveLength(5);
    expect(r[0]!.dash).toHaveLength(0);
    expect(r[1]!.dash.length).toBeGreaterThan(0);
    expect(r[1]!.alpha).toBeGreaterThanOrEqual(0.45);
    // A plain boss's faintest range ring is fainter.
    expect(rings(scene('howl'))[0]!.alpha).toBeLessThan(r[1]!.alpha);
  });

  it('holds the pulses still with Reduce motion: three equal faint rings and the range ring', () => {
    const pulses = (reduced: boolean) => {
      const anim = new Animator();
      anim.reduced = reduced;
      const m = paint();
      drawScene(m.r.ctx, m.r.art, scene('howl'), CAM, VIEW, null, null, null, anim);
      return m
        .coloured(WIND_COLOUR.howl)
        .slice(1)
        .map((k) => k.alpha);
    };
    const still = pulses(true);
    expect(still).toHaveLength(3);
    expect(new Set(still).size).toBe(1);
    // Moving, the three are at different stages of their pulse.
    expect(new Set(pulses(false)).size).toBeGreaterThan(1);
  });

  it('flashes the range ring for a moment after it goes off', () => {
    const s = scene('howl', { nextAt: 99 }, { time: 10 });
    expect(rings(s)).toHaveLength(0);
    s.enemies[0]!.horror!.fired.howl = 9.8;
    expect(rings(s).length).toBeGreaterThan(0);
    s.enemies[0]!.horror!.fired.howl = 9;
    expect(rings(s)).toHaveLength(0);
  });

  it('puts the daze stars and a greyed reload pie on a stunned survivor, full when no reload runs', () => {
    const s = scene('howl', { nextAt: 99 }, { time: 10 });
    s.defenders[0]!.stunnedUntil = 12;
    const m = paint();
    drawScene(m.r.ctx, m.r.art, s, CAM, VIEW);
    // The pie's wedge is the grey fill, not the reload's gold.
    expect(m.fills.some((f) => f.style === COLOR.reloadGrey)).toBe(true);
    expect(m.fills.some((f) => f.style === COLOR.reload)).toBe(false);
    // The stars' yellow, as a Flashbang's daze draws them.
    expect(m.fills.some((f) => f.style === '#ffe14d')).toBe(true);
    // Free again: none of it.
    const free = paint();
    s.defenders[0]!.stunnedUntil = 9;
    drawScene(free.r.ctx, free.r.art, s, CAM, VIEW);
    expect(free.fills.some((f) => f.style === COLOR.reloadGrey || f.style === '#ffe14d')).toBe(
      false,
    );
    // A reload that runs on during the stun shows its share, grey.
    s.defenders[0]!.stunnedUntil = 12;
    s.defenders[0]!.ammo.primary = 0;
    s.defenders[0]!.reloadedAt.primary = 11;
    expect(reloadShare(s.defenders[0]!, s.time)).not.toBeNull();
    const reloading = paint();
    drawScene(reloading.r.ctx, reloading.r.art, s, CAM, VIEW);
    expect(reloading.fills.some((f) => f.style === COLOR.reloadGrey)).toBe(true);
  });
});

describe('Fling (ID-340)', () => {
  /** A boss at (900, 300) holding a Shambler at (850, 300), wound up. */
  function holding(extra: Partial<Scene> = {}) {
    const s = blank() as unknown as HordeState;
    const prey = enemy(s, { x: 850, y: 300 });
    const boss = horror(s, 'fling', { x: 900, y: 300 }, { nextAt: 5, grab: prey.id });
    return { s: { ...(s as unknown as Scene), time: 4.5, ...extra }, prey, boss };
  }

  it('lists the lifted enemy by id with how far along the wind-up is, only while winding', () => {
    const { s, prey, boss } = holding();
    const g = grabsOf(s);
    expect([...g.keys()]).toEqual([prey.id]);
    expect(g.get(prey.id)!.boss).toBe(boss);
    expect(g.get(prey.id)!.k).toBeCloseTo(1 - 0.5 / BOSS_SKILL.windUp, 9);
    expect(grabsOf({ ...s, time: 2 }).size).toBe(0);
  });

  it('outlines the grabbed enemy in pink; a plated boss with no Fling frame also tethers it', () => {
    const { s, boss } = holding();
    const m = paint();
    drawScene(m.r.ctx, m.r.art, s, CAM, VIEW);
    const pink = m.coloured(WIND_COLOUR.fling);
    // Only the halo round its body (no ring at its feet, it hangs in the fists); no tether.
    expect(pink.filter((k) => k.dash.length === 0)).toHaveLength(1);
    expect(pink.some((k) => k.dash.length > 0)).toBe(false);
    // The plated look keeps the old tether (and lifts the enemy where it stands).
    boss.horror!.skills.push('plates');
    const plated = paint();
    drawScene(plated.r.ctx, plated.r.art, s, CAM, VIEW);
    expect(plated.coloured(WIND_COLOUR.fling).some((k) => k.dash.length > 0)).toBe(true);
    boss.horror!.skills.pop();
    const none = paint();
    drawScene(none.r.ctx, none.r.art, { ...s, time: 2 }, CAM, VIEW);
    expect(none.coloured(WIND_COLOUR.fling)).toHaveLength(0);
  });

  it('flies a thrown enemy along an arc from where it was lifted to the wall, and back to ground', () => {
    const h = base();
    const f: Flung = {
      enemy: { ...enemy(h, { x: 850, y: 300 }) },
      fromX: 850,
      fromY: 300,
      at: 10,
      lands: 10 + BOSS_SKILL.fling.flight,
      row: 3,
    };
    const land = flungLanding(h, f);
    expect(land.target).not.toBeNull();
    const start = flungAt(h, f, 10);
    const mid = flungAt(h, f, 10 + BOSS_SKILL.fling.flight / 2);
    const end = flungAt(h, f, f.lands);
    expect([start.x, start.y]).toEqual([850, 300]);
    expect([end.x, end.y]).toEqual([land.x, land.y]);
    expect(mid.z).toBeGreaterThan(start.z + SQUAD_LOOK.flight - 1);
    expect(end.z).toBeCloseTo(start.z, 9);
    // Drawn as the enemy's own art, outlined.
    stubCanvas();
    const m = paint();
    drawFlung(m.r.ctx, m.r.art, h, f, 10.4, 10.4, CAM, false);
    expect(m.r.drawn).toEqual([ENEMY_ART.shambler.walk[1]]);
    expect(m.coloured(WIND_COLOUR.fling).length).toBeGreaterThanOrEqual(2);
    expect(ENEMY_RADIUS).toBeGreaterThan(0);
  });

  it('a scene with an enemy in the air draws it', () => {
    stubCanvas();
    const h = base() as unknown as Scene;
    const e = enemy(h as unknown as HordeState, { x: 850, y: 300 });
    h.enemies = [];
    const m = paint();
    drawScene(
      m.r.ctx,
      m.r.art,
      {
        ...h,
        time: 10.4,
        flung: [{ enemy: e, fromX: 850, fromY: 300, at: 10, lands: 10.8, row: 3 }],
      },
      CAM,
      VIEW,
    );
    expect(m.r.drawn).toContain(ENEMY_ART.shambler.walk[1]);
  });

  it('kicks up a dust burst where a flung enemy lands, for a moment, and no corpse falls in the air', () => {
    const anim = new Animator();
    const h = base() as unknown as Scene;
    const e = enemy(h as unknown as HordeState, { x: 850, y: 300 });
    const inAir = {
      ...h,
      enemies: [],
      time: 10.4,
      flung: [{ enemy: e, fromX: 850, fromY: 300, at: 10, lands: 10.8, row: 3 }],
    };
    anim.observe({ ...h, enemies: [e], time: 10, shots: [] });
    anim.observe({ ...inAir, shots: [] });
    // It left `enemies` but did not die.
    expect(anim.corpses).toEqual([]);
    expect(anim.dusts).toEqual([]);
    const down = { ...h, enemies: [{ ...e, x: 500, y: 330 }], time: 10.8, shots: [] };
    anim.observe(down);
    expect(anim.corpses).toEqual([]);
    expect(anim.dusts).toEqual([{ x: 500, y: 330, at: 10.8 }]);
    anim.observe({ ...down, time: 10.8 + FLING_DUST.time + 0.1 });
    expect(anim.dusts).toEqual([]);
    // A new fight clears it.
    anim.observe({ ...down, time: 0 });
    expect(anim.dusts).toEqual([]);
  });

  it('paints the dust as a growing, fading ground ring', () => {
    const d = { x: 500, y: 330, at: 10 };
    const early = paint();
    drawDust(early.r.ctx, d, 10.1, CAM);
    const late = paint();
    drawDust(late.r.ctx, d, 10.6, CAM);
    expect(early.fills.length).toBeGreaterThan(0);
    expect(early.fills[0]!.alpha).toBeGreaterThan(late.fills[0]!.alpha);
    const gone = paint();
    drawDust(gone.r.ctx, d, 10 + FLING_DUST.time + 0.01, CAM);
    drawDust(gone.r.ctx, d, 9, CAM);
    expect(gone.fills).toHaveLength(0);
  });
});

describe('Wind-up poses (ID-340)', () => {
  /** The first colour stop of each wind glow the scene builds (its strength at the heart). */
  const glow = (s: Scene): number[] => {
    const m = paint();
    const alphas: number[] = [];
    (m.r.ctx as unknown as { createRadialGradient: unknown }).createRadialGradient = () => ({
      addColorStop: (at: number, c: string) => {
        if (at === 0) alphas.push(Number(c.split(',').at(-1)!.replace(')', '')));
      },
    });
    drawScene(m.r.ctx, m.r.art, s, CAM, VIEW);
    return alphas;
  };

  it('glows stronger only for a plated boss winding a squad skill, not another skill', () => {
    const peak = (a: number[]) => Math.max(...a);
    expect(peak(glow(scene(['howl', 'plates'])))).toBeGreaterThan(peak(glow(scene('howl'))));
    // Roar has no wind-up frame for anyone: a plated boss keeps the normal glow.
    expect(peak(glow(scene(['roar', 'plates'])))).toBeCloseTo(peak(glow(scene('roar'))), 9);
  });

  it('shows a plain Horror in its pose for the skill winding, and nothing else', () => {
    for (const [skill, id] of [
      ['toxic', 'horror-toxic'],
      ['howl', 'horror-howl'],
      ['fling', 'horror-fling'],
    ] as const) {
      const m = paint();
      drawScene(m.r.ctx, m.r.art, scene(skill), CAM, VIEW);
      expect(m.r.drawn, skill).toContain(id);
    }
    const other = paint();
    drawScene(other.r.ctx, other.r.art, scene('roar'), CAM, VIEW);
    expect(other.r.drawn.filter((i) => /horror-(toxic|howl|fling)/.test(String(i)))).toEqual([]);
    const early = paint();
    drawScene(early.r.ctx, early.r.art, { ...scene('howl'), time: 2 }, CAM, VIEW);
    expect(early.r.drawn).not.toContain('horror-howl');
  });

  it('keeps a plated or broken Horror in its own frames', () => {
    const s = blank() as unknown as HordeState;
    const boss = horror(s, ['howl', 'plates'], { x: 900, y: 300 }, { nextAt: 5 });
    const wind = { skill: 'howl' as const };
    expect(windArtOf(boss, wind)).toBeNull();
    boss.horror!.platesOff = true;
    expect(windArtOf(boss, wind)).toBeNull();
    boss.horror!.skills = ['howl'];
    expect(windArtOf(boss, wind)).toBe('horror-howl');
    expect(windArtOf(boss, null)).toBeNull();
  });

  it('holds the drum in the raised hand while Toxic Bomb winds up, fading in', () => {
    const m = paint();
    drawScene(m.r.ctx, m.r.art, scene('toxic'), CAM, VIEW);
    expect(m.fills.some((f) => f.style === SQUAD_LOOK.drum)).toBe(true);
    const none = paint();
    drawScene(none.r.ctx, none.r.art, scene('howl'), CAM, VIEW);
    expect(none.fills.some((f) => f.style === SQUAD_LOOK.drum)).toBe(false);
  });

  it('holds the drum over the head of a plated boss, which has no raised-arm frame', () => {
    const m = paint();
    drawScene(m.r.ctx, m.r.art, scene(['toxic', 'plates']), CAM, VIEW);
    expect(m.fills.some((f) => f.style === SQUAD_LOOK.drum)).toBe(true);
    expect(m.r.drawn).not.toContain('horror-toxic');
  });

  it('finds the hand on the picture: up and right of the feet, turned with the pose', () => {
    const img = { width: 207, height: 199 };
    const feet = { sx: 500, sy: 400 };
    const at = handOf(img, 'horror-fling', feet, 34, CAM, STILL)!;
    // 95% up a picture drawn 34 * 199 / 192 px tall, a little left of its middle.
    expect(at.sy).toBeCloseTo(400 - 0.95 * 34 * (199 / 192), 6);
    expect(at.sx).toBeLessThan(500);
    const toxic = handOf(img, 'horror-toxic', feet, 34, CAM, STILL)!;
    expect(toxic.sx).toBeGreaterThan(500);
    // Leaning back (a wind-up, turned clockwise) swings the hand back, round the feet.
    const lean = handOf(img, 'horror-toxic', feet, 34, CAM, { ...STILL, rot: 0.14 })!;
    expect(lean.sx).toBeGreaterThan(toxic.sx);
    expect(handOf(img, 'horror-walk-b', feet, 34, CAM, STILL)).toBeNull();
  });

  it('remembers where a boss held an enemy per fight, and forgets a cancelled throw', () => {
    const s = blank() as unknown as HordeState;
    stubCanvas();
    const prey = enemy(s, { x: 700, y: 300 });
    const boss = horror(s, 'fling', { x: 900, y: 300 }, { nextAt: 5, grab: prey.id });
    const anim = new Animator();
    const sc = { ...(s as unknown as Scene), time: 4.5 };
    const m = paint();
    anim.observe({ ...sc, shots: [], defenders: [] });
    drawScene(m.r.ctx, m.r.art, sc, CAM, VIEW, null, null, null, anim);
    expect([...anim.held.keys()]).toEqual([prey.id]);
    // The grab is cancelled: its spot is dropped on the next frame.
    delete boss.horror!.grab;
    const later = { ...sc, time: 4.6 };
    drawScene(m.r.ctx, m.r.art, later, CAM, VIEW, null, null, null, anim);
    expect(anim.held.size).toBe(0);
    // A new fight (the clock runs back) starts empty.
    anim.held.set(99, { x: 1, y: 1, dx: 0, dy: 0 });
    anim.observe({ ...sc, time: 0.1, shots: [], defenders: [] });
    expect(anim.held.size).toBe(0);
  });

  it('lifts a held enemy to the fists over the wind-up, at once with Reduce motion', () => {
    const s = blank() as unknown as HordeState;
    const prey = enemy(s, { x: 700, y: 300 });
    const boss = horror(s, 'fling', { x: 900, y: 300 }, { nextAt: 5, grab: prey.id });
    const at = (time: number) => ({ ...(s as unknown as Scene), time });
    const art = paint().r.art;
    const early = 5 - BOSS_SKILL.windUp * 0.95;
    const grab = (time: number) => grabsOf(at(time)).get(prey.id)!;
    const start = heldAt(art, at(early), grab(early), prey, CAM, false)!;
    const late = heldAt(art, at(4.9), grab(4.9), prey, CAM, false)!;
    const snapped = heldAt(art, at(early), grab(early), prey, CAM, true)!;
    // Early, still near where it stood; late and with Reduce motion, over the boss, higher up.
    expect(late.feet.sx).toBeGreaterThan(start.feet.sx);
    expect(late.feet.sy).toBeLessThan(start.feet.sy);
    // (The boss's lean and swell still grow with the wind-up, so the fists move a little.)
    expect(Math.abs(snapped.feet.sx - late.feet.sx)).toBeLessThan(20);
    expect(snapped.feet.sx).toBeGreaterThan(start.feet.sx);
    expect(late.ground.sx).toBeCloseTo(boss.x, 0);
    // Kept in view: never above the top edge.
    const high = enemy(s, { x: 900, y: 0 });
    boss.y = 0;
    const top = heldAt(art, at(4.9), grab(4.9), high, CAM, true)!;
    expect(top.feet.sy).toBeGreaterThan(0);
  });
});
