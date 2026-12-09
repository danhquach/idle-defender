// Active skills (design §4, as built ID-019, ID-041, ID-139): abilities researched at the
// Lab, paid with horde cash and then cooling down for a while. They hit enemies only. Pure:
// `useSkill` returns a new state, or a refusal (a code the UI words).
import {
  type AreaSkillId,
  AUTO_AIM,
  CAMP,
  CARD,
  FIELD,
  SKILLS,
  THROW_FALL,
  WALL,
  type SkillId,
} from './data.ts';
import { bombCount, gunshipStay, skillCooldown } from './hordelookup.ts';
import type { Enemy, HordeState, MoveResult } from './hordetypes.ts';
import type { Refusal } from './refusal.ts';
import { rngFrom } from './rng.ts';

// Accumulated float time can land a hair before a due time; count it as ready.
const EPS = 1e-9;

/** Fight seconds until `id` is ready again; 0 when it is. */
export function skillLeft(s: Pick<HordeState, 'time' | 'cooldowns'>, id: SkillId): number {
  // A fight that did not pick Gunship Run has no key for it (ID-291).
  const left = (s.cooldowns[id] ?? 0) - s.time;
  return left > EPS ? left : 0;
}

/** Why `id` can't be used now (wherever it is aimed), or null when it can. */
export function skillLock(s: HordeState, id: SkillId): Refusal | null {
  if (!Object.hasOwn(SKILLS, id)) throw new RangeError(`skill: unknown skill ${String(id)}`);
  if (!s.skills.includes(id)) return { ok: false, code: 'research-skill', skill: id };
  if (s.outcome !== 'fighting') return { ok: false, code: 'horde-over' };
  if (s.offer !== null || s.replace !== null) return { ok: false, code: 'pick-first' };
  if (skillLeft(s, id) > 0) return { ok: false, code: 'not-ready' };
  if (!s.freeSkills && s.cash < SKILLS[id].cost) return { ok: false, code: 'no-cash' };
  return null;
}

/** Where the field past the walls starts: the outermost wall's front, or the camp line. */
export function wallFront(s: Pick<HordeState, 'layers'>): number {
  return Math.max(CAMP.x, ...s.layers.map((l) => l.x + WALL.depth));
}

/**
 * Where skill `id` aimed at `(x, y)` lands (ID-107, ID-139): the circle of its `area` round
 * the aim, the aim moved onto the field past the outer wall first, so a click behind the
 * wall drops just past it.
 */
export function throwArea(
  s: Pick<HordeState, 'layers'>,
  id: AreaSkillId,
  x: number,
  y: number,
): { x: number; y: number; r: number } {
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
  return {
    x: clamp(x, wallFront(s), FIELD.right),
    y: clamp(y, 0, FIELD.height),
    r: SKILLS[id].area,
  };
}

/**
 * Uses skill `id`: pays its cash and starts its cooldown. An airstrike aimed at `(x, y)` drops
 * its bombs over the area round it (`throwArea`), each at a seeded random spot spread evenly over
 * the circle, kept past the walls and on the field (ID-139, as Flashbang's bursts did, ID-107).
 * Each falls `THROW_FALL` s before it lands, one every `every` s. Gunship Run (ID-291) has no aim:
 * `(x, y)` is ignored, and it sends the helicopter (`HordeState.gunship`), no RNG drawn.
 */
export function useSkill(state: HordeState, id: SkillId, x: number, y: number): MoveResult {
  if (!Object.hasOwn(SKILLS, id)) throw new RangeError(`skill: unknown skill ${String(id)}`);
  const skill = SKILLS[id];
  if (skill.aim === 'area' && (!Number.isFinite(x) || !Number.isFinite(y))) {
    throw new RangeError(`useSkill: bad aim ${x}, ${y}`);
  }
  const lock = skillLock(state, id);
  if (lock) return lock;
  if (skill.aim === 'area' && (x < 0 || x > FIELD.right || y < 0 || y > FIELD.height)) {
    return { ok: false, code: 'aim-field' };
  }
  const s = structuredClone(state);
  // The horde-only build's skills cost nothing (ID-100).
  if (!s.freeSkills) s.cash -= skill.cost;
  s.cooldowns[id] = s.time + skillCooldown(s, id);
  if (skill.aim === 'none') {
    // The cooldown counts from the call, the fly-in included (design §4).
    const from = s.time + skill.arrive;
    s.gunship = { from, until: from + gunshipStay(s), lookAt: from };
    return { ok: true, state: s };
  }
  const area = throwArea(s, id as AreaSkillId, x, y);
  const front = wallFront(s);
  const rng = rngFrom(s.rng);
  const count = bombCount(s);
  for (let i = 0; i < count; i++) {
    // Even over the circle; a spot off the field is moved back onto it, which (the centre
    // being on it) keeps it inside the circle.
    const d = area.r * Math.sqrt(rng());
    const a = 2 * Math.PI * rng();
    s.incoming.push({
      skill: id,
      x: Math.min(FIELD.right, Math.max(front, area.x + d * Math.cos(a))),
      y: Math.min(FIELD.height, Math.max(0, area.y + d * Math.sin(a))),
      at: s.time + THROW_FALL + i * skill.every,
    });
  }
  return { ok: true, state: s };
}

/**
 * Where auto-aim drops the Airstrike (ID-140): on the live enemy past the outer wall and on
 * the field whose circle (the Airstrike's `area`) covers the most such enemies, itself
 * counted; ties go to the one nearest the wall, then the lowest id. Null while no circle
 * would cover `min`. Pure and seed-free; O(n²) on those enemies, which `AUTO_AIM.look` keeps
 * to a few looks a fight second.
 */
export function strikeAim(
  s: Pick<HordeState, 'layers' | 'enemies'>,
  min: number = AUTO_AIM.min,
): { x: number; y: number } | null {
  const front = wallFront(s);
  const live = s.enemies.filter((e) => e.hp > 0 && !e.inCamp && e.x >= front && e.x <= FIELD.right);
  const r2 = SKILLS.airstrike.area ** 2;
  let best: Enemy | undefined;
  let bestCount = 0;
  for (const e of live) {
    let count = 0;
    for (const o of live) {
      const dx = o.x - e.x;
      const dy = o.y - e.y;
      if (dx * dx + dy * dy <= r2) count++;
    }
    const better =
      count > bestCount ||
      (count === bestCount && best && (e.x < best.x || (e.x === best.x && e.id < best.id)));
    if (better) [best, bestCount] = [e, count];
  }
  if (!best || bestCount < min) return null;
  const area = throwArea(s, 'airstrike', best.x, best.y);
  return { x: area.x, y: area.y };
}

/**
 * Auto-aim's strike (ID-140): the Airstrike used at `strikeAim` the moment it can be (ready,
 * no pick open, the cash in hand), through `useSkill` as a tap is; `s` as it was otherwise.
 */
export function autoStrike(s: HordeState): HordeState {
  if (skillLock(s, 'airstrike') !== null) return s;
  const aim = strikeAim(s);
  if (!aim) return s;
  const r = useSkill(s, 'airstrike', aim.x, aim.y);
  return r.ok ? r.state : s;
}

/**
 * Whether auto-aim looks again at fight time `time` (ID-140), having last looked at
 * `lookedAt`: once `AUTO_AIM.look` s have passed, and at once when `time` is behind
 * `lookedAt`, as a new horde restarts its clock.
 */
export function autoLookDue(time: number, lookedAt: number): boolean {
  return time < lookedAt || time - lookedAt >= AUTO_AIM.look;
}

/**
 * Field Repairs' button (ID-231, ID-352): `ready` while a Repair Crew pick has left a charge
 * (`repairsReady`), `spent` once it is used (`repairsUntil` marks the use), `none` before the
 * first. A new horde starts `none`.
 */
export function repairsState(
  s: Pick<HordeState, 'repairsReady' | 'repairsUntil'>,
): 'none' | 'ready' | 'spent' {
  if (s.repairsReady) return 'ready';
  return s.repairsUntil === undefined ? 'none' : 'spent';
}

/** Why Field Repairs can't be used now, or null when it can (also while a pick is open). */
export function repairsLock(s: HordeState): Refusal | null {
  const state = repairsState(s);
  if (state === 'none') return { ok: false, code: 'pick-repairs' };
  if (s.outcome !== 'fighting') return { ok: false, code: 'horde-over' };
  if (state === 'spent') return { ok: false, code: 'repairs-used' };
  const built = s.layers.flatMap((l) => l.segments).filter((g) => g.kind !== null);
  if (!built.some((g) => g.hp < g.maxHp - EPS)) return { ok: false, code: 'wall-full' };
  return null;
}

/**
 * Uses Field Repairs (ID-231): every built segment back to full (broken ones too), the
 * healed ones glowing, and the squad's fire-rate cost (ID-137) starts. Once per pick.
 */
export function useRepairs(state: HordeState): MoveResult {
  const lock = repairsLock(state);
  if (lock) return lock;
  const s = structuredClone(state);
  for (const seg of s.layers.flatMap((l) => l.segments)) {
    if (seg.kind === null) continue;
    if (seg.hp < seg.maxHp - EPS) seg.repairAt = s.time;
    seg.hp = seg.maxHp;
  }
  s.repairsUntil = s.time + CARD.repairCrew.seconds;
  delete s.repairsReady;
  return { ok: true, state: s };
}
