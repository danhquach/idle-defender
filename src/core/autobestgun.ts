// Auto Best Gun (ID-319): the "Auto" switch beside "Best gun for everyone". After each win
// `finishHorde` (in `hordeonly.ts`, which needs `bestGuns` and so cannot be imported here without a
// cycle) runs `handOutGuns`, the button's own function, after "Auto" best squad has settled who fights,
// so a tap on the button afterwards moves nothing. Pure: no RNG, no clock, no DOM.
import type { GameState } from './game.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';

/** Whether the switch is on: the node is researched and the game holds exactly `true`. */
export const autoBestGunOf = (game: Pick<GameState, 'tech' | 'autoBestGun'>): boolean =>
  techOf(game).includes('auto-best-gun') && game.autoBestGun === true;

/**
 * `game` with the switch set (off writes no field). Refused with `kit-locked` until Auto Best Gun
 * is researched.
 */
export function setAutoBestGun(
  game: GameState,
  on: boolean,
): { ok: true; game: GameState } | Refusal {
  if (!techOf(game).includes('auto-best-gun')) return { ok: false, code: 'kit-locked' };
  const next = { ...game };
  delete next.autoBestGun;
  return { ok: true, game: on ? { ...next, autoBestGun: true } : next };
}
