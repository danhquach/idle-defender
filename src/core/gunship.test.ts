// Design §4, ID-291: Gunship Run. A helicopter flies in (no fire), hovers firing for its stay, flies off;
// it fires at the most dangerous enemy, else the densest group, and deals a share of the Shambler HP a
// second to every enemy within its circle. A fight without it is byte for byte what it was.
import { describe, expect, it } from 'vitest';
import { AUTO_AIM, DAMAGE_POP, FIELD, SKILL_IDS, SKILLS, STEP } from './data.ts';
import { clearFight, newHorde, tickInPlace } from './horde.ts';
import { dangerous, flyGunship, gunshipTarget, POP_SIDE } from './hordegunship.ts';
import { addPop } from './hordepops.ts';
import { onField } from './hordefield.ts';
import { densest } from './hordethrow.ts';
import { shamblerHp } from './hordelookup.ts';
import type { Enemy, HordeState } from './hordetypes.ts';
import { skillLeft, skillLock, useSkill } from './skills.ts';
import type { TechId } from './techdata.ts';
import { enemy, setup } from './testing.ts';

const hold = { hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9 };
const clock = (): Enemy['horror'] =>
  ({ boss: 0, skills: [], next: {}, fired: {}, chargeUntil: 0, charged: false }) as never;

/** A fight with both skills picked, nothing to spawn, no squad fire, `tech` researched. */
function fight(tech: TechId[] = [], skills: HordeState['skills'] = [...SKILL_IDS]): HordeState {
  const s = newHorde(1, { ...setup(), skills: [...skills], ...(tech.length ? { tech } : {}) });
  s.toSpawn = 0;
  s.cash = 100;
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}

function called(s: HordeState): HordeState {
  const r = useSkill(s, 'gunship', 0, 0);
  if (!r.ok) throw new Error(r.code);
  for (const d of r.state.defenders) d.nextShotAt = 1e9;
  return r.state;
}

/** One step. */
const step = (s: HordeState): HordeState => tickInPlace(s, STEP);
const run = (s: HordeState, seconds: number): HordeState => tickInPlace(s, seconds);

/** A held enemy far off the field, so the fight goes on with nothing to fire at. */
/** One firing step of a helicopter already over the field, no tick (so nothing walks or is pushed apart). */
function shot(s: HordeState): void {
  s.gunship = { from: 0, until: 99, lookAt: 0 };
  s.time = 1;
  flyGunship(s);
}

const keepAlive = (s: HordeState): void => void enemy(s, { x: FIELD.right + 50, y: 100, ...hold });

describe('the skill (ID-291)', () => {
  it('has the design’s starting numbers', () => {
    expect(SKILLS.gunship).toEqual({
      aim: 'none',
      cost: 40,
      cooldown: 60,
      arrive: 0.8,
      stay: 6,
      leave: 0.8,
      look: 0.5,
      group: 80,
      radius: 50,
      share: 1,
    });
    expect(SKILL_IDS).toEqual(['airstrike', 'gunship']);
  });

  it('ignores the aim, pays like the Airstrike and cools down from the call', () => {
    const s = fight();
    const g = called(s);
    expect(g.cash).toBe(60);
    expect(skillLeft(g, 'gunship')).toBe(60);
    expect(skillLock(g, 'gunship')).toEqual({ ok: false, code: 'not-ready' });
    expect(g.gunship).toEqual({ from: 0.8, until: 6.8, lookAt: 0.8 });
    // A wild aim is no refusal: it has none.
    expect(useSkill(s, 'gunship', -5, 99999).ok).toBe(true);
    expect(useSkill(s, 'gunship', NaN, NaN).ok).toBe(true);
    // The Airstrike still refuses it.
    expect(useSkill(s, 'airstrike', -5, 0)).toEqual({ ok: false, code: 'aim-field' });
    expect(() => useSkill(s, 'airstrike', NaN, 0)).toThrow(RangeError);
  });

  it('is refused unless picked, and with no cash in the full game', () => {
    expect(useSkill(fight([], ['airstrike']), 'gunship', 0, 0)).toEqual({
      ok: false,
      code: 'research-skill',
      skill: 'gunship',
    });
    const s = fight();
    s.cash = 10;
    expect(useSkill(s, 'gunship', 0, 0)).toEqual({ ok: false, code: 'no-cash' });
  });
});

describe('a fight without it is the fight it was (golden protection)', () => {
  it('an Airstrike-only fight has no gunship key, and cooldowns hold only the Airstrike', () => {
    const s = fight([], ['airstrike']);
    expect(s.cooldowns).toEqual({ airstrike: 0 });
    expect(Object.hasOwn(s, 'gunship')).toBe(false);
    keepAlive(s);
    run(s, 5);
    expect(Object.hasOwn(s, 'gunship')).toBe(false);
    expect(Object.keys(s.cooldowns)).toEqual(['airstrike']);
  });

  it('a fight that picked it has the cooldown key, and no helicopter until called', () => {
    const s = fight();
    expect(s.cooldowns).toEqual({ airstrike: 0, gunship: 0 });
    expect(Object.hasOwn(s, 'gunship')).toBe(false);
  });

  it('the helicopter is gone from the state after it has flown off', () => {
    const s = called(fight());
    keepAlive(s);
    run(s, 6.8 - 0.01);
    expect(s.gunship).toBeDefined();
    run(s, 0.8 + 0.1);
    expect(Object.hasOwn(s, 'gunship')).toBe(false);
  });

  it('is cleared when the horde ends during the stay', () => {
    const s = called(fight());
    expect(s.gunship).toBeDefined();
    clearFight(s);
    expect(Object.hasOwn(s, 'gunship')).toBe(false);
  });

  it('an Airstrike blast with no research has no radius key; with Firepower it carries it', () => {
    const s = fight();
    const r = useSkill(s, 'airstrike', 1000, 400);
    if (!r.ok) throw new Error(r.code);
    keepAlive(r.state);
    run(r.state, 0.7);
    expect(r.state.blasts.length).toBeGreaterThan(0);
    for (const b of r.state.blasts) expect(Object.hasOwn(b, 'radius')).toBe(false);
    const t = fight(['airstrike-fire-1']);
    const q = useSkill(t, 'airstrike', 1000, 400);
    if (!q.ok) throw new Error(q.code);
    keepAlive(q.state);
    run(q.state, 0.7);
    for (const b of q.state.blasts) expect(b.radius).toBeCloseTo(66, 9);
  });

  it('draws no random number', () => {
    const s = called(fight());
    enemy(s, { x: 1000, y: 400, ...hold });
    const before = JSON.stringify(s.rng);
    // Only the fight's own spawn draws could move it, and nothing spawns: the helicopter adds none.
    run(s, 8);
    expect(JSON.stringify(s.rng)).toBe(before);
  });
});

describe('timing', () => {
  it('does no damage while it flies in, then fires from 0.8 s to 6.8 s', () => {
    const s = called(fight());
    const e = enemy(s, { x: 1000, y: 400, ...hold, elite: true });
    run(s, 0.79);
    expect(e.hp).toBe(1e9);
    run(s, 0.1);
    expect(e.hp).toBeLessThan(1e9);
    const mark = e.hp;
    run(s, 6.8 - 0.89 - 0.2);
    expect(e.hp).toBeLessThan(mark);
    run(s, 0.4);
    const late = e.hp;
    run(s, 0.3);
    expect(e.hp).toBe(late);
  });

  it('deals one Shambler HP a second', () => {
    const s = called(fight());
    const e = enemy(s, { x: 1000, y: 400, ...hold });
    run(s, 0.8);
    const from = e.hp;
    run(s, 1);
    expect(from - e.hp).toBeCloseTo(shamblerHp(s), 4);
    // Picked alone it works ×2 (SQUAD_SKILLS.solo, ID-100).
    const t = called(fight());
    t.freeSkills = { power: 2 };
    const f = enemy(t, { x: 1000, y: 400, ...hold });
    run(t, 0.8);
    const fromT = f.hp;
    run(t, 1);
    expect(fromT - f.hp).toBeCloseTo(2 * shamblerHp(t), 4);
  });

  it('the stay is 6 s, 8 s with Readiness I and 10 s with II (the best tier, not the sum)', () => {
    const stay = (tech: TechId[]): number => {
      const g = called(fight(tech)).gunship!;
      return g.until - g.from;
    };
    expect(stay([])).toBeCloseTo(6, 9);
    expect(stay(['gunship', 'gunship-ready-1'])).toBeCloseTo(8, 9);
    expect(stay(['gunship', 'gunship-ready-1', 'gunship-ready-2'])).toBeCloseTo(10, 9);
  });

  it('counts the cooldown from the call (60 s, fly-in included)', () => {
    const s = called(fight());
    keepAlive(s);
    run(s, 59);
    expect(skillLock(s, 'gunship')).toEqual({ ok: false, code: 'not-ready' });
    run(s, 1.1);
    expect(skillLock(s, 'gunship')).toBeNull();
  });

  it('holds its fire with nothing on the field, its stay still running, and fires when one comes', () => {
    const s = called(fight());
    keepAlive(s);
    run(s, 3);
    expect(s.gunship!.targetId).toBeUndefined();
    const late = enemy(s, { x: 1000, y: 400, ...hold });
    step(s);
    expect(s.gunship!.targetId).toBe(late.id);
    run(s, 1);
    expect(late.hp).toBeLessThan(1e9);
    // The stay was not extended: it ends at 6.8 s.
    run(s, 3.5);
    const hp = late.hp;
    run(s, 0.5);
    expect(late.hp).toBe(hp);
  });
});

describe('the fire circle', () => {
  it('hits every enemy within 50 px of the fire point, to the edge, and no one past it', () => {
    const s = fight();
    const boss = enemy(s, { x: 1000, y: 400, ...hold, horror: clock(), kind: 'horror' });
    const edge = enemy(s, { x: 1050, y: 400, ...hold });
    const out = enemy(s, { x: 1050.5, y: 400, ...hold });
    const diag = enemy(s, { x: 1000 + 30, y: 400 + 40, ...hold });
    shot(s);
    expect(boss.hp).toBeLessThan(1e9);
    expect(edge.hp).toBeLessThan(1e9);
    expect(diag.hp).toBeLessThan(1e9);
    expect(out.hp).toBe(1e9);
  });

  it('is wider with Firepower: 60 px at I, 70 px at II', () => {
    for (const [tech, reach] of [
      [['gunship', 'gunship-fire-1'], 60],
      [['gunship', 'gunship-fire-1', 'gunship-fire-2'], 70],
    ] as const) {
      const s = fight([...tech]);
      enemy(s, { x: 1000, y: 400, ...hold, elite: true });
      const inside = enemy(s, { x: 1000 + reach, y: 400, ...hold });
      const outside = enemy(s, { x: 1000 + reach + 1, y: 400, ...hold });
      shot(s);
      expect(inside.hp).toBeLessThan(1e9);
      expect(outside.hp).toBe(1e9);
    }
  });

  it('armour, plates and the shield never apply: a Brute takes what a Shambler does', () => {
    const s = called(fight());
    const a = enemy(s, { x: 1000, y: 400, ...hold, elite: true });
    const b = enemy(s, { x: 1010, y: 400, ...hold, kind: 'brute' });
    run(s, 1.8);
    expect(1e9 - b.hp).toBeCloseTo(1e9 - a.hp, 4);
  });

  it('shows one damage number per enemy for a second of fire (they merge)', () => {
    const s = called(fight());
    const e = enemy(s, { x: 1000, y: 400, ...hold });
    run(s, 0.8);
    let most = 0;
    const seen = new Set<number>();
    for (let i = 0; i < Math.round(1 / STEP); i++) {
      step(s);
      for (const p of s.pops) if (p.key === `g${e.id}`) seen.add(p.at);
      most = Math.max(most, s.pops.filter((p) => p.key === `g${e.id}`).length);
    }
    // One number a merge window (0.25 s), never one a step.
    expect(seen.size).toBeLessThanOrEqual(Math.ceil(1 / DAMAGE_POP.merge) + 1);
    expect(most).toBeLessThanOrEqual(Math.ceil(DAMAGE_POP.keep / DAMAGE_POP.merge));
    expect(s.pops.every((p) => !p.crit)).toBe(true);
  });

  it("its number stands beside the survivors' on the same enemy, never over it", () => {
    const s = called(fight());
    const e = enemy(s, { x: 1000, y: 400, ...hold });
    run(s, 0.8);
    step(s);
    addPop(s, e.x, e.y, 5, false, e.kind, `e${e.id}`);
    const mine = s.pops.filter((p) => p.key === `e${e.id}`);
    const gat = s.pops.filter((p) => p.key === `g${e.id}`);
    expect(mine).toHaveLength(1);
    expect(gat.length).toBeGreaterThan(0);
    for (const p of gat) expect(p.x - mine[0]!.x).toBeGreaterThanOrEqual(POP_SIDE);
  });
});

describe('the target', () => {
  const at = (s: HordeState, x: number, y: number, more: Partial<Enemy> = {}): Enemy =>
    enemy(s, { x, y, ...hold, ...more });

  it('a boss first, then a Horror, then an elite, then the densest group', () => {
    const s = fight();
    for (let i = 0; i < 6; i++) at(s, 1300 + i * 5, 600);
    expect(gunshipTarget(s)!.x).toBeGreaterThanOrEqual(1300);
    const elite = at(s, 1200, 100, { elite: true });
    expect(gunshipTarget(s)).toBe(elite);
    const horror = at(s, 1500, 200, { kind: 'horror' });
    expect(gunshipTarget(s)).toBe(horror);
    const boss = at(s, 1550, 700, { kind: 'horror', horror: clock() });
    expect(gunshipTarget(s)).toBe(boss);
  });

  it('inside a rank, the one nearest the wall, then the lowest id', () => {
    const s = fight();
    const far = at(s, 1500, 100, { elite: true });
    const near = at(s, 900, 300, { elite: true });
    expect(dangerous(onField(s))).toBe(near);
    const twin = at(s, 900, 500, { elite: true });
    expect(near.id).toBeLessThan(twin.id);
    expect(dangerous(onField(s))).toBe(near);
    expect(far.id).toBeLessThan(near.id);
  });

  it('a mini-boss with a clock is an elite, not a boss', () => {
    const s = fight();
    const mini = at(s, 1400, 100, { kind: 'horror', horror: clock(), elite: true });
    const horror = at(s, 1500, 100, { kind: 'horror' });
    expect(dangerous(onField(s))).toBe(horror);
    expect(mini).toBeDefined();
  });

  it('the densest group counts the 80 px circle, itself included; ties go nearest the wall then lowest id', () => {
    const s = fight();
    for (let i = 0; i < 4; i++) at(s, 1400 + i * 10, 400);
    for (let i = 0; i < 4; i++) at(s, 700 + i * 10, 400);
    const pick = densest(s, onField(s), 80)!;
    expect(pick.x).toBe(700);
    const t = fight();
    const a = at(t, 900, 100);
    at(t, 900, 150);
    expect(densest(t, onField(t), 80)).toBe(a);
    // The circle is 80 px, not the Airstrike's 260.
    const u = fight();
    at(u, 900, 100);
    at(u, 900, 200);
    at(u, 900, 300);
    const lone = densest(u, onField(u), 80)!;
    expect(lone.y).toBe(100);
  });

  it('ignores the dead, the camp, enemies behind the outer wall and off the field', () => {
    const s = fight();
    at(s, 1000, 400, { hp: 0 });
    at(s, 1000, 400, { inCamp: true });
    at(s, 10, 400);
    at(s, FIELD.right + 5, 400);
    expect(onField(s)).toEqual([]);
    expect(gunshipTarget(s)).toBeUndefined();
  });

  it('picks again every 0.5 s', () => {
    const s = called(fight());
    const a = at(s, 1000, 400);
    run(s, 0.8 + STEP);
    expect(s.gunship!.targetId).toBe(a.id);
    const picked = s.gunship!.lookAt;
    expect(picked).toBeCloseTo(0.8 + 0.5, 1);
    const boss = at(s, 1300, 300, { kind: 'horror', horror: clock() });
    run(s, 0.3);
    expect(s.gunship!.targetId).toBe(a.id);
    run(s, 0.3);
    expect(s.gunship!.targetId).toBe(boss.id);
  });

  it('picks again the same step its target is dead (killed earlier), with no damage at the dead spot', () => {
    const s = called(fight());
    const first = at(s, 1000, 400, { elite: true });
    run(s, 0.8 + STEP);
    expect(s.gunship!.targetId).toBe(first.id);
    const second = at(s, 1500, 100, { elite: true });
    const bystander = at(s, 1005, 400);
    first.hp = 0;
    const before = bystander.hp;
    step(s);
    expect(s.gunship!.targetId).toBe(second.id);
    expect(bystander.hp).toBe(before);
  });

  it('a target its own fire kills is replaced on the next step', () => {
    const s = called(fight());
    const weak = at(s, 1000, 400, { elite: true, hp: 0.1, maxHp: 0.1, stunnedUntil: 1e9 });
    const next = at(s, 1500, 100);
    run(s, 0.8 + STEP);
    expect(weak.hp).toBe(0);
    expect(s.gunship!.targetId).toBe(weak.id);
    step(s);
    expect(s.gunship!.targetId).toBe(next.id);
  });

  it('a target that walks into the camp is let go', () => {
    const s = called(fight());
    const walker = at(s, 1000, 400, { elite: true });
    const other = at(s, 1500, 100);
    run(s, 0.8 + STEP);
    expect(s.gunship!.targetId).toBe(walker.id);
    walker.inCamp = true;
    step(s);
    expect(s.gunship!.targetId).toBe(other.id);
  });

  it('follows its target between looks', () => {
    const s = called(fight());
    const walker = at(s, 1000, 400, { elite: true });
    run(s, 0.8 + STEP);
    walker.x = 1020;
    walker.y = 420;
    step(s);
    expect([s.gunship!.x, s.gunship!.y]).toEqual([1020, 420]);
  });

  it('flyGunship does nothing without a helicopter', () => {
    const s = fight();
    const e = at(s, 1000, 400);
    const before = JSON.stringify(s);
    flyGunship(s);
    expect(JSON.stringify(s)).toBe(before);
    expect(e.hp).toBe(1e9);
    expect(AUTO_AIM.min).toBe(4);
  });
});
