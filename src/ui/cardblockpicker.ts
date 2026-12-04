// Card Block's picker (ID-334): the Research window's Logistics tab swaps its chart for this while
// the player chooses which upgrade cards a fight never offers. A heading with the count and Done, the
// rule lines, and a grid of toggle chips (the card's picture and name; `aria-pressed` is blocked). The
// order never changes as chips are toggled. The grid scrolls inside the picker when it is taller than
// the window, so the heading and Done stay in view. The rules are core's (core/cardblock.ts); this is
// the view. Text reaches the page only through textContent.
import { UPGRADES } from '../core/cards.ts';
import type { BlockChoice } from '../core/hordeonly.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { el } from './hudbase.ts';
import { ART_URLS, CARD_ICON } from './sprites.ts';
import { CARD_NAME } from './text/index.ts';

/** The rule line, shown while blocks can be changed. */
export const BLOCK_RULE_MAIN =
  'Blocked cards are never offered. Changes count from the next horde.';
export const BLOCK_RULE_JOIN = 'Survivors joining can’t be blocked.';
export const BLOCK_RULE = `${BLOCK_RULE_MAIN} ${BLOCK_RULE_JOIN}`;
/** Shown while a repeatable card (one with no levels) is blocked: they are what keeps an offer from running dry. */
export const BLOCK_REPEAT_WARN = 'With repeatable cards blocked, late picks can come up empty.';
/** Shown while a card the squad starts with (ID-284) is blocked: only its later levels are kept out. */
export const BLOCK_START_NOTE = 'A card you start with stays at Lv 1.';
/** In a fight, in place of the rule line. */
export const BLOCK_FIGHT_NOTE =
  'Change blocked cards between hordes, on the start or result screen.';
/** A blocked card that the next fight's pool does not hold (a Hell card while playing Normal, a boss card or a Tier 4 card still locked). */
export const BLOCK_NOT_NEXT = 'not in the next fight';

/** The picker's heading: "Blocked cards · 2/6" (the count over the owned tier's cap, ID-345). */
export const blockHeading = (n: number, cap: number): string => `Blocked cards · ${n}/${cap}`;

export interface BlockPickerInput {
  rows: readonly BlockChoice[];
  /** How many cards can be blocked: the highest Card Block tier owned. */
  cap: number;
  /** In a fight: every chip is `aria-disabled` and the fight note replaces the rule line. */
  locked: boolean;
  /** A card the squad starts with is blocked. */
  starting: boolean;
  onToggle(card: UpgradeId): void;
  onDone(): void;
}

function chip(
  doc: Document,
  row: BlockChoice,
  locked: boolean,
  on: (c: UpgradeId) => void,
): HTMLElement {
  const b = el('button', 'research-block-chip');
  b.type = 'button';
  b.dataset.card = row.card;
  b.setAttribute('aria-pressed', String(row.blocked));
  if (locked) b.setAttribute('aria-disabled', 'true');
  const art = el('span', 'research-block-art');
  art.dataset.art = CARD_ICON[row.card];
  art.setAttribute('aria-hidden', 'true');
  const img = doc.createElement('img');
  img.className = 'research-art-img';
  img.alt = '';
  img.decoding = 'sync';
  img.draggable = false;
  img.src = ART_URLS[CARD_ICON[row.card]]!;
  art.append(img, el('span', 'research-block-ring'));
  const words = el('span', 'research-block-words');
  words.append(el('span', 'research-block-name', CARD_NAME[row.card]));
  if (!row.inPool) words.append(el('span', 'research-block-note', BLOCK_NOT_NEXT));
  b.append(art, words);
  b.addEventListener('click', () => on(row.card));
  return b;
}

/** The picker for `input`, built fresh on every draw. */
export function blockPicker(doc: Document, input: BlockPickerInput): HTMLElement {
  const blocked = input.rows.filter((r) => r.blocked);
  const root = el('div', 'research-block');
  const done = el('button', 'hud-button btn-primary research-block-done', 'Done');
  done.type = 'button';
  done.addEventListener('click', input.onDone);
  const head = el('div', 'research-block-top');
  head.append(el('h3', 'research-block-head', blockHeading(blocked.length, input.cap)), done);
  // The standing rule is two spans: the phone shell drops the first (its words are the heading's and the
  // chip's own), keeping the joiners line.
  const rules = el('p', 'research-block-rules');
  if (input.locked) rules.append(BLOCK_FIGHT_NOTE);
  else
    rules.append(
      el('span', 'research-block-rule-main', `${BLOCK_RULE_MAIN} `),
      el('span', 'research-block-rule-join', BLOCK_RULE_JOIN),
    );
  const warns = [
    ...(blocked.some((r) => UPGRADES[r.card].levels === null) ? [BLOCK_REPEAT_WARN] : []),
    ...(input.starting ? [BLOCK_START_NOTE] : []),
  ];
  const grid = el('div', 'research-block-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Blocked cards');
  grid.append(...input.rows.map((r) => chip(doc, r, input.locked, input.onToggle)));
  // The conditional warnings take a line of their own, in the full text colour (on a phone they run on
  // after the rule line, so the two take two lines in all).
  const notes = el('div', 'research-block-notes');
  notes.append(rules);
  if (warns.length > 0) notes.append(el('p', 'research-block-warn', warns.join(' ')));
  root.append(head, notes, grid);
  return root;
}
