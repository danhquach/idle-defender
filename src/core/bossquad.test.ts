// ID-338: timed hordes, boss scaling and the three squad skills (design "Timed hordes" part 5, row T3).
// On a timed horde every repeating boss skill's clock shortens by horde (the wind-up stays 1.2 s),
// later bosses carry one squad skill (Toxic Bomb, Howl, Fling) that aims at the survivors, and each
// has its counter. With timed off nothing changes (golden-normal.test.ts proves the digests).
import { describe, expect, it } from 'vitest';
import { buildTurret, newBase } from './base.ts';
import { chooseCard, eligible } from './cards.ts';
import {
  BOSS_SKILL,
  BOSS_SQUAD_SKILLS,
  CARD,
  HORROR,
  MODE_CARDS,
  SEGMENT_HEIGHT,
  STEP,
  SWOLLEN,
  TIMED,
  WALL,
  type BossSkill,
} from './data.ts';
import { clearFight, newHorde, standing, tick } from './horde.ts';
import {
  clockScale,
  firstAt,
  flingTarget,
  toxicTarget,
  wallTarget,
  windingUp,
  withSquadSkills,
} from './hordeboss.ts';
import { barbedWire, howled } from './hordeeffects.ts';
import { SQUAD_CARDS } from './hordeonly.ts';
import { WALL_GUN } from './hordeshots.ts';
import type { Enemy, HordeSetup, HordeState, UpgradeId } from './hordetypes.ts';
import { effHorde, modeBosses, type Mode } from './modes.ts';
import { enemy, horror, setup } from './testing.ts';
import { timedWon } from './timedhorde.ts';
import { hordeBosses } from './waves.ts';

/** Horde n under the harder rules, timed, nothing more to spawn, nobody firing. */
function quiet(n = 1, over: Partial<HordeSetup> = {}): HordeState {
  const s = newHorde(1, { ...setup(), hordeNumber: n, harder: true, timed: true, ...over });
  s.timed!.sent = s.timed!.total;
  s.toSpawn = 0;
  for (const d of s.defenders) d.nextShotAt = 1e9;
  return s;
}
function run(s: HordeState, seconds: number): HordeState {
  let t = s;
  for (let i = 0; i < Math.round(seconds / STEP); i++) t = tick(t, STEP);
  return t;
}
const one = (s: HordeState, id: number): Enemy => s.enemies.find((e) => e.id === id)!;
/** The skills each of horde n's Mutated Horrors carries when it is fought timed. */
const skillsAt = (n: number, bosses = hordeBosses(n, true)): BossSkill[][] =>
  newHorde(1, { ...setup(), hordeNumber: n, harder: true, timed: true, bosses }).bosses.map(
    (b) => b.skills,
  );
const squadOf = (skills: BossSkill[]): BossSkill[] =>
  skills.filter((k) => (BOSS_SQUAD_SKILLS as readonly BossSkill[]).includes(k));
const modeSkills = (mode: Mode, local: number): BossSkill[][] =>
  skillsAt(effHorde(mode, local), modeBosses(mode, local));
/** s with card id taken once. */
function held(s: HordeState, id: UpgradeId): HordeState {
  const t = chooseCard({ ...s, offer: [{ kind: 'upgrade', id }] }, 0);
  t.offer = null;
  return t;
}

/** The three survivors on the line at x 420: y 100, 467 and 700 (a slot's cloud covers only itself). */
function lined(skills: BossSkill | BossSkill[], nextAt = 1, y = [100, 467, 700]) {
  const s = quiet(30);
  for (const spec of setup().roster.slice(1)) s.defenders.push(standing(spec, s.posts[0]!, 0));
  for (const d of s.defenders) d.nextShotAt = 1e9;
  s.defenders.forEach((d, i) => {
    d.x = 420;
    d.y = y[i]!;
  });
  const boss = horror(s, skills, { x: 1400, y: 440 }, { nextAt });
  return { s, boss };
}

describe('the clocks (part 5)', () => {
  it('scale max(0.6, 1 - 0.05 x (b - 1)) by boss horde: x1 at 10, x0.9 at 30, x0.8 at 50, x0.6 from 90', () => {
    expect(TIMED.bossClock).toEqual({ step: 0.05, floor: 0.6 });
    expect(clockScale(10)).toBe(1);
    expect(clockScale(30)).toBeCloseTo(0.9, 12);
    expect(clockScale(50)).toBeCloseTo(0.8, 12);
    expect(clockScale(90)).toBeCloseTo(0.6, 12);
    expect(clockScale(80)).toBeCloseTo(0.65, 12);
    expect(clockScale(100)).toBe(0.6);
    expect(clockScale(500)).toBe(0.6);
    // Never longer than today's: a horde that is no boss horde's multiple stays at x1.
    expect(clockScale(1)).toBe(1);
  });

  it('a boss spawned at 0:00 first goes off one scaled clock in, at Hordes 10, 30, 50 and 90', () => {
    const every: Partial<Record<BossSkill, number>> = {
      brood: HORROR.brood.every,
      charge: HORROR.charge.every,
      roar: BOSS_SKILL.roar.every,
      slab: BOSS_SKILL.slab.every,
      poison: BOSS_SKILL.poison.every,
      toxic: BOSS_SKILL.toxic.every,
      howl: BOSS_SKILL.howl.every,
      fling: BOSS_SKILL.fling.every,
    };
    for (const [n, scale] of [
      [10, 1],
      [30, 0.9],
      [50, 0.8],
      [90, 0.6],
    ] as const) {
      const s = quiet(n);
      for (const b of s.bosses) b.at = 0;
      const t = tick(s, STEP);
      const bosses = t.enemies.filter((e) => e.horror && !e.elite);
      expect(bosses.length, 'Horde ' + n).toBe(Math.min(n / 10, 3));
      let timed = 0;
      for (const b of bosses) {
        for (const [k, at] of Object.entries(b.horror!.next) as [BossSkill, number][]) {
          timed++;
          expect(at - s.time, 'Horde ' + n + ' ' + k).toBeCloseTo(every[k]! * scale, 9);
        }
      }
      expect(timed, 'Horde ' + n + ' has timed skills').toBeGreaterThan(0);
    }
  });

  it('every skill re-arms at its scaled clock; the wind-up stays 1.2 s at every horde', () => {
    for (const [n, scale] of [
      [10, 1],
      [50, 0.8],
      [90, 0.6],
    ] as const) {
      const s = quiet(n);
      const boss = horror(s, ['charge', 'roar'], {}, { nextAt: 1 });
      let t = run(s, 1.1);
      const h = one(t, boss.id).horror!;
      expect(h.fired.charge, 'Horde ' + n).toBeDefined();
      expect(h.next.charge! - h.fired.charge!).toBeCloseTo(HORROR.charge.every * scale, 9);
      expect(h.next.roar! - h.fired.roar!).toBeCloseTo(BOSS_SKILL.roar.every * scale, 9);
      // Its tell comes 1.2 s before it, however short the clock is.
      const at = h.next.charge!;
      t = run(t, at - t.time - BOSS_SKILL.windUp - 0.1);
      expect(windingUp(t, one(t, boss.id))).toBeNull();
      t = run(t, 0.2);
      expect(windingUp(t, one(t, boss.id))).not.toBeNull();
    }
    expect(BOSS_SKILL.windUp).toBe(1.2);
  });

  it('a mini-boss keeps x1, and an unscaled first clock is today’s', () => {
    const s = quiet(50);
    const elite = horror(s, 'roar', { elite: true }, { nextAt: 1 });
    const t = run(s, 1.1);
    const h = one(t, elite.id).horror!;
    expect(h.next.roar! - h.fired.roar!).toBeCloseTo(BOSS_SKILL.roar.every, 9);
    expect(firstAt('charge', 5)).toBe(5 + HORROR.charge.every);
    expect(firstAt('charge', 5, 0.8)).toBeCloseTo(5 + HORROR.charge.every * 0.8, 12);
    // Shield and Enrage have no repeating clock: the scale never reaches them.
    expect(firstAt('shield', 5, 0.6)).toBe(5 + BOSS_SKILL.shield.after);
    expect(firstAt('enrage', 5, 0.6)).toBeUndefined();
  });
});

describe('who has which skill (part 5)', () => {
  it('Normal 10: none; Normal 20: the first boss only (3, 2); Normal 30: the first only (3, 2, 2)', () => {
    expect(skillsAt(10).map((k) => k.length)).toEqual([2]);
    expect(skillsAt(10).flatMap(squadOf)).toEqual([]);
    const twenty = skillsAt(20);
    expect(twenty.map((k) => k.length)).toEqual([3, 2]);
    expect(twenty.map(squadOf)).toEqual([['toxic'], []]);
    const thirty = skillsAt(30);
    expect(thirty.map((k) => k.length)).toEqual([3, 2, 2]);
    expect(thirty.map(squadOf)).toEqual([['howl'], [], []]);
  });

  it('Normal 40 and on: every boss, one of each in turn, listed last, never repeated in a horde', () => {
    const forty = skillsAt(40);
    expect(forty.map((k) => k.length)).toEqual([3, 3, 3]);
    expect(forty.map(squadOf)).toEqual([['fling'], ['toxic'], ['howl']]);
    const fifty = skillsAt(50);
    expect(fifty.map((k) => k.length)).toEqual([3, 3, 3]);
    expect(fifty.map(squadOf)).toEqual([['toxic'], ['howl'], ['fling']]);
    for (const k of [...forty, ...fifty]) expect(BOSS_SQUAD_SKILLS).toContain(k[k.length - 1]);
    for (let n = 40; n <= 200; n += 10) {
      const all = skillsAt(n).flatMap(squadOf);
      expect(new Set(all).size, 'Normal ' + n).toBe(all.length);
    }
  });

  it('Nightmare: every boss has four skills, one of them a squad skill', () => {
    for (const local of [10, 20, 30, 40, 50]) {
      for (const k of modeSkills('nightmare', local)) {
        expect(k, 'Nightmare ' + local).toHaveLength(4);
        expect(squadOf(k)).toHaveLength(1);
      }
    }
    const all = modeSkills('nightmare', 30).flatMap(squadOf);
    expect(new Set(all).size).toBe(all.length);
  });

  it('Hell: five skills each, and no boss has Poison pool and Toxic Bomb together', () => {
    let moved = 0;
    for (let local = 10; local <= 200; local += 10) {
      const b = Math.floor(effHorde('hell', local) / HORROR.every);
      modeSkills('hell', local).forEach((k, i) => {
        expect(k, 'Hell ' + local).toHaveLength(5);
        expect(squadOf(k)).toHaveLength(1);
        expect(k.includes('poison') && k.includes('toxic'), 'Hell ' + local + ' boss ' + i).toBe(
          false,
        );
        // The rule bites: this boss's turn would have been Toxic Bomb, so it takes the next.
        if (k.includes('poison') && (b - 2 + i) % 3 === 0) {
          moved++;
          expect(squadOf(k)).toEqual(['howl']);
        }
      });
    }
    expect(moved, 'the rule is exercised').toBeGreaterThan(0);
  });

  it('a mini-boss never has one, at any horde', () => {
    let seen = 0;
    for (let n = 1; n <= 200; n++) {
      const bosses = hordeBosses(n, true);
      const s = newHorde(1, { ...setup(), hordeNumber: n, harder: true, timed: true, bosses });
      for (const b of s.bosses.filter((x) => x.elite)) {
        seen++;
        expect(squadOf(b.skills), 'Horde ' + n).toEqual([]);
        expect(b.skills).toHaveLength(1);
      }
    }
    expect(seen).toBeGreaterThan(50);
    // A list mixing the two leaves the mini-boss alone.
    const mixed = withSquadSkills(
      [
        { kind: 'brute', skills: ['roar'], wave: 5, hp: 4, elite: true },
        { kind: 'horror', skills: ['brood', 'roar'], wave: 10, hp: 4, elite: false },
      ],
      50,
    );
    expect(mixed[0]!.skills).toEqual(['roar']);
    expect(mixed[1]!.skills).toHaveLength(3);
  });

  it('"first boss only" counts real bosses: a mini-boss listed first never takes it', () => {
    const elite = { kind: 'brute', skills: ['roar'], wave: 5, hp: 4, elite: true } as const;
    const boss = (skills: BossSkill[]) =>
      ({ kind: 'horror', skills, wave: 10, hp: 4, elite: false }) as const;
    // Normal 20 (first boss only): the elite first, then two bosses; only the first boss gets one.
    const out = withSquadSkills(
      [{ ...elite, skills: ['roar'] }, boss(['brood', 'roar']), boss(['slab', 'plates'])],
      20,
    );
    expect(out[0]!.skills).toEqual(['roar']);
    expect(squadOf(out[1]!.skills)).toEqual(['toxic']);
    expect(squadOf(out[2]!.skills)).toEqual([]);
    // The rotation also counts real bosses: with an elite between them, boss 1 is still k = 1.
    const forty = withSquadSkills(
      [boss(['brood']), { ...elite, skills: ['roar'] }, boss(['slab'])],
      40,
    );
    expect(forty.map((b) => squadOf(b.skills))).toEqual([['fling'], [], ['toxic']]);
  });

  it('timed off: no squad skill at any horde, the bosses as hordeBosses has them', () => {
    for (let n = 10; n <= 200; n += 10) {
      const s = newHorde(1, { ...setup(), hordeNumber: n, harder: true });
      expect(s.bosses.map((b) => b.skills)).toEqual(hordeBosses(n, true).map((b) => b.skills));
      expect(JSON.stringify(s)).not.toMatch(/"(toxic|howl|fling)"/);
    }
  });
});

describe('Toxic Bomb', () => {
  const { radius, seconds, rate, flight } = BOSS_SKILL.toxic;
  it('has the design numbers', () => {
    expect(BOSS_SKILL.toxic).toEqual({
      every: 18,
      flight: 0.8,
      radius: 130,
      seconds: 4,
      rate: 0.05,
      break: 0.03,
    });
  });

  it('aims at the slot whose cloud covers the most survivors; ties go to the boss’s row, then the upper', () => {
    // Slots 100, 467 and 700 are all alone: the one nearest the boss's row (440) wins.
    const lone = lined('toxic');
    expect(toxicTarget(lone.s, lone.boss)).toEqual({ x: 420, y: 467 });
    // 400 and 480 are 80 px apart (both clouds cover two): 440 is 40 from each, so the upper.
    const pair = lined('toxic', 1, [400, 480, 700]);
    expect(toxicTarget(pair.s, pair.boss)).toEqual({ x: 420, y: 400 });
    // The boss a little lower: 480 is nearer.
    expect(toxicTarget(pair.s, { y: 470 })).toEqual({ x: 420, y: 480 });
    // A pair beats a nearer loner, and a downed survivor is not counted or aimed at.
    const crowd = lined('toxic', 1, [100, 130, 700]);
    expect(toxicTarget(crowd.s, { y: 700 })).toEqual({ x: 420, y: 130 });
    crowd.s.defenders[1]!.hp = 0;
    expect(toxicTarget(crowd.s, { y: 700 })).toEqual({ x: 420, y: 700 });
    for (const d of crowd.s.defenders) d.hp = 0;
    expect(toxicTarget(crowd.s, { y: 700 })).toBeNull();
  });

  it('winds up 1.2 s, throws a drum that lands 0.8 s later as a 130 px cloud for 4 s', () => {
    const { s, boss } = lined('toxic', 1);
    let t = run(s, 0.1);
    expect(windingUp(t, one(t, boss.id))).toBe('toxic');
    t = run(t, 0.95);
    expect(t.drums).toHaveLength(1);
    expect(t.drums![0]).toMatchObject({ x: 420, y: 467 });
    expect(t.drums![0]!.lands - t.drums![0]!.at).toBeCloseTo(flight, 9);
    expect(t.fumes).toBeUndefined();
    t = run(t, flight + 0.1);
    expect(t.drums).toBeUndefined();
    expect(t.fumes).toHaveLength(1);
    expect(t.fumes![0]!.until - t.fumes![0]!.at).toBeCloseTo(seconds, 9);
    expect(t.fumes![0]!.harmless).toBeUndefined();
    t = run(t, seconds);
    expect(t.fumes).toBeUndefined();
  });

  it('takes 5% of max HP a second straight off HP, inside 130 px only', () => {
    const { s } = lined('toxic');
    s.defenders.forEach((d, i) => {
      d.y = [440, 440 + radius - 1, 440 + radius + 5][i]!;
    });
    s.fumes = [{ x: 420, y: 440, at: 0, until: 99 }];
    const t = run(s, 1);
    const lost = (i: number): number => t.defenders[i]!.maxHp - t.defenders[i]!.hp;
    expect(lost(0)).toBeCloseTo(rate * t.defenders[0]!.maxHp * 30 * STEP, 6);
    expect(lost(1)).toBeCloseTo(rate * t.defenders[1]!.maxHp * 30 * STEP, 6);
    expect(lost(2)).toBe(0);
  });

  it('a pool and a cloud together take the stronger rate only; Gas Masks make either harmless', () => {
    const loss = (pool: boolean, cloud: boolean, masks: boolean): number => {
      const { s } = lined('toxic');
      s.defenders[0]!.y = 440;
      if (pool) s.pools = [{ x: 420, y: 440, at: 0, until: 99 }];
      if (cloud) s.fumes = [{ x: 420, y: 440, at: 0, until: 99 }];
      if (masks) s.taken = ['gas-masks'];
      const t = run(s, 1);
      return t.defenders[0]!.maxHp - t.defenders[0]!.hp;
    };
    const only = loss(false, true, false);
    expect(only).toBeGreaterThan(0);
    expect(loss(true, true, false)).toBeCloseTo(only, 9);
    expect(loss(true, false, false)).toBeCloseTo(only * (BOSS_SKILL.poison.rate / rate), 9);
    expect(loss(false, true, true)).toBeCloseTo(only * (1 - CARD.gasMasks.cut), 9);
    expect(loss(true, true, true)).toBeCloseTo(only * (1 - CARD.gasMasks.cut), 9);
  });

  it('Adrenaline reads a cloud tick as a pool tick', () => {
    const { s } = lined('toxic');
    s.defenders[0]!.y = 440;
    s.fumes = [{ x: 420, y: 440, at: 0, until: 99 }];
    s.taken = ['adrenaline-rush'];
    expect(s.rush).toBeUndefined();
    const t = tick(s, STEP);
    expect(t.rush).toBeDefined();
    expect(t.rush!.heavy).toBeUndefined();
  });

  it('counter: 3% of its max HP dealt in the wind-up breaks the throw, and the cloud hurts nobody', () => {
    const { s, boss } = lined('toxic', 1);
    let t = run(s, 0.1);
    expect(windingUp(t, one(t, boss.id))).toBe('toxic');
    const b = one(t, boss.id);
    const wasAt = b.horror!.next.toxic!;
    // 2.9% in one hit: not enough; a little more in another step breaks it.
    b.hp -= b.maxHp * 0.029;
    t = tick(t, STEP);
    expect(one(t, boss.id).horror!.next.toxic).toBe(wasAt);
    expect(t.fumes).toBeUndefined();
    one(t, boss.id).hp -= b.maxHp * 0.002;
    t = tick(t, STEP);
    const h = one(t, boss.id).horror!;
    expect(h.next.toxic).toBeCloseTo(t.time - STEP + BOSS_SKILL.toxic.every * clockScale(30), 9);
    expect(windingUp(t, one(t, boss.id))).toBeNull();
    expect(t.fumes).toHaveLength(1);
    expect(t.fumes![0]!.harmless).toBe(true);
    expect(Math.abs(t.fumes![0]!.x - one(t, boss.id).x)).toBeLessThan(5);
    // The wind-up is over and no drum ever flew; nobody takes a point from the cloud.
    t = run(t, 2.5);
    expect(t.drums).toBeUndefined();
    for (const d of t.defenders) expect(d.hp).toBe(d.maxHp);
  });

  it('damage outside the wind-up does not count, and each wind-up starts its count again', () => {
    const { s, boss } = lined('toxic', 5);
    one(s, boss.id).hp -= 1000 * 0.2;
    let t = run(s, 1);
    expect(t.fumes).toBeUndefined();
    expect(one(t, boss.id).horror!.drum).toBeUndefined();
    // 2% in the wind-up is not enough: the drum is thrown, and the count is cleared.
    t = run(t, 3.1);
    one(t, boss.id).hp -= 1000 * 0.02;
    t = run(t, 1);
    expect(t.drums).toHaveLength(1);
    expect(one(t, boss.id).horror!.drum).toBeUndefined();
  });

  it('throws nothing from the camp or at no one', () => {
    const empty = lined('toxic', 1);
    for (const d of empty.s.defenders) d.hp = 0;
    expect(run(empty.s, 1.5).drums).toBeUndefined();
    const camp = lined('toxic', 1);
    one(camp.s, camp.boss.id).x = 100;
    const t = run(camp.s, 1.5);
    expect(one(t, camp.boss.id).inCamp).toBe(true);
    expect(t.drums).toBeUndefined();
  });

  it('is cleared when the fight ends', () => {
    const { s } = lined('toxic', 1);
    const t = run(s, 1.2);
    expect(t.drums).toHaveLength(1);
    t.fumes = [{ x: 0, y: 0, at: 0, until: 99 }];
    t.flung = [];
    clearFight(t);
    expect(t.drums).toBeUndefined();
    expect(t.fumes).toBeUndefined();
    expect(t.flung).toBeUndefined();
  });
});

describe('Howl', () => {
  const { radius, stun, immune } = BOSS_SKILL.howl;
  it('has the design numbers', () => {
    expect(BOSS_SKILL.howl).toEqual({ every: 20, radius: 600, stun: 2, immune: 4 });
  });

  /** Boss at x 1000; survivors 540 px from it (in range), 660 px (out) and far out. */
  function howling() {
    const { s, boss } = lined('howl', 1);
    s.defenders[0]!.x = 1000 - (radius - 60);
    s.defenders[0]!.y = 440;
    s.defenders[1]!.x = 1000 - (radius + 60);
    s.defenders[1]!.y = 440;
    s.defenders[2]!.x = 100;
    one(s, boss.id).x = 1000;
    one(s, boss.id).y = 440;
    return { s, boss };
  }

  it('stuns every survivor within 600 px for 2 s and leaves the rest', () => {
    const { s, boss } = howling();
    let t = run(s, 0.1);
    expect(windingUp(t, one(t, boss.id))).toBe('howl');
    expect(t.defenders.some((d) => d.stunnedUntil !== undefined)).toBe(false);
    t = run(t, 1);
    const fired = one(t, boss.id).horror!.fired.howl!;
    const [a, b, c] = t.defenders;
    expect(a!.stunnedUntil! - fired).toBeCloseTo(stun, 9);
    expect(howled(t, a!)).toBe(true);
    expect(b!.stunnedUntil).toBeUndefined();
    expect(c!.stunnedUntil).toBeUndefined();
    t = run(t, stun + 0.1);
    expect(howled(t, t.defenders[0]!)).toBe(false);
  });

  it('a howl with nobody in range is wasted: nothing is stunned, the clock goes on', () => {
    const { s, boss } = howling();
    s.defenders[0]!.x = 100;
    const t = run(s, 1.3);
    expect(one(t, boss.id).horror!.fired.howl).toBeDefined();
    for (const d of t.defenders) {
      expect(d.stunnedUntil).toBeUndefined();
      expect(d.stunImmuneUntil).toBeUndefined();
    }
    expect(one(t, boss.id).horror!.next.howl!).toBeGreaterThan(t.time + 10);
  });

  it('a stunned survivor fires nothing, but its reload runs on; the others fire', () => {
    const s = quiet(30);
    // Two survivors, each on a post (only a survivor on a post fires).
    const spare = standing(setup().roster[1]!, s.posts[1]!, 1);
    s.posts[1]!.defenderId = spare.id;
    s.defenders.push(spare);
    const [a, b] = s.defenders;
    for (const d of [a!, b!]) d.nextShotAt = 0;
    enemy(s, { x: 700, y: 360, hp: 1e6, maxHp: 1e6, stunnedUntil: 1e9 });
    a!.stunnedUntil = 3;
    a!.ammo.primary = 0;
    a!.reloadedAt.primary = 0.5;
    b!.ammo.primary = 5;
    const t = run(s, 1);
    const full = t.defenders[0]!.ammo.primary;
    expect(full, 'its reload finished while it was stunned').toBeGreaterThan(0);
    expect(t.defenders[0]!.nextShotAt, 'it has not fired').toBe(0);
    expect(t.defenders[1]!.ammo.primary, 'the other survivor shot').toBeLessThan(5);
    // Stun over: it fires.
    const u = run(t, 2.1);
    expect(u.defenders[0]!.ammo.primary).toBeLessThan(full);
  });

  it('a stunned survivor throws nothing', () => {
    const throwing = (stunned: boolean): number => {
      const s = held(quiet(30), 'toxin-canister');
      s.nextThrowAt = 0;
      enemy(s, { x: 700, y: 360, hp: 1e6, maxHp: 1e6, stunnedUntil: 1e9 });
      if (stunned) s.defenders[0]!.stunnedUntil = 5;
      return tick(s, STEP).grenades.length;
    };
    expect(throwing(false)).toBe(1);
    expect(throwing(true)).toBe(0);
  });

  it('immune for 4 s after a stun ends: a howl in that time does nothing, a later one stuns', () => {
    const { s, boss } = howling();
    let t = run(s, 1.2);
    const first = t.defenders[0]!.stunnedUntil!;
    expect(t.defenders[0]!.stunImmuneUntil! - first).toBeCloseTo(immune, 9);
    const again = (): void => {
      one(t, boss.id).horror!.next.howl = t.time + 0.01;
      t = run(t, 0.1);
    };
    // A second howl while it is stunned, and one 3 s after the stun: nothing changes.
    again();
    expect(t.defenders[0]!.stunnedUntil).toBe(first);
    t = run(t, first + 3 - t.time);
    again();
    expect(t.defenders[0]!.stunnedUntil).toBe(first);
    // Past the immunity it stuns again.
    t = run(t, first + immune - t.time + 0.1);
    again();
    expect(t.defenders[0]!.stunnedUntil!).toBeGreaterThan(first + immune);
  });

  it('player skills are not held: a stunned squad’s Airstrike cooldown runs as ever', () => {
    const { s } = howling();
    for (const d of s.defenders) d.stunnedUntil = 1e9;
    s.cooldowns.airstrike = 2;
    const t = run(s, 1);
    expect(t.cooldowns.airstrike).toBe(2);
  });
});

describe('Fling', () => {
  const { reach, flight, damage } = BOSS_SKILL.fling;
  it('has the design numbers (150 is a Swollen’s wall hit)', () => {
    expect(BOSS_SKILL.fling).toEqual({ every: 14, reach: 120, flight: 0.8, damage: 150 });
    expect(damage).toBe(SWOLLEN.wall);
  });

  /** A boss at (1400, 440) (row 5), a still plain enemy gap px to its left. */
  function grabbing(gap = 50, nextAt = 1) {
    const { s, boss } = lined('fling', nextAt);
    // A wall that stands in every row of the first layer, and holds a 150 hit.
    for (const seg of s.layers[0]!.segments) seg.hp = seg.maxHp = 800;
    const prey = enemy(s, {
      x: 1400 - gap,
      y: 440,
      hp: 77,
      maxHp: 100,
      stunnedUntil: 1e9,
      nextAttackAt: 1e9,
    });
    return { s, boss, prey };
  }

  it('lifts the nearest plain enemy within 120 px: never a boss, elite, Swollen or one in the camp', () => {
    const { s, boss, prey } = grabbing(100);
    const swollen = enemy(s, { x: 1400 - 60, y: 440, kind: 'swollen' });
    const elite = enemy(s, { x: 1400 - 40, y: 440, kind: 'brute' });
    elite.elite = true;
    const camp = enemy(s, { x: 1400 - 30, y: 440, inCamp: true });
    horror(s, 'roar', { x: 1400 - 20, y: 440 });
    const horrorOf = (): Enemy => one(s, boss.id);
    expect(flingTarget(s, horrorOf())).toBe(prey);
    swollen.kind = 'shambler';
    expect(flingTarget(s, horrorOf())).toBe(swollen);
    elite.kind = 'shambler';
    delete elite.elite;
    camp.inCamp = false;
    expect(flingTarget(s, horrorOf())).toBe(camp);
    // Out of reach: nothing; a dead one is not taken.
    for (const e of [camp, swollen, elite, prey]) e.x = 1400 - reach - 1;
    expect(flingTarget(s, horrorOf())).toBeNull();
    prey.x = 1400 - reach;
    expect(flingTarget(s, horrorOf())).toBe(prey);
    prey.hp = 0;
    expect(flingTarget(s, horrorOf())).toBeNull();
  });

  it('winds up 1.2 s with the enemy lifted, throws it, and it is out of the field in flight', () => {
    const { s, boss, prey } = grabbing();
    let t = run(s, 0.1);
    expect(windingUp(t, one(t, boss.id))).toBe('fling');
    expect(one(t, boss.id).horror!.grab).toBe(prey.id);
    t = run(t, 1.3);
    expect(t.flung).toHaveLength(1);
    expect(t.flung![0]!.lands - t.flung![0]!.at).toBeCloseTo(flight, 9);
    // Untargetable: it is not among the enemies at all while it flies.
    expect(t.enemies.some((e) => e.id === prey.id)).toBe(false);
    expect(t.flung![0]!.enemy.id).toBe(prey.id);
    const h = one(t, boss.id).horror!;
    expect(h.grab).toBeUndefined();
    expect(h.next.fling! - h.fired.fling!).toBeCloseTo(BOSS_SKILL.fling.every * clockScale(30), 9);
  });

  it('lands at the wall’s face with its HP and statuses, 150 off the segment', () => {
    const { s, prey } = grabbing();
    const before = wallTarget(s, 5)!.segment.hp;
    let t = run(s, 1.4);
    expect(t.flung).toHaveLength(1);
    expect(wallTarget(t, 5)!.segment.hp, 'nothing hit yet').toBe(before);
    t = run(t, flight + 0.2);
    expect(t.flung).toBeUndefined();
    const e = one(t, prey.id);
    const target = wallTarget(t, 5)!;
    expect(e.x).toBe(target.layer.x + WALL.depth);
    expect(e.y).toBe((target.segment.index + 0.5) * SEGMENT_HEIGHT);
    expect(e.hp).toBe(77);
    expect(e.maxHp).toBe(100);
    expect(e.stunnedUntil).toBe(1e9);
    expect(e.inCamp).toBe(false);
    expect(target.segment.index).toBe(5);
    expect(target.segment.hp).toBeCloseTo(before - damage, 9);
  });

  it('lands past the Barbed Wire: the wire is untouched and the enemy stands inside its band', () => {
    const { s, prey } = grabbing();
    const wired = held(s, 'barbed-wire');
    const wire = barbedWire(wired)!;
    const rows = JSON.stringify(wired.wire);
    const t = run(wired, 1.4 + flight + 0.2);
    const e = one(t, prey.id);
    expect(e.x).toBeLessThan(wire.from);
    expect(JSON.stringify(t.wire)).toBe(rows);
    expect(e.hp).toBe(77);
  });

  it('flies over a lit slick and a Tar Moat: neither touches it in the air, the slick never does', () => {
    const { s, prey } = grabbing();
    const tarred = held(s, 'tar-moat');
    // A lit slick across the flight line (not under the landing spot), and a full moat.
    tarred.slicks.push({ x: 900, y: 440, at: 0, until: 99, litAt: 0 });
    tarred.moat = {};
    let t = run(tarred, 1.4);
    expect(t.flung).toHaveLength(1);
    // In the air it is out of the field: nothing is stepping into the moat, nothing burns it.
    expect(t.moat!.touchedAt).toBeUndefined();
    expect(t.flung![0]!.enemy.hp).toBe(77);
    expect(t.flung![0]!.enemy.burnUntil).toBeUndefined();
    t = run(t, flight + 0.1);
    // It lands at the wall's face, whole; the slick it flew over has not lit it.
    const e = one(t, prey.id);
    expect(e.hp).toBe(77);
    expect(e.burnUntil).toBeUndefined();
    expect(e.x).toBe(wallTarget(t, 5)!.layer.x + WALL.depth);
  });

  it('two Fling bosses winding up together never take the same enemy', () => {
    const s = quiet(30);
    for (const seg of s.layers[0]!.segments) seg.hp = seg.maxHp = 800;
    const a = horror(s, 'fling', { x: 1400, y: 440 }, { nextAt: 1 });
    const b = horror(s, 'fling', { x: 1400, y: 520 }, { nextAt: 1 });
    const prey = enemy(s, {
      x: 1350,
      y: 480,
      hp: 77,
      maxHp: 100,
      stunnedUntil: 1e9,
      nextAttackAt: 1e9,
    });
    const before = wallTarget(s, 5)!.segment.hp;
    let t = run(s, 0.1);
    const grabs = [a, b].map((x) => one(t, x.id).horror!.grab);
    expect(grabs.filter((g) => g === prey.id)).toHaveLength(1);
    expect(grabs.filter((g) => g === undefined)).toHaveLength(1);
    // The second boss holds ready; only one throw, one landing, one copy, one 150 hit.
    t = run(t, 1.4);
    expect(t.flung).toHaveLength(1);
    t = run(t, flight + 0.2);
    expect(t.enemies.filter((e) => e.id === prey.id)).toHaveLength(1);
    expect(wallTarget(t, 5)!.segment.index).toBe(5);
    expect(wallTarget(t, 5)!.segment.hp).toBeCloseTo(before - damage, 9);
    // A direct double throw is refused too.
    const u = quiet(30);
    const c = horror(u, 'fling', { x: 1400, y: 440 }, { nextAt: 1 });
    const p = enemy(u, { x: 1350, y: 440, stunnedUntil: 1e9 });
    c.horror!.grab = p.id;
    u.flung = [{ enemy: p, fromX: 1, fromY: 1, at: 0, lands: 5, row: 5 }];
    u.enemies = u.enemies.filter((e) => e.id !== p.id);
    expect(flingTarget(u, c)).toBeNull();
  });

  it('a boss or its prey inside the camp at the throw: no throw, the clock starts over', () => {
    for (const who of ['boss', 'prey'] as const) {
      const { s, boss, prey } = grabbing();
      let t = run(s, 0.5);
      expect(one(t, boss.id).horror!.grab).toBe(prey.id);
      (who === 'boss' ? one(t, boss.id) : one(t, prey.id)).inCamp = true;
      // Keep the flag set through the step it matters in: move them inside every wall.
      const inside = who === 'boss' ? one(t, boss.id) : one(t, prey.id);
      inside.x = 100;
      t = run(t, 1);
      expect(t.flung, who).toBeUndefined();
      const h = one(t, boss.id).horror!;
      expect(h.grab, who).toBeUndefined();
      expect(h.next.fling!, who).toBeGreaterThan(t.time + 5);
    }
  });

  it('turrets and the wall gun keep firing on a Howl-stunned squad', () => {
    let base = newBase();
    const r = buildTurret(
      base,
      { scrap: 999, wood: 999, metal: 0, concrete: 0 } as never,
      true,
      'tower',
      0,
      5,
    );
    if (!r.ok) throw new Error(r.code);
    base = r.base;
    const s = held(quiet(30, { base }), 'wall-machine-gun');
    s.gunDps = 12;
    for (const d of s.defenders) d.stunnedUntil = 1e9;
    enemy(s, { x: 600, y: 440, hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9 });
    const owners = new Set<string>();
    let t = s;
    for (let i = 0; i < 90; i++) {
      t = tick(t, STEP);
      for (const sh of t.shots) owners.add(sh.owner);
    }
    expect(owners.has(WALL_GUN), 'wall gun').toBe(true);
    expect(
      [...owners].some((o) => o.startsWith('turret:') && o !== WALL_GUN),
      'turret',
    ).toBe(true);
    expect(owners.has('a'), 'the stunned survivor does not fire').toBe(false);
  });

  it('holds ready with nothing in reach and winds up the step a plain enemy is within 120 px', () => {
    const { s, boss } = lined('fling', 1);
    let t = run(s, 3);
    for (let i = 0; i < 20; i++) {
      t = tick(t, STEP);
      expect(windingUp(t, one(t, boss.id)), 'no tell while it holds').toBeNull();
    }
    expect(one(t, boss.id).horror!.hold).toBe(true);
    expect(t.flung).toBeUndefined();
    // One just outside 120 px, then one just inside: only the step it is inside winds up.
    const prey = enemy(t, {
      x: one(t, boss.id).x - reach - 3,
      y: 440,
      stunnedUntil: 1e9,
      nextAttackAt: 1e9,
    });
    t = tick(t, STEP);
    expect(windingUp(t, one(t, boss.id))).toBeNull();
    one(t, prey.id).x = one(t, boss.id).x - reach + 0.5;
    t = tick(t, STEP);
    expect(windingUp(t, one(t, boss.id))).toBe('fling');
    expect(one(t, boss.id).horror!.grab).toBe(prey.id);
    expect(one(t, boss.id).horror!.hold).toBeUndefined();
    t = run(t, BOSS_SKILL.windUp + 0.1);
    expect(t.flung).toHaveLength(1);
  });

  it('counter: the grabbed enemy dying in the wind-up cancels the throw and restarts the clock', () => {
    const { s, boss, prey } = grabbing();
    let t = run(s, 0.5);
    expect(one(t, boss.id).horror!.grab).toBe(prey.id);
    one(t, prey.id).hp = 0;
    t = tick(t, STEP);
    const h = one(t, boss.id).horror!;
    expect(h.grab).toBeUndefined();
    expect(windingUp(t, one(t, boss.id))).toBeNull();
    expect(h.next.fling).toBeCloseTo(t.time - STEP + BOSS_SKILL.fling.every * clockScale(30), 9);
    t = run(t, 3);
    expect(t.flung).toBeUndefined();
    expect(one(t, boss.id).horror!.fired.fling).toBeUndefined();
  });

  it('is not used with the walls down: it holds, with no tell, and winds up once one stands', () => {
    const { s, boss } = grabbing();
    for (const l of s.layers) for (const seg of l.segments) seg.hp = 0;
    let t = run(s, 3);
    expect(windingUp(t, one(t, boss.id))).toBeNull();
    expect(t.flung).toBeUndefined();
    expect(one(t, boss.id).horror!.hold).toBe(true);
    const seg = t.layers[0]!.segments.find((g) => g.maxHp > 0)!;
    seg.hp = seg.maxHp;
    t = tick(t, STEP);
    expect(windingUp(t, one(t, boss.id))).toBe('fling');
  });

  it('the wall falling in the wind-up: no throw, the enemy is let go, the clock goes on', () => {
    const { s, boss, prey } = grabbing();
    let t = run(s, 0.5);
    for (const l of t.layers) for (const seg of l.segments) seg.hp = 0;
    t = run(t, 1);
    expect(t.flung).toBeUndefined();
    expect(one(t, prey.id)).toBeDefined();
    expect(one(t, boss.id).horror!.grab).toBeUndefined();
  });

  it('a thrown enemy in the air at 0:00 still has to land and die before the win', () => {
    const s = quiet(1);
    s.bosses = [];
    s.time = s.timed!.seconds + 1;
    expect(timedWon(s)).toBe(true);
    s.flung = [
      {
        enemy: { ...enemy(s, {}), id: 99 },
        fromX: 600,
        fromY: 360,
        at: s.time,
        lands: s.time + 1,
        row: 4,
      },
    ];
    s.enemies = [];
    expect(timedWon(s)).toBe(false);
    const t = run(s, 1.2);
    expect(t.flung).toBeUndefined();
    expect(t.enemies.map((e) => e.id)).toEqual([99]);
    expect(t.outcome).toBe('fighting');
  });
});

describe('stun and Suppressing Fire on each squad skill', () => {
  /** A boss with the skill clocked at nextAt, prey beside it for Fling, quiet survivors. */
  function boss(skill: BossSkill, nextAt: number) {
    const { s, boss: b } = lined(skill, nextAt);
    enemy(s, { x: 1350, y: 440, stunnedUntil: 1e9, nextAttackAt: 1e9 });
    return { s, id: b.id };
  }
  for (const skill of BOSS_SQUAD_SKILLS) {
    it(skill + ': a stun hides the wind-up and holds the clock', () => {
      const { s, id } = boss(skill, 1);
      one(s, id).stunnedUntil = 1e9;
      const t = run(s, 3);
      const h = one(t, id).horror!;
      expect(windingUp(t, one(t, id))).toBeNull();
      expect(h.next[skill]!).toBeCloseTo(1 + 3, 6);
      expect(h.fired[skill]).toBeUndefined();
      expect(t.drums).toBeUndefined();
      expect(t.flung).toBeUndefined();
      expect(t.defenders.every((d) => d.stunnedUntil === undefined)).toBe(true);
    });

    it(skill + ': Suppressing Fire stretches the clock and the wind-up', () => {
      // Clock running: 30 steps under fire push it back by the recharge share of a second.
      const { s, id } = boss(skill, 5);
      one(s, id).fireUntil = 1e9;
      const t = run(s, 1);
      expect(one(t, id).horror!.next[skill]!).toBeCloseTo(5 + CARD.suppress.recharge, 6);
      // Winding up: the tell stretches, and the stretch is kept in longer.
      const w = boss(skill, 1);
      one(w.s, w.id).fireUntil = 1e9;
      const u = run(w.s, 0.5);
      expect(one(u, w.id).horror!.longer?.[skill] ?? 0).toBeGreaterThan(0);
      expect(windingUp(u, one(u, w.id))).toBe(skill);
    });
  }
});

describe('Gas Masks’ offer rule', () => {
  const pooled = (skills: BossSkill[]): HordeState => {
    const s = newHorde(1, { ...setup(), cards: [...SQUAD_CARDS, ...MODE_CARDS] });
    s.bosses = [{ kind: 'horror', skills, wave: 1, hp: 1, elite: false, id: null }];
    return s;
  };
  it('Poison pool or Toxic Bomb; not Howl, Fling or neither', () => {
    expect(eligible(pooled(['poison']), 'gas-masks')).toBe(true);
    expect(eligible(pooled(['roar', 'toxic']), 'gas-masks')).toBe(true);
    expect(eligible(pooled(['roar', 'howl']), 'gas-masks')).toBe(false);
    expect(eligible(pooled(['roar', 'fling']), 'gas-masks')).toBe(false);
    expect(eligible(pooled(['roar']), 'gas-masks')).toBe(false);
  });
});

describe('with timed off nothing is added', () => {
  it('a wave-path boss fight carries no squad key and no scaled clock', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 50, harder: true });
    s.toSpawn = 0;
    for (const d of s.defenders) d.nextShotAt = 1e9;
    const boss = horror(s, ['charge', 'roar'], {}, { nextAt: 1 });
    const t = run(s, 1.1);
    const h = one(t, boss.id).horror!;
    expect(h.next.charge! - h.fired.charge!).toBeCloseTo(HORROR.charge.every, 9);
    expect(h.next.roar! - h.fired.roar!).toBeCloseTo(BOSS_SKILL.roar.every, 9);
    expect(JSON.stringify(t)).not.toMatch(/"(drums|fumes|flung|stunImmuneUntil|drum|grab|hold)":/);
    expect(t.defenders.every((d) => !('stunnedUntil' in d))).toBe(true);
  });
});
