// ID-350: ammo and throwable add-ons. While a slot holds a card, the slot's other cards are offered as
// add-ons to the held card (about a third of its effect), never as swaps; one add-on per slot, one level;
// Mk applies to the held card only; an add-on's fire is fire.
import { describe, expect, it } from 'vitest';
import {
  addOnFor,
  AMMO_CARDS,
  banCard,
  chooseCard,
  eligible,
  grantCard,
  rollOffer,
  slotOf,
  THROWABLE_CARDS,
  UPGRADES,
} from './cards.ts';
import { CARD, SEGMENT_HEIGHT, STEP, WEAPONS } from './data.ts';
import { type TechId } from './techdata.ts';
import { burning, moatStrip, poisoned, shocked } from './hordeeffects.ts';
import { newHorde, tick } from './horde.ts';
import { mkOf, shamblerHp } from './hordelookup.ts';
import { gunRange } from './hordeshots.ts';
import { addOnThrowable } from './hordethrow.ts';
import type { Bullet, Card, Enemy, HordeState, UpgradeId } from './hordetypes.ts';
import { createRng } from './rng.ts';
import { squadPick } from './sim.ts';
import { enemy, setup, noSpawns } from './testing.ts';

const ROW4 = 4.5 * SEGMENT_HEIGHT;
const BIG = 1e6;

/** Horde 1, nothing to spawn, nobody fires; `tech` researched. */
function quiet(tech: readonly TechId[] = []): HordeState {
  const s = newHorde(1, { ...setup(), ...(tech.length > 0 ? { tech } : {}) });
  noSpawns(s);
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
/** `s` holding `id` (as the starting pick or an offer's pick would), `times` times. */
function held(s: HordeState, id: UpgradeId, times = 1): HordeState {
  const t = structuredClone(s);
  for (let i = 0; i < times; i++) grantCard(t, id);
  return t;
}
/** `s` with `id` picked from an offer as the slot's add-on. */
function withAddOn(s: HordeState, id: UpgradeId): HordeState {
  const t = chooseCard({ ...s, offer: [{ kind: 'upgrade', id, addOn: true }] }, 0);
  t.offer = null;
  return t;
}
const upgrades = (offer: readonly Card[]): { id: UpgradeId; addOn: boolean }[] =>
  offer.flatMap((c) => (c.kind === 'upgrade' ? [{ id: c.id, addOn: c.addOn === true }] : []));
const find = (s: HordeState, id: number): Enemy => s.enemies.find((e) => e.id === id)!;
const run = (s: HordeState, seconds: number): HordeState => {
  let t = s;
  for (let i = 0; i < Math.round(seconds / STEP); i++) t = tick(t, STEP);
  return t;
};
/** A pistol bullet 10 px from `e`, flying at it. */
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
const still = (s: HordeState, x = 700, over: Partial<Enemy> = {}): Enemy =>
  enemy(s, { x, y: ROW4, hp: BIG, maxHp: BIG, stunnedUntil: 1e9, ...over });
/** One hit on a fresh enemy of `s` at 700; the state a step later and the enemy. */
function hit(s: HordeState, over: Partial<Enemy> = {}): { t: HordeState; e: Enemy } {
  const e = still(s, 700, over);
  shoot(s, e);
  const t = tick(s, STEP);
  return { t, e: find(t, e.id) };
}

describe('which cards are offered (ID-350)', () => {
  it('the slot cards are the ammo three and the throwable four', () => {
    expect(AMMO_CARDS).toHaveLength(3);
    expect(THROWABLE_CARDS).toHaveLength(4);
    expect(slotOf('shock-rounds')).toBe('ammo');
    expect(slotOf('molotov')).toBe('throw');
    expect(slotOf('sharpshooter')).toBeNull();
  });

  it('an empty slot offers its cards as full cards, with no add-on flag', () => {
    const s = quiet();
    for (const id of [...AMMO_CARDS, ...THROWABLE_CARDS]) expect(addOnFor(s, id)).toBeNull();
    for (let seed = 0; seed < 60; seed++) {
      for (const c of upgrades(rollOffer(createRng(seed), s))) expect(c.addOn).toBe(false);
    }
  });

  it('a held slot offers its other cards only as add-ons, never as swaps (any seed)', () => {
    for (const [held1, others] of [
      ['incendiary-rounds', ['shock-rounds', 'toxin-rounds']],
      ['shock-rounds', ['incendiary-rounds', 'toxin-rounds']],
      ['flashbang', ['frag-grenades', 'molotov', 'toxin-canister']],
      ['toxin-canister', ['frag-grenades', 'flashbang', 'molotov']],
    ] as const) {
      const s = held(quiet(), held1);
      s.enemies = [];
      for (const id of others) {
        expect(eligible(s, id), id).toBe(true);
        expect(addOnFor(s, id), id).toBe(held1);
      }
      let seen = 0;
      for (let seed = 0; seed < 200; seed++) {
        for (const c of upgrades(rollOffer(createRng(seed), s))) {
          if (c.id === held1) continue;
          if ((others as readonly UpgradeId[]).includes(c.id)) {
            expect(c.addOn, `${c.id} offered with ${held1} held`).toBe(true);
            seen++;
          }
        }
      }
      expect(seen, held1).toBeGreaterThan(0);
    }
  });

  it('the held card is offered as itself (a level), never as an add-on', () => {
    const s = held(quiet(), 'incendiary-rounds');
    expect(eligible(s, 'incendiary-rounds')).toBe(true);
    expect(addOnFor(s, 'incendiary-rounds')).toBeNull();
    // At its max level it leaves the pool, as before; the add-ons stay.
    const top = held(quiet(), 'incendiary-rounds', 3);
    expect(eligible(top, 'incendiary-rounds')).toBe(false);
    expect(eligible(top, 'shock-rounds')).toBe(true);
  });

  it('the starting pick counts as held: its slot offers add-ons from the first offer', () => {
    const s = held(quiet(), 'frag-grenades');
    expect(s.taken).toEqual(['frag-grenades']);
    expect(addOnFor(s, 'flashbang')).toBe('frag-grenades');
    expect(addOnFor(s, 'incendiary-rounds')).toBeNull();
  });

  it('a flashbang, molotov or canister add-on needs no crowd (the held throw does the work)', () => {
    const s = held(quiet(), 'frag-grenades');
    expect(s.enemies).toHaveLength(0);
    expect(
      eligible(s, 'flashbang') && eligible(s, 'molotov') && eligible(s, 'toxin-canister'),
    ).toBe(true);
    // The same cards as full cards still wait for a crowd.
    expect(eligible(quiet(), 'flashbang')).toBe(false);
  });

  it('a banned, blocked or out-of-pool add-on is not offered', () => {
    const s = held(quiet(), 'incendiary-rounds');
    expect(eligible({ ...s, banned: ['shock-rounds'] }, 'shock-rounds')).toBe(false);
    expect(
      eligible({ ...s, cardPool: ['incendiary-rounds', 'toxin-rounds'] }, 'shock-rounds'),
    ).toBe(false);
    expect(
      eligible({ ...s, cardPool: ['incendiary-rounds', 'toxin-rounds'] }, 'toxin-rounds'),
    ).toBe(true);
  });

  it('banning an add-on offer bans the card itself for the horde', () => {
    const s = held(quiet(), 'incendiary-rounds');
    const offer: Card[] = [
      { kind: 'upgrade', id: 'shock-rounds', addOn: true },
      { kind: 'upgrade', id: 'sharpshooter' },
      { kind: 'upgrade', id: 'rapid-fire' },
    ];
    const t = banCard({ ...s, offer }, 0);
    expect(t.banned).toContain('shock-rounds');
    expect(upgrades(t.offer!).some((c) => c.id === 'shock-rounds')).toBe(false);
  });
});

describe('taking an add-on (ID-350)', () => {
  it('keeps the held card and its levels and records the add-on by the other card’s id', () => {
    const s = held(quiet(), 'incendiary-rounds', 2);
    const t = withAddOn(s, 'shock-rounds');
    expect(t.taken).toEqual(['incendiary-rounds']);
    expect(t.cardLevels).toEqual({ 'incendiary-rounds': 2 });
    expect(t.addOn).toEqual({ ammo: 'shock-rounds' });
    // The add-on is a card of its own only as an add-on: it is never held.
    expect(t.taken).not.toContain('shock-rounds');
    const u = withAddOn(held(quiet(), 'molotov'), 'toxin-canister');
    expect(u.addOn).toEqual({ throw: 'toxin-canister' });
    expect(addOnThrowable(u)).toBe('canister');
  });

  it('one add-on a slot: afterwards no other card of the slot is offered, the held one still levels', () => {
    const s = withAddOn(held(quiet(), 'incendiary-rounds'), 'shock-rounds');
    for (const id of ['shock-rounds', 'toxin-rounds'])
      expect(eligible(s, id as UpgradeId)).toBe(false);
    expect(eligible(s, 'incendiary-rounds')).toBe(true);
    for (let seed = 0; seed < 200; seed++) {
      for (const c of upgrades(rollOffer(createRng(seed), s))) {
        expect(AMMO_CARDS.includes(c.id) ? c.id : 'incendiary-rounds').toBe('incendiary-rounds');
      }
    }
    expect(() =>
      chooseCard({ ...s, offer: [{ kind: 'upgrade', id: 'toxin-rounds', addOn: true }] }, 0),
    ).toThrow(RangeError);
  });

  it('the two slots take one add-on each, apart', () => {
    let s = held(held(quiet(), 'incendiary-rounds'), 'frag-grenades');
    s = withAddOn(s, 'toxin-rounds');
    expect(eligible(s, 'flashbang')).toBe(true);
    s = withAddOn(s, 'flashbang');
    expect(s.addOn).toEqual({ ammo: 'toxin-rounds', throw: 'flashbang' });
    expect(s.taken).toEqual(['incendiary-rounds', 'frag-grenades']);
    expect(eligible(s, 'molotov')).toBe(false);
  });

  it('refuses an add-on with nothing held in the slot', () => {
    expect(() =>
      chooseCard({ ...quiet(), offer: [{ kind: 'upgrade', id: 'shock-rounds', addOn: true }] }, 0),
    ).toThrow(RangeError);
  });

  it('a fight with no add-on has no add-on key', () => {
    const s = held(quiet(), 'incendiary-rounds');
    expect('addOn' in s).toBe(false);
    expect('addOn' in run(s, 1)).toBe(false);
  });

  it('the scripted player ranks an add-on as the card it adds, not as a swap', () => {
    const s = held(quiet(), 'flashbang');
    const offer: Card[] = [
      { kind: 'upgrade', id: 'power-surge' },
      { kind: 'upgrade', id: 'frag-grenades', addOn: true },
    ];
    expect(squadPick({ offer, taken: s.taken })).toBe(1);
    // A card of the slot offered with no flag would be a swap: last.
    expect(
      squadPick({
        offer: [
          { kind: 'upgrade', id: 'frag-grenades' },
          { kind: 'upgrade', id: 'power-surge' },
        ],
        taken: s.taken,
      }),
    ).toBe(1);
  });
});

describe('ammo add-ons (ID-350)', () => {
  it('Incendiary: a hit burns 1% of a Shambler’s HP a second for 3 s', () => {
    const s = withAddOn(held(quiet(), 'shock-rounds'), 'incendiary-rounds');
    const { t, e } = hit(s);
    expect(burning(t, e)).toBe(true);
    expect(e.burnDps).toBeCloseTo(CARD.addOn.burn * shamblerHp(t), 9);
    expect(e.burnUntil! - t.time).toBeGreaterThan(CARD.burn.seconds - 0.1);
    expect(CARD.addOn.burn).toBeLessThanOrEqual(CARD.burn.share[0]! / 3 + 1e-9);
  });

  it('Shock: a hit paralyses for 0.1 s, half for a heavy kind; no chain without Mk III', () => {
    const s = withAddOn(held(quiet(), 'incendiary-rounds'), 'shock-rounds');
    const { t, e } = hit(s, { stunnedUntil: 0 });
    expect(shocked(t, e)).toBe(true);
    expect(e.shockUntil! - (t.time - STEP)).toBeCloseTo(CARD.addOn.shock, 6);
    const heavy = hit(withAddOn(held(quiet(), 'incendiary-rounds'), 'shock-rounds'), {
      stunnedUntil: 0,
      kind: 'brute',
    });
    expect(heavy.e.shockUntil! - (heavy.t.time - STEP)).toBeCloseTo(
      CARD.addOn.shock * CARD.shock.heavy,
      6,
    );
    expect(t.arcs).toBeUndefined();
  });

  it('Toxin: a hit poisons 1% a second for 4 s and carries no burst, on death too', () => {
    const s = withAddOn(held(quiet(), 'incendiary-rounds'), 'toxin-rounds');
    const { t, e } = hit(s);
    expect(poisoned(t, e)).toBe(true);
    expect(e.toxDps).toBeCloseTo(CARD.addOn.toxin * shamblerHp(t), 9);
    expect(e.toxBurst).toBeUndefined();
    expect(e.toxUntil! - t.time).toBeGreaterThan(CARD.toxin.seconds - 0.1);
    // One that dies poisoned bursts on nobody.
    const u = withAddOn(held(quiet(), 'incendiary-rounds'), 'toxin-rounds');
    const a = still(u, 700, { hp: 100, maxHp: 1e6 });
    const b = still(u, 720);
    shoot(u, a, 10);
    const poisonedA = tick(u, STEP);
    const pa = find(poisonedA, a.id);
    expect(pa.hp).toBeGreaterThan(0);
    expect(poisoned(poisonedA, pa)).toBe(true);
    // Kill it while it is poisoned: the neighbour takes no burst (only its own poison, if any).
    pa.hp = 0;
    const v = run(poisonedA, 0.3);
    expect(v.enemies.find((x) => x.id === a.id)).toBeUndefined();
    expect(BIG - find(v, b.id).hp).toBeLessThan(CARD.toxin.burst * shamblerHp(v));
    expect(find(v, b.id).toxUntil).toBeUndefined();
  });

  it('Mk applies to the held card only: an add-on gets no Mk and no chain', () => {
    const all: TechId[] = [
      'shock-rounds',
      'shock-rounds-mk2',
      'shock-rounds-mk3',
      'incendiary-rounds',
      'incendiary-rounds-mk2',
      'incendiary-rounds-mk3',
    ];
    const s = withAddOn(held(quiet(all), 'incendiary-rounds'), 'shock-rounds');
    expect(mkOf(s, 'shock-rounds')).toBe(0);
    expect(mkOf(s, 'incendiary-rounds')).toBe(2);
    const { t, e } = hit(s, { stunnedUntil: 0 });
    expect(e.shockUntil! - (t.time - STEP)).toBeCloseTo(CARD.addOn.shock, 6);
    expect(t.arcs).toBeUndefined();
    // And the other way round: a burn add-on beside Shock Mk III is not multiplied by Incendiary's Mk.
    const u = withAddOn(held(quiet(all), 'shock-rounds'), 'incendiary-rounds');
    expect(mkOf(u, 'incendiary-rounds')).toBe(0);
    const h = hit(u);
    expect(h.e.burnDps).toBeCloseTo(CARD.addOn.burn * shamblerHp(h.t), 9);
    expect(h.t.blasts.some((b) => b.skill === 'ignite')).toBe(false);
  });
});

describe('throwable add-ons (ID-350)', () => {
  /** `s` with the held throw due at once and an enemy to throw at; the state once the throw landed. */
  function thrown(s: HordeState, over: Partial<Enemy> = {}): { t: HordeState; e: Enemy } {
    const e = still(s, 700, over);
    s.nextThrowAt = 0;
    let t = tick(s, STEP);
    expect(t.grenades.length).toBeGreaterThan(0);
    t = { ...t, nextThrowAt: 1e9 };
    return { t: run(t, 0.8), e };
  }

  it('the add-on rides on the throw, fixed when it is thrown', () => {
    const s = withAddOn(held(quiet(), 'frag-grenades'), 'molotov');
    const e = still(s);
    s.nextThrowAt = 0;
    const t = tick(s, STEP);
    expect(e.hp).toBe(BIG);
    expect(t.grenades[0]!.plus).toBe('molotov');
    // A fight with no add-on: no plus key.
    const u = held(quiet(), 'frag-grenades');
    still(u);
    u.nextThrowAt = 0;
    expect('plus' in tick(u, STEP).grenades[0]!).toBe(false);
  });

  it('Frag: the held throw also bursts for 8% of a Shambler’s HP within the Frag radius', () => {
    const { t, e } = thrown(withAddOn(held(quiet(), 'flashbang'), 'frag-grenades'), {
      stunnedUntil: 0,
    });
    expect((BIG - find(t, e.id).hp) / shamblerHp(t)).toBeCloseTo(CARD.addOn.frag, 3);
    // Drawn as a bomb's blast of the Frag radius; it never counts toward the ignite cap.
    expect(t.blasts.some((b) => b.skill === 'airstrike' && b.radius === CARD.frag.radius)).toBe(
      true,
    );
    expect(t.blasts.filter((b) => b.skill === 'ignite')).toHaveLength(0);
    // The Flashbang itself still stunned.
    expect(find(t, e.id).dazedUntil).toBeDefined();
  });

  it('Flashbang: the held throw also stuns 1 s every enemy it can stun within 100 px', () => {
    const s = withAddOn(held(quiet(), 'frag-grenades'), 'flashbang');
    const e = still(s, 700, { stunnedUntil: 0 });
    const near = still(s, 700 + CARD.flashbang.radius - 20, { stunnedUntil: 0 });
    const far = still(s, 700 + CARD.flashbang.radius + 150, { stunnedUntil: 0 });
    s.nextThrowAt = 0;
    let t = tick(s, STEP);
    t = run({ ...t, nextThrowAt: 1e9 }, 0.8);
    const stunned = (x: Enemy): number | undefined => find(t, x.id).dazedUntil;
    expect(stunned(e)).toBeDefined();
    expect(stunned(near)).toBeDefined();
    expect(stunned(far)).toBeUndefined();
    // One second from the landing (0.6 s after the throw).
    expect(stunned(e)! - CARD.frag.flight).toBeCloseTo(CARD.addOn.flash, 1);
    // The squad glare is the held Flashbang's cost: a Frag holder has none.
    expect(t.taken).toEqual(['frag-grenades']);
    const post = { kind: 'line' } as const;
    expect(gunRange(t, post, 'pistol')).toBe(
      gunRange(held(quiet(), 'frag-grenades'), post, 'pistol'),
    );
  });

  it('Molotov: the held throw also leaves a small fire: a third of the burn, 2 s, full radius', () => {
    const { t } = thrown(withAddOn(held(quiet(), 'frag-grenades'), 'molotov'));
    expect(t.fires).toHaveLength(1);
    const f = t.fires[0]!;
    expect(f.until - f.at).toBeCloseTo(CARD.addOn.fire.seconds, 6);
    expect(f.factor).toBeCloseTo(CARD.addOn.fire.burn / CARD.molotov.burn, 9);
    expect(CARD.addOn.fire.burn).toBeLessThan(CARD.molotov.burn / 2);
  });

  it('Canister: the held throw also leaves a small cloud, 3 s, bursting for 10%', () => {
    const { t } = thrown(withAddOn(held(quiet(), 'frag-grenades'), 'toxin-canister'));
    expect(t.clouds).toHaveLength(1);
    const c = t.clouds![0]!;
    expect(c.until - c.at).toBeCloseTo(CARD.addOn.cloud.seconds, 6);
    expect(c.share).toBe(CARD.addOn.cloud.share);
    expect(c.burst).toBe(CARD.addOn.cloud.burst);
    expect(c.share).toBeLessThan(CARD.canister.share / 2);
  });

  it('a held Molotov with a Canister add-on lands both: its fire and the small cloud', () => {
    const { t } = thrown(withAddOn(held(quiet(), 'molotov'), 'toxin-canister'));
    expect(t.fires.length).toBeGreaterThan(0);
    // The fire (held) sets the cloud off where they overlap: it bursts.
    expect(t.blasts.some((b) => b.skill === 'canister')).toBe(true);
  });
});

describe('an add-on’s fire is fire (ID-350)', () => {
  it('an Incendiary add-on hit lights an Oil Bomb slick under the enemy', () => {
    const s = withAddOn(held(quiet(), 'shock-rounds'), 'incendiary-rounds');
    s.taken.push('oil-bomb');
    s.slicks.push({ x: 700, y: ROW4, at: 0, until: 99 });
    const e = still(s);
    shoot(s, e);
    expect(tick(s, STEP).slicks[0]!.litAt).toBeDefined();
    // A Toxin add-on is not fire.
    const p = withAddOn(held(quiet(), 'shock-rounds'), 'toxin-rounds');
    p.slicks.push({ x: 700, y: ROW4, at: 0, until: 99 });
    shoot(p, still(p));
    expect(tick(p, STEP).slicks[0]!.litAt).toBeUndefined();
  });

  it('an Incendiary add-on hit sets off a Toxin Canister cloud the enemy stands in', () => {
    const s = withAddOn(held(held(quiet(), 'shock-rounds'), 'toxin-canister'), 'incendiary-rounds');
    s.nextThrowAt = 1e9;
    s.clouds = [
      {
        x: 700,
        y: ROW4,
        at: 0,
        until: 99,
        share: CARD.canister.share,
        burst: CARD.canister.burst[0]!,
      },
    ];
    const e = still(s);
    shoot(s, e);
    const t = tick(s, STEP);
    expect(t.blasts.some((b) => b.skill === 'canister')).toBe(true);
    expect(t.clouds).toEqual([]);
    expect(BIG - find(t, e.id).hp).toBeGreaterThan(CARD.canister.burst[0]! * shamblerHp(t) * 0.9);
  });

  it('an Incendiary add-on hit lights a full Tar Moat', () => {
    const s = withAddOn(held(quiet(), 'shock-rounds'), 'incendiary-rounds');
    s.taken.push('tar-moat');
    s.moat = {};
    const strip = moatStrip(s)!;
    const e = still(s, strip.from + 10);
    shoot(s, e);
    expect(tick(s, STEP).moat!.litAt).toBeDefined();
  });

  it('a Molotov add-on’s fire lights an unlit slick it overlaps', () => {
    const s = withAddOn(held(quiet(), 'frag-grenades'), 'molotov');
    s.slicks.push({ x: 700, y: ROW4, at: 0, until: 99 });
    still(s);
    s.nextThrowAt = 0;
    let t = tick(s, STEP);
    t = { ...t, nextThrowAt: 1e9 };
    t = run(t, 0.9);
    expect(t.slicks[0]!.litAt).toBeDefined();
  });

  it('an Incendiary add-on counts for the Oil Bomb’s synergy line', async () => {
    const { synergyOf } = await import('./cards.ts');
    const s = withAddOn(held(quiet(), 'shock-rounds'), 'incendiary-rounds');
    s.taken.push('oil-bomb');
    expect(synergyOf(s, 'oil-bomb')).toBe('oil-incendiary');
  });
});

describe('add-on numbers (ID-350)', () => {
  it('every add-on is a third of the full card’s level 1 (Shock and Toxin: half, as the ticket sets)', () => {
    const a = CARD.addOn;
    expect(a.burn).toBeCloseTo(CARD.burn.share[0]! / 3, 2);
    expect(a.shock).toBeCloseTo(CARD.shock.seconds[0]! / 2, 2);
    expect(a.toxin).toBeCloseTo(CARD.toxin.share[0]! / 2, 2);
    expect(a.frag).toBeCloseTo(CARD.frag.share / 3, 2);
    expect(a.flash).toBeCloseTo(CARD.flashbang.seconds[0]! / 3, 2);
    expect(a.fire.burn).toBeCloseTo(CARD.molotov.burn / 3, 2);
    expect(a.cloud.share).toBeCloseTo(CARD.canister.share / 3, 2);
    expect(a.cloud.burst).toBeCloseTo(CARD.canister.burst[0]! / 3, 2);
    for (const id of [...AMMO_CARDS, ...THROWABLE_CARDS]) expect(UPGRADES[id]).toBeDefined();
  });
});
