// The persistent base between hordes (design §3): layers of segments on a fixed grid and
// the posts on them, as a new game starts with it, a fight reads it and a save holds it.
// Building, upgrading and repairing went with the full game (ID-376).
import {
  COLUMNS,
  GATE_HP,
  POST_KINDS,
  POST_OFFSET,
  SEGMENT_HEIGHT,
  SEGMENTS,
  SQUAD_WALL,
  START_BASE,
  TIER_ORDER,
  TIERS,
  WALK_SPOTS,
  type PostKind,
  type Tier,
  type TrapKind,
  type TurretMount,
} from './data.ts';
import type { Refusal } from './refusal.ts';

export type { PostKind, Tier, TrapKind, TurretMount } from './data.ts';
export type SegmentKind = 'wall' | 'gate';
export interface BaseSegment {
  kind: SegmentKind;
  tier: Tier;
  hp: number;
  maxHp: number;
}
/** One layer: `SEGMENTS` slots top to bottom; null = unbuilt (an open gap). */
export interface BaseLayer {
  column: number;
  slots: (BaseSegment | null)[];
}
export interface BasePost {
  kind: PostKind;
  column: number;
  row: number;
  /** A wall-walk post's spot on its segment, 0 … `WALK_SPOTS - 1`; absent = 0, the only one other kinds have. */
  spot?: number;
}
/** A turret on its mount (design §7): never destroyed, jammed at condition 0. */
export interface BaseTurret {
  mount: TurretMount;
  column: number;
  row: number;
  /** A wall mount's spot on its segment, as a post's; absent = 0. */
  spot?: number;
  /** 0 (jammed) … `MAX_CONDITION`. */
  condition: number;
}
/** A trap in its cell of the outer layer's strip (design §7): never destroyed, broken at 0. */
export interface BaseTrap {
  kind: TrapKind;
  row: number;
  /** 0 (broken) … `TRAP_DURABILITY`. */
  durability: number;
}
/** Layers sorted by column; posts and turrets sorted by (column, kind, row, spot); traps by row. */
export interface Base {
  layers: BaseLayer[];
  posts: BasePost[];
  turrets: BaseTurret[];
  traps: BaseTrap[];
}
export type { Refusal };
export function segmentMaxHp(kind: SegmentKind, tier: Tier): number {
  checkKind(kind);
  checkTier(tier);
  return TIERS[tier].hp * (kind === 'gate' ? GATE_HP : 1);
}

/** Where a post stands; a wall-walk spot sits in its share of the segment, top to bottom. */
export function postXY(post: BasePost): { x: number; y: number } {
  checkPost(post);
  const along = post.kind === 'wall-walk' ? (spotOf(post) + 0.5) / WALK_SPOTS : 0.5;
  return {
    x: COLUMNS[post.column]! + POST_OFFSET[post.kind],
    y: (post.row + along) * SEGMENT_HEIGHT,
  };
}

/** A post's or turret's spot on its segment: 0 unless set. */
export const spotOf = (p: { spot?: number }): number => p.spot ?? 0;

/** The starting base (design §11): one wood layer with a gate, two towers. */
export function newBase(): Base {
  const segment = (kind: SegmentKind): BaseSegment => {
    const hp = segmentMaxHp(kind, 'wood');
    return { kind, tier: 'wood', hp, maxHp: hp };
  };
  return {
    layers: [
      {
        column: 0,
        slots: Array.from({ length: SEGMENTS }, (_, row) =>
          segment(row === START_BASE.gate ? 'gate' : 'wall'),
        ),
      },
    ],
    posts: START_BASE.towers.map((row) => ({ kind: 'tower', column: 0, row })),
    turrets: [],
    traps: [],
  };
}

/**
 * The horde-only base (ID-066): the starting layer at the squad tier, and nothing else:
 * no towers, posts, turrets or traps (ID-068; the squad stands on the firing line). Every
 * horde-only fight is on a fresh one, so the wall starts full.
 */
export function squadBase(): Base {
  const base = newBase();
  for (const seg of base.layers[0]!.slots) {
    if (!seg) continue;
    seg.tier = SQUAD_WALL;
    seg.hp = seg.maxHp = segmentMaxHp(seg.kind, SQUAD_WALL);
  }
  return { ...base, posts: [] };
}

function checkSlot(column: number, row: number): void {
  if (!Number.isInteger(column) || column < 0 || column >= COLUMNS.length) {
    throw new RangeError(`base: bad column ${column}`);
  }
  if (!Number.isInteger(row) || row < 0 || row >= SEGMENTS) {
    throw new RangeError(`base: bad row ${row}`);
  }
}
function checkTier(tier: Tier): void {
  if (!TIER_ORDER.includes(tier)) throw new RangeError(`base: unknown tier ${String(tier)}`);
}
function checkKind(kind: SegmentKind): void {
  if (kind !== 'wall' && kind !== 'gate') {
    throw new RangeError(`base: unknown segment kind ${String(kind)}`);
  }
}
function checkPost(post: BasePost): void {
  if (!POST_KINDS.includes(post.kind)) {
    throw new RangeError(`base: unknown post kind ${String(post.kind)}`);
  }
  checkSlot(post.column, post.row);
  checkSpot(post.kind, spotOf(post));
}
/** Only a wall-walk has more than one spot. */
function checkSpot(kind: PostKind, spot: number): void {
  const spots = kind === 'wall-walk' ? WALK_SPOTS : 1;
  if (!Number.isInteger(spot) || spot < 0 || spot >= spots) {
    throw new RangeError(`base: bad spot ${spot} for ${kind}`);
  }
}
