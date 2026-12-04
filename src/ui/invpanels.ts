// The Weapons tab's DOM builders: the slot face, the stash grid and tools, the bench tabs, the gear, combine, upgrade, salvage and selection panels
// and the details panel. Each takes its state in and hands the elements back.
import { type OwnedWeapon } from '../core/armoury.ts';
import {
  AUTO_SALVAGE,
  COMBINE_COUNT,
  GUN_UPGRADE,
  RARITY_ORDER,
  STASH_SLOT,
  type GunClass,
  type Rarity,
} from '../core/data.ts';
import { BAND_WORD, el, type PowerLine } from './hudbase.ts';
import { bulkSalvageOffer } from './hudoffers.ts';
import { shortOffer } from './campwindow.ts';
import { classBadge } from './classicon.ts';
import { gradePip } from './gradepip.ts';
import { ART_URLS } from './sprites.ts';
import { AUTO_SALVAGE_NAME, AUTO_SALVAGE_NOTE, RARITY_NAME, WEAPON_NAME } from './text/index.ts';
import {
  type InventoryItem,
  slotLabel,
  type InventoryView,
  type PickKind,
  type PickOption,
  SORT_KEYS,
  SORT_LABELS,
  isFiltered,
  INVENTORY_NOTE,
  rowOf,
  canDrag,
  STASH_EMPTY,
  levelled,
  NO_AFFIXES,
  combinePreview,
  type CombineRow,
  COMBINE_NOT_GUN,
  COMBINE_PISTOL,
  COMBINE_HELD,
  noRowText,
  COMBINE_NOTE,
  COMBINE_WAIT,
  type Seat,
} from './invview.ts';

/** From this level on the level plate shows the bare number: "Lv 100" would not fit beside +5. */
const LEVEL_BARE_FROM = 100;

/**
 * The square art of a slot (ID-253): the gun's icon lying across the middle (or its name, for no
 * gun), and four fixed corners: level top left, the Upgrade step +N top right (none at +0), the
 * gun's own dmg/s bottom left, the class badge bottom right. A non-gun has no plates.
 */
export function slotFace(it: InventoryItem): HTMLElement[] {
  const face: HTMLElement[] = [];
  const url = it.icon ? ART_URLS[it.icon] : undefined;
  if (url) {
    // Decoration only: the slot's label names the gun.
    const img = el('img', 'gun-icon');
    img.alt = '';
    img.dataset.gun = it.base;
    img.src = url;
    img.draggable = false;
    face.push(img);
  } else {
    face.push(el('span', 'inv-slot-text', WEAPON_NAME[it.base]));
  }
  // Before the corner plates, so a long dmg/s plate paints over it rather than the reverse.
  const pip = gradePip(it.rarity);
  if (pip) face.push(pip);
  if (it.levelBadge) {
    // "Lv N", or just the number from level 100, so it never meets the +N beside it.
    const level = el(
      'span',
      'inv-slot-level',
      it.level >= LEVEL_BARE_FROM ? String(it.level) : it.levelBadge,
    );
    level.title = `Level ${it.level}`;
    face.push(level);
  }
  if (it.stepBadge) face.push(el('span', 'inv-slot-step', it.stepBadge));
  if (it.badge) {
    // A bare number on the slot: its tooltip says it is the gun's own dmg/s (ID-166).
    const badge = el('span', 'inv-slot-badge', it.badge);
    if (it.power) badge.title = it.power;
    face.push(badge);
  }
  if (it.cls) {
    // The class badge alone (ID-237, ID-254): the name is its label, the sentence its tooltip.
    face.push(classBadge(it.cls, { label: true, title: it.classLine ?? undefined }));
  }
  return face;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * The ready-to-combine mark (ID-261): three chevrons stacked in a column, pointing up, each
 * drawn twice, a dark edge under the green, so it reads on every frame and gun. Decoration:
 * the slot's label says "can combine".
 */
export function readyMark(): HTMLElement {
  const box = el('span', 'inv-ready');
  box.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 10 24');
  svg.setAttribute('focusable', 'false');
  for (const cls of ['inv-ready-edge', 'inv-ready-line']) {
    for (const y of [3, 10, 17]) {
      const p = document.createElementNS(SVG_NS, 'polyline');
      p.setAttribute('class', cls);
      p.setAttribute('points', `1.5,${y + 4} 5,${y} 8.5,${y + 4}`);
      svg.append(p);
    }
  }
  box.append(svg);
  return box;
}

/** A slot's button: its face, framed in its rarity's colour; `caption` under it (a name). */
function slot(it: InventoryItem, ready: boolean, caption?: string): HTMLElement {
  const li = el('li', 'inv-cell');
  const b = el('button', 'inv-slot');
  b.type = 'button';
  b.dataset.key = it.key;
  b.dataset.rarity = it.rarity;
  b.setAttribute('aria-label', slotLabel(it, ready));
  b.setAttribute('aria-pressed', 'false');
  b.tabIndex = -1;
  b.append(...slotFace(it));
  li.append(b);
  if (ready) {
    // ID-261: a green ring round the frame, and three green chevrons on the cell (not in the
    // slot, which clips what pokes past its frame) at the frame's left edge.
    b.dataset.ready = 'true';
    li.append(readyMark());
  }
  if (caption !== undefined) {
    // A long name is cut short with an ellipsis; the whole name shows on hover.
    const who = el('span', 'inv-who', caption);
    who.title = caption;
    who.setAttribute('aria-hidden', 'true');
    li.append(who);
  }
  return li;
}

/** "Power 1,240 · rec 1,400 short", coloured by its band; the words say it too (ID-098). */
function powerNote(p: PowerLine, horde: string | null): HTMLElement {
  const line = el(
    'p',
    'menu-note inv-power-line',
    horde === null ? p.text : `${p.text} (${horde})`,
  );
  line.dataset.band = p.band;
  line.append(' ', el('span', 'inv-power-band', BAND_WORD[p.band]));
  return line;
}

export function list(label: string, className: string, cells: HTMLElement[]): HTMLElement {
  const ul = el('ul', className);
  // Some screen readers drop a list's role once its bullets are styled away.
  ul.setAttribute('role', 'list');
  ul.setAttribute('aria-label', label);
  ul.append(...cells);
  return ul;
}

const section = (...children: HTMLElement[]): HTMLElement => {
  const s = el('section', 'menu-section');
  s.append(...children);
  return s;
};

export const button = (text: string, onClick: () => void, extra = ''): HTMLButtonElement => {
  const b = el('button', `build-option menu-action ${extra}`.trim(), text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};

/** The line for a filter that hides every stash gun, with the button that lifts it. */
function noMatch(): HTMLElement {
  const box = el('div', 'inv-no-match');
  box.append(
    el('p', 'menu-note', NO_MATCH),
    button('Show all', () => {}, 'inv-show-all'),
  );
  return box;
}

/** The reason a greyed bulk button (Combine all, Upgrade squad) has nothing to do, in sight and not only in its tooltip, so a touch screen reads it (ID-317). */
function bulkNote(why: string | undefined): HTMLElement[] {
  return why ? [el('p', 'menu-note inv-bulk-why', why)] : [];
}

/**
 * The Auto Salvage setting under the stash heading (ID-318), once the node is researched: a select
 * that names itself (Off, Rusty, Common and lower, Military and lower), and the note under it.
 */
function autoSalvageRow(view: InventoryView): HTMLElement[] {
  if (!view.autoSalvage) return [];
  const row = el('div', 'inv-auto-salvage');
  const label = el('label', 'inv-auto-salvage-label', 'Auto Salvage');
  const sel = el('select', 'inv-pick inv-auto-salvage-select');
  sel.dataset.autoSalvage = '';
  sel.id = 'inv-auto-salvage';
  label.htmlFor = sel.id;
  for (const value of ['off', ...AUTO_SALVAGE] as const) {
    const opt = el('option', '', AUTO_SALVAGE_NAME[value]);
    opt.value = value;
    sel.append(opt);
  }
  sel.value = view.autoSalvage.value;
  row.append(label, sel);
  return [row, el('p', 'menu-note inv-auto-salvage-note', AUTO_SALVAGE_NOTE)];
}

/** The stash heading with its buy button beside it (ID-179); the button only while slots remain. */
function stashHead(view: InventoryView): HTMLElement {
  const heading = el('h3', 'menu-heading inv-stash-heading');
  // The word apart, so the phone shell can leave it to the Stash tab beside it (ID-277).
  heading.append(el('span', 'inv-stash-word', 'Stash '), view.stashHeading.replace(/^Stash /, ''));
  if (!view.buy && !view.combineAll) return heading;
  const row = el('div', 'inv-stash-head');
  row.append(heading);
  // Combine all (ID-316), once Auto Combine is researched: greyed in a fight or with nothing to combine, its reason in the name.
  if (view.combineAll) {
    const c = button('Combine all', () => {}, 'inv-combine-all');
    c.dataset.combineAll = 'stash';
    c.disabled = view.combineAll.disabled;
    c.title = view.combineAll.title;
    c.setAttribute(
      'aria-label',
      `Combine all${view.combineAll.title ? `: ${view.combineAll.title}` : ''}`,
    );
    row.append(c);
  }
  if (!view.buy) return row;
  const b = button(view.buy.text, () => {}, 'inv-buy');
  b.replaceChildren(...shortOffer(view.buy.text));
  b.dataset.buy = 'stash';
  b.disabled = view.buy.disabled;
  b.title = view.buy.title;
  b.setAttribute(
    'aria-label',
    `Buy ${STASH_SLOT.add} stash slots. ${view.buy.text}${view.buy.title ? `. ${view.buy.title}` : ''}`,
  );
  row.append(b);
  return row;
}

export const NO_MATCH = 'No stash guns match.';

/**
 * The stash's sort and filter row (ID-192): three selects that each name themselves; with
 * `selecting` given, the Select button after them (ID-215), pressed while it is on.
 */
function stashTools(view: InventoryView, selecting?: boolean, filter?: FilterUi): HTMLElement {
  const row = el('div', 'inv-stash-tools');
  const make = (
    kind: PickKind,
    label: string,
    options: readonly PickOption[],
  ): HTMLSelectElement => {
    const sel = el('select', 'inv-pick');
    sel.dataset.pick = kind;
    sel.setAttribute('aria-label', label);
    for (const o of options) {
      const opt = el('option', '', o.label);
      opt.value = o.value;
      sel.append(opt);
    }
    sel.value = view.pick[kind];
    return sel;
  };
  row.append(
    make(
      'sort',
      'Sort stash',
      SORT_KEYS.map((k) => ({ value: k, label: SORT_LABELS[k] })),
    ),
    make('type', 'Show gun type', view.picks.type),
    make('rarity', 'Show rarity', view.picks.rarity),
  );
  // The phone shell's narrow sheet shows the two filters as one "Filter" button that opens them
  // under the row; wider, the button is not drawn by the CSS and the two selects stand.
  if (filter) {
    row.dataset.filter = filter.open ? 'open' : 'shut';
    const f = button(`Filter${isFiltered(view.pick) ? ' •' : ''} ▾`, () => {}, 'inv-filter-toggle');
    f.setAttribute('aria-expanded', String(filter.open));
    f.setAttribute(
      'aria-label',
      `Filter by gun type and rarity${isFiltered(view.pick) ? ', filtered' : ''}`,
    );
    row.append(f);
  }
  if (selecting !== undefined) {
    const b = button(selecting ? SELECT_DONE : SELECT_ON, () => {}, 'inv-select');
    b.setAttribute('aria-pressed', String(selecting));
    b.setAttribute('aria-label', 'Select guns to salvage');
    row.append(b);
  }
  return row;
}

/**
 * The squad row and the stash grid for `view`, under `note`; with `canCombine` (between
 * hordes) slots in a set ready to combine are marked, and with `drag` too the slots that
 * can be picked up. With `selecting` given the stash tools have the Select button (ID-215).
 */
export function inventoryGrid(
  view: InventoryView,
  canCombine = false,
  note = INVENTORY_NOTE,
  drag = false,
  selecting?: boolean,
  tabs?: BenchTabs,
  key?: IconKey,
  filter?: FilterUi,
): HTMLElement[] {
  const ready = (it: InventoryItem): boolean =>
    canCombine && !!it.owned && !!rowOf(view.combine, it.owned)?.uses;
  const mark = (li: HTMLElement): HTMLElement => {
    const b = li.querySelector<HTMLElement>('.inv-slot')!;
    if (drag && canCombine && canDrag(view, b.dataset.key!)) b.dataset.drag = 'true';
    return li;
  };
  const filtered = isFiltered(view.pick);
  // A filter hides the empty places: they are the end of the whole stash, not of a part.
  const empty = Array.from({ length: filtered ? 0 : view.free }, () => {
    const li = el('li', 'inv-cell');
    li.setAttribute('aria-hidden', 'true');
    li.append(el('div', 'inv-slot inv-slot-empty'));
    return li;
  });
  // The whole stash section is one drop place for a survivor's gun.
  const stash = section(
    stashHead(view),
    ...bulkNote(view.combineAll?.note),
    ...autoSalvageRow(view),
    ...(view.stash.length > 0
      ? [stashTools(view, selecting, filter)]
      : [el('p', 'menu-note', STASH_EMPTY)]),
    el('p', 'menu-note inv-note', note),
    ...(view.stash.length > 0 && view.shown.length === 0
      ? [noMatch()]
      : [
          list(
            filtered ? `Stash, ${view.shown.length} of ${view.stash.length} shown` : 'Stash',
            'inv-grid inv-stash',
            [...view.shown.map((it) => mark(slot(it, ready(it)))), ...empty],
          ),
        ]),
  );
  // The phone shell (ID-277) scrolls the squad and the stash apart, each in its own box.
  stash.classList.add('inv-stash-zone', 'inv-scroll');
  const squad = section(
    ...squadHead(view, key),
    ...(view.power ? [powerNote(view.power, view.powerHorde)] : []),
    list('Squad', 'inv-grid inv-squad', [
      ...view.squad.map((s) => mark(slot(s.gun, false, s.name))),
    ]),
  );
  squad.classList.add('inv-squad-zone', 'inv-scroll');
  // No bench and nobody on patrol (ID-242): the stash alone, as ever.
  if (!tabs || !benchShown(view)) return [squad, stash];
  const bench = benchPanel(view);
  const strip = benchTabs(tabs);
  const panels: Record<BenchTab, HTMLElement> = { stash, bench };
  for (const t of TABS) {
    const p = panels[t.id];
    p.id = `inv-panel-${t.id}`;
    p.dataset.panel = t.id;
    p.setAttribute('role', 'tabpanel');
    p.setAttribute('aria-labelledby', `inv-tab-${t.id}`);
    setTabOn(
      strip.querySelector<HTMLElement>(`.inv-tab[data-tab="${t.id}"]`)!,
      p,
      t.id === tabs.tab,
    );
  }
  return [squad, strip, stash, bench];
}

/** The two tabs under the squad (ID-242). */
export type BenchTab = 'stash' | 'bench';
export const TABS: { id: BenchTab; label: string }[] = [
  { id: 'stash', label: 'Stash' },
  { id: 'bench', label: 'Bench' },
];

/** The icon key's state and what it calls (ID-253): `set` opens or closes it. */
/** The narrow phone sheet's Filter button: whether its two filters are open (ID-277). */
export interface FilterUi {
  open: boolean;
}

export interface IconKey {
  open: boolean;
  /** The stash's help line, kept in the key where the phone shell hides it from the stash (ID-277). */
  note?: string;
  set(open: boolean): void;
}

export const ICON_KEY_LABEL = 'What the icons mean';

/** The key's lines, one per corner mark; each has a live sample beside it (see `keySample`). */
export const ICON_KEY: readonly string[] = [
  'Top left: level (just the number at 100+)',
  `Top right: upgrades, +1 to +${GUN_UPGRADE.max} (none at +0)`,
  "Bottom left: the gun's damage per second",
  'Bottom right: class — Light, Medium, Heavy, Spread',
  `Green ring and arrows: ${COMBINE_COUNT} alike in the stash, ready to combine`,
];

const KEY_CLASSES: readonly GunClass[] = ['light', 'medium', 'heavy', 'spread'];

/** Line `i`'s sample, built with the slot's own classes; hidden from screen readers. */
function keySample(i: number): HTMLElement {
  const box = el('span', 'inv-key-sample');
  box.setAttribute('aria-hidden', 'true');
  if (i === 0) box.append(el('span', 'inv-slot-level', 'Lv 3'));
  else if (i === 1) box.append(el('span', 'inv-slot-step', '+2'));
  else if (i === 2) box.append(el('span', 'inv-slot-badge', '128'));
  else if (i === 3) box.append(...KEY_CLASSES.map((c) => classBadge(c)));
  else box.append(readyMark());
  return box;
}

/** The legend under the Squad heading: a sample and its words per line. */
function iconKeyList(open: boolean, note?: string): HTMLElement {
  const ul = el('ul', 'inv-key');
  ul.id = 'inv-key';
  ul.setAttribute('aria-label', ICON_KEY_LABEL);
  ul.hidden = !open;
  ICON_KEY.forEach((line, i) => {
    const li = el('li', 'inv-key-line');
    // The class line names the classes in its words; the samples carry no names.
    li.append(keySample(i), el('span', 'inv-key-text', line));
    ul.append(li);
  });
  if (note) ul.append(el('li', 'inv-key-note', note));
  return ul;
}

/** The Squad heading with the ⓘ that opens the key at its end, then the key itself. */
function squadHead(view: InventoryView, key?: IconKey): HTMLElement[] {
  const heading = el('h3', 'menu-heading', 'Squad');
  if (!key && !view.upgradeSquad) return [heading];
  const row = el('div', 'inv-squad-head');
  row.append(heading);
  // Upgrade squad (ID-317), once Bulk Upgrade is researched: greyed in a fight or with nothing to raise, its reason in the name.
  if (view.upgradeSquad) {
    const u = button('Upgrade squad', () => {}, 'inv-upgrade-squad');
    u.dataset.upgradeSquad = 'squad';
    u.disabled = view.upgradeSquad.disabled;
    u.title = view.upgradeSquad.title;
    u.setAttribute(
      'aria-label',
      `Upgrade squad${view.upgradeSquad.title ? `: ${view.upgradeSquad.title}` : ''}`,
    );
    row.append(u);
  }
  const why = bulkNote(view.upgradeSquad?.note);
  if (!key) return [row, ...why];
  const b = el('button', 'build-option menu-action inv-key-toggle', 'ⓘ');
  b.type = 'button';
  b.title = ICON_KEY_LABEL;
  b.setAttribute('aria-label', ICON_KEY_LABEL);
  b.setAttribute('aria-controls', 'inv-key');
  b.setAttribute('aria-expanded', String(key.open));
  b.addEventListener('click', () => key.set(!key.open));
  row.append(b);
  return [row, ...why, iconKeyList(key.open, key.note)];
}

/** The tab strip's state and what it calls: `set` puts a tab on show. */
export interface BenchTabs {
  tab: BenchTab;
  set(tab: BenchTab): void;
}

/** Whether the Bench tab has anything to show: a survivor at camp, or one out on a patrol. */
export const benchShown = (view: Pick<InventoryView, 'bench' | 'patrols'>): boolean =>
  view.bench.length > 0 || view.patrols.length > 0;

/** The bench's slots, then each patrol's, in the order the Bench tab lists them. */
export const benchItems = (view: Pick<InventoryView, 'bench' | 'patrols'>): InventoryItem[] => [
  ...view.bench.map((s) => s.gun),
  ...view.patrols.flatMap((p) => p.members.map((s) => s.gun)),
];

/** Tab `b` and its panel on or off: the selected tab has the Tab stop, the other panel is hidden. */
export function setTabOn(b: HTMLElement, panel: HTMLElement, on: boolean): void {
  b.setAttribute('aria-selected', String(on));
  b.tabIndex = on ? 0 : -1;
  panel.hidden = !on;
}

/**
 * The Stash / Bench strip (ID-242), as the camp window's: Left and Right (and Home and End)
 * move between the tabs and show the one reached, and never reach the grid's slot arrows.
 */
function benchTabs(tabs: BenchTabs): HTMLElement {
  const strip = el('div', 'menu-tabs inv-tabs');
  strip.setAttribute('role', 'tablist');
  strip.setAttribute('aria-label', 'Stash and bench');
  const buttons = TABS.map((t) => {
    const b = el('button', 'menu-tab inv-tab', t.label);
    b.type = 'button';
    b.id = `inv-tab-${t.id}`;
    b.dataset.tab = t.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', `inv-panel-${t.id}`);
    b.addEventListener('click', () => {
      tabs.set(t.id);
      b.focus();
    });
    return b;
  });
  strip.append(...buttons);
  strip.addEventListener('keydown', (e) => {
    const at = buttons.findIndex((b) => b === (e.target as Element).closest('.inv-tab'));
    const moves: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: TABS.length - 1,
    };
    if (at < 0 || !Object.hasOwn(moves, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (moves[e.key]! + TABS.length) % TABS.length;
    tabs.set(TABS[next]!.id);
    buttons[next]!.focus();
  });
  return strip;
}

/**
 * The Bench tab's panel (ID-242): the gun picker's place, then "Bench N" (survivors at camp)
 * and "On patrol N", one labelled group per patrol; an empty part is left out. Slots are the
 * squad's own.
 */
function benchPanel(view: InventoryView): HTMLElement {
  const panel = el('div', 'inv-bench-zone inv-scroll');
  const picker = el('div', 'inv-bench-picker');
  picker.hidden = true;
  panel.append(picker);
  if (view.bench.length > 0) {
    panel.append(
      section(
        el('h3', 'menu-heading', `Bench ${view.bench.length}`),
        list(
          'Bench',
          'inv-grid inv-bench',
          view.bench.map((s) => slot(s.gun, false, s.name)),
        ),
      ),
    );
  }
  if (view.patrols.length > 0) {
    const out = view.patrols.reduce((n, p) => n + p.members.length, 0);
    const groups = view.patrols.map((p) => {
      const g = el('div', 'inv-patrol');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', p.name);
      // The group names the patrol once for a screen reader; the line shows it (ID-242).
      const name = el('p', 'menu-note inv-patrol-name', p.name);
      name.setAttribute('aria-hidden', 'true');
      g.append(
        name,
        list(
          'Survivors',
          'inv-grid inv-patrol-list',
          p.members.map((s) => slot(s.gun, false, s.name)),
        ),
      );
      return g;
    });
    panel.append(section(el('h3', 'menu-heading', `On patrol ${out}`), ...groups));
  }
  return panel;
}

/** What the Combine part of the details is doing now, and what its buttons call (ID-091). */
export interface CombineUi {
  /** Between hordes only: in a fight the set's count shows, with no button. */
  canCombine: boolean;
  /** The guns a confirm is up for, or null. */
  confirming: readonly OwnedWeapon[] | null;
  /** The line after the last combine (or why it was refused), or null. */
  result: string | null;
  /**
   * The start of `result` that shows, for a combine made ("Made: Lv 3 Prototype SMG"); the
   * rest (affixes, DPS) is read out and in its tooltip (ID-198). Null shows it whole.
   */
  made?: string | null;
  ask(uses: readonly OwnedWeapon[]): void;
  confirm(): void;
  cancel(): void;
}

/**
 * Marks a scrolling box `inv-more` while its lines run past the foot and it is not scrolled to
 * the end, which fades the foot (a cue that needs no background colour).
 */
export function scrollCue(box: HTMLElement): void {
  const sync = (): void => {
    const room = box.scrollHeight - box.clientHeight;
    box.classList.toggle('inv-more', room > 1 && box.scrollTop < room - 1);
  };
  box.addEventListener('scroll', sync, { passive: true });
  if (typeof MutationObserver === 'function') {
    new MutationObserver(sync).observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(box);
}

/** A gun's lines in the details: rarity, its role and trait (ID-101), each affix, then dmg/s. */
export function facts(it: InventoryItem): HTMLElement[] {
  const name = el('p', 'inv-name', levelled(it));
  name.dataset.rarity = it.rarity;
  const rarity = el(
    'p',
    'inv-rarity',
    `${RARITY_NAME[it.rarity]} rarity · ${WEAPON_NAME[it.base]}`,
  );
  rarity.dataset.rarity = it.rarity;
  // The gun's role and the trait every one of it has (ID-101), read as one line.
  const role = it.role ? [el('p', 'inv-role', `${it.role.role}: ${it.role.trait}`)] : [];
  // Its class (ID-237), the gun the subject: "Light · Good vs Runners · Poor vs Brutes".
  if (it.cls) {
    // The icon sits inline with the class name; the matchups follow in smaller type.
    const [name, ...matchups] = (it.classLine ?? '').split(' · ');
    const line = el('div', 'inv-class');
    const head = el('span', 'inv-class-name');
    head.append(classBadge(it.cls), name ?? '');
    line.append(head);
    if (matchups.length > 0) line.append(el('span', 'inv-class-note', matchups.join(' · ')));
    role.push(line);
  }
  const affixes =
    it.affixes.length > 0
      ? list(
          'Affixes',
          'inv-affixes',
          it.affixes.map((a) => el('li', '', a)),
        )
      : el('p', 'inv-affixes inv-affixes-none', NO_AFFIXES);
  const out = [name, rarity, ...role, affixes];
  if (it.power) {
    // Each figure stays whole, so a narrow panel breaks the line at the "·" (ID-166).
    const line = el('p', 'inv-power');
    line.append(el('span', 'inv-power-part', it.power));
    // The "·" is its own span: the phone shell stacks the two figures and drops it.
    if (it.powerWith)
      line.append(el('span', 'inv-power-sep', ' · '), el('span', 'inv-power-part', it.powerWith));
    out.push(line);
  }
  return out;
}

/** A gun's tile as the grid shows it, to look at only: its label and tooltip say what it is. */
function tile(it: InventoryItem): HTMLElement {
  const li = el('li', 'inv-cell');
  const face = el('div', 'inv-slot inv-slot-static');
  face.dataset.rarity = it.rarity;
  face.setAttribute('role', 'img');
  face.setAttribute('aria-label', slotLabel(it));
  face.title = [levelled(it), it.affixes.join(', ') || NO_AFFIXES, it.power ?? '']
    .filter(Boolean)
    .join('\n');
  face.append(...slotFace(it));
  li.append(face);
  return li;
}

/**
 * The Combine confirm, for the details' scrolling part (ID-198: tiles, not lines): the guns it
 * uses up as the grid's tiles, then the one it makes, its name and dmg/s beside it.
 */
function combineConfirm(uses: readonly OwnedWeapon[]): HTMLElement {
  const p = combinePreview(uses);
  const confirm = el('div', 'inv-combine-confirm');
  confirm.setAttribute('role', 'group');
  confirm.setAttribute('aria-label', `Combine into a ${p.makes.name}`);
  const makes = el('div', 'inv-combine-makes');
  const about = el('div', 'inv-combine-about');
  const name = el('p', 'inv-name', levelled(p.makes));
  name.dataset.rarity = p.makes.rarity;
  // Its affixes and DPS on one line, so a phone shows them without a scroll.
  const said = [...p.makes.affixes, ...(p.makes.power ? [p.makes.power] : [])];
  about.append(name, el('p', 'menu-note', said.join(' · ')));
  makes.append(list('Makes', 'inv-combine-list', [tile(p.makes)]), about);
  confirm.append(
    el('p', 'inv-combine-label', 'Uses up'),
    list('Uses up', 'inv-combine-list', p.used.map(tile)),
    el('p', 'inv-combine-label', 'Makes'),
    makes,
  );
  return confirm;
}

/**
 * The Combine part of a gun's details (ID-091). Since ID-198 it sits in the dock pinned to
 * the panel's foot, always the same shape: its label, a two-line status (what the last combine
 * made, then the set's count or why it can't), and one button row, so Combine and its confirm's
 * Confirm stay under the pointer through a run of combines. `confirm` is the confirm's lists,
 * for the scrolling part; `note` is the rule, said there too.
 */
function combineBlock(
  it: InventoryItem,
  rows: readonly CombineRow[],
  ui: CombineUi,
): { dock: HTMLElement; confirm: HTMLElement | null; note: string | null } {
  const dock = el('div', 'inv-combine');
  dock.append(el('h4', 'inv-combine-label', 'Combine'));
  const status = el('p', 'menu-note inv-combine-result');
  const made = ui.made && ui.result?.startsWith(ui.made) ? ui.made : null;
  if (made && ui.result) {
    // The gun's own lines above say the rest: the line shows its name, a reader hears it all.
    status.append(made, el('span', 'sr-only', ui.result.slice(made.length)));
    status.dataset.made = '';
  } else status.textContent = ui.result ?? '';
  if (ui.result) status.title = ui.result;
  status.setAttribute('role', 'status');
  status.hidden = ui.result === null;
  // Focused after a combine (not a Tab stop), so it is read out and scrolled into view.
  status.tabIndex = -1;
  const actions = el('div', 'inv-combine-actions');
  // Held in Combine's place when it can't be pressed, so the row keeps its shape; its name
  // says why.
  const off = (why: string): HTMLButtonElement => {
    const b = button(`Combine ${COMBINE_COUNT}`, () => {}, 'inv-combine-off');
    b.disabled = true;
    b.setAttribute('aria-label', `Combine ${COMBINE_COUNT}: ${why}`);
    return b;
  };
  // What the line says when no combine has just been made.
  let why: string;
  let note: string | null = null;
  let confirm: HTMLElement | null = null;
  const row = it.power !== null && it.owned ? rowOf(rows, it.owned) : undefined;
  if (it.power === null) why = COMBINE_NOT_GUN;
  else if (it.free) why = COMBINE_PISTOL;
  else if (!it.owned) why = COMBINE_HELD;
  else if (!row) why = noRowText(it.rarity);
  else {
    why = `${row.name}: ${row.count} · ${row.note}`;
    note = ui.canCombine ? COMBINE_NOTE : COMBINE_WAIT;
  }
  const uses = row?.uses ?? null;
  if (row && uses && ui.confirming && ui.canCombine) {
    const makes = combinePreview(ui.confirming).makes.name;
    // Confirm takes Combine's place and most of its width: the pointer is already on it.
    const yes = button('Confirm', ui.confirm, 'inv-combine-yes');
    yes.setAttribute('aria-label', `Combine into ${makes}`);
    actions.append(yes, button('Cancel', ui.cancel, 'inv-combine-no'));
    confirm = combineConfirm(ui.confirming);
  } else if (row && uses && ui.canCombine) {
    const b = button(`Combine ${COMBINE_COUNT}`, () => ui.ask(uses), 'inv-combine-button');
    b.setAttribute('aria-label', `Combine ${COMBINE_COUNT} ${row.name}`);
    b.dataset.set = row.name;
    actions.append(b);
  } else if (!row && it.owned && it.power !== null && !it.free) {
    // A gun that can't combine (Mythic, or its grade not researched, ID-305): the words say
    // it. The button's place stays (the dock keeps its shape from gun to gun) but is not shown.
    const ghost = off(why);
    ghost.classList.add('inv-combine-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.tabIndex = -1;
    actions.append(ghost);
  } else actions.append(off(ui.canCombine || !row ? why : COMBINE_WAIT));
  // Kept under a combine's short "Made: …", so a greyed Combine has its reason in sight; a
  // refusal takes both lines instead, as it says why itself.
  const count = el('p', 'menu-note inv-combine-count', why);
  // The gun a combine makes, in its grade's colour when it is one (the words stay the same).
  const at = row ? why.lastIndexOf(row.makes) : -1;
  if (row && at >= 0 && ui.result === null) {
    const makes = el('span', 'inv-combine-next', row.makes);
    makes.dataset.rarity = row.makesRarity;
    // A plain block, not the clamped legacy flex box (its children would each be a block); the
    // dock's line box (two lines, overflow hidden) still holds it.
    count.classList.add('inv-combine-graded');
    count.replaceChildren(why.slice(0, at), makes, why.slice(at + row.makes.length));
  }
  count.title = why;
  count.hidden = ui.result !== null && !made;
  const line = el('div', 'inv-combine-line');
  line.append(status, count);
  dock.append(line, actions);
  return { dock, confirm, note };
}

/** What the Equip part of the details shows, between hordes, and what its buttons call. */
export interface GearUi {
  view: InventoryView;
  /** Does what dropping slot `from` on `to` does (`dropAction`). */
  move(from: string, to: string): void;
}

/**
 * The buttons that move a gun without dragging (ID-095), in the dock (ID-198): one cell per
 * survivor, always, so each survivor's button keeps its spot whichever gun is shown. A stash
 * gun has Equip on in each cell it could go to. A survivor's stash gun keeps every cell
 * blank, so the dock keeps its height, with one Unequip laid over the grid's whole first row
 * (ID-213: a survivor's cell is too narrow for the word). A cell with nothing to do keeps
 * its place, empty.
 */
function gearBlock(it: InventoryItem, ui: GearUi): HTMLElement {
  const mine = ui.view.squad.find((s) => s.gun.key === it.key);
  const block = el('div', 'inv-gear');
  const grid = el('div', 'inv-equip');
  const blank = (): HTMLElement => el('span', 'inv-equip-blank');
  if (mine) {
    block.setAttribute('role', 'group');
    block.setAttribute('aria-label', `${it.name}, held by ${mine.name}`);
    grid.append(...ui.view.squad.map(blank));
    if (mine.uid !== null) {
      const b = button('Unequip', () => ui.move(it.key, 'stash'), 'inv-unequip');
      b.setAttribute('aria-label', `Unequip ${it.name} from ${mine.name}`);
      grid.append(b);
    }
    block.append(el('h4', 'inv-combine-label', `Held by ${mine.name}`), grid);
    return block;
  }
  const can = canDrag(ui.view, it.key);
  block.setAttribute('role', 'group');
  block.setAttribute('aria-label', `Equip ${it.name} on`);
  for (const s of ui.view.squad) {
    if (!can) {
      grid.append(blank());
      continue;
    }
    const b = button(s.name, () => ui.move(it.key, s.gun.key), 'inv-equip-on');
    b.setAttribute('aria-label', `Equip ${it.name} on ${s.name}`);
    b.dataset.defender = s.id;
    grid.append(b);
  }
  block.append(el('h4', 'inv-combine-label', 'Equip on…'), grid);
  return block;
}

/** What a bench survivor's buttons call (ID-242). */
export interface BenchUi {
  /** Opens the gun picker for survivor `id`. */
  change(id: string): void;
  /** Takes survivor `id`'s gun off: they go to the free pistol, the gun to the stash. */
  toStash(id: string): void;
}

/**
 * A bench survivor's buttons in the dock (ID-242): Change gun, and To stash while they hold a
 * stash gun, in the one row the squad's Equip row takes, so the dock keeps its height.
 */
function benchBlock(it: InventoryItem, who: Seat, ui: BenchUi): HTMLElement {
  const block = el('div', 'inv-gear');
  block.setAttribute('role', 'group');
  block.setAttribute('aria-label', `${it.name}, on the bench with ${who.name}`);
  const row = el('div', 'inv-bench-actions');
  const change = button('Change gun', () => ui.change(who.id), 'inv-bench-change btn-primary');
  change.setAttribute('aria-label', `Change ${who.name}'s gun`);
  row.append(change);
  if (who.uid !== null) {
    const off = button('To stash', () => ui.toStash(who.id), 'inv-bench-stash');
    off.setAttribute('aria-label', `Take ${it.name} off ${who.name}, to the stash`);
    row.append(off);
  }
  block.append(el('h4', 'inv-combine-label', `Held by ${who.name}`), row);
  return block;
}

/** What the Upgrade part of the details calls (ID-208). */
export interface UpgradeUi {
  /** Raises the gun `uid` one step. */
  run(uid: string): void;
}

/** After an upgrade the button ignores presses this long (ms), so a double tap buys one step. */
export const UPGRADE_LOCK_MS = 400;
export const UPGRADE_PISTOL = 'The free pistol can’t be upgraded.';
export const UPGRADE_NOT_GUN = 'Only guns can be upgraded.';
/** What the greyed button says (visible, not a tooltip) for the pistol and for a non-gun. */
export const UPGRADE_PISTOL_TEXT = 'Can’t upgrade the pistol';
export const UPGRADE_NOT_GUN_TEXT = 'Can’t upgrade: not a gun';

/**
 * The Upgrade part of a gun's details (ID-208), in the dock: its label and one button naming
 * the next step and its cost, greyed (with the Scrap short in its tooltip) when it can't be
 * pressed. Always there, so the dock keeps one shape: a gun it can't apply to has it greyed.
 */
function upgradeBlock(it: InventoryItem, ui: UpgradeUi): HTMLElement {
  const block = el('div', 'inv-upgrade');
  block.append(el('h4', 'inv-upgrade-label', 'Upgrade'));
  const offer = it.upgrade;
  const why = it.power === null ? UPGRADE_NOT_GUN : UPGRADE_PISTOL;
  // The greyed button for a gun it can't apply to says why in its text, so a touch screen
  // (no tooltips) reads it too.
  const b = button(
    offer ? offer.text : it.power === null ? UPGRADE_NOT_GUN_TEXT : UPGRADE_PISTOL_TEXT,
    () => {
      if (offer && !offer.disabled) ui.run(offer.uid);
    },
    'inv-upgrade-button',
  );
  b.disabled = !offer || offer.disabled;
  b.title = offer ? offer.title : why;
  // The full wording for a screen reader: the label is short for the dock.
  b.setAttribute(
    'aria-label',
    offer
      ? offer.title.startsWith(offer.full)
        ? offer.title
        : `${offer.full}. ${offer.title}`
      : `Upgrade: ${why}`,
  );
  block.append(b);
  return block;
}

/** What the Salvage part of the details calls (ID-207). */
export interface SalvageUi {
  /** Salvages the stash gun `uid`. */
  run(uid: string): void | Promise<void>;
}

/** After a salvage the button ignores presses this long (ms), so a double tap salvages one gun. */
export const SALVAGE_LOCK_MS = 400;
/** What the greyed button says (visible, not a tooltip) for a gun in hand, the pistol, a non-gun. */
export const SALVAGE_HELD_TEXT = 'Put it back in the stash first';
export const SALVAGE_PISTOL_TEXT = 'Can’t salvage the pistol';
export const SALVAGE_NOT_GUN_TEXT = 'Can’t salvage: not a gun';

/**
 * The Salvage part of a gun's details (ID-207), in the dock under Combine: one button naming
 * what it pays ("Salvage · +25 Scrap"). Always there, so the dock keeps one shape: for a gun in
 * hand, the pistol or a non-gun it is greyed and says why in its text (a touch screen has no
 * tooltips); a held gun's says to put it back in the stash first, as Combine does.
 */
function salvageBlock(it: InventoryItem, ui: SalvageUi): HTMLElement {
  const block = el('div', 'inv-salvage');
  const offer = it.salvage;
  const text = offer
    ? offer.text
    : it.power === null
      ? SALVAGE_NOT_GUN_TEXT
      : it.free
        ? SALVAGE_PISTOL_TEXT
        : SALVAGE_HELD_TEXT;
  const b = button(
    text,
    () => {
      if (offer) void ui.run(offer.uid);
    },
    'inv-salvage-button',
  );
  b.disabled = !offer;
  b.title = offer ? offer.full : `Salvage: ${text}`;
  b.setAttribute('aria-label', offer ? offer.full : `Salvage: ${text}`);
  block.append(b);
  return block;
}

/** The Select button's label (ID-215), and its label while ticking. */
export const SELECT_ON = 'Select';
export const SELECT_DONE = 'Done';
export const SELECT_NOTE = 'Tap guns to tick them, then salvage them together.';
export const SELECT_TITLE = 'Salvage several';
export const SELECT_NONE = 'Tick guns to salvage';
export const SELECT_HELD = 'A gun in hand can’t be ticked: put it back in the stash first.';
export const SELECT_NOT_GUN = 'Only guns can be salvaged.';
/** After a bulk salvage the button ignores presses this long (ms), as a single salvage's. */
export const SELECT_LOCK_MS = SALVAGE_LOCK_MS;

/** What the selection panel's buttons call (ID-215). */
export interface SelectUi {
  /** Ticks every gun of `rarity` the grid shows; unticks them when all already are. */
  pick: (rarity: Rarity) => void;
  /** Unticks everything. */
  clear: () => void;
  /** Salvages the ticked guns. */
  run: () => void;
}

/** The stash guns of `view` a bulk salvage can take: the shown guns with a Salvage (ID-215). */
export const tickable = (view: InventoryView): InventoryItem[] =>
  view.shown.filter((it) => it.salvage !== null && it.owned !== null);

/**
 * The details while Select is on (ID-215): how many are ticked, a quick pick per rarity (the
 * shown guns only, greyed when none shows), and in the dock Clear and one Salvage button
 * naming the count and the total. `ticked` holds slot keys; `scrap` caps the total.
 */
export function selectPanel(
  view: InventoryView,
  ticked: ReadonlySet<string>,
  scrap: number | undefined,
  ui: SelectUi,
): HTMLElement[] {
  const can = tickable(view);
  const on = can.filter((it) => ticked.has(it.key));
  const info = el('div', 'inv-details-info inv-select-info');
  scrollCue(info);
  // The count with Clear beside it, so the Salvage button has the dock's whole width.
  const head = el('div', 'inv-select-head');
  const clear = button('Clear', ui.clear, 'inv-select-clear');
  clear.disabled = on.length === 0;
  head.append(el('p', 'menu-note inv-select-count', `${on.length} ticked`), clear);
  info.append(el('p', 'inv-select-title', SELECT_TITLE), head);
  const picks = el('div', 'inv-select-picks');
  for (const r of RARITY_ORDER) {
    const of = can.filter((it) => it.rarity === r);
    const n = of.length;
    const name = RARITY_NAME[r];
    // Pressed once every one is ticked: a second tap unticks them.
    const all = n > 0 && of.every((it) => ticked.has(it.key));
    const b = button(`All ${name} · ${n}`, () => ui.pick(r), 'inv-select-pick');
    b.dataset.rarity = r;
    b.disabled = n === 0;
    b.setAttribute('aria-pressed', String(all));
    b.setAttribute('aria-label', `Tick all ${n} ${name} ${n === 1 ? 'gun' : 'guns'} shown`);
    picks.append(b);
  }
  info.append(picks);
  const dock = el('div', 'inv-dock inv-select-dock');
  const offer = bulkSalvageOffer(
    on.map((it) => it.owned!),
    scrap,
  );
  const go = button(
    on.length > 0 ? offer.text : SELECT_NONE,
    ui.run,
    'inv-salvage-button inv-select-salvage',
  );
  go.disabled = on.length === 0;
  const full = on.length > 0 ? offer.full : SELECT_NONE;
  go.title = full;
  go.setAttribute('aria-label', full);
  dock.append(go);
  return [info, dock];
}

/**
 * The details beside the grid for `it`, as two parts (ID-198): what it is, which scrolls
 * when long, and the dock pinned at the foot with its Equip on or Unequip when `gear` is
 * given (between hordes) and its Combine when `combine` is. The dock keeps one shape for
 * every gun, so no button moves between picks.
 */
export function detailsPanel(
  it: InventoryItem | null,
  combine?: { rows: readonly CombineRow[]; ui: CombineUi },
  gear?: GearUi,
  upgrade?: UpgradeUi,
  salvage?: SalvageUi,
  bench?: { who: Seat; ui: BenchUi },
): HTMLElement[] {
  const info = el('div', 'inv-details-info');
  scrollCue(info);
  if (!it) {
    info.append(el('p', 'menu-note', STASH_EMPTY));
    return [info];
  }
  const dock = el('div', 'inv-dock');
  if (gear) dock.append(gearBlock(it, gear));
  else if (bench) dock.append(benchBlock(it, bench.who, bench.ui));
  if (upgrade) dock.append(upgradeBlock(it, upgrade));
  const c = combine ? combineBlock(it, combine.rows, combine.ui) : null;
  // A confirm shows what goes and what comes in place of the gun's own lines.
  if (c?.confirm) info.append(c.confirm);
  else {
    // "Held by Ana." is said again by the dock's own heading: the phone shell keeps one.
    const where = el('p', 'menu-note inv-where', it.where);
    if (it.where.startsWith('Held by')) where.dataset.held = 'true';
    info.append(...facts(it), where);
  }
  if (c?.note) info.append(el('p', 'menu-note inv-combine-note', c.note));
  if (c) dock.append(c.dock);
  if (salvage) dock.append(salvageBlock(it, salvage));
  return dock.childElementCount > 0 ? [info, dock] : [info];
}
