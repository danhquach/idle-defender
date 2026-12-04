// ID-337: timed hordes, speed and armour by horde (design "Timed hordes" part 4, row T2). On a
// timed horde every kind walks faster from Horde 10 (cap ×1.5, no walk above 180 px/s after every
// buff) and a Brute's and a Horror's armour and its minimum grow by the gun level's step from
// Horde 8. With `timed` off nothing changes (golden-normal.test.ts proves the digests).
import { describe, expect, it } from 'vitest';
import { chooseCard } from './cards.ts';
import {
  BOSS_SKILL,
  BRUTE,
  CARD,
  ENEMIES,
  type EnemyKind,
  GUN_LEVEL_DAMAGE,
  HORROR,
  SCREAMER,
  SEGMENT_HEIGHT,
  STEP,
  TECH_FX,
  TIMED,
  type TechId,
  WEAPONS,
} from './data.ts';
import { newHorde, tick, tickInPlace } from './horde.ts';
import { hitDamage } from './hordeshots.ts';
import type { Bullet, Enemy, HordeSetup, HordeState } from './hordetypes.ts';
import { enemy, horror, setup } from './testing.ts';
import { armourOf, armourScale, speedScale, walkOf } from './timedhorde.ts';

const ROW = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;

/** Horde `n` under the harder rules, timed or not; nobody fires and nothing more spawns. */
function fight(n: number, timed: boolean, over: Partial<HordeSetup> = {}): HordeState {
  const s = newHorde(1, {
    ...setup(),
    hordeNumber: n,
    harder: true,
    ...(timed ? { timed } : {}),
    ...over,
  });
  for (const d of s.defenders) d.nextShotAt = 1e9;
  if (s.timed) s.timed.sent = s.timed.total;
  else s.toSpawn = 0;
  return s;
}
const find = (s: HordeState, id: number): Enemy => s.enemies.find((e) => e.id === id)!;

/** px/s `kind` walks in a Horde `n` fight, far out in the field, with `dress` applied first. */
function pace(
  n: number,
  timed: boolean,
  kind: EnemyKind,
  dress?: (s: HordeState, e: Enemy) => void,
): number {
  const s = fight(n, timed);
  const e = enemy(s, { kind, x: 900, y: 100, hp: BIG, maxHp: BIG });
  dress?.(s, e);
  const t = tick(s, STEP);
  return (e.x - find(t, e.id).x) / STEP;
}

describe('the numbers (part 4)', () => {
  it('speed: ×1 to Horde 10, +1.25% a horde after, capped at ×1.5 from Horde 50', () => {
    expect(TIMED.speed).toEqual({ from: 10, step: 0.0125, cap: 1.5 });
    expect(TIMED.speedMax).toBe(180);
    for (let n = 1; n <= 10; n++) expect(speedScale(n), `Horde ${n}`).toBe(1);
    expect(speedScale(11)).toBeCloseTo(1.0125, 12);
    expect(speedScale(49)).toBeLessThan(1.5);
    expect(speedScale(50)).toBe(1.5);
    expect(speedScale(200)).toBe(1.5);
  });

  it('armour: × (1 + the gun level step) a horde from Horde 8, never below ×1', () => {
    expect(TIMED.armour.step).toBe(GUN_LEVEL_DAMAGE);
    for (const n of [1, 5, 8]) expect(armourScale(n)).toBe(1);
    expect(armourScale(9)).toBeCloseTo(1 + GUN_LEVEL_DAMAGE, 12);
  });

  it('matches the design table at Hordes 1, 10, 25, 50 and 100', () => {
    const rows: [number, number, number, number, [number, number, number]][] = [
      // horde, Brute armour, its min, speed ×, Shambler / Runner / Brute px/s
      [1, 3, 1, 1, [30, 75, 20]],
      [10, 3.4, 1.1, 1, [30, 75, 20]],
      [25, 8.1, 2.7, 1.19, [36, 89, 24]],
      [50, 34.7, 11.6, 1.5, [45, 112, 30]],
      [100, 639, 213, 1.5, [45, 112, 30]],
    ];
    for (const [n, armour, min, speed, walks] of rows) {
      const a = armourScale(n);
      if (n < 100) {
        expect(Number((BRUTE.armour * a).toFixed(1)), `Horde ${n} armour`).toBe(armour);
        expect(Number((BRUTE.min * a).toFixed(1)), `Horde ${n} min`).toBe(min);
      } else {
        expect(Math.round(BRUTE.armour * a)).toBe(armour);
        expect(Math.round(BRUTE.min * a)).toBe(min);
      }
      expect(Number(speedScale(n).toFixed(2)), `Horde ${n} speed`).toBe(speed);
      const kinds: EnemyKind[] = ['shambler', 'runner', 'brute'];
      // Read off a real step of a timed fight, not the formula; the table rounds to whole px/s.
      kinds.forEach((k, i) =>
        expect(Math.abs(pace(n, true, k) - walks[i]!), `Horde ${n} ${k} px/s`).toBeLessThanOrEqual(
          0.5,
        ),
      );
    }
  });
});

describe('speed in a fight', () => {
  it('Hordes 1-10: every kind walks exactly as on the wave path', () => {
    const kinds = Object.keys(ENEMIES).filter((k) => k !== 'horror') as EnemyKind[];
    for (let n = 1; n <= 10; n++)
      for (const k of kinds) expect(pace(n, true, k), `Horde ${n} ${k}`).toBe(pace(n, false, k));
  });

  it('the wave path does not scale: a Brute at Horde 50 walks 20 px/s, a timed one 30', () => {
    expect(pace(50, false, 'brute')).toBeCloseTo(20, 9);
    expect(pace(50, true, 'brute')).toBeCloseTo(30, 9);
    expect(walkOf(fight(50, false))).toBe(1);
  });

  it('a boss walks faster too (one factor for every kind)', () => {
    const s = fight(50, true);
    const h = horror(s, 'regen', { x: 900, y: 100, hp: BIG, maxHp: BIG });
    const t = tick(s, STEP);
    expect((h.x - find(t, h.id).x) / STEP).toBeCloseTo(ENEMIES.horror.speed * 1.5, 9);
  });

  /** A Screamer beside it, a Roar on it and a Molotov's fire under it. */
  const buffs = (s: HordeState, e: Enemy): void => {
    enemy(s, { kind: 'screamer', x: e.x + 40, y: e.y, hp: BIG, maxHp: BIG, stunnedUntil: 1e9 });
    e.roarUntil = 1e9;
    s.fires.push({ x: e.x, y: e.y, at: 0, until: 4 });
  };

  it('an enraged boss takes the horde factor and Enrage together (far under the cap)', () => {
    const s = fight(100, true);
    const h = horror(s, 'enrage', { x: 900, y: 100, hp: BIG, maxHp: BIG });
    h.horror!.enraged = true;
    const t = tick(s, STEP);
    expect((h.x - find(t, h.id).x) / STEP).toBeCloseTo(
      ENEMIES.horror.speed * 1.5 * (1 + BOSS_SKILL.enrage.speed),
      9,
    );
  });

  it('no walk passes 180 px/s with every buff on (a Runner at Horde 100 would be 266)', () => {
    const uncapped =
      ENEMIES.runner.speed *
      1.5 *
      (1 + SCREAMER.speed) *
      (1 + BOSS_SKILL.roar.speed) *
      (1 + CARD.molotov.panic);
    expect(uncapped).toBeGreaterThan(TIMED.speedMax);
    expect(pace(100, true, 'runner', buffs)).toBeCloseTo(TIMED.speedMax, 9);
    // Positive control: the buffs are on (the wave path, uncapped, has them at ×1 speed).
    expect(pace(100, false, 'runner', buffs)).toBeCloseTo(uncapped / 1.5, 9);
    // Below the cap a buffed walk is not touched.
    expect(pace(10, true, 'shambler', buffs)).toBeCloseTo(
      ENEMIES.shambler.speed *
        (1 + SCREAMER.speed) *
        (1 + BOSS_SKILL.roar.speed) *
        (1 + CARD.molotov.panic),
      9,
    );
  });

  it('no enemy of any kind walks above 180 px/s over a buffed second at Horde 100', () => {
    const s = fight(100, true);
    const kinds = Object.keys(ENEMIES).filter((k) => k !== 'horror') as EnemyKind[];
    const ids = kinds.map((kind, i) => {
      const e = enemy(s, { kind, x: 1000, y: 60 + i * 50, hp: BIG, maxHp: BIG });
      e.roarUntil = 1e9;
      return e.id;
    });
    enemy(s, { kind: 'screamer', x: 1000, y: 200, hp: BIG, maxHp: BIG, stunnedUntil: 1e9 });
    let prev = new Map(ids.map((id) => [id, find(s, id).x]));
    for (let i = 0; i < 30; i++) {
      tickInPlace(s, STEP);
      for (const id of ids) {
        const e = find(s, id);
        expect(Math.abs(prev.get(id)! - e.x) / STEP).toBeLessThanOrEqual(TIMED.speedMax + 1e-6);
      }
      prev = new Map(ids.map((id) => [id, find(s, id).x]));
    }
  });
});

/** A squad bullet of `damage` fired into `e` from 10 px. */
function shoot(s: HordeState, e: Enemy, damage: number): void {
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
}
/** HP a still `kind` at x 300 loses to one bullet of `damage` in a Horde `n` fight. */
function bullet(
  n: number,
  timed: boolean,
  kind: EnemyKind,
  damage: number,
  over: Partial<HordeSetup> = {},
): number {
  const s = fight(n, timed, over);
  const e = enemy(s, { kind, x: 300, y: ROW, hp: BIG, maxHp: BIG, stunnedUntil: 1e9 });
  shoot(s, e, damage);
  return BIG - find(tick(s, STEP), e.id).hp;
}

describe('armour in a fight', () => {
  it('a level-matched bullet loses the same share to a Brute (and a Horror) at Hordes 8 and 50', () => {
    const at = (n: number): number => 10 * (1 + GUN_LEVEL_DAMAGE) ** (n - 8);
    for (const kind of ['brute', 'horror'] as const) {
      const share = (n: number): number => bullet(n, true, kind, at(n)) / at(n);
      expect(share(50), kind).toBeCloseTo(share(8), 9);
      expect(share(8), kind).toBeCloseTo(
        1 - (kind === 'brute' ? BRUTE.armour : HORROR.armour) / 10,
        9,
      );
      // The wave path keeps flat armour: the Horde 50 bullet barely notices it.
      expect(bullet(50, false, kind, at(50)) / at(50)).toBeGreaterThan(share(50) + 0.1);
    }
  });

  it('a Brute at Horde 50 takes its scaled armour off a bullet through `fly`', () => {
    expect(bullet(50, true, 'brute', 100)).toBeCloseTo(100 - BRUTE.armour * armourScale(50), 9);
    expect(bullet(50, false, 'brute', 100)).toBeCloseTo(100 - BRUTE.armour, 9);
    expect(armourOf(fight(50, false))).toBe(1);
  });

  it('a bullet weaker than the scaled armour still deals the scaled minimum', () => {
    const a = armourScale(50);
    expect(bullet(50, true, 'brute', 5)).toBeCloseTo(BRUTE.min * a, 9);
    expect(bullet(50, true, 'horror', 5)).toBeCloseTo(HORROR.min * a, 9);
    expect(hitDamage({ kind: 'brute' } as Enemy, 1, false, false, 0, a)).toBeCloseTo(
      BRUTE.min * a,
      12,
    );
    expect(hitDamage({ kind: 'horror' } as Enemy, 1, false, false, 0, a)).toBeCloseTo(
      HORROR.min * a,
      12,
    );
    // Plain kinds have no armour at any horde.
    expect(bullet(50, true, 'shambler', 5)).toBeCloseTo(5, 9);
  });

  it('Armour-piercing still ignores its share of the scaled armour; an armour-piercing round all of it', () => {
    const a = armourScale(50);
    const brute = { kind: 'brute' } as Enemy;
    expect(hitDamage(brute, 100, false, false, TECH_FX.pierce, a)).toBeCloseTo(
      100 - BRUTE.armour * a * (1 - TECH_FX.pierce),
      12,
    );
    expect(hitDamage(brute, 100, true, false, 0, a)).toBe(100);
    // Through `fly`: Armour-piercing researched and an ammo card held.
    const tech: readonly TechId[] = ['armour-piercing'];
    const s = fight(50, true, { tech });
    const t = chooseCard({ ...s, offer: [{ kind: 'upgrade', id: TECH_FX.ammoCards[0]! }] }, 0);
    t.offer = null;
    const e = enemy(t, { kind: 'brute', x: 300, y: ROW, hp: BIG, maxHp: BIG, stunnedUntil: 1e9 });
    shoot(t, e, 100);
    const lost = BIG - find(tick(t, STEP), e.id).hp;
    expect(lost).toBeCloseTo(100 - BRUTE.armour * a * (1 - TECH_FX.pierce), 9);
  });

  it('a Shock Rounds Mk III jump goes through the scaled armour too', () => {
    const tech: readonly TechId[] = ['shock-rounds', 'shock-rounds-mk2', 'shock-rounds-mk3'];
    const s0 = fight(50, true, { tech });
    const s = chooseCard({ ...s0, offer: [{ kind: 'upgrade', id: 'shock-rounds' }] }, 0);
    s.offer = null;
    const a = enemy(s, { x: 300, y: ROW, hp: BIG, maxHp: BIG, stunnedUntil: 1e9 });
    const brute = enemy(s, {
      kind: 'brute',
      x: 340,
      y: ROW,
      hp: BIG,
      maxHp: BIG,
      stunnedUntil: 1e9,
    });
    shoot(s, a, 200);
    const t = tick(s, STEP);
    expect(BIG - find(t, brute.id).hp).toBeCloseTo(
      200 * TECH_FX.mk.chain.share - BRUTE.armour * armourScale(50),
      9,
    );
  });
});
