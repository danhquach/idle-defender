// Bosses and horrors (ID-331): skill clocks, mutate and its helpers.
import {
  BOSS_SKILL,
  BOSS_SQUAD_SKILLS,
  type BossSkill,
  CARD,
  ENEMIES,
  FIELD,
  HORROR,
  SEGMENT_HEIGHT,
  STEP,
  TIMED,
  WALL,
} from './data.ts';
import { int, type Rng } from './rng.ts';
import { barbedWire, scorched, stunned, underFire } from './hordeeffects.ts';
import { place, radiusOf, segmentAt } from './hordefield.ts';
import { due, EPS } from './hordelookup.ts';
import type { Defender, Enemy, HordeState, HorrorClock } from './hordetypes.ts';
import type { BossSpec } from './waves.ts';

/** How often each timed boss skill goes off, in s. */
const SKILL_EVERY: Readonly<Partial<Record<BossSkill, number>>> = {
  brood: HORROR.brood.every,
  charge: HORROR.charge.every,
  roar: BOSS_SKILL.roar.every,
  slab: BOSS_SKILL.slab.every,
  poison: BOSS_SKILL.poison.every,
  toxic: BOSS_SKILL.toxic.every,
  howl: BOSS_SKILL.howl.every,
  fling: BOSS_SKILL.fling.every,
};

/**
 * A timed horde's boss clock scale (ID-338, design part 5): every repeating skill's `every` ×
 * max(`floor`, 1 − `step` × (b − 1)), b the boss horde's index on the effective horde `n` (10 → 1,
 * 20 → 2, ...): ×1 at Horde 10, ×0.9 at 30, ×0.8 at 50, the ×0.6 floor from 90. Never above ×1.
 */
export const clockScale = (n: number): number =>
  Math.min(
    1,
    Math.max(
      TIMED.bossClock.floor,
      1 - TIMED.bossClock.step * (Math.floor(n / HORROR.every + EPS) - 1),
    ),
  );

/** How often skill `k` of `e` goes off now: its clock, scaled by horde in a timed fight (a mini-boss ×1). */
const everyOf = (
  s: Pick<HordeState, 'timed' | 'hordeNumber'>,
  e: Pick<Enemy, 'elite'>,
  k: BossSkill,
): number => (s.timed && !e.elite ? SKILL_EVERY[k]! * clockScale(s.hordeNumber) : SKILL_EVERY[k]!);

/**
 * The squad skills a timed horde's bosses carry (ID-338, design part 5): none on the first boss
 * horde, the first boss only on the second and third, every boss from the fourth on. Boss k
 * (from 0) of boss horde b takes `BOSS_SQUAD_SKILLS[(b − 2 + k) % 3]`, listed last; a boss with
 * Poison pool never takes Toxic Bomb (Hell's rule): it takes the next one in turn. Mini-bosses
 * never carry one. Returns a new list; `bosses` is untouched.
 */
export function withSquadSkills(bosses: readonly BossSpec[], n: number): BossSpec[] {
  const b = Math.floor(n / HORROR.every + EPS);
  if (b < TIMED.squadSkill.from) return [...bosses];
  const count = BOSS_SQUAD_SKILLS.length;
  // Position among the real bosses: a mini-boss listed first never takes the first boss's skill.
  let k = -1;
  return bosses.map((boss) => {
    if (boss.elite) return boss;
    k++;
    if (b < TIMED.squadSkill.all && k > 0) return boss;
    let at = (((b - 2 + k) % count) + count) % count;
    if (boss.skills.includes('poison') && BOSS_SQUAD_SKILLS[at] === 'toxic') at = (at + 1) % count;
    return { ...boss, skills: [...boss.skills, BOSS_SQUAD_SKILLS[at]!] };
  });
}

/** The Hell skills that go off once (ID-222): their clock is dropped when they do. */
const ONE_SHOT: readonly BossSkill[] = ['enrage', 'shield'];

/**
 * When timed skill `k` of a boss spawned at `time` first goes off (ID-222): Enrage has no
 * clock until the boss falls to its HP (`mutate` arms it), Shield `BOSS_SKILL.shield.after` s
 * in, the rest their `SKILL_EVERY` after the spawn.
 */
export function firstAt(k: BossSkill, time: number, scale = 1): number | undefined {
  if (k === 'enrage') return undefined;
  if (k === 'shield') return time + BOSS_SKILL.shield.after;
  return time + (scale === 1 ? SKILL_EVERY[k]! : SKILL_EVERY[k]! * scale);
}

/** Whether the horde is a boss horde: a Mutated Horror comes, not just a mini-boss (ID-099). */
export const bossHorde = (s: Pick<HordeState, 'bosses'>): boolean => s.bosses.some((b) => !b.elite);

/**
 * Design §9, as built ID-024 and ID-099: each boss's and mini-boss's skills. Brood spawns
 * Shamblers beside it, on its side of every wall; Charge starts a charge; Roar speeds up
 * the enemies around it; Slab throw lobs a slab at the Barbed Wire or the wall; Regen heals
 * once it has gone `HORROR.regen.after` s without losing HP; Armour plates break once
 * `BOSS_SKILL.plates.share` of its HP is gone. Stunned, its clocks wait.
 */
export function mutate(s: HordeState, rng: Rng): void {
  // Up to today's length: a brood joins the end and has no clock.
  for (let i = 0, n = s.enemies.length; i < n; i++) {
    const e = s.enemies[i]!;
    const h = e.horror;
    if (!h) continue;
    if (e.hp < h.seenHp) h.hitAt = s.time;
    if (h.skills.includes('plates') && e.hp <= e.maxHp * (1 - BOSS_SKILL.plates.share) + EPS) {
      h.platesOff = true;
    }
    // Enrage (ID-222): its tell starts at exactly `at` of its max HP, armed once; it goes off
    // one wind-up later, and a stun pushes it as any clock.
    if (
      h.skills.includes('enrage') &&
      h.enraged === undefined &&
      h.next.enrage === undefined &&
      e.hp <= e.maxHp * BOSS_SKILL.enrage.at + EPS
    ) {
      h.next.enrage = s.time + BOSS_SKILL.windUp;
    }
    if (stunned(s, e)) {
      for (const k of Object.keys(h.next) as BossSkill[]) h.next[k]! += STEP;
      if (h.chargeUntil > 0) h.chargeUntil += STEP;
      h.hitAt += STEP;
      h.seenHp = e.hp;
      continue;
    }
    if (underFire(s, e)) suppress(s, h);
    if (
      h.skills.includes('regen') &&
      due(s.time, h.hitAt + HORROR.regen.after) &&
      !scorched(s, e)
    ) {
      e.hp = Math.min(e.maxHp, e.hp + HORROR.regen.rate * e.maxHp * STEP);
    }
    // The squad skills' counters (ID-338): a broken throw, a grab made, held or cancelled.
    if (h.skills.includes('toxic')) breakDrum(s, e, h);
    if (h.skills.includes('fling')) grabFor(s, e, h);
    // A charge's end takes its step: no skill goes off in it.
    if (h.chargeUntil > 0 && due(s.time, h.chargeUntil)) h.chargeUntil = 0;
    else {
      for (const k of h.skills) {
        const at = h.next[k];
        if (at === undefined || !due(s.time, at)) continue;
        if (ONE_SHOT.includes(k)) delete h.next[k];
        else h.next[k] = s.time + everyOf(s, e, k);
        h.fired[k] = s.time;
        if (h.longer) {
          delete h.longer[k];
          if (Object.keys(h.longer).length === 0) delete h.longer;
        }
        // Every timed skill has its own branch: a new one can't fall through to a slab.
        if (k === 'charge') {
          h.chargeUntil = s.time + HORROR.charge.time;
          h.charged = false;
        } else if (k === 'brood') brood(s, e, rng);
        else if (k === 'roar') roar(s, e);
        else if (k === 'slab') throwSlab(s, e);
        else if (k === 'enrage') h.enraged = true;
        else if (k === 'shield') h.shieldOn = true;
        else if (k === 'poison') throwPoison(s, e);
        else if (k === 'toxic') throwDrum(s, e);
        else if (k === 'howl') howl(s, e);
        else if (k === 'fling') fling(s, e);
      }
    }
    h.seenHp = e.hp;
  }
  // Enemies Fling threw this step leave the field (after the loop, which indexes into it).
  if (s.flung) {
    const air = new Set(s.flung.map((f) => f.enemy.id));
    s.enemies = s.enemies.filter((o) => !air.has(o.id));
  }
}

/**
 * The timed skill `e` is winding up (ID-099): the one due within `BOSS_SKILL.windUp` s,
 * soonest first; null when none is, or it is stunned. The view's glow, pose and sound.
 */
export function windingUp(s: Pick<HordeState, 'time'>, e: Enemy): BossSkill | null {
  const h = e.horror;
  if (!h || stunned(s, e)) return null;
  let best: BossSkill | null = null;
  for (const k of h.skills) {
    const at = h.next[k];
    if (at === undefined || at - s.time > BOSS_SKILL.windUp + (h.longer?.[k] ?? 0) + EPS) continue;
    if (best === null || at < h.next[best]!) best = k;
  }
  return best;
}

/**
 * Suppressing Fire (ID-235) on a boss under fire, for one step: each skill clock runs
 * `CARD.suppress.recharge` slower and a wind-up `CARD.suppress.windUp` slower. A wind-up's
 * stretch is kept in `longer`, so its tell stays lit and the view measures it against it.
 */
function suppress(s: HordeState, h: HorrorClock): void {
  for (const k of Object.keys(h.next) as BossSkill[]) {
    const at = h.next[k]!;
    const winding = at - s.time <= BOSS_SKILL.windUp + (h.longer?.[k] ?? 0) + EPS;
    const drag = STEP * (winding ? CARD.suppress.windUp : CARD.suppress.recharge);
    h.next[k] = at + drag;
    if (winding) (h.longer ??= {})[k] = (h.longer[k] ?? 0) + drag;
  }
}

/** Whether `e`'s armour plates still hold (ID-099). */
export const plated = (e: Pick<Enemy, 'horror'>): boolean =>
  e.horror !== undefined && e.horror.skills.includes('plates') && !e.horror.platesOff;

/** Whether a boss's Roar still speeds `e` up (ID-099). */
export const roared = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.roarUntil !== undefined && !due(s.time, e.roarUntil);

/** Whether `e`'s Enrage has gone off (ID-222): it is faster and hits harder for good. */
export const enraged = (e: Pick<Enemy, 'horror'>): boolean => e.horror?.enraged === true;

/** Whether a Shield boss's aura covers `e` now (ID-222). */
export const shielded = (e: Pick<Enemy, 'shielded'>): boolean => e.shielded === true;

/**
 * Shield (ID-222): each step, in a horde whose bosses have the skill only, the other living
 * enemies within `BOSS_SKILL.shield.radius` px of each shield boss that has gone off, is alive
 * and is not stunned are marked; everyone else is cleared. The marks go the step their boss
 * dies (`removeDead` runs first) or is stunned, so a Flashbang answers it.
 */
export function shieldAura(s: HordeState): void {
  if (!s.bosses.some((b) => b.skills.includes('shield'))) return;
  for (const e of s.enemies) if (e.shielded) delete e.shielded;
  for (const boss of s.enemies) {
    if (!boss.horror?.shieldOn || boss.hp <= 0 || stunned(s, boss)) continue;
    for (const o of around(s, boss, BOSS_SKILL.shield.radius)) o.shielded = true;
  }
}

/**
 * The slot a boss's Poison glob is thrown at (ID-222): the nearest living survivor's, by row
 * (ties → the first in `defenders`). Null with none standing. The view marks it from the
 * wind-up's start.
 */
export function poisonTarget(
  s: Pick<HordeState, 'defenders'>,
  e: Pick<Enemy, 'y'>,
): { x: number; y: number } | null {
  let best: Defender | null = null;
  for (const d of s.defenders) {
    if (d.hp <= 0) continue;
    if (best === null || Math.abs(d.y - e.y) < Math.abs(best.y - e.y) - EPS) best = d;
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** Poison pool (ID-222): a glob at the nearest living survivor's slot; none from the camp or with no one to aim at. */
function throwPoison(s: HordeState, e: Enemy): void {
  if (e.inCamp) return;
  const target = poisonTarget(s, e);
  if (!target) return;
  (s.globs ??= []).push({
    fromX: e.x,
    fromY: e.y,
    x: target.x,
    y: target.y,
    at: s.time,
    lands: s.time + BOSS_SKILL.poison.flight,
  });
}

/** Roar (ID-099): the other living enemies within `BOSS_SKILL.roar.radius` speed up. */
function roar(s: HordeState, e: Enemy): void {
  for (const o of around(s, e, BOSS_SKILL.roar.radius)) {
    o.roarUntil = s.time + BOSS_SKILL.roar.time;
  }
}

/**
 * Slab throw (ID-099): from at least `BOSS_SKILL.slab.range` px out, a slab at the working
 * Barbed Wire row nearest `e`'s row (with the card), else at the outermost wall's standing
 * segment nearest it (ties → the upper one). Nothing to aim at, or too close: no throw.
 */
function throwSlab(s: HordeState, e: Enemy): void {
  if (e.inCamp) return;
  const row = segmentAt(e.y);
  const nearest = (rows: number[]): number | undefined =>
    rows.sort((a, b) => Math.abs(a - row) - Math.abs(b - row) || a - b)[0];
  let target: { x: number; row: number; column: number | null } | null = null;
  const wire = barbedWire(s);
  if (wire) {
    const r = nearest(s.wire.flatMap((w, i) => (w.broken ? [] : [i])));
    if (r !== undefined) target = { x: (wire.from + wire.to) / 2, row: r, column: null };
  }
  if (!target) {
    const layer = [...s.layers]
      .sort((a, b) => b.x - a.x)
      .find((l) => l.segments.some((seg) => seg.hp > 0));
    const r = layer && nearest(layer.segments.flatMap((seg) => (seg.hp > 0 ? [seg.index] : [])));
    if (layer && r !== undefined)
      target = { x: layer.x + WALL.depth, row: r, column: layer.column };
  }
  if (!target || e.x - target.x < BOSS_SKILL.slab.range - EPS) return;
  s.slabs.push({
    fromX: e.x,
    fromY: e.y,
    x: target.x,
    y: (target.row + 0.5) * SEGMENT_HEIGHT,
    at: s.time,
    lands: s.time + BOSS_SKILL.slab.flight,
    row: target.row,
    column: target.column,
    landed: false,
  });
}

/**
 * Brood: `HORROR.brood.count` Shamblers in a column through the boss, spread by the RNG;
 * in the harder hordes `BOSS_SKILL.broodGrow` more for each brood before (ID-099).
 */
function brood(s: HordeState, e: Enemy, rng: Rng): void {
  const r = ENEMIES.shambler.radius;
  const reach = radiusOf(e) + r;
  const count = HORROR.brood.count + (s.harder ? BOSS_SKILL.broodGrow * e.horror!.broods : 0);
  e.horror!.broods += 1;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const y = e.y + side * (reach + Math.floor(i / 2) * 2 * r) + int(rng, -4, 4);
    const child = place(s, 'shambler', e.x, Math.min(FIELD.height - r, Math.max(r, y)));
    child.inCamp = e.inCamp;
    // A timed horde's brood pays its kind's XP ("broods pay as ever", ID-336).
    if (s.timed) delete child.wave;
  }
}

/** Whether skill `k` of `h` is inside its wind-up now (the window `windingUp` reads). */
const inWindUp = (s: Pick<HordeState, 'time'>, h: HorrorClock, k: BossSkill): boolean => {
  const at = h.next[k];
  return at !== undefined && at - s.time <= BOSS_SKILL.windUp + (h.longer?.[k] ?? 0) + EPS;
};

/** Drops `k`'s stretched wind-up (Suppressing Fire's) once it goes off or is cancelled. */
function unstretch(h: HorrorClock, k: BossSkill): void {
  if (!h.longer) return;
  delete h.longer[k];
  if (Object.keys(h.longer).length === 0) delete h.longer;
}

/**
 * The slot a boss's Toxic Bomb is thrown at (ID-338): the living survivor's slot whose cloud would
 * cover the most living survivors (itself and those within `BOSS_SKILL.toxic.radius` px); ties →
 * the slot nearest the boss's row, then the upper one. Null with none standing. The view marks
 * it from the wind-up's start.
 */
export function toxicTarget(
  s: Pick<HordeState, 'defenders'>,
  e: Pick<Enemy, 'y'>,
): { x: number; y: number } | null {
  const alive = s.defenders.filter((d) => d.hp > 0);
  let best: { d: Defender; n: number } | null = null;
  for (const d of alive) {
    const n = alive.filter(
      (o) => Math.hypot(o.x - d.x, o.y - d.y) <= BOSS_SKILL.toxic.radius + EPS,
    ).length;
    const gap = Math.abs(d.y - e.y);
    const held = best ? Math.abs(best.d.y - e.y) : 0;
    if (
      best === null ||
      n > best.n ||
      (n === best.n && (gap < held - EPS || (Math.abs(gap - held) <= EPS && d.y < best.d.y - EPS)))
    ) {
      best = { d, n };
    }
  }
  return best ? { x: best.d.x, y: best.d.y } : null;
}

/** Toxic Bomb (ID-338): a drum at the best slot; none from the camp or with no one to aim at. */
function throwDrum(s: HordeState, e: Enemy): void {
  delete e.horror!.drum;
  if (e.inCamp) return;
  const target = toxicTarget(s, e);
  if (!target) return;
  (s.drums ??= []).push({
    fromX: e.x,
    fromY: e.y,
    x: target.x,
    y: target.y,
    at: s.time,
    lands: s.time + BOSS_SKILL.toxic.flight,
  });
}

/**
 * Toxic Bomb's counter (ID-338): the boss's HP lost during its wind-up adds up; at
 * `BOSS_SKILL.toxic.break` of its max HP it drops the drum at its own feet, a harmless cloud,
 * and the clock starts over. Outside the wind-up (or stunned: the caller skips those) the count is cleared.
 */
function breakDrum(s: HordeState, e: Enemy, h: HorrorClock): void {
  if (!inWindUp(s, h, 'toxic')) {
    delete h.drum;
    return;
  }
  h.drum = (h.drum ?? 0) + Math.max(0, h.seenHp - e.hp);
  if (h.drum < e.maxHp * BOSS_SKILL.toxic.break - EPS) return;
  delete h.drum;
  unstretch(h, 'toxic');
  h.next.toxic = s.time + everyOf(s, e, 'toxic');
  (s.fumes ??= []).push({
    x: e.x,
    y: e.y,
    at: s.time,
    until: s.time + BOSS_SKILL.toxic.seconds,
    harmless: true,
  });
}

/**
 * Drums that land this step become clouds, and ended clouds go (ID-338). A cloud's poison is
 * dealt in `poison` with the pools': the stronger rate only.
 */
export function landDrums(s: HordeState): void {
  if (s.drums) {
    for (const g of s.drums) {
      if (!due(s.time, g.lands)) continue;
      (s.fumes ??= []).push({
        x: g.x,
        y: g.y,
        at: g.lands,
        until: g.lands + BOSS_SKILL.toxic.seconds,
      });
    }
    s.drums = s.drums.filter((g) => !due(s.time, g.lands));
    if (s.drums.length === 0) delete s.drums;
  }
  if (s.fumes) {
    s.fumes = s.fumes.filter((f) => !due(s.time, f.until));
    if (s.fumes.length === 0) delete s.fumes;
  }
}

/** Howl (ID-338): every living survivor within `BOSS_SKILL.howl.radius` px that is not immune is stunned. */
function howl(s: HordeState, e: Enemy): void {
  for (const d of s.defenders) {
    if (d.hp <= 0 || Math.hypot(d.x - e.x, d.y - e.y) > BOSS_SKILL.howl.radius + EPS) continue;
    if (!due(s.time, d.stunImmuneUntil ?? 0)) continue;
    d.stunnedUntil = s.time + BOSS_SKILL.howl.stun;
    d.stunImmuneUntil = d.stunnedUntil + BOSS_SKILL.howl.immune;
  }
}

/**
 * The outermost layer with a standing segment and that layer's standing segment nearest row
 * `row` (ties → the upper one), as a Slab throw aims; null with the walls down (ID-338).
 */
export function wallTarget(
  s: Pick<HordeState, 'layers'>,
  row: number,
): {
  layer: HordeState['layers'][number];
  segment: HordeState['layers'][number]['segments'][number];
} | null {
  const layer = [...s.layers]
    .sort((a, b) => b.x - a.x)
    .find((l) => l.segments.some((seg) => seg.hp > 0));
  const segment = layer?.segments
    .filter((seg) => seg.hp > 0)
    .sort((a, b) => Math.abs(a.index - row) - Math.abs(b.index - row) || a.index - b.index)[0];
  return layer && segment ? { layer, segment } : null;
}

/**
 * The enemy Fling would grab (ID-338): the nearest living plain enemy within
 * `BOSS_SKILL.fling.reach` px of `e` (ties → lowest id) — never a boss, a mini-boss, a Swollen,
 * one inside the camp, or the boss itself. The view outlines it from the wind-up's start.
 */
export function flingTarget(s: Pick<HordeState, 'enemies' | 'flung'>, e: Enemy): Enemy | null {
  let best: { o: Enemy; d: number } | null = null;
  // One enemy, one boss: never one another boss already holds or has in the air.
  const held = new Set<number>(s.flung?.map((f) => f.enemy.id));
  for (const b of s.enemies) if (b !== e && b.horror?.grab !== undefined) held.add(b.horror.grab);
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0 || o.horror || o.elite || o.kind === 'swollen' || o.inCamp) continue;
    if (held.has(o.id)) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d > BOSS_SKILL.fling.reach + EPS) continue;
    if (best === null || d < best.d - EPS || (Math.abs(d - best.d) <= EPS && o.id < best.o.id)) {
      best = { o, d };
    }
  }
  return best ? best.o : null;
}

/**
 * Fling's wind-up and its counter (ID-338). When the clock reaches the wind-up it lifts the
 * nearest plain enemy (`grab`); with none in reach (or no wall standing, or the boss inside the
 * camp) it holds ready (`hold`, its clock kept just outside the wind-up, no tell) and winds up
 * on the first step one is. The grabbed enemy dying (or going) in the wind-up cancels the throw
 * and the clock starts over.
 */
function grabFor(s: HordeState, e: Enemy, h: HorrorClock): void {
  const at = h.next.fling;
  if (at === undefined) return;
  if (h.grab === undefined && !h.hold) {
    if (!inWindUp(s, h, 'fling')) return;
    h.hold = true;
  }
  if (h.hold) {
    const prey = e.inCamp || !wallTarget(s, segmentAt(e.y)) ? null : flingTarget(s, e);
    if (!prey) {
      // Just outside the wind-up: the tell stays dark, and the next step looks again.
      h.next.fling = s.time + BOSS_SKILL.windUp + 2 * STEP;
      return;
    }
    delete h.hold;
    h.grab = prey.id;
    h.next.fling = s.time + BOSS_SKILL.windUp;
    return;
  }
  if (!s.enemies.some((o) => o.id === h.grab && o.hp > 0)) {
    delete h.grab;
    unstretch(h, 'fling');
    h.next.fling = s.time + everyOf(s, e, 'fling');
  }
}

/**
 * Fling (ID-338): the grabbed enemy leaves the field (untargetable) for `BOSS_SKILL.fling.flight`
 * s, to land on the outermost standing wall segment (`landFlung` in horde.ts). `mutate` takes
 * it out of `enemies` once its loop is done.
 */
function fling(s: HordeState, e: Enemy): void {
  const h = e.horror!;
  const prey = s.enemies.find((o) => o.id === h.grab && o.hp > 0);
  delete h.grab;
  // Let go if the wall fell, the boss or its prey is inside the camp now, or it is already in the air.
  if (!prey || e.inCamp || prey.inCamp || !wallTarget(s, segmentAt(e.y))) return;
  if (s.flung?.some((f) => f.enemy.id === prey.id)) return;
  (s.flung ??= []).push({
    enemy: prey,
    fromX: prey.x,
    fromY: prey.y,
    at: s.time,
    lands: s.time + BOSS_SKILL.fling.flight,
    row: segmentAt(e.y),
  });
}

/** Whether a Rammer's charge is on. */
export const charging = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.horror !== undefined && e.horror.chargeUntil > 0 && !due(s.time, e.horror.chargeUntil);

/** The living enemies other than `e` within `radius` of it, nearest first (ties → lowest id). */
function around(s: HordeState, e: Enemy, radius: number): Enemy[] {
  const near: { enemy: Enemy; d: number }[] = [];
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d <= radius + EPS) near.push({ enemy: o, d });
  }
  near.sort((a, b) => a.d - b.d || a.enemy.id - b.enemy.id);
  return near.map((n) => n.enemy);
}
