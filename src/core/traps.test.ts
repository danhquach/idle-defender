// Design §7, as built ID-017: basic traps (spikes, barbed wire) on the outer layer's
// strip, standing on the base, triggered once per enemy, worn down and broken but
// never destroyed.
import { describe, expect, it } from 'vitest';
import { newBase, type Base, type TrapKind } from './base.ts';
import { ENEMIES, STEP, TRAP_DURABILITY, TRAP_STRIP, TRAPS } from './data.ts';
import { newHorde, tick } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import { enemy, setup, withTrap, noSpawns } from './testing.ts';

/** Inside the strip, level with row 1. */
const IN = { x: TRAP_STRIP.x + TRAP_STRIP.width / 2, y: 120 };
const STRIDE = ENEMIES.shambler.speed * STEP;

/** The starting base with traps at `cells`. */
const baseWith = (...cells: [TrapKind, number][]): Base =>
  cells.reduce((base, [kind, row]) => withTrap(base, kind, row), newBase());

/** A horde on `base` with no spawns left and nobody on a post. */
function fight(base: Base): HordeState {
  const s = newHorde(1, { ...setup(), base });
  noSpawns(s);
  s.defenders = [];
  s.bench = [];
  for (const p of s.posts) p.defenderId = null;
  return s;
}

describe('traps in a fight', () => {
  it('spikes deal their damage once to each enemy that enters, costing 1 durability each', () => {
    let s = fight(baseWith(['spikes', 1]));
    const a = enemy(s, IN);
    const b = enemy(s, { ...IN, x: IN.x + 30 });
    s = tick(s, 10 * STEP);
    const hp = s.enemies.map((e) => e.hp);
    expect(hp).toEqual([20 - TRAPS.spikes.damage, 20 - TRAPS.spikes.damage]);
    expect(s.traps[0]!.durability).toBe(TRAP_DURABILITY - 2);
    expect(s.traps[0]!.hit).toEqual([a.id, b.id]);
    // Spikes don't slow.
    expect(s.enemies[0]!.x).toBeCloseTo(IN.x - 10 * STRIDE);
  });

  it('a spike kill counts like any kill', () => {
    let s = fight(baseWith(['spikes', 1]));
    enemy(s, { ...IN, hp: 5 });
    s = tick(s, 2 * STEP);
    expect(s.enemies).toEqual([]);
    expect(s.xp).toBe(ENEMIES.shambler.xp);
  });

  it('a spike kill clears the focus on it', () => {
    let s = fight(baseWith(['spikes', 1]));
    const e = enemy(s, { ...IN, hp: 5 });
    s.focusId = e.id;
    s = tick(s, 2 * STEP);
    expect(s.focusId).toBeNull();
  });

  it('ignores an enemy already in the camp', () => {
    let s = fight(baseWith(['spikes', 1]));
    enemy(s, { ...IN, inCamp: true });
    s = tick(s, STEP);
    expect(s.enemies[0]!.hp).toBe(20);
    expect(s.traps[0]!.durability).toBe(TRAP_DURABILITY);
  });

  it('an enemy walking into barbed wire is caught from its next step', () => {
    let s = fight(baseWith(['wire', 1]));
    const edge = TRAP_STRIP.x + TRAP_STRIP.width + STRIDE / 2;
    enemy(s, { ...IN, x: edge });
    s = tick(s, STEP); // full stride, now inside
    expect(s.enemies[0]!.x).toBeCloseTo(edge - STRIDE);
    expect(s.traps[0]!.hit).toEqual([]);
    s = tick(s, STEP); // triggers, then walks at half speed
    expect(s.traps[0]!.hit).toHaveLength(1);
    expect(s.enemies[0]!.x).toBeCloseTo(edge - STRIDE - STRIDE * TRAPS.wire.slow);
  });

  it('barbed wire holds an enemy to half speed while inside, and only inside', () => {
    let s = fight(baseWith(['wire', 1]));
    const near = TRAP_STRIP.x + 5 * STRIDE * TRAPS.wire.slow;
    enemy(s, { ...IN, x: near });
    enemy(s, { ...IN, y: 280 }); // row 3: no trap
    s = tick(s, 4 * STEP);
    expect(s.enemies[0]!.x).toBeCloseTo(near - 4 * STRIDE * TRAPS.wire.slow);
    expect(s.enemies[0]!.hp).toBe(20);
    expect(s.enemies[1]!.x).toBeCloseTo(IN.x - 4 * STRIDE);
    expect(s.traps[0]!.durability).toBe(TRAP_DURABILITY - 1);
    // Out of the cell, it walks at full speed again.
    s = tick(s, 4 * STEP);
    const left = s.enemies[0]!.x;
    s = tick(s, STEP);
    expect(left).toBeLessThan(TRAP_STRIP.x);
    expect(s.enemies[0]!.x).toBeCloseTo(left - STRIDE);
  });

  it('leaves enemies outside the strip alone', () => {
    let s = fight(baseWith(['spikes', 1]));
    enemy(s, { ...IN, x: TRAP_STRIP.x + TRAP_STRIP.width + 5 });
    enemy(s, { ...IN, x: TRAP_STRIP.x - 5 });
    s = tick(s, STEP);
    expect(s.enemies.map((e) => e.hp)).toEqual([20, 20]);
    expect(s.traps[0]!.durability).toBe(TRAP_DURABILITY);
  });

  it('wears out after its durability in triggers; a broken trap neither hurts nor slows', () => {
    let s = fight(baseWith(['spikes', 1], ['wire', 3]));
    for (let i = 0; i < TRAP_DURABILITY; i++) {
      enemy(s, IN);
      enemy(s, { ...IN, y: 280 });
      s = tick(s, STEP);
      s.enemies = [];
    }
    expect(s.traps.map((t) => t.durability)).toEqual([0, 0]);
    const spiked = enemy(s, IN);
    const wired = enemy(s, { ...IN, y: 280 });
    s = tick(s, STEP);
    expect(s.enemies.find((e) => e.id === spiked.id)!.hp).toBe(20);
    expect(s.enemies.find((e) => e.id === wired.id)!.x).toBeCloseTo(IN.x - STRIDE);
    expect(s.traps.map((t) => t.durability)).toEqual([0, 0]);
    expect(s.traps[0]!.hit).toHaveLength(TRAP_DURABILITY);
  });

  it('an enemy that slides into another row triggers that cell’s trap too, once', () => {
    let s = fight(baseWith(['spikes', 1], ['spikes', 2]));
    const e = enemy(s, IN);
    s = tick(s, STEP);
    s.enemies[0]!.y = 200; // row 2
    s = tick(s, 3 * STEP);
    expect(s.enemies[0]!.hp).toBe(20 - 2 * TRAPS.spikes.damage);
    expect(s.traps.map((t) => t.hit)).toEqual([[e.id], [e.id]]);
  });
});
