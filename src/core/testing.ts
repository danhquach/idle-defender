// Fixtures shared by the core tests; never imported by game code.
import { newBase, segmentMaxHp, spotOf, type Base, type SegmentKind } from './base.ts';
import {
  MAX_CONDITION,
  PERKS,
  SEGMENTS,
  STEP,
  TIMED_SKILLS,
  TRAP_DURABILITY,
  WALK_SPOTS,
  type BossSkill,
  type PerkId,
  type PostKind,
  START_PERK,
  type ResearchId,
  type SkillId,
  type Tier,
  type TrapKind,
  type TurretMount,
} from './data.ts';
import { newHorde, tick } from './horde.ts';
import { themeOf } from './themes.ts';
import { jobFor } from './jobs.ts';
import type { Enemy, HordeSetup, HordeState, HorrorClock } from './hordetypes.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import type { Loadout } from './loadout.ts';

// The three starting survivors the core tests play with: one per profession, each with a pistol.
const CREW: readonly Pick<RosterDefender, 'id' | 'name' | 'loadout'>[] = [
  { id: 'bob', name: 'Bob', loadout: { primary: 'pistol', secondary: null, item: null } },
  { id: 'jack', name: 'Jack', loadout: { primary: 'pistol', secondary: 'knife', item: null } },
  { id: 'john', name: 'John', loadout: { primary: 'pistol', secondary: 'toolkit', item: null } },
];

/** A new game with Bob, Jack and John in place of the one recruit. */
export function crewGame(seed = 0): GameState {
  const game = newGame(seed);
  return {
    ...game,
    roster: CREW.map((d) => ({
      ...d,
      loadout: { ...d.loadout },
      xp: 0,
      job: jobFor(d.id),
      injuredUntil: null,
    })),
    camp: { ...game.camp, recruits: 0 },
  };
}

/**
 * `s` with nothing of its own left to come: all its enemies counted as sent and no boss, so a
 * test places every enemy by hand. It is won only once the clock is out. Changes `s`.
 */
export function noSpawns(s: HordeState): HordeState {
  s.timed.sent = s.timed.total;
  s.toSpawn = 0;
  s.bosses = [];
  return s;
}

/** Moves `s`'s clock to `t` s (its end by default), its fight time left alone. Changes `s`. */
export function atClock(s: HordeState, t = s.timed.seconds): HordeState {
  s.timed.skip = t - s.time;
  return s;
}

/** Moves `s`'s clock so the next step takes it into its next stage. Changes `s`. */
export const toNextStage = (s: HordeState): HordeState =>
  atClock(s, (s.wave * s.timed.seconds) / s.waveCount - STEP / 2);

/**
 * `s` as the golden digests were recorded: the fields ID-382 removed, at the values every
 * shipped fight had them and where they stood, so the recorded digests still hold.
 */
export function asRecorded(s: HordeState): object {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(s)) {
    if (key === 'timed') out.harder = true;
    if (key === 'skillPower') out.freeSkills = { power: value };
    else if (key === 'injured')
      out.injured = s.injured.map(({ defender, postId, at, ...rest }) => ({
        defender,
        postId,
        at,
        offered: false,
        ...rest,
      }));
    else out[key] = value;
    if (key === 'fallingFor') out.replace = null;
    if (key === 'toSpawn') Object.assign(out, { nextSpawnAt: 0, breakUntil: 0 });
    if (key === 'freeWave') Object.assign(out, { cash: 0, cashRate: 0 });
    if (key === 'mutantKills') out.buffs = { adrenaline: 0, overdrive: 0 };
  }
  return out;
}

/** A pistol and nothing else: a Gunner. */
export const pistol = (): Loadout => ({ primary: 'pistol', secondary: null, item: null });

/** Horde 1 on the starting base, three pistol defenders a, b, c, starting with a on post 0, a bank of 600. */
export function setup(): HordeSetup {
  return {
    hordeNumber: 1,
    roster: [
      { id: 'a', name: 'A', loadout: pistol() },
      { id: 'b', name: 'B', loadout: pistol() },
      { id: 'c', name: 'C', loadout: pistol() },
    ],
    startDefenderId: 'a',
    base: newBase(),
    startPostId: 0,
    bank: 600,
    startedAt: 0,
    skills: [],
    perks: [],
  };
}

/** `s` ticked a step at a time until every bullet in flight has landed or fallen (at most 2 s). */
export function landed(s: HordeState): HordeState {
  let t = s;
  for (let i = 0; i < 60 && t.bullets.length > 0; i++) t = tick(t, STEP);
  return t;
}

/** Adds a shambler to `s` (x 600, y 360 — level with post 0 — and 20 HP unless overridden). */
export function enemy(s: HordeState, e: Partial<Enemy>): Enemy {
  const made: Enemy = {
    id: s.nextEnemyId++,
    kind: 'shambler',
    x: 600,
    y: 360,
    hp: 20,
    maxHp: 20,
    nextAttackAt: 0,
    inCamp: false,
    stunnedUntil: 0,
    vx: 0,
    vy: 0,
    climbUntil: 0,
    climbed: false,
    ...e,
  };
  s.enemies.push(made);
  return made;
}

/** What a test's fight runs on besides the game; a test that wants its own sets them. */
export interface FieldExtras {
  base: Base;
  research: ResearchId[];
  perks: PerkId[];
  perkLevels: Partial<Record<PerkId, number>>;
  /** The bank the fight draws on. */
  bank: number;
}
export type FieldGame = GameState & FieldExtras;

/** `game` on the starting base with the starting perk and the two starting batteries' charge. */
export function fieldGame(game: GameState & Partial<FieldExtras> = crewGame()): FieldGame {
  return {
    base: newBase(),
    research: [],
    perks: [START_PERK],
    perkLevels: { [START_PERK]: 1 },
    bank: 120,
    ...game,
  };
}

/** `game` with research `id` done: its perk at level 1 with it. */
export function researched(game: GameState, id: ResearchId): FieldGame {
  const g = fieldGame(game);
  const perk = Object.hasOwn(PERKS, id) ? (id as PerkId) : null;
  return {
    ...g,
    research: [...g.research, id],
    perkLevels: perk
      ? { ...g.perkLevels, [perk]: Math.max(1, g.perkLevels[perk] ?? 0) }
      : g.perkLevels,
  };
}

// Base fixtures: they place a piece where a test wants it, with no cost and no checks.

/** `base` with a full segment at (`column`, `row`), its layer added if needed. */
export function withSegment(
  base: Base,
  column: number,
  row: number,
  kind: SegmentKind = 'wall',
  tier: Tier = 'wood',
): Base {
  const b = structuredClone(base);
  let layer = b.layers.find((l) => l.column === column);
  if (!layer) {
    layer = { column, slots: Array.from({ length: SEGMENTS }, () => null) };
    b.layers.push(layer);
    b.layers.sort((x, y) => x.column - y.column);
  }
  const hp = segmentMaxHp(kind, tier);
  layer.slots[row] = { kind, tier, hp, maxHp: hp };
  return b;
}

/** The order a base keeps its posts and turrets in, which gives them their ids in a fight. */
const bySpot = (
  x: { column: number; row: number; spot?: number; on: string },
  y: typeof x,
): number =>
  x.column - y.column || x.on.localeCompare(y.on) || x.row - y.row || spotOf(x) - spotOf(y);

/** `base` with a post. */
export function withPost(base: Base, kind: PostKind, column: number, row: number, spot = 0): Base {
  const b = structuredClone(base);
  b.posts.push({ kind, column, row, ...(spot > 0 ? { spot } : {}) });
  b.posts.sort((x, y) => bySpot({ ...x, on: x.kind }, { ...y, on: y.kind }));
  return b;
}

/** `base` with an Auto-turret. */
export function withTurret(
  base: Base,
  mount: TurretMount,
  column: number,
  row: number,
  spot = 0,
): Base {
  const b = structuredClone(base);
  b.turrets.push({
    mount,
    column,
    row,
    ...(spot > 0 ? { spot } : {}),
    condition: MAX_CONDITION,
  });
  b.turrets.sort((x, y) => bySpot({ ...x, on: x.mount }, { ...y, on: y.mount }));
  return b;
}

/** `base` with a trap in the strip's cell `row`. */
export function withTrap(base: Base, kind: TrapKind, row: number): Base {
  const b = structuredClone(base);
  b.traps.push({ kind, row, durability: TRAP_DURABILITY });
  b.traps.sort((x, y) => x.row - y.row);
  return b;
}

/** `base` with a wall-walk post on every free spot of layer `column`'s segments, top to bottom. */
export function linedWall(base: Base, column = 0): Base {
  let b = base;
  const taken = (row: number, spot: number): boolean =>
    [
      ...b.posts.map((p) => ({ ...p, on: p.kind })),
      ...b.turrets.map((t) => ({ ...t, on: t.mount })),
    ].some(
      (p) => p.on === 'wall-walk' && p.column === column && p.row === row && spotOf(p) === spot,
    );
  base.layers
    .find((l) => l.column === column)!
    .slots.forEach((seg, row) => {
      if (!seg) return;
      for (let spot = 0; spot < WALK_SPOTS; spot++) {
        if (!taken(row, spot)) b = withPost(b, 'wall-walk', column, row, spot);
      }
    });
  return b;
}

/**
 * The next horde on `game`'s own base and posts, everyone on the roster standing by:
 * the fight the engine tests run on. `skills` are the ones it brings.
 */
export function fieldHorde(
  from: GameState & Partial<FieldExtras>,
  seed: number,
  defenderId = from.roster[0]!.id,
  postId = 0,
  startedAt = 0,
  skills: SkillId[] = [],
): HordeState {
  const game = fieldGame(from);
  const theme = themeOf(game);
  return newHorde(seed, {
    hordeNumber: game.hordeNumber,
    ...(theme ? { theme } : {}),
    roster: game.roster.map(({ id, name, loadout, xp }) => ({
      id,
      name,
      loadout: { ...loadout },
      xp,
    })),
    startDefenderId: defenderId,
    base: game.base,
    startPostId: postId,
    bank: game.bank,
    startedAt,
    skills,
    perks: game.perks,
    perkLevels: game.perkLevels,
    research: game.research,
  });
}

/** One Broodmother (ID-024), as `HordeState.bosses` holds it once it came. */
export const BROOD_BOSS: HordeState['bosses'] = [
  { kind: 'horror', skills: ['brood'], stage: 10, hp: 1, elite: false, id: 0 },
];

/**
 * Adds a 1000 HP Mutated Horror far out in the field with `skills`, its clock as given:
 * `nextAt` is when each timed skill first goes off.
 */
export function horror(
  s: HordeState,
  skills: BossSkill | BossSkill[],
  e: Partial<Enemy> = {},
  clock: Partial<HorrorClock> & { nextAt?: number } = {},
): Enemy {
  const list = Array.isArray(skills) ? skills : [skills];
  const { nextAt = 1, ...rest } = clock;
  const made = enemy(s, { kind: 'horror', x: 1400, y: 400, hp: 1000, maxHp: 1000, ...e });
  made.horror = {
    boss: 0,
    skills: list,
    // Enrage has no clock until its boss is hurt (ID-222), as in a fight.
    next: Object.fromEntries(
      list.filter((k) => TIMED_SKILLS.includes(k) && k !== 'enrage').map((k) => [k, nextAt]),
    ),
    fired: {},
    chargeUntil: 0,
    charged: false,
    hitAt: 0,
    seenHp: made.hp,
    broods: 0,
    platesOff: false,
    ...rest,
  };
  return made;
}
