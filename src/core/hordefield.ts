// Where things are on the field (ID-331): radius, wall front, segments, breaches, placement.
import { ELITE, ENEMIES, type EnemyKind, FIELD, SEGMENT_HEIGHT, SEGMENTS, WALL } from './data.ts';
import { clockOf, timedHp, timedScale } from './timedhorde.ts';
import { enemyHp } from './waves.ts';
import type { Enemy, HordeState } from './hordetypes.ts';

/** An enemy's body radius: its kind's, `ELITE.size` times that for a mini-boss (ID-099). */
export const radiusOf = (e: Pick<Enemy, 'kind' | 'elite'>): number =>
  ENEMIES[e.kind].radius * (e.elite ? ELITE.size : 1);

/** A new enemy of `kind` at `(x, y)` with this wave's HP (a timed horde's flat HP, ID-336). */
export function place(s: HordeState, kind: EnemyKind, x: number, y: number): Enemy {
  const hp = s.timed
    ? timedHp(kind, s.hordeNumber, timedScale(s))
    : enemyHp(kind, s.hordeNumber, s.wave, s.hpScale);
  const e: Enemy = {
    id: s.nextEnemyId++,
    kind,
    wave: s.wave,
    x,
    y,
    hp,
    maxHp: hp,
    nextAttackAt: 0,
    inCamp: false,
    stunnedUntil: 0,
    vx: 0,
    vy: 0,
    climbUntil: 0,
    climbed: false,
    // Every optional field up front, in one order (ID-142): enemies that gained them in
    // different orders mid-fight took many hidden shapes, and every read of `e.x` slowed.
    horror: undefined,
    elite: undefined,
    roarUntil: undefined,
    burnUntil: undefined,
    burnDps: undefined,
    toxUntil: undefined,
    toxDps: undefined,
    toxBurst: undefined,
    bleeds: undefined,
    dazedUntil: undefined,
    shockUntil: undefined,
    pushedAt: undefined,
    pushed: undefined,
    knocked: undefined,
    knockedBy: undefined,
    burnt: undefined,
    fireUntil: undefined,
  };
  s.enemies.push(e);
  return e;
}

/** The x of the wall's front (ID-101): the outermost built layer's face; with none built, the outermost layer's. */
export function wallFront(s: Pick<HordeState, 'layers'>): number {
  const built = s.layers.filter((l) => l.segments.some((seg) => seg.kind !== null));
  const ls = built.length > 0 ? built : s.layers;
  return ls.length > 0 ? Math.max(...ls.map((l) => l.x)) + WALL.depth : 0;
}

/** Whether some layer has a segment built, standing or not (the wall's outer face exists). */
export const hasWall = (s: Pick<HordeState, 'layers'>): boolean =>
  s.layers.some((l) => l.segments.some((seg) => seg.kind !== null));

export const segmentAt = (y: number): number =>
  Math.min(SEGMENTS - 1, Math.max(0, Math.floor(y / SEGMENT_HEIGHT)));

/**
 * Records each layer `e` (from outside) crossed this step, the first time any enemy
 * does; a Crawler dropping over a standing segment went over it, not through.
 */
export function breach(s: HordeState, e: Enemy, fromX: number, over = false): void {
  for (const l of s.layers) {
    const line = l.x + WALL.depth;
    if (fromX < line || e.x >= line || s.breaches.some((b) => b.column === l.column)) continue;
    const row = segmentAt(e.y);
    s.breaches.push({
      column: l.column,
      row,
      // The wave it came with: horde-only waves overlap (ID-128).
      wave: e.wave ?? s.wave,
      ...(s.timed ? { time: clockOf(s) } : {}),
      through: over ? 'climbed' : (l.segments[row]?.kind ?? 'gap'),
    });
  }
}

/** The live enemies past the outer wall and on the field: the ones the helicopter and its Auto look at. */
export function onField(s: Pick<HordeState, 'layers' | 'enemies'>): Enemy[] {
  const front = wallFront(s);
  return s.enemies.filter((e) => e.hp > 0 && !e.inCamp && e.x >= front && e.x <= FIELD.right);
}
