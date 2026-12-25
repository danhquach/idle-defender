// Design §5 and §8 (ID-035): perk levels and the research cards, as a fight takes them.
import { describe, expect, it } from 'vitest';
import { chooseCard, eligible, rerollLock, rerollOffer, secondLookRerolls } from './cards.ts';
import { PERK, TRAPS } from './data.ts';
import { newHorde } from './horde.ts';
import { perkFactor } from './hordelookup.ts';
import { trapStats } from './hordeeffects.ts';
import type { HordeState } from './hordetypes.ts';
import { useRepairs } from './skills.ts';
import { setup } from './testing.ts';

describe('perk levels (AC4)', () => {
  it('each level adds half the perk’s level-1 bonus', () => {
    const at = (level: number): number =>
      perkFactor(
        { perks: ['steady-fire'], perkLevels: { 'steady-fire': level } },
        'steady-fire',
        PERK.steadyFire,
      );
    expect(at(1)).toBeCloseTo(1.125, 9);
    expect(at(2)).toBeCloseTo(1.1875, 9);
    expect(at(3)).toBeCloseTo(1.25, 9);
    // Power Saver's saving grows the same way: 25%, 37.5%, 50% less.
    const saver = (level: number): number =>
      perkFactor(
        { perks: ['power-saver'], perkLevels: { 'power-saver': level } },
        'power-saver',
        PERK.powerSaver,
      );
    expect([saver(1), saver(2), saver(3)]).toEqual([0.75, 0.625, 0.5]);
    expect(perkFactor({ perks: [], perkLevels: {} }, 'fortify', PERK.fortify)).toBe(1);
  });

  it('a horde gets each equipped perk at its level; Fortify’s HP grows with it', () => {
    const base = newHorde(1, { ...setup(), perks: ['fortify'] });
    const lvl3 = newHorde(1, { ...setup(), perks: ['fortify'], perkLevels: { fortify: 3 } });
    const seg = (s: HordeState) => s.layers[0]!.segments.find((x) => x.maxHp > 0)!;
    expect(lvl3.perkLevels).toEqual({ fortify: 3 });
    expect(seg(lvl3).maxHp / seg(base).maxHp).toBeCloseTo(1.6 / 1.3, 9);
  });

  it('Second Look has given 1 reroll a wave at level 1, 1.5 at level 2, 2 at level 3, by each wave', () => {
    const upTo = (level: number) =>
      [1, 2, 3, 4].map((wave) =>
        secondLookRerolls({ perks: ['second-look'], perkLevels: { 'second-look': level }, wave }),
      );
    expect(upTo(1)).toEqual([1, 2, 3, 4]);
    expect(upTo(2)).toEqual([1, 3, 4, 6]);
    expect(upTo(3)).toEqual([2, 4, 6, 8]);
    expect(secondLookRerolls({ perks: [], perkLevels: {}, wave: 4 })).toBe(0);
  });

  it('at level 3, Second Look adds 2 to the 3 rerolls of wave 1, then they run out', () => {
    let s = newHorde(3, {
      ...setup(),
      perks: ['second-look'],
      perkLevels: { 'second-look': 3 },
    });
    s.offer = [
      { kind: 'upgrade', id: 'sharpshooter' },
      { kind: 'upgrade', id: 'rapid-fire' },
      { kind: 'upgrade', id: 'long-sight' },
    ];
    for (let i = 0; i < 5; i++) s = rerollOffer(s);
    expect(s.rerolls).toBe(5);
    expect(rerollLock(s)).toEqual({ ok: false, code: 'no-rerolls' });
  });
});

describe('new nodes in play (AC3)', () => {
  it('Sharpened spikes and Razor wire upgrade the basic traps in a fight', () => {
    expect(trapStats({ research: [] }, 'spikes')).toEqual({
      damage: TRAPS.spikes.damage,
      slow: TRAPS.spikes.slow,
    });
    expect(trapStats({ research: ['sharpened-spikes'] }, 'spikes').damage).toBe(12);
    expect(trapStats({ research: ['razor-wire'] }, 'wire').slow).toBe(0.35);
    expect(trapStats({ research: ['razor-wire'] }, 'spikes')).toEqual({ damage: 8, slow: 1 });
  });

  it('research cards join the offer pool only once researched, and work', () => {
    const plain = newHorde(1, setup());
    expect(eligible(plain, 'hollow-points')).toBe(false);
    expect(plain.research).not.toContain('field-repairs');
    const s = newHorde(1, { ...setup(), research: ['hollow-points', 'field-repairs'] });
    expect(eligible(s, 'hollow-points')).toBe(true);
    s.offer = [
      { kind: 'upgrade', id: 'hollow-points' },
      { kind: 'upgrade', id: 'repair-crew' },
      { kind: 'upgrade', id: 'sharpshooter' },
    ];
    expect(chooseCard(s, 0).mods.damage).toBeCloseTo(1.38, 9);
    const hurt = structuredClone(s);
    for (const seg of hurt.layers.flatMap((l) => l.segments)) seg.hp = seg.maxHp / 4;
    // Field Repairs is a skill (ID-231) that Repair Crew gives once researched (ID-352): the pick
    // mends 40% of each segment, and using the skill mends the rest.
    const picked = chooseCard(hurt, 1);
    for (const seg of picked.layers.flatMap((l) => l.segments)) {
      expect(seg.hp).toBeCloseTo(seg.maxHp * (0.25 + 0.4), 9);
    }
    const fixed = useRepairs(picked);
    if (!fixed.ok) throw new Error(fixed.code);
    for (const seg of fixed.state.layers.flatMap((l) => l.segments)) expect(seg.hp).toBe(seg.maxHp);
  });
});
