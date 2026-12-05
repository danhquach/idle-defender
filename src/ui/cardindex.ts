// The Cards index (ID-346; list and detail since ID-348): the Menu's read-only list of every upgrade card the
// game can offer. The left side lists the cards as same-size tiles, each its rarity's colour, icon (ID-349) and name
// (a locked one dashed and greyed with a padlock); the picked card's details show on the right: picture, name,
// rarity and category, a Description block (its effect at every level) and an Unlock block (whether it is
// unlocked and how). A heading with the count and a Back button and the All / Unlocked / Locked filter stay
// in view; the list and the detail scroll on their own. The rows and the rules are core's
// (core/cardindex.ts); the words are ui/text/unlocks.ts. It lives inside the Menu's dialog, so the Menu's
// pause covers it. Text reaches the page only through textContent.
import { slotOf, UPGRADES } from '../core/cards.ts';
import { CARD_INDEX_CATEGORIES, cardIndex, type CardRow } from '../core/cardindex.ts';
import type { GameState } from '../core/game.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { capital, el } from './hudbase.ts';
import { ART_URLS, CARD_ICON } from './sprites.ts';
import {
  ADDON_TEXT,
  CARD_CATEGORY_NAME,
  CARD_FILTER_NAME,
  CARD_INDEX_EMPTY,
  CARD_NAME,
  cardIndexHeading,
  cardLine,
  startLine,
  UNLOCK_HEAD,
  unlockedLine,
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

/** A card's icon in a box of the given class. */
function icon(doc: Document, row: CardRow, cls: string): HTMLElement {
  const art = el('span', cls);
  art.dataset.art = CARD_ICON[row.card];
  const img = doc.createElement('img');
  img.className = 'card-index-img';
  img.alt = '';
  img.decoding = 'sync';
  img.draggable = false;
  img.src = ART_URLS[CARD_ICON[row.card]]!;
  art.append(img);
  return art;
}

/** A card's picture, grey with a padlock while locked. */
function picture(doc: Document, row: CardRow): HTMLElement {
  const art = icon(doc, row, 'card-index-art');
  if (!row.unlocked) art.append(lock());
  else art.setAttribute('aria-hidden', 'true');
  return art;
}

function lock(): HTMLElement {
  const l = el('span', 'card-index-lock');
  l.setAttribute('role', 'img');
  l.setAttribute('aria-label', 'Locked');
  return l;
}

/** A tile's small icon (decoration: the name is the label), greyed with a padlock on its corner while locked. */
function tileArt(doc: Document, row: CardRow): HTMLElement {
  const art = icon(doc, row, 'card-index-tile-art');
  if (!row.unlocked) art.append(lock());
  else art.setAttribute('aria-hidden', 'true');
  return art;
}

/** A list tile: its rarity's colour as its border, the card's icon and its name under it, every tile one
 *  size. The padlock rides on the
 *  icon, so a locked tile's name has the same room as an unlocked one's. */
function tile(doc: Document, row: CardRow): HTMLButtonElement {
  const b = el('button', 'card-index-card');
  b.type = 'button';
  b.dataset.card = row.card;
  b.dataset.state = row.unlocked ? 'unlocked' : 'locked';
  b.dataset.rarity = UPGRADES[row.card].rarity;
  b.append(tileArt(doc, row), el('span', 'card-index-name', CARD_NAME[row.card]));
  return b;
}

/** The picked card in full: picture, name and kind, then the Description and Unlock blocks. */
function detail(doc: Document, row: CardRow, game: GameState): HTMLElement[] {
  const u = UPGRADES[row.card];
  const head = el('div', 'card-index-detail-head');
  head.dataset.card = row.card;
  head.dataset.state = row.unlocked ? 'unlocked' : 'locked';
  head.dataset.rarity = u.rarity;
  const words = el('div', 'card-index-words');
  words.append(
    el('h4', 'card-index-detail-name', CARD_NAME[row.card]),
    el('span', 'card-index-kind', `${capital(u.rarity)} ${u.category}`),
  );
  head.append(picture(doc, row), words);

  const about = el('section', 'card-index-block card-index-about');
  about.append(el('h5', 'card-index-block-head', 'Description'));
  for (const line of effectLines(row, game)) {
    const effect = el('p', 'card-index-effect');
    if (line.level !== null) effect.append(el('span', 'card-index-lv', line.level), ' ');
    effect.append(line.text);
    about.append(effect);
  }
  // An ammo or throwable card also says what it does as the other card's add-on (ID-350).
  if (slotOf(row.card) !== null) {
    const add = el('p', 'card-index-effect card-index-addon');
    add.append(el('span', 'card-index-lv', 'Add-on:'), ' ', ADDON_TEXT[row.card] ?? '');
    about.append(add);
  }

  const unlock = el('section', 'card-index-block card-index-unlock-block');
  unlock.append(el('h5', 'card-index-block-head', 'Unlock'));
  const status = el('p', 'card-index-status', UNLOCK_HEAD[row.unlocked ? 'unlocked' : 'locked']);
  status.dataset.state = row.unlocked ? 'unlocked' : 'locked';
  unlock.append(status);
  if (row.unlocked) {
    unlock.append(el('p', 'card-index-how', unlockedLine(row)));
    const start = startLine(row);
    if (start !== null) unlock.append(el('p', 'card-index-start', start));
  } else unlock.append(el('p', 'card-index-unlock', unlockLine(row)));
  return [head, about, unlock];
}

export function createCardIndex(doc: Document, opts: CardIndexOptions): CardIndex {
  let opened = false;
  let filter: CardFilter = 'all';
  let drawn: GameState | null = null;
  /** The card whose details show; null until the first draw picks the first card shown. */
  let picked: UpgradeId | null = null;
  /** The card and camp the details were last built for. */
  let shownCard: UpgradeId | undefined;
  let shownGame: GameState | null = null;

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
  list.setAttribute('role', 'region');
  list.setAttribute('aria-label', 'Cards');
  // More cards below: the list's foot fades (overlay scrollbars show nothing until scrolled).
  const more = (): void => {
    list.dataset.more = String(list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  };
  list.addEventListener('scroll', more, { passive: true });
  const info = el('div', 'card-index-detail');
  info.tabIndex = 0;
  info.setAttribute('role', 'region');
  info.setAttribute('aria-label', 'Card details');
  info.setAttribute('aria-live', 'polite');
  const main = el('div', 'card-index-main');
  main.append(list, info);
  top.append(back, head, bar);
  root.append(top, main);

  function draw(reset: boolean): void {
    const game = opts.game();
    drawn = game;
    const rows = cardIndex(game);
    head.textContent = cardIndexHeading(rows.filter((r) => r.unlocked).length, rows.length);
    for (const [f, b] of buttons) b.setAttribute('aria-pressed', String(f === filter));
    const shown = rows.filter((r) => filter === 'all' || (filter === 'unlocked') === r.unlocked);
    // The picked card stays picked while the filter shows it; else the first card shown is.
    if (!shown.some((r) => r.card === picked)) picked = null;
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
      for (const r of ordered) {
        picked ??= r.card;
        const b = tile(doc, r);
        b.setAttribute('aria-pressed', String(r.card === picked));
        b.addEventListener('click', () => {
          picked = r.card;
          draw(false);
          list
            .querySelector<HTMLElement>(`[data-card="${r.card}"]`)
            ?.focus({ preventScroll: true });
        });
        const li = el('li', 'card-index-item');
        li.append(b);
        ul.append(li);
      }
      section.append(ul);
      list.append(section);
    }
    if (shown.length === 0 && filter !== 'all') {
      list.append(el('p', 'card-index-empty', CARD_INDEX_EMPTY[filter]));
    }
    list.scrollTop = reset ? 0 : keep;
    more();
    // The details are rebuilt only when the pick or the camp changed, so a filter click does not re-announce
    // them; a new pick starts at their top.
    const row = rows.find((r) => r.card === picked);
    if (row?.card !== shownCard || game !== shownGame) {
      info.replaceChildren(...(row ? detail(doc, row, game) : []));
      if (row?.card !== shownCard) info.scrollTop = 0;
      shownCard = row?.card;
      shownGame = game;
    }
    info.hidden = row === undefined;
    if (reset) info.scrollTop = 0;
  }

  return {
    el: root,
    isOpen: () => opened,
    open() {
      opened = true;
      filter = 'all';
      picked = null;
      shownCard = undefined;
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
