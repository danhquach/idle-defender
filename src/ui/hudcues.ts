// Boss and swarm cues: the boss bars, the boss cue, and the swarm cue, edge and marker.
import { BOSS_SKILL, HORROR, type BossSkill } from '../core/data.ts';
import { scorched, underFire } from '../core/hordeeffects.ts';
import { windingUp } from '../core/hordeboss.ts';
import type { Enemy, HordeState } from '../core/hordetypes.ts';
import { clockOf, surgeSpans } from '../core/timedhorde.ts';
import { wholeLeft } from './hudstatus.ts';
import { bossNameParts, SKILL_NAME } from './hudbase.ts';

/**
 * One boss bar per boss or mini-boss on the field, in the horde's order (ID-099): its name
 * and skills, the skill it is winding up ("Roar!"), and its HP.
 */
export function bossBars(s: HordeState): BossBar[] {
  return s.enemies
    .filter((e) => e.horror && s.bosses[e.horror.boss])
    .sort((a, b) => a.horror!.boss - b.horror!.boss)
    .map((e) => {
      const hp = wholeLeft(e.hp);
      const { head, tail } = bossNameParts(s.bosses[e.horror!.boss]!);
      const name = head + tail;
      const skill = bossCue(s, e);
      const cue = skill ? `${SKILL_NAME[skill]}!` : null;
      const fire = underFire(s, e);
      const scorch = scorched(s, e);
      const hpText = `${hp.toLocaleString('en-US')}/${e.maxHp.toLocaleString('en-US')}`;
      return {
        name,
        nameHead: head,
        nameTail: tail,
        cue,
        winding: skill !== null && windingUp(s, e) === skill,
        fire,
        scorch,
        hpText,
        label: [
          name,
          ...(cue ? [cue] : []),
          ...(fire ? [FIRE_TAG] : []),
          ...(scorch ? [SCORCH_TAG] : []),
          hpText,
        ].join(' · '),
        hp,
        maxHp: e.maxHp,
      };
    });
}

/** A boss bar's tag while Suppressing Fire holds it under fire (ID-235). */
export const FIRE_TAG = 'Under fire';
/** A boss bar's tag while Cauterise has it scorched (ID-245). */
export const SCORCH_TAG = 'Scorched';

/** One boss bar: its name and skills, the skill it is using (a tag), its HP; `label` says it all. */
export interface BossBar {
  name: string;
  /** `name` in two (ID-340): the ellipsis cuts `nameHead` only; `nameTail` (the squad skill) shows whole. */
  nameHead: string;
  nameTail: string;
  cue: string | null;
  /** The cue is a wind-up (about to happen), not an effect under way. */
  winding: boolean;
  /** Suppressing Fire (ID-235): it is under fire, its skills slowed; tagged `FIRE_TAG`. */
  fire: boolean;
  /** Cauterise (ID-245): it is scorched, taking more damage; tagged `SCORCH_TAG`. */
  scorch: boolean;
  hpText: string;
  label: string;
  hp: number;
  maxHp: number;
}

/**
 * How long a boss bar keeps naming a skill once it went off, in fight s (ID-099): through
 * its effect, so a glance at 3× still catches it. A Roar while its enemies are fast, a
 * slab until it lands and its dust settles, a charge while it runs, a brood a moment.
 */
const CUE_HOLD: Readonly<Partial<Record<BossSkill, number>>> = {
  roar: BOSS_SKILL.roar.time,
  slab: 2 * BOSS_SKILL.slab.flight,
  charge: HORROR.charge.time,
  brood: 1,
  // Hell's skills (ID-222): Enrage and Shield a moment, a Poison pool while it lies.
  enrage: 2,
  shield: 2,
  poison: BOSS_SKILL.poison.flight + BOSS_SKILL.poison.seconds,
  // The squad skills (ID-340): a cloud while it lies, the stun while it holds, the flight and landing.
  toxic: BOSS_SKILL.toxic.flight + BOSS_SKILL.toxic.seconds,
  howl: BOSS_SKILL.howl.stun,
  fling: BOSS_SKILL.fling.flight + 1,
};

/** The skill a boss bar names now: the one winding up, else the latest still in effect. */
export function bossCue(s: Pick<HordeState, 'time'>, e: Enemy): BossSkill | null {
  const wind = windingUp(s, e);
  if (wind || !e.horror) return wind;
  let best: BossSkill | null = null;
  for (const k of e.horror.skills) {
    const at = e.horror.fired[k];
    if (at === undefined || s.time - at >= (CUE_HOLD[k] ?? 0)) continue;
    if (best === null || at > e.horror.fired[best]!) best = k;
  }
  return best;
}

/** How long "Swarm!" shows once a surge's enemies start coming (ID-099, ID-339), in s. */
export const SWARM_CUE = 3;
export interface SwarmCue {
  /** `'incoming'` in the seconds before the surge, `'hit'` once its enemies start coming. */
  phase: 'incoming' | 'hit';
  title: string;
  /** The whole seconds left to the surge while it is incoming, else ''. */
  count: string;
}
/** The seconds of "Swarm incoming" before a surge on the clock (ID-339). */
export const SURGE_WARN = 3;
/**
 * The swarm banner (ID-121, ID-339): "Swarm incoming" with 3, 2, 1 over the `SURGE_WARN` s before
 * each surge, then "Swarm!" for its first `SWARM_CUE` s; else none. The full game has no swarms.
 */
export function swarmCue(s: Pick<HordeState, 'outcome' | 'time' | 'timed'>): SwarmCue | null {
  if (!s.timed || s.outcome !== 'fighting') return null;
  const t = clockOf(s);
  for (const [from] of surgeSpans(s.timed.seconds, s.timed.surges)) {
    if (t >= from - SURGE_WARN && t < from) {
      const count = String(Math.max(1, Math.ceil(from - t - 1e-9)));
      return { phase: 'incoming', title: 'Swarm incoming', count };
    }
    if (t >= from && t < from + SWARM_CUE) return { phase: 'hit', title: 'Swarm!', count: '' };
  }
  return null;
}
/** Whether the swarm's red edge glow shows (ID-175, ID-339): as long as the surge (6 s, shorter than the old wave glow). */
export function swarmEdge(s: Pick<HordeState, 'swarm' | 'outcome' | 'timed'>): boolean {
  return s.timed !== undefined && s.swarm && s.outcome === 'fighting';
}
/**
 * The swarm marker (ID-121, ID-339): while a surge is on, and until the last enemy that came
 * in one is down. The full game has no swarms.
 */
export function swarmMarker(
  s: Pick<HordeState, 'swarm' | 'outcome' | 'enemies' | 'timed'>,
): boolean {
  if (s.outcome !== 'fighting') return false;
  if (s.swarm) return true;
  return s.timed !== undefined && s.enemies.some((e) => e.hp > 0 && e.surge === true);
}
