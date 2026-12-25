// Fixtures shared by the core tests; never imported by game code.
import { newBase, segmentMaxHp, spotOf, type Base, type SegmentKind } from './base.ts';
import {
  MAX_CONDITION,
  PERK_IDS,
  RESEARCH,
  SEGMENTS,
  STEP,
  TIMED_SKILLS,
  TRAP_DURABILITY,
  WALK_SPOTS,
  type BossSkill,
  type PerkId,
  type PostKind,
  type ResearchId,
  type SkillId,
  type Tier,
  type TrapKind,
  type TurretMount,
} from './data.ts';
import { newHorde, tick } from './horde.ts';
import { themeOf } from './themes.ts';
import type { Enemy, HordeSetup, HordeState, HorrorClock } from './hordetypes.ts';
import type { GameState } from './game.ts';
import type { Loadout } from './loadout.ts';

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

/** `game` with research node `id` done: its wall tier or perk with it, nothing paid. */
export function researched(game: GameState, id: ResearchId): GameState {
  const { tier } = RESEARCH[id];
  const perk = (PERK_IDS as readonly string[]).includes(id) ? (id as PerkId) : null;
  return {
    ...game,
    research: [...game.research, id],
    tiers: tier && !game.tiers.includes(tier) ? [...game.tiers, tier] : game.tiers,
    perkLevels: perk
      ? { ...game.perkLevels, [perk]: Math.max(1, game.perkLevels[perk]) }
      : game.perkLevels,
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
 * the wave fight the engine tests run on. `skills` are the ones it brings.
 */
export function fieldHorde(
  game: GameState,
  seed: number,
  defenderId = game.roster[0]!.id,
  postId = 0,
  startedAt = 0,
  skills: SkillId[] = [],
): HordeState {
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
    bank: game.power.bank,
    startedAt,
    skills,
    perks: game.perks,
    perkLevels: game.perkLevels,
    research: game.research,
  });
}

/** A full-game boss horde's one Broodmother (ID-024), as `HordeState.bosses` holds it once it came. */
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
