// Damage numbers (ID-082): what each hit on an enemy or the wall did, merged per target.
import { describe, expect, it } from 'vitest';
import { xpForLevel } from './stats.ts';
import { BRUTE, CARD, DAMAGE_POP, SEGMENT_HEIGHT, START_BASE, STEP, WEAPONS } from './data.ts';
import { newHorde, tick } from './horde.ts';
import { shamblerHp } from './hordelookup.ts';
import type { Bullet, HordeState } from './hordetypes.ts';
import { loadoutFrom } from './loadout.ts';
import { enemy, setup, noSpawns, atClock } from './testing.ts';

/** Horde 1 with nothing to spawn, and a holding its fire: only hand-placed bullets fly. */
function holding(): HordeState {
  const s = newHorde(1, setup());
  noSpawns(s);
  s.defenders[0]!.nextShotAt = 1e9;
  return s;
}
/** A pistol bullet at (590, 360) heading along +x into an enemy at (600, 360). */
function shoot(s: HordeState, b: Partial<Bullet> = {}): void {
  s.bullets.push({
    x: 590,
    y: 360,
    dx: 1,
    dy: 0,
    speed: 1800,
    damage: 6,
    owner: 'a',
    fromX: 590,
    fromY: 360,
    aim: 10,
    left: 600,
    pierce: 0,
    hit: [],
    tracer: WEAPONS.pistol.tracer,
    ...b,
  });
}
const steps = (s: HordeState, n: number): HordeState => {
  let t = s;
  for (let i = 0; i < n; i++) t = tick(t, STEP);
  return t;
};
const tough = { hp: 1000, maxHp: 1000, stunnedUntil: 99 };

describe('damage numbers on enemies (ID-082)', () => {
  it('a bullet hit leaves one at the enemy with what it dealt', () => {
    const s = holding();
    const e = enemy(s, tough);
    shoot(s);
    const t = tick(s, STEP);
    expect(t.pops).toEqual([
      { x: 600, y: 360, amount: 6, crit: false, on: 'shambler', key: `e${e.id}`, at: 0 },
    ]);
  });

  it("counts a Brute's armour: the number is what it took", () => {
    const s = holding();
    enemy(s, { ...tough, kind: 'brute' });
    shoot(s, { damage: 20 });
    expect(tick(s, STEP).pops[0]).toMatchObject({ amount: 20 - BRUTE.armour, on: 'brute' });
  });

  it('a crit is its own number, never merged with plain hits on the same enemy', () => {
    const s = holding();
    enemy(s, tough);
    shoot(s);
    shoot(s, { damage: 12, crit: true });
    shoot(s);
    const t = tick(s, STEP);
    expect(t.pops.map((p) => [p.amount, p.crit])).toEqual([
      [12, false],
      [12, true],
    ]);
  });

  it('hits on one enemy within the merge window add up; later ones start a new number', () => {
    const s = holding();
    enemy(s, tough);
    shoot(s);
    let t = tick(s, STEP);
    shoot(t);
    t = tick(t, STEP);
    expect(t.pops.map((p) => p.amount)).toEqual([12]);
    t = steps(t, Math.ceil(DAMAGE_POP.merge / STEP));
    shoot(t);
    t = tick(t, STEP);
    expect(t.pops.map((p) => p.amount)).toEqual([12, 6]);
  });

  it('hits on two enemies are two numbers', () => {
    const s = holding();
    const a = enemy(s, { ...tough, y: 300 });
    const b = enemy(s, tough);
    shoot(s, { y: 300, fromY: 300 });
    shoot(s);
    expect(
      tick(s, STEP)
        .pops.map((p) => p.key)
        .sort(),
    ).toEqual([`e${a.id}`, `e${b.id}`].sort());
  });

  it('a crit from the trigger rides its bullet into a crit number', () => {
    // A high level puts a Gunner's crit chance well above 0: some first rounds crit, some don't.
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = newHorde(seed, {
        ...setup(),
        roster: [{ id: 'a', name: 'A', loadout: loadoutFrom('pistol'), xp: xpForLevel(100) }],
      });
      noSpawns(s);
      enemy(s, { ...tough, x: 650 });
      const fired = tick(s, STEP);
      const b = fired.bullets[0]!;
      let t = fired;
      for (let i = 0; i < 20 && t.pops.length === 0; i++) t = tick(t, STEP);
      // A shambler has no armour and nothing else hits it: the number is the bullet's damage.
      expect(t.pops[0]).toMatchObject({ amount: b.damage, crit: b.crit === true });
      seen.add(b.crit === true);
    }
    expect([...seen].sort()).toEqual([false, true]);
  });

  it('a blade strike leaves one too', () => {
    const s = newHorde(1, setup());
    noSpawns(s);
    s.defenders[0]!.loadout = loadoutFrom('knife');
    const e = enemy(s, { ...tough, x: 440 });
    const t = steps(s, 3);
    expect(t.pops).toHaveLength(1);
    expect(t.pops[0]!.key).toBe(`e${e.id}`);
    expect(t.pops[0]!.amount).toBeCloseTo(1000 - t.enemies[0]!.hp, 9);
  });

  it('a burn ticks into a few merged numbers that add up to what it burned', () => {
    const s = holding();
    s.taken = ['incendiary-rounds'];
    const e = enemy(s, tough);
    shoot(s, { damage: 10 });
    const t = steps(s, Math.round(1 / STEP));
    // The bullet's hit and the burn's ticks: together all the enemy lost.
    const onIt = t.pops.filter((p) => p.key === `e${e.id}`);
    const total = onIt.reduce((n, p) => n + p.amount, 0);
    expect(total).toBeCloseTo(1000 - t.enemies[0]!.hp, 9);
    expect(total).toBeGreaterThan(10 + CARD.burn.share[2]! * shamblerHp(t) * 0.5);
    // About one number per merge window, not one per step.
    expect(onIt.length).toBeLessThanOrEqual(Math.ceil(1 / DAMAGE_POP.merge) + 1);
    expect(onIt.length).toBeGreaterThan(1);
  });

  it('a dead enemy takes no number', () => {
    const s = holding();
    s.fires.push({ x: 600, y: 360, at: 0, until: 5 });
    enemy(s, { ...tough, hp: 0 });
    expect(tick(s, STEP).pops).toEqual([]);
  });

  it('keeps at most the cap, dropping the oldest', () => {
    const s = holding();
    // One fire covers them all, stacked on its centre: one number each, the first five dropped.
    for (let i = 0; i < DAMAGE_POP.cap + 5; i++) enemy(s, { ...tough, x: 600, y: 360 });
    s.fires.push({ x: 600, y: 360, at: 0, until: 5 });
    const ids = s.enemies.map((e) => e.id);
    const t = tick(s, STEP);
    expect(t.enemies.every((e) => e.hp < 1000)).toBe(true);
    expect(t.pops.map((p) => p.key)).toEqual(ids.slice(5).map((id) => `e${id}`));
  });

  it('goes after DAMAGE_POP.keep s, and all go when the horde ends', () => {
    const s = holding();
    enemy(s, tough);
    shoot(s);
    let t = tick(s, STEP);
    expect(t.pops).toHaveLength(1);
    t = steps(t, Math.ceil(DAMAGE_POP.keep / STEP) + 1);
    expect(t.pops).toEqual([]);
    const ended = holding();
    atClock(noSpawns(ended));
    ended.pops.push({ x: 1, y: 1, amount: 1, crit: false, on: 'wall', key: 'w0:0', at: 0 });
    const after = tick(ended, STEP);
    expect(after.outcome).toBe('won');
    expect(after.pops).toEqual([]);
  });
});

describe('damage numbers on the wall (ID-082)', () => {
  it('a blow on a segment leaves one over it, keyed by layer and row', () => {
    const s = newHorde(1, setup());
    s.defenders = [];
    noSpawns(s);
    const row = START_BASE.gate;
    enemy(s, { x: 530, y: (row + 0.5) * SEGMENT_HEIGHT });
    const t = steps(s, Math.round(0.5 / STEP));
    const layer = t.layers[0]!;
    expect(t.pops).toEqual([
      {
        x: layer.x,
        y: (row + 0.5) * SEGMENT_HEIGHT,
        amount: 5,
        crit: false,
        on: 'wall',
        key: `w${layer.column}:${row}`,
        at: expect.any(Number),
      },
    ]);
  });
});

describe('damage numbers on the wall, at its last HP (ID-082)', () => {
  it('a blow that breaks a segment shows only the HP it had left', () => {
    const s = newHorde(1, setup());
    s.defenders = [];
    noSpawns(s);
    const row = START_BASE.gate;
    s.layers[0]!.segments[row]!.hp = 3;
    enemy(s, { x: 530, y: (row + 0.5) * SEGMENT_HEIGHT });
    const t = steps(s, Math.round(0.5 / STEP));
    expect(t.layers[0]!.segments[row]!.hp).toBe(0);
    expect(t.pops.map((p) => [p.on, p.amount])).toEqual([['wall', 3]]);
  });
});

describe('damage numbers by key (ID-329)', () => {
  it('when the cap drops the oldest number, a later hit still merges into the newer one on its key', () => {
    const s = holding();
    const k = enemy(s, tough);
    const m = enemy(s, { ...tough, y: 500 });
    const key = `e${k.id}`;
    // K's plain number (the oldest of all), then its crit, then fillers up to the cap.
    s.pops = [
      { x: 600, y: 360, amount: 3, crit: false, on: 'shambler', key, at: 0 },
      { x: 600, y: 360, amount: 5, crit: true, on: 'shambler', key, at: 0 },
      ...Array.from({ length: DAMAGE_POP.cap - 2 }, (_, i) => ({
        x: 1,
        y: 1,
        amount: 1,
        crit: false,
        on: 'wall' as const,
        key: `w9:${i}`,
        at: 0,
      })),
    ];
    // In one step: a plain hit on M drops K's plain number, then a crit on K.
    shoot(s, { y: 500, fromY: 500, damage: 6 });
    shoot(s, { damage: 12, crit: true });
    const t = tick(s, STEP);
    expect(t.pops.filter((p) => p.key === key).map((p) => [p.amount, p.crit])).toEqual([
      [17, true],
    ]);
    expect(t.pops.find((p) => p.key === `e${m.id}`)?.amount).toBe(6);
    expect(t.pops).toHaveLength(DAMAGE_POP.cap);
  });
});

describe('orange crit numbers (ID-262)', () => {
  it('a top crit bullet leaves a top number, apart from a plain crit on the same enemy', () => {
    const s = holding();
    enemy(s, tough);
    shoot(s, { damage: 12, crit: true });
    shoot(s, { damage: 30, crit: true, top: true });
    shoot(s, { damage: 12, crit: true });
    shoot(s, { damage: 30, crit: true, top: true });
    const t = tick(s, STEP);
    expect(t.pops.map((p) => [p.amount, p.crit, p.top ?? false])).toEqual([
      [24, true, false],
      [60, true, true],
    ]);
  });

  it('a plain hit or a plain crit carries no top mark', () => {
    const s = holding();
    enemy(s, tough);
    shoot(s);
    shoot(s, { damage: 12, crit: true });
    expect(tick(s, STEP).pops.every((p) => !('top' in p))).toBe(true);
  });
});

describe('a Ricochet keeps an orange crit (ID-262)', () => {
  it('the bounce off a top crit round leaves a top number on the next enemy', () => {
    const s = holding();
    s.taken = ['ricochet'];
    s.cardLevels = { ricochet: 1 };
    const first = enemy(s, tough);
    const next = enemy(s, { ...tough, x: 640, y: 380 });
    shoot(s, { damage: 30, crit: true, top: true });
    const t = steps(s, 10);
    const on = (id: number) => t.pops.filter((p) => p.key === `e${id}`);
    expect(on(first.id).map((p) => [p.crit, p.top])).toEqual([[true, true]]);
    expect(on(next.id).length).toBeGreaterThan(0);
    expect(on(next.id).every((p) => p.crit && p.top === true)).toBe(true);
  });
});
