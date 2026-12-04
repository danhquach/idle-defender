// Auto Salvage (ID-318): the Weapons window's setting that turns new guns of a chosen rarity or
// lower into Scrap as they arrive. Pure: no RNG, no clock, no DOM. One filter, `splitSalvage`, read
// by the finish of a horde, the result screen and the patrol report, so they never differ.
import type { GunScore, OwnedWeapon } from './armoury.ts';
import { AUTO_SALVAGE, RARITY_ORDER, type AutoSalvage } from './data.ts';
import type { GameState } from './game.ts';
import { isGun } from './loadout.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';

/** `value` as a setting when it is exactly one of them, else null (an allow-list: no index by unchecked text). */
export const asAutoSalvage = (value: unknown): AutoSalvage | null =>
  AUTO_SALVAGE.find((s) => s === value) ?? null;

/** The setting in force: null (Off) unless the node is researched and the game holds a valid one. */
export const autoSalvageOf = (game: Pick<GameState, 'tech' | 'autoSalvage'>): AutoSalvage | null =>
  techOf(game).includes('auto-salvage') ? asAutoSalvage(game.autoSalvage) : null;

/** Whether `w` is one of `list` (by uid, which is unique among a drop's guns; never by object identity). */
export const heldIn = (list: readonly OwnedWeapon[] | undefined, w: OwnedWeapon): boolean =>
  list?.some((x) => x.uid === w.uid) ?? false;

/**
 * Splits the guns that just arrived (a win's drop and bonus guns, a patrol report's guns) into
 * the ones the setting salvages and the ones that go on to the stash, each in its order. A gun
 * is salvaged when it is a gun of the setting's rarity or lower and no upgrade for a squad
 * survivor (`gain` over 0 keeps it, whatever its grade). With the setting off nothing is.
 */
export function splitSalvage(
  game: Pick<GameState, 'tech' | 'autoSalvage'>,
  guns: readonly OwnedWeapon[],
  gain: GunScore,
): { kept: OwnedWeapon[]; salvaged: OwnedWeapon[] } {
  const setting = autoSalvageOf(game);
  if (setting === null) return { kept: [...guns], salvaged: [] };
  const top = RARITY_ORDER.indexOf(setting);
  const gone = (w: OwnedWeapon): boolean =>
    isGun(w) && RARITY_ORDER.indexOf(w.rarity) <= top && gain(w) <= 0;
  return { kept: guns.filter((w) => !gone(w)), salvaged: guns.filter(gone) };
}

/**
 * `game` with the setting changed (`null` is Off, which writes no field). Refused with
 * `kit-locked` until Auto Salvage is researched. Anything that is not a setting is Off.
 */
export function setAutoSalvage(
  game: GameState,
  value: unknown,
): { ok: true; game: GameState } | Refusal {
  if (!techOf(game).includes('auto-salvage')) return { ok: false, code: 'kit-locked' };
  const next = { ...game };
  delete next.autoSalvage;
  const setting = asAutoSalvage(value);
  return { ok: true, game: setting ? { ...next, autoSalvage: setting } : next };
}
