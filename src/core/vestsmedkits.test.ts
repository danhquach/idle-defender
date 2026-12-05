// Design §8, ID-354: Vests & Medkits (Kevlar Vests and First Aid Kits in one): a levelled common stat
// card, offered from the start of a fight. The vests take armour off every hit on a survivor on the
// line; the auto medkit heals each survivor once per fight, the first time a hit leaves them under 40%.
import { describe, expect, it } from 'vitest';
import { UPGRADES, chooseCard, eligible, rollOffer } from './cards.ts';
import { createRng } from './rng.ts';
import {
  ARMOUR_FLOOR,
  BOSS_SKILL,
  CARD,
  CARD_MAX_LEVEL,
  ENEMIES,
  MID_SWAP,
  SPEWER,
  STEP,
} from './data.ts';
import { cardArmour, cardMedkit } from './hordelookup.ts';
import { newHorde, tick } from './horde.ts';
import type { HordeState, UpgradeId } from './hordetypes.ts';
import { SQUAD_CARDS } from './hordeonly.ts';
import { damageTaken, xpForLevel } from './stats.ts';
import { enemy, setup } from './testing.ts';
import { recruit } from './camp.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import { startSquadHorde } from './hordeonly.ts';

const ID = 'vests-medkits' as const satisfies UpgradeId;

/** `s` with card `id` picked from an offer `times` times, as the player would. */
function picked(s: HordeState, id: UpgradeId, times: number): HordeState {
  let t = s;
  for (let i = 0; i < times; i++) {
    t = chooseCard({ ...t, offer: [{ kind: 'upgrade', id }] }, 0);
    t.offer = null;
  }
  return t;
}

/** Horde 1 with nothing to spawn and defender a alone on the field, at survivor level `rank`. */
function alone(rank = 1): HordeState {
  const s = newHorde(1, setup());
  s.toSpawn = 0;
  s.defenders = s.defenders.slice(0, 1);
  s.defenders[0]!.xp = xpForLevel(rank);
  return s;
}

/** HP defender a loses to one hit from a `kind` in the camp beside them, holding the card at `level` (0: none). */
function hitBy(kind: 'shambler' | 'brute', level: number, rank = 1): number {
  let s = alone(rank);
  if (level > 0) s = picked(s, ID, level);
  const a = s.defenders[0]!;
  enemy(s, { kind, x: a.x, y: a.y, hp: 1e9, maxHp: 1e9, inCamp: true });
  const before = a.hp;
  return before - tick(s, STEP).defenders[0]!.hp;
}

/** One shambler hit on defender `i` of `s` (every other enemy gone first), returned after one step. */
function struck(s: HordeState, i = 0): HordeState {
  const a = s.defenders[i]!;
  s.enemies = [];
  enemy(s, { kind: 'shambler', x: a.x, y: a.y, hp: 1e9, maxHp: 1e9, inCamp: true });
  return tick(s, STEP);
}

/** Defender `i` set to `share` of their max HP, plus `extra` HP. */
function setHp(s: HordeState, share: number, extra = 0, i = 0): void {
  const d = s.defenders[i]!;
  d.hp = d.maxHp * share + extra;
}

describe('Vests & Medkits (ID-354)', () => {
  it('is a common levelled stat card in the horde pool; the two old cards are gone', () => {
    expect(UPGRADES[ID]).toMatchObject({
      category: 'stat',
      rarity: 'common',
      levels: CARD_MAX_LEVEL,
    });
    expect(SQUAD_CARDS).toContain(ID);
    expect(Object.keys(UPGRADES)).not.toContain('kevlar-vests');
    expect(Object.keys(UPGRADES)).not.toContain('first-aid-kits');
    expect(CARD.vests).toEqual({ armour: [2, 4, 6], below: 0.4, heal: [0.3, 0.4, 0.5] });
  });

  it('levels up with each pick and leaves the pool at max', () => {
    let s = newHorde(1, setup());
    s.cardPool = [...SQUAD_CARDS];
    for (let lv = 1; lv <= 3; lv++) {
      expect(eligible(s, ID), `before pick ${lv}`).toBe(true);
      s = picked(s, ID, 1);
      expect(s.cardLevels[ID]).toBe(lv);
    }
    expect(eligible(s, ID)).toBe(false);
  });

  it('is offered from the start, with the whole line at full HP and nothing injured', () => {
    const s = newHorde(1, setup());
    s.cardPool = [...SQUAD_CARDS];
    expect(s.injured).toEqual([]);
    expect(s.defenders.every((d) => d.hp === d.maxHp)).toBe(true);
    expect(eligible(s, ID)).toBe(true);
    let seen = 0;
    for (let i = 0; i < 200; i++) {
      if (rollOffer(createRng(i), s).some((c) => c.kind === 'upgrade' && c.id === ID)) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('adds nothing when not held', () => {
    const s = newHorde(1, setup());
    expect(cardArmour(s)).toBe(0);
    expect(cardMedkit(s)).toBe(0);
    const t = struck((setHp(s, 0.4, 1), s));
    expect(t.defenders[0]!.hp).toBeLessThan(0.4 * t.defenders[0]!.maxHp);
  });

  describe('the vests', () => {
    it('each level takes its armour off a hit, never under half the hit', () => {
      const shambler = ENEMIES.shambler.damage;
      expect(hitBy('shambler', 0)).toBeCloseTo(shambler, 9);
      expect(hitBy('shambler', 1)).toBeCloseTo(shambler - 2, 9);
      // 5 − 4 = 1 and 5 − 6 are under half the hit: the floor keeps 2.5.
      expect(hitBy('shambler', 2)).toBeCloseTo(shambler * ARMOUR_FLOOR, 9);
      expect(hitBy('shambler', 3)).toBeCloseTo(shambler * ARMOUR_FLOOR, 9);
      for (let lv = 1; lv <= 3; lv++) {
        expect(hitBy('brute', lv)).toBeCloseTo(
          ENEMIES.brute.damage - CARD.vests.armour[lv - 1]!,
          9,
        );
      }
    });

    it('takes its armour off a Spewer’s spit too', () => {
      for (const level of [0, 2, 3]) {
        let s = alone();
        if (level > 0) s = picked(s, ID, level);
        const a = s.defenders[0]!;
        enemy(s, { kind: 'spewer', x: a.x + SPEWER.range - 1, y: a.y, hp: 1e9, maxHp: 1e9 });
        const t = tick(s, STEP);
        expect(t.defenders[0]!.hitBy, `Lv ${level}`).toBe('spewer');
        const spit = ENEMIES.spewer.damage;
        const want = Math.max(
          spit * ARMOUR_FLOOR,
          spit - (level ? CARD.vests.armour[level - 1]! : 0),
        );
        expect(a.hp - t.defenders[0]!.hp, `Lv ${level}`).toBeCloseTo(want, 9);
      }
    });

    it('stacks with the level’s armour (ID-146)', () => {
      const rank = 21;
      const own = ENEMIES.brute.damage - hitBy('brute', 0, rank);
      expect(own).toBeGreaterThan(0);
      expect(hitBy('brute', 2, rank)).toBeCloseTo(ENEMIES.brute.damage - own - 4, 9);
      const d = alone(rank).defenders[0]!;
      expect(hitBy('brute', 2, rank)).toBeCloseTo(damageTaken(d, ENEMIES.brute.damage, 4), 9);
    });
  });

  describe('the auto medkit', () => {
    it('heals the level’s share of max HP at once when a hit leaves a survivor under 40%', () => {
      for (let lv = 1; lv <= 3; lv++) {
        const s = picked(alone(), ID, lv);
        const a = s.defenders[0]!;
        setHp(s, CARD.vests.below, 1);
        const before = a.hp;
        const hit = ENEMIES.shambler.damage;
        const t = struck(s);
        const got = t.defenders[0]!.hp;
        // The hit (at least half of 5) and the heal land in the same step.
        expect(got, `Lv ${lv}`).toBeGreaterThan(before);
        const lost = Math.max(hit * ARMOUR_FLOOR, hit - CARD.vests.armour[lv - 1]!);
        expect(got, `Lv ${lv}`).toBeCloseTo(before - lost + CARD.vests.heal[lv - 1]! * a.maxHp, 6);
        expect(t.medkitUsed).toEqual([a.id]);
      }
    });

    it('does not fire at or above 40% after the hit', () => {
      const s = picked(alone(), ID, 1);
      setHp(s, CARD.vests.below, 10);
      const before = s.defenders[0]!.hp;
      const t = struck(s);
      expect(t.defenders[0]!.hp).toBeLessThan(before);
      expect(t.defenders[0]!.hp).toBeGreaterThanOrEqual(t.defenders[0]!.maxHp * CARD.vests.below);
      expect(t.medkitUsed ?? []).toEqual([]);
    });

    it('heals the share on top of the HP left after the hit', () => {
      const s = picked(alone(), ID, 3);
      const a = s.defenders[0]!;
      a.maxHp = 100;
      a.hp = 41;
      // 41 − 2.5 = 38.5 (under 40): +50 reaches 88.5. The clamp to max HP in `medkit` can't bite at
      // these numbers (the 40% line plus the biggest heal, 50%, stays under 100%); it only matters
      // if a later balance pass raises a heal or the 40% line.
      const t = struck(s);
      expect(t.defenders[0]!.hp).toBeLessThanOrEqual(100);
      expect(t.defenders[0]!.hp).toBeCloseTo(41 - 2.5 + 50, 6);
    });

    it('fires when a Poison tick, not a hit, takes a survivor under 40%', () => {
      let s = picked(alone(), ID, 2);
      const a = s.defenders[0]!;
      s.enemies = [];
      // A boss's poison pool under them for the whole test.
      s.pools = [{ x: a.x, y: a.y, at: 0, until: 999 }];
      a.hp = a.maxHp * CARD.vests.below + 0.01;
      s = tick(s, STEP);
      expect(s.defenders[0]!.hp).toBeCloseTo(
        a.maxHp * CARD.vests.below +
          0.01 -
          BOSS_SKILL.poison.rate * a.maxHp * STEP +
          CARD.vests.heal[1]! * a.maxHp,
        6,
      );
      expect(s.medkitUsed).toEqual([a.id]);
      // Once: later ticks only hurt.
      const after = s.defenders[0]!.hp;
      s = tick(s, STEP);
      expect(s.defenders[0]!.hp).toBeLessThan(after);
      expect(s.medkitUsed).toHaveLength(1);
    });

    it('fires once per survivor per fight', () => {
      let s = picked(alone(), ID, 2);
      setHp(s, CARD.vests.below, 1);
      s = struck(s);
      expect(s.medkitUsed).toHaveLength(1);
      const healed = s.defenders[0]!.hp;
      expect(healed).toBeGreaterThan(s.defenders[0]!.maxHp * CARD.vests.below);
      // Down under 40% again: the next hit just hurts.
      setHp(s, CARD.vests.below, 1);
      const before = s.defenders[0]!.hp;
      s = struck(s);
      expect(s.defenders[0]!.hp).toBeLessThan(before);
      expect(s.medkitUsed).toHaveLength(1);
    });

    it('uses the level held when it fires', () => {
      let s = picked(alone(), ID, 1);
      s = picked(s, ID, 1);
      setHp(s, CARD.vests.below, 1);
      const before = s.defenders[0]!.hp;
      const maxHp = s.defenders[0]!.maxHp;
      s = struck(s);
      const lost = Math.max(ENEMIES.shambler.damage * ARMOUR_FLOOR, ENEMIES.shambler.damage - 4);
      expect(s.defenders[0]!.hp).toBeCloseTo(before - lost + CARD.vests.heal[1]! * maxHp, 6);
    });

    it('heals each survivor on the line once, the one hit', () => {
      let s = picked(newHorde(1, setup()), ID, 1);
      s.toSpawn = 0;
      const second = structuredClone(s.defenders[0]!);
      Object.assign(second, {
        id: 'second',
        postId: 1,
        x: s.defenders[0]!.x,
        y: s.defenders[0]!.y + 90,
      });
      s.defenders.push(second);
      setHp(s, 0.3, 0, 0);
      setHp(s, 0.3, 0, 1);
      s = struck(s, 0);
      expect(s.medkitUsed).toEqual([s.defenders[0]!.id]);
      const other = s.defenders[1]!;
      expect(other.hp).toBeCloseTo(other.maxHp * 0.3, 9);
      // Their own is still to come.
      s = struck(s, 1);
      expect(s.medkitUsed).toEqual([s.defenders[0]!.id, 'second']);
      expect(s.defenders[1]!.hp).toBeGreaterThan(other.maxHp * 0.3);
    });

    it('a survivor already under 40% when the card is picked uses it on their next hit under 40%', () => {
      let s = alone();
      setHp(s, 0.3);
      const low = s.defenders[0]!.hp;
      s = picked(s, ID, 1);
      // No hit, no medkit.
      s = tick(s, 1);
      expect(s.defenders[0]!.hp).toBe(low);
      expect(s.medkitUsed ?? []).toEqual([]);
      s = struck(s);
      expect(s.medkitUsed).toHaveLength(1);
      expect(s.defenders[0]!.hp).toBeGreaterThan(low);
    });

    it('a downed survivor (0 HP) gets none', () => {
      const s = picked(alone(), ID, 3);
      s.defenders[0]!.hp = 1;
      const t = struck(s);
      // Downed: off the line, injured, and no medkit used.
      expect(t.defenders).toHaveLength(0);
      expect(t.injured).toHaveLength(1);
      expect(t.injured[0]!.defender.id).toBe(s.defenders[0]!.id);
      expect(t.medkitUsed ?? []).toEqual([]);
    });

    it('a survivor swapped in (ID-148) has a medkit of their own', () => {
      const person = (no: number): RosterDefender => ({ ...recruit(no), job: 'police' });
      const g0 = newGame('horde');
      const squad = [1, 2, 3, 4, 5, 6].map(person);
      const game: GameState = {
        ...g0,
        hordeNumber: 3,
        roster: squad,
        reserve: [person(7)],
        camp: { ...g0.camp, recruits: 7 },
      };
      let h = picked(startSquadHorde(game, 1, 1_700_000_000_000), ID, 1);
      h.toSpawn = 0;
      const first = h.defenders.find((d) => d.id === 'recruit-2')!;
      first.hp = first.maxHp * CARD.vests.below + 1;
      h = struck(h, h.defenders.indexOf(first));
      expect(h.medkitUsed).toEqual(['recruit-2']);
      // Pulled back under the swap line on a later step: the bench survivor runs in at full HP.
      const out = h.defenders.find((d) => d.id === 'recruit-2')!;
      out.hp = out.maxHp * (MID_SWAP.below - 0.05);
      h = tick(h, STEP);
      const sub = h.defenders.find((d) => d.id === 'recruit-7')!;
      expect(sub).toBeDefined();
      expect(h.medkitUsed).not.toContain('recruit-7');
      // Their own medkit: hurt to just over 40% and hit where they stand.
      sub.hp = sub.maxHp * CARD.vests.below + 1;
      sub.walking = false;
      delete sub.running;
      h = struck(h, h.defenders.indexOf(sub));
      expect(h.medkitUsed).toEqual(['recruit-2', 'recruit-7']);
      expect(h.defenders.find((d) => d.id === 'recruit-7')!.hp).toBeGreaterThan(
        sub.maxHp * CARD.vests.below,
      );
    });
  });

  it('no regen without the card: a hurt squad stays as it is', () => {
    let s = alone();
    s.defenders[0]!.hp = 40;
    s = tick(s, 5);
    expect(s.defenders[0]!.hp).toBe(40);
  });
});
