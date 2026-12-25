// ID-295: Incendiary Rounds Mk III, ignite and explode. Each squad bullet hit has a 10% chance to burst for
// 20% of this wave's Shambler HP on every living enemy within 40 px, and each of them starts burning. A burst
// rolls nothing and sets off no card effect, so it never bursts again. Only Mk III, only while the card is held.
import { describe, expect, it } from 'vitest';
import { chooseCard } from './cards.ts';
import { CARD, IGNITE_CAP, SEGMENT_HEIGHT, STEP, WEAPONS } from './data.ts';
import { type TechId } from './techdata.ts';
import { burnDpsOf, burning, igniteBurstOf, moatStrip } from './hordeeffects.ts';
import { newHorde, tick } from './horde.ts';
import { shamblerHp } from './hordelookup.ts';
import type { Bullet, Enemy, HordeState, UpgradeId } from './hordetypes.ts';
import { rngFrom } from './rng.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const ROW4 = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;
const R = CARD.burn.burst.radius;
const MK2: TechId[] = ['incendiary-rounds', 'incendiary-rounds-mk2'];
const MK3: TechId[] = [...MK2, 'incendiary-rounds-mk3'];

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
const fire = (tech: readonly TechId[] = MK3): HordeState => held(quiet(tech), 'incendiary-rounds');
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

/** An RNG position whose next draw is below (`burst`) or at or above the 10% chance. */
const seedFor = (burst: boolean): number => {
  for (let n = 1; ; n++) if (rngFrom({ s: n })() < CARD.burn.burst.chance === burst) return n;
};
const BURST = seedFor(true);
const MISS = seedFor(false);
/** The RNG position after `n` draws from `from`. */
const after = (from: number, n: number): number => {
  const st = { s: from };
  const r = rngFrom(st);
  for (let i = 0; i < n; i++) r();
  return st.s;
};

/** `s` after one step in which `e` was shot, the roll forced to burst or miss. */
function hitWith(s: HordeState, e: Enemy, burst: boolean, damage = 10): HordeState {
  s.rng.s = burst ? BURST : MISS;
  shoot(s, e, damage);
  return tick(s, STEP);
}
const igniteBlasts = (s: HordeState): number => s.blasts.filter((b) => b.skill === 'ignite').length;
const lostHp = (e: Enemy): number => BIG - e.hp;
/** What a burning enemy loses to its burn in the step the burst lit it (the burn runs after the bullets fly). */
const tickOf = (s: HordeState): number => burnDpsOf(s) * STEP;

describe('Incendiary Mk III burst: the damage, the radius and the burn (ID-295)', () => {
  it('deals 20% of a Shambler’s HP to the enemy hit and to every enemy within 40 px', () => {
    const s = fire();
    const a = still(s, 700);
    const b = still(s, 700, ROW4 + R);
    const c = still(s, 700 - R, ROW4);
    const t = hitWith(s, a, true);
    const dmg = igniteBurstOf(t);
    expect(dmg).toBeCloseTo(CARD.burn.burst.share * shamblerHp(t), 9);
    expect(lostHp(find(t, a.id))).toBeCloseTo(10 + dmg + tickOf(t), 6);
    expect(lostHp(find(t, b.id))).toBeCloseTo(dmg + tickOf(t), 6);
    expect(lostHp(find(t, c.id))).toBeCloseTo(dmg + tickOf(t), 6);
    expect(igniteBlasts(t)).toBe(1);
    expect(t.blasts.find((x) => x.skill === 'ignite')).toMatchObject({ radius: R, x: 700 });
  });

  it('reaches 40 px (inclusive) and not 40.000001 or 41', () => {
    const s = fire();
    const a = still(s, 700);
    const edge = still(s, 700, ROW4 + R);
    const just = still(s, 700, ROW4 - R - 1e-6);
    const far = still(s, 700 + R + 1, ROW4 + 0.5);
    const t = hitWith(s, a, true);
    expect(lostHp(find(t, edge.id))).toBeGreaterThan(0);
    expect(lostHp(find(t, just.id))).toBe(0);
    expect(lostHp(find(t, far.id))).toBe(0);
    expect(burning(t, find(t, just.id))).toBe(false);
    expect(burning(t, find(t, far.id))).toBe(false);
  });

  it('starts each enemy it reaches burning at the card’s rate, and a burning one restarts, never stacks', () => {
    const s = fire();
    const a = still(s, 700);
    const fresh = still(s, 700, ROW4 + 30);
    const lit = still(s, 700, ROW4 - 30, { burnUntil: s.time + 1, burnDps: 0.5 });
    const t = hitWith(s, a, true);
    for (const id of [a.id, fresh.id, lit.id]) {
      const e = find(t, id);
      expect(burning(t, e)).toBe(true);
      expect(e.burnUntil).toBeCloseTo(t.time - STEP + CARD.burn.seconds, 9);
      expect(e.burnDps).toBe(burnDpsOf(t));
    }
    // Positive control: the same neighbour without the burst keeps its old, shorter burn.
    const u = fire();
    const a2 = still(u, 700);
    const lit2 = still(u, 700, ROW4 - 30, { burnUntil: u.time + 1, burnDps: 0.5 });
    const miss = hitWith(u, a2, false);
    expect(find(miss, lit2.id).burnUntil).toBe(1);
    expect(find(miss, lit2.id).burnDps).toBe(0.5);
  });

  it('ignores armour as a Frag’s blast does: a Brute loses the same as a Shambler', () => {
    const s = fire();
    const a = still(s, 700);
    const shambler = still(s, 700, ROW4 + 20);
    const brute = still(s, 700, ROW4 - 20, { kind: 'brute' });
    const t = hitWith(s, a, true);
    expect(lostHp(find(t, brute.id))).toBeCloseTo(lostHp(find(t, shambler.id)), 9);
    expect(lostHp(find(t, brute.id))).toBeCloseTo(igniteBurstOf(t) + tickOf(t), 9);
  });

  it('Cauterise’s scorch adds to it', () => {
    const s = held(fire(), 'cauterise');
    const a = still(s, 700);
    const plain = still(s, 700, ROW4 + 20);
    const scorched = still(s, 700, ROW4 - 20, { scorchUntil: s.time + 5 });
    const t = hitWith(s, a, true);
    expect(lostHp(find(t, scorched.id))).toBeCloseTo(
      lostHp(find(t, plain.id)) * (1 + CARD.cauterise.taken),
      6,
    );
  });

  it('reaches an enemy inside the camp (no wall line)', () => {
    const s = fire();
    const a = still(s, 700);
    const inside = still(s, 700, ROW4 + 20, { inCamp: true });
    const t = hitWith(s, a, true);
    expect(lostHp(find(t, inside.id))).toBeCloseTo(igniteBurstOf(t) + tickOf(t), 6);
  });

  it('a killing hit’s burst hits its neighbours only, and the kill is counted once', () => {
    const s = fire();
    const a = still(s, 700, ROW4, { hp: 5, maxHp: 5 });
    const b = still(s, 700, ROW4 + 20);
    const t = hitWith(s, a, true);
    // The dead one is gone, and its burst reached the neighbour (the hit enemy was not hit twice).
    expect(t.enemies.find((e) => e.id === a.id)).toBeUndefined();
    expect(lostHp(find(t, b.id))).toBeCloseTo(igniteBurstOf(t) + tickOf(t), 6);
    expect(t.feats.filter((f) => f.kind === 'kill')).toHaveLength(1);
  });

  it('a burst kill credits the shooter, one kill feat per death', () => {
    const s = fire();
    const a = still(s, 700);
    const weak = [20, 30].map((dy) => still(s, 700, ROW4 + dy, { hp: 3, maxHp: 3 }));
    const t = hitWith(s, a, true);
    for (const w of weak) expect(t.enemies.find((e) => e.id === w.id)).toBeUndefined();
    const kills = t.feats.filter((f) => f.kind === 'kill');
    expect(kills).toHaveLength(2);
    expect(kills.every((f) => f.by === 'a')).toBe(true);
  });
});

describe('Incendiary Mk III burst: the roll (ID-295)', () => {
  it('draws exactly one number per hit and bursts about one hit in ten', () => {
    let bursts = 0;
    const N = 1000;
    for (let n = 1; n <= N; n++) {
      const s = fire();
      const a = still(s, 700);
      s.rng.s = n * 7919;
      const start = s.rng.s;
      shoot(s, a);
      const t = tick(s, STEP);
      expect(t.rng.s).toBe(after(start, 1));
      if (lostHp(find(t, a.id)) > 10 + tickOf(t) + 1e-6) bursts++;
    }
    // Binomial(1000, 0.1): mean 100, sd 9.5; these bounds are over 5 sd wide.
    expect(bursts).toBeGreaterThan(55);
    expect(bursts).toBeLessThan(145);
  });

  it('a hit that misses the roll still burns the enemy and still lights a slick under it', () => {
    const s = fire();
    const a = still(s, 700);
    s.slicks.push({ x: 700, y: ROW4, at: 0, until: 100 });
    const t = hitWith(s, a, false);
    expect(lostHp(find(t, a.id))).toBeGreaterThanOrEqual(10 + tickOf(t) - 1e-6);
    expect(igniteBlasts(t)).toBe(0);
    expect(burning(t, find(t, a.id))).toBe(true);
    expect(t.slicks[0]!.litAt).toBeDefined();
  });

  it('the Oil Bomb slick lights the same with no Mk (regression)', () => {
    const s = fire([]);
    const a = still(s, 700);
    s.slicks.push({ x: 700, y: ROW4, at: 0, until: 100 });
    const t = hitWith(s, a, false);
    expect(t.slicks[0]!.litAt).toBeDefined();
  });

  it('a burst lights a slick under a neighbour it reaches, not one out of reach', () => {
    const s = fire();
    const a = still(s, 700);
    still(s, 700, ROW4 + 30);
    s.slicks.push({ x: 700, y: ROW4 + 30, at: 0, until: 100, radius: 5 });
    s.slicks.push({ x: 700, y: ROW4 + 300, at: 0, until: 100, radius: 5 });
    const t = hitWith(s, a, true);
    expect(t.slicks[0]!.litAt).toBeDefined();
    expect(t.slicks[1]!.litAt).toBeUndefined();
  });

  it('a burst lights a Toxin Canister cloud under a neighbour, not one out of its reach', () => {
    const s = fire();
    const a = still(s, 700);
    still(s, 700, ROW4 + 30);
    const cloud = { at: 0, until: 100, share: 0.04, burst: 0.3 };
    s.clouds = [
      { x: 700, y: ROW4 + 30, ...cloud },
      { x: 700, y: ROW4 + 400, ...cloud },
    ];
    const t = hitWith(s, a, true);
    expect(t.clouds?.length).toBeLessThanOrEqual(1);
    // The near cloud was lit this step and burst at the gas step, so it is used up; the far one stays.
    expect(t.clouds?.some((c) => c.y > ROW4 + 300 && c.litAt === undefined)).toBe(true);
    expect(t.blasts.some((b) => b.skill === 'canister')).toBe(true);
  });

  it('a burst lights a full Tar Moat under a neighbour when the enemy hit stands outside it', () => {
    const s = fire();
    s.taken.push('tar-moat');
    s.moat = {};
    const strip = moatStrip(s)!;
    const a = still(s, strip.to + 20);
    still(s, strip.to - 5, ROW4);
    const miss = hitWith(structuredClone(s), find(s, a.id), false);
    expect(miss.moat!.litAt).toBeUndefined();
    const t = hitWith(s, find(s, a.id), true);
    expect(t.moat!.litAt).toBeDefined();
  });

  it('never chains: a burst over ten enemies adds one blast and draws nothing more', () => {
    const s = fire();
    const a = still(s, 700);
    for (let i = 0; i < 10; i++)
      still(s, 700 + ((i % 5) - 2) * 6, ROW4 + 15 + Math.floor(i / 5) * 8);
    const start = BURST;
    const t = hitWith(s, a, true);
    expect(igniteBlasts(t)).toBe(1);
    expect(t.rng.s).toBe(after(start, 1));
    expect(t.enemies.filter((e) => burning(t, e))).toHaveLength(11);
  });

  it('a Shock Rounds chain jump never rolls an ignite', () => {
    // The one ammo slot makes both cards at once impossible in play; the fixture forces it so the
    // chain's path is shown to draw nothing: only the hit itself rolls.
    const s = fire([...MK3, 'shock-rounds-mk2', 'shock-rounds-mk3']);
    s.taken.push('shock-rounds');
    const a = still(s, 700);
    const b = still(s, 700, ROW4 + 70);
    const t = hitWith(s, a, false);
    expect(lostHp(find(t, b.id))).toBeGreaterThan(0);
    expect(t.rng.s).toBe(after(MISS, 1));
    expect(igniteBlasts(t)).toBe(0);
  });

  it('four bullet hits in one step (a shotgun volley’s pellets) roll four times; a turret’s round rolls none', () => {
    const s = fire();
    const es = [0, 100, 200, 300].map((dy) => still(s, 700, ROW4 + dy));
    s.rng.s = MISS;
    for (const e of es) shoot(s, e);
    expect(tick(s, STEP).rng.s).toBe(after(MISS, 4));
    const u = fire();
    const x = still(u, 700);
    u.rng.s = MISS;
    shoot(u, x, 10, { owner: 'turret:1' });
    const t = tick(u, STEP);
    expect(t.rng.s).toBe(MISS);
    expect(lostHp(find(t, x.id))).toBeGreaterThan(0);
  });

  it('a piercing bullet rolls once per enemy it hits, and a burst kill ahead adds no roll', () => {
    const s = fire();
    const a = still(s, 700);
    still(s, 730);
    s.rng.s = MISS;
    shoot(s, a, 10, { pierce: 1 });
    expect(tick(s, STEP).rng.s).toBe(after(MISS, 2));
    // The burst from the first hit kills the next enemy in the path: the bullet goes on to the
    // enemy after it, and only the two enemies it hit rolled.
    const u = fire();
    const first = still(u, 700);
    const weak = still(u, 725, ROW4, { hp: 3, maxHp: 3 });
    const farther = still(u, 760);
    u.rng.s = BURST;
    shoot(u, first, 10, { pierce: 1 });
    const t = tick(u, STEP);
    expect(t.enemies.find((e) => e.id === weak.id)).toBeUndefined();
    expect(find(t, farther.id).hp).toBeLessThan(BIG);
    expect(t.rng.s).toBe(after(BURST, 2));
  });
});

describe('Incendiary Mk III burst: only at Mk III, only while held (ID-295)', () => {
  /** The RNG position and blasts after one step with a bullet in flight and a neighbour, roll forced to burst. */
  function once(s: HordeState): { rng: number; blasts: number; hp: number } {
    const a = still(s, 700);
    const b = still(s, 700, ROW4 + 20);
    s.rng.s = BURST;
    shoot(s, a);
    const t = tick(s, STEP);
    return { rng: t.rng.s, blasts: igniteBlasts(t), hp: lostHp(find(t, b.id)) };
  }

  it('draws nothing and bursts nothing with no Mk, at Mk II, or at Mk III with the card not held', () => {
    for (const s of [fire([]), fire(MK2), held(quiet(MK3), 'shock-rounds'), quiet(MK3)]) {
      const r = once(s);
      expect(r.rng).toBe(BURST);
      expect(r.blasts).toBe(0);
      expect(r.hp).toBe(0);
    }
  });

  it('positive control: Mk III held draws one number and bursts', () => {
    const r = once(fire());
    expect(r.rng).toBe(after(BURST, 1));
    expect(r.blasts).toBe(1);
    expect(r.hp).toBeGreaterThan(0);
  });

  it('a long Mk II fight never shows an ignite blast', () => {
    let t = fire(MK2);
    const a = still(t, 700);
    still(t, 700, ROW4 + 20);
    for (let i = 0; i < 200; i++) {
      t.rng.s = i + 1;
      shoot(t, find(t, a.id), 1);
      t = tick(t, STEP);
      expect(igniteBlasts(t)).toBe(0);
    }
  });

  it('the look is capped at IGNITE_CAP live bursts and lasts half a second; the damage is never capped', () => {
    let t = fire();
    const a = still(t, 700);
    const b = still(t, 700, ROW4 + 20);
    const n = IGNITE_CAP + 8;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      t.rng.s = BURST;
      shoot(t, find(t, a.id));
      t = tick(t, STEP);
      peak = Math.max(peak, igniteBlasts(t));
    }
    expect(peak).toBe(IGNITE_CAP);
    // Every one of the bursts dealt its damage, shown or not.
    expect(lostHp(find(t, b.id))).toBeGreaterThan(n * igniteBurstOf(t));
    for (let i = 0; i < Math.round(0.6 / STEP); i++) t = tick(t, STEP);
    expect(igniteBlasts(t)).toBe(0);
  });
});
