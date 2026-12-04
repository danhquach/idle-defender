// The Cards index's words (ID-346): what unlocks each gated card, one entry per card id so a new gated
// card without words fails tsc. The numbers, the mode and the node are core's (`CardUnlock`); a line
// is its template with {horde}, {mode} and {node} filled in. Pure: no DOM.
import type { CardCategory } from '../../core/cards.ts';
import type { CardRow, GatedCard } from '../../core/cardindex.ts';
import { MODE_UNLOCK_HORDE, modeBefore } from '../../core/modes.ts';
import { MODE_NAME, TECH_NAME } from './names.ts';

const BOSS = 'Beat Horde {horde} to unlock';
const MODE = 'Beat Horde {horde} on {mode} to unlock';
const RESEARCH = 'Research {node} to unlock';
const START = 'Research {node} to take it as a starting pick';

/** What unlocks each gated card, as a template. */
export const UNLOCK_TEXT: Readonly<Record<GatedCard, string>> = {
  'hollow-points': BOSS,
  'field-repairs': BOSS,
  'suppressing-fire': MODE,
  cauterise: MODE,
  momentum: MODE,
  'gas-masks': MODE,
  'breaching-rounds': MODE,
  'adrenaline-rush': MODE,
  'wall-machine-gun': RESEARCH,
  'shock-net': RESEARCH,
  'tar-moat': RESEARCH,
  'incendiary-rounds': START,
  'shock-rounds': START,
  'toxin-rounds': START,
  'frag-grenades': START,
  flashbang: START,
  molotov: START,
  'toxin-canister': START,
};

/**
 * A mode card whose mode is itself still locked, in the order to do it: open the mode, then the Horde.
 * {gate} is the Horde that opens the mode, {before} the mode it is beaten on.
 */
const MODE_SHUT =
  'Unlock {mode} (beat Horde {gate} on {before}), then beat Horde {horde} on {mode}';

/** The Unlock block's status line (ID-348). */
export const UNLOCK_HEAD = { unlocked: 'Unlocked', locked: 'Locked' } as const;

/**
 * How an unlocked card was unlocked, by its condition's kind; {horde}, {mode}, {node} as above. `free` is a card
 * with no condition (`unlock` null); an ammo card or throwable (`start`) is in every pool from the start too.
 */
const UNLOCKED_TEXT = {
  free: 'In every card pool from the start',
  boss: 'Unlocked by beating Horde {horde}',
  mode: 'Unlocked by beating Horde {horde} on {mode}',
  research: 'Unlocked by researching {node}',
  start: 'In every card pool from the start',
} as const;

/** The category names the index shows (the offer card's "Rare behaviour" kind uses the same words). */
export const CARD_CATEGORY_NAME: Readonly<Record<CardCategory, string>> = {
  stat: 'Stat',
  behaviour: 'Behaviour',
  barrier: 'Barrier',
  power: 'Power',
};

/** The heading's count: "Cards · 41/52 unlocked". */
export const cardIndexHeading = (unlocked: number, total: number): string =>
  `Cards · ${unlocked}/${total} unlocked`;

/** The filter row's labels. */
export const CARD_FILTER_NAME = { all: 'All', unlocked: 'Unlocked', locked: 'Locked' } as const;

/** What the list says when a filter leaves nothing. */
export const CARD_INDEX_EMPTY = {
  unlocked: 'No cards unlocked yet.',
  locked: 'Every card is unlocked.',
} as const;

/** The unlock condition of a gated card in words, from the real horde, mode and node (no closing full stop). */
export function unlockLine(row: CardRow): string {
  if (row.unlock === null) return '';
  const u = row.unlock;
  const words: Record<string, string> = {
    horde: u.kind === 'boss' || u.kind === 'mode' ? String(u.horde) : '',
    mode: u.kind === 'mode' ? MODE_NAME[u.mode] : '',
    node: u.kind === 'research' || u.kind === 'start' ? TECH_NAME[u.node] : '',
  };
  if (u.kind === 'mode' && !u.modeOpen) {
    const before = modeBefore(u.mode);
    words.gate = String(MODE_UNLOCK_HORDE);
    words.before = before === null ? '' : MODE_NAME[before];
  }
  const template = u.kind === 'mode' && !u.modeOpen ? MODE_SHUT : UNLOCK_TEXT[row.card];
  return template.replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? '');
}

/** How an unlocked card was unlocked, from the real horde, mode and node (no closing full stop). */
export function unlockedLine(row: CardRow): string {
  const u = row.unlock;
  if (u === null) return UNLOCKED_TEXT.free;
  const words: Record<string, string> = {
    horde: u.kind === 'boss' || u.kind === 'mode' ? String(u.horde) : '',
    mode: u.kind === 'mode' ? MODE_NAME[u.mode] : '',
    node: u.kind === 'research' ? TECH_NAME[u.node] : '',
  };
  return UNLOCKED_TEXT[u.kind].replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? '');
}

/**
 * The muted second line of an unlocked ammo card or throwable whose node is not researched yet (it can be
 * taken in a fight already): how to start a fight with it. Null for every other card, and once researched.
 */
export function startLine(row: CardRow): string | null {
  if (row.unlock?.kind !== 'start' || row.unlock.researched) return null;
  return unlockLine(row);
}
