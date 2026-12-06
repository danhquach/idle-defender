// ID-265: the Research Center's HP ramp (SQUAD_RESEARCH_HP) scales the fight only. Hordes up to
// its start, and Recommended Power everywhere, are the numbers they were before it.
import { describe, expect, it } from 'vitest';
import { CARD, SQUAD_RESEARCH_HP, TIMED } from './data.ts';
import { TECH_IDS } from './techdata.ts';
import { hordeKindHp, researchHp, squadHpScale, startSquadHorde, timedTune } from './hordeonly.ts';
import { effHorde, MODES, modeBosses, type Mode } from './modes.ts';
import { hordeHp, recommendedPower } from './squadpower.ts';
import { inMode, squad, squadAt } from './balance/shared.ts';

/** A Horror comes (the clock's `timedTune` reads it as `timedSeconds` does). */
const boss = (mode: Mode, local: number): boolean => modeBosses(mode, local).some((b) => !b.elite);

describe('the research HP ramp (ID-265)', () => {
  it('is exactly 1 up to its start and held from its end on', () => {
    const { from, to, factor } = SQUAD_RESEARCH_HP;
    for (const n of [1, 10, 20, from]) expect(researchHp(n)).toBe(1);
    expect(researchHp(to)).toBe(factor);
    for (const n of [to, to + 1, 100, 150]) expect(researchHp(n)).toBe(factor);
    for (let n = from; n < to; n++) expect(researchHp(n + 1)).toBeGreaterThanOrEqual(researchHp(n));
    expect(factor).toBeLessThanOrEqual(1.1);
  });

  it('leaves Hordes 1 to 20 as they were: HP scale and Recommended Power, to the bit', () => {
    // Recorded on Node 25; Node 22's pow differs in the last bit, so the constants are pinned to
    // 12 digits. The fight's own scale is checked to the bit below, and golden-timed pins the fights.
    expect(squadHpScale(1)).toBe(0.8);
    expect(squadHpScale(5)).toBeCloseTo(2.0736, 12);
    expect(squadHpScale(10)).toBeCloseTo(2.3560850018304, 12);
    expect(squadHpScale(15)).toBeCloseTo(4.834558925755417, 12);
    expect(squadHpScale(19)).toBeCloseTo(6.103519255528565, 12);
    expect(squadHpScale(20)).toBeCloseTo(6.46973041086028, 12);
    expect(squadHpScale(20, 8)).toBe(squadHpScale(20));
    // On the clock (ID-341): Recommended Power is the clock's, and the fight's scale carries the clock's
    // own tune and the research ramp's clock power, which is 1 up to the ramp's start.
    expect([1, 10, 15, 20].map((n) => recommendedPower(n))).toEqual([36, 2068, 4150, 6311]);
    for (const n of [1, 10, 15, 20]) {
      const s = startSquadHorde(squadAt(n, 10), 1, 0);
      expect(s.hpScale).toBe(
        squadHpScale(n, s.defenders.length) *
          MODES.normal.hpScale *
          timedTune(n, 'normal', s.defenders.length, boss('normal', n)) *
          researchHp(n) ** TIMED.researchHp,
      );
    }
  });

  it('keeps Recommended Power and the horde HP the bare player faces, ramp or not', () => {
    // The clock's numbers (ID-341); the horde HP to 2 places, as the clock's HP goes through pow, whose
    // last bit differs on Node 22.
    expect(recommendedPower(30)).toBe(14386);
    expect(recommendedPower(40)).toBe(28333);
    expect(recommendedPower(50)).toBe(55351);
    expect(recommendedPower(40, 'normal', 8)).toBe(35818);
    expect(recommendedPower(50, 'normal', 8)).toBe(88466);
    expect(recommendedPower(60, 'nightmare', 8)).toBe(145079);
    expect(recommendedPower(80, 'nightmare', 8)).toBe(477424);
    expect(hordeHp(40)).toBeCloseTo(785269.35, 2);
    expect(hordeHp(50)).toBeCloseTo(1406286.82, 2);
  });

  it('scales the fight past the ramp start, in Normal and held through Nightmare', () => {
    for (const [mode, local, game] of [
      ['normal', 45, squadAt(45, 40)],
      ['nightmare', 10, inMode(squad(51, 40), 'nightmare', 10)],
    ] as const) {
      const eff = effHorde(mode, local);
      const s = startSquadHorde(game, 1, 0, local);
      expect(s.hpScale).toBe(
        squadHpScale(eff, s.defenders.length) *
          MODES[mode].hpScale *
          timedTune(eff, mode, s.defenders.length, boss(mode, local)) *
          researchHp(eff) ** TIMED.researchHp,
      );
      expect(researchHp(eff)).toBe(SQUAD_RESEARCH_HP.factor);
    }
  });

  it('puts the ramp in the Wall Machine Gun demand: it keeps pace with the bigger horde', () => {
    const game = { ...squadAt(45, 40), tech: [...TECH_IDS] };
    const s = startSquadHorde(game, 1, 0, 45);
    const demand = hordeKindHp(45, 'normal', s.defenders.length, s.theme ?? null).reduce(
      (sum, [, hp]) => sum + hp,
      0,
    );
    // The demand is over the clock's seconds, and the ramp enters at its clock power.
    expect(s.gunDps).toBe(
      (CARD.wallGun.share * (demand * researchHp(45) ** TIMED.researchHp)) / s.timed!.seconds,
    );
  });
});
