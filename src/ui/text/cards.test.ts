// The upgrade cards in words (ID-269): each card's effect at a level, what a pick would give,
// replace warnings and synergy lines, pinned to the text core gave before it moved.
import { describe, expect, it } from 'vitest';
import {
  AMMO_CARDS,
  chooseCard,
  repairGain,
  synergyOf,
  THROWABLE_CARDS,
  UPGRADE_IDS,
  UPGRADES,
  type Synergy,
} from '../../core/cards.ts';
import { CARD } from '../../core/data.ts';
import { type TechId } from '../../core/techdata.ts';
import { newHorde } from '../../core/horde.ts';
import type { HordeState, UpgradeId } from '../../core/hordetypes.ts';
import { noSpawns, setup } from '../../core/testing.ts';
import { CARD_NAME, CARD_TEXT, cardPitch, effectAt, SYNERGY_TEXT, synergyText } from './cards.ts';

/** Horde 1 with nothing left to spawn; defender a never fires. */
function quiet(): HordeState {
  const s = newHorde(1, setup());
  noSpawns(s);
  s.defenders[0]!.nextShotAt = 1e9;
  return s;
}
/** `s` with card `id` picked from an offer (as the player would), `times` times. */
function picked(s: HordeState, id: UpgradeId, times = 1): HordeState {
  let t = s;
  for (let i = 0; i < times; i++) {
    t = { ...t, offer: [{ kind: 'upgrade', id }] };
    t = chooseCard(t, 0);
    t.offer = null;
  }
  return t;
}
/** `s` with card `id` held at `level`. */
const at = (id: UpgradeId, level: number, s = quiet()): HordeState => picked(s, id, level);
const EPIC = UPGRADE_IDS.filter((id) => UPGRADES[id].rarity === 'epic');

describe('Research Center in the card words (ID-263)', () => {
  const HL: TechId[] = ['hand-loads'];
  const quietWith = (tech: readonly TechId[]): HordeState => {
    const s = newHorde(1, { ...setup(), ...(tech.length > 0 ? { tech } : {}) });
    noSpawns(s);
    s.defenders[0]!.nextShotAt = 1e9;
    return s;
  };

  it('Hand-loads no longer changes the five ammo cards’ numbers (ID-284)', () => {
    expect(effectAt('incendiary-rounds', 3, HL)!.value).toBe('9%');
    expect(effectAt('piercing-rounds', 3, HL)!.value).toBe('75%');
    expect(effectAt('scavenged-ammo', 3, HL)!.value).toBe('40%');
    expect(effectAt('shock-rounds', 3, HL)!.value).toBe('0.4 s');
    expect(cardPitch(quietWith(HL), 'hollow-points').text).toBe('+38% damage, +25% reload time');
  });

  it('a card’s Mk shows in its numbers (ID-284), the highest counting', () => {
    const II: TechId[] = ['incendiary-rounds', 'incendiary-rounds-mk2'];
    const III: TechId[] = [...II, 'incendiary-rounds-mk3'];
    expect(effectAt('incendiary-rounds', 1, II)!.value).toBe('3.45%');
    expect(effectAt('incendiary-rounds', 3, III)!.value).toBe('11.7%');
    expect(effectAt('shock-rounds', 2, ['shock-rounds', 'shock-rounds-mk2'])!.value).toBe(
      '0.345 s',
    );
    const MK3: TechId[] = ['shock-rounds', 'shock-rounds-mk2', 'shock-rounds-mk3'];
    // Chain lightning (ID-294) is named at Mk III only.
    const chain = effectAt('shock-rounds', 1, MK3)!;
    expect(chain.post).toContain('chain lightning');
    expect(`${chain.pre}${chain.value}${chain.post}`).toContain('2-jump chain lightning');
    expect(effectAt('shock-rounds', 1, ['shock-rounds', 'shock-rounds-mk2'])!.post).not.toContain(
      'chain',
    );
    expect(effectAt('shock-rounds', 1)!.post).not.toContain('chain');
    // Ignite and explode (ID-295) is named at Mk III only.
    const ign = effectAt('incendiary-rounds', 1, [
      'incendiary-rounds',
      'incendiary-rounds-mk2',
      'incendiary-rounds-mk3',
    ])!;
    expect(ign.post.toLowerCase()).toContain('ignite and explode');
    expect(ign.post).toContain('10% ignite and explode');
    expect(
      effectAt('incendiary-rounds', 1, ['incendiary-rounds', 'incendiary-rounds-mk2'])!.post,
    ).not.toContain('explode');
    expect(effectAt('incendiary-rounds', 1)!.post).not.toContain('explode');
    // Piercing Rounds (ID-296): the chance takes the Mk's factor; the bleed is named at Mk III only.
    const P2: TechId[] = ['piercing-rounds-mk2'];
    const P3: TechId[] = [...P2, 'piercing-rounds-mk3'];
    expect(effectAt('piercing-rounds', 3)!.value).toBe('75%');
    expect(effectAt('piercing-rounds', 1, P2)!.value).toBe('27.5%');
    expect(effectAt('piercing-rounds', 3, P2)!.value).toBe('82.5%');
    expect(effectAt('piercing-rounds', 3, P3)!.value).toBe('90%');
    expect(effectAt('piercing-rounds', 3, P3)!.post).toBe(' of the time; stacking bleed');
    expect(effectAt('piercing-rounds', 3, P2)!.post).not.toContain('bleed');
    expect(effectAt('piercing-rounds', 3)!.post).not.toContain('bleed');
    const fl = effectAt('flashbang', 3, ['flashbang', 'flashbang-mk2', 'flashbang-mk3'])!;
    expect(fl.value).toBe('6 s');
    expect(fl.pre).toContain('within 110 px');
    expect(effectAt('molotov', 3, ['molotov', 'molotov-mk2', 'molotov-mk3'])!.value).toBe('9 s');
    expect(
      cardPitch(quietWith(['frag-grenades', 'frag-grenades-mk2']), 'frag-grenades').text,
    ).toContain('28.75%');
  });
});

describe('card names and texts (ID-269)', () => {
  it('names the cards as before', () => {
    expect(CARD_NAME['vests-medkits']).toBe('Vests & Medkits');
    expect(CARD_NAME['aim-for-the-head']).toBe('Aim for the Head');
    expect(CARD_NAME['hollow-point-rounds']).toBe('Hollow Points');
    expect(CARD_NAME['hollow-points']).toBe('Heavy Rounds');
    expect(CARD_NAME.bulwark).toBe('Bulwark');
    expect(CARD_NAME['scavenged-ammo']).toBe('Scavenged Ammo');
    expect(CARD_NAME['oil-bomb']).toBe('Oil Bomb');
    expect(CARD_TEXT['hollow-points']).toBe('+38% damage, +25% reload time');
  });

  it('every synergy has its line', () => {
    const lines: Record<Synergy, string> = {
      'ricochet-pierce': 'Piercing: bounces pierce',
      'pierce-ricochet': 'Ricochet: bounces pierce',
      'oil-both': 'Incendiary, Molotov: light it',
      'oil-incendiary': 'Incendiary: hits light it',
      'incendiary-oil': 'Oil Bomb: hits light it',
      'oil-molotov': 'Molotov: fire lights it',
      'molotov-oil': 'Oil Bomb: fire lights it',
    };
    expect(SYNERGY_TEXT).toEqual(lines);
    expect(synergyText(quiet(), 'oil-bomb')).toBeNull();
    expect(synergyText(picked(quiet(), 'incendiary-rounds'), 'oil-bomb')).toBe(
      'Incendiary: hits light it',
    );
    expect(synergyOf(picked(quiet(), 'incendiary-rounds'), 'oil-bomb')).toBe('oil-incendiary');
  });

  it('Repair Crew shows what it restores: the wall, the survivors, or both', () => {
    const s = quiet();
    const segs = s.layers[0]!.segments;
    const max = segs[0]!.maxHp;
    segs[0]!.hp = max - 20;
    segs[1]!.hp = 0;
    expect(repairGain(s).segments).toBe(2);
    expect(cardPitch(s, 'repair-crew').text).toBe(`Wall +${Math.round(20 + 0.4 * max)} HP`);
    expect(cardPitch(s, 'repair-crew')).toMatchObject({
      tag: 'Repeatable',
      effect: {
        pre: 'Wall +',
        to: `${Math.round(20 + 0.4 * max)} HP`,
        post: '',
      },
    });
    // A hurt survivor adds the heal.
    s.defenders[0]!.hp = s.defenders[0]!.maxHp / 2;
    expect(cardPitch(s, 'repair-crew').text).toBe(
      `Wall +${Math.round(20 + 0.4 * max)} HP, survivors +${Math.round(repairGain(s).heal)} HP`,
    );
    // A whole wall with a hurt survivor: the heal alone.
    for (const g of segs) g.hp = g.maxHp;
    const heal = Math.round(repairGain(s).heal);
    expect(cardPitch(s, 'repair-crew')).toMatchObject({
      text: `Survivors +${heal} HP`,
      effect: { pre: 'Survivors +', to: `${heal} HP`, post: '' },
    });
    // With Horde 20's boss beaten the pitch still names only the restore (ID-324): the
    // Field Repairs charge the pick also gives is the skill's own story, told by its
    // button — the Cards index line words this card the same way.
    const unlocked = { ...s, research: [...s.research, 'field-repairs' as const] };
    expect(cardPitch(unlocked, 'repair-crew').text).toBe(`Survivors +${heal} HP`);
    expect(cardPitch(unlocked, 'repair-crew').effect!.post).toBe('');
    for (const g of s.layers[0]!.segments) g.hp = 0;
    const both = cardPitch(unlocked, 'repair-crew').text;
    expect(both).toMatch(/^Wall \+\d+ HP, survivors \+\d+ HP$/);
    expect(both.length).toBeLessThanOrEqual(48);
    expect(both).not.toContain('Field Repairs');
    expect(cardPitch(s, 'repair-crew').text).not.toContain('Field Repairs');
  });

  it('warns what a pick replaces: a unique card has no level to lose', () => {
    // Frag Grenades held (unique): no level, no "levels are lost".
    expect(cardPitch(at('frag-grenades', 1), 'molotov').replace).toEqual({
      warning: 'Replaces Frag Grenades',
      swap: 'Frag Grenades → Molotov Lv 1',
    });
    expect(cardPitch(at('frag-grenades', 1), 'flashbang').replace).toEqual({
      warning: 'Replaces Frag Grenades',
      swap: 'Frag Grenades → Flashbang Lv 1',
    });
    // A levelled card held: its level, and that its levels are lost.
    expect(cardPitch(at('molotov', 2), 'flashbang').replace).toEqual({
      warning: 'Replaces Molotov (levels lost)',
      swap: 'Molotov Lv 2 → Flashbang Lv 1',
    });
    expect(cardPitch(at('flashbang', 3), 'molotov').replace!.warning).toBe(
      'Replaces Flashbang (levels lost)',
    );
    // To a unique card: it starts with no level.
    expect(cardPitch(at('molotov', 2), 'frag-grenades').replace).toEqual({
      warning: 'Replaces Molotov (levels lost)',
      swap: 'Molotov Lv 2 → Frag Grenades',
    });
    // Nothing held, or the card itself held: nothing replaced.
    expect(cardPitch(quiet(), 'molotov').replace).toBeUndefined();
    expect(cardPitch(at('molotov', 1), 'molotov').replace).toBeUndefined();
    // Another slot's card is not what it replaces.
    expect(cardPitch(at('shock-rounds', 1), 'molotov').replace).toBeUndefined();
  });

  it('Oil Bomb is Unique', () => {
    expect(cardPitch(quiet(), 'oil-bomb').tag).toBe('Unique');
  });

  it('card texts show the exact numbers', () => {
    expect(effectAt('bulwark', 1)).toEqual({
      pre: 'Wall HP ',
      value: '+15%',
      post: ', outer wall −10%, squad −5% till a breach',
    });
    expect(effectAt('bulwark', 2)!.post).toContain('−20%, squad −10%');
    expect(effectAt('bulwark', 3)).toMatchObject({ value: '+45%' });
    expect(effectAt('bulwark', 3)!.post).toContain('−30%, squad −15%');
    expect(effectAt('scavenged-ammo', 1)!.value).toBe('20%');
    expect(effectAt('scavenged-ammo', 3)!.value).toBe('40%');
    const lv2 = cardPitch(picked(quiet(), 'bulwark'), 'bulwark');
    expect(lv2.tag).toBe('Lv 1 → 2');
    expect(lv2.effect).toMatchObject({ from: '+15%', to: '+30%' });
    // The epic card names its gain and its cost (ID-137), with the numbers.
    const oil = CARD_TEXT['oil-bomb'];
    for (const part of ['20 s', '60%', 'fire', '20%']) {
      expect(oil).toContain(part);
    }
  });

  it('card texts show the exact number at each level', () => {
    expect([1, 2, 3].map((n) => effectAt('vests-medkits', n)!.value)).toEqual([
      '−2 HP',
      '−4 HP',
      '−6 HP',
    ]);
    expect([1, 2, 3].map((n) => effectAt('vests-medkits', n)!.post)).toEqual([
      '; heal 30% once under 40% HP',
      '; heal 40% once under 40% HP',
      '; heal 50% once under 40% HP',
    ]);
    expect(effectAt('vests-medkits', 1)).toEqual({
      pre: 'Survivor hits ',
      value: '−2 HP',
      post: '; heal 30% once under 40% HP',
    });
    const s = picked(newHorde(1, setup()), 'vests-medkits', 1);
    expect(cardPitch(s, 'vests-medkits')).toMatchObject({
      tag: 'Lv 1 → 2',
      effect: { from: '−2 HP', to: '−4 HP' },
    });
  });

  it('card texts show the exact number at each level', () => {
    expect([1, 2, 3].map((n) => effectAt('aim-for-the-head', n)!.value)).toEqual([
      '+5%',
      '+10%',
      '+15%',
    ]);
    expect(effectAt('aim-for-the-head', 1)).toEqual({
      pre: 'Squad crit chance ',
      value: '+5%',
      post: '',
    });
    expect([1, 2, 3].map((n) => effectAt('hollow-point-rounds', n)!.value)).toEqual([
      '+25%',
      '+50%',
      '+75%',
    ]);
    expect(effectAt('hollow-point-rounds', 1)).toEqual({
      pre: 'Squad crit damage ',
      value: '+25%',
      post: ', added to the ×2',
    });
    const s = picked(newHorde(1, setup()), 'hollow-point-rounds', 1);
    expect(cardPitch(s, 'hollow-point-rounds')).toMatchObject({
      tag: 'Lv 1 → 2',
      effect: { from: '+25%', to: '+50%' },
    });
  });

  it('each card’s text names its gain and then its cost, with the numbers', () => {
    expect(CARD_TEXT['concussion-rounds']).toBe(
      'Knockback 100 px; +30% damage taken 1 s; −10% fire rate',
    );
    // Short enough for the one-size card (ID-195, ID-310).
    expect(CARD_TEXT['frag-grenades']).toBe(
      'Hits the biggest group: 25% Shambler HP; thrower waits 1.5 s',
    );
    expect(CARD_TEXT['repair-crew']).toBe('Wall +40%, survivors +25% HP');
    expect(CARD_TEXT['hollow-points']).toBe('+38% damage, +25% reload time');
    // ID-132: its gain and what lights it; ID-310 left the flight and burn-out to play.
    expect(CARD_TEXT['oil-bomb']).toBe(
      'Slick every 20 s: 60% slower; fire lights it (20% Shambler HP/s)',
    );
  });

  it('no two epic cards share a cost', () => {
    // The cost is the text after the gain: after "; " or, for Heavy Rounds, ", ".
    const costs = EPIC.map((id) => {
      const text = CARD_TEXT[id];
      return text.includes('; ') ? text.split('; ')[1]! : text.split(', ')[1]!;
    });
    expect(costs.every((c) => c.length > 0)).toBe(true);
    expect(new Set(costs).size).toBe(EPIC.length);
    // The two fire-rate costs differ in size and in how long they last.
    expect(CARD.concussion.fireRate).not.toBe(CARD.repairCrew.fireRate);
  });
});

describe('the offer spells out each pick (ID-097)', () => {
  it('a card not held shows "New" and its level 1 effect', () => {
    expect(cardPitch(quiet(), 'barbed-wire')).toMatchObject({
      tag: 'New',
      effect: { from: null, to: '20%', pre: 'Wire slows ' },
    });
  });

  it('a card held shows its level step and the effect before and after', () => {
    expect(cardPitch(at('barbed-wire', 1), 'barbed-wire')).toMatchObject({
      tag: 'Lv 1 → 2',
      tagSpoken: 'Level 1 to 2',
      effect: { from: '20%', to: '30%' },
    });
    expect(cardPitch(at('barbed-wire', 2), 'barbed-wire')).toMatchObject({
      tag: 'Lv 2 → Max',
      tagSpoken: 'Level 2 to max',
      effect: { from: '30%', to: '45%' },
    });
    expect(cardPitch(at('extended-mags', 1), 'extended-mags').effect).toMatchObject({
      from: '×1.33',
      to: '×1.67',
    });
  });

  it('an epic shows "Unique"; a repeatable card its stack and totals', () => {
    expect(cardPitch(quiet(), 'concussion-rounds').tag).toBe('Unique');
    expect(cardPitch(quiet(), 'frag-grenades').tag).toBe('Unique');
    expect(cardPitch(quiet(), 'sharpshooter')).toMatchObject({
      tag: 'New',
      effect: { from: null, to: '+10%', post: ' damage' },
    });
    expect(cardPitch(picked(quiet(), 'sharpshooter', 3), 'sharpshooter')).toMatchObject({
      tag: '×3 → ×4',
      effect: { from: '+30%', to: '+40%', post: ' damage' },
    });
  });

  it('Toxin Rounds (ID-285): its name, the poison and burst numbers at each level and Mk', () => {
    expect(CARD_NAME['toxin-rounds']).toBe('Toxin Rounds');
    expect(CARD_TEXT['toxin-rounds']).toContain('4 s');
    const lv1 = effectAt('toxin-rounds', 1, [])!;
    expect(lv1.value).toBe('2%');
    expect(lv1.post).toContain(' Shambler HP/s, 4 s');
    expect(lv1.post).toContain('burst for 15%');
    expect(effectAt('toxin-rounds', 2, [])!.value).toBe('3%');
    expect(effectAt('toxin-rounds', 3, [])!.value).toBe('4%');
    const II: TechId[] = ['toxin-rounds', 'toxin-rounds-mk2'];
    const III: TechId[] = [...II, 'toxin-rounds-mk3'];
    expect(effectAt('toxin-rounds', 1, II)!.value).toBe('2.3%');
    expect(effectAt('toxin-rounds', 1, II)!.post).toContain('burst for 17.25%');
    expect(effectAt('toxin-rounds', 3, III)!.value).toBe('5.2%');
    expect(effectAt('toxin-rounds', 3, III)!.post).toContain('burst for 19.5%');
    expect(cardPitch(at('incendiary-rounds', 2), 'toxin-rounds').replace).toEqual({
      warning: 'Replaces Incendiary (levels lost)',
      swap: 'Incendiary Rounds Lv 2 → Toxin Rounds Lv 1',
    });
  });

  it('Toxin Canister (ID-286): its name, words at each level and Mk, and the swap warning', () => {
    expect(CARD_NAME['toxin-canister']).toBe('Toxin Canister');
    const text = CARD_TEXT['toxin-canister'];
    for (const part of ['Cloud', '8 s', '4%', 'fire pops it', '−10%']) {
      expect(text, part).toContain(part);
    }
    // A held Molotov never pairs with it (one throwable slot), so the player text leaves it out.
    expect(text).not.toContain('Molotov');
    const lv1 = effectAt('toxin-canister', 1, [])!;
    expect(lv1.value).toBe('8 s');
    expect(lv1.pre).toBe('Cloud: 4% Shambler HP/s, ');
    expect(lv1.post).toBe('; fire pops it; guns −10% in it');
    expect(effectAt('toxin-canister', 2, [])!.value).toBe('10 s');
    expect(effectAt('toxin-canister', 3, [])!.value).toBe('12 s');
    const II: TechId[] = ['toxin-canister', 'toxin-canister-mk2'];
    const III: TechId[] = [...II, 'toxin-canister-mk3'];
    expect(effectAt('toxin-canister', 1, II)!.value).toBe('8 s');
    expect(effectAt('toxin-canister', 1, II)!.pre).toContain('4.6% Shambler');
    expect(effectAt('toxin-canister', 3, III)!.value).toBe('14 s');
    expect(effectAt('toxin-canister', 3, III)!.pre).toContain('5.2% Shambler');
    expect(cardPitch(at('molotov', 2), 'toxin-canister').replace).toEqual({
      warning: 'Replaces Molotov (levels lost)',
      swap: 'Molotov Lv 2 → Toxin Canister Lv 1',
    });
  });

  it('names an ammo card by its first word in the warning, a throwable in full (ID-310)', () => {
    const cases: [UpgradeId, UpgradeId, string][] = [
      ['incendiary-rounds', 'shock-rounds', 'Replaces Incendiary (levels lost)'],
      ['shock-rounds', 'toxin-rounds', 'Replaces Shock (levels lost)'],
      ['toxin-rounds', 'incendiary-rounds', 'Replaces Toxin (levels lost)'],
      ['flashbang', 'toxin-canister', 'Replaces Flashbang (levels lost)'],
      ['toxin-canister', 'molotov', 'Replaces Toxin Canister (levels lost)'],
    ];
    for (const [held, pick, warning] of cases)
      expect(cardPitch(at(held, 2), pick).replace!.warning, pick).toBe(warning);
  });

  it('the other ammo card warns what it replaces, with what you’d hold before and after', () => {
    const p = cardPitch(at('incendiary-rounds', 2), 'shock-rounds');
    expect(p.tag).toBe('New');
    expect(p.replace).toEqual({
      warning: 'Replaces Incendiary (levels lost)',
      swap: 'Incendiary Rounds Lv 2 → Shock Rounds Lv 1',
    });
    expect(cardPitch(at('incendiary-rounds', 3), 'shock-rounds').replace!.warning).toBe(
      'Replaces Incendiary (levels lost)',
    );
    expect(cardPitch(quiet(), 'shock-rounds').replace).toBeUndefined();
  });
});

describe('a card states its number as the data has it (ID-125)', () => {
  it('Rapid Fire reads +7.5% a pick, not rounded to +8%', () => {
    expect(CARD.step.fireRate).toBe(0.075);
    expect(effectAt('rapid-fire', 1)).toEqual({ pre: '', value: '+7.5%', post: ' fire rate' });
    expect(effectAt('rapid-fire', 2)!.value).toBe('+15%');
    expect(effectAt('sharpshooter', 1)!.value).toBe('+10%');
  });
});

describe('Flashbang and Molotov name the effect and the cost (ID-139; the count is on the held chip, ID-310)', () => {
  it('every level names the effect and the cost', () => {
    for (const n of [1, 2, 3]) {
      const f = effectAt('flashbang', n)!;
      expect(f.pre).toBe(`Stuns within ${CARD.flashbang.radius} px for `);
      expect(f.value).toBe(`${CARD.flashbang.seconds[n - 1]} s`);
      expect(f.post).toBe('; squad range −15% while held');
      const m = effectAt('molotov', n)!;
      expect(m.pre).toBe('Fire, ');
      expect(m.value).toBe(`${CARD.molotov.seconds[n - 1]} s`);
      expect(m.post).toContain('enemies 30% faster in it');
    }
  });
});

describe('replace warnings (ID-161)', () => {
  it('every pick that drops a held card says so, whichever card is Unique', () => {
    let drops = 0;
    for (const held of UPGRADE_IDS) {
      for (const id of UPGRADE_IDS) {
        if (id === held) continue;
        const s = at(held, 1);
        const warning = cardPitch(s, id).replace?.warning;
        const dropped = !picked(s, id).taken.includes(held);
        expect(warning !== undefined, `${id} over ${held}`).toBe(dropped);
        if (dropped)
          expect(warning).toMatch(/^Replaces [A-Z][a-z]+( [A-Z][a-z]+)?( \(levels lost\))?$/);
        if (dropped) drops++;
      }
    }
    // Each card of a slot drops each other card of that slot, and nothing else drops.
    const pairs = (n: number): number => n * (n - 1);
    expect(drops).toBe(pairs(AMMO_CARDS.length) + pairs(THROWABLE_CARDS.length));
    expect(drops).toBeGreaterThan(0);
    // As reported: Frag Grenades leaves Concussion Rounds held, so it warns of nothing.
    const s = picked(at('concussion-rounds', 1), 'frag-grenades');
    expect(s.taken).toEqual(expect.arrayContaining(['concussion-rounds', 'frag-grenades']));
    expect(cardPitch(at('concussion-rounds', 1), 'frag-grenades').replace).toBeUndefined();
  });
});

describe('offer-card effect length (ID-355)', () => {
  // CI's Linux fonts make e2e/offer-size fail on iPad past about 48 characters of effect text.
  const MAX = 48;
  const line = (id: UpgradeId, picks: number): string => {
    const s = newHorde(1, setup());
    if (picks > 0) {
      s.taken = [id];
      s.cardLevels = { [id]: picks };
    }
    const p = cardPitch(s, id);
    const e = p.effect;
    if (e === null) return p.text;
    return `${e.pre}${e.from === null ? '' : `${e.from} → `}${e.to}${e.post}`;
  };

  it('Speed Loaders fits at every level, new or upgrading', () => {
    for (const held of [0, 1, 2, 3])
      expect(line('speed-loaders', held).length).toBeLessThanOrEqual(MAX);
    expect(line('speed-loaders', 1)).toBe('Reload/throw −10% → −20%, 1st shot +35% dmg');
  });

  it('the four mode cards fit, new or held (ID-356)', () => {
    for (const id of ['momentum', 'gas-masks', 'breaching-rounds', 'adrenaline-rush'] as const)
      for (const held of [0, 1])
        expect(line(id, held).length, `${id} ${held}`).toBeLessThanOrEqual(MAX);
  });

  it('Long Sight fits at every stack up to 100 picks', () => {
    for (let n = 0; n <= 100; n++) expect(line('long-sight', n).length).toBeLessThanOrEqual(MAX);
  });
});
