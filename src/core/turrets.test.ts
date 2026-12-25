// Design §7, as built ID-014: turrets on tower and wall mounts fire while the bank has charge, wear down and jam, and are never destroyed.
import { describe, expect, it } from 'vitest';
import { newBase, type Base, type TurretMount } from './base.ts';
import { ENGINEER_BUFF, MAX_CONDITION, STEP, TURRET } from './data.ts';
import { newHorde, standing, tick } from './horde.ts';
import { turretBuff, turretState } from './hordeshots.ts';
import type { HordeState } from './hordetypes.ts';
import { loadoutFrom } from './loadout.ts';
import { enemy, landed, setup, withTurret, noSpawns } from './testing.ts';

/** The starting base with turrets at `spots`. */
const baseWith = (...spots: [TurretMount, number, number][]): Base =>
  spots.reduce((base, [mount, column, row]) => withTurret(base, mount, column, row), newBase());

/** A horde on `base` with no spawns left and nobody on a post. */
function fight(base: Base): HordeState {
  const s = newHorde(1, { ...setup(), base });
  noSpawns(s);
  s.defenders = [];
  s.bench = [];
  for (const p of s.posts) p.defenderId = null;
  return s;
}

describe('turrets in a horde', () => {
  it("never put an enemy under fire: Suppressing Fire is the squad's (ID-235)", () => {
    const s = fight(baseWith(['tower', 0, 5]));
    s.taken = ['suppressing-fire'];
    const id = enemy(s, { x: 600, y: 440, hp: 100, maxHp: 100 }).id;
    let t = s;
    for (let i = 0; i < 100 && t.enemies.find((o) => o.id === id)!.hp >= 100; i++) {
      t = tick(t, STEP);
    }
    const e = t.enemies.find((o) => o.id === id)!;
    expect(e.hp).toBeLessThan(100);
    expect(e.fireUntil).toBeUndefined();
  });

  it('fire at the nearest enemy in range: 5 damage, wear per shot, charge while it has a target', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    expect(s.energy).toBe(setup().bank);
    const e = enemy(s, { x: 600, y: 440, hp: 100, maxHp: 100 });
    const t = tick(s, STEP);
    expect(t.bullets).toEqual([
      expect.objectContaining({ owner: 'turret:0', fromX: t.turrets[0]!.x, damage: TURRET.damage }),
    ]);
    expect(t.turrets[0]!.condition).toBeCloseTo(MAX_CONDITION - TURRET.shotWear);
    expect(t.energy).toBeCloseTo(setup().bank - TURRET.draw * STEP);
    expect(landed(t).enemies.find((x) => x.id === e.id)!.hp).toBe(100 - TURRET.damage);
    // One shot per 0.5 s.
    const later = landed(tick(t, 0.5));
    expect(later.enemies[0]!.hp).toBe(100 - 2 * TURRET.damage);
  });

  it('take the focused enemy in range over a closer one', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    // Off the line of fire to the far one, which a bullet would otherwise hit first.
    const near = enemy(s, { x: 600, y: 360, hp: 100, maxHp: 100 });
    const far = enemy(s, { x: 900, y: 440, hp: 100, maxHp: 100 });
    s.focusId = far.id;
    const t = landed(tick(s, STEP));
    expect(t.enemies.find((e) => e.id === far.id)!.hp).toBe(95);
    expect(t.enemies.find((e) => e.id === near.id)!.hp).toBe(100);
  });

  it('a wall turret wears only by the damage its segment can still take', () => {
    const s = fight(baseWith(['wall-walk', 0, 0]));
    s.layers[0]!.segments[0]!.hp = 2;
    enemy(s, { x: 520, y: 40, hp: 1e6, maxHp: 1e6 });
    s.turrets[0]!.nextShotAt = 1e9;
    const t = tick(s, STEP);
    expect(t.layers[0]!.segments[0]!.hp).toBe(0);
    expect(t.turrets[0]!.condition).toBeCloseTo(MAX_CONDITION - TURRET.hitWear * 2);
  });

  it('idle turrets draw nothing; a tower reaches 625, a wall mount 500', () => {
    const s = fight(baseWith(['tower', 0, 5], ['wall-walk', 0, 0]));
    const t = tick(s, 1);
    expect(t.energy).toBe(setup().bank);
    const tower = s.turrets.find((x) => x.mount === 'tower')!;
    enemy(s, { x: tower.x + 620, y: tower.y, hp: 100, maxHp: 100 });
    const a = landed(tick(s, STEP));
    expect(a.enemies[0]!.hp).toBe(95);
    const s2 = fight(baseWith(['wall-walk', 0, 0]));
    const wall = s2.turrets[0]!;
    enemy(s2, { x: wall.x + 505, y: wall.y, hp: 100, maxHp: 100 });
    expect(tick(s2, STEP).enemies[0]!.hp).toBe(100);
  });

  it('go dark when the bank is empty, and the bank never goes below 0', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    s.energy = STEP / 2;
    enemy(s, { x: 600, y: 440, hp: 100, maxHp: 100 });
    const t = tick(s, 1);
    expect(t.energy).toBe(0);
    expect(turretState(t, t.turrets[0]!)).toBe('dark');
    expect(t.enemies[0]!.hp).toBe(95); // the one shot before the charge ran out
  });

  it('fire slower below 50 condition, down to half speed; jam at 0', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    s.turrets[0]!.condition = 25;
    enemy(s, { x: 600, y: 440, hp: 1000, maxHp: 1000 });
    const t = tick(s, STEP);
    expect(t.turrets[0]!.nextShotAt).toBeCloseTo(TURRET.fireInterval / 0.75);
    s.turrets[0]!.condition = 0;
    expect(turretState(s, s.turrets[0]!)).toBe('jammed');
    const j = tick(s, 1);
    expect(j.enemies[0]!.hp).toBe(1000);
    expect(j.energy).toBe(setup().bank);
  });

  it('a long fight wears a turret down to jammed', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    s.turrets[0]!.condition = 1;
    enemy(s, { x: 600, y: 440, hp: 1e6, maxHp: 1e6 });
    const t = tick(s, 5);
    expect(t.turrets[0]!.condition).toBe(0);
    expect(turretState(t, t.turrets[0]!)).toBe('jammed');
  });

  it('a wall turret wears when its segment is hit, and goes offline (unworn) when it breaks', () => {
    const s = fight(baseWith(['wall-walk', 0, 0]));
    const seg = s.layers[0]!.segments[0]!;
    enemy(s, { x: 520, y: 40, hp: 1e6, maxHp: 1e6 });
    s.turrets[0]!.nextShotAt = 1e9; // hold fire, so only the hit wears it
    const t = tick(s, STEP);
    expect(t.layers[0]!.segments[0]!.hp).toBe(seg.hp - 5);
    expect(t.turrets[0]!.condition).toBeCloseTo(MAX_CONDITION - TURRET.hitWear * 5);
    t.layers[0]!.segments[0]!.hp = 0;
    expect(turretState(t, t.turrets[0]!)).toBe('offline');
    const c = t.turrets[0]!.condition;
    const later = tick(t, 1);
    expect(later.turrets[0]!.condition).toBe(c);
  });

  it('a standing Engineer within reach speeds a turret up and repairs it; never a jammed one', () => {
    const s = fight(baseWith(['tower', 0, 5]));
    const post = s.posts.find((p) => p.kind === 'tower' && p.row === 4)!; // 80 px away
    const eng = { id: 'e', name: 'E', loadout: loadoutFrom('toolkit') };
    post.defenderId = 'e';
    s.defenders.push(standing(eng, post, 1e9)); // never shoots, so only the turret hits
    expect(turretBuff(s, s.turrets[0]!)).toBeCloseTo(1 + ENGINEER_BUFF);
    s.turrets[0]!.condition = 40;
    enemy(s, { x: 600, y: 440, hp: 100, maxHp: 100 });
    const t = tick(s, STEP);
    expect(landed(t).enemies[0]!.hp).toBeCloseTo(100 - TURRET.damage * (1 + ENGINEER_BUFF));
    expect(t.turrets[0]!.nextShotAt).toBeCloseTo(
      TURRET.fireInterval / ((1 + ENGINEER_BUFF) * (0.5 + 40 / 100)),
    );
    expect(t.turrets[0]!.condition).toBeCloseTo(
      40 - TURRET.shotWear + TURRET.engineerRepair * STEP,
    );
    s.turrets[0]!.condition = 0;
    s.enemies = [];
    expect(tick(s, 1).turrets[0]!.condition).toBe(0);
  });

  it('no Engineer, a walking one or one out of reach gives nothing', () => {
    const s = fight(baseWith(['tower', 0, 7]));
    expect(turretBuff(s, s.turrets[0]!)).toBe(1);
    const post = s.posts.find((p) => p.kind === 'tower' && p.row === 4)!; // 240 px away
    s.defenders.push(standing({ id: 'e', name: 'E', loadout: loadoutFrom('toolkit') }, post, 0));
    expect(turretBuff(s, s.turrets[0]!)).toBe(1);
  });
});
