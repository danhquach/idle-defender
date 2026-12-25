// ID-294: Shock Rounds Mk III, chain lightning. Each Shock Rounds hit arcs to the nearest other enemy within
// 80 px of the last one struck, up to 2 jumps, each for 50% of the hit's damage and a shock; nobody is struck twice
// by one chain, nobody inside the camp is a target, and it is on only at Mk III with the card held.
import { describe, expect, it } from 'vitest';
import { chooseCard } from './cards.ts';
import { ARC_CAP, ARC_FLASH, CARD, SEGMENT_HEIGHT, STEP, WEAPONS } from './data.ts';
import { TECH_FX, type TechId } from './techdata.ts';
import { clearFight, newHorde, tick } from './horde.ts';
import { hitDamage } from './hordeshots.ts';
import type { Bullet, Enemy, HordeState, UpgradeId } from './hordetypes.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const ROW4 = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;
const MK3: readonly TechId[] = ['shock-rounds', 'shock-rounds-mk2', 'shock-rounds-mk3'];
const MK2: readonly TechId[] = ['shock-rounds', 'shock-rounds-mk2'];
const CHAIN = TECH_FX.mk.chain;

/** Horde 1, nothing to spawn, nobody fires; `tech` researched. */
function quiet(tech: readonly TechId[] = []): HordeState {
  const s = newHorde(1, { ...setup(), ...(tech.length > 0 ? { tech } : {}) });
  noSpawns(s);
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
function held(s: HordeState, id: UpgradeId, level = 1): HordeState {
  let t = s;
  for (let i = 0; i < level; i++) {
    t = chooseCard({ ...t, offer: [{ kind: 'upgrade', id }] }, 0);
    t.offer = null;
  }
  return t;
}
/** Shock Rounds held, Mk III researched. */
const shocky = (tech: readonly TechId[] = MK3, level = 1): HordeState =>
  held(quiet(tech), 'shock-rounds', level);
/** A standing enemy that never moves (stunned for good, so it can't be shocked either). */
const still = (s: HordeState, x: number, y = ROW4, over: Partial<Enemy> = {}): Enemy =>
  enemy(s, { x, y, hp: BIG, maxHp: BIG, stunnedUntil: 1e9, ...over });
/** A free enemy: it can be shocked (it may drift a fraction of a px in a step). */
const free = (s: HordeState, x: number, y = ROW4, over: Partial<Enemy> = {}): Enemy =>
  enemy(s, { x, y, hp: BIG, maxHp: BIG, ...over });
const find = (s: HordeState, id: number): Enemy => s.enemies.find((e) => e.id === id)!;
const shoot = (s: HordeState, e: Enemy, damage = 10): void => {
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
  } satisfies Bullet);
};
const hit = (s: HordeState, e: Enemy, damage = 10): HordeState => {
  shoot(s, e, damage);
  return tick(s, STEP);
};
/** HP `id` lost in `t` against what it had in `s`. */
const lost = (s: HordeState, t: HordeState, id: number): number => find(s, id).hp - find(t, id).hp;

describe('the chain (ID-294)', () => {
  it('reaches an enemy 80 px away, not 80.000001 or 81 (positive control: the 80 px one is hit)', () => {
    for (const [gap, struck] of [
      [80, true],
      [CHAIN.range - 0.5, true],
      [80.000001, false],
      [81, false],
    ] as const) {
      const s = shocky();
      const a = still(s, 300);
      const b = still(s, 300 + gap);
      const t = hit(s, a);
      expect(lost(s, t, b.id) > 0, `gap ${gap}`).toBe(struck);
      expect(t.arcs?.length ?? 0, `gap ${gap}`).toBe(struck ? 1 : 0);
    }
  });

  it('measures the second jump from the first jump’s target, not from the enemy hit', () => {
    const s = shocky();
    const a = still(s, 300);
    const b = still(s, 370);
    const c = still(s, 440); // 140 from a, 70 from b
    const t = hit(s, a);
    expect(lost(s, t, b.id)).toBeGreaterThan(0);
    expect(lost(s, t, c.id)).toBeGreaterThan(0);
  });

  it('makes exactly 2 jumps, along a line of enemies 40 px apart', () => {
    const s = shocky();
    const line = [0, 1, 2, 3, 4].map((i) => still(s, 300 + i * 40));
    const t = hit(s, line[0]!);
    expect(line.map((e) => lost(s, t, e.id) > 0)).toEqual([true, true, true, false, false]);
    expect(t.arcs).toHaveLength(CHAIN.jumps);
    expect(t.arcs![0]).toMatchObject({ fromX: 300, x: 340, y: ROW4 });
    expect(t.arcs![1]).toMatchObject({ fromX: 340, x: 380 });
  });

  it('takes the nearest, and on an exact tie the lowest id (whatever the list order)', () => {
    const s = shocky();
    const a = still(s, 300);
    const far = still(s, 300, ROW4 + 60);
    const low = still(s, 300, ROW4 - 40);
    const high = still(s, 300, ROW4 + 40);
    s.enemies.reverse();
    const t = hit(s, a);
    // a's nearest are low and high (40 each): the lowest id (low) first, then high is nearest to it.
    expect(t.arcs![0]).toMatchObject({ x: 300, y: ROW4 - 40 });
    expect(lost(s, t, far.id)).toBe(0);
    expect(low.id).toBeLessThan(high.id);
    expect(lost(s, t, low.id)).toBeGreaterThan(0);
    // The nearer of two is taken even when it has the higher id.
    const u = shocky();
    const ua = still(u, 300);
    const farther = still(u, 330);
    const nearer = still(u, 310);
    expect(farther.id).toBeLessThan(nearer.id);
    const v = hit(u, ua);
    expect(v.arcs![0]).toMatchObject({ x: 310 });
  });

  it('never strikes an enemy twice, and never the one hit: two enemies make one jump and stop', () => {
    const s = shocky();
    const a = still(s, 300);
    const b = still(s, 340);
    const t = hit(s, a);
    expect(lost(s, t, a.id)).toBeCloseTo(10, 9);
    expect(lost(s, t, b.id)).toBeCloseTo(5, 9);
    expect(t.arcs).toHaveLength(1);
  });

  it('a jump is 50% of the hit’s damage, and the second jump is the same 50%, not half again', () => {
    const s = shocky();
    const [a, b, c] = [300, 340, 380].map((x) => still(s, x));
    const t = hit(s, a!, 12);
    expect(lost(s, t, a!.id)).toBeCloseTo(12, 9);
    expect(lost(s, t, b!.id)).toBeCloseTo(12 * CHAIN.share, 9);
    expect(lost(s, t, c!.id)).toBeCloseTo(12 * CHAIN.share, 9);
  });

  it('jump damage goes through the target’s own armour, as a bullet’s does', () => {
    const s = shocky();
    const a = still(s, 300);
    const brute = still(s, 340, ROW4, { kind: 'brute' });
    const t = hit(s, a, 40);
    expect(lost(s, t, brute.id)).toBeCloseTo(hitDamage(brute, 40 * CHAIN.share), 9);
    expect(lost(s, t, brute.id)).toBeLessThan(40 * CHAIN.share);
  });

  it('Armour-piercing, with an ammo card held, lets the jump ignore its share of armour too', () => {
    const s = shocky([...MK3, 'armour-piercing']);
    const a = still(s, 300);
    const brute = still(s, 340, ROW4, { kind: 'brute' });
    const t = hit(s, a, 40);
    expect(lost(s, t, brute.id)).toBeCloseTo(
      hitDamage(brute, 40 * CHAIN.share, false, false, TECH_FX.pierce),
      9,
    );
    expect(lost(s, t, brute.id)).toBeGreaterThan(hitDamage(brute, 40 * CHAIN.share));
  });

  it('Cauterise: a scorched jump target takes its extra, an unscorched one does not', () => {
    const s = held(shocky(), 'cauterise');
    const a = still(s, 300);
    const hot = still(s, 340, ROW4, { scorchUntil: 1e9 });
    const cold = still(s, 380, ROW4, { scorchUntil: 0 });
    const t = hit(s, a, 10);
    expect(lost(s, t, hot.id)).toBeCloseTo(5 * (1 + CARD.cauterise.taken), 9);
    expect(lost(s, t, cold.id)).toBeCloseTo(5, 9);
  });

  it('overkill does not travel: a hit on an enemy with 3 HP left jumps for half of 3', () => {
    const s = shocky();
    const a = still(s, 300, ROW4, { hp: 3 });
    const b = still(s, 340);
    const t = hit(s, a, 10);
    expect(lost(s, t, b.id)).toBeCloseTo(1.5, 9);
    expect(t.arcs).toHaveLength(1);
  });

  it('a hit that kills still chains, and a kill by a jump is credited to the shooter', () => {
    const s = shocky();
    const a = still(s, 300, ROW4, { hp: 5 });
    const b = still(s, 340, ROW4, { hp: 1 });
    const c = still(s, 380);
    const t = hit(s, a, 10);
    expect(find(t, a.id)).toBeUndefined();
    expect(find(t, b.id)).toBeUndefined();
    // The chain went on from the enemy the jump killed.
    expect(lost(s, t, c.id)).toBeGreaterThan(0);
    expect(t.feats.filter((f) => f.kind === 'kill' && f.by === 'a')).toHaveLength(2);
  });

  it('a poisoned enemy killed by a jump bursts (Toxin Rounds’ burst), crediting its neighbours', () => {
    const run = (poison: boolean): { t: HordeState; bystander: number; s: HordeState } => {
      const s = shocky();
      const a = still(s, 300);
      const b = still(
        s,
        340,
        ROW4,
        poison ? { hp: 1, toxUntil: 1e9, toxDps: 1, toxBurst: 50 } : { hp: 1 },
      );
      // 45 px past b: inside the burst's radius, but chain range lets a second jump reach it too.
      const by = still(s, 385);
      return { s, t: hit(s, a), bystander: by.id + 0 * b.id };
    };
    const plain = run(false);
    const toxic = run(true);
    const extra = lost(toxic.s, toxic.t, toxic.bystander) - lost(plain.s, plain.t, plain.bystander);
    expect(extra).toBeCloseTo(50, 9);
  });

  it('draws no burn, poison or knock-back on a jump target and starts no chain of its own', () => {
    const s = shocky();
    const a = still(s, 300);
    const b = still(s, 340);
    const c = still(s, 380);
    const d = still(s, 420);
    const t = hit(s, a);
    for (const x of [b, c, d]) {
      const e = find(t, x.id);
      expect(e.burnUntil).toBeUndefined();
      expect(e.toxUntil).toBeUndefined();
      expect(e.x).toBe(x.x);
    }
    expect(lost(s, t, d.id)).toBe(0);
  });

  it('every shotgun pellet that hits starts its own chain: 3 pellets, 3 chains', () => {
    const s = shocky();
    const a = still(s, 300);
    const b = still(s, 340);
    shoot(s, a);
    shoot(s, a);
    shoot(s, a);
    const t = tick(s, STEP);
    expect(lost(s, t, a.id)).toBeCloseTo(30, 9);
    expect(lost(s, t, b.id)).toBeCloseTo(15, 9);
    expect(t.arcs).toHaveLength(3);
  });

  it('a Wall Machine Gun round (turret-owned) does not reach the card and so does not chain', () => {
    const s = shocky();
    const a = still(s, 300);
    const b = still(s, 340);
    shoot(s, a);
    s.bullets[0]!.owner = 'turret:wall-gun';
    const t = tick(s, STEP);
    expect(lost(s, t, a.id)).toBeGreaterThan(0);
    expect(lost(s, t, b.id)).toBe(0);
    expect('arcs' in t).toBe(false);
  });
});

describe('the camp line (ID-294)', () => {
  it('an enemy inside the camp (inCamp) is not struck and gets no arc; the same enemy outside is', () => {
    for (const [inCamp, struck] of [
      [true, false],
      [false, true],
    ] as const) {
      const s = shocky();
      const a = still(s, 300);
      const b = still(s, 340, ROW4, { inCamp });
      const t = hit(s, a);
      expect(lost(s, t, b.id) > 0, `inCamp ${inCamp}`).toBe(struck);
      expect(t.arcs?.length ?? 0, `inCamp ${inCamp}`).toBe(struck ? 1 : 0);
    }
  });

  it('skips the camp enemy and takes the next-nearest outside; a hit on a camp enemy still chains out', () => {
    const s = shocky();
    const a = still(s, 300);
    const inside = still(s, 330, ROW4, { inCamp: true });
    const out = still(s, 370);
    const t = hit(s, a);
    expect(lost(s, t, inside.id)).toBe(0);
    expect(lost(s, t, out.id)).toBeGreaterThan(0);
    const u = shocky();
    const c = still(u, 300, ROW4, { inCamp: true });
    const d = still(u, 340);
    expect(lost(u, hit(u, c), d.id)).toBeGreaterThan(0);
  });
});

describe('the shock on each jump (ID-294)', () => {
  const secs = CARD.shock.seconds[0]! * TECH_FX.mk.shock[1]!;

  it('shocks the enemy hit and each jump target for the card’s own seconds', () => {
    const s = shocky();
    const ids = [300, 340, 380].map((x) => free(s, x).id);
    const t = hit(s, find(s, ids[0]!));
    for (const id of ids) {
      expect(find(t, id).shockUntil, `enemy ${id}`).toBeCloseTo(find(t, ids[0]!).shockUntil!, 9);
      expect(find(t, id).shockUntil! - (t.time - STEP)).toBeCloseTo(secs, 6);
    }
  });

  it('half the seconds on a heavy kind', () => {
    const s = shocky();
    const a = free(s, 300);
    const brute = free(s, 340, ROW4, { kind: 'brute' });
    const t = hit(s, a);
    expect(find(t, brute.id).shockUntil! - (t.time - STEP)).toBeCloseTo(secs * CARD.shock.heavy, 6);
  });

  it('a target inside its 1 s immunity takes the damage but is not shocked again', () => {
    const s = shocky();
    const a = free(s, 300);
    const b = free(s, 340, ROW4, { shockUntil: s.time - 0.1 });
    const t = hit(s, a, 10);
    expect(find(t, b.id).shockUntil).toBe(s.time - 0.1);
    expect(lost(s, t, b.id)).toBeCloseTo(5, 9);
  });
});

describe('the chain is only on at Mk III, with the card held (ID-294)', () => {
  const neighbours = (s: HordeState): { a: Enemy; b: Enemy } => {
    const a = still(s, 300);
    return { a, b: still(s, 340) };
  };

  it('Mk II, Mk III without the card, and no research chain nothing and leave no arcs key', () => {
    const cases: [string, HordeState][] = [
      ['Mk II held', shocky(MK2)],
      ['unlock only', shocky(['shock-rounds'])],
      ['no research', held(quiet(), 'shock-rounds')],
      ['Mk III, card not held', quiet(MK3)],
      ['Mk III, another ammo card', held(quiet(MK3), 'incendiary-rounds')],
    ];
    for (const [name, s] of cases) {
      const { a, b } = neighbours(s);
      const t = hit(s, a);
      expect(lost(s, t, a.id), name).toBeGreaterThan(0);
      expect(lost(s, t, b.id), name).toBe(0);
      expect('arcs' in t, name).toBe(false);
    }
  });

  it('positive control: Mk III with the card held chains the same fight', () => {
    const s = shocky();
    const { a, b } = neighbours(s);
    const t = hit(s, a);
    expect(lost(s, t, b.id)).toBeGreaterThan(0);
    expect(t.arcs).toHaveLength(1);
  });

  // Decision 9's pairing (Mk II held vs Mk III not held): the first test above runs both as gating cases
  // (no damage past the hit, no arcs key); this one pins the not-held fight against the plain fight.
  it('Mk II held and Mk III researched-but-not-held leave the enemies exactly as the plain fight', () => {
    const strip = (s: HordeState): string =>
      JSON.stringify(s.enemies.map((e) => ({ ...e, id: 0 })));
    const plain = quiet();
    const m3 = quiet(MK3);
    for (const s of [plain, m3]) {
      still(s, 300);
      still(s, 340);
    }
    expect(strip(hit(m3, m3.enemies[0]!))).toBe(strip(hit(plain, plain.enemies[0]!)));
  });
});

describe('no RNG, and the arcs themselves (ID-294)', () => {
  it('past ARC_CAP the oldest arcs go and the newest 40 are kept (45 arcs made, 40 kept)', () => {
    const s = shocky();
    const a = still(s, 300);
    still(s, 340);
    const c = still(s, 800);
    still(s, 840);
    for (let i = 0; i < 15; i++) shoot(s, a);
    for (let i = 0; i < 30; i++) shoot(s, c);
    const t = tick(s, STEP);
    expect(t.arcs).toHaveLength(ARC_CAP);
    // Fired in order: the first 15 arcs are the 300 px pair's, the last 30 the 800 px pair's; the
    // 5 oldest of the 300 px pair went.
    expect(t.arcs!.filter((k) => k.fromX === 300)).toHaveLength(10);
    expect(t.arcs!.slice(-30).every((k) => k.fromX === 800)).toBe(true);
    expect(t.arcs!.slice(0, 10).every((k) => k.fromX === 300)).toBe(true);
  });

  it('the RNG state after a step with a bullet in flight is the same with the chain on or off', () => {
    const on = shocky();
    const off = shocky(MK2);
    for (const s of [on, off]) {
      still(s, 300);
      still(s, 340);
      shoot(s, s.enemies[0]!);
    }
    const a = tick(on, STEP);
    const b = tick(off, STEP);
    expect(a.arcs).toHaveLength(1);
    expect(a.rng).toEqual(b.rng);
  });

  it('with a defender firing in the compared step (so the stream moves), chain on and off end on the same RNG state', () => {
    const armed = (tech: readonly TechId[]): HordeState => {
      const s = shocky(tech);
      for (const d of s.defenders) d.nextShotAt = 0;
      still(s, 300);
      still(s, 340);
      shoot(s, s.enemies[0]!);
      return s;
    };
    const before = armed(MK3).rng;
    const a = tick(armed(MK3), STEP);
    const b = tick(armed(MK2), STEP);
    // The squad really fired (its shots show and the stream advanced), and the chain ran.
    expect(a.shots.length).toBeGreaterThan(0);
    expect(a.rng).not.toEqual(before);
    expect(a.arcs).toHaveLength(1);
    expect(a.rng).toEqual(b.rng);
  });

  it('is deterministic: the same fight twice gives equal states', () => {
    const play = (): string => {
      const s = shocky();
      [300, 340, 380].forEach((x) => still(s, x));
      return JSON.stringify(hit(s, s.enemies[0]!));
    };
    expect(play()).toBe(play());
  });

  it('an arc lasts ARC_FLASH s, is capped at ARC_CAP, and is gone when the fight ends', () => {
    let s = shocky();
    const a = still(s, 300);
    still(s, 340);
    still(s, 380);
    for (let i = 0; i < 3; i++) shoot(s, a);
    s = tick(s, STEP);
    expect(s.arcs).toHaveLength(6);
    for (let i = 0; i < Math.round(ARC_FLASH / STEP) + 2; i++) s = tick(s, STEP);
    expect(s.arcs).toHaveLength(0);
    for (let i = 0; i < 20; i++) shoot(s, a);
    s = tick(s, STEP);
    expect(s.arcs).toHaveLength(ARC_CAP);
    for (let i = 0; i < Math.round(ARC_FLASH / STEP) + 2; i++) s = tick(s, STEP);
    expect(s.arcs).toHaveLength(0);
    shoot(s, a);
    s = tick(s, STEP);
    expect(s.arcs!.length).toBeGreaterThan(0);
    clearFight(s);
    expect('arcs' in s).toBe(false);
  });
});
