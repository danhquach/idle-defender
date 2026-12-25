// The research queue as a save holds it (design §11, as built ID-014, ID-035): the entries,
// their price and time, and whether one can be queued, which the save reader checks. The
// Lab's actions went with the full game (ID-376); the state goes in ID-377.
import {
  PERK_IDS,
  PERK_LEVEL,
  PERKS,
  RESEARCH,
  RESEARCH_QUEUE,
  type PerkId,
  type ResearchId,
} from './data.ts';
import type { GameState } from './game.ts';
import type { Refusal } from './refusal.ts';

/** A perk's next level, as a queue entry. */
export type PerkLevelId = `level-${PerkId}`;
/** What the research queue holds: research nodes and perk levels. */
export type QueueId = ResearchId | PerkLevelId;

/** The research queue: the running entry first; `endsAt` (ms) is when it finishes, null when empty. */
export interface ResearchQueue {
  ids: QueueId[];
  endsAt: number | null;
}

export const newQueue = (): ResearchQueue => ({ ids: [], endsAt: null });

/** The perk a queue entry levels up, or null for a research node. */
function perkOfEntry(id: QueueId): PerkId | null {
  if (!id.startsWith('level-')) return null;
  const perk = id.slice('level-'.length);
  return (PERK_IDS as readonly string[]).includes(perk) ? (perk as PerkId) : null;
}

type QueueView = Pick<GameState, 'perkLevels'>;

/**
 * Entry `id`'s level, price and minutes. A perk level is the one after the perk's level
 * when it starts: its own node, if that is ahead in the queue, makes it level 1. `level` is
 * the perk level it raises to (`entryLevel`), null for a research node.
 */
export function entryOf(
  game: QueueView,
  id: QueueId,
): { level: number | null; genes: number; minutes: number } {
  const perk = perkOfEntry(id);
  if (perk === null) {
    if (!Object.hasOwn(RESEARCH, id)) throw new RangeError(`research: unknown node ${String(id)}`);
    const node = RESEARCH[id as ResearchId];
    return { level: null, genes: node.genes, minutes: node.minutes };
  }
  const from = Math.max(1, game.perkLevels[perk]);
  const at = Math.min(from, PERK_LEVEL.top - 1) - 1;
  return {
    level: entryLevel(game, id),
    genes: PERK_LEVEL.genes[at]!,
    minutes: PERK_LEVEL.minutes[at]!,
  };
}

/**
 * The level a perk-level entry raises its perk to (as `entryOf` counts it), or null for a
 * research node.
 */
export function entryLevel(game: QueueView, id: QueueId): number | null {
  const perk = perkOfEntry(id);
  return perk === null ? null : Math.max(1, game.perkLevels[perk]) + 1;
}

/** Whether perk `perk` is owned, or will be once the queue ahead of it is done. */
const willOwn = (game: Pick<GameState, 'perkLevels' | 'queue'>, perk: PerkId): boolean =>
  game.perkLevels[perk] >= 1 || (game.queue.ids as readonly string[]).includes(perk);

/** Why `id` can't be queued now (cost aside), or null when it can. Unknown ids throw. */
export function queueLock(
  game: Pick<GameState, 'lab' | 'research' | 'perkLevels' | 'queue'>,
  id: QueueId,
): Refusal | null {
  const perk = perkOfEntry(id);
  entryOf(game, id); // throws on an unknown id
  if (perk === null) {
    const node = RESEARCH[id as ResearchId];
    if (game.research.includes(id as ResearchId)) return { ok: false, code: 'researched' };
    if (Object.hasOwn(PERKS, id) && game.perkLevels[id as PerkId] >= 1)
      return { ok: false, code: 'owned' };
    if (game.queue.ids.includes(id)) return { ok: false, code: 'queued' };
    if (game.lab < node.lab) {
      return node.lab === 1
        ? { ok: false, code: 'needs-lab' }
        : { ok: false, code: 'needs-lab-level', level: node.lab };
    }
    if (node.needs && !game.research.includes(node.needs) && !game.queue.ids.includes(node.needs))
      return { ok: false, code: 'needs-research', node: node.needs };
  } else {
    if (game.queue.ids.includes(id)) return { ok: false, code: 'queued' };
    if (game.lab < 1) return { ok: false, code: 'needs-lab' };
    if (!willOwn(game, perk)) return { ok: false, code: 'needs-perk', perk };
    if (game.perkLevels[perk] >= PERK_LEVEL.top) return { ok: false, code: 'perk-top', perk };
  }
  if (game.queue.ids.length >= RESEARCH_QUEUE.size) return { ok: false, code: 'queue-full' };
  return null;
}
