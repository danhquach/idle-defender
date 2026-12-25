import { describe, expect, it } from 'vitest';
import { newGame } from '../core/game.ts';
import { newHorde } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { enemy, horror, setup } from '../core/testing.ts';
import { bossBars, bossCue, FIRE_TAG, SCORCH_TAG } from './hudcues.ts';
import { bossFates, bossName, defenderLabel } from './hudbase.ts';
import { fallingText, skillButtons } from './hudstatus.ts';
import { loadoutFrom } from '../core/loadout.ts';
import { cardText } from './hudcards.ts';

const horde = (): HordeState => newHorde(1, setup());

describe('hud', () => {
  it('one boss bar per boss on the field, in order, naming skills and the wind-up (ID-099)', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 20, harder: true });
    const [a, b] = s.bosses;
    const second = horror(s, b!.skills, { hp: 500, maxHp: 4000 }, { boss: 1, nextAt: 100 });
    const first = horror(s, a!.skills, { hp: 4000, maxHp: 4000 }, { boss: 0, nextAt: 1 });
    a!.id = first.id;
    b!.id = second.id;
    expect(bossBars(s).map((x) => x.label)).toEqual([
      'Mutated Horror (Slab Throw, Roar, Toxic Bomb) · Slab Throw! · 4,000/4,000',
      'Mutated Horror (Charge, Armour Plates) · 500/4,000',
    ]);
    expect(bossName({ kind: 'swollen', skills: ['plates'], elite: true })).toBe(
      'Elite Swollen (Armour Plates)',
    );
    s.enemies = s.enemies.filter((e) => e.id !== second.id);
    expect(bossFates(s)).toEqual([
      { name: 'Mutated Horror (Slab Throw, Roar, Toxic Bomb)', dead: false },
      { name: 'Mutated Horror (Charge, Armour Plates)', dead: true },
    ]);
  });

  it('names a Hell skill first, so a phone’s cut-short name never loses the new one (ID-222)', () => {
    expect(
      bossName({ kind: 'horror', skills: ['brood', 'roar', 'regen', 'poison'], elite: false }),
    ).toBe('Mutated Horror (Poison, Brood, Roar, Regen)');
    expect(
      bossName({ kind: 'horror', skills: ['slab', 'plates', 'charge', 'enrage'], elite: false }),
    ).toBe('Mutated Horror (Enrage, Slab Throw, Armour Plates, Charge)');
    expect(
      bossName({ kind: 'horror', skills: ['roar', 'brood', 'regen', 'shield'], elite: false }),
    ).toBe('Mutated Horror (Shield, Roar, Brood, Regen)');
    // Every boss of a horde without one reads as before.
    expect(bossName({ kind: 'horror', skills: ['brood', 'roar'], elite: false })).toBe(
      'Mutated Horror (Brood, Roar)',
    );
  });

  it('a boss bar names a Hell skill through its wind-up and its effect (ID-222)', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 10, harder: true });
    s.toSpawn = 0;
    const e = horror(s, ['regen', 'enrage'], {}, { nextAt: 100 });
    s.bosses[0]!.id = e.id;
    expect(bossCue(s, e)).toBeNull();
    e.horror!.next.enrage = 1.5;
    expect(bossBars({ ...s, time: 1 })[0]).toMatchObject({ cue: 'Enrage!', winding: true });
    delete e.horror!.next.enrage;
    e.horror!.fired.enrage = 0;
    expect(bossCue({ time: 1.9 }, e)).toBe('enrage');
    expect(bossCue({ time: 2 }, e)).toBeNull();
    const poison = horror(s, 'poison', {}, { nextAt: 100 });
    poison.horror!.fired.poison = 0;
    expect(bossCue({ time: 6.5 }, poison)).toBe('poison');
    expect(bossCue({ time: 7 }, poison)).toBeNull();
  });

  it('a boss bar keeps naming a skill through its effect, not just the wind-up (ID-099)', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 10, harder: true });
    s.toSpawn = 0;
    const e = horror(s, ['brood', 'roar'], {}, { nextAt: 100 });
    s.bosses[0]!.id = e.id;
    expect(bossCue(s, e)).toBeNull();
    e.horror!.fired.roar = 0;
    expect(bossCue({ time: 3.9 }, e)).toBe('roar');
    expect(bossCue({ time: 4 }, e)).toBeNull();
    const [bar] = bossBars({ ...s, time: 1 });
    expect(bar).toMatchObject({
      name: 'Mutated Horror (Brood, Roar)',
      cue: 'Roar!',
      winding: false,
      hpText: '1,000/1,000',
    });
    e.horror!.next.brood = 1.5;
    expect(bossBars({ ...s, time: 1 })[0]).toMatchObject({ cue: 'Brood!', winding: true });
  });

  it('shows the boss bar only while a Mutated Horror is on the field (ID-024)', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 10 });
    expect(bossBars(s)).toEqual([]);
    enemy(s, { kind: 'runner' });
    expect(bossBars(s)).toEqual([]);
    const e = enemy(s, { kind: 'horror', hp: 1234.4, maxHp: 2000 });
    e.horror = {
      boss: 0,
      skills: ['brood'],
      next: { brood: 100 },
      fired: {},
      chargeUntil: 0,
      charged: false,
      hitAt: 0,
      seenHp: 0,
      broods: 0,
      platesOff: false,
    };
    expect(bossBars(s)).toEqual([
      {
        name: 'Mutated Horror (Brood)',
        nameHead: 'Mutated Horror (Brood)',
        nameTail: '',
        cue: null,
        winding: false,
        fire: false,
        scorch: false,
        hpText: '1,234/2,000',
        label: 'Mutated Horror (Brood) · 1,234/2,000',
        hp: 1234,
        maxHp: 2000,
      },
    ]);
    // Suppressing Fire (ID-235): tagged while under fire, and the label says so.
    e.fireUntil = s.time + 1;
    expect(bossBars(s)[0]).toMatchObject({
      fire: true,
      label: `Mutated Horror (Brood) · ${FIRE_TAG} · 1,234/2,000`,
    });
    // Gone the moment the fire ends, with the ring.
    e.fireUntil = s.time;
    expect(bossBars(s)[0]!.fire).toBe(false);
    // Cauterise (ID-245): tagged while scorched, beside the fire tag; gone when it ends.
    e.scorchUntil = s.time + 3;
    expect(bossBars(s)[0]).toMatchObject({
      scorch: true,
      label: `Mutated Horror (Brood) · ${SCORCH_TAG} · 1,234/2,000`,
    });
    e.fireUntil = s.time + 1;
    expect(bossBars(s)[0]!.label).toBe(
      `Mutated Horror (Brood) · ${FIRE_TAG} · ${SCORCH_TAG} · 1,234/2,000`,
    );
    e.scorchUntil = s.time;
    expect(bossBars(s)[0]!.scorch).toBe(false);
  });

  it('shows the skill button as a dry run, cooling down and armed (ID-019, ID-139)', () => {
    const s = horde();
    expect(
      skillButtons(s, null)
        .map((b) => [b.label, b.cost, b.variant, b.reason])
        .slice(0, 1),
    ).toEqual([['Airstrike', '40', 'locked', 'Research Airstrike first']]);
    s.skills = ['airstrike'];
    s.cash = 50;
    s.time = 0.5;
    const [ready] = skillButtons(s, 'airstrike');
    expect(ready).toEqual({
      skill: 'airstrike',
      label: 'Airstrike',
      cost: '40',
      variant: 'secondary',
      disabled: false,
      reason: 'Click: aim · Hold or press E: Auto',
      armed: true,
      hidden: false,
      key: null,
      cooling: false,
      coolFrac: 0,
    });
    s.cooldowns.airstrike = 12.2;
    expect(skillButtons(s, null)[0]).toMatchObject({
      label: 'Airstrike 12s',
      cost: '',
      variant: 'secondary',
      disabled: true,
      reason: 'Not ready yet',
    });
    // A skill that can't be used never shows as armed.
    expect(skillButtons(s, 'airstrike')[0]!.armed).toBe(false);
    // Researched and ready, short only of cash: unaffordable, not locked (ID-056).
    expect(skillButtons({ ...s, cash: 0, cooldowns: { airstrike: 0 } }, null)[0]).toMatchObject({
      variant: 'unaffordable',
      reason: 'Not enough cash',
    });
  });

  it("names each defender's profession from their weapon", () => {
    expect(newGame().roster.map(defenderLabel)).toEqual([
      'Bob — Gunner',
      'Jack — Ripper',
      'John — Engineer',
    ]);
    // Titles are parked (ID-084): the name alone, whatever weapon they hold now.
    expect(defenderLabel({ name: 'Jack', loadout: loadoutFrom('pistol') })).toBe('Jack — Gunner');
  });

  it('counts down while the camp is falling', () => {
    const s = horde();
    expect(fallingText(s)).toBe('');
    s.fallingFor = 0.2;
    expect(fallingText(s)).toBe('The camp is falling — 10 s');
    s.fallingFor = 9.5;
    expect(fallingText(s)).toBe('The camp is falling — 1 s');
    s.outcome = 'lost';
    expect(fallingText(s)).toBe('');
  });
});

describe('card text (ID-022)', () => {
  it("an upgrade names its rarity and category; a recruit doesn't", () => {
    const s = newHorde(1, setup());
    expect(cardText({ kind: 'upgrade', id: 'frag-grenades' }, s)).toMatchObject({
      title: 'Frag Grenades',
      body: 'Hits the biggest group: 25% Shambler HP; thrower waits 1.5 s',
      kind: 'Epic behaviour',
    });
    expect(cardText({ kind: 'upgrade', id: 'extended-mags' }, s).kind).toBe('Rare stat');
    expect(cardText({ kind: 'upgrade', id: 'sharpshooter' }, s).kind).toBe('Common stat');
    const recruit = cardText({ kind: 'recruit', defender: s.bench[0]! }, s);
    expect(recruit.kind).toBe('Recruit');
    expect(recruit.synergy).toBeUndefined();
  });

  it('shows a synergy line only when the card would turn one on', () => {
    const s = newHorde(1, setup());
    expect(cardText({ kind: 'upgrade', id: 'ricochet' }, s).synergy).toBeUndefined();
    s.taken = ['piercing-rounds'];
    expect(cardText({ kind: 'upgrade', id: 'ricochet' }, s).synergy).toBe(
      'Synergy — Piercing: bounces pierce',
    );
  });
});
