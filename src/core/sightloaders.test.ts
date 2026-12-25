// ID-355: Long Sight's far crit (+3% a pick against an enemy past 60% of the gun's reach, capped at
// ten picks like its spread) and Speed Loaders' first shot after each reload (+20 / +35 / +50%).
import { describe, expect, it } from 'vitest';
import type { Held, OwnedWeapon } from './armoury.ts';
import { chooseCard } from './cards.ts';
import { CARD, STEP, TOP_CRIT, WEAPONS } from './data.ts';
import { newHorde, tick } from './horde.ts';
import { gunRange, reloadAll } from './hordeshots.ts';
import { farCrit, loadersFirst, squadCanCrit } from './hordelookup.ts';
import type { Bullet, HordeState, UpgradeId } from './hordetypes.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const gun = (base: OwnedWeapon['base']): Held =>
  base === 'pistol' ? 'pistol' : { uid: `g-${base}`, base, rarity: 'common', affixes: [] };
const SECOND = Math.round(1 / STEP);

/** `s` with card `id` picked `times` times from an offer. */
function picked(s: HordeState, id: UpgradeId, times: number): HordeState {
  let t = s;
  for (let i = 0; i < times; i++) {
    t = chooseCard({ ...t, offer: [{ kind: 'upgrade', id }] }, 0);
    t.offer = null;
  }
  return t;
}

/** Horde 1, nothing to spawn: only survivor a fires, `held` in hand, `cards` picked. */
function fight(
  held: Held,
  cards: [UpgradeId, number][] = [],
  tech: 'hand-loads'[] = [],
): HordeState {
  const sp = setup();
  sp.roster[0] = { ...sp.roster[0]!, loadout: { primary: held, secondary: null, item: null } };
  let s = newHorde(1, { ...sp, ...(tech.length > 0 ? { tech } : {}) });
  noSpawns(s);
  for (const d of s.defenders) if (d.id !== 'a') d.nextShotAt = 1e9;
  for (const [id, n] of cards) s = picked(s, id, n);
  return s;
}
const A = (s: HordeState) => s.defenders.find((d) => d.id === 'a')!;

/** An unkillable motionless enemy `share` of survivor a's gun reach away, straight along its row. */
function placeAt(s: HordeState, base: OwnedWeapon['base'], share: number): void {
  const a = A(s);
  const post = s.posts.find((p) => p.defenderId === 'a')!;
  const reach = gunRange(s, post, base === 'pistol' ? 'pistol' : gun(base));
  enemy(s, { hp: 1e12, maxHp: 1e12, stunnedUntil: 1e9, x: a.x + share * reach, y: a.y });
}

/** Every volley survivor a fires over `steps`: its bullets, pellet 0 first, in order. */
function volleys(s: HordeState, steps: number): Bullet[][] {
  const byShot = new Map<number, Bullet[]>();
  let t = s;
  for (let i = 0; i < steps; i++) {
    t = tick(t, STEP);
    for (const b of t.bullets) {
      if (b.owner !== 'a' || b.shot === undefined) continue;
      if (!byShot.has(b.shot)) byShot.set(b.shot, []);
      const list = byShot.get(b.shot)!;
      if (!list.some((o) => o.fromX === b.fromX && o.fromY === b.fromY && o.dy === b.dy))
        list.push({ ...b });
    }
  }
  return [...byShot.entries()].sort((x, y) => x[0] - y[0]).map(([, v]) => v);
}
const crits = (v: Bullet[][]): number => v.filter((x) => x[0]!.crit === true).length;

describe('Long Sight’s far crit (ID-355)', () => {
  it('the numbers: +3% a pick, capped at +30% (ten picks, like the spread)', () => {
    expect(CARD.sight.farCrit).toBe(0.03);
    expect(CARD.sight.farCritCap / CARD.sight.farCrit).toBeCloseTo(
      CARD.sight.spreadCap / CARD.sight.spread,
      9,
    );
  });

  it('adds nothing unheld, nothing at or inside 60% of the range, and 3% a pick past it', () => {
    const s = fight(gun('pistol'));
    expect(farCrit(s, 900, 1000)).toBe(0);
    for (const n of [1, 3, 10]) {
      const t = fight(gun('pistol'), [['long-sight', n]]);
      expect(farCrit(t, 600, 1000)).toBe(0);
      expect(farCrit(t, 599, 1000)).toBe(0);
      expect(farCrit(t, 601, 1000)).toBeCloseTo(0.03 * n, 9);
    }
  });

  it('is capped at +30% however many picks', () => {
    const t = fight(gun('pistol'), [['long-sight', 15]]);
    expect(farCrit(t, 900, 1000)).toBeCloseTo(0.3, 9);
  });

  it('makes a squad with no other crit able to crit (Hollow Points can be offered)', () => {
    const bare = (s: HordeState): HordeState => ({ ...s, defenders: [] });
    expect(squadCanCrit(bare(fight(gun('pistol'))))).toBe(false);
    expect(squadCanCrit(bare(fight(gun('pistol'), [['long-sight', 1]])))).toBe(true);
  });

  it('a far shot crits far more often than a near one (same seed, same gun)', () => {
    const far = fight(gun('pistol'), [['long-sight', 10]]);
    placeAt(far, 'pistol', 0.9);
    const near = fight(gun('pistol'), [['long-sight', 10]]);
    placeAt(near, 'pistol', 0.3);
    const nearVolleys = volleys(near, 60 * SECOND);
    const farVolleys = volleys(far, 60 * SECOND);
    expect(nearVolleys.length).toBeGreaterThan(50);
    expect(farVolleys.length).toBeGreaterThan(50);
    // The survivor's own crit chance is small and the same for both; the far shots add +30%.
    expect(crits(farVolleys)).toBeGreaterThan(2 * crits(nearVolleys) + 10);
  });

  it('the 60% line counts the card’s own range: a target that is far on a plain gun is near with it', () => {
    const s = fight(gun('pistol'), [['long-sight', 10]]);
    const post = s.posts.find((p) => p.defenderId === 'a')!;
    const plain = gunRange({ ...s, mods: { ...s.mods, range: 1 } }, post, 'pistol');
    const reach = gunRange(s, post, 'pistol');
    expect(reach).toBeCloseTo(plain * 1.6, 9);
    // 0.7 of the plain reach is under 0.6 of the boosted one (0.4375 of it): no far crit.
    placeAt(s, 'pistol', 0.7 / 1.6);
    const far = fight(gun('pistol'), [['long-sight', 10]]);
    placeAt(far, 'pistol', 0.9);
    const seen = volleys(s, 40 * SECOND);
    const farSeen = volleys(far, 40 * SECOND);
    expect(seen.length).toBeGreaterThan(30);
    expect(crits(farSeen)).toBeGreaterThan(2 * crits(seen) + 5);
  });

  it('stacks with the Hand-loads first-round crit: that round is still an orange crit', () => {
    const s = fight(gun('pistol'), [['long-sight', 10]], ['hand-loads']);
    placeAt(s, 'pistol', 0.9);
    const seen = volleys(s, 10 * SECOND);
    expect(seen[0]![0]!.crit).toBe(true);
    expect(seen[0]![0]!.top).toBe(true);
    expect(seen[0]![0]!.damage).toBeGreaterThanOrEqual(WEAPONS.pistol.damage * TOP_CRIT);
  });
});

describe('Speed Loaders’ first shot after a reload (ID-355)', () => {
  const mag = WEAPONS.pistol.magazine;
  const run = (level: number): { plain: Bullet[][]; loaded: Bullet[][] } => {
    const plain = fight(gun('pistol'));
    const loaded = fight(gun('pistol'), [['speed-loaders', level]]);
    placeAt(plain, 'pistol', 0.5);
    placeAt(loaded, 'pistol', 0.5);
    return { plain: volleys(plain, 40 * SECOND), loaded: volleys(loaded, 40 * SECOND) };
  };

  it('the numbers: +20 / +35 / +50% a level', () => {
    expect(CARD.loadersFirst).toEqual([0.2, 0.35, 0.5]);
    for (const [i, share] of CARD.loadersFirst.entries()) {
      const s = fight(gun('pistol'), [['speed-loaders', i + 1]]);
      expect(loadersFirst(s)).toBeCloseTo(share, 9);
    }
    expect(loadersFirst(fight(gun('pistol')))).toBe(0);
  });

  for (const [level, share] of [
    [1, 0.2],
    [2, 0.35],
    [3, 0.5],
  ] as const) {
    it(`level ${level}: the first shot after each reload deals +${share * 100}%, no other shot does`, () => {
      const { plain, loaded } = run(level);
      expect(loaded.length).toBeGreaterThan(2 * mag + 2);
      const base = plain.find((v) => v[0]!.crit !== true)![0]!.damage;
      loaded.forEach((v, i) => {
        // A crit multiplies on top; judge the plain shots.
        if (v[0]!.crit === true) return;
        const d = v[0]!.damage;
        // The opening magazine (index 0) is never boosted; each later magazine's first round is.
        const first = i > 0 && i % mag === 0;
        expect(d, `shot ${i}`).toBeCloseTo(first ? base * (1 + share) : base, 9);
      });
    });
  }

  it('no boost mark without the card, and the mark is spent by the shot', () => {
    const plain = fight(gun('pistol'));
    placeAt(plain, 'pistol', 0.5);
    let t = plain;
    for (let i = 0; i < 20 * SECOND; i++) {
      t = tick(t, STEP);
      expect(A(t).fresh).toBeUndefined();
    }
    // With the card the mark is set by a reload and spent by the shot that follows it.
    let s = fight(gun('pistol'), [['speed-loaders', 1]]);
    placeAt(s, 'pistol', 0.5);
    s.defenders[0]!.ammo.primary = 0;
    s.defenders[0]!.reloadedAt.primary = s.time + 5;
    s.defenders[0]!.nextShotAt = 1e9;
    for (let i = 0; i < 6 * SECOND; i++) s = tick(s, STEP);
    expect(A(s).fresh).toEqual({ primary: true });
    A(s).nextShotAt = s.time;
    s = tick(s, STEP);
    expect(A(s).fresh).toBeUndefined();
  });

  it('a shell-loaded gun is reloaded only once a full magazine’s worth went in since its last shot', () => {
    const mag = WEAPONS.shotgun.magazine;
    expect(mag).toBeGreaterThan(1);
    const mk = (cards: [UpgradeId, number][], ammo: number): HordeState => {
      const s = fight(gun('shotgun'), cards);
      placeAt(s, 'shotgun', 0.4);
      const a = A(s);
      a.ammo.primary = ammo;
      a.reloadedAt.primary = s.time;
      a.nextShotAt = 1e9;
      return s;
    };
    const full = (s: HordeState): HordeState => {
      let t = s;
      for (let i = 0; i < 20 * SECOND; i++) t = tick(t, STEP);
      expect(A(t).ammo.primary).toBe(mag);
      return t;
    };
    // A one-shell top-up never arms it, however often it happens.
    let top = full(mk([['speed-loaders', 3]], mag - 1));
    expect(A(top).fresh).toBeUndefined();
    A(top).ammo.primary = mag - 1;
    A(top).reloadedAt.primary = top.time;
    top = full(top);
    expect(A(top).fresh).toBeUndefined();
    // A shot in between clears the count: two half magazines do not add up.
    let half = mk([['speed-loaders', 3]], mag - 2);
    for (let i = 0; i < 20 * SECOND && (A(half).loading?.primary ?? 0) < 1; i++)
      half = tick(half, STEP);
    expect(A(half).loading?.primary).toBeGreaterThanOrEqual(1);
    A(half).nextShotAt = half.time;
    half = tick(half, STEP);
    expect(A(half).loading).toBeUndefined();
    // Not held: no marks at all.
    const bare = full(mk([], 0));
    expect(A(bare).fresh).toBeUndefined();
    expect(A(bare).loading).toBeUndefined();
    // A full magazine's worth arms it, and the whole shot is then boosted, every pellet.
    const plain = volleys(
      (() => {
        const t = full(mk([], 0));
        A(t).nextShotAt = t.time;
        return t;
      })(),
      2 * SECOND,
    ).find((v) => v[0]!.crit !== true)![0]!.damage;
    const loaded = full(mk([['speed-loaders', 3]], 0));
    expect(A(loaded).fresh).toEqual({ primary: true });
    expect(A(loaded).loading).toBeUndefined();
    A(loaded).nextShotAt = loaded.time;
    const first = volleys(loaded, SECOND / 2)[0]!;
    expect(WEAPONS.shotgun.pellets).toBeGreaterThan(1);
    expect(first).toHaveLength(WEAPONS.shotgun.pellets);
    for (const b of first) expect(b.damage).toBeCloseTo(first[0]!.damage, 9);
    // A crit multiplies on top of the boost.
    if (first[0]!.crit === true) expect(first[0]!.damage).toBeGreaterThan(plain * 1.5);
    else expect(first[0]!.damage).toBeCloseTo(plain * 1.5, 9);
  });

  it('a Momentum refill does not count as a reload', () => {
    const s = fight(gun('pistol'), [['speed-loaders', 3]]);
    A(s).ammo.primary = 0;
    reloadAll(s);
    expect(A(s).ammo.primary).toBe(WEAPONS.pistol.magazine);
    expect(A(s).fresh).toBeUndefined();
  });

  it('picked mid-reload, it still arms when that reload ends', () => {
    let s = fight(gun('pistol'));
    placeAt(s, 'pistol', 0.5);
    const a = A(s);
    a.ammo.primary = 0;
    a.reloadedAt.primary = s.time + 2;
    a.nextShotAt = 1e9;
    s = picked(s, 'speed-loaders', 1);
    for (let i = 0; i < SECOND; i++) s = tick(s, STEP);
    expect(A(s).fresh).toBeUndefined();
    for (let i = 0; i < 2 * SECOND; i++) s = tick(s, STEP);
    expect(A(s).ammo.primary).toBe(WEAPONS.pistol.magazine);
    expect(A(s).fresh).toEqual({ primary: true });
  });
});
