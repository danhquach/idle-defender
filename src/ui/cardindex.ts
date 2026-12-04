// The Cards index (ID-346): the Menu's read-only list of every upgrade card the game can offer, with
// the ones the save has unlocked in full (picture, name, category and rarity, effect at every level) and
// the rest greyed with a lock and what unlocks them. A heading with the count and a Back button, the
// All / Unlocked / Locked filter, and the list, which scrolls inside the panel so the heading, the filter
// and Back stay in view. The rows and the rules are core's (core/cardindex.ts); the words are
// ui/text/unlocks.ts. It lives inside the Menu's dialog, so the Menu's pause covers it. Text reaches the
// page only through textContent.
import { UPGRADES } from '../core/cards.ts';
import { CARD_INDEX_CATEGORIES, cardIndex, type CardRow } from '../core/cardindex.ts';
import type { GameState } from '../core/game.ts';
import { capital, el } from './hudbase.ts';
import { ART_URLS, CARD_ICON } from './sprites.ts';
import {
  CARD_CATEGORY_NAME,
  CARD_FILTER_NAME,
  CARD_INDEX_EMPTY,
  CARD_NAME,
  cardIndexHeading,
  cardLine,
  startLine,
  unlockLine,
} from './text/index.ts';

export type CardFilter = keyof typeof CARD_FILTER_NAME;
const FILTERS = Object.keys(CARD_FILTER_NAME) as CardFilter[];

export interface CardIndexOptions {
  /** The camp now. */
  game: () => GameState;
  /** Back was pressed: the Menu takes over. */
  onBack: () => void;
}

export interface CardIndex {
  readonly el: HTMLElement;
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** Redraws when the camp changed since the last draw. */
  refresh(): void;
}

/** A card's effect lines: one per level for a levelled card (level "Lv 1:", "Lv Max:" apart), else one. */
function effectLines(row: CardRow, game: GameState): { level: string | null; text: string }[] {
  const levels = UPGRADES[row.card].levels;
  const tech = game.tech ?? [];
  if (levels === null || levels === 1) return [{ level: null, text: cardLine(row.card, 1, tech) }];
  return Array.from({ length: levels }, (_, i) => ({
    level: `Lv ${i + 1 === levels ? 'Max' : i + 1}:`,
    text: cardLine(row.card, i + 1, tech),
  }));
}

function card(doc: Document, row: CardRow, game: GameState): HTMLElement {
  const li = el('li', 'card-index-card');
  li.dataset.card = row.card;
  li.dataset.state = row.unlocked ? 'unlocked' : 'locked';
  const art = el('span', 'card-index-art');
  art.dataset.art = CARD_ICON[row.card];
  const img = doc.createElement('img');
  img.className = 'card-index-img';
  img.alt = '';
  img.decoding = 'sync';
  img.draggable = false;
  img.src = ART_URLS[CARD_ICON[row.card]]!;
  art.append(img);
  if (!row.unlocked) {
    const lock = el('span', 'card-index-lock');
    lock.setAttribute('role', 'img');
    lock.setAttribute('aria-label', 'Locked');
    art.append(lock);
  } else art.setAttribute('aria-hidden', 'true');
  const words = el('div', 'card-index-words');
  words.append(el('span', 'card-index-name', CARD_NAME[row.card]));
  if (row.unlocked) {
    const u = UPGRADES[row.card];
    words.append(el('span', 'card-index-kind', `${capital(u.rarity)} ${u.category}`));
    for (const line of effectLines(row, game)) {
      const effect = el('span', 'card-index-effect');
      if (line.level !== null) effect.append(el('span', 'card-index-lv', line.level), ' ');
      effect.append(line.text);
      words.append(effect);
    }
    const start = startLine(row);
    if (start !== null) words.append(el('span', 'card-index-start', start));
  } else words.append(el('span', 'card-index-unlock', unlockLine(row)));
  li.append(art, words);
  return li;
}

export function createCardIndex(doc: Document, opts: CardIndexOptions): CardIndex {
  let opened = false;
  let filter: CardFilter = 'all';
  let drawn: GameState | null = null;

  const root = el('div', 'card-index');
  root.hidden = true;
  const back = el('button', 'hud-button card-index-back', 'Back');
  back.type = 'button';
  back.addEventListener('click', () => opts.onBack());
  const head = el('h3', 'card-index-head');
  const top = el('div', 'card-index-top');
  const bar = el('div', 'card-index-filter');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Show cards');
  const buttons = new Map<CardFilter, HTMLButtonElement>();
  for (const f of FILTERS) {
    const b = el('button', 'hud-button card-index-filter-button', CARD_FILTER_NAME[f]);
    b.type = 'button';
    b.dataset.filter = f;
    b.addEventListener('click', () => {
      filter = f;
      draw(true);
    });
    buttons.set(f, b);
    bar.append(b);
  }
  const list = el('div', 'card-index-list');
  list.tabIndex = 0;
  list.setAttribute('role', 'region');
  list.setAttribute('aria-label', 'Cards');
  top.append(back, head, bar);
  root.append(top, list);

  function draw(reset: boolean): void {
    const game = opts.game();
    drawn = game;
    const rows = cardIndex(game);
    head.textContent = cardIndexHeading(rows.filter((r) => r.unlocked).length, rows.length);
    for (const [f, b] of buttons) b.setAttribute('aria-pressed', String(f === filter));
    const shown = rows.filter((r) => filter === 'all' || (filter === 'unlocked') === r.unlocked);
    const keep = list.scrollTop;
    list.replaceChildren();
    for (const category of CARD_INDEX_CATEGORIES) {
      // Unlocked first within a group, each half in the core's fixed order.
      const group = shown.filter((r) => r.category === category);
      const ordered = [...group.filter((r) => r.unlocked), ...group.filter((r) => !r.unlocked)];
      if (ordered.length === 0) continue;
      const section = el('section', 'card-index-group');
      section.append(el('h4', 'card-index-cat', CARD_CATEGORY_NAME[category]));
      const ul = el('ul', 'card-index-cards');
      ul.append(...ordered.map((r) => card(doc, r, game)));
      section.append(ul);
      list.append(section);
    }
    if (shown.length === 0 && filter !== 'all') {
      list.append(el('p', 'card-index-empty', CARD_INDEX_EMPTY[filter]));
    }
    list.scrollTop = reset ? 0 : keep;
  }

  return {
    el: root,
    isOpen: () => opened,
    open() {
      opened = true;
      filter = 'all';
      root.hidden = false;
      draw(true);
      back.focus();
    },
    close() {
      opened = false;
      root.hidden = true;
    },
    refresh() {
      if (opened && opts.game() !== drawn) draw(false);
    },
  };
}
