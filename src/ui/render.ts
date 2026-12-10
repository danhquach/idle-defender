// The horde view (design §15): generated sprites and tiling textures (sprites.ts) on
// the shared projection and depth sort. Canvas 2D, no rendering library.
import {
  ELITE,
  ENEMY_RADIUS,
  FIELD,
  SEGMENT_HEIGHT,
  SEGMENTS,
  SKILLS,
  CARD,
  WALL,
} from '../core/data.ts';
import { radiusOf } from '../core/hordefield.ts';
import { roared } from '../core/hordeboss.ts';
import { dazed, howled, moatPhase, moatStrip, shocked, slickRadius } from '../core/hordeeffects.ts';
import { sandbagged } from '../core/horde.ts';
import { mortars } from '../core/hordethrow.ts';
import { gunshipRadius, took } from '../core/hordelookup.ts';
import { WALL_GUN } from '../core/hordeshots.ts';
import type { Bullet, Defender, Enemy } from '../core/hordetypes.ts';
import { throwArea } from '../core/skills.ts';
import { gunshipAt } from './gunship.ts';
import { drawCopter, drawCopterShadow } from './gunshipdraw.ts';
import {
  depthSort,
  FIGHT_FRAME,
  mountDepth,
  PIECE,
  postFloor,
  project,
  wallTier,
  type Camera,
  type View,
} from './projection.ts';
import {
  aiming,
  ANIM,
  defenderPose,
  enemyFrame,
  enemyPose,
  STILL,
  type Animator,
  type Pose,
} from './anim.ts';
import {
  BASE_ART,
  PLATE_DEBRIS_ART,
  SCORCH_ART,
  type Art,
  type ArtId,
  WALL_GUN_ART,
  WIND_ART,
} from './sprites.ts';
import {
  COLOR,
  DUSK,
  EDGE_LIP,
  type Scene,
  type BuildOverlay,
  type Aim,
  type CampView,
  type AmmoLook,
  ammoLook,
  groundArt,
  groundCircle,
  outline,
  around,
  drawHpBar,
  HP_BAR,
  drawStanding,
  footprint,
  STRIKE,
  ENEMY,
  tagSpot,
  MARK,
  PLATE_H,
  OFF_FRAME,
  STAND,
} from './renderbase.ts';
import {
  drawSurround,
  drawGround,
  drawCampGround,
  campSprites,
  drawBuildMarks,
} from './rendercamp.ts';
import {
  type ThrowFrame,
  throwFrame,
  explosions,
  drawBlastGround,
  thrownFall,
  THROWN,
  drawImpact,
  throwItemOf,
  drawFlash,
  MORTAR,
  drawBullets,
  drawGrenade,
  launchOf,
  FRAG_BALL,
  TAR_BOMB,
  drawBlastAir,
  drawThrown,
} from './rendershots.ts';
import {
  gunOf,
  type WallCards,
  NO_CARDS,
  drawWire,
  drawTrap,
  drawMoat,
  drawNetPulse,
  type Sprite,
  drawSegment,
  drawMount,
  drawTurret,
  TURRET_OWNER,
  wallGunAt,
  drawWallGun,
  wallGunAim,
  MOAT_LOOK,
  drawWireBars,
  drawWallBars,
  drawArcs,
} from './renderwall.ts';
import {
  rushLook,
  drawDefender,
  reloadShare,
  drawReloadPie,
  drawBars,
  drawNameTag,
  saveLook,
  SAVE_LOOK,
} from './renderdefender.ts';
import {
  molotovFade,
  MOLOTOV_FIRE,
  slickLook,
  SLICK,
  cloudLook,
  paintCloud,
  twitch,
  drawBleed,
  bleedHeat,
  drawToxin,
  toxHeat,
  burnHeat,
  drawBurn,
  drawShock,
  molotovLook,
  paintFire,
  drawStars,
} from './rendereffects.ts';
import {
  drawPool,
  drawPoisonMarks,
  drawScorchRings,
  crackLook,
  drawShadow,
  drawRoared,
  drawHellMarks,
  drawFocusRing,
  windCue,
  bossPose,
  drawWindUp,
  drawEnemy,
  enemyArtOf,
  enemyBarAt,
  drawDeath,
  drawSpit,
  drawBurst,
  drawSlab,
  drawGlob,
} from './renderenemy.ts';
import { drawBubbles, drawPops } from './renderpops.ts';
import {
  drawDaze,
  drawDrum,
  drawDust,
  drawFlung,
  drawFume,
  drawHowls,
  drawOutlined,
  drawPoisonTint,
  drawHeldDrum,
  drawTethers,
  drawToxicMarks,
  flungAt,
  gassed,
  grabsOf,
  handOf,
  overheadOf,
  heldAt,
  heldPose,
  windArtOf,
} from './rendersquad.ts';

/**
 * Everything under the scene's sprites that only the camera moves: the sky, the
 * repeating surround, the dusk or the build's dimming, and within the frame (`left`
 * on) the field's ground, the camp's yard (`yard`), the fight's dusk and its shaded top
 * and bottom edges.
 */
function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  art: Art,
  cam: Camera,
  view: View,
  build: boolean,
  left: number,
  yard: (() => void) | null,
): void {
  const dim = (style: string): void => {
    ctx.fillStyle = style;
    ctx.fillRect(0, 0, view.w, view.h);
  };
  ctx.fillStyle = COLOR.sky;
  ctx.fillRect(0, 0, view.w, view.h);
  drawSurround(ctx, art, cam, view);
  // The build scene dims the land round the camp's plot, so the plot reads as the focus;
  // a fight dims it all to dusk (ID-071).
  dim(build ? COLOR.outside : DUSK);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, Math.max(0, view.w - left), view.h);
  ctx.clip();
  drawGround(ctx, art, cam);
  yard?.();
  // In a fight the ground past the field's top and bottom edges is shaded (ID-068), so
  // the wall's ends read as the map's edge, not a way round; sprites still draw over it.
  // The field's rows take the dusk a second time; the ground past them keeps one dusk
  // and the shade, so a window taller than the frame shows dim ground there, not black
  // bands (ID-081). A dark lip fades out from each edge, so the edge still reads.
  if (!build) {
    const top = project({ x: 0, y: 0 }, cam).sy;
    const bottom = project({ x: 0, y: FIELD.height }, cam).sy;
    const lip = project({ x: 0, y: EDGE_LIP.depth }, cam).sy - top;
    ctx.fillStyle = DUSK;
    ctx.fillRect(0, top, view.w, bottom - top);
    ctx.fillStyle = COLOR.outside;
    if (top > 0) ctx.fillRect(0, 0, view.w, top);
    if (bottom < view.h) ctx.fillRect(0, bottom, view.w, view.h - bottom);
    const edge = (at: number, to: number): void => {
      const fade = ctx.createLinearGradient(0, at, 0, to);
      fade.addColorStop(0, EDGE_LIP.color);
      fade.addColorStop(1, EDGE_LIP.clear);
      ctx.fillStyle = fade;
      ctx.fillRect(0, Math.min(at, to), view.w, lip);
    };
    if (top > 0) edge(top, top - lip);
    if (bottom < view.h) edge(bottom, bottom + lip);
  }
  ctx.restore();
}

/**
 * The steady fight frame's backdrop as last painted on an `under` canvas (ID-087), and
 * what for. Painting the full-view surround and ground textures every frame held Chrome
 * near 10 fps in a busy horde on a 2× display.
 */
let painted: { under: CanvasRenderingContext2D; art: Art; key: string } | null = null;

/** Repaints the backdrop on the next frame: call it after resizing the `under` canvas, which clears it. */
export function forgetBackdrop(): void {
  painted = null;
}

/**
 * The horde view. With `anim` (a fight), sprites move (anim.ts): it is fed this frame's
 * fight first, and dead enemies fall there before they go. Without it (build mode)
 * everything stands still. `camp` draws the camp's fence and plots (the build scene,
 * ID-065, and Start Horde's ease out of it). Everything but the surround is clipped
 * left of screen x `clip`: by default the fight frame's left edge in a fight, nothing
 * in build mode.
 *
 * With `under` (ID-087), the backdrop (`drawBackdrop`) goes on that canvas, which the
 * page shows beneath `ctx`'s, and `ctx` is cleared to see-through instead. In the steady
 * fight frame the backdrop is only repainted when what it shows changes (see
 * `forgetBackdrop`); the build scene and Start Horde's ease repaint it every frame.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  art: Art,
  scene: Scene,
  cam: Camera,
  view: View,
  build: BuildOverlay | null = null,
  selectedDefender: string | null = null,
  aim: Aim | null = null,
  anim: Animator | null = null,
  camp: CampView | null = null,
  clip: number | null = null,
  under: CanvasRenderingContext2D | null = null,
): void {
  anim?.observe(scene);
  const defenderPoseOf = (d: Defender): Readonly<Pose> =>
    anim ? anim.shown(defenderPose(d, scene.time, anim.acts(d.id, scene.strikes))) : STILL;
  // A Gunner aims while firing (ID-069); out of a fight (no animator), at rest.
  const aimOf = (d: Defender): boolean =>
    anim ? aiming(d, scene.time, anim.acts(d.id, scene.strikes)) : false;
  // A Gunner mid-throw shows the throw, gun out of hand, so no muzzle flash (ID-119).
  const throwOf = (d: Defender): ThrowFrame | null =>
    anim && gunOf(d) ? throwFrame(d, scene.grenades, scene.time) : null;
  // How full each primary is (ID-143), Extended Mags included.
  const magCards = { taken: scene.taken ?? [], cardLevels: scene.cardLevels ?? {} };
  const ammoOf = (d: Defender): AmmoLook | null => ammoLook(d, magCards);
  // In a fight the bars draw after every reload pie, with the names (ID-143).
  const barsWithSprite = !!build;
  // Adrenaline's glow and speed lines on every survivor on the line while a boost runs (ID-245).
  const rush = rushLook(scene, anim?.reduced ? 0 : scene.time);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // In a fight nothing left of the frame shows (ID-064): the camp's yard stays out of
  // view, and an enemy past the frame shows as a marker at its edge instead.
  // On a whole pixel, so the clip's edge doesn't smear a seam into the surround.
  const fightLeft = build ? 0 : project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx;
  const left = Math.max(0, Math.round(clip ?? fightLeft));
  if (under) {
    ctx.clearRect(0, 0, view.w, view.h);
    const steady = !build && !camp && clip === null;
    const key = steady ? `${view.w}x${view.h} ${cam.x},${cam.y},${cam.zoom} ${left}` : null;
    if (key === null || painted?.under !== under || painted.art !== art || painted.key !== key) {
      under.imageSmoothingEnabled = true;
      under.imageSmoothingQuality = 'high';
      const yard = camp ? () => drawCampGround(under, art, camp, cam) : null;
      drawBackdrop(under, art, cam, view, build !== null, left, yard);
      painted = key === null ? null : { under, art, key };
    }
  } else {
    const yard = camp ? () => drawCampGround(ctx, art, camp, cam) : null;
    drawBackdrop(ctx, art, cam, view, build !== null, left, yard);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, Math.max(0, view.w - left), view.h);
  ctx.clip();

  // The barrier cards the wall shows (ID-075); none in the build scene.
  const taken = { taken: scene.taken ?? [] };
  const cards: WallCards = build
    ? NO_CARDS
    : {
        reinforced: took(taken, 'bulwark'),
        sandbags: false,
        pickedAt: scene.barrierAt,
        pace: Math.max(1, scene.pace ?? 1),
        still: anim?.reduced ?? true,
        research: wallTier(scene.tech),
      };
  // Tar Moat's strip (ID-264) shares the wire's band (ID-353): the tar goes down first, under the coils.
  if (!build) drawMoat(ctx, art, scene, cam);
  // Barbed Wire's band (ID-077) and traps lie flat on the ground, under every sprite.
  if (!build) drawWire(ctx, art, scene, cam);
  for (const t of scene.traps) drawTrap(ctx, art, t, cam);
  // A molotov fire's scorch lies on the ground (ID-107), its flames sorted with the sprites.
  for (const f of scene.fires) {
    const heat = molotovFade(scene.time, f);
    if (heat <= 0) continue;
    ctx.globalAlpha = MOLOTOV_FIRE.scorchAlpha * heat;
    const r = CARD.molotov.radius * MOLOTOV_FIRE.scorch;
    groundArt(ctx, art[SCORCH_ART], f.x, f.y, r, cam);
    ctx.globalAlpha = 1;
  }
  // Oil Bomb's tar lies flat on the ground (ID-132); a lit one burns away to a scorch.
  for (const k of scene.slicks ?? []) {
    const { tar, scorch } = slickLook(scene.time, k);
    if (scorch > 0) {
      ctx.globalAlpha = scorch;
      groundArt(ctx, art[SCORCH_ART], k.x, k.y, slickRadius(k), cam);
    }
    if (tar > 0) {
      ctx.globalAlpha = tar;
      groundArt(ctx, art[BASE_ART.slick], k.x, k.y, slickRadius(k) * SLICK.art, cam);
    }
    ctx.globalAlpha = 1;
  }
  // Toxin Canister's clouds lie flat too (ID-286), under every sprite so enemies inside stay in view.
  for (const c of scene.clouds ?? []) {
    const look = cloudLook(c, scene.time, anim?.reduced ? 0 : scene.time, cam);
    if (look) paintCloud(ctx, look);
  }
  // Shock Net's pulse lies flat on the ground, under every sprite (the tar is drawn with the wire, above).
  if (!build) drawNetPulse(ctx, art, scene, cam);
  // Poison pools lie flat too (ID-222), with the mark of the one about to land.
  for (const p of scene.pools ?? []) {
    drawPool(ctx, art, p, scene.time, anim?.reduced ? 0 : scene.time, cam);
  }
  if (!build) drawPoisonMarks(ctx, scene, anim?.reduced ? 0 : scene.time, cam);
  // A boss's Toxic Bomb (ID-340): its cloud lies flat too, with the ring of the drum about to land;
  // Howl's rings and Fling's tether and dust lie on the ground as well.
  const grabs = grabsOf(scene);
  // Forget the fists of enemies no longer held or flying (a cancelled throw leaves its spot behind).
  if (anim) {
    for (const id of anim.held.keys()) {
      if (!grabs.has(id) && !scene.flung?.some((f) => f.enemy.id === id)) anim.held.delete(id);
    }
  }
  if (!build) {
    for (const f of scene.fumes ?? []) {
      drawFume(ctx, f, scene.time, anim?.reduced ? 0 : scene.time, cam);
    }
    drawToxicMarks(ctx, scene, anim?.reduced ? 0 : scene.time, cam);
    drawHowls(ctx, scene, anim?.reduced ? 0 : scene.time, cam);
    drawTethers(ctx, scene, grabs, cam);
    for (const d of anim?.dusts ?? []) drawDust(ctx, d, scene.time, cam);
  }
  drawScorchRings(ctx, scene, cam);
  // Broken Armour Plates' pieces lie flat where they fell (ID-211), under every sprite.
  for (const c of anim?.cracks ?? []) {
    const look = crackLook(scene.time, c, anim?.reduced ?? true);
    if (!look) continue;
    ctx.globalAlpha = look.alpha;
    groundArt(ctx, art[PLATE_DEBRIS_ART], c.x, c.y, look.r, cam);
    ctx.globalAlpha = 1;
  }
  // Explosions' scorch, dust and shockwave lie on the ground (ID-107).
  const booms = explosions(scene, cam, anim?.reduced ?? false);
  drawBlastGround(ctx, art, booms, cam);
  // Each airstrike bomb's shadow grows under it as it falls (ID-107).
  for (const i of scene.incoming) {
    const fall = thrownFall(i, scene.time);
    if (fall === null) continue;
    ctx.globalAlpha = THROWN.shadowAlpha * fall;
    groundCircle(ctx, i.x, i.y, THROWN.bombShadow * (0.4 + 0.6 * fall), cam);
    ctx.fillStyle = COLOR.shadow;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Gunship Run's helicopter shadow lies under the units (ID-291).
  const copter = scene.gunship
    ? gunshipAt(scene, scene.gunship, cam, view, undefined, anim?.reduced ?? false)
    : null;
  if (copter) drawCopterShadow(ctx, copter, cam);
  // A miss's dust kick is on the ground too.
  for (const i of scene.impacts) if (!i.hit) drawImpact(ctx, i, scene.time, cam);

  const sprites: Sprite[] = camp ? campSprites(ctx, art, camp, cam) : [];
  for (const layer of scene.layers) {
    // Sandbags (ID-132) stand only against the outermost built layer.
    const bagged = build ? false : sandbagged({ ...taken, layers: scene.layers }, layer);
    const layerCards = bagged ? { ...cards, sandbags: true } : cards;
    for (const seg of layer.segments) {
      if (seg.kind === null || seg.tier === null) continue; // unbuilt: an open gap
      // Keyed just past the wall's front edge so enemies stopped at it draw on top.
      sprites.push({
        y: seg.index * SEGMENT_HEIGHT + SEGMENT_HEIGHT / 2,
        x: layer.x + WALL.depth + 0.5,
        draw: () => drawSegment(ctx, art, layer, seg, scene.time, cam, layerCards),
      });
    }
  }
  // Standing in a Toxic Bomb's cloud (ID-340): a sick glow under the survivor.
  const tint = (d: Defender, z0: number): void => {
    if (gassed(scene, d)) {
      drawPoisonTint(
        ctx,
        project({ x: d.x, y: d.y, z: z0 }, cam),
        anim?.reduced ? 0 : scene.time,
        cam,
      );
    }
  };
  for (const post of scene.posts) {
    // Standing on it; a post held only by a walker is reserved.
    const manned = scene.defenders.find((d) => d.postId === post.id && !d.walking);
    const reserved = !manned && post.defenderId !== null;
    const floor = postFloor(scene.layers, post);
    sprites.push({
      y: mountDepth(post.kind, post.y, post.row),
      x: post.x,
      draw: () => {
        drawMount(ctx, art, scene.layers, post.kind, post, floor, cam);
        if (reserved) {
          const p = post.kind === 'wall-walk' ? PIECE.walk : PIECE[post.kind];
          ctx.strokeStyle = COLOR.reserved;
          ctx.lineWidth = Math.max(1, 1.5 * cam.zoom);
          outline(ctx, around(post, p), floor, cam);
        }
        if (manned) {
          const pose = defenderPoseOf(manned);
          const selected = manned.id === selectedDefender;
          const throwing = throwOf(manned);
          const held = throwing ? throwItemOf(manned, scene.grenades, scene.time) : undefined;
          tint(manned, floor);
          drawDefender(
            ctx,
            art,
            manned,
            floor,
            selected,
            cam,
            pose,
            aimOf(manned),
            throwing,
            held,
            ammoOf(manned),
            barsWithSprite,
            rush,
          );
          if (!throwing) drawFlash(ctx, scene, manned.id, post.x, post.y, cam);
        }
      },
    });
  }
  for (const t of scene.turrets) {
    sprites.push({
      y: mountDepth(t.mount, t.y, t.row),
      x: t.x,
      draw: () => {
        drawTurret(ctx, art, scene, t, cam);
        drawFlash(ctx, scene, `${TURRET_OWNER}${t.id}`, t.x, t.y, cam);
      },
    });
  }
  // The Wall Machine Gun (ID-264) stands mid-wall once the card is held, its flash at its muzzle.
  const wallGun = wallGunAt(scene);
  if (wallGun) {
    sprites.push({
      y: wallGun.y,
      x: wallGun.x,
      draw: () => {
        drawWallGun(
          ctx,
          art[WALL_GUN_ART],
          project({ x: wallGun.x, y: wallGun.y, z: wallGun.z }, cam),
          wallGunAim(scene),
          cam,
        );
        drawFlash(ctx, scene, WALL_GUN, wallGun.x, wallGun.y, cam);
      },
    });
  }
  for (const d of scene.defenders) {
    if (!d.walking) continue;
    sprites.push({
      y: d.y,
      x: d.x,
      draw: () => {
        const throwing = throwOf(d);
        const selected = d.id === selectedDefender;
        const held = throwing ? throwItemOf(d, scene.grenades, scene.time) : undefined;
        const pose = defenderPoseOf(d);
        const ammo = ammoOf(d);
        tint(d, 0);
        drawDefender(
          ctx,
          art,
          d,
          0,
          selected,
          cam,
          pose,
          aimOf(d),
          throwing,
          held,
          ammo,
          barsWithSprite,
          rush,
        );
        if (!throwing) drawFlash(ctx, scene, d.id, d.x, d.y, cam);
      },
    });
  }
  // Pulled back in a mid-fight swap (ID-148): limping off behind the line, never firing,
  // their low HP bar with them (the later bars pass draws only those on the line).
  for (const d of scene.leaving ?? []) {
    const pose = defenderPoseOf(d);
    sprites.push({
      y: d.y,
      x: d.x,
      draw: () =>
        drawDefender(ctx, art, d, 0, false, cam, pose, false, null, undefined, null, true),
    });
  }
  // A burning enemy's flames (ID-089) run on fight time; with Reduce motion they hold still.
  const flameClock = anim?.reduced ? 0 : scene.time;
  // Dazed enemies' stars, drawn over the explosions so a pop never hides them (ID-107).
  const starred: { e: Enemy; at: { x: number; y: number; z: number } }[] = [];
  for (const e of scene.enemies) {
    // Fling's grab (ID-340): an enemy a boss holds in its raised fists is drawn just over the boss.
    const grab = grabs.get(e.id);
    const gripped = grab ? windArtOf(grab.boss, windCue(scene, grab.boss)) !== null : false;
    sprites.push({
      y: grab && gripped ? grab.boss.y + 0.5 : e.y,
      x: e.x,
      draw: () => {
        const own = project({ x: e.x, y: e.y }, cam);
        const size = radiusOf(e) / ENEMY_RADIUS;
        // Held at the boss's fists (heldAt): its feet and shadow move there over the wind-up.
        const placed = grab
          ? heldAt(art, scene, grab, e, cam, anim?.reduced ?? false, anim?.held)
          : null;
        const ground = placed?.feet ?? own;
        drawShadow(ctx, placed?.ground ?? own, 1, cam, size);
        if (roared(scene, e)) drawRoared(ctx, e, cam);
        drawHellMarks(ctx, scene, e, cam);
        const focused = e.id === scene.focusId;
        if (focused) drawFocusRing(ctx, ground, anim?.focusPulse(e.id) ?? 0, cam);
        const acts = anim?.enemy(e.id);
        const pose = anim && acts ? anim.shown(enemyPose(e, scene.time, acts)) : STILL;
        const frame = anim && acts ? anim.shownFrame(enemyFrame(e, scene.time, acts)) : 1;
        // Shock Rounds (ID-097): a paralysed enemy twitches, crackling with electricity (ID-120).
        const zap = shocked(scene, e);
        const wind = windCue(scene, e);
        // Fling's grab (ID-340): the enemy a boss lifts is outlined; where the boss has no Fling
        // frame it hangs higher in place as the wind-up ends.
        const held = grab && !placed ? { ...pose, lift: pose.lift + heldPose(grab.k).lift } : pose;
        const body = bossPose(zap ? twitch(held, e.id, flameClock) : held, e, wind);
        if (grab) drawOutlined(ctx, ground, size, flameClock, cam, !placed);
        // A plated or broken Horror has no wind-up frame for a squad skill: a stronger glow tells it.
        const frameless =
          wind !== null &&
          (WIND_ART[e.kind] as Partial<Record<string, ArtId>> | undefined)?.[wind.skill] !==
            undefined &&
          windArtOf(e, wind) === null;
        if (wind) drawWindUp(ctx, wind, ground, size, flameClock, cam, frameless);
        // A boss's wind-up pose (ID-340): Toxic Bomb, Howl or Fling, in place of its walk or strike.
        const windArt = windArtOf(e, wind);
        const frames = windArt ? { ...enemyArtOf(e), attack: windArt } : enemyArtOf(e);
        drawEnemy(ctx, art, e.kind, frames, windArt ? 'attack' : frame, ground, cam, body);
        // Toxic Bomb's drum, held up in the raised hand until it is thrown.
        if (wind?.skill === 'toxic') {
          const hand = windArt
            ? handOf(art[windArt], windArt, ground, STAND.enemy * size, cam, body)
            : overheadOf(art[frames.walk[1]], ground, STAND.enemy * size, cam, body);
          if (hand) drawHeldDrum(ctx, hand, wind.k, cam);
        }
        drawBleed(ctx, art, e.id, e.kind, ground, body, bleedHeat(scene.time, e), flameClock, cam);
        drawToxin(ctx, art, e.id, e.kind, ground, body, toxHeat(scene.time, e), flameClock, cam);
        const heat = burnHeat(scene.time, e, anim?.litAt(e.id) ?? -Infinity);
        drawBurn(ctx, art, e.id, e.kind, ground, body, heat, flameClock, cam);
        if (zap) drawShock(ctx, art, e.id, e.kind, ground, body, flameClock, cam, heat > 0);
        const at = enemyBarAt(art, e.kind, e.x, e.y, e.elite ? ELITE.size : 1);
        if (!placed) drawHpBar(ctx, at, e.hp, e.maxHp, cam, undefined, HP_BAR, true, focused);
        // A flashbang's daze (ID-107): stars circle its head until the stun ends.
        // (A held enemy's stars go with it to the fists.)
        if (dazed(scene, e)) {
          starred.push({
            e,
            at: placed ? { x: placed.world.x, y: placed.world.y, z: placed.world.z + at.z } : at,
          });
        }
      },
    });
  }
  // Enemies a boss's Fling has thrown (ID-340) fly over the field on their arcs, each keyed by where it is.
  for (const f of scene.flung ?? []) {
    const flying = flungAt(scene, f, scene.time);
    sprites.push({
      y: flying.y,
      x: flying.x,
      draw: () =>
        drawFlung(
          ctx,
          art,
          scene,
          f,
          scene.time,
          flameClock,
          cam,
          anim?.reduced ?? false,
          anim?.held,
          flying,
        ),
    });
  }
  // The dead die where they stood (ID-110), with no HP bar, then are gone. A fight's last
  // kill ends it and stops its clock mid-death: those finish on the real seconds since it
  // ended (`ended`), while a win's result waits for them; given none, they are gone.
  const after = scene.outcome === 'fighting' ? 0 : (scene.ended ?? Infinity);
  for (const c of anim?.corpses ?? []) {
    const e = c.enemy;
    const since = scene.time - c.at + after;
    if (!anim || since >= ANIM.fall.time) continue;
    sprites.push({
      y: e.y,
      x: e.x,
      draw: () => {
        const ground = project({ x: e.x, y: e.y }, cam);
        const body = drawDeath(ctx, art, e, since, scene.seed ?? 0, ground, cam, anim);
        // A burning body keeps burning as it dies, fading with it.
        drawBleed(ctx, art, e.id, e.kind, ground, body, bleedHeat(scene.time, e), flameClock, cam);
        drawToxin(ctx, art, e.id, e.kind, ground, body, toxHeat(scene.time, e), flameClock, cam);
        const heat = burnHeat(scene.time, e, c.litAt);
        drawBurn(ctx, art, e.id, e.kind, ground, body, heat, flameClock, cam);
      },
    });
  }
  // A molotov fire's flames stand among the sprites, behind those in front of it (ID-107).
  for (const f of scene.fires) {
    sprites.push({
      y: f.y,
      x: f.x,
      draw: () => {
        const look = molotovLook(f, scene.time, flameClock, cam);
        if (look) paintFire(ctx, look);
      },
    });
  }
  // Oil Bomb's mortars stand at the wall's ends once the card is held (ID-132).
  if (!build && took(taken, 'oil-bomb')) {
    for (const c of mortars(scene)) {
      sprites.push({
        y: c.y,
        x: c.x,
        draw: () =>
          drawStanding(ctx, art[BASE_ART.mortar], project({ ...c, z: 0 }, cam), MORTAR.height, cam),
      });
    }
  }
  // A lit Tar Moat burns along its strip with the same flames (ID-264).
  const strip = scene.moat ? moatStrip({ layers: scene.layers, moat: scene.moat }) : null;
  if (strip && scene.moat?.litAt !== undefined && moatPhase(scene.moat) === 'lit') {
    const fire = {
      x: (strip.from + strip.to) / 2,
      y: 0,
      at: scene.moat.litAt,
      until: scene.moat.litAt + CARD.oil.burnFor,
    };
    for (let i = 0; i < MOAT_LOOK.flames; i++) {
      const y = ((i + 0.5) * FIELD.height) / MOAT_LOOK.flames;
      sprites.push({
        y,
        x: fire.x,
        draw: () => {
          const look = molotovLook(
            { ...fire, y },
            scene.time,
            flameClock,
            cam,
            MOAT_LOOK.flameRadius,
          );
          if (look) paintFire(ctx, look);
        },
      });
    }
  }
  // A lit slick burns with the molotov's flames, across the slick (ID-132).
  for (const k of scene.slicks ?? []) {
    if (k.litAt === undefined) continue;
    const fire = { x: k.x, y: k.y, at: k.litAt, until: k.until };
    sprites.push({
      y: k.y,
      x: k.x,
      draw: () => {
        const look = molotovLook(fire, scene.time, flameClock, cam, slickRadius(k));
        if (look) paintFire(ctx, look);
      },
    });
  }
  // One shot's bullets (a shotgun's pellets: one muzzle, flown as far) draw together,
  // shadows and backings under every tail and head; each later shot sorts on its own.
  const volleys = new Map<string, Bullet[]>();
  for (const b of scene.bullets) {
    const flown = Math.round(Math.hypot(b.x - b.fromX, b.y - b.fromY));
    const key = `${b.owner}@${b.fromX},${b.fromY}:${flown}`;
    const v = volleys.get(key);
    if (v) v.push(b);
    else volleys.set(key, [b]);
  }
  for (const v of volleys.values()) {
    const b = v[0]!;
    sprites.push({ y: b.y, x: b.x, draw: () => drawBullets(ctx, scene, v, cam) });
  }
  for (const sprite of depthSort(sprites)) sprite.draw();
  // A Spewer's spit over the sprites but under the wall's HP bars (ID-118).
  for (const k of scene.spits) drawSpit(ctx, art, k, scene.time, cam, anim?.reduced ?? false);
  if (build) drawBuildMarks(ctx, scene, build, camp, cam);
  else {
    drawWireBars(ctx, scene, cam);
    drawWallBars(ctx, scene.layers, cam);
  }

  // The selected slot: its footprint on the ground, on top of everything.
  if (build?.selected) {
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
    outline(ctx, footprint(build.selected), 0, cam);
  }

  // On top: a blade or tool strike is a short slash across the enemy; a hit's blood puff.
  ctx.lineWidth = Math.max(1, 2 * cam.zoom);
  ctx.strokeStyle = COLOR.strike;
  for (const k of scene.strikes) {
    const a = project({ x: k.x - STRIKE, y: k.y, z: ENEMY.z + STRIKE }, cam);
    const b = project({ x: k.x + STRIKE, y: k.y, z: ENEMY.z - STRIKE }, cam);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
  }
  for (const i of scene.impacts) if (i.hit) drawImpact(ctx, i, scene.time, cam);
  drawArcs(ctx, scene, cards.still, cam);
  for (const k of scene.bursts) drawBurst(ctx, k, scene.time, cam);
  for (const k of scene.slabs ?? []) drawSlab(ctx, k, scene.time, cam);
  for (const g of scene.globs ?? []) drawGlob(ctx, g, scene.time, cam);
  for (const g of scene.drums ?? []) drawDrum(ctx, g, scene.time, cam, anim?.reduced ?? false);
  for (const g of scene.grenades) {
    drawGrenade(ctx, g, scene.time, cam, launchOf(scene, g, anim !== null), FRAG_BALL, art);
  }
  // Oil Bomb's tar bombs lob high from their mortar's bucket (ID-132).
  for (const g of scene.tarBombs ?? []) {
    drawGrenade(ctx, g, scene.time, cam, { dx: 0, z: MORTAR.release, at: g.at }, TAR_BOMB);
  }

  // Explosions' fireballs, smoke and flashes over every sprite (ID-107); an armed skill
  // shows its reach at the cursor.
  drawBlastAir(ctx, art, booms, cam, anim?.reduced ?? false);
  for (const { e, at } of starred) drawStars(ctx, e, at, flameClock, cam);
  // Airstrike bombs fall from the sky over everything (ID-107).
  for (const i of scene.incoming) {
    const fall = thrownFall(i, scene.time);
    if (fall !== null) drawThrown(ctx, art, i, fall, cam, anim?.reduced ?? false);
  }
  // The helicopter, its rotor and tracers over everything, where the bombs are (ID-291).
  if (copter && scene.gunship) {
    drawCopter(
      ctx,
      art,
      scene.gunship,
      copter,
      scene.time,
      cam,
      gunshipRadius(scene),
      anim?.reduced ?? false,
      scene.pace ?? 1,
    );
  }
  if (aim) {
    // An airstrike shows the area its bombs land in (ID-107, ID-139), fire orange, and one
    // bomb's reach.
    const a = throwArea(scene, aim.skill, aim.x, aim.y);
    ctx.strokeStyle = COLOR.aimFire;
    ctx.lineWidth = Math.max(1.5, 2 * cam.zoom);
    groundCircle(ctx, a.x, a.y, a.r, cam);
    ctx.fillStyle = COLOR.aimFireFill;
    ctx.fill();
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    groundCircle(ctx, a.x, a.y, SKILLS[aim.skill].radius, cam);
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Each defender's name on top of every sprite and effect, so none hides it (ID-074).
  // Only those the sprites above drew: a walker, or the one standing on their post.
  if (!build) {
    const shown = scene.defenders.flatMap((d) => {
      const post = d.walking ? null : scene.posts.find((p) => p.id === d.postId);
      if (post === undefined) return []; // not walking and on no post: not drawn
      return [{ d, z0: post ? postFloor(scene.layers, post) : 0 }];
    });
    // Speech bubbles (ID-085) beside each speaker's name (ID-094), under the damage numbers.
    drawBubbles(ctx, scene, cards.still, cam, view, shown, left);
    // Damage numbers (ID-082) under every name and reload pie, so they never hide one.
    drawPops(ctx, art, scene, cards.still, cam);
    // Over each name, clear of it, while their gun reloads (ID-078). All before the
    // names, so where two survivors crowd together a pie never hides a name.
    for (const { d, z0 } of shown) {
      const share = reloadShare(d, scene.time, {
        taken: scene.taken ?? [],
        cardLevels: scene.cardLevels ?? {},
      });
      // Howl (ID-340): a stunned survivor shows the daze stars and a greyed pie, reload or not.
      if (howled(scene, d)) {
        drawDaze(ctx, d, scene.defenders.indexOf(d), z0, flameClock, cam);
        drawReloadPie(ctx, d, share ?? 1, z0, cam, true);
      } else if (share !== null) drawReloadPie(ctx, d, share, z0, cam);
    }
    // HP and ammo bars over every pie (ID-143): on a phone a survivor's pie sits right under
    // the bars of the one above, and must never cover them.
    for (const { d, z0 } of shown) drawBars(ctx, d, z0, cam, ammoOf(d));
    for (const { d, z0 } of shown) drawNameTag(ctx, d, z0, cam);
    // Whoever is limping off after a swap (ID-148) keeps a dimmed name, so who left reads
    // without the note.
    if (scene.leaving?.length) {
      ctx.save();
      ctx.globalAlpha = 0.6;
      for (const d of scene.leaving) drawNameTag(ctx, d, 0, cam);
      ctx.restore();
    }
    // Scavenged Ammo's saved rounds (ID-132): a brass "+1" rises over the name and fades.
    for (const k of scene.saves ?? []) {
      const at = shown.find((v) => v.d.id === k.by);
      const look = at ? saveLook(scene.time - k.at, cards.still) : null;
      if (!at || !look) continue;
      const { at: spot, lift } = tagSpot(at.d, at.z0, cam);
      const p = project(spot, cam);
      ctx.globalAlpha = look.alpha;
      ctx.font = MARK.plate;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLOR.plate;
      const y = p.sy - lift - PLATE_H - SAVE_LOOK.gap - look.rise * cam.zoom;
      ctx.strokeText(SAVE_LOOK.text, p.sx, y);
      ctx.fillStyle = SAVE_LOOK.colour;
      ctx.fillText(SAVE_LOOK.text, p.sx, y);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  if (build) return;
  for (const { row, count } of offFrame(scene.enemies)) drawOffFrame(ctx, row, count, left, cam);
}

/** Per row, top to bottom, how many enemies are left of the frame (heading for the camp). */
export function offFrame(
  enemies: readonly { x: number; y: number }[],
): { row: number; count: number }[] {
  const counts = new Array<number>(SEGMENTS).fill(0);
  for (const e of enemies) {
    if (!(e.x < FIGHT_FRAME.left)) continue;
    const row = Math.min(SEGMENTS - 1, Math.max(0, Math.floor(e.y / SEGMENT_HEIGHT)));
    // A NaN `y` stays NaN through the clamp: no row to mark.
    if (Number.isFinite(row)) counts[row]!++;
  }
  return counts.flatMap((count, row) => (count > 0 ? [{ row, count }] : []));
}

/**
 * A row's marker at the frame's left edge `left`: an arrow pointing at the camp and the
 * count, see-through so a defender under it still shows.
 */
function drawOffFrame(
  ctx: CanvasRenderingContext2D,
  row: number,
  count: number,
  left: number,
  cam: Camera,
): void {
  const { sy } = project({ x: FIGHT_FRAME.left, y: (row + 0.5) * SEGMENT_HEIGHT }, cam);
  const a = OFF_FRAME.arrow;
  const x = left + OFF_FRAME.pad;
  const label = String(count);
  ctx.save();
  ctx.globalAlpha = OFF_FRAME.alpha;
  ctx.font = OFF_FRAME.font;
  const w = a / 2 + OFF_FRAME.pad * 3 + ctx.measureText(label).width;
  ctx.fillStyle = COLOR.plate;
  ctx.fillRect(x, sy - a / 2 - OFF_FRAME.pad, w, a + OFF_FRAME.pad * 2);
  ctx.fillStyle = COLOR.offFrame;
  ctx.beginPath();
  ctx.moveTo(x + OFF_FRAME.pad, sy);
  ctx.lineTo(x + OFF_FRAME.pad + a / 2, sy - a / 2);
  ctx.lineTo(x + OFF_FRAME.pad + a / 2, sy + a / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLOR.plateText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + OFF_FRAME.pad * 2 + a / 2, sy);
  ctx.restore();
}
