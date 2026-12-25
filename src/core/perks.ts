// Commander perks (design §5, as built ID-020, ID-035): each perk's level and how many
// slots a camp has. Perks are fixed for a fight. Pure.
import {
  PERK_IDS,
  PERK_LEVEL,
  PERK_SLOT_IDS,
  START_PERK,
  type PerkId,
  type ResearchId,
} from './data.ts';

/** Each perk's level: 0 = not owned, 1 … `PERK_LEVEL.top`. */
export type PerkLevels = Record<PerkId, number>;

/** A new game's levels: the starting perk at level 1, the rest not owned. */
export function newPerkLevels(): PerkLevels {
  const levels = {} as PerkLevels;
  for (const id of PERK_IDS) levels[id] = id === START_PERK ? 1 : 0;
  return levels;
}

/** Perk slots owned: 1, plus one per slot node researched. */
export function perkSlots(game: { readonly research: readonly ResearchId[] }): number {
  return 1 + PERK_SLOT_IDS.filter((id) => game.research.includes(id)).length;
}

/** How much of its level-1 bonus a perk at `level` gives: 1, 1.5, 2 (design §5, ID-035). */
export const levelScale = (level: number): number => 1 + PERK_LEVEL.step * (level - 1);
