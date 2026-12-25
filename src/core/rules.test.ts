// Horde rules (ID-006): defenders hit in the camp, injury, the camp falling, and
// recruit cards.
import { describe, expect, it } from 'vitest';
import { chooseCard, rollOffer } from './cards.ts';
import {
  CAMP,
  COLUMNS,
  FALL_WARNING,
  MELEE_REACH,
  SEGMENT_HEIGHT,
  SEGMENTS,
  START_BASE,
  STEP,
} from './data.ts';
import { moveDefender, newHorde, standing, tick } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import { rngFrom } from './rng.ts';
import { enemy, setup, noSpawns, atClock } from './testing.ts';
import { loadoutFrom } from './loadout.ts';

/** Horde 1, a on post 0 (420, 360), no spawns left: only placed enemies move. */
function quiet(): HordeState {
  const s = newHorde(1, setup());
  noSpawns(s);
  return s;
}

/** Quiet with nobody in the fight. */
function empty(): HordeState {
  const s = quiet();
  s.defenders = [];
  for (const p of s.posts) p.defenderId = null;
  return s;
}

/** Bench defender `id` standing on post `postId` of `s` (mutates `s`). */
function field(s: HordeState, id: string, postId: number): void {
  const i = s.bench.findIndex((d) => d.id === id);
  const [spec] = s.bench.splice(i, 1);
  s.defenders.push(standing(spec!, s.posts[postId]!, 0));
  s.posts[postId]!.defenderId = id;
  s.tookPart.push(id);
}

/** An enemy already inside the camp that won't die to a pistol soon. */
const intruder = (s: HordeState, x: number, y: number) =>
  enemy(s, { x, y, hp: 1e6, maxHp: 1e6, inCamp: true });

/** `s` with a's HP at 0, ticked one step: a is injured. */
function injured(s: HordeState): HordeState {
  s.defenders.find((d) => d.id === 'a')!.hp = 0;
  return tick(s, STEP);
}

describe('defenders in the camp', () => {
  it('start at 100 HP', () => {
    const s = quiet();
    expect(s.defenders[0]).toMatchObject({ hp: 100, maxHp: 100 });
  });

  it('an enemy that crosses every layer is in the camp from then on', () => {
    const s = empty();
    s.layers[0]!.segments[2]!.hp = 0;
    enemy(s, { x: 530, y: 200 });
    const after = tick(s, 1);
    expect(after.enemies[0]?.inCamp).toBe(true);
    // An enemy stopped at a wall is not in.
    const t = empty();
    enemy(t, { x: 520, y: 120 });
    expect(tick(t, 1).enemies[0]?.inCamp).toBe(false);
  });

  it('an enemy in the camp hits a defender within reach for its damage, once a second', () => {
    const s = quiet();
    intruder(s, 420 + MELEE_REACH, 360);
    const after = tick(s, STEP);
    expect(after.defenders[0]?.hp).toBe(95);
    expect(tick(after, 1 - 2 * STEP).defenders[0]?.hp).toBe(95);
    expect(tick(after, 1).defenders[0]?.hp).toBe(90);
  });

  it('walks straight to the nearest defender and stops within reach', () => {
    const s = quiet();
    intruder(s, 300, 360);
    const after = tick(s, 5);
    const e = after.enemies[0]!;
    expect(e.y).toBeCloseTo(360);
    expect(Math.hypot(e.x - 420, e.y - 360)).toBeCloseTo(MELEE_REACH);
    expect(after.defenders[0]!.hp).toBeLessThan(100);
  });

  it('walls do not stop an enemy in the camp going back out to a defender', () => {
    const s = quiet();
    // Standing on the far side of a whole wall, but already in the camp.
    intruder(s, 600, 360);
    const after = tick(s, 6);
    expect(after.enemies[0]!.x).toBeCloseTo(420 + MELEE_REACH);
  });

  it('goes for the nearest defender, ties to the lower index', () => {
    const s = quiet();
    field(s, 'b', 1); // (420, 520)
    intruder(s, 420, 440 + 1);
    let after = tick(s, 3);
    expect(after.defenders[1]!.hp).toBeLessThan(100);
    expect(after.defenders[0]!.hp).toBe(100);
    const t = quiet();
    field(t, 'b', 1);
    intruder(t, 420, 440);
    after = tick(t, 3);
    expect(after.defenders[0]!.hp).toBeLessThan(100);
    expect(after.defenders[1]!.hp).toBe(100);
  });

  it('enemies outside never hit defenders', () => {
    const s = quiet();
    enemy(s, { x: 520, y: 360, hp: 1e6, maxHp: 1e6 });
    const after = tick(s, 5);
    expect(after.defenders[0]!.hp).toBe(100);
    expect(after.layers[0]!.segments[4]!.hp).toBeLessThan(200);
  });

  it('with no defender left it walks to the camp line and waits', () => {
    const s = empty();
    intruder(s, 300, 120);
    const after = tick(s, 9);
    expect(after.enemies[0]!.x).toBe(CAMP.x);
    expect(after.layers[0]!.segments.every((g) => g.hp === g.maxHp)).toBe(true);
  });
});

describe('injury', () => {
  it('at 0 HP the defender leaves the fight, frees the post and is injured, not benched', () => {
    const s = quiet();
    s.defenders[0]!.hp = 5;
    intruder(s, 420 + MELEE_REACH, 360);
    const after = tick(s, STEP);
    expect(after.defenders).toEqual([]);
    expect(after.posts[0]!.defenderId).toBeNull();
    expect(after.injured).toEqual([
      {
        defender: { id: 'a', name: 'A', loadout: loadoutFrom('pistol') },
        postId: 0,
        at: 0,
        by: 'shambler',
      },
    ]);
    expect(after.bench.map((d) => d.id)).toEqual(['b', 'c']);
    expect(after.tookPart).toEqual(['a']);
  });

  it('a walker injured on the way frees its reservation', () => {
    const moved = moveDefender(quiet(), 'a', 1);
    if (!moved.ok) throw new Error(moved.code);
    const s = moved.state;
    s.defenders[0]!.hp = 0;
    const after = tick(s, STEP);
    expect(after.posts[1]!.defenderId).toBeNull();
    expect(after.injured[0]!.postId).toBe(1);
  });

  it('an injured defender is never offered on a recruit card', () => {
    const s = quiet();
    s.bench = [];
    s.defenders[0]!.hp = 0;
    const after = tick(s, STEP);
    for (let seed = 0; seed < 50; seed++) {
      const cards = rollOffer(rngFrom({ s: seed }), after);
      expect(cards.every((c) => c.kind === 'upgrade')).toBe(true);
    }
  });
});

describe('the camp falling', () => {
  it('runs with an enemy inside and nobody left, and loses at 10 s', () => {
    const s = empty();
    intruder(s, 300, 120);
    const before = tick(s, FALL_WARNING - 0.5);
    expect(before.outcome).toBe('fighting');
    expect(before.fallingFor).toBeCloseTo(FALL_WARNING - 0.5);
    const after = tick(before, 0.5);
    expect(after.outcome).toBe('lost');
    expect(tick(after, 1)).toEqual({ ...after, acc: 0 });
  });

  it('does not run with nobody left but no enemy inside', () => {
    const s = empty();
    enemy(s, { x: 520, y: 120, hp: 1e6, maxHp: 1e6 });
    const after = tick(s, 20);
    expect(after.fallingFor).toBe(0);
    expect(after.outcome).toBe('fighting');
  });

  it('does not run while a defender is still in the fight', () => {
    const s = quiet();
    s.defenders[0]!.hp = 1e9;
    intruder(s, 300, 120);
    const after = tick(s, 20);
    expect(after.fallingFor).toBe(0);
    expect(after.outcome).toBe('fighting');
  });

  it('resets when a defender is back in the fight', () => {
    const s = empty();
    intruder(s, 300, 120);
    const falling = tick(s, 5);
    expect(falling.fallingFor).toBeGreaterThan(4);
    field(falling, 'b', 1);
    falling.defenders[0]!.hp = 1e9;
    expect(tick(falling, STEP).fallingFor).toBe(0);
  });

  it('pauses during a card offer', () => {
    const s = empty();
    intruder(s, 300, 120);
    const falling = tick(s, 5);
    falling.offer = [{ kind: 'upgrade', id: 'sharpshooter' }];
    expect(tick(falling, 20).fallingFor).toBe(falling.fallingFor);
  });
});

describe('taking part by a recruit card', () => {
  it('a recruit card counts as taking part', () => {
    const s = quiet();
    s.offer = [
      { kind: 'recruit', defender: { id: 'b', name: 'B', loadout: loadoutFrom('pistol') } },
    ];
    expect(chooseCard(s, 0).tookPart).toEqual(['a', 'b']);
  });

  it('a defender dropped to the bench and recruited back takes part once', () => {
    const s = quiet();
    s.tookPart.push('b'); // b fought, then dropped to the bench
    s.offer = [
      { kind: 'recruit', defender: { id: 'b', name: 'B', loadout: loadoutFrom('pistol') } },
    ];
    expect(chooseCard(s, 0).tookPart).toEqual(['a', 'b']);
  });
});

describe('breaches', () => {
  /** Empty, plus an outer layer at column 1 whose slots are all open gaps. */
  function twoLayers(): HordeState {
    const s = empty();
    s.layers.push({
      column: 1,
      x: COLUMNS[1]!,
      segments: Array.from({ length: SEGMENTS }, (_, index) => ({
        index,
        kind: null,
        tier: null,
        hp: 0,
        maxHp: 0,
      })),
    });
    return s;
  }

  it('records a broken gate, a broken wall and an open gap', () => {
    const gate = empty();
    const gateRow = START_BASE.gate;
    gate.layers[0]!.segments[gateRow]!.hp = 0;
    enemy(gate, { x: 530, y: (gateRow + 0.5) * SEGMENT_HEIGHT });
    expect(tick(gate, 1).breaches).toEqual([
      { column: 0, row: gateRow, wave: 1, through: 'gate', time: expect.any(Number) },
    ]);

    const wall = empty();
    wall.wave = 3;
    atClock(wall, (2.5 * wall.timed.seconds) / wall.waveCount); // in stage 3
    wall.layers[0]!.segments[1]!.hp = 0;
    enemy(wall, { x: 530, y: 120 });
    expect(tick(wall, 1).breaches).toEqual([
      { column: 0, row: 1, wave: 3, through: 'wall', time: expect.any(Number) },
    ]);
    // ID-128: an enemy names the wave it came with, though a later one is under way.
    const late = empty();
    late.wave = 3;
    atClock(late, (2.5 * late.timed.seconds) / late.waveCount);
    late.layers[0]!.segments[1]!.hp = 0;
    enemy(late, { x: 530, y: 120, wave: 2 });
    expect(tick(late, 1).breaches).toEqual([
      { column: 0, row: 1, wave: 2, through: 'wall', time: expect.any(Number) },
    ]);

    const gap = empty();
    gap.layers[0]!.segments[4] = { index: 4, kind: null, tier: null, hp: 0, maxHp: 0 };
    enemy(gap, { x: 530, y: 360 });
    expect(tick(gap, 1).breaches).toEqual([
      { column: 0, row: 4, wave: 1, through: 'gap', time: expect.any(Number) },
    ]);
  });

  it('keeps only the first crossing of each layer', () => {
    const s = empty();
    s.layers[0]!.segments[1]!.hp = 0;
    s.layers[0]!.segments[3]!.hp = 0;
    enemy(s, { x: 530, y: 120 });
    enemy(s, { x: 560, y: 280 });
    const after = tick(s, 3);
    expect(after.enemies.every((e) => e.inCamp)).toBe(true);
    expect(after.breaches).toEqual([
      { column: 0, row: 1, wave: 1, through: 'wall', time: expect.any(Number) },
    ]);
  });

  it('records one breach per layer, outer layer first', () => {
    const s = twoLayers();
    s.layers[0]!.segments[3]!.hp = 0;
    enemy(s, { x: 800, y: 280 });
    expect(tick(s, 12).breaches).toEqual([
      { column: 1, row: 3, wave: 1, through: 'gap', time: expect.any(Number) },
      { column: 0, row: 3, wave: 1, through: 'wall', time: expect.any(Number) },
    ]);
  });

  it('an enemy inside the camp walking back over a wall is no breach', () => {
    const s = quiet();
    s.defenders[0]!.x = 700;
    s.defenders[0]!.y = 120;
    intruder(s, 480, 120);
    const after = tick(s, 3);
    expect(after.enemies[0]!.x).toBeGreaterThan(520);
    expect(after.breaches).toEqual([]);
  });

  it('an injury with no hit has no cause', () => {
    expect(injured(quiet()).injured[0]!.by).toBeNull();
  });
});
