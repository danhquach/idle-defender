// Gunship Run (ID-291, design §4): the helicopter's fight step, its target choice and its Auto. Pure: no
// RNG is drawn, so a fight with it is the same fight every time. `useSkill` (skills.ts) sends it.
import { AUTO_AIM, SKILLS, STEP } from './data.ts';
import { taken } from './hordeeffects.ts';
import { onField } from './hordefield.ts';
import { due, EPS, gunshipRadius, shamblerHp, skillBoost, skillPower } from './hordelookup.ts';
import { addPop } from './hordepops.ts';
import { densest, nearer } from './hordethrow.ts';
import type { Enemy, Gunship, HordeState } from './hordetypes.ts';
import { skillLock, useSkill } from './skills.ts';
import { noteHit } from './tally.ts';

/** How dangerous `e` is: 0 a boss, 1 a Horror, 2 an elite (mini-boss); null for the rest. */
function rank(e: Enemy): 0 | 1 | 2 | null {
  if (e.horror && !e.elite) return 0;
  if (e.kind === 'horror' && !e.horror) return 1;
  return e.elite ? 2 : null;
}

/** The most dangerous of `live` (a boss, then a Horror, then an elite), nearest the wall first; undefined with none. */
export function dangerous(live: readonly Enemy[]): Enemy | undefined {
  let best: Enemy | undefined;
  let bestRank = 3;
  for (const e of live) {
    const r = rank(e);
    if (r === null) continue;
    if (r < bestRank || (r === bestRank && nearer(e, best!))) [best, bestRank] = [e, r];
  }
  return best;
}

/** How far right of the enemy the gatling's damage number stands, in world px. */
export const POP_SIDE = 18;

/** Where Gunship Run fires: the most dangerous enemy on the field, else the densest group; undefined with none. */
export const gunshipTarget = (s: HordeState): Enemy | undefined => {
  const live = onField(s);
  return dangerous(live) ?? densest(s, live, SKILLS.gunship.group);
};

/** Picks a target (ID-291): follows it for `look` s; with none it holds fire and looks again next step. */
function pick(s: HordeState, g: Gunship): void {
  const t = gunshipTarget(s);
  if (!t) {
    g.lookAt = s.time;
    delete g.targetId;
    delete g.x;
    delete g.y;
    return;
  }
  g.lookAt = s.time + SKILLS.gunship.look;
  g.targetId = t.id;
  g.x = t.x;
  g.y = t.y;
}

/**
 * The helicopter's step (ID-291), after the bombs land: nothing while it flies in (`from`) or off
 * (`until`); gone once it has left. While it fires it picks again every `look` s, at once when its target
 * is dead (killed earlier this step or by its own fire last step) or in the camp, follows the target,
 * and hits every live enemy within its circle for `share` of the Shambler HP a second, as the Airstrike
 * does (armour never applies, Cauterise's scorch does).
 */
export function flyGunship(s: HordeState): void {
  const g = s.gunship;
  if (!g) return;
  if (s.time > g.until + SKILLS.gunship.leave + EPS) {
    delete s.gunship;
    return;
  }
  if (!due(s.time, g.from) || due(s.time, g.until)) return;
  const t = g.targetId === undefined ? undefined : s.enemies.find((e) => e.id === g.targetId);
  if (!t || t.hp <= 0 || t.inCamp || due(s.time, g.lookAt)) pick(s, g);
  else [g.x, g.y] = [t.x, t.y];
  if (g.x === undefined || g.y === undefined) return;
  const reach = gunshipRadius(s) + EPS;
  const base = SKILLS.gunship.share * shamblerHp(s) * skillPower(s) * STEP;
  const boost = skillBoost(s, 'gunship');
  const damage = boost === 1 ? base : base * boost;
  for (const e of s.enemies) {
    if (e.hp <= 0 || Math.hypot(e.x - g.x, e.y - g.y) > reach) continue;
    const dmg = taken(s, e, damage);
    // Its own number, to the side of the survivors' on the same enemy (key `g<id>`, `POP_SIDE` px right), so the
    // two never print over each other ("477"); a kill's number still shows (hp is taken just after).
    addPop(s, e.x + POP_SIDE, e.y, dmg, false, e.kind, `g${e.id}`);
    noteHit(s, e, dmg, 'gunship');
    e.hp = Math.max(0, e.hp - dmg);
  }
}

/** Whether Gunship Run's Auto calls it now (ID-291): a boss, Horror or elite on the field, or `AUTO_AIM.min` live enemies past the wall. */
export function gunshipDue(s: HordeState): boolean {
  const live = onField(s);
  return live.length >= AUTO_AIM.min || dangerous(live) !== undefined;
}

/**
 * Auto's helicopter (ID-291): Gunship Run used the moment it can be (picked, ready, no pick open) and
 * `gunshipDue`, through `useSkill` as a tap is; `s` as it was otherwise.
 */
export function autoGunship(s: HordeState): HordeState {
  if (skillLock(s, 'gunship') !== null || !gunshipDue(s)) return s;
  const r = useSkill(s, 'gunship', 0, 0);
  return r.ok ? r.state : s;
}
