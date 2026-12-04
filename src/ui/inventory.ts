// The Inventory (ID-079, redrawn as a grid in ID-092): a top-bar button beside the Menu
// ("Weapons") opens the camp window (ID-183, campwindow.ts) on everything the camp holds
// now. Its Weapons tab shows the squad's guns in a row (each survivor's) over the stash: one
// square slot per place up to its cap, each gun as its icon framed in its rarity's colour, strongest
// first, the empty places shown empty. Selecting a slot (click, tap, arrow keys) or
// hovering it shows its details beside the grid: name, rarity, each affix and dmg/s.
// Between hordes a stash gun's details hold its set's Combine (ID-091): three of one kind
// and rarity make one of the next rarity, after a confirm. Like the Menu, the field goes
// inert behind it and an open Inventory holds a fight. Between hordes guns move by drag
// and drop (ID-095): a stash gun onto a survivor equips it, a
// survivor's gun into the stash takes it off them, and a stash gun onto one of its set
// opens that set's Combine; a gun's details have buttons that do the same. With a survivor
// on the bench or out on a patrol (ID-242) a Stash / Bench strip sits under the squad row: the
// Bench tab lists them with their guns, a bench survivor's changes by a picker in the tab, a
// patrol's is view-only. Text reaches the page only through textContent.
import { type OwnedWeapon } from '../core/armoury.ts';
import { type GameState, type RosterDefender } from '../core/game.ts';
import { squadSpec, stashCap, handWorth, type GunChoice, type GunMove } from '../core/hordeonly.ts';
import { BEST_GUN_KEY, CAMP_KEYS, campKeyCap, el } from './hudbase.ts';
import { BEST_GUNS, BEST_GUNS_LEAD, BEST_GUNS_TAIL, bestGunsLine } from './hudsquad.ts';
import { createCampWindow, onScreen, shortLabel, type CampWindow } from './campwindow.ts';
import { isShortTouch, watchShortTouch } from './landscape.ts';
import { gunCompare, gunTiles, heldGunOf } from './gunpick.ts';
import type { Answer } from './confirm.ts';
import { railIcon } from './railicon.ts';
import { refusedText, type Refused } from './text/index.ts';
import {
  type InventoryView,
  type StashPick,
  DEFAULT_PICK,
  type InventoryItem,
  type PickKind,
  pickValue,
  canDrag,
  dropAction,
  STASH_FULL,
  type Drop,
  inventoryView,
  equipMessage,
  GUNS_WAIT,
  DRAG_NOTE_TOUCH,
  DRAG_NOTE,
  INVENTORY_NOTE,
  combineResult,
  levelled,
  item,
} from './invview.ts';
import {
  type BenchTab,
  benchItems,
  SELECT_HELD,
  tickable,
  SELECT_NOT_GUN,
  SELECT_LOCK_MS,
  type SelectUi,
  slotFace,
  selectPanel,
  detailsPanel,
  SALVAGE_LOCK_MS,
  UPGRADE_LOCK_MS,
  benchShown,
  SELECT_NOTE,
  inventoryGrid,
  TABS,
  setTabOn,
  button,
  list,
  scrollCue,
} from './invpanels.ts';

/** The camp as the Inventory reads it. */
type InventoryGame = Pick<GameState, 'armoury' | 'roster'> &
  Partial<
    Pick<
      GameState,
      'slots' | 'stock' | 'mode' | 'modes' | 'hordeNumber' | 'reserve' | 'map' | 'themes'
    >
  >;

export interface InventoryOptions {
  /**
   * The camp now, whether a fight is on and not held by Space (for the Close label), and
   * whether guns can be combined now (between hordes).
   */
  state: () => {
    game: InventoryGame;
    resumes: boolean;
    canCombine?: boolean;
    /** Whether slots can be bought now (ID-179, between hordes); false when omitted. */
    canBuy?: boolean;
    /** The mode's horde the next fight is, for the Squad Power line (ID-098); omitted for none. */
    horde?: number;
  };
  /**
   * Buys the next stash slots (ID-179), after the app's confirm: what to say once bought,
   * why not, or null when the player said no. Without it the button does nothing.
   */
  onBuyStash?: () => Answer | Promise<Answer>;
  /**
   * Raises the gun `uid`, held or in the stash, one upgrade step (ID-208), in a fight too: what
   * it said, or why not; without it the details have no Upgrade.
   */
  onUpgrade?: (uid: string) => { ok: true; text: string } | Refused;
  /**
   * Salvages the stash gun `uid` (ID-207), after the app's confirm for a Prototype or Relic,
   * in a fight too: what it said, or why not; null when the player said no. Without it the
   * details have no Salvage.
   */
  onSalvage?: (uid: string) => Answer | Promise<Answer>;
  /**
   * Salvages the stash guns `uids` together (ID-215), after the app's confirm when one is a
   * Prototype or Relic, in a fight too: what it said, or why not; null when the player said
   * no. Without it the stash has no Select.
   */
  onSalvageMany?: (uids: string[]) => Answer | Promise<Answer>;
  /**
   * Combine all (ID-316, Auto Combine), after the app's confirm: what it said, or why not; null
   * when the player said no. Without it the stash has no Combine all.
   */
  onCombineAll?: () => Answer | Promise<Answer>;
  /**
   * Upgrade squad (ID-317, Bulk Upgrade), after the app's confirm: what it said, or why not; null
   * when the player said no. Without it the squad has no Upgrade squad.
   */
  onUpgradeSquad?: () => Answer | Promise<Answer>;
  /**
   * Auto Salvage's setting changed (ID-318): `value` is the select's text, checked against the allow-list by
   * the app. What it said, or why not. Without it the stash has no setting.
   */
  onAutoSalvage?: (value: string) => { ok: true; text: string } | Refused;
  /** Combines the stash guns `uids` (ID-091); without it the details have no Combine. */
  onCombine?: (uids: string[]) => { ok: true; weapon: OwnedWeapon } | Refused;
  /**
   * Gives survivor `defenderId` gun `choice` (ID-095, between hordes), their gun going to
   * the stash; without it guns can't be dragged and the details have no Equip.
   */
  onEquip?: (defenderId: string, choice: GunChoice) => { ok: true } | Refused;
  /**
   * "Best gun for everyone" (between hordes): each survivor's new gun, or why not; without
   * it the header has no such button.
   */
  onBestGuns?: () => { ok: true; moves: GunMove[] } | Refused;
}

/** A mouse press becomes a drag once it moves this far (px). */
export const DRAG_SLOP = 6;
/** A touch held this still for this long starts a drag (ms); one that moves first scrolls. */
export const LONG_PRESS = 350;
/** How far a touch may wander before its long-press is a scroll instead (px). */
export const TOUCH_SLOP = 10;
/** A touch drop in the gap between slots goes to a slot this near the gun's centre (px). */
export const GAP_SNAP = 16;
/** A drag this near the grid's top or bottom edge scrolls it (px)... */
export const EDGE = 40;
/** ...by at most this much a tick (px, about 60 ticks a second). */
export const EDGE_SPEED = 12;

export interface Inventory {
  isOpen(): boolean;
  /**
   * Opens the Weapons tab; with `uid`, on that stash gun when it is there (ID-209). The keyboard
   * goes back to `from` on a close (the rail's button, on the phone shell).
   */
  open(uid?: string, from?: HTMLElement | null): void;
  /** The top-bar button that opens it. */
  readonly button: HTMLElement;
  close(): void;
  /** Re-reads the camp: call when it changes. */
  refresh(): void;
}

/**
 * The Inventory button, top-right left of the Menu, and the Weapons tab it opens in the camp
 * window `win` (ID-183; a window of its own when none is given).
 */
export function createInventory(
  root: HTMLElement,
  opts: InventoryOptions,
  win: CampWindow = createCampWindow(root),
): Inventory {
  const doc = root.ownerDocument;
  let opened = false;
  // The camp drawn last: a redraw only when it changes, so the grid keeps its scroll.
  let listed: InventoryGame | null = null;
  let listedBuy = false;
  let listedCombine = false;
  let listedHorde: number | null = null;
  let view: InventoryView | null = null;
  // The stash's sort and filters (ID-192): kept over every redraw, reset when it opens.
  let pick: StashPick = { ...DEFAULT_PICK };
  // The slot selected (its key), and the one under the pointer, whose details show first.
  let selected: string | null = null;
  let hovered: string | null = null;
  // The Combine confirm up, and the line after the last combine (ID-091).
  let confirming: readonly OwnedWeapon[] | null = null;
  let result: string | null = null;
  // The start of `result` that shows (ID-198): "Made: Lv 3 Prototype SMG".
  let made: string | null = null;
  // Select (ID-215): on while ticking guns for a bulk salvage, and the ticked slots' keys.
  let picking = false;
  const ticked = new Set<string>();
  // The Stash / Bench tab on show (ID-242), each tab's scroll, and the gun picker of the Bench
  // tab: the bench survivor it is for (and their name, to say when they leave), and the tile
  // being compared.
  let tab: BenchTab = 'stash';
  /** The icon key (ID-253): closed by default, kept across redraws and tabs, never saved. */
  let keyOpen = false;
  /** The phone shell's Filter button (ID-277): its two filters open under the tools row. */
  let filterOpen = false;
  const scrolls: Record<BenchTab, number> = { stash: 0, bench: 0 };
  let pickingFor: string | null = null;
  let pickingName = '';
  let pickedTile: string | null = null;

  const openButton = el('button', 'inv-button', 'Weapons');
  openButton.type = 'button';
  openButton.setAttribute('aria-haspopup', 'dialog');
  // Its key (ID-322): named in the title and to a screen reader, a cap on fine pointers.
  openButton.title = `Weapons (${CAMP_KEYS.weapons})`;
  openButton.setAttribute('aria-keyshortcuts', CAMP_KEYS.weapons);
  openButton.append(railIcon(doc, 'weapons'), campKeyCap(doc, CAMP_KEYS.weapons));
  openButton.addEventListener('click', () => api.open());
  root.append(openButton);

  // The Weapons tab of the camp window (ID-183): everything here sits in `pane`.
  const pane = el('div', 'inv-dialog');
  // "Best gun for everyone" (horde-only, between hordes), in the window's header: what it
  // did, or why not, on the status line; greyed in a fight, as the Roster's.
  const best = el('button', 'hud-button inv-best');
  shortLabel(best, BEST_GUNS_LEAD, BEST_GUNS_TAIL);
  best.type = 'button';
  best.title = `${BEST_GUNS} (${BEST_GUN_KEY})`;
  best.setAttribute('aria-keyshortcuts', BEST_GUN_KEY);
  const bestKey = el('kbd', 'menu-key', BEST_GUN_KEY);
  bestKey.setAttribute('aria-hidden', 'true');
  best.append(bestKey);
  best.addEventListener('click', () => {
    const r = opts.onBestGuns?.();
    if (r) say(r.ok ? bestGunsLine(r.moves) : refusedText(r), !r.ok);
  });
  const panel = el('div', 'inv-panel');
  const body = el('div', 'menu-body inv-body');
  // What the last move did, or why it was refused (ID-095): shown, and read out.
  const status = el('p', 'menu-note inv-status');
  status.setAttribute('role', 'status');
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  /** Shows `text` in the status line; `refused` marks it as a no. */
  const say = (text: string, refused = false): void => {
    clearTimeout(sayTimer);
    if (refused) status.dataset.tone = 'refused';
    else delete status.dataset.tone;
    if (text !== '' && status.textContent === text) {
      // The same line again (a second refusal): emptied, then refilled, so it is read again.
      status.textContent = '';
      sayTimer = setTimeout(() => (status.textContent = text), 50);
      return;
    }
    status.textContent = text;
  };
  const details = el('div', 'inv-details');
  // The phone shell (ID-277): the details are on demand. Open, they sit beside the squad and the
  // stash (862) or in the squad list's place (667); `panel.dataset.details` says so for the CSS.
  let detailsOpen = false;
  const phone = (): boolean => isShortTouch(window);
  const paneX = el('button', 'pane-x', '×');
  paneX.type = 'button';
  paneX.hidden = true;
  paneX.dataset.key = 'pane-close';
  paneX.setAttribute('aria-label', 'Close details');
  paneX.addEventListener('click', () => closeDetails());
  /** Writes `detailsOpen` to the panel and the close button. */
  function syncDetails(): void {
    const on = detailsOpen && phone();
    if (on) panel.dataset.details = 'open';
    else delete panel.dataset.details;
    paneX.hidden = !on;
  }
  /** Opens the details on the phone; a no-op elsewhere. */
  function openDetails(): void {
    if (!phone()) return;
    detailsOpen = true;
    syncDetails();
  }
  /**
   * The pane can hide the slot that has the keyboard (the squad list it replaces): the keyboard
   * goes to its close button, never to the page.
   */
  function keepFocus(): void {
    const b = slotOf(selected);
    if (detailsOpen && b && !onScreen(b)) paneX.focus({ preventScroll: true });
  }
  /** Puts the pane away; the keyboard goes back to the slot (or Select) it came from. */
  function closeDetails(): void {
    detailsOpen = false;
    syncDetails();
    // The pane held the Select panel: leaving it ends Select.
    if (picking) {
      setPicking(false);
      body.querySelector<HTMLElement>('.inv-select')?.focus({ preventScroll: true });
      return;
    }
    slotOf(selected)?.focus({ preventScroll: true });
  }
  let unwatch: (() => void) | null = null;
  details.setAttribute('role', 'region');
  // No live region: the focused slot's label already says what it is; the Combine
  // result line is its own status.
  details.setAttribute('aria-label', 'Details');
  panel.append(body, details, paneX);
  pane.append(panel);

  /** The boxes the phone shell scrolls on their own (squad, stash, bench); the body off the shell. */
  // The stash's own list is what scrolls in its section (the head and tools stay), the others scroll whole.
  const scrollers = (): HTMLElement[] =>
    [...body.children].flatMap((c) => {
      if (!(c instanceof HTMLElement) || !c.classList.contains('inv-scroll')) return [];
      return c.classList.contains('inv-stash-zone')
        ? [c.querySelector<HTMLElement>('.inv-stash, .inv-no-match')].filter(
            (n): n is HTMLElement => n !== null,
          )
        : [c];
    });
  const zoneOf = (s: HTMLElement): string =>
    s.closest('.inv-squad-zone')
      ? 'squad'
      : (s.closest<HTMLElement>('[data-panel]')?.dataset.panel ?? 'stash');
  /** What scrolls the tab `t`: its own box on the phone shell, else the body. */
  const scrollOf = (t: BenchTab): HTMLElement =>
    (phone() ? scrollers().find((s) => zoneOf(s) === t) : null) ?? body;

  // The hidden tab's slots are out of reach: no arrow, focus or drop goes to them.
  const slots = (): HTMLButtonElement[] =>
    [...body.querySelectorAll<HTMLButtonElement>('.inv-slot[data-key]')].filter(
      (b) => !b.closest('[hidden]'),
    );
  const slotOf = (key: string | null): HTMLButtonElement | undefined =>
    slots().find((b) => b.dataset.key === key);
  const items = (): InventoryItem[] =>
    view
      ? [...view.squad.map((s) => s.gun), ...(tab === 'bench' ? benchItems(view) : view.shown)]
      : [];

  // The grid: one Tab stop; arrows, Home and End move through every slot.
  body.addEventListener('keydown', (e) => {
    const all = slots().filter(onScreen);
    const i = all.indexOf(doc.activeElement as HTMLButtonElement);
    if (i < 0) return;
    let next: number;
    if (e.key === 'ArrowRight') next = Math.min(all.length - 1, i + 1);
    else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = all.length - 1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      next = vertical(all, i, e.key === 'ArrowDown');
    else return;
    e.preventDefault();
    const to = all[next];
    if (!to) return;
    openDetails();
    select(to.dataset.key!, true);
    keepFocus();
  });

  /** The slot above or below `all[i]`: nearest across in the next row up or down. */
  function vertical(all: HTMLButtonElement[], i: number, down: boolean): number {
    const from = all[i]!.getBoundingClientRect();
    let best = i;
    let bestRow = Infinity;
    let bestX = Infinity;
    all.forEach((b, j) => {
      const r = b.getBoundingClientRect();
      const dy = down ? r.top - from.top : from.top - r.top;
      if (dy <= 1) return;
      const dx = Math.abs(r.left - from.left);
      if (dy < bestRow - 1 || (Math.abs(dy - bestRow) <= 1 && dx < bestX)) {
        best = j;
        bestRow = dy;
        bestX = dx;
      }
    });
    return best;
  }

  body.addEventListener('click', async (e) => {
    // The click a drag's release makes is no selection (a key's click has no detail).
    if (swallowClick && e.detail !== 0) {
      swallowClick = false;
      return;
    }
    const buy =
      e.target instanceof Element ? e.target.closest<HTMLElement>('.inv-buy[data-buy]') : null;
    if (buy) {
      const r = await opts.onBuyStash?.();
      if (!r) return;
      const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
      draw(game, canCombine, horde, canBuy);
      say(r.ok ? r.text : refusedText(r), !r.ok);
      (body.querySelector<HTMLElement>('.inv-buy') ?? slotOf(selected))?.focus();
      return;
    }
    const all =
      e.target instanceof Element
        ? e.target.closest<HTMLButtonElement>('.inv-combine-all[data-combine-all]')
        : null;
    if (all) {
      if (all.disabled) return;
      const r = await opts.onCombineAll?.();
      if (!r) return;
      redraw();
      say(r.ok ? r.text : refusedText(r), !r.ok);
      (
        body.querySelector<HTMLElement>('.inv-combine-all:not(:disabled)') ?? slotOf(selected)
      )?.focus({
        preventScroll: true,
      });
      return;
    }
    const bulk =
      e.target instanceof Element
        ? e.target.closest<HTMLButtonElement>('.inv-upgrade-squad[data-upgrade-squad]')
        : null;
    if (bulk) {
      if (bulk.disabled) return;
      const r = await opts.onUpgradeSquad?.();
      if (!r) return;
      redraw();
      say(r.ok ? r.text : refusedText(r), !r.ok);
      (
        body.querySelector<HTMLElement>('.inv-upgrade-squad:not(:disabled)') ?? slotOf(selected)
      )?.focus({
        preventScroll: true,
      });
      return;
    }
    if (e.target instanceof Element && e.target.closest('.inv-filter-toggle')) {
      filterOpen = !filterOpen;
      redraw();
      body.querySelector<HTMLElement>('.inv-filter-toggle')?.focus({ preventScroll: true });
      return;
    }
    if (e.target instanceof Element && e.target.closest('.inv-select')) {
      setPicking(!picking);
      body.querySelector<HTMLElement>('.inv-select')?.focus({ preventScroll: true });
      return;
    }
    if (e.target instanceof Element && e.target.closest('.inv-show-all')) {
      pick = { ...pick, type: 'all', rarity: 'all' };
      redraw();
      body.querySelector<HTMLElement>('select[data-pick="type"]')?.focus();
      return;
    }
    const b =
      e.target instanceof Element ? e.target.closest<HTMLElement>('.inv-slot[data-key]') : null;
    if (b && picking) tick(b.dataset.key!);
    else if (b) {
      // On the phone the gun shown is tapped again to put its details away.
      if (phone() && detailsOpen && b.dataset.key === selected) {
        closeDetails();
        return;
      }
      openDetails();
      select(b.dataset.key!, true);
      keepFocus();
    }
  });

  /** Select on or off (ID-215): either way nothing is ticked, and no confirm stays up. */
  function setPicking(on: boolean): void {
    picking = on;
    ticked.clear();
    confirming = null;
    result = null;
    made = null;
    hovered = null;
    say('');
    redraw();
    // The Select panel (the count and the quick picks) is the details: on with Select, off with it.
    detailsOpen = picking && phone();
    syncDetails();
  }

  /** Ticks or unticks slot `key` (ID-215); a gun in hand or a non-gun says why not. */
  function tick(key: string): void {
    if (!view) return;
    selected = key;
    if (key.startsWith('squad:')) say(SELECT_HELD, true);
    else if (!tickable(view).some((it) => it.key === key)) say(SELECT_NOT_GUN, true);
    else {
      if (!ticked.delete(key)) ticked.add(key);
      say('');
    }
    markSelected();
    drawDetails();
    slotOf(key)?.focus({ preventScroll: true });
  }

  let selectLockUntil = 0;

  /** Salvages the ticked guns (ID-215), in the grid's order; a double tap salvages once. */
  async function salvageTicked(): Promise<void> {
    if (!view || Date.now() < selectLockUntil) return;
    const uids = tickable(view)
      .filter((it) => ticked.has(it.key))
      .map((it) => it.owned!.uid);
    if (uids.length === 0) return;
    selectLockUntil = Number.POSITIVE_INFINITY;
    let r: Answer;
    try {
      r = (await opts.onSalvageMany?.(uids)) ?? null;
    } finally {
      selectLockUntil = Date.now() + SELECT_LOCK_MS;
    }
    if (!r) return;
    if (r.ok) ticked.clear();
    redraw();
    say(r.ok ? r.text : refusedText(r), !r.ok);
    (
      details.querySelector<HTMLButtonElement>('.inv-select-pick:not(:disabled)') ??
      slotOf(selected)
    )?.focus({ preventScroll: true });
  }

  const selectUi: SelectUi = {
    pick(rarity) {
      if (!view) return;
      const of = tickable(view).filter((it) => it.rarity === rarity);
      const all = of.every((it) => ticked.has(it.key));
      for (const it of of) {
        if (all) ticked.delete(it.key);
        else ticked.add(it.key);
      }
      say('');
      markSelected();
      drawDetails();
      details
        .querySelector<HTMLElement>(`.inv-select-pick[data-rarity="${rarity}"]`)
        ?.focus({ preventScroll: true });
    },
    clear() {
      ticked.clear();
      say('');
      markSelected();
      drawDetails();
      slotOf(selected)?.focus({ preventScroll: true });
    },
    run: () => void salvageTicked(),
  };
  // A sort or filter picked: only a known value counts, the select's value being page data.
  body.addEventListener('change', (e) => {
    const t = e.target;
    // Auto Salvage (ID-318): the app checks the value; the select is redrawn from the saved game.
    if (t instanceof HTMLSelectElement && t.matches('select[data-auto-salvage]')) {
      const r = opts.onAutoSalvage?.(t.value);
      redraw();
      if (r) say(r.ok ? r.text : refusedText(r), !r.ok);
      body.querySelector<HTMLElement>('select[data-auto-salvage]')?.focus({ preventScroll: true });
      return;
    }
    if (!(t instanceof Element) || !t.matches('select[data-pick]')) return;
    const kind = (t as HTMLSelectElement).dataset.pick as PickKind;
    if (kind !== 'sort' && kind !== 'type' && kind !== 'rarity') return;
    pick = { ...pick, [kind]: pickValue(kind, (t as HTMLSelectElement).value) };
    redraw();
    // The selects are redrawn with the body: focus goes to the new one.
    body.querySelector<HTMLElement>(`select[data-pick="${kind}"]`)?.focus();
  });
  /** Draws the stash again from the camp now (a new sort or filter). */
  function redraw(): void {
    const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
    draw(game, canCombine, horde, canBuy);
  }
  // Hover is a mouse's only. A tap on a touch screen sends compatibility mouseover and
  // mouseleave events too; a redraw on those makes iOS Safari treat the tap as a hover and
  // drop its click (the slot is not selected, the Combine button under the finger is
  // replaced), so touch and pen pointers are ignored here.
  body.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b =
      e.target instanceof Element ? e.target.closest<HTMLElement>('.inv-slot[data-key]') : null;
    const key = b?.dataset.key ?? null;
    // A confirm stays up while the pointer wanders over the grid; a drag keeps its gun's.
    if (picking || key === hovered || confirming || press?.ghost) return;
    hovered = key;
    drawDetails();
  });
  body.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || hovered === null || press?.ghost) return;
    hovered = null;
    drawDetails();
  });

  // Drag and drop (ID-095), between hordes: a press on a slot that can be picked up
  // becomes a drag once a mouse moves DRAG_SLOP, or a touch is held LONG_PRESS still (a
  // touch that moves first scrolls the grid). `ghost` is the gun under the pointer.
  let press: {
    key: string;
    id: number;
    x: number;
    y: number;
    touch: boolean;
    timer: ReturnType<typeof setTimeout> | undefined;
    ghost: HTMLElement | null;
    scroller?: ReturnType<typeof setInterval>;
  } | null = null;
  let swallowClick = false;

  body.addEventListener('pointerdown', (e) => {
    swallowClick = false;
    // A press whose release never came (the window lost it): dropped, not a dead end. A
    // second finger or a palm (not primary) leaves a drag under way alone.
    if (e.isPrimary) stopDrag();
    if (!view || picking || !opts.onEquip || !listedCombine) return;
    if (e.button !== 0 || !e.isPrimary) return;
    const b =
      e.target instanceof Element ? e.target.closest<HTMLElement>('.inv-slot[data-key]') : null;
    const key = b?.dataset.key;
    if (!key || !canDrag(view, key)) return;
    const touch = e.pointerType === 'touch';
    press = {
      key,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch,
      timer: undefined,
      ghost: null,
    };
    if (touch) press.timer = setTimeout(() => press && lift(press.x, press.y), LONG_PRESS);
    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
    doc.addEventListener('pointercancel', onCancel);
    doc.defaultView?.addEventListener('blur', stopDrag);
  });
  // A long-press on a phone opens no menu over a slot.
  body.addEventListener('contextmenu', (e) => {
    if (press) e.preventDefault();
  });
  // While a touch drags, the page does not scroll under it. Listened for on the grid from
  // the start, not added once a touch is down: iOS Safari decides when a touch starts
  // whether its moves can be held back, and a pan it starts anyway cancels the drag
  // (#272). A touch's moves all go to the element it started on, inside the grid.
  body.addEventListener(
    'touchmove',
    (e) => {
      if (press?.ghost && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  // iOS can end a touch with touchcancel alone (a system gesture, an alert): the drag ends.
  body.addEventListener('touchcancel', () => {
    if (press?.touch) stopDrag();
  });

  function onMove(e: PointerEvent): void {
    if (!press || e.pointerId !== press.id) return;
    // A mouse moving with no button down: its release was lost (outside the window).
    if (!press.touch && e.buttons === 0) {
      stopDrag();
      return;
    }
    if (!press.ghost) {
      const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
      if (press.touch) {
        // Moved before the long-press: a scroll, not a drag.
        if (moved > TOUCH_SLOP) stopDrag();
        return;
      }
      if (moved < DRAG_SLOP) return;
      lift(e.clientX, e.clientY);
    }
    e.preventDefault();
    follow(e.clientX, e.clientY);
  }

  /** A cancel of the drag's own pointer ends it; another finger's does not. */
  function onCancel(e: PointerEvent): void {
    if (press && e.pointerId === press.id) stopDrag();
  }

  function onUp(e: PointerEvent): void {
    if (!press || e.pointerId !== press.id) return;
    const from = press.ghost ? press.key : null;
    // Read before the gun is put away: on touch it is the gun, not the finger, that aims.
    const to = from === null ? null : dropTarget(e.clientX, e.clientY);
    stopDrag();
    if (from === null || !view) return;
    swallowClick = true;
    act(dropAction(view, from, to), from, to);
  }

  /** The press becomes a drag: its gun follows the pointer and the drop places light up. */
  function lift(x: number, y: number): void {
    if (!press || !view) return;
    const it = items().find((i) => i.key === press!.key);
    if (!it) return;
    select(press.key, false);
    // The squad list is the drop place: a pane standing in its place goes while a gun is carried.
    if (detailsOpen) {
      detailsOpen = false;
      syncDetails();
    }
    const ghost = el('div', 'inv-slot inv-ghost');
    ghost.dataset.rarity = it.rarity;
    // On touch it rides above the finger, so the finger hides neither it nor the target.
    if (press.touch) {
      ghost.dataset.touch = 'true';
      doc.defaultView?.navigator.vibrate?.(10);
    }
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(...slotFace(it));
    win.scrim.append(ghost);
    press.ghost = ghost;
    pane.classList.add('inv-dragging');
    for (const b of slots()) {
      const key = b.dataset.key!;
      if (key === press.key) b.dataset.dragFrom = 'true';
      else b.dataset.drop = droppable(dropAction(view, press.key, key)) ? 'ok' : 'no';
    }
    const zone = body.querySelector<HTMLElement>('.inv-stash-zone');
    const d = dropAction(view, press.key, 'stash');
    if (zone && d.kind !== 'none') zone.dataset.drop = droppable(d) ? 'ok' : 'no';
    // Held back only by the stash being full (a survivor's gun): said at once.
    const full = view.free === 0 && press.key.startsWith('squad:');
    say(full ? STASH_FULL : '', full);
    press.scroller = setInterval(edgeScroll, 16);
    follow(x, y);
  }

  const droppable = (d: Drop): boolean =>
    d.kind === 'equip' || (d.kind === 'combine' && !!opts.onCombine);

  /**
   * Near the grid's top or bottom edge a drag scrolls it, faster the closer it gets, so a
   * slot scrolled out of sight (on a phone, the squad row or the stash's last rows) is in
   * reach. Runs on a timer, so a pointer held still at the edge keeps scrolling.
   */
  function edgeScroll(): void {
    if (!press?.ghost) return;
    // The phone shell scrolls the squad and the stash apart: the box under the pointer is the one.
    const { x, y } = press;
    const own = phone()
      ? scrollers().find((s) => {
          const b = s.getBoundingClientRect();
          return b.height > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
        })
      : undefined;
    const box = own ?? body;
    const r = box.getBoundingClientRect();
    if (r.height === 0) return;
    const into =
      press.y < r.top + EDGE ? press.y - r.top - EDGE : Math.max(0, press.y - r.bottom + EDGE);
    if (into === 0) return;
    const step = Math.sign(into) * Math.min(EDGE_SPEED, Math.max(2, Math.abs(into) / 3));
    const was = box.scrollTop;
    box.scrollTop = was + step;
    if (box.scrollTop !== was) follow(press.x, press.y);
  }

  /** Moves the gun to the pointer, and marks the place under it. */
  function follow(x: number, y: number): void {
    if (!press?.ghost) return;
    // Where the pointer is now, for the edge scroll.
    press.x = x;
    press.y = y;
    const to = dropTarget(x, y);
    for (const n of pane.querySelectorAll<HTMLElement>('[data-over]')) delete n.dataset.over;
    const over =
      to === 'stash'
        ? body.querySelector<HTMLElement>('.inv-stash-zone')
        : to === null
          ? null
          : (slotOf(to) ?? null);
    if (over) over.dataset.over = 'true';
  }

  /**
   * Puts the dragged gun at the pointer (x, y) and gives the drop place it aims at. A
   * mouse aims with the pointer; on touch the gun rides above the finger, so the place
   * under the gun's centre is the one meant, and a gun let go over the gap between
   * slots goes to the nearest slot.
   */
  function dropTarget(x: number, y: number): string | null {
    if (!press?.ghost) return null;
    press.ghost.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (!press.touch) return targetAt(x, y, false);
    const r = press.ghost.getBoundingClientRect();
    // No layout (a hidden page, or jsdom in the tests): the finger, as a mouse.
    if (r.height === 0) return targetAt(x, y, true);
    return targetAt(r.left + r.width / 2, r.top + r.height / 2, true);
  }

  /**
   * The drop place at (x, y): a slot's key, `stash` (the stash section) or null. With
   * `snap`, a point in the grid's gaps finds a slot within GAP_SNAP of it: in the stash
   * section only a stash slot (else the stash itself), outside it only a squad slot, and
   * never the gun being dragged.
   */
  function targetAt(x: number, y: number, snap: boolean): string | null {
    const at = doc.elementFromPoint?.(x, y);
    if (!at || !body.contains(at)) return null;
    const b = at.closest<HTMLElement>('.inv-slot[data-key]');
    if (b) return b.dataset.key!;
    const inStash = !!at.closest('.inv-stash-zone');
    if (snap) {
      let best: string | null = null;
      let bestD = GAP_SNAP;
      for (const s of slots()) {
        const key = s.dataset.key!;
        if (key === press?.key || key.startsWith('stash:') !== inStash) continue;
        const r = s.getBoundingClientRect();
        if (r.height === 0) continue;
        const d = Math.hypot(
          Math.max(r.left - x, 0, x - r.right),
          Math.max(r.top - y, 0, y - r.bottom),
        );
        if (d <= bestD) {
          best = key;
          bestD = d;
        }
      }
      if (best !== null) return best;
    }
    return inStash ? 'stash' : null;
  }

  /** Ends a press or drag with nothing moved: the gun is back where it was. */
  function stopDrag(): void {
    if (!press) return;
    clearTimeout(press.timer);
    clearInterval(press.scroller);
    press.ghost?.remove();
    press = null;
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onCancel);
    doc.defaultView?.removeEventListener('blur', stopDrag);
    pane.classList.remove('inv-dragging');
    for (const n of pane.querySelectorAll<HTMLElement>(
      '[data-drop], [data-drag-from], [data-over]',
    )) {
      delete n.dataset.drop;
      delete n.dataset.dragFrom;
      delete n.dataset.over;
    }
  }

  /** Does `d`, the drop of slot `from` on `to` (or its button), and says what it did. */
  function act(d: Drop, from: string, to: string | null): void {
    if (!view || d.kind === 'none') return;
    if (d.kind === 'refused') {
      say(d.reason, true);
      return;
    }
    if (d.kind === 'combine') {
      if (!opts.onCombine || to === null) return;
      say('');
      select(to, true);
      ask(d.uses);
      return;
    }
    if (!opts.onEquip) return;
    const before = view;
    const r = opts.onEquip(d.defender, d.choice);
    if (!r.ok) {
      say(refusedText(r), true);
      return;
    }
    // The gun is selected where it went: a survivor's back in the stash, else in their hands.
    const mine = before.squad.find((s) => s.gun.key === from);
    selected = mine?.uid ? `stash:${mine.uid}` : `squad:${d.defender}`;
    hovered = null;
    confirming = null;
    result = null;
    made = null;
    // onEquip's save has usually redrawn the grid already; drawn again for the new selection.
    const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
    // A gun the filters hide stays unselected: their own slot is where it came from.
    if (
      selected.startsWith('stash:') &&
      !inventoryView(game, horde, canBuy, pick).shown.some((it) => it.key === selected)
    ) {
      selected = `squad:${d.defender}`;
    }
    draw(game, canCombine, horde, canBuy);
    say(equipMessage(before, d));
    // The list stays where it was scrolled (ID-214), even for a gun put back further down.
    slotOf(selected)?.focus({ preventScroll: true });
  }

  /** Selects the slot `key`; `focus` moves the keyboard there too. */
  function select(key: string, focus: boolean): void {
    if (key !== selected) {
      confirming = null;
      result = null;
      made = null;
      // The last move's line is about another gun now.
      say('');
      // The picker is for one survivor: another slot closes it.
      if (pickingFor !== null) {
        pickingFor = null;
        pickedTile = null;
        drawPicker();
      }
    }
    selected = key;
    hovered = null;
    markSelected();
    drawDetails();
    if (focus) {
      const b = slotOf(key);
      b?.focus();
      b?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function markSelected(): void {
    for (const b of slots()) {
      const at = b.dataset.key === selected;
      // While Select is on, pressed means ticked (ID-215); the selected slot keeps the Tab stop.
      const on = picking ? ticked.has(b.dataset.key!) : at;
      b.setAttribute('aria-pressed', String(on));
      if (picking && on) b.dataset.ticked = 'true';
      else delete b.dataset.ticked;
      b.tabIndex = at ? 0 : -1;
    }
  }

  function drawDetails(): void {
    if (picking && view) {
      details.classList.add('inv-details-select');
      details.replaceChildren(...selectPanel(view, ticked, listed?.stock?.scrap, selectUi));
      detailKey = null;
      return;
    }
    details.classList.remove('inv-details-select');
    if (pickingFor !== null && view) {
      details.replaceChildren(...pickDetails());
      detailKey = null;
      return;
    }
    const all = items();
    const it = all.find((x) => x.key === (hovered ?? selected)) ?? null;
    const combine =
      opts.onCombine && view
        ? {
            rows: view.combine,
            ui: {
              canCombine: listedCombine,
              confirming: hovered ? null : confirming,
              result: hovered ? null : result,
              made: hovered ? null : made,
              ask,
              confirm,
              cancel,
            },
          }
        : undefined;
    // A bench survivor has Change gun and To stash instead of Equip on; one out on a patrol has
    // their gun with them, so nothing (ID-242).
    const seat = it && view ? view.bench.find((s) => s.gun.key === it.key) : undefined;
    const away = !!it && it.key.startsWith('patrol:');
    const canGear = !!opts.onEquip && !!view && listedCombine;
    const gear =
      canGear && !seat && !away
        ? {
            view: view!,
            move: (from: string, to: string) => act(dropAction(view!, from, to), from, to),
          }
        : undefined;
    const bench =
      canGear && seat
        ? {
            who: seat,
            ui: { change: startPicking, toStash: (id: string) => equipBench(id, 'pistol') },
          }
        : undefined;
    const upgrade = opts.onUpgrade && !away ? { run: upgradeGunNow } : undefined;
    const salvage = opts.onSalvage && !away ? { run: salvageGunNow } : undefined;
    details.replaceChildren(
      // Only stash guns combine: a bench or patrol gun's details leave Combine out, Salvage
      // already says to put it back in the stash first (ID-242).
      ...detailsPanel(it, away || seat ? undefined : combine, gear, upgrade, salvage, bench),
    );
    // A short window scrolls the details as one box: another gun's start at the top, while the
    // same gun redrawn (an upgrade) keeps its place.
    if (it?.key !== detailKey) details.scrollTop = 0;
    detailKey = it?.key ?? null;
  }

  let detailKey: string | null = null;

  let salvageLockUntil = 0;

  /**
   * Salvages stash gun `uid`: asks first when the app does, says what it did or why not, and
   * keeps focus on the grid. The gun leaves, so the next gun's Salvage lands under the same
   * pointer: a press locks the button for `SALVAGE_LOCK_MS` (again once answered), so a double
   * tap salvages one gun.
   */
  async function salvageGunNow(uid: string): Promise<void> {
    if (Date.now() < salvageLockUntil) return;
    salvageLockUntil = Number.POSITIVE_INFINITY;
    let r: Answer;
    try {
      r = (await opts.onSalvage?.(uid)) ?? null;
    } finally {
      salvageLockUntil = Date.now() + SALVAGE_LOCK_MS;
    }
    if (!r) return;
    const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
    draw(game, canCombine, horde, canBuy);
    say(r.ok ? r.text : refusedText(r), !r.ok);
    // On the gun that moved into its place, without scrolling the list (ID-214).
    slotOf(selected)?.focus({ preventScroll: true });
  }

  let upgradeLockUntil = 0;
  // The stash gun the next show selects (ID-209): set by `open(uid)`.
  let wanted: string | null = null;

  /** Raises gun `uid` one step; says what it did, or why not, and keeps focus on the button. */
  function upgradeGunNow(uid: string): void {
    // One step a press: a double tap (or a fast second click) lands on the next step's button.
    const at = Date.now();
    if (at < upgradeLockUntil) return;
    upgradeLockUntil = at + UPGRADE_LOCK_MS;
    const r = opts.onUpgrade?.(uid);
    if (!r) return;
    // A confirm over a gun that was just replaced is stale: drawing drops it.
    const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
    draw(game, canCombine, horde, canBuy);
    say(r.ok ? r.text : refusedText(r), !r.ok);
    (
      details.querySelector<HTMLButtonElement>('.inv-upgrade-button:not(:disabled)') ??
      slotOf(selected)
    )?.focus({ preventScroll: true });
  }

  /** Puts up the Combine confirm for `uses`. */
  function ask(uses: readonly OwnedWeapon[]): void {
    // Asked from a hovered gun's details: that gun becomes the selected one, so the
    // confirm stays up for it when the pointer moves on.
    if (hovered !== null) selected = hovered;
    hovered = null;
    markSelected();
    confirming = uses;
    result = null;
    made = null;
    drawDetails();
    details.querySelector<HTMLElement>('.inv-combine-no')?.focus();
  }

  /** Draws the grid for `game`; a confirm whose guns have left the stash is dropped. */
  function draw(
    game: InventoryGame,
    canCombine: boolean,
    horde: number | null,
    canBuy = false,
  ): void {
    // The slots are redrawn: a drag under way goes back.
    stopDrag();
    listed = game;
    listedCombine = canCombine;
    listedHorde = horde;
    listedBuy = canBuy;
    if (confirming && !(canCombine && confirming.every((w) => game.armoury.includes(w)))) {
      confirming = null;
    }
    // Focus in the grid or the details: both are redrawn, so it comes back to the slot.
    const hadFocus = body.contains(doc.activeElement) || details.contains(doc.activeElement);
    // A focused sort or filter select is redrawn too: focus returns to its twin.
    const pickFocus = (doc.activeElement as HTMLElement | null)?.closest?.('select[data-pick]');
    const focusedPick = body.contains(pickFocus ?? null)
      ? (pickFocus as HTMLElement).dataset.pick
      : undefined;
    // Likewise a focused tab (ID-242) or picker tile.
    const active = body.contains(doc.activeElement) ? (doc.activeElement as HTMLElement) : null;
    const focusedTab = active?.closest<HTMLElement>('.inv-tab')?.dataset.tab;
    // The icon key's toggle keeps the keyboard across a redraw, never passing through a slot.
    const focusedKey = !!active?.closest('.inv-key-toggle');
    const focusedTile = active?.closest<HTMLElement>('.inv-pick-tile')?.dataset.choice;
    // Where the selected gun stood in the stash as last drawn, so a gun that left (ID-214)
    // hands the selection to the one that moves into its place.
    const was = selected === null ? -1 : (view?.shown.findIndex((x) => x.key === selected) ?? -1);
    view = inventoryView(game, horde, canBuy, pick, canCombine);
    // The Bench tab goes with its last survivor (ID-242): back to the stash.
    if (tab === 'bench' && !benchShown(view)) tab = 'stash';
    // The picker is for a survivor on the bench, between hordes: dropped with a line when not.
    let dropped: string | null = null;
    if (pickingFor !== null) {
      const here = view.bench.some((s) => s.id === pickingFor);
      if (!here || !canCombine || !opts.onEquip || tab !== 'bench') {
        dropped = !here ? `${pickingName} is no longer on the bench.` : GUNS_WAIT;
        pickingFor = null;
        pickedTile = null;
      }
    }
    // Select (ID-215) ends with an empty stash; only guns the grid shows stay ticked.
    if (view.stash.length === 0 && picking) {
      picking = false;
      // The pane held the Select panel: it goes with Select.
      detailsOpen = false;
      syncDetails();
    }
    const can = new Set(tickable(view).map((it) => it.key));
    for (const k of [...ticked]) if (!picking || !can.has(k)) ticked.delete(k);
    // On a touch screen a plain drag scrolls: the note says to hold first.
    const touch = !!doc.defaultView?.matchMedia?.('(pointer: coarse)').matches;
    const note = picking
      ? SELECT_NOTE
      : opts.onEquip
        ? canCombine
          ? touch
            ? DRAG_NOTE_TOUCH
            : DRAG_NOTE
          : GUNS_WAIT
        : INVENTORY_NOTE;
    // The list keeps its scroll through the redraw (ID-214): a salvage, combine, upgrade or
    // equip never sends it back to the top.
    const top = body.scrollTop;
    const tops = new Map(scrollers().map((s) => [zoneOf(s), s.scrollTop]));
    // While ticking, no slot is marked ready to combine or picked up.
    body.replaceChildren(
      ...inventoryGrid(
        view,
        canCombine && !picking,
        note,
        !!opts.onEquip && !picking,
        opts.onSalvageMany ? picking : undefined,
        { tab, set: setTab },
        {
          open: keyOpen,
          // The phone shell shows no help line under the stash tools: its words are in the key.
          ...(phone() ? { note } : {}),
          set: (open) => {
            keyOpen = open;
            redraw();
            // A click doesn't focus a button everywhere (Safari): put the keyboard on it.
            body.querySelector<HTMLElement>('.inv-key-toggle')?.focus({ preventScroll: true });
          },
        },
        phone() ? { open: filterOpen } : undefined,
      ),
    );
    drawPicker();
    body.scrollTop = top;
    for (const s of scrollers()) s.scrollTop = tops.get(zoneOf(s)) ?? 0;
    const keys = items().map((x) => x.key);
    const left = selected !== null && !game.armoury.some((w) => `stash:${w.uid}` === selected);
    if (selected === null || !keys.includes(selected)) {
      // The selected gun is gone (filtered out or left): its confirm and lines go with it.
      if (selected !== null) {
        confirming = null;
        result = null;
        made = null;
        say('');
      }
      // A stash gun that left (salvaged, combined away): the gun now in its place, so the
      // list stays put. Else the strongest stash gun; with an empty stash, the first
      // survivor's gun.
      const next = left && was >= 0 ? view.shown[Math.min(was, view.shown.length - 1)] : undefined;
      // On the Bench tab, the first of its survivors (not the squad's).
      const first = tab === 'bench' ? benchItems(view)[0] : view.shown[0];
      selected = next?.key ?? first?.key ?? keys[0] ?? null;
    }
    if (hovered !== null && !keys.includes(hovered)) hovered = null;
    markSelected();
    drawDetails();
    if (dropped !== null) say(dropped, true);
    if (focusedPick) {
      body.querySelector<HTMLElement>(`select[data-pick="${focusedPick}"]`)?.focus();
    } else if (focusedTab) {
      body.querySelector<HTMLElement>(`.inv-tab[data-tab="${focusedTab}"]`)?.focus();
    } else if (focusedKey) {
      body.querySelector<HTMLElement>('.inv-key-toggle')?.focus({ preventScroll: true });
    } else if (focusedTile) {
      [...body.querySelectorAll<HTMLElement>('.inv-pick-tile')]
        .find((t) => t.dataset.choice === focusedTile)
        ?.focus({ preventScroll: true });
    } else if (hadFocus && !pane.contains(doc.activeElement)) {
      slotOf(selected)?.focus({ preventScroll: true });
    }
  }

  function confirm(): void {
    const uses = confirming;
    if (!uses || !opts.onCombine) return;
    confirming = null;
    say('');
    const r = opts.onCombine(uses.map((w) => w.uid));
    result = r.ok ? combineResult(r.weapon) : refusedText(r);
    made = r.ok ? `Made: ${levelled(item(r.weapon, '', ''))}` : null;
    // The new gun takes a used gun's place: select it, so its details say what was made.
    if (r.ok) {
      selected = `stash:${r.weapon.uid}`;
      // A rarity filter that hides what was made is lifted, so its details say what it is.
      if (pick.rarity !== 'all' && pick.rarity !== r.weapon.rarity)
        pick = { ...pick, rarity: 'all' };
    }
    const { game, canCombine = false, horde = null, canBuy = false } = opts.state();
    draw(game, canCombine, horde, canBuy);
    // Focus on the line saying what it made: a screen reader reads it.
    (details.querySelector<HTMLElement>('.inv-combine-result') ?? slotOf(selected))?.focus({
      preventScroll: true,
    });
  }

  function cancel(): void {
    if (!confirming) return;
    confirming = null;
    drawDetails();
    // Back to the set's own Combine button.
    (details.querySelector<HTMLElement>('.inv-combine-button') ?? slotOf(selected))?.focus({
      preventScroll: true,
    });
  }

  /** The survivor `id` of the camp now, bench or squad. */
  const defenderOf = (id: string): RosterDefender | undefined =>
    listed ? [...listed.roster, ...(listed.reserve ?? [])].find((d) => d.id === id) : undefined;

  /** Puts the Stash or Bench tab on show (ID-242); nothing is drawn again, only shown and hidden. */
  function setTab(next: BenchTab): void {
    if (!view || next === tab || (next === 'bench' && !benchShown(view))) return;
    // Select (ID-215) is the stash's: the Bench tab ends it.
    if (next === 'bench' && picking) setPicking(false);
    scrolls[tab] = scrollOf(tab).scrollTop;
    tab = next;
    pickingFor = null;
    pickedTile = null;
    confirming = null;
    result = null;
    made = null;
    hovered = null;
    say('');
    // The tab's own first slot is selected, so its details show; a squad slot stays.
    const first = next === 'bench' ? benchItems(view)[0] : view.shown[0];
    if (next === 'bench' || selected?.startsWith('bench:') || selected?.startsWith('patrol:')) {
      selected = first?.key ?? view.squad[0]?.gun.key ?? null;
    }
    for (const t of TABS) {
      const b = body.querySelector<HTMLElement>(`.inv-tab[data-tab="${t.id}"]`);
      const p = body.querySelector<HTMLElement>(`[data-panel="${t.id}"]`);
      if (b && p) setTabOn(b, p, t.id === next);
    }
    drawPicker();
    markSelected();
    drawDetails();
    scrollOf(next).scrollTop = scrolls[next];
  }

  /** Opens the gun picker for bench survivor `id` (ID-242), in the Bench tab. */
  function startPicking(id: string): void {
    const s = view?.bench.find((b) => b.id === id);
    if (!s || !opts.onEquip || !listedCombine) return;
    pickingFor = id;
    pickingName = s.name;
    pickedTile = null;
    drawPicker();
    drawDetails();
    // Its Equip is in the details: they open with it.
    openDetails();
    const box = body.querySelector<HTMLElement>('.inv-bench-picker');
    // On the first gun (Back when there is none), so the keyboard is in the picker.
    (
      box?.querySelector<HTMLElement>('.inv-pick-tile') ??
      box?.querySelector<HTMLElement>('.inv-pick-back')
    )?.focus({ preventScroll: true });
    // The head in view: on a phone the tiles can sit past the fold.
    box?.querySelector<HTMLElement>('.inv-pick-head')?.scrollIntoView?.({ block: 'nearest' });
  }

  /** Closes the picker; `focus` hands the keyboard back to the survivor's slot. */
  function closePicker(focus: boolean): void {
    pickingFor = null;
    pickedTile = null;
    drawPicker();
    drawDetails();
    if (focus) slotOf(selected)?.focus({ preventScroll: true });
  }

  /**
   * The picker's place in the Bench tab: "Choose a gun for X", Back, and the guns they can
   * hold (`gunTiles`, strongest first in their hands) as tiles with the change against the
   * gun held. Drawn from the camp now, so a refresh recomputes it; tapping a tile only
   * compares (the details have the verdict and Equip). Not slots: no arrow key moves them.
   */
  function drawPicker(): void {
    const box = body.querySelector<HTMLElement>('.inv-bench-picker');
    if (!box) return;
    const s = pickingFor === null ? undefined : view?.bench.find((b) => b.id === pickingFor);
    if (!s || !listed) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    const tiles = gunTiles(listed, s.id);
    if (pickedTile !== null && !tiles.some((t) => t.choice === pickedTile)) pickedTile = null;
    const head = el('div', 'inv-pick-head');
    head.append(
      el('h3', 'menu-heading', `Choose a gun for ${s.name}`),
      button('Back', () => closePicker(true), 'inv-pick-back'),
    );
    const grid = list(
      `Guns for ${s.name}`,
      'inv-grid inv-pick-grid',
      tiles.map((t) => {
        const li = el('li', 'inv-cell');
        const b = el('button', 'inv-slot inv-pick-tile');
        b.type = 'button';
        b.dataset.choice = t.choice;
        b.dataset.rarity = t.rarity;
        b.setAttribute('aria-label', t.label);
        b.setAttribute('aria-pressed', String(t.choice === pickedTile));
        b.append(...slotFace(item(t.held, `pick:${t.choice}`, '')));
        b.addEventListener('click', () => {
          pickedTile = t.choice;
          for (const x of grid.querySelectorAll<HTMLElement>('.inv-pick-tile')) {
            x.setAttribute('aria-pressed', String(x.dataset.choice === pickedTile));
          }
          drawDetails();
        });
        const change = el('span', 'inv-who', t.delta.text);
        change.dataset.kind = t.delta.kind;
        change.title = t.delta.words;
        change.setAttribute('aria-hidden', 'true');
        li.append(b, change);
        return li;
      }),
    );
    box.replaceChildren(
      head,
      el(
        'p',
        'menu-note',
        `By Power in ${s.name}'s hands · stash ${listed.armoury.length}/${stashCap(listed)}`,
      ),
      ...(tiles.length > 0
        ? [grid]
        : [el('p', 'menu-note', 'No other gun to choose: every horde won drops one.')]),
    );
    box.hidden = false;
  }

  /** The details while the picker is open: the verdict on the tile compared, and Equip. */
  function pickDetails(): HTMLElement[] {
    const info = el('div', 'inv-details-info');
    scrollCue(info);
    const dock = el('div', 'inv-dock');
    const s = view?.bench.find((b) => b.id === pickingFor);
    const d = pickingFor === null ? undefined : defenderOf(pickingFor);
    const tile =
      pickingFor && listed
        ? gunTiles(listed, pickingFor).find((t) => t.choice === pickedTile)
        : undefined;
    const go = button('Equip', () => equipBench(pickingFor!, pickedTile!), 'inv-pick-equip');
    // Shown once a tile is picked: before that there is nothing to equip (ID-242).
    go.hidden = go.disabled = !tile || !d;
    if (tile && d) {
      const cmp = gunCompare(heldGunOf(d), tile.held, squadSpec(d), handWorth(listed!, d));
      const name = el('p', 'inv-name', cmp.newName);
      name.dataset.rarity = tile.rarity;
      const verdict = el('p', 'inv-verdict', cmp.verdict);
      verdict.dataset.kind = cmp.kind;
      // A tile tap changes the comparison: read the new verdict out.
      verdict.setAttribute('aria-live', 'polite');
      info.append(
        name,
        verdict,
        list(
          'Against the gun held',
          'inv-affixes',
          cmp.rows.map((r) =>
            el(
              'li',
              '',
              `${r.label === 'DPS' ? `${d.name}'s DPS` : r.label}: ${r.now} → ${r.next} (${r.change})`,
            ),
          ),
        ),
      );
      go.setAttribute('aria-label', `Equip ${cmp.newName} on ${d.name}`);
    } else {
      info.append(
        el('p', 'menu-note', `Tap a gun to compare it with ${s?.gun.name ?? 'the gun held'}.`),
      );
    }
    dock.append(go);
    return [info, dock];
  }

  /**
   * Gives bench survivor `id` gun `choice` (ID-242; 'pistol' takes theirs off): says what it
   * did, or the core's reason; a refusal keeps the tab, the picker and the selection.
   */
  function equipBench(id: string, choice: GunChoice): void {
    if (!view || !opts.onEquip) return;
    const before = view;
    const r = opts.onEquip(id, choice);
    if (!r.ok) {
      say(refusedText(r), true);
      return;
    }
    pickingFor = null;
    pickedTile = null;
    confirming = null;
    result = null;
    made = null;
    hovered = null;
    selected = `bench:${id}`;
    redraw();
    say(equipMessage(before, { kind: 'equip', defender: id, choice }));
    slotOf(selected)?.focus({ preventScroll: true });
  }

  win.add({
    id: 'weapons',
    label: 'Weapons',
    panel: pane,
    tools: opts.onBestGuns ? [best] : [],
    status,
    button: openButton,
    show() {
      opened = true;
      confirming = null;
      result = null;
      made = null;
      hovered = null;
      pick = { ...DEFAULT_PICK };
      picking = false;
      ticked.clear();
      tab = 'stash';
      scrolls.stash = scrolls.bench = 0;
      pickingFor = null;
      pickedTile = null;
      // Every visit on the phone starts with the details put away, and follows the phone turned.
      detailsOpen = false;
      filterOpen = false;
      syncDetails();
      unwatch?.();
      unwatch = watchShortTouch(window, () => {
        detailsOpen = false;
        syncDetails();
        // The Filter button and the help line in the key are drawn on the phone only.
        redraw();
      });
      say('');
      // On the gun asked for (ID-209) when it is in the stash, else the strongest.
      const want =
        wanted && opts.state().game.armoury.some((w) => w.uid === wanted) ? wanted : null;
      selected = want === null ? null : `stash:${want}`;
      wanted = null;
      // Drawn afresh: the details start on the strongest gun, with no confirm or result.
      listed = null;
      api.refresh();
      // It opens at the top, on the squad's row: the keyboard goes to the selected gun
      // without scrolling to it, unless that leaves it out of sight or cut off below; then
      // its section's heading goes to the top, never a slot cut in half.
      body.scrollTop = 0;
      for (const s of scrollers()) s.scrollTop = 0;
      const slot = slotOf(selected);
      slot?.focus({ preventScroll: true });
      const head = slot?.closest('section')?.firstElementChild;
      // On the phone shell the slot's own box scrolls (the squad list or the stash), not the body.
      const box = (phone() ? slot?.closest<HTMLElement>('.inv-stash, .inv-scroll') : null) ?? body;
      if (
        slot &&
        head &&
        slot.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom
      ) {
        box.scrollTop = head.getBoundingClientRect().top - box.getBoundingClientRect().top;
      }
      // Asked for by gun: its details are open.
      if (want !== null) openDetails();
    },
    hide() {
      unwatch?.();
      unwatch = null;
      opened = false;
      stopDrag();
    },
    // Esc steps back first: a drag goes back where it was (and its release is no click),
    // then an open Combine confirm, then Select (ID-215).
    escape() {
      if (press) {
        if (press.ghost) swallowClick = true;
        stopDrag();
        return true;
      }
      if (pickingFor !== null) {
        closePicker(true);
        return true;
      }
      if (picking && !confirming) {
        setPicking(false);
        body.querySelector<HTMLElement>('.inv-select')?.focus({ preventScroll: true });
        return true;
      }
      if (confirming) {
        cancel();
        return true;
      }
      // The Filter popover goes before the pane does.
      if (filterOpen) {
        filterOpen = false;
        redraw();
        body.querySelector<HTMLElement>('.inv-filter-toggle')?.focus({ preventScroll: true });
        return true;
      }
      // Last, the phone's pane: the next Esc closes the sheet.
      if (phone() && detailsOpen) {
        closeDetails();
        return true;
      }
      return false;
    },
  });

  const api: Inventory = {
    isOpen: () => opened,
    button: openButton,
    open(uid, from) {
      wanted = uid ?? null;
      win.open('weapons', from);
      wanted = null;
    },
    close() {
      if (opened) win.close();
    },
    refresh() {
      if (!opened) return;
      const { game, resumes, canCombine = false, horde = null, canBuy = false } = opts.state();
      win.setResumes(resumes);
      best.disabled = !canCombine;
      best.title = canCombine ? `${BEST_GUNS} (${BEST_GUN_KEY})` : GUNS_WAIT;
      if (
        game === listed &&
        canCombine === listedCombine &&
        horde === listedHorde &&
        canBuy === listedBuy
      ) {
        return;
      }
      draw(game, canCombine, horde, canBuy);
    },
  };
  return api;
}
