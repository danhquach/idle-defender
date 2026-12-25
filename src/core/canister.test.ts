// ID-286: Toxin Canister, the fourth throwable. A thrown canister leaves a cloud (70 px, 8 / 10 / 12 s)
// that ticks every enemy inside for 4% of a Shambler's HP a second (armour ignored, clouds never stack).
// Fire sets it off once, for 30 / 33 / 36% on everything within 70 px, and uses it up; squad bullets
// deal 10% less into it. It adds no state key before a throw and draws no RNG.
import { describe, expect, it } from 'vitest';
import { chooseCard } from './cards.ts';
import { CARD, SEGMENT_HEIGHT, STEP, WEAPONS } from './data.ts';
import { TECH_FX, type TechId } from './techdata.ts';
import { gasBurstOf, inCloud } from './hordeeffects.ts';
import { gasSeconds, mkOf, shamblerHp } from './hordelookup.ts';
import { heldThrowable } from './hordethrow.ts';
import { newHorde, tick } from './horde.ts';
import { WALL_GUN } from './hordeshots.ts';
import type { Bullet, Cloud, Enemy, HordeState, UpgradeId } from './hordetypes.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const ROW4 = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;
const R = CARD.canister.radius;
/** A wall's front in the default setup; the moat is the 60 px strip behind it. */
const FRONT = 520;

/** Horde 1, nothing to spawn, nobody fires; `tech` researched. */
function quiet(tech: readonly TechId[] = []): HordeState {
  const s = newHorde(1, { ...setup(), ...(tech.length > 0 ? { tech } : {}) });
  noSpawns(s);
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
/** `s` with card `id` taken `level` times. */
function held(s: HordeState, id: UpgradeId, level = 1): HordeState {
  let t = s;
  for (let i = 0; i < level; i++) {
    t = chooseCard({ ...t, offer: [{ kind: 'upgrade', id }] }, 0);
    t.offer = null;
  }
  return t;
}
const nodes = (mk: 0 | 1 | 2 | null): TechId[] =>
  mk === null
    ? []
    : ([
        'toxin-canister',
        ...(mk >= 1 ? ['toxin-canister-mk2'] : []),
        ...(mk >= 2 ? ['toxin-canister-mk3'] : []),
      ] as TechId[]);
/** A fight holding the canister at `level` and Mk `mk`, never throwing (the clouds are hand-built). */
function canister(level = 1, mk: 0 | 1 | 2 | null = null): HordeState {
  const s = held(quiet(nodes(mk)), 'toxin-canister', level);
  s.nextThrowAt = 1e9;
  return s;
}
const still = (s: HordeState, x: number, y = ROW4, over: Partial<Enemy> = {}): Enemy =>
  enemy(s, { x, y, hp: BIG, maxHp: BIG, stunnedUntil: 1e9, ...over });
const find = (s: HordeState, id: number): Enemy => s.enemies.find((e) => e.id === id)!;
const run = (s: HordeState, seconds: number): HordeState => {
  let t = s;
  for (let i = 0; i < Math.round(seconds / STEP); i++) t = tick(t, STEP);
  return t;
};
/** A cloud at `(x, y)` lasting until `until`, at the card's level-1 numbers unless changed. */
const cloudAt = (x: number, y: number, over: Partial<Cloud> = {}): Cloud => ({
  x,
  y,
  at: 0,
  until: 99,
  share: CARD.canister.share,
  burst: CARD.canister.burst[0]!,
  ...over,
});
/** A pistol bullet 10 px from `e`, flying at it, from `owner`. */
const shoot = (s: HordeState, e: Enemy, damage = 10, owner = 'a'): void => {
  s.bullets.push({
    x: e.x - 10,
    y: e.y,
    dx: 1,
    dy: 0,
    speed: 1800,
    damage,
    owner,
    fromX: e.x - 10,
    fromY: e.y,
    aim: 100,
    left: 1000,
    pierce: 0,
    hit: [],
    tracer: WEAPONS.pistol.tracer,
  } satisfies Bullet);
};
const lostIn = (s: HordeState, e: Enemy, seconds: number): number =>
  BIG - find(run(s, seconds), e.id).hp;

describe('no trace without a canister (ID-286)', () => {
  it('a fight without a throw has no cloud field, draws no RNG, and a throw adds only the cloud', () => {
    const s = canister();
    still(s, 700);
    expect(s.clouds).toBeUndefined();
    const t = run(s, 2);
    expect('clouds' in t).toBe(false);
    expect(t.rng.s).toBe(s.rng.s);
    expect(JSON.stringify(t)).not.toContain('"clouds"');
  });
});

describe('the cloud (ID-286)', () => {
  it('ticks 4% of a Shambler’s HP a second, armour ignored, in the 70 px circle: 70 in, 71 out', () => {
    // One enemy a state, so none is pushed off its spot by another.
    const lossAt = (x: number, over: Partial<Enemy> = {}): number => {
      const s = canister();
      s.clouds = [cloudAt(700, ROW4)];
      const e = still(s, x, ROW4, over);
      return lostIn(s, e, 1);
    };
    const s = canister();
    const want = CARD.canister.share * shamblerHp(s);
    expect(lossAt(700 + R)).toBeCloseTo(want, 3);
    expect(lossAt(700 + R + 1)).toBe(0);
    // Armour does not cut it.
    expect(lossAt(700, { kind: 'brute' })).toBeCloseTo(want, 3);
    s.clouds = [cloudAt(700, ROW4)];
    expect(inCloud(s, still(s, 700 + R))).toBe(true);
    expect(inCloud(s, still(s, 700 + R + 1, ROW4 + 40))).toBe(false);
  });

  it('is counted as burnt (a steady loss, no hit flash) and never touches a dead enemy', () => {
    const s = canister();
    s.clouds = [cloudAt(700, ROW4)];
    const e = still(s, 700);
    const t = run(s, 1);
    expect(find(t, e.id).burnt!).toBeCloseTo(BIG - find(t, e.id).hp, 6);
    const dead = canister();
    dead.clouds = [cloudAt(700, ROW4)];
    const d = still(dead, 700, ROW4, { hp: 0 });
    expect(find(tick(dead, STEP), d.id)?.burnt ?? 0).toBe(0);
  });

  it('clouds never stack: an enemy in two loses the stronger one once', () => {
    const strong = CARD.canister.share * 1.3;
    const lossIn = (clouds: Cloud[]): number => {
      const s = canister();
      s.clouds = clouds;
      const e = still(s, 710);
      return lostIn(s, e, 1);
    };
    const hp = shamblerHp(canister());
    expect(lossIn([cloudAt(700, ROW4), cloudAt(720, ROW4, { share: strong })])).toBeCloseTo(
      strong * hp,
      3,
    );
    expect(lossIn([cloudAt(700, ROW4), cloudAt(720, ROW4)])).toBeCloseTo(
      CARD.canister.share * hp,
      3,
    );
    expect(lossIn([cloudAt(700, ROW4)])).toBeCloseTo(CARD.canister.share * hp, 3);
  });

  it('lasts its seconds: gone at `until`, and the step it expires in neither ticks nor explodes', () => {
    const s = canister();
    s.time = 0;
    s.clouds = [cloudAt(700, ROW4, { until: 1 })];
    const e = still(s, 700);
    let t = run(s, 0.9);
    expect(t.clouds).toHaveLength(1);
    t = run(t, 0.3);
    expect(t.clouds).toEqual([]);
    // Ticked for about its second and no longer.
    const ticked = BIG - find(t, e.id).hp;
    expect(ticked).toBeLessThanOrEqual(CARD.canister.share * shamblerHp(t) * 1 + 1e-6);
    expect(ticked).toBeGreaterThan(CARD.canister.share * shamblerHp(t) * 0.9);
    const after = find(t, e.id).hp;
    expect(find(run(t, 1), e.id).hp).toBe(after);
  });

  it('an Incendiary hit in the cloud’s expiry step does not set it off', () => {
    const s = held(canister(), 'incendiary-rounds');
    s.time = 1;
    s.clouds = [cloudAt(700, ROW4, { until: 1 })];
    const e = still(s, 700);
    shoot(s, e, 0.001);
    const t = tick(s, STEP);
    expect(t.clouds).toEqual([]);
    expect(t.blasts.some((b) => b.skill === 'canister')).toBe(false);
    // No burst and no tick: only the bullet's own 0.001 and the Incendiary burn's first step.
    expect(BIG - find(t, e.id).hp).toBeLessThan(0.5);
    // The step before its end, the same hit does set it off.
    const early = held(canister(), 'incendiary-rounds');
    early.time = 1 - 2 * STEP;
    early.clouds = [cloudAt(700, ROW4, { until: 1 })];
    shoot(early, still(early, 700), 0.001);
    expect(tick(early, STEP).blasts.some((b) => b.skill === 'canister')).toBe(true);
  });
});

describe('fire sets it off (ID-286)', () => {
  const burstOf = (s: HordeState): number => CARD.canister.burst[0]! * shamblerHp(s);

  it('an Incendiary hit on an enemy inside bursts it once for 30% on all within 70 px, and uses it up', () => {
    const s = held(canister(), 'incendiary-rounds');
    s.clouds = [cloudAt(700, ROW4)];
    const target = still(s, 700);
    const edge = still(s, 700, ROW4 + R);
    const out = still(s, 700, ROW4 + R + 1);
    shoot(s, target, 1);
    const t = tick(s, STEP);
    expect(t.clouds).toEqual([]);
    expect(BIG - find(t, edge.id).hp).toBeCloseTo(burstOf(t), 3);
    expect(BIG - find(t, out.id).hp).toBe(0);
    expect(t.blasts.filter((b) => b.skill === 'canister')).toHaveLength(1);
    // Once: nothing more comes from it, and the hit's own damage and burn are the only others.
    const hpAfter = find(t, edge.id).hp;
    expect(find(run({ ...t, nextThrowAt: 1e9 }, 2), edge.id).hp).toBe(hpAfter);
  });

  it('an Incendiary hit on an enemy outside the cloud lights nothing', () => {
    const s = held(canister(), 'incendiary-rounds');
    s.clouds = [cloudAt(700, ROW4)];
    const far = still(s, 700 + R + 30);
    shoot(s, far, 1);
    expect(tick(s, STEP).clouds).toHaveLength(1);
  });

  it('bursts armour-proof, and hits an enemy in the camp too', () => {
    const s = held(canister(), 'incendiary-rounds');
    s.clouds = [cloudAt(700, ROW4)];
    const target = still(s, 700);
    const brute = still(s, 705, ROW4, { kind: 'brute' });
    const camper = still(s, 695, ROW4, { inCamp: true });
    shoot(s, target, 1);
    const t = tick(s, STEP);
    expect(BIG - find(t, brute.id).hp).toBeCloseTo(burstOf(t), 3);
    expect(BIG - find(t, camper.id).hp).toBeCloseTo(burstOf(t), 3);
  });

  it('a Molotov fire overlapping it, a lit slick (Napalm lands lit too) and a lit moat each set it off', () => {
    const cases: [string, (s: HordeState) => void][] = [
      [
        'fire',
        (s) => s.fires.push({ x: 700 + R + CARD.molotov.radius, y: ROW4, at: 0, until: 99 }),
      ],
      [
        'lit slick',
        (s) => s.slicks.push({ x: 700 + R + CARD.oil.radius, y: ROW4, at: 0, until: 99, litAt: 0 }),
      ],
      [
        'napalm slick',
        (s) => s.slicks.push({ x: 700, y: ROW4 + 100, at: 0, until: 99, litAt: 0, radius: 112.5 }),
      ],
    ];
    for (const [name, add] of cases) {
      const s = canister();
      s.clouds = [cloudAt(700, ROW4)];
      const e = still(s, 700, ROW4 - 10);
      add(s);
      const t = tick(s, STEP);
      expect(t.clouds, name).toEqual([]);
      expect(BIG - find(t, e.id).hp, name).toBeGreaterThan(burstOf(t) * 0.99);
    }
  });

  it('a lit Tar Moat sets it off; a full moat does not', () => {
    for (const [lit, left] of [
      [true, 0],
      [false, 1],
    ] as const) {
      const s = held(canister(), 'tar-moat');
      s.clouds = [cloudAt(FRONT + 300, 300)];
      still(s, FRONT + 310, 300);
      if (lit) s.moat = { litAt: 0 };
      expect(tick(s, STEP).clouds, String(lit)).toHaveLength(left);
    }
  });

  it('an unlit slick, a far fire, a far slick and a Frag blast light nothing', () => {
    const lit = (add: (s: HordeState) => void): number => {
      const s = canister();
      s.clouds = [cloudAt(700, ROW4)];
      still(s, 700);
      add(s);
      return tick(s, STEP).clouds!.length;
    };
    expect(lit((s) => s.slicks.push({ x: 700, y: ROW4, at: 0, until: 99 }))).toBe(1);
    expect(
      lit((s) => s.fires.push({ x: 700 + R + CARD.molotov.radius + 1, y: ROW4, at: 0, until: 99 })),
    ).toBe(1);
    expect(
      lit((s) =>
        s.slicks.push({ x: 700, y: ROW4 + R + CARD.oil.radius + 1, at: 0, until: 99, litAt: 0 }),
      ),
    ).toBe(1);
    // The same fire and slick, near, do light it.
    expect(
      lit((s) => s.fires.push({ x: 700 + R + CARD.molotov.radius, y: ROW4, at: 0, until: 99 })),
    ).toBe(0);
    expect(
      lit((s) =>
        s.grenades.push({
          by: 'a',
          fromX: 0,
          fromY: 0,
          x: 700,
          y: ROW4,
          at: 0,
          lands: 0,
          burst: false,
        }),
      ),
    ).toBe(1);
  });

  it('a Toxin Rounds death burst does not light a cloud', () => {
    const s = held(quiet(), 'toxin-rounds');
    s.nextThrowAt = 1e9;
    s.clouds = [cloudAt(700, ROW4)];
    // Poisoned already, so its death bursts.
    const dying = still(s, 700, ROW4, { hp: 5, maxHp: 5, toxUntil: 99, toxDps: 1, toxBurst: 10 });
    shoot(s, dying, 50);
    const t = tick(s, STEP);
    expect(t.blasts.some((b) => b.skill === 'toxin')).toBe(true);
    expect(t.clouds).toHaveLength(1);
    expect(t.clouds![0]!.litAt).toBeUndefined();
  });

  it('an explosion lights no other cloud, slick or moat: no chain', () => {
    const s = held(held(canister(), 'incendiary-rounds'), 'tar-moat');
    s.clouds = [cloudAt(700, ROW4), cloudAt(700 + R + 40, ROW4)];
    // An unlit slick inside the first burst's reach, not under the enemy the bullet hits.
    s.slicks.push({ x: 700, y: ROW4 + 50, at: 0, until: 99, radius: 20 });
    const target = still(s, 700);
    shoot(s, target, 0.001);
    const t = tick(s, STEP);
    // The first burst; the second cloud overlaps its circle but is not lit by it.
    expect(t.clouds).toHaveLength(1);
    expect(t.clouds![0]!.x).toBe(700 + R + 40);
    expect(t.clouds![0]!.litAt).toBeUndefined();
    expect(t.slicks[0]!.litAt).toBeUndefined();
    expect(t.moat!.litAt).toBeUndefined();
    expect(t.blasts.filter((b) => b.skill === 'canister')).toHaveLength(1);
  });

  it('draws no RNG when it bursts', () => {
    const s = held(canister(), 'incendiary-rounds');
    s.clouds = [cloudAt(700, ROW4)];
    const e = still(s, 700);
    shoot(s, e, 1);
    expect(tick(s, STEP).rng.s).toBe(s.rng.s);
  });
});

describe('the cost: haze (ID-286)', () => {
  const into = (x: number, owner: string): number => {
    const s = canister();
    s.clouds = [cloudAt(700, ROW4)];
    const e = still(s, x);
    shoot(s, e, 10, owner);
    const t = tick(s, STEP);
    return BIG - find(t, e.id).hp - (x <= 700 + R ? CARD.canister.share * shamblerHp(t) * STEP : 0);
  };

  it('squad bullets deal 10% less to an enemy inside, and full outside', () => {
    expect(into(700, 'a')).toBeCloseTo(10 * CARD.canister.haze, 6);
    expect(into(700 + R + 1, 'a')).toBeCloseTo(10, 6);
  });

  it('a turret’s and the wall gun’s bullets are untouched', () => {
    expect(into(700, 'turret:1')).toBeCloseTo(10, 6);
    expect(into(700, WALL_GUN)).toBeCloseTo(10, 6);
  });
});

describe('throwing it (ID-286)', () => {
  const thrower = (level = 1, mk: 0 | 1 | 2 | null = null): { s: HordeState; e: Enemy } => {
    const s = held(quiet(nodes(mk)), 'toxin-canister', level);
    const e = still(s, 700, ROW4, { hp: 1e5, maxHp: 1e5 });
    s.nextThrowAt = 0;
    return { s, e };
  };
  const landed = (s: HordeState): HordeState => {
    let t = tick(s, STEP);
    expect(t.grenades[0]!.item).toBe('canister');
    t = { ...t, nextThrowAt: 1e9 };
    return run(t, CARD.canister.flight + 0.1);
  };

  it('the slot holds it: the throwable is the canister, thrown like a Frag with its own timer', () => {
    const s = held(quiet(), 'toxin-canister');
    expect(heldThrowable(s)).toBe('canister');
    expect(s.nextThrowAt).toBe(0);
    expect(CARD.canister.every).toBe(12);
  });

  it('lands as a cloud of 8 / 10 / 12 s that never stuns or lights a fire', () => {
    for (const [level, secs] of [
      [1, 8],
      [2, 10],
      [3, 12],
    ] as const) {
      const { s, e } = thrower(level);
      const t = landed(s);
      expect(t.clouds, `Lv ${level}`).toHaveLength(1);
      const c = t.clouds![0]!;
      expect(c.until - c.at, `Lv ${level}`).toBeCloseTo(secs, 9);
      expect(c.share).toBe(CARD.canister.share);
      expect(c.burst).toBe(CARD.canister.burst[level - 1]);
      expect(Math.hypot(c.x - 700, c.y - ROW4)).toBeLessThan(1);
      expect(find(t, e.id).dazedUntil).toBeUndefined();
      expect(t.enemies.every((x) => x.dazedUntil === undefined)).toBe(true);
      expect(t.fires).toEqual([]);
      expect(t.blasts.some((b) => b.skill === 'flashbang')).toBe(false);
    }
  });

  it('the explosion grows by level: 30 / 33 / 36%', () => {
    for (let level = 1; level <= 3; level++) {
      const s = held(canister(level), 'incendiary-rounds');
      s.clouds = [cloudAt(700, ROW4, { burst: gasBurstOf(s) })];
      const e = still(s, 700);
      shoot(s, e, 0.001);
      const t = tick(s, STEP);
      expect((BIG - find(t, e.id).hp) / shamblerHp(t), `Lv ${level}`).toBeCloseTo(
        CARD.canister.burst[level - 1]!,
        2,
      );
    }
  });

  it('a throw in the air when the card is swapped lands as it was thrown', () => {
    const { s, e } = thrower(3, 2);
    let t = tick(s, STEP);
    expect(t.grenades[0]).toMatchObject({ item: 'canister', seconds: 14, dmg: 1.3 });
    t = held(t, 'molotov');
    t.nextThrowAt = 1e9;
    t = run(t, CARD.canister.flight + 0.1);
    expect(t.fires).toEqual([]);
    const c = t.clouds![0]!;
    expect(c.until - c.at).toBeCloseTo(14, 9);
    expect(c.share).toBeCloseTo(CARD.canister.share * 1.3, 9);
    expect(c.burst).toBeCloseTo(CARD.canister.burst[2]! * 1.3, 9);
    expect(find(t, e.id).hp).toBeLessThan(1e5);
  });

  it('a cloud on the field after a swap keeps its thrown numbers: its tick, its explosion and its haze', () => {
    const { s } = thrower(2, 1);
    let t = landed(s);
    const c = { ...t.clouds![0]! };
    t = held(held(t, 'molotov'), 'incendiary-rounds');
    t.nextThrowAt = 1e9;
    expect(t.clouds![0]).toMatchObject({ share: c.share, burst: c.burst });
    // Its tick is the thrown one, not a Molotov's or the new card's.
    const probe = still(t, c.x, c.y + 10);
    const before = find(t, probe.id).hp;
    const after = find(tick(t, STEP), probe.id).hp;
    expect(before - after).toBeCloseTo(c.share * shamblerHp(t) * STEP, 6);
    // Its haze still works with the canister no longer held.
    t.enemies = [];
    const e = still(t, c.x + 5, c.y);
    shoot(t, e, 10);
    const u = tick(t, STEP);
    // The bullet lights the gas, so the thrown explosion lands on it too.
    const shot = BIG - find(u, e.id).hp - c.burst * shamblerHp(u);
    expect(shot).toBeGreaterThanOrEqual(10 * CARD.canister.haze - 1e-6);
    expect(shot).toBeLessThan(10 * CARD.canister.haze + c.share * shamblerHp(u) * STEP + 1e-6);
  });

  it('stays in the throwable slot: a Molotov swap leaves no canister throw', () => {
    const s = held(held(quiet(), 'toxin-canister'), 'molotov');
    expect(heldThrowable(s)).toBe('molotov');
    expect(s.taken).toEqual(['molotov']);
  });
});

describe('Mk II and Mk III (ID-286)', () => {
  it('the explosion is the level’s ×1 / ×1.15 / ×1.3 (the tick’s Mk is pinned on a played state below)', () => {
    for (const [mk, f] of [
      [null, 1],
      [0, 1],
      [1, 1.15],
      [2, 1.3],
    ] as const) {
      for (let level = 1; level <= 3; level++) {
        const s = canister(level, mk);
        expect(gasBurstOf(s), `Mk ${mk} Lv ${level}`).toBeCloseTo(
          CARD.canister.burst[level - 1]! * f,
          9,
        );
      }
    }
  });

  it('Mk III adds 2 s to the cloud; Mk II adds none', () => {
    for (let level = 1; level <= 3; level++) {
      const lv = CARD.canister.seconds[level - 1]!;
      expect(gasSeconds(canister(level, null), lv)).toBe(lv);
      expect(gasSeconds(canister(level, 1), lv)).toBe(lv);
      expect(gasSeconds(canister(level, 2), lv)).toBe(lv + TECH_FX.mk.gasSeconds);
    }
  });

  it('on a played state: a Mk II cloud ticks ×1.15 and a Mk III explosion is ×1.3, with +2 s of life', () => {
    const play = (mk: 0 | 1 | 2 | null) => {
      const s = held(quiet(nodes(mk)), 'toxin-canister');
      const e = still(s, 700, ROW4, { hp: BIG, maxHp: BIG });
      s.nextThrowAt = 0;
      let t = tick(s, STEP);
      t.nextThrowAt = 1e9;
      t = run(t, CARD.canister.flight + 0.1);
      return { t, e };
    };
    const base = play(null);
    const mk2 = play(1);
    const mk3 = play(2);
    const rate = (p: { t: HordeState; e: Enemy }): number => {
      const before = find(p.t, p.e.id).hp;
      return before - find(tick(p.t, STEP), p.e.id).hp;
    };
    expect(rate(mk2) / rate(base)).toBeCloseTo(1.15, 6);
    expect(rate(mk3) / rate(base)).toBeCloseTo(1.3, 6);
    expect(mk3.t.clouds![0]!.until - mk3.t.clouds![0]!.at).toBeCloseTo(10, 9);
    expect(base.t.clouds![0]!.until - base.t.clouds![0]!.at).toBeCloseTo(8, 9);
    // Mk III's explosion, set off by a lit slick the throw lands in.
    const blown = (p: { t: HordeState; e: Enemy }): number => {
      p.t.slicks.push({ x: p.t.clouds![0]!.x, y: ROW4, at: 0, until: 99, litAt: 0 });
      const t = tick(p.t, STEP);
      expect(t.clouds).toEqual([]);
      return BIG - find(t, p.e.id).hp;
    };
    const b3 = blown(mk3);
    const b1 = blown(base);
    expect(mkOf(mk3.t, 'toxin-canister')).toBe(2);
    expect(b3 / shamblerHp(mk3.t)).toBeGreaterThan(CARD.canister.burst[0]! * 1.3 * 0.99);
    expect(b3 / b1).toBeGreaterThan(1.25);
  });
});
