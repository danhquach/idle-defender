// ID-296: Piercing Rounds Mk III, bleed. Every squad bullet hit on an enemy that survives it (each enemy a
// bullet pierces too) adds a stack of 0.5% of this wave's Shambler HP a second for 4 s, at most 5 stacks,
// each with its own timer. Only Mk III, only while the card is held. Mk II and III raise the pierce chance.
import { describe, expect, it } from 'vitest';
import { chooseCard } from './cards.ts';
import { CARD, SEGMENT_HEIGHT, STEP, WEAPONS } from './data.ts';
import { TECH_FX, type TechId } from './techdata.ts';
import { bleedStacks } from './hordeeffects.ts';
import { extraPierce, WALL_GUN } from './hordeshots.ts';
import { newHorde, tick } from './horde.ts';
import { shamblerHp } from './hordelookup.ts';
import type { Bullet, Enemy, HordeState, UpgradeId } from './hordetypes.ts';
import { createRng } from './rng.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const ROW4 = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;
const FX = CARD.pierceBleed;
const MK2: TechId[] = ['piercing-rounds-mk2'];
const MK3: TechId[] = [...MK2, 'piercing-rounds-mk3'];

/** Horde 1, nothing to spawn, nobody fires; `tech` researched. */
function quiet(tech: readonly TechId[] = []): HordeState {
  const s = newHorde(1, { ...setup(), ...(tech.length > 0 ? { tech } : {}) });
  noSpawns(s);
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
/** `s` with card `id` taken once. */
function held(s: HordeState, id: UpgradeId): HordeState {
  const t = chooseCard({ ...s, offer: [{ kind: 'upgrade', id }] }, 0);
  t.offer = null;
  return t;
}
const pierce = (tech: readonly TechId[] = MK3): HordeState => held(quiet(tech), 'piercing-rounds');
/** A still enemy (stunned for good) so no one walks or separates. */
const still = (s: HordeState, x: number, y = ROW4, over: Partial<Enemy> = {}): Enemy =>
  enemy(s, { x, y, hp: BIG, maxHp: BIG, stunnedUntil: 1e9, ...over });
const find = (s: HordeState, id: number) => s.enemies.find((e) => e.id === id)!;
/** A pistol bullet 10 px from `e`, flying at it. */
const shoot = (s: HordeState, e: Enemy, damage = 10, over: Partial<Bullet> = {}): void => {
  s.bullets.push({
    x: e.x - 10,
    y: e.y,
    dx: 1,
    dy: 0,
    speed: 1800,
    damage,
    owner: 'a',
    fromX: e.x - 10,
    fromY: e.y,
    aim: 100,
    left: 1000,
    pierce: 0,
    hit: [],
    tracer: WEAPONS.pistol.tracer,
    ...over,
  } satisfies Bullet);
};
/** One step in which `e` was shot once. */
const hitStep = (s: HordeState, e: Enemy, over: Partial<Bullet> = {}): HordeState => {
  shoot(s, e, 10, over);
  return tick(s, STEP);
};
/** `n` plain steps. */
const run = (s: HordeState, n: number): HordeState => {
  let t = s;
  for (let i = 0; i < n; i++) t = tick(t, STEP);
  return t;
};
const lostHp = (e: Enemy): number => BIG - e.hp;
const per = (s: HordeState): number => FX.share * shamblerHp(s) * STEP;
const STEPS = Math.round(FX.seconds / STEP);

describe('Piercing Rounds Mk III bleed: damage and timer (ID-296)', () => {
  it('one stack totals exactly 2% of a Shambler’s HP over its 4 s, and ends on time', () => {
    const s = pierce();
    const a = still(s, 700);
    let t = hitStep(s, a);
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    t = run(t, STEPS - 1 - 1);
    // One step before its end: still running (one tick of it to come).
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    t = run(t, 1);
    // At its end: gone from the count, and its last tick was the 80th.
    expect(bleedStacks(t, find(t, a.id))).toBe(0);
    expect(lostHp(find(t, a.id)) - 10).toBeCloseTo(FX.share * FX.seconds * shamblerHp(t), 6);
    expect(find(t, a.id).bleeds).toBeDefined();
    t = run(t, 1);
    expect(find(t, a.id).bleeds).toBeUndefined();
    const before = lostHp(find(t, a.id));
    t = run(t, 5);
    expect(lostHp(find(t, a.id))).toBe(before);
  });

  it('adds nothing at all on a hit that kills, and on one that does not, one stack', () => {
    const s = pierce();
    const dead = still(s, 700, ROW4, { hp: 5, maxHp: 5 });
    const t = hitStep(s, dead);
    expect(find(t, dead.id)?.bleeds).toBeUndefined();
    const u = pierce();
    const live = still(u, 700);
    const v = hitStep(u, live);
    expect(bleedStacks(v, find(v, live.id))).toBe(1);
  });

  it('stacks to 5 and no more; at the cap the oldest stack goes, so steady fire holds 5', () => {
    const s = pierce();
    const a = still(s, 700);
    let t = s;
    for (let i = 0; i < 7; i++) t = hitStep(t, a);
    const e = find(t, a.id);
    expect(bleedStacks(t, e)).toBe(FX.stacks);
    expect(e.bleeds).toHaveLength(FX.stacks);
    // Hits on steps 0..6, so the stacks that stand are from steps 2..6.
    const start = t.time - 7 * STEP;
    expect(e.bleeds![0]).toBeCloseTo(start + 2 * STEP + FX.seconds, 9);
    expect(e.bleeds![4]).toBeCloseTo(start + 6 * STEP + FX.seconds, 9);
    // Five stacks take five times one's rate in a step with no hit.
    const was = lostHp(e);
    const u = run(t, 1);
    expect(lostHp(find(u, a.id)) - was).toBeCloseTo(FX.stacks * per(u), 9);
  });

  it('gives each stack its own timer: a hit at 0 s and one at 2 s count 1, 2, then 1, then 0', () => {
    const s = pierce();
    const a = still(s, 700);
    const half = Math.round(2 / STEP);
    let t = hitStep(s, a);
    t = run(t, half - 1);
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    t = hitStep(t, a);
    expect(bleedStacks(t, find(t, a.id))).toBe(2);
    // The first ends at 4 s, the second at 6 s.
    t = run(t, STEPS - half - 1);
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    t = run(t, half);
    expect(bleedStacks(t, find(t, a.id))).toBe(0);
    t = run(t, 1);
    expect(find(t, a.id).bleeds).toBeUndefined();
  });

  it('gives a stack to each enemy a bullet pierces, and a lone bullet to one only', () => {
    const s = pierce();
    const a = still(s, 700);
    const b = still(s, 740);
    const t = hitStep(s, a, { pierce: 1 });
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    expect(bleedStacks(t, find(t, b.id))).toBe(1);
    const u = pierce();
    const a2 = still(u, 700);
    const b2 = still(u, 740);
    const t2 = hitStep(u, a2);
    expect(bleedStacks(t2, find(t2, a2.id))).toBe(1);
    expect(find(t2, b2.id).bleeds).toBeUndefined();
  });

  it('puts a stack on the second enemy only when the first dies of the hit', () => {
    const s = pierce();
    const a = still(s, 700, ROW4, { hp: 5, maxHp: 5 });
    const b = still(s, 740);
    const t = hitStep(s, a, { pierce: 1 });
    expect(t.enemies.some((e) => e.id === a.id && e.bleeds !== undefined)).toBe(false);
    expect(bleedStacks(t, find(t, b.id))).toBe(1);
  });

  it('gives a shotgun’s pellets a stack each, up to 5', () => {
    const s = pierce();
    const a = still(s, 700);
    for (let i = 0; i < 8; i++) shoot(s, a);
    const t = tick(s, STEP);
    expect(bleedStacks(t, find(t, a.id))).toBe(FX.stacks);
    const u = pierce();
    const b = still(u, 700);
    for (let i = 0; i < 3; i++) shoot(u, b);
    const v = tick(u, STEP);
    expect(bleedStacks(v, find(v, b.id))).toBe(3);
  });

  it('gives a Ricochet bounce a stack on the enemy it reaches', () => {
    const s = held(pierce(), 'ricochet');
    const a = still(s, 700);
    const b = still(s, 700, ROW4 + 60);
    let t = hitStep(s, a);
    expect(find(t, b.id).bleeds).toBeUndefined();
    t = run(t, 3);
    expect(bleedStacks(t, find(t, b.id))).toBe(1);
  });

  it('gives none from Shock Mk III’s chain jumps, which never reach a card hit', () => {
    const tech: TechId[] = [...MK3, 'shock-rounds', 'shock-rounds-mk2', 'shock-rounds-mk3'];
    const s = held(pierce(tech), 'shock-rounds');
    const a = still(s, 700);
    const b = enemy(s, { x: 700, y: ROW4 + 40, hp: BIG, maxHp: BIG });
    const t = hitStep(s, a);
    expect(bleedStacks(t, find(t, a.id))).toBe(1);
    expect(find(t, b.id).shockUntil).toBeDefined();
    expect(find(t, b.id).bleeds).toBeUndefined();
  });

  it.each(['turret:1', WALL_GUN])(
    'gives none from a turret’s or the Wall Machine Gun’s bullets (%s)',
    (owner) => {
      const s = pierce();
      const a = still(s, 700);
      const t = hitStep(s, a, { owner });
      expect(find(t, a.id).bleeds).toBeUndefined();
      expect(lostHp(find(t, a.id))).toBeGreaterThan(0);
    },
  );
});

describe('Piercing Rounds Mk III bleed: how it takes (ID-296)', () => {
  /** `s` with `e` bleeding one stack from now, one step run. */
  const bleeding = (s: HordeState, e: Enemy): HordeState => {
    e.bleeds = [s.time + FX.seconds];
    return run(s, 1);
  };

  it('ignores armour and a Shield and a boss takes the same flat amount', () => {
    const s = pierce();
    const plain = still(s, 700);
    const brute = still(s, 700, ROW4 + 100, { kind: 'brute' });
    const shield = still(s, 700, ROW4 - 100, { shielded: true });
    plain.bleeds = [s.time + FX.seconds];
    brute.bleeds = [s.time + FX.seconds];
    shield.bleeds = [s.time + FX.seconds];
    const t = run(s, 1);
    for (const e of [plain, brute, shield]) expect(lostHp(find(t, e.id))).toBeCloseTo(per(t), 9);
  });

  it('is raised by Cauterise, as the wire’s bleed is', () => {
    const s = held(pierce(), 'cauterise');
    const a = still(s, 700, ROW4, { scorchUntil: 1e9 });
    const t = bleeding(s, a);
    expect(lostHp(find(t, a.id))).toBeCloseTo(per(t) * (1 + CARD.cauterise.taken), 9);
  });

  it('is a steady loss: no hit flash, and no kill feat when it kills', () => {
    const s = pierce();
    const a = still(s, 700, ROW4, { hp: per(s) / 2, maxHp: 10 });
    const t = bleeding(s, a);
    expect(t.enemies.some((e) => e.id === a.id)).toBe(false);
    expect(t.feats.some((f) => f.kind === 'kill')).toBe(false);
    const u = pierce();
    const b = still(u, 700);
    const v = bleeding(u, b);
    expect(find(v, b.id).burnt).toBeCloseTo(per(v), 9);
  });

  it('lets a poisoned enemy it kills burst', () => {
    const s = pierce();
    const a = still(s, 700, ROW4, {
      hp: per(s) / 2,
      maxHp: 10,
      toxUntil: 1e9,
      toxBurst: 7,
      toxDps: 0,
    });
    const b = still(s, 700, ROW4 + 20);
    const t = bleeding(s, a);
    expect(t.enemies.some((e) => e.id === a.id)).toBe(false);
    expect(t.blasts.some((x) => x.skill === 'toxin')).toBe(true);
    expect(lostHp(find(t, b.id))).toBeGreaterThanOrEqual(7);
  });
});

describe('Piercing Rounds Mk II and Mk III: only Mk III bleeds, the chance is raised (ID-296)', () => {
  const bleedsAny = (s: HordeState): boolean => s.enemies.some((e) => e.bleeds !== undefined);

  it('bleeds at Mk III with the card held, and not at Mk II, unheld or unresearched', () => {
    const run1 = (s: HordeState) => {
      const a = still(s, 700);
      still(s, 740);
      return hitStep(s, a, { pierce: 1 });
    };
    expect(bleedsAny(run1(pierce(MK3)))).toBe(true);
    expect(bleedsAny(run1(pierce(MK2)))).toBe(false);
    expect(bleedsAny(run1(pierce([])))).toBe(false);
    // Mk III researched with the card not held.
    expect(bleedsAny(run1(quiet(MK3)))).toBe(false);
    // Mk III with a different card held.
    expect(bleedsAny(run1(held(quiet(MK3), 'incendiary-rounds')))).toBe(false);
  });

  it('leaves the fight as it was with Mk III researched and the card not held', () => {
    const play = (tech: readonly TechId[]) => {
      const s = quiet(tech);
      const a = still(s, 700);
      still(s, 740);
      const t = run(hitStep(s, a, { pierce: 1 }), 30);
      return JSON.stringify([t.enemies, t.rng, t.pops, t.impacts]);
    };
    expect(play(MK3)).toBe(play([]));
  });

  it('raises the chance by ×1.1 at Mk II and ×1.2 at Mk III, with one draw a shot either way', () => {
    expect(TECH_FX.mk.pierceChance).toEqual([1.1, 1.2]);
    const at = (tech: readonly TechId[], level: number, roll: number): [number, number] => {
      const s = pierce(tech);
      s.cardLevels = { ...s.cardLevels, 'piercing-rounds': level };
      let draws = 0;
      const out = extraPierce(s, () => {
        draws += 1;
        return roll;
      });
      return [out, draws];
    };
    // Level 1: 25% base, 27.5% at Mk II, 30% at Mk III.
    expect(at([], 1, 0.26)).toEqual([0, 1]);
    expect(at(MK2, 1, 0.26)).toEqual([1, 1]);
    expect(at(MK2, 1, 0.28)).toEqual([0, 1]);
    expect(at(MK3, 1, 0.28)).toEqual([1, 1]);
    // Level 3: 75% base, 82.5% at Mk II, 90% at Mk III.
    expect(at(MK2, 3, 0.85)).toEqual([0, 1]);
    expect(at(MK3, 3, 0.85)).toEqual([1, 1]);
    expect(at(MK3, 3, 0.91)).toEqual([0, 1]);
    // One draw a shot whatever the Mk, so no fight's RNG stream moves: the same count over 50 shots.
    const draws = (tech: readonly TechId[]): number => {
      const base = createRng(7);
      let n = 0;
      const s = pierce(tech);
      for (let i = 0; i < 50; i++) extraPierce(s, () => (n++, base()));
      return n;
    };
    expect([draws([]), draws(MK2), draws(MK3)]).toEqual([50, 50, 50]);
  });
});
