// Drawing the damage numbers and the speech bubbles.
import { DAMAGE_POP } from '../core/data.ts';
import { type Defender, type Layer, type Post, type Pop } from '../core/horde.ts';
import { CHAT, CHAT_RANK, type Bubble } from './chatter.ts';
import { PIECE, postFloor, project, type Camera, type View } from './projection.ts';
import { type Art } from './sprites.ts';
import {
  COLOR,
  type Scene,
  HP_BAR,
  tagSpot,
  OFF_FRAME,
  PLATE_H,
  MARK,
  RELOAD_PIE,
} from './renderbase.ts';
import { WALL_BAR } from './renderwall.ts';
import { enemyBarAt } from './renderenemy.ts';

/**
 * A survivor's speech bubble (ID-085), screen px and real seconds: `h` px high, its text
 * `padX` px in from each side, corners `r` round, on a dark `edge`. It sits beside its
 * speaker's name tag (ID-094), its `tail` px point `gap` px off the tag. It keeps `margin`
 * px inside the fight's frame and under the view's top. A line wider than `wrap` px goes
 * onto two lines, the card `lineH` px taller. It grows from `from` of its size over its
 * first `grow` s and fades over its last `fade` s; with reduce motion it just shows and goes.
 */
export const BUBBLE = {
  h: 18,
  wrap: 96,
  lineH: 12,
  padX: 6,
  r: 5,
  tail: 5,
  gap: 3,
  edge: 1,
  grow: 0.12,
  from: 0.6,
  fade: 0.25,
  margin: 4,
} as const;
/**
 * Damage numbers (ID-082), screen px and real seconds: a `size` px number, growing to
 * `big` px for a hit of `bigAt` or more (a wall's loss at `wallBigAt`), starts `gap` over
 * the HP bar and rises `rise` px over `life` s, fading over the last `fade` share of it.
 * A crit is `crit` times bigger, and lands `punch.extra` bigger still, settling over its
 * first `punch.time` s, drawn over the plain ones. At most `cap` show, the newest. An
 * enemy's sits `stagger` px (a crit's `critStagger`) left, centred or right by its merge
 * window, so the numbers a target keeps taking where it stands never stack; a wall's sits
 * `gap` px on the camp side of the wall, right-aligned, so what the wall lost never mixes
 * with what the enemies at it took.
 */
export const POP = {
  size: 11,
  big: 15,
  bigAt: 40,
  wallBigAt: 25,
  crit: 1.6,
  punch: { time: 0.15, extra: 0.4 },
  gap: 3,
  rise: 18,
  life: 0.9,
  fade: 0.5,
  cap: 24,
  edge: 3,
  stagger: 9,
  critStagger: 14,
  /** A resisted hit's size against a plain one's (ID-237). */
  resist: 0.85,
  /** A weak-to hit's size against a plain one's: size carries the meaning, not colour alone. */
  weak: 1.1,
  /** The word's size against the number's, and its floor in px. */
  word: 0.6,
  wordMin: 11,
} as const;

/** How a damage number shows (ID-082), or null once it is gone. */
export interface PopLook {
  text: string;
  /** Font size, px. */
  px: number;
  colour: string;
  alpha: number;
  /** Screen px off its target's centre: left, none or right (a wall's: none). */
  dx: number;
  /** Screen px risen so far. */
  rise: number;
  /** "Resists" or "Weak", small over the number, on the first few of each fit in a fight (ID-237). */
  word?: string;
}

/**
 * Damage number `p` at fight time `time` shown at game speed `pace` (it lasts the same
 * real time at any speed): its rounded amount (at least 1), a crit's with "!" and a
 * blow on the wall's as a loss; reduce motion (`still`) fades it in place, with no punch.
 */
export function popLook(p: Pop, time: number, pace: number, still: boolean): PopLook | null {
  const real = (time - p.at) / Math.max(1, pace);
  const age = real / POP.life;
  if (!(age >= 0 && age < 1)) return null;
  const n = Math.max(1, Math.round(p.amount));
  const wall = p.on === 'wall';
  const grow = Math.min(1, p.amount / (wall ? POP.wallBigAt : POP.bigAt));
  const punch = p.crit && !still ? 1 + POP.punch.extra * Math.max(0, 1 - real / POP.punch.time) : 1;
  // A resisted hit is drawn smaller and a weak one bigger (ID-237); a crit keeps its size.
  const small = p.fit === 'resist' ? POP.resist : p.fit === 'weak' ? POP.weak : 1;
  const px = (POP.size + (POP.big - POP.size) * grow) * (p.crit ? POP.crit * punch : small);
  return {
    text: wall ? `−${n}` : p.crit ? `${n}!` : `${n}`,
    px: Math.round(px),
    colour: wall
      ? COLOR.popWall
      : p.fit === 'weak'
        ? COLOR.popWeak
        : p.fit === 'resist'
          ? COLOR.popResist
          : p.crit
            ? p.top
              ? COLOR.popTopCrit
              : COLOR.popCrit
            : COLOR.popHit,
    ...(p.word && p.fit ? { word: p.fit === 'weak' ? 'Weak' : 'Resists' } : {}),
    alpha: age < 1 - POP.fade ? 1 : (1 - age) / POP.fade,
    dx: wall
      ? 0
      : ((Math.floor(p.at / DAMAGE_POP.merge + 1e-9) % 3) - 1) *
        (p.crit ? POP.critStagger : POP.stagger),
    rise: still ? 0 : POP.rise * age,
  };
}

/** The fit word's size (ID-237) over a number of `px`: about 0.6 of it, at least 11 px, never bigger than it. */
export const popWordPx = (px: number): number =>
  Math.min(px, Math.max(POP.wordMin, Math.round(px * POP.word)));

/** The damage numbers still showing, oldest first: the newest `POP.cap` of them. */
export function shownPops(pops: readonly Pop[], time: number, pace: number): Pop[] {
  return pops.filter((p) => popLook(p, time, pace, true)).slice(-POP.cap);
}

/** Each damage number over what took the hit (ID-082), on a dark edge so it reads on any ground. */
export function drawPops(
  ctx: CanvasRenderingContext2D,
  art: Art,
  scene: Scene,
  still: boolean,
  cam: Camera,
) {
  const pace = scene.pace ?? 1;
  const pops = shownPops(scene.pops ?? [], scene.time, pace);
  if (pops.length === 0) return;
  ctx.save();
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = POP.edge;
  ctx.strokeStyle = COLOR.popEdge;
  // Crits last, so a plain hit beside one never paints over it.
  for (const p of [...pops.filter((k) => !k.crit), ...pops.filter((k) => k.crit)]) {
    const look = popLook(p, scene.time, pace, still)!;
    // Clear of the HP bar: over the enemy's, or over the whole wall's (a segment only gets lower).
    const bar =
      p.on === 'wall'
        ? {
            at: { x: p.x, y: p.y, z: PIECE.wall.height + HP_BAR.gap },
            h: Math.max(WALL_BAR.min.h, WALL_BAR.h * cam.zoom),
          }
        : { at: enemyBarAt(art, p.on, p.x, p.y), h: HP_BAR.h * cam.zoom };
    const at = project(bar.at, cam);
    const h = bar.h;
    ctx.globalAlpha = look.alpha;
    const numberFont = `bold ${look.px}px system-ui, sans-serif`;
    // The fit's word (ID-237): small, about 0.6 of the number, never under 11 px, and never bigger than the number.
    const wordFont = `bold ${popWordPx(look.px)}px system-ui, sans-serif`;
    ctx.font = numberFont;
    const y = at.sy - h - POP.gap - look.rise;
    // A wall's loss on the camp side of its back face; an enemy's centred over it.
    ctx.textAlign = p.on === 'wall' ? 'right' : 'center';
    let x = p.on === 'wall' ? at.sx - POP.gap : at.sx + look.dx;
    if (p.on !== 'wall') {
      // Number and word stay inside the canvas, by their measured width (no cut at the edge).
      let wide = ctx.measureText(look.text).width;
      if (look.word) {
        ctx.font = wordFont;
        wide = Math.max(wide, ctx.measureText(look.word).width);
        ctx.font = numberFont;
      }
      const room = (ctx.canvas?.width ?? 0) / (ctx.getTransform?.().a || 1);
      if (room > 0) x = Math.min(Math.max(x, wide / 2 + POP.edge), room - wide / 2 - POP.edge);
    }
    ctx.strokeText(look.text, x, y);
    ctx.fillStyle = look.colour;
    ctx.fillText(look.text, x, y);
    if (look.word) {
      ctx.font = wordFont;
      const up = y - look.px - 2;
      ctx.strokeText(look.word, x, up);
      ctx.fillText(look.word, x, up);
    }
  }
  ctx.restore();
}

/** How a speech bubble shows (ID-085), or null once it is gone. */
export interface BubbleLook {
  /** Its size against full size, about the tail's point. */
  scale: number;
  alpha: number;
}

/**
 * Speech bubble `b` at chat clock `clock` (real seconds): it grows in and fades out; with
 * reduce motion (`still`) it is simply there for its life.
 */
export function bubbleLook(b: Bubble, clock: number, still: boolean): BubbleLook | null {
  const age = clock - b.at;
  if (!(age >= 0 && age < CHAT.life)) return null;
  if (still) return { scale: 1, alpha: 1 };
  const grown = Math.min(1, age / BUBBLE.grow);
  const left = CHAT.life - age;
  return {
    scale: BUBBLE.from + (1 - BUBBLE.from) * grown,
    alpha: left < BUBBLE.fade ? left / BUBBLE.fade : 1,
  };
}

/**
 * The speaker's name plate (screen px) for bubble `b`, its name `nameW` px wide: where
 * they stood when they spoke, on the floor of their post (or the ground while walking).
 */
export function bubbleTag(
  b: Bubble,
  layers: readonly Layer[],
  posts: readonly Post[],
  cam: Camera,
  nameW: number,
): ScreenBox {
  const post = b.postId === null ? undefined : posts.find((p) => p.id === b.postId);
  const z0 = post ? postFloor(layers, post) : 0;
  const { at, lift } = tagSpot({ x: b.x, y: b.y, plain: b.plain ? true : undefined }, z0, cam);
  const p = project(at, cam);
  const half = nameW / 2 + OFF_FRAME.pad;
  return { x0: p.sx - half, x1: p.sx + half, y0: p.sy - lift - PLATE_H, y1: p.sy - lift };
}

/**
 * Where a `w`×`h` card goes beside its speaker's name plate `tag` (ID-094): level with
 * it, on its right, its tail's point `BUBBLE.gap` px off the plate; on its left when the
 * right has no room in a `viewW` px view. With room on neither side it slides inside
 * the frame (`left`, where a fight's frame starts showing, to the view's right edge) and
 * its tail leans to keep its aim. `x0`/`y0` is the card's top-left corner.
 */
export function bubbleSide(
  tag: ScreenBox,
  w: number,
  h: number,
  viewW: number,
  left = 0,
): { x0: number; y0: number; tipX: number; tipY: number } {
  const { gap, tail, margin } = BUBBLE;
  const tipY = (tag.y0 + tag.y1) / 2;
  const y0 = tipY - h / 2;
  const right = tag.x1 + gap;
  const leftTip = tag.x0 - gap;
  const lo = left + margin;
  const hi = viewW - margin - w;
  if (right + tail <= hi) return { x0: right + tail, y0, tipX: right, tipY };
  if (leftTip - tail - w >= lo) return { x0: leftTip - tail - w, y0, tipX: leftTip, tipY };
  // Room on neither side: as far right as the view allows, never left of the frame.
  return { x0: Math.max(lo, hi), y0, tipX: right, tipY };
}

/**
 * A bubble's line as it shows (ID-094): one line, or wider than `BUBBLE.wrap` px (by
 * `width`) two, split at the space that leaves the wider half narrowest. One word stays whole.
 */
export function bubbleLines(line: string, width: (text: string) => number): string[] {
  if (width(line) <= BUBBLE.wrap) return [line];
  let best: string[] = [line];
  let widest = Infinity;
  for (let i = line.indexOf(' '); i > 0; i = line.indexOf(' ', i + 1)) {
    const two = [line.slice(0, i), line.slice(i + 1)];
    const w = Math.max(width(two[0]!), width(two[1]!));
    if (w < widest) [best, widest] = [two, w];
  }
  return best;
}

/** A bubble's card to place (screen px): its top-left corner, its size and its event's rank. */
export interface BubbleSpot {
  x0: number;
  y0: number;
  w: number;
  h: number;
  rank: number;
}

/** A screen rect: left, right, top, bottom. */
export interface ScreenBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * How far (px) each bubble's card rises over its spot so it never overlaps another's card
 * or a `blocked` box (the survivors' name tags and reload pies). Higher ranks (then
 * earlier ones) keep their spot; the rest rise clear. One pushed past the view's top is
 * `hidden`.
 */
export function bubbleLayout(
  spots: readonly BubbleSpot[],
  blocked: readonly ScreenBox[] = [],
): { lift: number; hidden: boolean }[] {
  const { gap } = BUBBLE;
  const out = spots.map(() => ({ lift: 0, hidden: false }));
  const order = spots.map((_, i) => i).sort((a, b) => spots[b]!.rank - spots[a]!.rank || a - b);
  const placed: ScreenBox[] = [...blocked];
  for (const i of order) {
    const s = spots[i]!;
    const x0 = s.x0;
    const x1 = x0 + s.w;
    let y1 = s.y0 + s.h;
    // Rise past every card it would overlap until it overlaps none.
    for (let moved = true; moved;) {
      moved = false;
      for (const p of placed) {
        if (x0 < p.x1 + gap && x1 > p.x0 - gap && y1 - s.h < p.y1 + gap && y1 > p.y0 - gap) {
          y1 = p.y0 - gap;
          moved = true;
        }
      }
    }
    out[i]!.lift = s.y0 + s.h - y1;
    if (y1 - s.h < BUBBLE.margin) {
      out[i]!.hidden = true;
      continue;
    }
    placed.push({ x0, x1, y0: y1 - s.h, y1 });
  }
  return out;
}

/**
 * Survivors' speech bubbles (ID-085): each line on a pale rounded card beside its
 * speaker's name tag where they stood when they spoke, level with it, its short tail
 * pointing back at the name (ID-094), so every line reads as its speaker's even in a
 * crowded squad. One that would overlap another bubble, a tag or a reload pie rises
 * clear, its tail leaning to keep its aim.
 */
export function drawBubbles(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  still: boolean,
  cam: Camera,
  view: View,
  standing: readonly { d: Defender; z0: number }[],
  left: number,
) {
  const chat = scene.chat;
  if (!chat || chat.bubbles.length === 0) return;
  ctx.save();
  ctx.font = MARK.plate;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // Each drawn survivor's name plate and the reload pie's spot over it.
  const pie = RELOAD_PIE.gap + 2 * (RELOAD_PIE.r + RELOAD_PIE.edge);
  const tags: ScreenBox[] = standing.map(({ d, z0 }) => {
    const { at, lift } = tagSpot(d, z0, cam);
    const p = project(at, cam);
    const w = ctx.measureText(d.name).width + 2 * OFF_FRAME.pad;
    return { x0: p.sx - w / 2, x1: p.sx + w / 2, y0: p.sy - lift - PLATE_H - pie, y1: p.sy - lift };
  });
  const width = (t: string) => ctx.measureText(t).width;
  const shown = chat.bubbles.flatMap((b) => {
    const look = bubbleLook(b, chat.clock, still);
    if (!look) return [];
    const name = scene.defenders.find((d) => d.id === b.by)?.name ?? '';
    const tag = bubbleTag(b, scene.layers, scene.posts, cam, width(name));
    const lines = bubbleLines(b.line, width);
    const w = Math.max(...lines.map(width)) + 2 * BUBBLE.padX;
    const h = BUBBLE.h + (lines.length - 1) * BUBBLE.lineH;
    return [{ b, look, side: bubbleSide(tag, w, h, view.w, left), lines, w, h }];
  });
  const layout = bubbleLayout(
    shown.map(({ b, side, w, h }) => ({
      x0: side.x0,
      y0: side.y0,
      w,
      h,
      rank: CHAT_RANK[b.event],
    })),
    tags,
  );
  shown.forEach(({ look, side, lines, w, h }, i) => {
    const { lift, hidden } = layout[i]!;
    if (hidden) return;
    const { r, tail } = BUBBLE;
    ctx.save();
    ctx.globalAlpha = look.alpha;
    // About the card's own centre, so a growing card stays inside the spot laid out for it.
    const cx = side.x0 + w / 2;
    const cy = side.y0 - lift + h / 2;
    ctx.translate(cx, cy);
    ctx.scale(look.scale, look.scale);
    // The card, lifted clear, and the tail from its side to the speaker's name (at
    // `(tx, ty)` from here), its base kept clear of the rounded corners.
    const x0 = -w / 2;
    const y0 = -h / 2;
    const tx = side.tipX - cx;
    const ty = side.tipY - cy;
    const edge = tx < 0 ? x0 : x0 + w;
    const half = Math.min(tail, (h - 2 * r) / 2);
    const base = Math.min(y0 + h - r - half, Math.max(y0 + r + half, ty));
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, r);
    ctx.moveTo(edge, base - half);
    ctx.lineTo(tx, ty);
    ctx.lineTo(edge, base + half);
    ctx.fillStyle = COLOR.bubble;
    ctx.strokeStyle = COLOR.bubbleEdge;
    ctx.lineWidth = BUBBLE.edge * 2;
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = COLOR.bubbleText;
    lines.forEach((t, k) => ctx.fillText(t, 0, (k - (lines.length - 1) / 2) * BUBBLE.lineH));
    ctx.restore();
  });
  ctx.restore();
}
