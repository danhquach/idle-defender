// Design §11, as built ID-014 and ID-035: the Research Lab is levelled with materials;
// its nodes and perk levels are paid in Mutated Genes and run in a real-time queue.
import { describe, expect, it } from 'vitest';
import { carLimit } from './camp.ts';
import { chooseCard, eligible, rerollLock, rerollOffer, secondLookRerolls } from './cards.ts';
import {
  BANK_CAP,
  CAR,
  LAB_LEVELS,
  PERK,
  PERK_LEVEL,
  RESEARCH,
  RESEARCH_IDS,
  RESEARCH_QUEUE,
  TRAPS,
  type ResearchId,
  stockOf,
} from './data.ts';
import { newGame, type GameState } from './game.ts';
import { newHorde } from './horde.ts';
import { perkFactor } from './hordelookup.ts';
import { trapStats } from './hordeeffects.ts';
import type { HordeState } from './hordetypes.ts';
import { bankCap, loadBatteries } from './power.ts';
import { entryOf, queueLock, type QueueId } from './research.ts';
import { useRepairs } from './skills.ts';
import { researched, setup } from './testing.ts';

const T = 1_700_000_000_000;

/** A game with the Lab at `lab` and `genes` Genes. */
function lab(level: number, genes = 10_000): GameState {
  return {
    ...newGame(),
    lab: level,
    stock: stockOf({ scrap: 999, wood: 999, genes }),
  };
}

/** `g` with `ids` in its research queue, the first one running. */
const queued = (g: GameState, ...ids: QueueId[]): GameState => ({
  ...g,
  queue: { ids, endsAt: ids.length > 0 ? T : null },
});

describe('Research Lab', () => {
  it('a new game has no Lab, nothing researched or queued, and Wood only', () => {
    const g = newGame();
    expect(g.lab).toBe(0);
    expect(g.research).toEqual([]);
    expect(g.queue).toEqual({ ids: [], endsAt: null });
    expect(g.tiers).toEqual(['wood']);
  });
});

describe('the tree (AC1, AC3)', () => {
  it('every node costs Genes only, takes 10 minutes to 2 hours, and needs a reachable Lab and an existing node', () => {
    for (const node of Object.values(RESEARCH)) {
      expect(Object.keys(node)).not.toContain('cost');
      expect(node.genes).toBeGreaterThan(0);
      expect(node.minutes).toBeGreaterThanOrEqual(10);
      expect(node.minutes).toBeLessThanOrEqual(120);
      expect(node.lab).toBeGreaterThanOrEqual(1);
      expect(node.lab).toBeLessThanOrEqual(LAB_LEVELS.length);
      if (node.needs) expect(Object.hasOwn(RESEARCH, node.needs)).toBe(true);
    }
    for (const m of PERK_LEVEL.minutes) {
      expect(m).toBeGreaterThanOrEqual(10);
      expect(m).toBeLessThanOrEqual(120);
    }
  });

  it('has the new nodes: battery tiers, trap upgrades, chemical traps, cards and more cars', () => {
    for (const id of [
      'high-capacity-batteries',
      'military-batteries',
      'sharpened-spikes',
      'razor-wire',
      'glue-traps',
      'incendiary-traps',
      'corrosive-traps',
      'paralyzing-traps',
      'hollow-points',
      'field-repairs',
      'more-cars',
    ]) {
      expect(RESEARCH_IDS).toContain(id);
    }
    // Out of v1 (AC6): no larger base area or new map locations.
    expect(RESEARCH_IDS.some((id) => /area|location|map/.test(id))).toBe(false);
  });

  it('throws on a node that does not exist, including inherited names', () => {
    for (const id of ['death-ray', '__proto__', 'constructor', 'toString', 'level-__proto__']) {
      expect(() => queueLock(lab(2), id as ResearchId)).toThrow(RangeError);
    }
  });
});

describe('the queue (AC2)', () => {
  it('holds the running node and 3 more', () => {
    const g = queued(lab(1), 'metal-walls', 'sharpened-spikes', 'glue-traps', 'fortify');
    expect(g.queue.ids).toHaveLength(RESEARCH_QUEUE.size);
    expect(queueLock(g, 'rally-call')).toEqual({ ok: false, code: 'queue-full' });
  });

  it('needs its earlier node done or ahead in the queue', () => {
    const g = lab(2);
    expect(queueLock(g, 'incendiary-traps')).toEqual({
      ok: false,
      code: 'needs-research',
      node: 'glue-traps',
    });
    expect(queueLock(queued(g, 'glue-traps'), 'incendiary-traps')).toBeNull();
  });

  it('refuses a node twice, one done, or one above the Lab', () => {
    expect(queueLock(queued(lab(1), 'metal-walls'), 'metal-walls')).toEqual({
      ok: false,
      code: 'queued',
    });
    expect(queueLock(researched(lab(1), 'metal-walls'), 'metal-walls')).toEqual({
      ok: false,
      code: 'researched',
    });
    expect(queueLock(lab(0), 'metal-walls')).toEqual({ ok: false, code: 'needs-lab' });
    expect(queueLock(lab(1), 'second-look')).toEqual({
      ok: false,
      code: 'needs-lab-level',
      level: 2,
    });
  });
});

describe('perk levels (AC4)', () => {
  it('a perk level costs its Genes, and stops at the top level', () => {
    const g = lab(1);
    const at = (level: number): GameState => ({
      ...g,
      perkLevels: { ...g.perkLevels, 'steady-fire': level },
    });
    expect(entryOf(at(1), 'level-steady-fire')).toMatchObject({
      level: 2,
      genes: PERK_LEVEL.genes[0],
      minutes: PERK_LEVEL.minutes[0],
    });
    expect(entryOf(at(2), 'level-steady-fire')).toMatchObject({
      level: 3,
      genes: PERK_LEVEL.genes[1],
    });
    expect(queueLock(queued(g, 'level-steady-fire'), 'level-steady-fire')).toEqual({
      ok: false,
      code: 'queued',
    });
    expect(queueLock(at(3), 'level-steady-fire')).toEqual({
      ok: false,
      code: 'perk-top',
      perk: 'steady-fire',
    });
  });

  it('a perk not owned can be levelled only behind its own node', () => {
    const g = lab(1);
    expect(queueLock(g, 'level-fortify')).toEqual({
      ok: false,
      code: 'needs-perk',
      perk: 'fortify',
    });
    const q = queued(g, 'fortify');
    expect(queueLock(q, 'level-fortify')).toBeNull();
    expect(entryOf(q, 'level-fortify').genes).toBe(PERK_LEVEL.genes[0]);
  });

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
  it('battery tiers raise the bank cap, and batteries fill the room', () => {
    let x = researched(researched(lab(2), 'metal-walls'), 'auto-turret');
    expect(bankCap(x)).toBe(BANK_CAP);
    x = researched(x, 'high-capacity-batteries');
    expect(bankCap(x)).toBe(BANK_CAP + 500);
    x = researched(x, 'military-batteries');
    expect(bankCap(x)).toBe(BANK_CAP + 1000);
    const full = loadBatteries({
      ...x,
      power: { ...x.power, bank: BANK_CAP, batteries: { ...x.power.batteries, standard: 3 } },
    });
    expect(full.power.bank).toBe(BANK_CAP + 300);
  });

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

  it('More cars raises the car limit', () => {
    expect(carLimit(lab(2))).toBe(CAR.limit);
    expect(carLimit(researched(lab(2), 'more-cars'))).toBe(CAR.limit + CAR.more);
  });
});
