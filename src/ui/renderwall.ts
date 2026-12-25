// Drawing the wall and what stands on it: segments, turrets, wall guns, arcs, traps, wire, sandbags, spikes, the moat and the net pulse.
import {
  FIELD,
  ARC_FLASH,
  MAX_CONDITION,
  SEGMENT_HEIGHT,
  SEGMENTS,
  CARD,
  WALL,
  TRAP_STRIP,
} from '../core/data.ts';
import { barbedWire, moatPhase, moatStrip } from '../core/hordeeffects.ts';
import { netBand, turretState, WALL_GUN } from '../core/hordeshots.ts';
import { took } from '../core/hordelookup.ts';
import { wallFront } from '../core/hordefield.ts';
import type { Arc, Defender, Layer, Post, Trap, Turret } from '../core/hordetypes.ts';
import { baseOf } from '../core/armoury.ts';
import { professionOf } from '../core/loadout.ts';
import {
  HEIGHT_SCALE,
  PIECE,
  postFloor,
  project,
  WALL_CARD,
  WALL_HIT,
  fadeAfter,
  wallPulse,
  wallHeight,
  wallHitFade,
  wallStage,
  wireTier,
  RESEARCH_LOOK,
  type ResearchTier,
  type Camera,
} from './projection.ts';
import { WIRE, wireCanvas, type WireLook } from './ground.ts';
import {
  BASE_ART,
  GUNNER_ART,
  GUNNER_LOOKS,
  lookOf,
  TIER_ART,
  TRAP_ART,
  TURRET_ART,
  type GunId,
  type GunnerArt,
  ART_PX,
  type Art,
  type ArtId,
  MOAT_ART,
  NET_ART,
} from './sprites.ts';
import {
  type Scene,
  ENEMY,
  fireRoll,
  type Picture,
  around,
  segmentOf,
  drawBox,
  drawOnBox,
  COLOR,
  drawHpBar,
  HP_BAR,
  type Rect,
  faces,
  SEGMENT_GAP,
  fillTexture,
  TILE,
  drawCover,
  groundArt,
} from './renderbase.ts';

/** How a piece's condition shows: nothing when whole, a bar when damaged, a mark when broken. */
export type Condition = 'whole' | 'damaged' | 'broken';
export function conditionOf(value: number, max: number): Condition {
  if (!(value > 0)) return 'broken';
  return value < max ? 'damaged' : 'whole';
}

/** How a trap shows (design §7, §15): its kind's sprite, or its broken one. */
export function trapLook(t: Pick<Trap, 'kind' | 'durability'>): { art: ArtId; broken: boolean } {
  const broken = t.durability <= 0;
  return { art: TRAP_ART[t.kind][broken ? 'broken' : 'built'], broken };
}

/** Where wear shows on a turret. */
const TURRET_WEAR = { sparkBelow: 50, smokeBelow: 25 } as const;

/**
 * How a turret shows its state (design §15): lit (with a glow) while powered, dark with
 * no charge or with its wall broken, scorched and bent when jammed; sparks below half
 * condition and smoke below a quarter, unless jammed.
 */
export function turretLook(
  scene: Pick<Scene, 'layers' | 'energy'>,
  t: Turret,
): { art: ArtId; glow: boolean; jammed: boolean; sparks: boolean; smoke: boolean } {
  const state = turretState(scene, t);
  const jammed = state === 'jammed';
  const share = (t.condition / MAX_CONDITION) * 100;
  return {
    art: TURRET_ART[state],
    glow: state === 'lit',
    jammed,
    sparks: !jammed && share < TURRET_WEAR.sparkBelow,
    smoke: !jammed && share < TURRET_WEAR.smokeBelow,
  };
}

/**
 * A Gunner's gun art (ID-046, ID-069) in their own look (ID-074): their primary's, or the
 * rifle's for any other gun.
 */
export function gunOf(d: Pick<Defender, 'id' | 'loadout'>): GunnerArt | null {
  const gun = gunIdOf(d);
  return gun ? GUNNER_LOOKS[lookOf(d.id)]![gun] : null;
}

/**
 * The gun a Gunner's sprite holds: their primary, or the rifle for any other gun; null for
 * anyone else.
 */
export function gunIdOf(d: Pick<Defender, 'loadout'>): GunId | null {
  if (professionOf(d.loadout) !== 'gunner') return null;
  const base = baseOf(d.loadout.primary);
  return Object.hasOwn(GUNNER_ART, base) ? (base as GunId) : 'rifle';
}

/** A turret's shots, bullets and flash name it `turret:<id>`. */
export const TURRET_OWNER = 'turret:';

/**
 * Where the Wall Machine Gun (ID-264) stands: mid-wall on the outermost built layer, on top of its
 * segment; null without the card or a built layer. Its sprite is `WALL_GUN_ART` (sprites.ts).
 */
export function wallGunAt(
  scene: Pick<Scene, 'layers'> & Partial<Pick<Scene, 'taken'>>,
): { x: number; y: number; z: number } | null {
  if (!took({ taken: scene.taken ?? [] }, 'wall-machine-gun')) return null;
  const built = scene.layers.filter((l) => l.segments.some((s) => s.kind !== null));
  if (built.length === 0) return null;
  const front = wallFront(scene);
  const layer = built.reduce((a, l) => (l.x > a.x ? l : a));
  // On the built segment nearest the middle row (the core fires while any segment is built), so
  // the gun never floats over a gap or rubble.
  const mid = Math.min(SEGMENTS - 1, Math.floor(FIELD.height / 2 / SEGMENT_HEIGHT));
  let row = -1;
  layer.segments.forEach((s, i) => {
    if (s.kind !== null && (row < 0 || Math.abs(i - mid) < Math.abs(row - mid))) row = i;
  });
  const seg = layer.segments[row]!;
  return {
    x: front - WALL.depth / 2,
    y: (row + 0.5) * SEGMENT_HEIGHT,
    z: wallHeight(seg.hp, seg.maxHp),
  };
}

/** Turns `angle` toward `target` by at most `WALL_GUN_AIM.speed` × `dt` rad, never past it. */
export function turnToward(angle: number, target: number, dt: number): number {
  const step = WALL_GUN_AIM.speed * Math.max(0, dt);
  return angle + Math.max(-step, Math.min(step, target - angle));
}

/**
 * Where the wall gun is aimed, drawn as the screen angle of its newest round's line (0 level toward
 * the field, down positive), held within `WALL_GUN_AIM.max`; null with none in flight.
 */
function wallGunHeading(scene: Pick<Scene, 'bullets'>): number | null {
  let heading: number | null = null;
  let least = Infinity;
  for (const b of scene.bullets) {
    // Signed along its line, as `bulletShape` has it: a burst's rounds start behind the muzzle.
    const flown = (b.x - b.fromX) * b.dx + (b.y - b.fromY) * b.dy;
    if (b.owner !== WALL_GUN || flown >= least) continue;
    const d = project({ x: b.dx, y: b.dy }, { x: 0, y: 0, zoom: 1 });
    [heading, least] = [Math.atan2(d.sy, d.sx), flown];
  }
  return heading === null ? null : Math.max(-WALL_GUN_AIM.max, Math.min(WALL_GUN_AIM.max, heading));
}

/** The wall gun's turn as last drawn (ID-271) and the aim it was heading for. */
let wallAim: { angle: number; target: number; time: number } | null = null;

/** Levels the wall gun: the UI calls it as a fight starts (a replayed clock may not have gone back). */
export function forgetWallAim(): void {
  wallAim = null;
}

/**
 * The wall gun's barrel angle now (ID-271): it eases toward its newest round's line at
 * `WALL_GUN_AIM.speed` and holds its last aim between bursts. The fight's clock steps it, and a
 * call at the same time returns the same angle without rescanning the bullets (the sprite, the flash
 * and every round ask once each a frame); a clock gone back, or `forgetWallAim`, starts it level.
 */
export function wallGunAim(scene: Pick<Scene, 'bullets' | 'time'>): number {
  if (wallAim !== null && scene.time === wallAim.time) return wallAim.angle;
  const heading = wallGunHeading(scene);
  if (wallAim === null || scene.time < wallAim.time) {
    wallAim = { angle: heading ?? 0, target: heading ?? 0, time: scene.time };
    return wallAim.angle;
  }
  const target = heading ?? wallAim.target;
  wallAim = {
    angle: turnToward(wallAim.angle, target, scene.time - wallAim.time),
    target,
    time: scene.time,
  };
  return wallAim.angle;
}

/**
 * The barrel end of a wall gun aimed `aim` rad (`WALL_GUN_ART_CUT`): `dx` ahead of the gun's spot and
 * `z` above the wall top, the art's tip turned about its pivot (screen px, so z is the height over
 * `HEIGHT_SCALE`).
 */
export function wallGunTip(aim: number): { dx: number; z: number } {
  const { size, pivot, tip, rest } = WALL_GUN_ART_CUT;
  const turn = aim - rest;
  const rx = tip.u - pivot.u;
  const ry = tip.v - pivot.v;
  const u = pivot.u + rx * Math.cos(turn) - ry * Math.sin(turn);
  const v = pivot.v + rx * Math.sin(turn) + ry * Math.cos(turn);
  const px = WALL_GUN_LOOK.height / ART_PX;
  return { dx: (u - size.w / 2) * px, z: ((size.h - v) * px) / HEIGHT_SCALE };
}

/**
 * Shock Rounds Mk III's chain-lightning arc (ID-294): a thin forked bolt from one enemy's chest to the
 * next, a white `core` with a cyan `edge` over a dark navy `outline`, no glow. Each arc is its own
 * segment (a deliberate exception to the rejected long bolts and webs of the on-body shock look, design
 * §15). It has `bends` segments (scaled to its length) off the straight line by up to `jag` of its length, re-forked every
 * `every` s, and fades over the last `fade` of its `ARC_FLASH` life. Widths are px at zoom 1, kept at
 * least `min` px wide on screen so it still reads at 0.5x.
 */
export const ARC = {
  core: '#ffffff',
  edge: '#8fd8ff',
  outline: '#0b1a33',
  /** Kinks scale with the screen length: one per `per` px, between `min` and `max` segments. */
  bends: { per: 20, min: 3, max: 8 },
  jag: 0.12,
  every: 0.06,
  fade: 0.4,
  width: { outline: 4, edge: 2.5, core: 1.2 },
  min: { outline: 3, edge: 2, core: 1 },
} as const;

/**
 * Arc `a` at `time` as `cam` sees it: its screen polyline (chest to chest) and strength, or null when
 * it has not begun or is over. Reduce motion (`still`) holds one shape.
 */
export function arcLook(
  a: Arc,
  time: number,
  cam: Camera,
  still: boolean,
): { points: { sx: number; sy: number }[]; alpha: number } | null {
  const age = (time - a.at) / ARC_FLASH;
  if (age < 0 || age >= 1) return null;
  const from = project({ x: a.fromX, y: a.fromY, z: ENEMY.z }, cam);
  const to = project({ x: a.x, y: a.y, z: ENEMY.z }, cam);
  const len = Math.hypot(to.sx - from.sx, to.sy - from.sy) || 1;
  const nx = -(to.sy - from.sy) / len;
  const ny = (to.sx - from.sx) / len;
  const tick = still ? 0 : Math.floor(time / ARC.every);
  const seed = Math.round(a.fromX * 7 + a.fromY * 13 + a.x * 17 + a.y * 19);
  const points: { sx: number; sy: number }[] = [from];
  const bends = Math.min(ARC.bends.max, Math.max(ARC.bends.min, Math.round(len / ARC.bends.per)));
  for (let i = 1; i < bends; i++) {
    const t = i / bends;
    const off = (fireRoll(seed, tick, i) - 0.5) * 2 * ARC.jag * len;
    points.push({
      sx: from.sx + (to.sx - from.sx) * t + nx * off,
      sy: from.sy + (to.sy - from.sy) * t + ny * off,
    });
  }
  points.push(to);
  return { points, alpha: age < 1 - ARC.fade ? 1 : (1 - age) / ARC.fade };
}

/** Strokes `scene.arcs`: outline first, then the cyan edge, then the white core. */
export function drawArcs(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'arcs' | 'time'>,
  still: boolean,
  cam: Camera,
): void {
  if (!scene.arcs) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const a of scene.arcs) {
    const look = arcLook(a, scene.time, cam, still);
    if (!look) continue;
    ctx.globalAlpha = look.alpha;
    for (const layer of ['outline', 'edge', 'core'] as const) {
      ctx.strokeStyle = ARC[layer];
      ctx.lineWidth = Math.max(ARC.min[layer], ARC.width[layer] * cam.zoom);
      ctx.beginPath();
      look.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draws the wall gun (ID-271): its pedestal still, its gun turned to `aim` about its mount. */
export function drawWallGun(
  ctx: CanvasRenderingContext2D,
  img: Picture,
  feet: { sx: number; sy: number },
  aim: number,
  cam: Camera,
): void {
  const { size, pedestal, gun, pivot, rest } = WALL_GUN_ART_CUT;
  const k = (WALL_GUN_LOOK.height / ART_PX) * cam.zoom;
  const left = feet.sx - (size.w * k) / 2;
  const top = feet.sy - size.h * k;
  ctx.drawImage(
    img,
    0,
    pedestal,
    size.w,
    size.h - pedestal,
    left,
    top + pedestal * k,
    size.w * k,
    (size.h - pedestal) * k,
  );
  ctx.save();
  ctx.translate(left + pivot.u * k, top + pivot.v * k);
  ctx.rotate(aim - rest);
  ctx.drawImage(img, 0, 0, size.w, gun, -pivot.u * k, -pivot.v * k, size.w * k, gun * k);
  ctx.restore();
}

export type Sprite = { y: number; x: number; draw: () => void };

/** Where a turret's head sits: on top of its tower, or on its wall's walk platform. */
export function turretFloor(layers: readonly Layer[], t: Turret): number {
  return postFloor(layers, { kind: t.mount, column: t.column, row: t.row } as Post);
}

/**
 * A post or turret mount: a watchtower, a sandbag pit, or a plank platform on a wall.
 * A standing gate's top is its walk, so its spots get no platform that would hide the
 * gate; whoever stands there keeps the platform's floor. A broken one's rubble gets the
 * platform back, as a broken wall's does.
 */
export function drawMount(
  ctx: CanvasRenderingContext2D,
  art: Art,
  layers: readonly Layer[],
  kind: Post['kind'],
  at: { x: number; y: number; column: number; row: number },
  floor: number,
  cam: Camera,
): void {
  // A firing-line slot is bare ground (ID-068): the survivor stands there with no mount.
  if (kind === 'line') return;
  const p = kind === 'wall-walk' ? PIECE.walk : PIECE[kind];
  const box = { ...around(at, p), z0: floor - p.height, height: p.height };
  if (kind === 'wall-walk') {
    const seg = segmentOf(layers, at.column, at.row);
    if (seg?.kind === 'gate' && seg.hp > 0) return;
    drawBox(ctx, box, art[BASE_ART.walk.top], art[BASE_ART.walk.front], cam);
  } else {
    drawOnBox(ctx, art[kind === 'tower' ? BASE_ART.tower : BASE_ART.groundPost], box, cam);
  }
}

/** A turret: its mount, its head in its state's sprite, its wear and its condition bar. */
export function drawTurret(
  ctx: CanvasRenderingContext2D,
  art: Art,
  scene: Scene,
  t: Turret,
  cam: Camera,
): void {
  const floor = turretFloor(scene.layers, t);
  drawMount(ctx, art, scene.layers, t.mount, t, floor, cam);
  const look = turretLook(scene, t);
  const top = floor + PIECE.turret.height;
  if (look.glow) {
    const c = project({ x: t.x, y: t.y, z: floor + PIECE.turret.height / 2 }, cam);
    const r = PIECE.turret.halfWidth * 2.2 * cam.zoom;
    const glow = ctx.createRadialGradient(c.sx, c.sy, 0, c.sx, c.sy, r);
    glow.addColorStop(0, COLOR.glow);
    glow.addColorStop(1, 'rgba(255, 196, 70, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.sx - r, c.sy - r, 2 * r, 2 * r);
  }
  drawOnBox(
    ctx,
    art[look.art],
    { ...around(t, PIECE.turret), z0: floor, height: PIECE.turret.height },
    cam,
  );
  if (look.sparks) {
    ctx.fillStyle = COLOR.spark;
    for (const [dx, dz] of [
      [-6, 4],
      [5, 8],
      [10, 2],
    ] as const) {
      const p = project({ x: t.x + dx, y: t.y, z: top + dz }, cam);
      ctx.fillRect(p.sx - cam.zoom, p.sy - cam.zoom, 2 * cam.zoom, 2 * cam.zoom);
    }
  }
  if (look.smoke) {
    ctx.fillStyle = COLOR.smoke;
    for (const [dx, dz, r] of [
      [-2, 10, 5],
      [4, 18, 7],
    ] as const) {
      const p = project({ x: t.x + dx, y: t.y, z: top + dz }, cam);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Clear of the head and its sparks, in a steel colour no HP bar uses.
  drawHpBar(ctx, { x: t.x, y: t.y, z: top + 2 * HP_BAR.gap }, t.condition, MAX_CONDITION, cam, {
    back: COLOR.conditionBack,
    fill: COLOR.conditionFill,
  });
}

/**
 * A trap's sprite flat across its cell, stretched to it like the ground under it is:
 * the cell is wider on screen than the sprite, and a trap covers its whole cell.
 */
export function drawTrap(ctx: CanvasRenderingContext2D, art: Art, t: Trap, cam: Camera): void {
  const y0 = t.row * SEGMENT_HEIGHT;
  const r = {
    x0: TRAP_STRIP.x,
    x1: TRAP_STRIP.x + TRAP_STRIP.width,
    y0: y0 + SEGMENT_GAP,
    y1: y0 + SEGMENT_HEIGHT - SEGMENT_GAP,
  };
  drawOnBox(ctx, art[trapLook(t).art], { ...r, z0: 0, height: 8 }, cam, true);
}

/** A wall segment's HP bar in a fight (ID-072): narrower than the wall's top, at least `min` px, with a dark edge. */
export const WALL_BAR = { w: 16, h: 4, min: { w: 14, h: 4 }, edge: 1 } as const;
/** How far down its segment a wall bar sits from the middle, clear of the seam above. */
const WALL_BAR_DROP = 2;

/**
 * Each standing segment's HP bar in a fight, over every sprite so the enemies at the wall
 * never hide it: none at full HP, shown once it is hit (ID-072); a broken one shows rubble.
 */
export function drawWallBars(ctx: CanvasRenderingContext2D, layers: readonly Layer[], cam: Camera) {
  for (const layer of layers) {
    for (const seg of layer.segments) {
      if (seg.kind === null || conditionOf(seg.hp, seg.maxHp) !== 'damaged') continue;
      const top = wallHeight(seg.hp, seg.maxHp) + HP_BAR.gap;
      const at = {
        x: layer.x + WALL.depth / 2,
        y: (seg.index + 0.5) * SEGMENT_HEIGHT + WALL_BAR_DROP,
        z: top,
      };
      drawHpBar(ctx, at, seg.hp, seg.maxHp, cam, undefined, WALL_BAR, true);
    }
  }
}

/**
 * Where each damage overlay lies on a segment's top, as shares of it (ID-072). The top is
 * a long thin strip along the wall, so the damage follows it: the chips are gouges down
 * each long edge (the right one mirrored), hanging partly past it and clipped to the
 * top so each reads as a cut in the edge; the breach is a band across the whole width.
 */
const WALL_DAMAGE = {
  cracks: [0, 0.7, 1, 1],
  chips: [
    { x: -0.2, y: 0.06, w: 0.5, h: 0.42, flip: false },
    { x: 0.7, y: 0.52, w: 0.5, h: 0.42, flip: true },
  ],
  breach: { x: 0, y: 1 / 3, w: 1, h: 1 / 3, flip: false },
} as const;

/** `img` stretched over the part `at` of `r`, mirrored left to right when `at.flip`. */
function drawOnPart(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  r: Rect,
  at: { x: number; y: number; w: number; h: number; flip: boolean },
): void {
  const w = r.w * at.w;
  const x = r.sx + r.w * at.x;
  const y = r.sy + r.h * at.y;
  if (!at.flip) {
    ctx.drawImage(img, x, y, w, r.h * at.h);
    return;
  }
  ctx.save();
  ctx.translate(x + w, y);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, w, r.h * at.h);
  ctx.restore();
}

/** The barrier cards a fight's wall shows (ID-075). */
export interface WallCards {
  reinforced: boolean;
  /** Sandbags (ID-132) against this layer: held, and it is the outermost built layer. */
  sandbags: boolean;
  /** When the latest barrier card was picked. */
  pickedAt: number | undefined;
  /** The game speed shown: the pulse and repair glow last the same real time at any speed. */
  pace: number;
  /** Reduce motion: a repair's sparks stay put instead of floating up. */
  still: boolean;
  /** The Wall branch's highest researched tier (ID-270), shown on every standing segment. */
  research: ResearchTier;
}
export const NO_CARDS: WallCards = {
  reinforced: false,
  sandbags: false,
  pickedAt: undefined,
  pace: 1,
  still: true,
  research: 0,
};

/**
 * A wall segment in its tier's textures, lower as it takes damage, looking worse in
 * stages (ID-072): cracks, then pieces chipped out, then a section broken through; a
 * gate's top is its tier's sliding gate, closed and flush with the segments beside it
 * (ID-075); a broken one is its tier's rubble. Just hit, it flashes pale orange and
 * shakes. Standing, it shows the barrier cards taken (ID-075): Reinforce's brace under the
 * damage, a pulse as any barrier card is picked and a green glow as a repair card heals it.
 */
export function drawSegment(
  ctx: CanvasRenderingContext2D,
  art: Art,
  layer: Layer,
  seg: Layer['segments'][number],
  time: number,
  cam: Camera,
  cards: WallCards = NO_CARDS,
): void {
  const standing = seg.hp > 0;
  const hit = standing ? wallHitFade(time, seg.hitAt) : 0;
  if (hit > 0) {
    ctx.save();
    ctx.translate(Math.sin(hit * Math.PI * 6) * hit * WALL_HIT.shake * cam.zoom, 0);
  }
  drawSegmentBody(ctx, art, layer, seg, cam, standing && cards.reinforced, cards.research);
  // Sandbags (ID-132): a low layer of bags on the ground in front of it; gone when it falls.
  if (standing && cards.sandbags) drawSandbags(ctx, art, layer, seg, cam);
  // Spiked Wall (ID-270): after the bags, so the spikes' tips lie over the bags' tops.
  if (standing && cards.research >= 3) drawSpikes(ctx, art, layer, seg, cam);
  // Worked out only when a glow shows, so a quiet segment costs no more than before.
  let f: ReturnType<typeof faces> | undefined;
  const glow = (style: string, alpha: number): void => {
    if (alpha <= 0) return;
    f ??= faces(segmentBox(layer, seg), cam);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = style;
    ctx.fillRect(f.top.sx, f.top.sy, f.top.w, f.top.h);
    ctx.fillRect(f.front.sx, f.front.sy, f.front.w, f.front.h);
    ctx.globalAlpha = 1;
  };
  if (standing) {
    glow(COLOR.wallPulse, WALL_CARD.pulse.alpha * wallPulse(time, cards.pickedAt, cards.pace));
    const repair = fadeAfter(time, seg.repairAt, WALL_CARD.repair.time * cards.pace);
    glow(COLOR.wallRepair, WALL_CARD.repair.alpha * repair);
    if (repair > 0) drawRepairSparks(ctx, layer, seg, repair, cards.still, cam);
  }
  if (hit > 0) {
    glow(COLOR.wallHit, WALL_HIT.flash * hit);
    ctx.restore();
  }
}

/** A repair's sparks (ID-075): three small pale-green crosses over the healed top, floating up as they fade. */
function drawRepairSparks(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  seg: Layer['segments'][number],
  left: number,
  still: boolean,
  cam: Camera,
): void {
  const box = segmentBox(layer, seg);
  const rise = still ? 0 : WALL_CARD.repair.rise * (1 - left);
  const arm = 2.5 * cam.zoom;
  ctx.save();
  ctx.globalAlpha = left;
  ctx.strokeStyle = COLOR.wallRepair;
  ctx.lineWidth = Math.max(1, 1.2 * cam.zoom);
  ctx.beginPath();
  for (const [x, y] of [
    [0.3, 0.25],
    [0.7, 0.5],
    [0.35, 0.78],
  ] as const) {
    const p = project(
      {
        x: layer.x + WALL.depth * x,
        y: box.y0 + (box.y1 - box.y0) * y,
        z: box.height + 2 + rise,
      },
      cam,
    );
    ctx.moveTo(p.sx - arm, p.sy);
    ctx.lineTo(p.sx + arm, p.sy);
    ctx.moveTo(p.sx, p.sy - arm);
    ctx.lineTo(p.sx, p.sy + arm);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * How a Barbed Wire row with `durability` (HP) left of `max` looks (ID-115): torn while
 * `broken` (ID-236: at 0, and healing until it works again), worn at `WIRE.worn.at` of `max`
 * or less, whole above. A share, as `max` grows with the card's level and the wave's size (ID-123).
 */
export function wireLook(durability: number, max: number, broken = durability <= 0): WireLook {
  if (broken) return 'torn';
  return durability <= WIRE.worn.at * max ? 'worn' : 'whole';
}

/**
 * Each damaged Barbed Wire row's HP bar (ID-236), in the middle of its row of the band, over
 * every sprite (as the wall's bars) so a crowd in the band never hides it: none at full HP,
 * so the player sees a row fill back up as it heals. Steel, as a turret's condition.
 */
export function drawWireBars(ctx: CanvasRenderingContext2D, scene: Scene, cam: Camera): void {
  const band = barbedWire({ taken: scene.taken ?? [], layers: scene.layers });
  if (!band || !scene.wire) return;
  for (const [row, r] of scene.wire.entries()) {
    if (r.durability >= r.max) continue;
    const at = { x: (band.from + band.to) / 2, y: (row + 0.5) * SEGMENT_HEIGHT, z: 0 };
    drawHpBar(ctx, at, r.durability, r.max, cam, WIRE_BAR_COLOUR, WALL_BAR, true);
  }
}
const WIRE_BAR_COLOUR = { back: COLOR.conditionBack, fill: COLOR.conditionFill };

/**
 * Barbed Wire (ID-077): the band it slows, out in the field in front of the outermost
 * layer, under every sprite: coils of barbed wire on pickets with no tint (ID-090), painted
 * once (ground.ts) and stretched over the band. A row the enemies broke (ID-090) is
 * taken from the torn band instead, and one worn partway from the worn band (ID-115), each
 * run of rows alike in one draw. Where the browser can't paint it, a steel line down each
 * coil of the working rows shows where the slow applies.
 */
export function drawWire(ctx: CanvasRenderingContext2D, art: Art, scene: Scene, cam: Camera): void {
  const band = barbedWire({ taken: scene.taken ?? [], layers: scene.layers });
  if (!band) return;
  const a = project({ x: band.from, y: 0 }, cam);
  const b = project({ x: band.to, y: FIELD.height }, cam);
  // Each row against its own full durability, which grows with the level and the wave (ID-123).
  const look = (row: number): WireLook => {
    const r = scene.wire?.[row];
    return r ? wireLook(r.durability, r.max, r.broken) : 'whole';
  };
  // Runs of rows alike, top to bottom: [first row, end row, look].
  const runs: [number, number, WireLook][] = [];
  for (let row = 0; row < SEGMENTS; row++) {
    const last = runs[runs.length - 1];
    if (last && last[2] === look(row)) last[1] = row + 1;
    else runs.push([row, row + 1, look(row)]);
  }
  const tier = wireTier(scene.tech);
  const painted = new Map(runs.map(([, , l]) => [l, wireCanvas(art, l, tier)] as const));
  if ([...painted.values()].every((c) => c)) {
    // A seam between runs on a whole pixel, so the two never blend into a hairline.
    const edge = (row: number) =>
      row === 0
        ? a.sy
        : row === SEGMENTS
          ? b.sy
          : Math.round(a.sy + ((b.sy - a.sy) * row) / SEGMENTS);
    for (const [from, to, l] of runs) {
      const src = painted.get(l)!;
      const sh = src.height / SEGMENTS;
      const dy = edge(from);
      ctx.drawImage(
        src,
        0,
        from * sh,
        src.width,
        (to - from) * sh,
        a.sx,
        dy,
        b.sx - a.sx,
        edge(to) - dy,
      );
    }
    return;
  }
  ctx.strokeStyle = WIRE.steel;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [from, to, l] of runs) {
    if (l === 'torn') continue;
    const [y0, y1] = [
      a.sy + ((b.sy - a.sy) * from) / SEGMENTS,
      a.sy + ((b.sy - a.sy) * to) / SEGMENTS,
    ];
    for (const share of WIRE.coils) {
      const x = a.sx + (b.sx - a.sx) * share;
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
  }
  ctx.stroke();
}

/** A segment's box: its slot, as tall as its HP leaves it. */
function segmentBox(layer: Layer, seg: Layer['segments'][number]) {
  const y0 = seg.index * SEGMENT_HEIGHT;
  return {
    x0: layer.x,
    x1: layer.x + WALL.depth,
    y0: y0 + SEGMENT_GAP,
    y1: y0 + SEGMENT_HEIGHT - SEGMENT_GAP,
    z0: 0,
    height: wallHeight(seg.hp, seg.maxHp),
  };
}

/**
 * Sandbags' layer in front of segment `seg` (ID-132): `gap` px out from the wall's face,
 * `depth` px deep, as long as the segment, `height` of a full wall's height (it keeps its
 * height as the wall behind it wears down).
 */
export function sandbagBox(layer: Layer, seg: Layer['segments'][number]) {
  const { gap, depth, height } = WALL_CARD.sandbags;
  const wall = segmentBox(layer, seg);
  const x0 = wall.x1 + gap;
  return { ...wall, x0, x1: x0 + depth, height: wallHeight(seg.maxHp, seg.maxHp) * height };
}

/**
 * Sandbags' layer (ID-132): its front face in the stacked-bags texture, and on top
 * `WALL_CARD.sandbags.bags` whole bags lying flat end to end along the segment, as laid bags
 * are seen from above (no tie shows), each just overlapping the next so no gap shows.
 */
function drawSandbags(
  ctx: CanvasRenderingContext2D,
  art: Art,
  layer: Layer,
  seg: Layer['segments'][number],
  cam: Camera,
): void {
  const f = faces(sandbagBox(layer, seg), cam);
  fillTexture(ctx, art[BASE_ART.sandbags.front], f.front, TILE.wall, HEIGHT_SCALE, cam);
  const { bags, overlap } = WALL_CARD.sandbags;
  const step = f.top.h / bags;
  const over = step * overlap;
  for (let i = 0; i < bags; i++) {
    const y = f.top.sy + i * step - over;
    ctx.drawImage(art[BASE_ART.sandbags.bag], f.top.sx, y, f.top.w, step + 2 * over);
  }
}

function drawSegmentBody(
  ctx: CanvasRenderingContext2D,
  art: Art,
  layer: Layer,
  seg: Layer['segments'][number],
  cam: Camera,
  reinforced: boolean,
  research: ResearchTier = 0,
): void {
  const tier = TIER_ART[seg.tier!];
  const box = segmentBox(layer, seg);
  const stage = wallStage(seg.hp, seg.maxHp);
  if (stage === 4) {
    drawOnBox(ctx, art[tier.rubble], box, cam);
    return;
  }
  drawBox(ctx, box, art[tier.top], art[tier.front], cam);
  const f = faces(box, cam);
  // The sliding gate fills the segment's top, closed and flush with its neighbours (ID-075).
  if (seg.kind === 'gate') ctx.drawImage(art[tier.gate], f.top.sx, f.top.sy, f.top.w, f.top.h);
  // The Wall branch's research (ID-270): light steel on the edges, under the brace.
  if (research > 0) drawResearch(ctx, art, f, research);
  // Reinforce's brace lies under the damage, so the damage stages still show (ID-075).
  if (reinforced) {
    ctx.globalAlpha = WALL_CARD.brace.alpha;
    ctx.drawImage(art[BASE_ART.brace], f.top.sx, f.top.sy, f.top.w, f.top.h);
    ctx.drawImage(art[BASE_ART.brace], f.front.sx, f.front.sy, f.front.w, f.front.h);
    ctx.globalAlpha = 1;
  }
  if (stage === 0) return;
  // The top is what the fight's camera sees most of; the cracks run down the front too.
  ctx.globalAlpha = WALL_DAMAGE.cracks[stage];
  drawCover(ctx, art[BASE_ART.cracks], f.top);
  drawCover(ctx, art[BASE_ART.cracks], f.front);
  ctx.globalAlpha = 1;
  if (stage >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.top.sx, f.top.sy, f.top.w, f.top.h);
    ctx.clip();
    for (const at of WALL_DAMAGE.chips) drawOnPart(ctx, art[BASE_ART.chips], f.top, at);
    ctx.restore();
  }
  if (stage === 3) drawOnPart(ctx, art[BASE_ART.breach], f.top, WALL_DAMAGE.breach);
}

/**
 * The Wall branch's research on a standing segment (ID-270), on its edges so the middle of
 * the top stays free for Reinforce's brace: Tier 1 a steel strip along the top's outer
 * (enemy-side) edge; from Tier 2 a riveted frame round the whole top and plates on the lower
 * part of the front instead. Every tier keeps a steel angle along the front's foot: the strip laid on its side.
 */
function drawResearch(
  ctx: CanvasRenderingContext2D,
  art: Art,
  f: { top: Rect; front: Rect },
  tier: ResearchTier,
): void {
  const { edge, frame, plates } = BASE_ART.research;
  if (tier >= 2) {
    ctx.drawImage(art[frame], f.top.sx, f.top.sy, f.top.w, f.top.h);
    const h = f.front.h * RESEARCH_LOOK.plates;
    ctx.drawImage(art[plates], f.front.sx, f.front.sy + f.front.h - h, f.front.w, h);
  } else {
    const w = f.top.w * RESEARCH_LOOK.edge;
    ctx.drawImage(art[edge], f.top.sx + f.top.w - w, f.top.sy, w, f.top.h);
    // A dark seam on its inner side, so the steel stands off a pale concrete top.
    ctx.fillStyle = RESEARCH_LOOK.seam;
    ctx.fillRect(f.top.sx + f.top.w - w, f.top.sy, Math.max(1, w * RESEARCH_LOOK.seamW), f.top.h);
  }
  const h = f.front.h * RESEARCH_LOOK.foot;
  ctx.save();
  ctx.translate(f.front.sx, f.front.sy + f.front.h);
  ctx.rotate(-Math.PI / 2);
  ctx.drawImage(art[edge], 0, 0, h, f.front.w);
  ctx.restore();
}

/**
 * Spiked Wall's spikes (ID-270): a row on a strip along the top's outer edge, jutting
 * `RESEARCH_LOOK.spikes.length` past it toward the field at the top's height (as it is now).
 */
function drawSpikes(
  ctx: CanvasRenderingContext2D,
  art: Art,
  layer: Layer,
  seg: Layer['segments'][number],
  cam: Camera,
): void {
  const box = segmentBox(layer, seg);
  const { inset, length } = RESEARCH_LOOK.spikes;
  const a = project({ x: box.x1 - inset, y: box.y0, z: box.height }, cam);
  const b = project({ x: box.x1 + length, y: box.y1, z: box.height }, cam);
  ctx.drawImage(art[BASE_ART.research.spikes], a.sx, a.sy, b.sx - a.sx, b.sy - a.sy);
}

/** How the Tar Moat and the Shock Net pulse look (ID-264); their art is `MOAT_ART` and `NET_ART` (sprites.ts). */
export const MOAT_LOOK = {
  tiles: 4,
  minDepth: 12,
  /** A burnt-out moat: a faint scorch of tar while it refills. */
  goneAlpha: 0.2,
  /** The added gloss passes' strength, and the colour of the thin rim along both edges. */
  gloss: 0.9,
  rim: 'rgba(196, 170, 130, 0.75)',
  flames: 6,
  flameRadius: 70,
} as const;
/** `rest`: the net's strength between pulses (ID-283), so the band shows all fight long. */
const NET_LOOK = { alpha: 0.65, rest: 0.2, seconds: 0.5 } as const;
/** The Wall Machine Gun's sprite height (px at zoom 1, as `MORTAR.height`). */
const WALL_GUN_LOOK = { height: 46 } as const;
/**
 * The Wall Machine Gun's art cut in two (ID-271), in px of `wall-gun.png` (192 × 157): the pedestal
 * (rows `pedestal` down) stands still, the gun (rows 0 to `gun`) turns about `pivot` (the top of its
 * mount) to point where it shoots. The two overlap on the pedestal's neck so no gap opens as it
 * turns. `tip` is the barrel's end, and `rest` how far the art's barrel points below level (3/4 view),
 * so a gun turned to a heading of 0 draws its barrel level. Both are source rectangles of the one
 * preloaded image, not cut canvases (ID-087, ID-110).
 */
export const WALL_GUN_ART_CUT = {
  size: { w: 192, h: 157 },
  pedestal: 78,
  gun: 84,
  pivot: { u: 88, v: 68 },
  tip: { u: 190, v: 68 },
  rest: 0.3,
} as const;
/**
 * How the wall gun turns: at most `speed` rad/s toward its target, which is held within `max` rad of
 * level (about 55°) so it never swings round to face the camp or the sky.
 */
export const WALL_GUN_AIM = { speed: 10, max: 0.96 } as const;

/**
 * Tar Moat (ID-264): the tar band's art (`MOAT_ART`) tiled along the wire band out in the field
 * (ID-353; the bags of a Bulwark stand at the wall, nowhere near it), flat on the ground and
 * squashed by the tilt as the camera sees it, `MOAT_LOOK.tiles` tiles of equal length, every other
 * one mirrored along the strip so the seams meet. Lit, its flames are sprites; gone, it is only a
 * faint scorch until it refills.
 */
export function drawMoat(ctx: CanvasRenderingContext2D, art: Art, scene: Scene, cam: Camera): void {
  const strip = scene.moat ? moatStrip({ layers: scene.layers, moat: scene.moat }) : null;
  if (!strip || !scene.moat) return;
  const img = art[MOAT_ART];
  const gone = moatPhase(scene.moat) === 'gone';
  const x0 = strip.from;
  const depth = Math.max(MOAT_LOOK.minDepth, strip.to - x0);
  const length = FIELD.height / MOAT_LOOK.tiles;
  const o = project({ x: x0, y: 0 }, cam);
  const px = project({ x: x0 + 1, y: 0 }, cam);
  const py = project({ x: x0, y: 1 }, cam);
  // The image's u axis (its length) runs down the strip (field y), its v axis (its depth) out
  // from the wall (field x).
  const su = length / img.width;
  const sv = depth / img.height;
  // The tar's body is near black on dark ground: after the plain pass, the same tiles are added
  // again (`lighter`) so their brown and blue-grey gloss shows, and a faint warm tint lifts the
  // body; a thin light rim runs down both edges. All on the preloaded image, no copies made.
  const pass = (alpha: number, op: GlobalCompositeOperation): void => {
    ctx.globalCompositeOperation = op;
    ctx.globalAlpha = alpha;
    for (let k = 0; k < MOAT_LOOK.tiles; k++) {
      const mirrored = k % 2 === 1;
      const u0 = (mirrored ? k + 1 : k) * length;
      const dir = mirrored ? -su : su;
      ctx.save();
      ctx.transform(
        dir * (py.sx - o.sx),
        dir * (py.sy - o.sy),
        sv * (px.sx - o.sx),
        sv * (px.sy - o.sy),
        o.sx + u0 * (py.sx - o.sx),
        o.sy + u0 * (py.sy - o.sy),
      );
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
  };
  const fade = gone ? MOAT_LOOK.goneAlpha : 1;
  pass(fade, 'source-over');
  pass(fade * MOAT_LOOK.gloss, 'lighter');
  pass(fade * MOAT_LOOK.gloss, 'lighter');
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = fade;
  ctx.strokeStyle = MOAT_LOOK.rim;
  ctx.lineWidth = Math.max(1, cam.zoom);
  for (const x of [x0, x0 + depth]) {
    const a = project({ x, y: 0 }, cam);
    const b = project({ x, y: FIELD.height }, cam);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * Shock Net (ID-264): the net's art (`NET_ART`) lies across the wire band, tiled down the field,
 * flat and squashed by the tilt. Between pulses it shows faintly (`NET_LOOK.rest`, ID-283) so the
 * player sees where it works; for the moment after a pulse nets someone it flares up to
 * `NET_LOOK.alpha` and back.
 */
export function drawNetPulse(
  ctx: CanvasRenderingContext2D,
  art: Art,
  scene: Scene,
  cam: Camera,
): void {
  if (scene.nextNetAt === undefined) return;
  const band = netBand(scene);
  if (!band) return;
  const age = scene.time - (scene.nextNetAt - CARD.net.every);
  const flare =
    age >= 0 && age < NET_LOOK.seconds ? Math.sin((Math.PI * age) / NET_LOOK.seconds) : 0;
  const img = art[NET_ART];
  const width = band.to - band.from;
  const tile = (width * img.height) / img.width;
  // The net is light on dark ground: it adds its glow instead of covering the ground.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = NET_LOOK.rest + (NET_LOOK.alpha - NET_LOOK.rest) * flare;
  for (let y = tile / 2; y - tile / 2 < FIELD.height; y += tile) {
    groundArt(ctx, img, (band.from + band.to) / 2, y, width / 2, cam);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
