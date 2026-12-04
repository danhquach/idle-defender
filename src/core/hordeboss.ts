// Bosses and horrors (ID-331): skill clocks, mutate and its helpers.
import {
  BOSS_SKILL,
  type BossSkill,
  CARD,
  ENEMIES,
  FIELD,
  HORROR,
  SEGMENT_HEIGHT,
  STEP,
  WALL,
} from './data.ts';
import { int, type Rng } from './rng.ts';
import { barbedWire, scorched, stunned, underFire } from './hordeeffects.ts';
import { place, radiusOf, segmentAt } from './hordefield.ts';
import { due, EPS } from './hordelookup.ts';
import type { Defender, Enemy, HordeState, HorrorClock } from './hordetypes.ts';

/** How often each timed boss skill goes off, in s. */
const SKILL_EVERY: Readonly<Partial<Record<BossSkill, number>>> = {
  brood: HORROR.brood.every,
  charge: HORROR.charge.every,
  roar: BOSS_SKILL.roar.every,
  slab: BOSS_SKILL.slab.every,
  poison: BOSS_SKILL.poison.every,
};

/** The Hell skills that go off once (ID-222): their clock is dropped when they do. */
const ONE_SHOT: readonly BossSkill[] = ['enrage', 'shield'];

/**
 * When timed skill `k` of a boss spawned at `time` first goes off (ID-222): Enrage has no
 * clock until the boss falls to its HP (`mutate` arms it), Shield `BOSS_SKILL.shield.after` s
 * in, the rest their `SKILL_EVERY` after the spawn.
 */
export function firstAt(k: BossSkill, time: number): number | undefined {
  if (k === 'enrage') return undefined;
  if (k === 'shield') return time + BOSS_SKILL.shield.after;
  return time + SKILL_EVERY[k]!;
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
    // A charge's end takes its step: no skill goes off in it.
    if (h.chargeUntil > 0 && due(s.time, h.chargeUntil)) h.chargeUntil = 0;
    else {
      for (const k of h.skills) {
        const at = h.next[k];
        if (at === undefined || !due(s.time, at)) continue;
        if (ONE_SHOT.includes(k)) delete h.next[k];
        else h.next[k] = s.time + SKILL_EVERY[k]!;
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
      }
    }
    h.seenHp = e.hp;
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
