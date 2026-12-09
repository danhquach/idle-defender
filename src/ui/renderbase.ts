// Shared leaves of the canvas drawing: look constants, the Scene type, box and texture primitives, bar and tag sizes
// and small helpers. Imported by the other render modules and by render.ts; imports none of them.
import {
  COLUMNS,
  POST_OFFSET,
  SEGMENT_HEIGHT,
  TRAP_STRIP,
  WALL,
  type BossSkill,
  type AreaSkillId,
  type Tier,
} from '../core/data.ts';
import { magazineOf } from '../core/hordelookup.ts';
import type { Defender, HordeState, Layer } from '../core/hordetypes.ts';
import { type Bubble } from './chatter.ts';
import { gunOf as gunOfHeld, isGun } from '../core/loadout.ts';
import { HEIGHT_SCALE, PIECE, project, TILT, type Camera, type SlotHit } from './projection.ts';
import { FENCE, FENCE_RUNS, PLOT, type Ghost, type Plot, type Target } from './buildscene.ts';
import { STILL, type Pose } from './anim.ts';
import { TIER_ART, ART_PX, sheetOf, type Art } from './sprites.ts';
import { drawBlocks, SHEET, textureBlocks } from './texture.ts';

/**
 * The fight's dusk (ID-071): a dark, slightly cool wash over the ground and the
 * surround, under every sprite, so the bright ground stops tiring the eyes and the
 * wall, survivors, enemies and bullets (drawn over it at full brightness) stand out.
 */
export const DUSK = 'rgba(8, 10, 16, 0.7)';

/**
 * The dark lip at the field's top and bottom edges in a fight (ID-081): `color` at the
 * edge, fading to `clear` (the same colour, see-through) `depth` units out, over the dim
 * ground past the field.
 */
export const EDGE_LIP = {
  depth: 24,
  color: 'rgba(0, 0, 0, 0.45)',
  clear: 'rgba(0, 0, 0, 0)',
} as const;

export const COLOR = {
  sky: '#15171a',
  selected: '#9cc4f0',
  reserved: 'rgba(156, 196, 240, 0.7)',
  shadow: 'rgba(0, 0, 0, 0.35)',
  focus: '#ffe066',
  /** The focus ring's dark edge (ID-160), apart from yellow tracers and crits. */
  focusEdge: 'rgba(0, 0, 0, 0.65)',
  aimFire: '#ff9a3c',
  aimFireFill: 'rgba(255, 154, 60, 0.18)',
  offFrame: '#d2453c',
  plate: 'rgba(21, 23, 26, 0.6)',
  plateText: '#d8d4cc',
  /** The share of a reload done, on a reload pie (ID-078). */
  reload: '#ffc94d',
  /** A reload pie's ring: the plate text's colour, see-through. */
  reloadRing: 'rgba(216, 212, 204, 0.7)',
  /** The same pie on a survivor a boss's Howl holds (ID-340): grey, a reload that gives no shot. */
  reloadGrey: '#8a8f98',
  reloadGreyRing: 'rgba(138, 143, 152, 0.8)',
  hpBack: '#c43b3b',
  hpFill: '#5ec24a',
  /** A wall segment's flash as a blow lands (ID-072): warm, so it shows on a pale concrete top. */
  wallHit: '#ffb070',
  /** The wall's pulse as a barrier card is picked (ID-075): cool, so it never reads as a hit. */
  wallPulse: '#b8f4ec',
  /** Damage numbers (ID-082): a hit on an enemy, a crit, a blow on the wall; all on a dark edge. */
  popHit: '#f4f1ea',
  popCrit: '#ffd23f',
  /** A near-ceiling crit (ID-262, `TOP_CRIT`): orange, apart from the crit gold and the wall's salmon. */
  popTopCrit: '#ff8c1a',
  popWall: '#ff8a7a',
  /** A hit on a trait (ID-237): a resisted gun class muted, a weak-to one bright (not the crit yellow). */
  popResist: '#9aa0a6',
  popWeak: '#6ee7ff',
  popEdge: 'rgba(17, 17, 16, 0.85)',
  /** A survivor's speech bubble (ID-085): dark text on a pale card with a dark edge. */
  bubble: '#f4f1ea',
  bubbleText: '#1b1a18',
  bubbleEdge: 'rgba(17, 17, 16, 0.85)',
  /** A segment a repair card heals (ID-075). */
  wallRepair: '#7fe08c',
  hpEdge: '#1b1a18',
  /** An ammo bar's rounds and its empty part (ID-143): amber on dark, never read as HP. */
  ammo: '#e8b04a',
  ammoBack: '#4a443a',
  conditionBack: '#111110',
  conditionFill: '#a9c4d6',
  strike: '#f2f2f2',
  slug: '#fffbe8',
  /**
   * The Wall Machine Gun's tracer (ID-271): a mint-teal (hue 165°) no other effect uses. Squad and turret
   * tracers are warm yellows, crits and burn orange and red, poison yellow-green (72°), shock and
   * shield blue (200-210°), a weak-to hit's number cyan (190°).
   */
  wallGunTracer: '#34f0b8',
  /** The white spark where a bullet hits a body (ID-070). */
  hitSpark: '#ffffff',
  blood: '#8e1f1a',
  dust: '#a8987c',
  acid: '#a6e22e',
  glow: 'rgba(255, 196, 70, 0.45)',
  spark: '#ffd84a',
  smoke: 'rgba(150, 150, 150, 0.55)',
  grenade: '#8a9a4a',
  grenadeShine: 'rgba(216, 220, 174, 0.6)',
  grenadeEdge: '#0b0d06',
  flame: '#ff7a1a',
  ghost: 'rgba(240, 236, 226, 0.85)',
  ghostDim: 'rgba(232, 228, 218, 0.4)',
  edge: 'rgba(17, 17, 16, 0.6)',
  window: '#f2c867',
  outside: 'rgba(0, 0, 0, 0.3)',
  hover: '#cfe3fa',
  broken: '#e0483e',
  badgeText: '#111110',
} as const;

/** World units one tile of a wall texture covers. */
export const TILE = { wall: 48 } as const;
/** Gap drawn between wall segments so they read as separate pieces. */
export const SEGMENT_GAP = 2;
/** A built hut's drawn height (screen px at zoom 1). */
export const HUT_HEIGHT = 58;
/**
 * The build scene's marks (ID-065), screen px at zoom 1 unless named: a ghost's "+" arm,
 * a wall-walk spot's ghost square, a tier badge, a broken piece's cross, the dash; a
 * name plate's and a slot reason's fonts are fixed px so they read at any zoom.
 */
export const MARK = {
  plus: 6,
  spot: 5,
  badge: 11,
  cross: 7,
  dash: [4, 3],
  plate: 'bold 11px system-ui, sans-serif',
  badgeFont: 'bold 9px system-ui, sans-serif',
} as const;
/** A built Lab's and Generator's boxes: the Generator is the smaller. */
export const BUILDING = {
  lab: { halfWidth: PLOT.halfWidth - 8, halfDepth: PLOT.halfDepth - 12, height: PLOT.height },
  generator: { halfWidth: 26, halfDepth: 20, height: 22 },
} as const;
export const DEFENDER = PIECE.defender;
/**
 * Drawn heights (screen px at zoom 1) of a standing sprite `ART_PX` tall, feet on its
 * spot. Every sprite keeps its own scale: one less than `ART_PX` tall (a wide one, or a
 * group member smaller than the group's biggest) draws that much shorter.
 */
export const STAND = { defender: 40, enemy: 34, shield: 26 } as const;
/**
 * How high a defender's HP bar sits, above their feet: over the head of a
 * full-height (`ART_PX`) sprite, so neither covers the face (ID-069's survivors stand the
 * full height).
 */
export const DEFENDER_TOP = STAND.defender / HEIGHT_SCALE;
export const ENEMY = { shadow: 10, z: 10 } as const;
/** Half the length of a Ripper's strike mark across the enemy, in px. */
export const STRIKE = 7;
/**
 * Where a gun's barrel ends on its shooter's sprite (design §15): `dx` ahead of the
 * shooter's spot, `z` above its floor. Bullets start their drop to body height there.
 */
export const MUZZLE = { defender: { dx: 12, z: 12 }, turret: { dx: 13, z: 2 } } as const;
/**
 * Effect sizes in px at zoom 1, each kept at least `min` px on screen so they still read
 * at 0.5× zoom: an impact's puff and a hit's spark.
 */
export const EFFECT = { puff: 6, spark: 4, min: 1.5 } as const;
/**
 * The marker at the frame's left edge for a row's enemies past it (ID-064), in screen
 * px: an arrow `arrow` tall pointing at the camp, then the count on a plate, all at `alpha`.
 */
export const OFF_FRAME = {
  arrow: 12,
  pad: 4,
  font: 'bold 13px system-ui, sans-serif',
  alpha: 0.85,
} as const;
/** `gap`: twice how far a bar's bottom sits over its sprite's head. */
export const HP_BAR = { w: 24, h: 4, gap: 6 } as const;
/**
 * A survivor's HP bar in the horde-only fight (ID-068): always shown, wider and taller
 * than an enemy's, at least `min` px on screen, with a dark edge, so each reads at a glance.
 */
export const SURVIVOR_BAR = { w: 30, h: 5, min: { w: 30, h: 5 }, edge: 1 } as const;
/**
 * A full-game defender's name tag spot over their HP bar: `z` px higher, lifted half a
 * `h`-px plate (where the title badge sat before titles were parked, ID-084).
 */
const TAG_SPOT = { h: 8, z: 14 } as const;
/** A name plate's height in screen px (its font is `MARK.plate`). */
export const PLATE_H = 14;
/** The screen px between a defender's name tag (ID-074) and the bar or badge under it. */
export const NAME_TAG_GAP = 2;
/**
 * The pie over a reloading defender's name tag (ID-078), in screen px: radius `r`, `gap`
 * over the plate, with a dark `edge` round it.
 */
export const RELOAD_PIE = { r: 6, gap: 2, edge: 1 } as const;
/**
 * A defender's ammo bar (ID-143), in screen px: `h` tall at zoom 1 (never under `min`),
 * right under their HP bar and as wide, with a dark `edge`; a gun loaded shell by shell
 * splits it into slots `slotGap` px apart.
 */
export const AMMO_BAR = { h: 2, min: 2, edge: 1, slotGap: 1 } as const;
/**
 * A defender's primary magazine (ID-143): the share of its rounds left and, for a gun
 * loaded shell by shell (ID-135), one slot per shell (0 for any other gun); null without a
 * gun. The magazine is today's, Extended Mags (`cards`, design §8) included.
 */
export interface AmmoLook {
  share: number;
  slots: number;
}
/**
 * How full `d`'s primary is (ID-143), or null when it is no gun. Only the primary counts:
 * a Gunner's sidearm firing meanwhile doesn't change it. A Soldier's bigger magazine with
 * their guns (ID-149) counts.
 */
export function ammoLook(
  d: Pick<Defender, 'ammo' | 'loadout'> & Partial<Pick<Defender, 'job' | 'xp' | 'plain'>>,
  cards: Pick<HordeState, 'taken' | 'cardLevels'> = { taken: [], cardLevels: {} },
): AmmoLook | null {
  const id = d.loadout.primary;
  if (id === null || !isGun(id)) return null;
  const mag = magazineOf(cards, id, d);
  if (!(mag > 0)) return null;
  const share = Math.min(1, Math.max(0, d.ammo.primary / mag));
  return { share, slots: gunOfHeld(id).shells ? mag : 0 };
}
/** The screen px an ammo bar (ID-143) takes under the HP bar, its edge included. */
export const ammoStack = (cam: Camera): number =>
  Math.max(AMMO_BAR.min, AMMO_BAR.h * cam.zoom) + 2 * AMMO_BAR.edge;
/** How much wider than its footprint a piece's sprite may draw. */
const OVERSPILL = 1.6;

/** What the renderer needs from a fight; build mode passes the base laid out the same way. */
export type Scene = Pick<
  HordeState,
  | 'layers'
  | 'posts'
  | 'turrets'
  | 'traps'
  | 'energy'
  | 'defenders'
  | 'enemies'
  | 'strikes'
  | 'bullets'
  | 'shots'
  | 'impacts'
  | 'arcs'
  | 'spits'
  | 'bursts'
  | 'grenades'
  | 'focusId'
  | 'time'
  | 'fires'
  | 'incoming'
  | 'blasts'
  | 'outcome'
> &
  // A Power Surge lights turrets on an empty bank (design §8); build mode has none.
  // `acc`, the fight time since its last step, carries bullets on between steps (ID-070).
  // The barrier cards taken show on the wall (ID-075); build mode has none.
  // Damage numbers (ID-082); build mode has none.
  // Barbed Wire's rows (ID-090); build mode has none.
  // The fight's seed picks each kill's death (ID-110); build mode has none.
  // Oil Bomb's tar bombs and slicks, Scavenged Ammo's saved rounds (ID-132); build mode has none.
  Partial<
    Pick<
      HordeState,
      | 'wave'
      | 'freeWave'
      | 'acc'
      | 'taken'
      | 'cardLevels'
      | 'barrierAt'
      | 'pops'
      | 'wire'
      | 'slabs'
      | 'seed'
      | 'tarBombs'
      | 'saves'
      | 'slicks'
      | 'clouds'
      | 'globs'
      | 'pools'
      | 'drums'
      | 'fumes'
      | 'flung'
      | 'leaving'
      | 'rush'
      | 'moat'
      | 'nextNetAt'
      | 'tech'
      | 'gunship'
    >
  > & {
    /** The game speed (1×, 3×, 5×) a fight is shown at; bullet tails grow with it (ID-070). */
    pace?: number;
    /** Survivors' speech bubbles (ID-085) and the chat clock they are timed on; build mode has none. */
    chat?: { bubbles: readonly Bubble[]; clock: number };
    /** Real seconds since the fight ended, for its last kills to finish dying (ID-110). */
    ended?: number;
  };
/** An armed skill's reach around the cursor, on the field. */
export interface Aim {
  skill: AreaSkillId;
  x: number;
  y: number;
}
/** Build mode extras (ID-065): the empty slots' ghosts, the hovered target and the selected slot. */
export interface BuildOverlay {
  selected: SlotHit | null;
  hover: Target | null;
  ghosts: { slots: readonly Ghost[]; lines: readonly number[] };
}
/** The camp around the field in the build scene (ID-065): its fence's tier and its plots. */
export interface CampView {
  fence: Tier;
  plots: readonly Plot[];
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  height: number;
}
export interface Rect {
  sx: number;
  sy: number;
  w: number;
  h: number;
}

/** A box's top face and the face toward the viewer, on screen. */
export function faces(b: Box, cam: Camera): { top: Rect; front: Rect } {
  const backTop = project({ x: b.x0, y: b.y0, z: b.z0 + b.height }, cam);
  const frontTop = project({ x: b.x1, y: b.y1, z: b.z0 + b.height }, cam);
  const frontBottom = project({ x: b.x1, y: b.y1, z: b.z0 }, cam);
  const w = frontTop.sx - backTop.sx;
  return {
    top: { sx: backTop.sx, sy: backTop.sy, w, h: frontTop.sy - backTop.sy },
    front: { sx: backTop.sx, sy: frontTop.sy, w, h: frontBottom.sy - frontTop.sy },
  };
}

const patterns = new WeakMap<HTMLImageElement | OffscreenCanvas, CanvasPattern>();

/**
 * Fills `r` with a tiling texture fixed to the world, so it pans and zooms with the
 * field: `squash` is how much the face is flattened on screen (TILT for a top face).
 * An image texture is drawn as whole images clipped to the face (ID-328): its sheet, one draw
 * for a wall face, or the image tile by tile while the sheet loads. Only a painted canvas (the
 * surround, on the backdrop's own canvas) is still a pattern fill.
 */
export function fillTexture(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | OffscreenCanvas,
  r: Rect,
  tile: number,
  squash: number,
  cam: Camera,
): void {
  const origin = project({ x: 0, y: 0 }, cam);
  const s = (tile * cam.zoom) / img.width;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    // As fillRect does, a face with a negative size covers the same box.
    const face = {
      sx: Math.min(r.sx, r.sx + r.w),
      sy: Math.min(r.sy, r.sy + r.h),
      w: Math.abs(r.w),
      h: Math.abs(r.h),
    };
    const sheet = sheetOf(img);
    const blocks = textureBlocks(img, face, origin, s, s * squash, sheet ? SHEET.tiles : 1);
    if (blocks) drawBlocks(ctx, sheet ?? img, face, blocks);
    return;
  }
  let pattern = patterns.get(img);
  if (!pattern) {
    pattern = ctx.createPattern(img, 'repeat') ?? undefined;
    if (!pattern) return;
    patterns.set(img, pattern);
  }
  pattern.setTransform(new DOMMatrix().translate(origin.sx, origin.sy).scale(s, s * squash));
  ctx.fillStyle = pattern;
  ctx.fillRect(r.sx, r.sy, r.w, r.h);
}

/** An extruded box with textured faces. */
export function drawBox(
  ctx: CanvasRenderingContext2D,
  b: Box,
  top: HTMLImageElement,
  front: HTMLImageElement,
  cam: Camera,
): void {
  const f = faces(b, cam);
  fillTexture(ctx, top, f.top, TILE.wall, TILT, cam);
  fillTexture(ctx, front, f.front, TILE.wall, HEIGHT_SCALE, cam);
}

/**
 * A sprite standing on a box's footprint: as tall as the box shows on screen, no wider
 * than `OVERSPILL` × its footprint, its bottom centre on the box's front bottom edge.
 * `stretch` fills the box instead (flat pieces such as traps).
 */
export function drawOnBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  b: Box,
  cam: Camera,
  stretch = false,
): void {
  const f = faces(b, cam);
  const w = f.top.w;
  const h = f.top.h + f.front.h;
  if (stretch) {
    ctx.drawImage(img, f.top.sx, f.top.sy, w, h);
    return;
  }
  const scale = Math.min(h / img.height, (w * OVERSPILL) / img.width);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, f.top.sx + (w - dw) / 2, f.top.sy + h - dh, dw, dh);
}

/** A drawable picture: a loaded sprite, or one cut or painted from it. */
export type Picture = HTMLImageElement | OffscreenCanvas;

const flashes = new WeakMap<Picture, OffscreenCanvas>();
/** `img`'s shape in plain white, made once per image, for a hit's flash. */
function whiteOf(img: Picture): OffscreenCanvas {
  let white = flashes.get(img);
  if (!white) {
    white = new OffscreenCanvas(img.width, img.height);
    const g = white.getContext('2d')!;
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, img.width, img.height);
    flashes.set(img, white);
  }
  return white;
}

/**
 * A sprite with its bottom centre on `feet`, `height` px (at zoom 1) for an `ART_PX`-tall
 * one, moved by its animation `pose` (anim.ts) about its feet.
 */
export function drawStanding(
  ctx: CanvasRenderingContext2D,
  img: Picture,
  feet: { sx: number; sy: number },
  height: number,
  cam: Camera,
  pose: Readonly<Pose> = STILL,
): void {
  const dh = ((height * img.height) / ART_PX) * cam.zoom;
  const dw = (img.width / img.height) * dh;
  if (pose === STILL) {
    ctx.drawImage(img, feet.sx - dw / 2, feet.sy - dh, dw, dh);
    return;
  }
  ctx.save();
  ctx.translate(feet.sx + pose.dx * cam.zoom, feet.sy - pose.lift * cam.zoom);
  ctx.rotate(pose.rot);
  ctx.scale(pose.sx, pose.sy);
  ctx.globalAlpha *= pose.alpha;
  ctx.drawImage(img, -dw / 2, -dh, dw, dh);
  if (pose.flash > 0) {
    ctx.globalAlpha *= pose.flash;
    ctx.drawImage(whiteOf(img), -dw / 2, -dh, dw, dh);
  }
  ctx.restore();
}

/** Fills `r` with the middle of `img` cut to `r`'s shape, so it is never squashed. */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: Rect): void {
  const scale = Math.max(r.w / img.width, r.h / img.height);
  const sw = r.w / scale;
  const sh = r.h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, r.sx, r.sy, r.w, r.h);
}

/** A flat rectangle outline at height `z`. */
export function outline(
  ctx: CanvasRenderingContext2D,
  r: { x0: number; x1: number; y0: number; y1: number },
  z: number,
  cam: Camera,
): void {
  const a = project({ x: r.x0, y: r.y0, z }, cam);
  const b = project({ x: r.x1, y: r.y1, z }, cam);
  ctx.strokeRect(a.sx, a.sy, b.sx - a.sx, b.sy - a.sy);
}

/** A slot's ground footprint. */
export function footprint(slot: SlotHit): { x0: number; x1: number; y0: number; y1: number } {
  const wx = COLUMNS[slot.column]!;
  const y0 = slot.row * SEGMENT_HEIGHT;
  if (slot.what === 'trap') {
    return {
      x0: TRAP_STRIP.x,
      x1: TRAP_STRIP.x + TRAP_STRIP.width,
      y0: y0 + SEGMENT_GAP,
      y1: y0 + SEGMENT_HEIGHT - SEGMENT_GAP,
    };
  }
  if (slot.what === 'segment') {
    return {
      x0: wx,
      x1: wx + WALL.depth,
      y0: y0 + SEGMENT_GAP,
      y1: y0 + SEGMENT_HEIGHT - SEGMENT_GAP,
    };
  }
  const p = PIECE[slot.what];
  const x = wx + POST_OFFSET[slot.what];
  const cy = y0 + SEGMENT_HEIGHT / 2;
  return { x0: x - p.halfWidth, x1: x + p.halfWidth, y0: cy - p.halfDepth, y1: cy + p.halfDepth };
}

export const segmentOf = (layers: readonly Layer[], column: number, row: number) =>
  layers.find((l) => l.column === column)?.segments[row];

/** An HP bar centred over `(x, y)` at height `z`. */
export function drawHpBar(
  ctx: CanvasRenderingContext2D,
  at: { x: number; y: number; z: number },
  hp: number,
  maxHp: number,
  cam: Camera,
  colour: { back: string; fill: string } = { back: COLOR.hpBack, fill: COLOR.hpFill },
  size: { w: number; h: number; min?: { w: number; h: number }; edge?: number } = HP_BAR,
  over = false,
  /** The focused enemy's bar (ID-160): a yellow outline, seen over a crowd. */
  focused = false,
): void {
  const w = Math.max(size.min?.w ?? 0, size.w * cam.zoom);
  const h = Math.max(size.min?.h ?? 0, size.h * cam.zoom);
  // `over`: `at` is the point the bar (and its edge) sits on, so it clears a head at any zoom.
  const on = project(at, cam);
  const bar = over ? { sx: on.sx, sy: on.sy - h - (size.edge ?? 0) } : on;
  if (size.edge) {
    ctx.fillStyle = COLOR.hpEdge;
    ctx.fillRect(
      bar.sx - w / 2 - size.edge,
      bar.sy - size.edge,
      w + 2 * size.edge,
      h + 2 * size.edge,
    );
  }
  ctx.fillStyle = colour.back;
  ctx.fillRect(bar.sx - w / 2, bar.sy, w, h);
  ctx.fillStyle = colour.fill;
  ctx.fillRect(bar.sx - w / 2, bar.sy, w * Math.max(0, hp / maxHp), h);
  if (focused) {
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 1;
    ctx.strokeRect(bar.sx - w / 2 - 1.5, bar.sy - 1.5, w + 3, h + 3);
  }
}

/** Where a defender's name plate sits: its anchor and how far its bottom is lifted over it. */
export function tagSpot(
  d: Pick<Defender, 'x' | 'y' | 'plain'>,
  z0: number,
  cam: Camera,
): { at: { x: number; y: number; z: number }; lift: number } {
  const at = { x: d.x, y: d.y, z: z0 + DEFENDER_TOP + HP_BAR.gap / 2 };
  // The ammo bar (ID-143) sits under the HP bar, so the plate clears both, gun or not.
  const ammo = ammoStack(cam);
  if (d.plain) {
    // The bar sits on `at` with its dark edge round it, above and below.
    const bar = Math.max(SURVIVOR_BAR.min.h, SURVIVOR_BAR.h * cam.zoom) + 2 * SURVIVOR_BAR.edge;
    return { at, lift: ammo + bar + NAME_TAG_GAP };
  }
  const half = (TAG_SPOT.h * cam.zoom) / 2;
  return {
    at: { ...at, z: z0 + DEFENDER_TOP + HP_BAR.gap + TAG_SPOT.z },
    lift: ammo + half + NAME_TAG_GAP,
  };
}

/** A footprint `half` wide and deep around `(x, y)`. */
export const around = (
  at: { x: number; y: number },
  half: { halfWidth: number; halfDepth: number },
): { x0: number; x1: number; y0: number; y1: number } => ({
  x0: at.x - half.halfWidth,
  x1: at.x + half.halfWidth,
  y0: at.y - half.halfDepth,
  y1: at.y + half.halfDepth,
});

/** One run of the camp's fence: a low wall in `tier`'s textures. */
export function drawFence(
  ctx: CanvasRenderingContext2D,
  art: Art,
  run: (typeof FENCE_RUNS)[number],
  tier: Tier,
  cam: Camera,
): void {
  const t = TIER_ART[tier];
  drawBox(ctx, { ...run, z0: 0, height: FENCE.height }, art[t.top], art[t.front], cam);
}

/** A size `px` at zoom 1, on screen, never under `EFFECT.min`. */
export const sized = (px: number, cam: Camera): number => Math.max(EFFECT.min, px * cam.zoom);

/** `#rrggbb` at `alpha`, for a gradient stop. */
export const withAlpha = (hex: string, alpha: number): string =>
  `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${alpha})`;

/** A number in [0, 1) from an enemy's id and two indices: the same every replay. */
export function fireRoll(id: number, i: number, j: number): number {
  let h =
    Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b) ^ Math.imul(j + 3, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** Each timed boss skill's wind-up glow (ID-099): read at a glance, apart from fire's orange. */
export const WIND_COLOUR: Readonly<Record<BossSkill, string>> = {
  brood: '#8fd14f',
  charge: '#e8473c',
  roar: '#ffb020',
  slab: '#dfe6ee',
  regen: '#8fd14f',
  plates: '#dfe6ee',
  // Hell's skills (ID-222): red, ice blue and a sick yellow-green, apart from the rest.
  enrage: '#ff2a2a',
  shield: '#5cc8ff',
  poison: '#b6e03a',
  // The squad skills (ID-338, ID-340): teal, violet and pink, apart from the amber Roar, the red
  // and blue Hell skills and the greens of Brood, Regen and Poison; each also has its own boss-bar
  // word and shape (a drum's ring, a pulsing ring, an outlined enemy), so colour is never the cue.
  toxic: '#2fd6b8',
  howl: '#b48cff',
  fling: '#ff7ac8',
};

/** `img` lying flat on the ground at `(x, y)`, `2r` across, squashed by the camera's tilt. */
export function groundArt(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  r: number,
  cam: Camera,
): void {
  const c = project({ x, y }, cam);
  const w = 2 * r * cam.zoom;
  const h = (w * img.height * TILT) / img.width;
  ctx.drawImage(img, c.sx - w / 2, c.sy - h / 2, w, h);
}

/** Starts a path round a circle of radius `r` on the ground at `(x, y)`, as the tilted camera sees it. */
export function groundCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  cam: Camera,
): void {
  const c = project({ x, y }, cam);
  ctx.beginPath();
  ctx.ellipse(c.sx, c.sy, r * cam.zoom, r * cam.zoom * TILT, 0, 0, Math.PI * 2);
}
