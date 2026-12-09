// Design §11 "Research Center: skills", ID-291: each skill has a Readiness and a Firepower path of two tiers.
// The highest tier counts inside a path, the two paths stack, II needs I of its own path, nothing else.
import { describe, expect, it } from 'vitest';
import { SKILLS, STEP } from './data.ts';
import { newGame, startHorde } from './game.ts';
import { newHorde, tickInPlace } from './horde.ts';
import {
  bombCount,
  bombRadius,
  gunshipRadius,
  gunshipStay,
  shamblerHp,
  skillBoost,
  skillCooldown,
  skillTier,
} from './hordelookup.ts';
import { bombDamage } from './hordethrow.ts';
import type { HordeState } from './hordetypes.ts';
import { skillLeft, useSkill } from './skills.ts';
import { SKILL_NODES, TECH, TECH_FX, type TechId } from './techdata.ts';
import { cleanTech, techRefusal } from './techtree.ts';
import { enemy, setup } from './testing.ts';

const OPEN = { hordeNumber: 51, modes: { nightmare: 51, hell: 1 } } as const;
const tech = (...t: TechId[]): Pick<HordeState, 'tech'> => ({ tech: t });

describe('every node, one row each (ID-291)', () => {
  // [node, what it is worth: cooldown, bombs, blast, stay, bomb damage, gatling damage, fire circle]
  const rows: {
    id: TechId;
    have: TechId[];
    check: (t: Pick<HordeState, 'tech'>) => void;
  }[] = [
    {
      id: 'airstrike-ready-1',
      have: ['airstrike-ready-1'],
      check: (t) => {
        expect(skillCooldown(t, 'airstrike')).toBeCloseTo(54, 9);
        expect(bombCount(t)).toBe(15);
      },
    },
    {
      id: 'airstrike-ready-2',
      have: ['airstrike-ready-1', 'airstrike-ready-2'],
      check: (t) => {
        expect(skillCooldown(t, 'airstrike')).toBeCloseTo(48, 9);
        expect(bombCount(t)).toBe(18);
      },
    },
    {
      id: 'airstrike-fire-1',
      have: ['airstrike-fire-1'],
      check: (t) => {
        expect(bombRadius(t)).toBeCloseTo(66, 9);
        expect(skillBoost(t, 'airstrike')).toBe(1.1);
      },
    },
    {
      id: 'airstrike-fire-2',
      have: ['airstrike-fire-1', 'airstrike-fire-2'],
      check: (t) => {
        expect(bombRadius(t)).toBeCloseTo(72, 9);
        expect(skillBoost(t, 'airstrike')).toBe(1.2);
      },
    },
    {
      id: 'gunship-ready-1',
      have: ['gunship', 'gunship-ready-1'],
      check: (t) => {
        expect(skillCooldown(t, 'gunship')).toBeCloseTo(54, 9);
        expect(gunshipStay(t)).toBe(8);
      },
    },
    {
      id: 'gunship-ready-2',
      have: ['gunship', 'gunship-ready-1', 'gunship-ready-2'],
      check: (t) => {
        expect(skillCooldown(t, 'gunship')).toBeCloseTo(48, 9);
        expect(gunshipStay(t)).toBe(10);
      },
    },
    {
      id: 'gunship-fire-1',
      have: ['gunship', 'gunship-fire-1'],
      check: (t) => {
        expect(gunshipRadius(t)).toBeCloseTo(60, 9);
        expect(skillBoost(t, 'gunship')).toBe(1.1);
      },
    },
    {
      id: 'gunship-fire-2',
      have: ['gunship', 'gunship-fire-1', 'gunship-fire-2'],
      check: (t) => {
        expect(gunshipRadius(t)).toBeCloseTo(70, 9);
        expect(skillBoost(t, 'gunship')).toBe(1.2);
      },
    },
  ];

  it('covers every Skills node but the unlock', () => {
    expect(rows.map((r) => r.id).sort()).toEqual(
      [...SKILL_NODES].filter((i) => i !== 'gunship').sort(),
    );
  });

  for (const row of rows) {
    it(`${row.id}`, () => row.check(tech(...row.have)));
  }

  it('with nothing researched every lookup is the plain number, to the bit', () => {
    const none = tech();
    expect(skillCooldown(none, 'airstrike')).toBe(SKILLS.airstrike.cooldown);
    expect(skillCooldown(none, 'gunship')).toBe(SKILLS.gunship.cooldown);
    expect(bombCount(none)).toBe(SKILLS.airstrike.count);
    expect(bombRadius(none)).toBe(SKILLS.airstrike.radius);
    expect(gunshipStay(none)).toBe(SKILLS.gunship.stay);
    expect(gunshipRadius(none)).toBe(SKILLS.gunship.radius);
    expect(skillBoost(none, 'airstrike')).toBe(1);
    expect(skillBoost(none, 'gunship')).toBe(1);
    // A fight with no tech key at all reads the same.
    expect(bombCount({})).toBe(SKILLS.airstrike.count);
  });

  it('a skill’s nodes act on that skill alone, picked or not', () => {
    const t = tech('airstrike-ready-2', 'airstrike-fire-2');
    expect(skillCooldown(t, 'gunship')).toBe(60);
    expect(gunshipStay(t)).toBe(6);
    expect(gunshipRadius(t)).toBe(50);
    expect(skillBoost(t, 'gunship')).toBe(1);
  });
});

describe('the paths', () => {
  it('inside a path the highest tier counts, not the sum', () => {
    expect(skillTier(tech('airstrike-ready-1'), 'airstrike', 'ready')).toBe(1);
    expect(skillTier(tech('airstrike-ready-1', 'airstrike-ready-2'), 'airstrike', 'ready')).toBe(2);
    // The table is the single source: II's own value, not I + II.
    const both = tech('gunship', 'gunship-fire-1', 'gunship-fire-2');
    expect(gunshipRadius(both)).toBeCloseTo(SKILLS.gunship.radius * TECH_FX.skill.circle[1], 9);
    expect(skillTier(tech(), 'gunship', 'fire')).toBe(0);
  });

  it('the two paths stack', () => {
    const t = tech('airstrike-ready-2', 'airstrike-fire-2');
    expect(skillCooldown(t, 'airstrike')).toBeCloseTo(48, 9);
    expect(bombCount(t)).toBe(18);
    expect(bombRadius(t)).toBeCloseTo(72, 9);
    expect(skillBoost(t, 'airstrike')).toBe(1.2);
    const g = tech('gunship', 'gunship-ready-2', 'gunship-fire-2');
    expect(gunshipStay(g)).toBe(10);
    expect(gunshipRadius(g)).toBeCloseTo(70, 9);
    expect(skillBoost(g, 'gunship')).toBe(1.2);
    expect(skillCooldown(g, 'gunship')).toBeCloseTo(48, 9);
  });

  it('II is locked until I of the same path, and neither path needs the other', () => {
    const g = { ...newGame('horde'), stock: { ...newGame('horde').stock, scrap: 1e6 } };
    expect(techRefusal(g, 'airstrike-ready-2')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'airstrike-ready-1',
    });
    expect(techRefusal(g, 'airstrike-fire-1')).toBeNull();
    expect(techRefusal({ ...g, tech: ['airstrike-fire-1'] }, 'airstrike-ready-1')).toBeNull();
    expect(techRefusal({ ...g, tech: ['airstrike-ready-1'] }, 'airstrike-fire-2')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'airstrike-fire-1',
    });
    // Gunship Run's paths need its unlock; its II needs its I.
    expect(techRefusal(g, 'gunship-ready-1')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'gunship',
    });
    expect(techRefusal(g, 'gunship')).toBeNull();
    expect(techRefusal({ ...g, tech: ['gunship'] }, 'gunship-fire-2')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'gunship-fire-1',
    });
    expect(
      techRefusal({ ...g, tech: ['gunship', 'gunship-fire-1'] }, 'gunship-ready-1'),
    ).toBeNull();
  });

  it('cleanTech drops a II without its I, and every Gunship node without its unlock', () => {
    expect(cleanTech(['airstrike-ready-2'], OPEN)).toEqual([]);
    expect(cleanTech(['gunship-ready-1', 'gunship-fire-2'], OPEN)).toEqual([]);
    expect(cleanTech(['gunship', 'gunship-ready-2'], OPEN)).toEqual(['gunship']);
    expect(cleanTech(['airstrike-fire-1', 'airstrike-fire-2'], OPEN)).toEqual([
      'airstrike-fire-1',
      'airstrike-fire-2',
    ]);
  });

  it('costs 1,500 / 800 / 2,000 / 1,000 / 2,500 for each skill’s nodes, 14,100 in all', () => {
    const ids = SKILL_NODES;
    expect(ids.reduce((sum, id) => sum + TECH[id].cost, 0)).toBe(14100);
    expect(TECH.gunship.cost).toBe(1500);
    expect([TECH['gunship-ready-1'].cost, TECH['gunship-ready-2'].cost]).toEqual([800, 2000]);
    expect([TECH['gunship-fire-1'].cost, TECH['gunship-fire-2'].cost]).toEqual([1000, 2500]);
  });
});

describe('in the fight', () => {
  const fight = (techList: TechId[]): HordeState => {
    const s = newHorde(1, { ...setup(), skills: ['airstrike', 'gunship'], tech: techList });
    s.toSpawn = 0;
    s.cash = 100;
    return s;
  };

  it('Airstrike Readiness: more bombs, and the cooldown from the call', () => {
    for (const [techList, bombs, cd] of [
      [[], 12, 60],
      [['airstrike-ready-1'], 15, 54],
      [['airstrike-ready-1', 'airstrike-ready-2'], 18, 48],
    ] as const) {
      const r = useSkill(fight([...techList]), 'airstrike', 1000, 400);
      if (!r.ok) throw new Error(r.code);
      expect(r.state.incoming).toHaveLength(bombs);
      expect(skillLeft(r.state, 'airstrike')).toBeCloseTo(cd, 9);
    }
  });

  it('the extra bombs draw after the first twelve: the first twelve spots are the same', () => {
    const a = useSkill(fight([]), 'airstrike', 1000, 400);
    const b = useSkill(fight(['airstrike-ready-2']), 'airstrike', 1000, 400);
    if (!a.ok || !b.ok) throw new Error('refused');
    expect(b.state.incoming.slice(0, 12).map((i) => [i.x, i.y])).toEqual(
      a.state.incoming.map((i) => [i.x, i.y]),
    );
  });

  it('Airstrike Firepower: bomb damage ×1.1 / ×1.2 on top of the solo ×2, and a wider blast', () => {
    const base = fight([]);
    expect(bombDamage(base)).toBe(SKILLS.airstrike.share * shamblerHp(base));
    expect(bombDamage(fight(['airstrike-fire-1']))).toBeCloseTo(bombDamage(base) * 1.1, 9);
    expect(bombDamage(fight(['airstrike-fire-1', 'airstrike-fire-2']))).toBeCloseTo(
      bombDamage(base) * 1.2,
      9,
    );
    const solo = fight(['airstrike-fire-2']);
    solo.freeSkills = { power: 2 };
    expect(bombDamage(solo)).toBeCloseTo(bombDamage(base) * 2 * 1.2, 9);
    // A bomb 70 px off hits only with the 72 px blast.
    for (const [techList, hit] of [
      [[], false],
      [['airstrike-fire-1'], true],
      [['airstrike-fire-1', 'airstrike-fire-2'], true],
    ] as const) {
      const s = fight([...techList]);
      s.incoming = [{ skill: 'airstrike', x: 1000, y: 400, at: 0 }];
      const e = enemy(s, { x: 1000, y: 400 + 65, hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9 });
      for (const d of s.defenders) d.nextShotAt = 1e9;
      tickInPlace(s, STEP);
      expect(e.hp < 1e9, techList.join()).toBe(hit);
    }
  });

  it('Gunship Firepower: gatling damage ×1.1 / ×1.2', () => {
    const dmg = (techList: TechId[]): number => {
      const s = fight(techList);
      const r = useSkill(s, 'gunship', 0, 0);
      if (!r.ok) throw new Error(r.code);
      const g = r.state;
      for (const d of g.defenders) d.nextShotAt = 1e9;
      const e = enemy(g, { x: 1000, y: 400, hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9 });
      tickInPlace(g, 0.8);
      const from = e.hp;
      tickInPlace(g, 1);
      return from - e.hp;
    };
    const plain = dmg([]);
    expect(dmg(['gunship', 'gunship-fire-1']) / plain).toBeCloseTo(1.1, 4);
    expect(dmg(['gunship', 'gunship-fire-1', 'gunship-fire-2']) / plain).toBeCloseTo(1.2, 4);
  });

  it('startHorde (the full game) reads no research tech: Airstrike nodes are not in its fights', () => {
    const g = newGame();
    g.research = ['airstrike'];
    const s = startHorde(g, 1, g.roster[0]!.id, 0, 0);
    expect(s.skills).toEqual(['airstrike']);
    expect(s.tech).toBeUndefined();
  });
});
