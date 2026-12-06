// Joining the camp in words (ID-150): each survivor asking to join as a card (name,
// profession, level, gun), the confirm for leaving the screen without answering, the confirm
// for letting a survivor go, and the lines said after each answer. Pure: no DOM.
import type { OwnedWeapon } from '../core/armoury.ts';
import { MAX_COUNT, SQUAD_CAP } from '../core/data.ts';
import { type TechId } from '../core/techdata.ts';
import type { GameState, RosterDefender } from '../core/game.ts';
import { joinOdds, joiningOf, type NoJoin } from '../core/hordeonly.ts';
import { levelOf } from '../core/stats.ts';
import { gunName, heldGunOf } from './gunpick.ts';
import { jobLine } from './jobtext.ts';
import { JOB_NAME } from './text/index.ts';

/** One survivor asking to join, as the offer tile shows them. */
export interface JoinCard {
  id: string;
  name: string;
  /** "Hunter": their profession alone, for the panel's one-line offer (ID-196). */
  profession: string;
  /** "Lv 1 · Hunter · Pistol" */
  sub: string;
  /** What their profession brings (`jobLine`). */
  job: string;
}

/** Everyone asking to join, oldest first: none when nobody is. */
export const joinCards = (game: Pick<GameState, 'joining'>): JoinCard[] =>
  joiningOf(game).map((d) => {
    const level = levelOf(d.xp).level;
    return {
      id: d.id,
      name: d.name,
      sub: `Lv ${level} · ${JOB_NAME[d.job]} · ${gunName(heldGunOf(d))}`,
      profession: JOB_NAME[d.job],
      job: jobLine(d.job, level),
    };
  });

/** Under the offer tile's label, before any answer (ID-150): Refuse can't be undone. */
export const REFUSE_NOTE = 'Refused survivors are gone for good.';

/** "Ava (Hunter) asks to join the camp": the result screen's line for each. */
export const askLine = (d: RosterDefender): string =>
  `${d.name} (${JOB_NAME[d.job]}) asks to join the camp`;

/** The confirm for leaving with someone still asking (ID-150): leaving refuses them. */
export function leaveJoinQuestion(game: Pick<GameState, 'joining'>): string | null {
  const names = joiningOf(game).map((d) => d.name);
  if (names.length === 0) return null;
  const who = names.join(' and ');
  return `${who} ${names.length === 1 ? 'is' : 'are'} still asking to join. Go on without answering? ${
    names.length === 1 ? 'They are' : 'Both are'
  } refused and gone for good.`;
}

/**
 * What is said after an answer (ID-182), the toast's words and the result's row alike: who
 * went where, or who was turned away.
 */
export const answerText = (name: string, where: 'squad' | 'bench' | null): string =>
  where === 'squad'
    ? `${name} joined the squad`
    : where === 'bench'
      ? `${name} joined the camp, on the bench`
      : `${name} was turned away`;

/** "7" for a chance of 0.15: the whole number of tries a chance of `p` takes, on average. */
const oneIn = (p: number): number => Math.round(1 / p);

/**
 * Why nobody is asking to join (ID-182), for the result's details; null on a loss, which
 * has no such tile. Every number is read off the join rule's data (`SQUAD_JOIN`,
 * `SQUAD_CAP`), moved by Recruiter (ID-314) when the fight's `tech` has it; `size` is the camp's survivors.
 */
export function noJoinText(why: NoJoin, size: number, tech?: readonly TechId[]): string | null {
  const odds = joinOdds(tech);
  switch (why) {
    case 'lost':
      return null;
    case 'nobody-replay':
      return `Nobody new this time. A replay rarely brings a survivor (about 1 in ${oneIn(odds.replay)}).`;
    case 'nobody-first':
      return `Nobody new this time. At ${SQUAD_CAP} survivors or more, a new horde brings one about 1 in ${oneIn(odds.first)}.`;
    case 'camp-full':
      return `Camp is full (${size}): nobody new can join.`;
    case 'no-drop':
      return 'No drop and nobody new: replay limit reached.';
  }
}

/**
 * The confirm for letting `d` go (ID-150): for good, their gun back to the stash, and what
 * a full stash throws away for it (`thrown`).
 */
export function letGoQuestion(d: RosterDefender, thrown: readonly OwnedWeapon[]): string {
  const held = heldGunOf(d);
  const gun =
    typeof held === 'object'
      ? ` Their ${gunName(held)} goes back to the stash.`
      : ' They leave their pistol.';
  const lost =
    thrown.length > 0
      ? ` The stash is full: ${thrown.map((w) => gunName(w)).join(', ')} will be thrown away.`
      : '';
  return `Let ${d.name} go? They leave the camp for good.${gun}${lost}`;
}

/** What the Roster says once `name` has gone. */
export const letGoText = (name: string): string => `${name} has left the camp.`;

/**
 * The confirm for `keeper` taking in `fed` (ID-170): who leaves for good, the XP and levels
 * the keeper gains, where the gun goes, and what a full stash throws away for it.
 */
export function combineQuestion(
  keeper: RosterDefender,
  fed: RosterDefender,
  xp: number,
  thrown: readonly OwnedWeapon[],
): string {
  const held = heldGunOf(fed);
  const from = levelOf(keeper.xp).level;
  const to = levelOf(Math.min(MAX_COUNT, keeper.xp + xp)).level;
  const levels = to > from ? ` (Lv ${from} → ${to})` : ` (stays Lv ${from})`;
  const gun =
    typeof held === 'object'
      ? ` ${fed.name}'s ${gunName(held)} goes back to the stash.`
      : ' The free pistol goes with them.';
  const lost =
    thrown.length > 0
      ? ` The stash is full: ${thrown.map((w) => gunName(w)).join(', ')} will be thrown away.`
      : '';
  return `Combine ${fed.name} into ${keeper.name}? ${fed.name} (Lv ${levelOf(fed.xp).level}) leaves the camp for good. ${keeper.name} gains ${xp} XP${levels}.${gun}${lost}`;
}

/** What the Roster says once `keeper` has taken in `fed` (ID-170). */
export const combineText = (keeper: string, fed: string, xp: number): string =>
  `${keeper} took in ${fed}: +${xp} XP.`;
