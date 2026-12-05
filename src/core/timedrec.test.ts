// ID-341: Recommended Power and the horde's HP on the clock (design part 6): the by-kind walk sums to
// the total, a surge share is a share and a theme keeps the total.
import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './data.ts';
import { hordeKindHp, researchOf, squadHpScale, startSquadHorde, timedTune } from './hordeonly.ts';
import { squadAt } from './balance/shared.ts';
import { MODE_IDS, MODES } from './modes.ts';
import { hordeHp, recommendedPower } from './squadpower.ts';
import { surgeCount, surgeShare, timedBudget, timedSeconds } from './timedhorde.ts';

describe('the clock’s Recommended Power (ID-341)', () => {
  it('hordeKindHp sums to hordeHp in every mode, at sizes 6 and 8', () => {
    for (const mode of MODE_IDS) {
      for (const n of [1, 5, 11, 20, 30, 50, 120]) {
        if (n <= MODES[mode].offset) continue;
        for (const size of [6, 8]) {
          const sum = hordeKindHp(n, mode, size).reduce((s, [, hp]) => s + hp, 0);
          expect(sum, `${mode} ${n} ${size}`).toBeCloseTo(hordeHp(n, mode, size), 6);
        }
      }
    }
  });

  it('the HP the demand counts is the HP the fight sends: Horde 20, no theme', () => {
    const game = squadAt(20, 10);
    const s = startSquadHorde(game, 101, 0, 20, true);
    // The fight's total and per-enemy scale are the ones `hordeKindHp` builds from (the research ramp is the fight's own).
    expect(s.timed!.total).toBe(timedBudget(20, true));
    const size = s.defenders.length;
    expect(s.hpScale! / researchOf(20)).toBeCloseTo(
      squadHpScale(20, size) * MODES.normal.hpScale * timedTune(20, 'normal', size, true),
      9,
    );
  });

  it('a theme sends about the plain horde’s HP', () => {
    for (const theme of THEME_IDS) {
      const plain = hordeKindHp(25, 'normal').reduce((s, [, hp]) => s + hp, 0);
      const themed = hordeKindHp(25, 'normal', 6, theme).reduce((s, [, hp]) => s + hp, 0);
      expect(themed / plain, theme).toBeGreaterThan(0.7);
      expect(themed / plain, theme).toBeLessThan(1.4);
    }
  });

  it('the surge share is the share of the curve inside the surges', () => {
    expect(surgeShare(60, 0)).toBe(0);
    const f = surgeShare(60, 2);
    expect(f).toBeGreaterThan(0.2);
    expect(f).toBeLessThan(0.45);
    // ID-366: four 6 s surges (the last at 3x) over 210 s, about a quarter of a Horde 30's enemies.
    const boss = surgeShare(timedSeconds(true), surgeCount(30, true));
    expect(boss).toBeGreaterThan(0.2);
    expect(boss).toBeLessThan(0.3);
  });

  it('Recommended Power rises with the horde on the clock', () => {
    expect(recommendedPower(20)).toBeGreaterThan(0);
    expect(recommendedPower(30)).toBeGreaterThan(recommendedPower(20));
  });
});
