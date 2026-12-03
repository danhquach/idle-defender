// Drawing enemies and bosses: bodies, shadows, death pieces, bursts, boss wind-up cues, marks and spits.
import {
  BOSS_SKILL,
  ELITE,
  ENEMIES,
  ENEMY_RADIUS,
  SPEWER,
  SWOLLEN,
  type BossSkill,
  type EnemyKind,
} from '../core/data.ts';
import {
  plated,
  poisonTarget,
  radiusOf,
  scorched,
  stunned,
  underFire,
  enraged,
  shielded,
  windingUp,
  type HordeState,
  type Burst,
  type Enemy,
  type Glob,
  type Pool,
  type Slab,
  type Spit,
} from '../core/horde.ts';
import { SPIT, spitFly, spitFrames } from './spit.ts';
import {
  CUTS,
  DEATH,
  deathOf,
  deathPose,
  dustOf,
  limbFlight,
  sprayOf,
  type Cut,
  type Death,
  type SpritePoint,
} from './death.ts';
import { HEIGHT_SCALE, project, TILT, type Camera } from './projection.ts';
import {
  PLATE_BURST,
  STILL,
  type Animator,
  type Crack,
  type EnemyFrame,
  type Pose,
} from './anim.ts';
import { BASE_ART, ENEMY_ART, PLATED_ART, ART_PX, type Art, type EnemyArt } from './sprites.ts';
import {
  ENEMY,
  COLOR,
  drawStanding,
  STAND,
  type Picture,
  groundCircle,
  HP_BAR,
  withAlpha,
  WIND_COLOUR,
  groundArt,
  type Scene,
  sized,
} from './renderbase.ts';
import { type Point } from './rendershots.ts';
import { SLICK } from './rendereffects.ts';

/** An enemy's shadow on the ground, `size` × a Shambler's, `alpha` as solid as a living one's. */
export function drawShadow(
  ctx: CanvasRenderingContext2D,
  at: { sx: number; sy: number },
  alpha: number,
  cam: Camera,
  size = 1,
): void {
  const r = ENEMY.shadow * size * cam.zoom;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = COLOR.shadow;
  ctx.beginPath();
  ctx.ellipse(at.sx, at.sy, r, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * The frames `e` is drawn with (design §15): its kind's, or with Armour Plates (ID-211) its
 * plated look while they hold and its broken one after.
 */
export function enemyArtOf(e: Pick<Enemy, 'kind' | 'horror'>): EnemyArt {
  const looks = PLATED_ART[e.kind];
  if (!looks || !e.horror?.skills.includes('plates')) return ENEMY_ART[e.kind];
  return plated(e) ? looks.plated : looks.broken;
}

/**
 * An enemy's body, feet on `feet`, in `pose`: `frames` (its look, `enemyArtOf`), scaled by
 * its kind's radius (a Shambler's is the reference).
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  art: Art,
  kind: EnemyKind,
  frames: EnemyArt,
  frame: EnemyFrame,
  feet: { sx: number; sy: number },
  cam: Camera,
  pose: Readonly<Pose>,
): void {
  const size = ENEMIES[kind].radius / ENEMY_RADIUS;
  const img = art[frame === 'attack' ? frames.attack : frames.walk[frame]];
  drawStanding(ctx, img, feet, STAND.enemy * size, cam, pose);
}

/** The share of the dust puff's art, from its top, that is cloud (ID-110). */
const DUST_CLOUD = 0.8;

/** A corpse frame cut along one `Cut` (ID-110): the body without the piece, and the piece alone. */
interface Pieces {
  body: Picture;
  piece: Picture;
}

const cutCache = new WeakMap<Picture, Map<Cut, Pieces | null>>();
/**
 * `img` cut along `cut`, made once per image and cut; null where the browser has no
 * `OffscreenCanvas`, and the death that needs it falls back to a plain fall. The cut
 * canvases serve at once and are swapped for plain images once those load: a canvas can
 * draw many times slower than a decoded image, which a crowd of deaths would feel.
 */
function piecesOf(img: Picture, cut: Cut): Pieces | null {
  let byCut = cutCache.get(img);
  if (!byCut) cutCache.set(img, (byCut = new Map()));
  const known = byCut.get(cut);
  if (known !== undefined) return known;
  const paint = (op: 'destination-out' | 'destination-in'): OffscreenCanvas | null => {
    const canvas = new OffscreenCanvas(img.width, img.height);
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = op;
    g.beginPath();
    for (const [x, y] of cut.poly) g.lineTo(x, y);
    g.closePath();
    g.fill();
    return canvas;
  };
  let made: Pieces | null = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    const body = paint('destination-out');
    const piece = paint('destination-in');
    if (body && piece) {
      made = { body, piece };
      const cache = byCut;
      void Promise.all([asImage(body), asImage(piece)]).then(([b, p]) => {
        if (b && p) cache.set(cut, { body: b, piece: p });
      });
    }
  }
  byCut.set(cut, made);
  return made;
}

/** `canvas` as a loaded image (a `data:` URL, which the page's CSP allows), or null if it can't be. */
async function asImage(canvas: OffscreenCanvas): Promise<HTMLImageElement | null> {
  try {
    if (typeof canvas.convertToBlob !== 'function') return null;
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const url = await new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => (typeof reader.result === 'string' ? ok(reader.result) : fail());
      reader.onerror = () => fail();
      reader.readAsDataURL(blob);
    });
    const image = new Image();
    await new Promise<void>((ok, fail) => {
      image.onload = () => ok();
      image.onerror = () => fail();
      image.src = url;
    });
    return image;
  } catch {
    return null;
  }
}

/** A cut's bounding box on its sprite: left, top, right, bottom. */
function boxOf(poly: readonly SpritePoint[]): [number, number, number, number] {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Gore `gore` on a dying body posed `pose` (its frame `img`, `height` as `drawStanding`),
 * at the wound `at` (sprite px) facing `turn` (degrees clockwise from up), `scale` sprite
 * px per gore px, see-through `alpha`. With `rising` its bottom sits on the wound (a spray
 * out of it); otherwise its centre does (a stump over it).
 */
function drawOnBody(
  ctx: CanvasRenderingContext2D,
  img: Picture,
  gore: Picture,
  feet: { sx: number; sy: number },
  height: number,
  cam: Camera,
  pose: Readonly<Pose>,
  at: SpritePoint,
  turn: number,
  scale: number,
  alpha: number,
  rising: boolean,
): void {
  const k = (height / ART_PX) * cam.zoom;
  const w = gore.width * scale * k;
  const h = gore.height * scale * k;
  ctx.save();
  ctx.translate(feet.sx + pose.dx * cam.zoom, feet.sy - pose.lift * cam.zoom);
  ctx.rotate(pose.rot);
  ctx.scale(pose.sx, pose.sy);
  ctx.globalAlpha *= pose.alpha * alpha;
  ctx.translate((at[0] - img.width / 2) * k, (at[1] - img.height) * k);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(gore, -w / 2, rising ? -h : -h / 2, w, h);
  ctx.restore();
}

/**
 * Where a thrown limb is drawn (ID-110): it spins about its own middle as it arcs out
 * from the body's side and drops to lie on the ground, as a pose about the body's feet for
 * `drawStanding` (`k` px at zoom 1 per sprite px of `img`, `big` its elite size).
 */
export function limbPose(
  cut: Cut,
  img: Picture,
  k: number,
  big: number,
  since: number,
  body: Readonly<Pose>,
): Pose {
  const { u, spin } = limbFlight(since);
  const [x0, y0, x1, y1] = boxOf(cut.poly);
  const cx = ((x0 + x1) / 2 - img.width / 2) * k;
  const cy = ((y0 + y1) / 2 - img.height) * k;
  // Its middle comes to rest a little over the ground, as high as it lies thick.
  const rest = -0.4 * Math.min(x1 - x0, y1 - y0) * k;
  const tx = cx + Math.sign(cx || 1) * DEATH.limb.throw * u;
  const ty = cy + (rest - cy) * u * u - DEATH.limb.pop * 4 * u * (1 - u);
  const rx = cx * Math.cos(spin) - cy * Math.sin(spin);
  const ry = cx * Math.sin(spin) + cy * Math.cos(spin);
  return {
    ...STILL,
    dx: tx - rx,
    lift: ry - ty,
    rot: spin,
    sx: big,
    sy: big,
    alpha: body.alpha,
    flash: body.flash,
  };
}

/**
 * An enemy `since` s dead (ID-110), in the death the fight's `seed` picked for it, and its
 * body's pose (for its fire). Reduce motion keeps one plain death, with no limbs, spray
 * or dust; a death whose pieces can't be cut falls back to a plain fall.
 */
export function drawDeath(
  ctx: CanvasRenderingContext2D,
  art: Art,
  e: Enemy,
  since: number,
  seed: number,
  feet: { sx: number; sy: number },
  cam: Camera,
  anim: Animator,
): Readonly<Pose> {
  // It dies in the look it had (ID-211): plated, or its plates broken.
  const img = art[enemyArtOf(e).walk[1]];
  let death: Death = anim.reduced ? 'back' : deathOf(seed, e);
  const cut =
    death === 'head' ? CUTS[e.kind]?.head : death === 'limb' ? CUTS[e.kind]?.limb : undefined;
  const pieces = cut ? piecesOf(img, cut) : null;
  // Without its pieces it falls whole; `cut` then goes unused (the `!pieces` check below).
  if (!pieces && (death === 'head' || death === 'limb')) death = 'back';
  const pose = anim.shown(deathPose(death, since));
  const big = e.elite ? ELITE.size : 1;
  const body = { ...pose, sx: pose.sx * big, sy: pose.sy * big };
  const height = STAND.enemy * (ENEMIES[e.kind].radius / ENEMY_RADIUS);
  drawShadow(ctx, feet, pose.alpha, cam, radiusOf(e) / ENEMY_RADIUS);
  if (!cut || !pieces) {
    // The boss's dust rises behind it, so its outline stays clear through the cloud.
    const dust = death === 'boss' ? dustOf(since) : null;
    if (dust) {
      const puff = art[dust.art];
      const k = (height / ART_PX) * big * cam.zoom;
      // The cloud only: the flat streak of ground the art has under it is left off.
      const sh = puff.height * DUST_CLOUD;
      const w = img.width * k * DEATH.boss.dust * dust.grow;
      const h = (w * sh) / puff.width;
      // It rises where the body lands: half its height in front of its feet.
      const x = feet.sx - (img.height * k) / 2;
      ctx.globalAlpha = dust.alpha;
      ctx.drawImage(puff, 0, 0, puff.width, sh, x - w / 2, feet.sy - h * 0.9, w, h);
      ctx.globalAlpha = 1;
    }
    drawStanding(ctx, img, feet, height, cam, body);
    return body;
  }
  drawStanding(ctx, pieces.body, feet, height, cam, body);
  const [x0, y0, x1, y1] = boxOf(cut.poly);
  const stump = art[DEATH.art.stump];
  const stumpScale = (DEATH.stump * Math.min(x1 - x0, y1 - y0)) / stump.width;
  drawOnBody(ctx, img, stump, feet, height, cam, body, cut.at, cut.turn, stumpScale, 1, false);
  if (death === 'limb') {
    const k = (height * big) / ART_PX;
    const flying = limbPose(cut, img, k, big, since, pose);
    drawStanding(ctx, pieces.piece, feet, height, cam, flying);
    // Its own bloody end, so even a small limb reads as one, not debris.
    const end = cut.turn + 180;
    drawOnBody(ctx, img, stump, feet, height, cam, flying, cut.at, end, stumpScale, 1, false);
  } else {
    const spray = sprayOf(since);
    if (spray) {
      const gore = art[spray.art];
      const scale = (DEATH.head.size * (y1 - y0) * spray.grow) / gore.height;
      drawOnBody(
        ctx,
        img,
        gore,
        feet,
        height,
        cam,
        body,
        cut.at,
        cut.turn,
        scale,
        spray.alpha,
        true,
      );
    }
  }
  return body;
}

/** A Swollen blowing up: an acid-green ring swelling and fading (design §9, ID-023). */
export function drawBurst(
  ctx: CanvasRenderingContext2D,
  k: Burst,
  time: number,
  cam: Camera,
): void {
  const age = (time - k.at) / SWOLLEN.burst;
  if (age < 0 || age >= 1) return;
  groundCircle(ctx, k.x, k.y, ENEMIES.swollen.radius * (1 + 2 * age), cam);
  ctx.globalAlpha = 0.7 * (1 - age);
  ctx.fillStyle = COLOR.acid;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Where an enemy's HP bar sits: just over its sprite's top (its frames share one height),
 * so it never covers the head.
 */
export function enemyBarAt(art: Art, kind: EnemyKind, x: number, y: number, scale = 1) {
  const size = (scale * ENEMIES[kind].radius) / ENEMY_RADIUS;
  const top = (STAND.enemy * size * art[ENEMY_ART[kind].walk[1]].height) / ART_PX;
  return { x, y, z: top / HEIGHT_SCALE + HP_BAR.gap / 2 };
}
/** Boss cue looks (ID-099): px at zoom 1; `lean` radians back, `swell` share taller at full wind-up. */
export const BOSS_LOOK = {
  lean: 0.14,
  swell: 0.1,
  roar: 'rgba(255, 176, 32, 0.55)',
  slab: '#8f897e',
  slabEdge: '#3f3a33',
  slabSize: { w: 36, h: 24 },
  slabArc: 120,
  dust: 'rgba(185, 178, 166, 0.6)',
  /** Hell's skills (ID-222): Enrage's steady ring and glow, Shield's rings, Cauterise's scorch, Poison. */
  enrage: '#ff2a2a',
  shield: '#5cc8ff',
  scorch: '#ff7a2a',
  poison: '#b6e03a',
  glob: '#8fb82a',
  /** Cauterise (ID-245): the dashed deep-orange ring of a scorched enemy that is no boss. */
  scorchRing: '#ff8a3d',
  /** Adrenaline (ID-245): the glow under a boosted survivor, amber at 20%, red-orange at 35%. */
  rush: '#ffb52e',
  rushHeavy: '#ff5a2a',
  /** Suppressing Fire (ID-235): the pale ring of an enemy under fire. */
  fire: '#e8eef8',
} as const;

/** The skill `e` winds up and how far along, 0…1 (ID-099); null when none. */
export function windCue(
  scene: Pick<HordeState, 'time'>,
  e: Enemy,
): { skill: BossSkill; k: number } | null {
  const skill = windingUp(scene, e);
  const at = skill === null ? undefined : e.horror?.next[skill];
  if (skill === null || at === undefined) return null;
  // Suppressing Fire (ID-235) stretches a wind-up: the tell is measured against its new length.
  const length = BOSS_SKILL.windUp + (e.horror?.longer?.[skill] ?? 0);
  return { skill, k: Math.min(1, Math.max(0, 1 - (at - scene.time) / length)) };
}

/** A boss's body (ID-099): a mini-boss drawn `ELITE.size` big; a wind-up leans it back and swells it. */
export function bossPose(
  pose: Readonly<Pose>,
  e: Enemy,
  wind: { k: number } | null,
): Readonly<Pose> {
  const big = e.elite ? ELITE.size : 1;
  const k = wind?.k ?? 0;
  if (big === 1 && k === 0) return pose;
  return {
    ...pose,
    rot: pose.rot + BOSS_LOOK.lean * k,
    sx: pose.sx * big * (1 + (BOSS_LOOK.swell / 2) * k),
    sy: pose.sy * big * (1 + BOSS_LOOK.swell * k),
  };
}

/** A wind-up's glow (ID-099): the skill's colour swelling round the body as it nears. */
export function drawWindUp(
  ctx: CanvasRenderingContext2D,
  wind: { skill: BossSkill; k: number },
  feet: Point,
  size: number,
  clock: number,
  cam: Camera,
): void {
  const r = ENEMY.shadow * size * (1.6 + 0.8 * wind.k) * cam.zoom;
  const cy = feet.sy - r * 1.3;
  const pulse = 0.85 + 0.15 * Math.sin(clock * 18);
  const glow = ctx.createRadialGradient(feet.sx, cy, 0, feet.sx, cy, r);
  glow.addColorStop(0, withAlpha(WIND_COLOUR[wind.skill], (0.35 + 0.55 * wind.k) * pulse));
  glow.addColorStop(1, withAlpha(WIND_COLOUR[wind.skill], 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(feet.sx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const FOCUS_RING = { min: 2, swell: 0.6 } as const;
/**
 * The focused enemy's ring at its feet (ID-160): yellow on a dark edge, so it stands apart
 * from tracers and crit numbers, at least `FOCUS_RING.min` px; `pulse` (1 → 0 just after
 * a click) swells it by `FOCUS_RING.swell`.
 */
export function drawFocusRing(
  ctx: CanvasRenderingContext2D,
  feet: Point,
  pulse: number,
  cam: Camera,
): void {
  const r = ENEMY.shadow * 1.8 * cam.zoom * (1 + FOCUS_RING.swell * pulse);
  const w = Math.max(FOCUS_RING.min, 2 * cam.zoom);
  ctx.beginPath();
  ctx.ellipse(feet.sx, feet.sy, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = COLOR.focusEdge;
  ctx.lineWidth = w + 2;
  ctx.stroke();
  ctx.strokeStyle = COLOR.focus;
  ctx.lineWidth = w;
  ctx.stroke();
}

/** A roared enemy (ID-099): an amber ring on the ground under it. */
export function drawRoared(ctx: CanvasRenderingContext2D, e: Enemy, cam: Camera): void {
  groundCircle(ctx, e.x, e.y, radiusOf(e) * 1.3, cam);
  ctx.strokeStyle = BOSS_LOOK.roar;
  ctx.lineWidth = Math.max(1.5, 2.5 * cam.zoom);
  ctx.stroke();
}

/**
 * A Hell skill's or card's mark on a boss or an enemy it covers (ID-222), under the sprite:
 * Enrage a steady red ring and glow; a shield boss the blue ring of its aura; a shielded
 * enemy a thin blue ring; Cauterise (ID-245) an orange fill and ring on a scorched boss (any
 * other enemy's dashed ring is drawn with the rest in one stroke, `drawScorchRings`);
 * Suppressing Fire (ID-235) a faint pale ring on anyone under fire, one stroke, cheap on a
 * full late horde.
 */
export function drawHellMarks(
  ctx: CanvasRenderingContext2D,
  scene: Pick<HordeState, 'time'>,
  e: Enemy,
  cam: Camera,
): void {
  const r = radiusOf(e);
  const ring = (radius: number, colour: string, width: number, alpha: number): void => {
    groundCircle(ctx, e.x, e.y, radius, cam);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(1.5, width * cam.zoom);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  if (enraged(e)) {
    groundCircle(ctx, e.x, e.y, r * 1.5, cam);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(BOSS_LOOK.enrage, 0.22);
    ctx.fill();
    ctx.restore();
    ring(r * 1.5, BOSS_LOOK.enrage, 3, 0.9);
  }
  if (e.horror?.shieldOn && !stunned(scene, e)) {
    ring(BOSS_SKILL.shield.radius, BOSS_LOOK.shield, 2, 0.45);
  }
  if (shielded(e)) ring(r * 1.3, BOSS_LOOK.shield, 2, 0.9);
  if (e.horror && scorched(scene, e)) {
    groundCircle(ctx, e.x, e.y, r * 1.4, cam);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(BOSS_LOOK.scorch, 0.3);
    ctx.fill();
    ctx.restore();
    ring(r * 1.4, BOSS_LOOK.scorch, 2.5, 0.85);
  }
  if (underFire(scene, e)) ring(r * 1.2, BOSS_LOOK.fire, 1.5, 0.5);
}

/**
 * A Poison pool lying on the ground (ID-222), flat under every sprite: the slick's art at half
 * strength under a pulsing green wash and a few rising bubbles, so it reads as acid and not tar;
 * it fades in and out. Held still with Reduce motion (`clock` 0).
 */
export function drawPool(
  ctx: CanvasRenderingContext2D,
  art: Art,
  p: Pool,
  time: number,
  clock: number,
  cam: Camera,
): void {
  const fade = Math.min(1, (time - p.at) / 0.3, (p.until - time) / 0.6);
  if (!(fade > 0)) return;
  const r = BOSS_SKILL.poison.radius;
  ctx.globalAlpha = 0.5 * fade;
  groundArt(ctx, art[BASE_ART.slick], p.x, p.y, r * SLICK.art, cam);
  const pulse = 0.8 + 0.2 * Math.sin(clock * 5);
  groundCircle(ctx, p.x, p.y, r, cam);
  ctx.globalAlpha = 0.45 * fade * pulse;
  ctx.fillStyle = BOSS_LOOK.poison;
  ctx.fill();
  ctx.globalAlpha = fade;
  ctx.strokeStyle = BOSS_LOOK.poison;
  ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
  ctx.stroke();
  ctx.fillStyle = '#eaffa0';
  for (let i = 0; i < 4; i++) {
    const phase = (clock * 0.7 + i * 0.25) % 1;
    const bx = p.x + Math.cos(i * 2.4) * r * 0.5;
    const c = project({ x: bx, y: p.y + Math.sin(i * 2.4) * r * 0.4, z: 14 * phase }, cam);
    ctx.globalAlpha = fade * (1 - phase);
    ctx.beginPath();
    ctx.arc(c.sx, c.sy, Math.max(1, 3 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * A Poison glob arcing from its boss to a survivor's slot (ID-222), like a slab's throw but
 * green: a blob with its shadow; the slot's ring is `drawPoisonMark`'s.
 */
export function drawGlob(ctx: CanvasRenderingContext2D, g: Glob, time: number, cam: Camera): void {
  const t = Math.min(1, Math.max(0, (time - g.at) / (g.lands - g.at)));
  const x = g.fromX + (g.x - g.fromX) * t;
  const y = g.fromY + (g.y - g.fromY) * t;
  const shadow = project({ x, y }, cam);
  ctx.fillStyle = COLOR.shadow;
  ctx.beginPath();
  ctx.ellipse(shadow.sx, shadow.sy, 10 * cam.zoom, 4 * cam.zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  const c = project({ x, y, z: ENEMY.z + 4 * BOSS_LOOK.slabArc * t * (1 - t) }, cam);
  ctx.fillStyle = BOSS_LOOK.glob;
  ctx.strokeStyle = BOSS_LOOK.poison;
  ctx.lineWidth = Math.max(1, 2 * cam.zoom);
  ctx.beginPath();
  ctx.arc(c.sx, c.sy, 9 * cam.zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/**
 * Cauterise (ID-245): every scorched enemy that is no boss gets a faint dashed deep-orange
 * ring on the ground, all in one path and one stroke, so a crowd costs one draw. Wider than
 * and dashed against Suppressing Fire's solid pale ring, so the two never read alike.
 */
export function drawScorchRings(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'time' | 'enemies'>,
  cam: Camera,
): void {
  let any = false;
  for (const e of scene.enemies) {
    if (e.horror || !scorched(scene, e)) continue;
    if (!any) {
      ctx.beginPath();
      any = true;
    }
    const c = project({ x: e.x, y: e.y }, cam);
    const rx = radiusOf(e) * 1.45 * cam.zoom;
    ctx.moveTo(c.sx + rx, c.sy);
    ctx.ellipse(c.sx, c.sy, rx, rx * TILT, 0, 0, Math.PI * 2);
  }
  if (!any) return;
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = BOSS_LOOK.scorchRing;
  ctx.lineWidth = Math.max(2, 2 * cam.zoom);
  ctx.setLineDash([6 * cam.zoom, 4 * cam.zoom]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/**
 * Where the next Poison pool will land, shown from the start of its boss's wind-up until the
 * pool is down (ID-222): survivors can't move, so the target slot is marked early. A green
 * ring the pool's size, pulsing, on the nearest living survivor's slot.
 */
export function drawPoisonMarks(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, 'time' | 'enemies' | 'defenders' | 'globs'>,
  clock: number,
  cam: Camera,
): void {
  const marks: { x: number; y: number }[] = [];
  for (const g of scene.globs ?? []) marks.push({ x: g.x, y: g.y });
  for (const e of scene.enemies) {
    if (windingUp(scene, e) !== 'poison') continue;
    const at = poisonTarget(scene, e);
    if (at) marks.push(at);
  }
  for (const m of marks) {
    groundCircle(ctx, m.x, m.y, BOSS_SKILL.poison.radius, cam);
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(clock * 12);
    ctx.strokeStyle = BOSS_LOOK.poison;
    ctx.lineWidth = Math.max(2, 3 * cam.zoom);
    ctx.setLineDash([8 * cam.zoom, 6 * cam.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}

/**
 * Armour Plates breaking (ID-211), `time` in fight seconds: the pieces burst out from under
 * the enemy over `PLATE_BURST.spread` s, growing to `size` × its radius across, and lie
 * flat where they fell, fading over the last `fade` s. With Reduce motion (`still`) they
 * lie at full size from the start. Null once gone (or before it broke).
 */
export function crackLook(
  time: number,
  c: Pick<Crack, 'at' | 'r'>,
  still: boolean,
): { r: number; alpha: number } | null {
  const since = time - c.at;
  if (!(since >= 0 && since < PLATE_BURST.time)) return null;
  const k = still ? 1 : Math.min(1, since / PLATE_BURST.spread);
  const grow = PLATE_BURST.from + (1 - PLATE_BURST.from) * (1 - (1 - k) ** 2);
  const alpha = Math.min(1, (PLATE_BURST.time - since) / PLATE_BURST.fade);
  return { r: c.r * PLATE_BURST.size * grow, alpha };
}

/** A boss's slab (ID-099): a concrete block arcing to where it lands, then a dust cloud there. */
export function drawSlab(ctx: CanvasRenderingContext2D, k: Slab, time: number, cam: Camera): void {
  if (!k.landed) {
    const t = Math.min(1, Math.max(0, (time - k.at) / (k.lands - k.at)));
    const x = k.fromX + (k.x - k.fromX) * t;
    const y = k.fromY + (k.y - k.fromY) * t;
    const shadow = project({ x, y }, cam);
    ctx.fillStyle = COLOR.shadow;
    ctx.beginPath();
    ctx.ellipse(shadow.sx, shadow.sy, 12 * cam.zoom, 5 * cam.zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    const c = project({ x, y, z: ENEMY.z + 4 * BOSS_LOOK.slabArc * t * (1 - t) }, cam);
    const { w, h } = BOSS_LOOK.slabSize;
    ctx.save();
    ctx.translate(c.sx, c.sy);
    ctx.rotate(-t * Math.PI * 1.5);
    ctx.fillStyle = BOSS_LOOK.slab;
    ctx.strokeStyle = BOSS_LOOK.slabEdge;
    ctx.lineWidth = Math.max(1.5, 3 * cam.zoom);
    ctx.fillRect((-w / 2) * cam.zoom, (-h / 2) * cam.zoom, w * cam.zoom, h * cam.zoom);
    ctx.strokeRect((-w / 2) * cam.zoom, (-h / 2) * cam.zoom, w * cam.zoom, h * cam.zoom);
    ctx.restore();
    return;
  }
  const age = (time - k.lands) / BOSS_SKILL.slab.flight;
  if (age < 0 || age >= 1) return;
  groundCircle(ctx, k.x, k.y, 20 + 40 * age, cam);
  ctx.globalAlpha = 1 - age;
  ctx.fillStyle = BOSS_LOOK.dust;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Where a Spewer's glob is `fly` of the way along its arc (design §9, ID-023). */
function spitAt(k: Spit, fly: number): { x: number; y: number; z: number } {
  return {
    x: k.fromX + (k.x - k.fromX) * fly,
    y: k.fromY + (k.y - k.fromY) * fly,
    z: ENEMY.z + Math.sin(Math.PI * fly) * 40,
  };
}

/**
 * A Spewer's acid glob arcing to where it lands, then its splash there (design §9, ID-023;
 * art ID-118): the glob points along its path on screen, drips hanging down; the splash
 * bursts on the spot and settles into a stain that fades (held still with Reduce motion).
 */
export function drawSpit(
  ctx: CanvasRenderingContext2D,
  art: Art,
  k: Spit,
  time: number,
  cam: Camera,
  still: boolean,
): void {
  const u = (time - k.at) / SPEWER.splash;
  const frames = spitFrames(u, still);
  if (frames.length === 0) return;
  const fly = spitFly(u);
  const c = project(spitAt(k, fly), cam);
  if (frames[0]!.art === SPIT.art.glob) {
    const ahead = project(spitAt(k, Math.min(1, fly + 0.02)), cam);
    const back = project(spitAt(k, Math.max(0, fly - 0.02)), cam);
    const [dx, dy] = [ahead.sx - back.sx, ahead.sy - back.sy];
    const img = art[SPIT.art.glob];
    const w = sized(SPIT.glob, cam);
    const h = (img.height / img.width) * w;
    ctx.save();
    ctx.translate(c.sx, c.sy);
    // The art flies to the left; flying right it is mirrored, so its drips stay below.
    // A spit with no path on screen keeps the art as drawn.
    const moving = Math.abs(dx) >= 1e-6 || Math.abs(dy) >= 1e-6;
    if (moving && dx <= 0) ctx.rotate(Math.atan2(dy, dx) - Math.PI);
    else if (moving) {
      ctx.rotate(Math.atan2(dy, dx));
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }
  // The splash and its stain share one scale (one art group): sized by the splash.
  const base = art[SPIT.art.splash];
  for (const f of frames) {
    if (f.alpha <= 0) continue;
    const img = art[f.art];
    const s = (sized(SPIT.splash, cam) * f.grow) / base.width;
    const [w, h] = [img.width * s, img.height * s];
    ctx.globalAlpha = Math.min(1, f.alpha);
    ctx.drawImage(img, c.sx - w / 2, c.sy - h / 2, w, h);
  }
  ctx.globalAlpha = 1;
}
