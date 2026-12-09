// Design §4 "The pick", ID-291: Gunship Run joins the pre-horde pick once researched. Up to 2 picks; one
// alone works ×2; a skill whose node is not researched is refused, and never joins a fight.
import { describe, expect, it } from 'vitest';
import { SQUAD_SKILLS } from './data.ts';
import { newGame, startHorde, type GameState } from './game.ts';
import {
  skillChoices,
  skillOpen,
  skillPickPower,
  startSquadHorde,
  toggleSkill,
} from './hordeonly.ts';
import { skillPower } from './hordelookup.ts';
import type { SkillId } from './data.ts';
import type { TechId } from './techdata.ts';

const NOW = 1_700_000_000_000;
const game = (pick: SkillId[], tech: TechId[] = []): GameState => ({
  ...newGame(),
  skillPick: pick,
  ...(tech.length > 0 ? { tech } : {}),
});

describe('the skill pick with Gunship Run (ID-291)', () => {
  it('offers the Airstrike always, Gunship Run only once its node is researched', () => {
    expect(skillChoices(game([]))).toEqual(['airstrike']);
    expect(skillChoices(game([], ['gunship']))).toEqual(['airstrike', 'gunship']);
    // A Gunship path node alone (not a valid save) does not open it.
    expect(skillOpen(game([], ['gunship-ready-1']), 'gunship')).toBe(false);
    expect(skillOpen(game([]), 'airstrike')).toBe(true);
  });

  it('refuses to pick a locked skill, and picks it once open; dropping a stale pick is always fine', () => {
    expect(toggleSkill(game([]), 'gunship')).toEqual({
      ok: false,
      code: 'skill-locked',
      skill: 'gunship',
    });
    const open = toggleSkill(game(['airstrike'], ['gunship']), 'gunship');
    expect(open).toMatchObject({ ok: true, game: { skillPick: ['airstrike', 'gunship'] } });
    const stale = toggleSkill(game(['airstrike', 'gunship']), 'gunship');
    expect(stale).toMatchObject({ ok: true, game: { skillPick: ['airstrike'] } });
  });

  it('allows up to 2 picks; a third is refused (the rule shows for the first time)', () => {
    expect(SQUAD_SKILLS.max).toBe(2);
    expect(skillChoices(game([], ['gunship']))).toHaveLength(2);
    const both = game(['airstrike', 'gunship'], ['gunship']);
    expect(toggleSkill(both, 'gunship')).toMatchObject({
      ok: true,
      game: { skillPick: ['airstrike'] },
    });
  });

  it('one picked alone works ×2, two work ×1 each', () => {
    expect(skillPickPower(['gunship'])).toBe(2);
    expect(skillPickPower(['airstrike'])).toBe(2);
    expect(skillPickPower(['airstrike', 'gunship'])).toBe(1);
    const t: TechId[] = ['gunship'];
    expect(skillPower(startSquadHorde(game(['gunship'], t), 1, NOW))).toBe(2);
    expect(skillPower(startSquadHorde(game(['airstrike', 'gunship'], t), 1, NOW))).toBe(1);
  });

  it('a fight gets Gunship Run (and its cooldown key) only when picked and researched', () => {
    const s = startSquadHorde(game(['airstrike', 'gunship'], ['gunship']), 1, NOW);
    expect(s.skills).toEqual(['airstrike', 'gunship']);
    expect(s.cooldowns).toEqual({ airstrike: 0, gunship: 0 });
    // A stale pick of a skill not researched is left out, and the power follows the filtered pick.
    const stale = startSquadHorde(game(['airstrike', 'gunship']), 1, NOW);
    expect(stale.skills).toEqual(['airstrike']);
    expect(stale.cooldowns).toEqual({ airstrike: 0 });
    expect(stale.freeSkills).toEqual({ power: 2 });
    expect(Object.hasOwn(stale, 'gunship')).toBe(false);
  });

  it('the full game never gets Gunship Run, whatever its research holds', () => {
    const g = newGame();
    g.research = ['airstrike', 'gunship' as never];
    g.tech = ['gunship'];
    const s = startHorde(g, 1, g.roster[0]!.id, 0, 0);
    expect(s.skills).toEqual(['airstrike']);
    expect(Object.hasOwn(s.cooldowns, 'gunship')).toBe(false);
  });
});
