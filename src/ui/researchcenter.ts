// The Research Center (ID-263): a chart of the Scrap upgrades, branches as rows and tiers
// left to right, with a detail panel beside it, in a window of its own (a camp window with
// two tabs, "Upgrades" and, since ID-284, "Ammo & throwables"). Browsing works any time; buying
// only between hordes. The buying rules live in core/techtree.ts; this file is the view. Text
// reaches the page only through textContent, and the connector lines are SVG built from the
// table's numbers.
import {
  TECH,
  TECH_IDS,
  TECH_TABS,
  TECH_GROUPS,
  type TechBranch,
  type TechGroup,
  type TechId,
  type TechTab,
} from '../core/techdata.ts';
import type { GameState } from '../core/game.ts';
import type { ModeProgress } from '../core/modes.ts';
import { blockCapOf, blocksOf, topTier } from '../core/cardblock.ts';
import { blockChoices, kitOf } from '../core/hordeonly.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { modeOpen, techOf, techReady, techState, unlocksOf } from '../core/techtree.ts';
import { blockPicker } from './cardblockpicker.ts';
import { createCampWindow } from './campwindow.ts';
import type { Answer } from './confirm.ts';
import { CAMP_KEYS, campKeyCap, el, thousands } from './hudbase.ts';
import {
  readLogisticsFolds,
  writeLogisticsFolds,
  type LogisticsFolds,
} from '../storage/settings.ts';
import type { SaveStorage } from '../storage/save.ts';
import { groupCount, groupOf, groupRows } from './logisticsgroups.ts';
import { ART_URLS, SKILL_ICON, techArt, type ArtId } from './sprites.ts';
import {
  ACTIVE_SKILL_NAME,
  MODE_NAME,
  refusalText,
  refusedText,
  type Refused,
  TECH_BRANCH_NAME,
  TECH_EFFECT,
  TECH_GROUP_NAME,
  TECH_NAME,
  TECH_SHORT,
} from './text/index.ts';

/** Why Research is greyed in a fight. */
export const RESEARCH_WAIT = 'Research between hordes';

/** Each tab's name (ID-284). */
const TAB_NAME: Readonly<Record<TechTab, string>> = {
  upgrades: 'Upgrades',
  kit: 'Ammo & throwables',
  skills: 'Skills',
  grades: 'Gun grades',
  logistics: 'Logistics',
};
const TABS = Object.keys(TECH_TABS) as TechTab[];

/** The nodes the tab shows, in table order (each tab counts and draws its own). */
export const tabNodes = (tab: TechTab): TechId[] =>
  TECH_IDS.filter((id) => (TECH_TABS[tab] as readonly TechBranch[]).includes(TECH[id].branch));

/** The tab's name with what is done: "Upgrades · 3/14", "Ammo & throwables · 0/15". */
export const tabLabel = (tab: TechTab, done: number, total: number): string =>
  `${TAB_NAME[tab]} · ${done}/${total}`;
export const upgradesLabel = (done: number, total: number): string =>
  tabLabel('upgrades', done, total);

/** The label of a tab for what the game has researched. */
const labelFor = (tab: TechTab, game: Pick<GameState, 'tech'>): string => {
  const nodes = tabNodes(tab);
  return tabLabel(tab, techOf(game).filter((id) => nodes.includes(id)).length, nodes.length);
};

/** The columns' headers (ID-284): the Upgrades tab's tiers, the other's Unlock then each Mk. */
const COLUMN_NAME: Readonly<Record<TechTab, readonly string[]>> = {
  upgrades: ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4'],
  kit: ['Unlock', 'Mk II', 'Mk III'],
  // Skills (ID-291): the skill's own tile, then each path's two tiers.
  skills: ['Skill', 'I', 'II'],
  grades: ['Legendary', 'Mythic'],
  // Logistics (ID-312): no headings, a node's numeral is its tier (the columns: `columnsOf`).
  logistics: [],
};

/** How many tier columns a tab draws: its headings, or (Logistics) its highest tier. */
const columnsOf = (tab: TechTab): number =>
  isLogistics(tab)
    ? Math.max(...tabNodes(tab).map((id) => TECH[id].tier))
    : COLUMN_NAME[tab].length;

/** The Logistics tab has no column headings and a group column before its branch names (ID-312). */
const isLogistics = (tab: TechTab): boolean => tab === 'logistics';
/** The first grid row and column a tab's nodes use: after the tier row and the branch-name column (and the group column). */
const firstRow = (tab: TechTab): number => (isLogistics(tab) ? 1 : 2);
const firstColumn = (tab: TechTab): number => (isLogistics(tab) ? 3 : 2);

/** The detail panel with no node picked (ID-345). */
export const NONE_PICKED = 'Pick a node to see what it does.';

/** Where the starting pick is made (ID-284), over the chart of the second tab. */
export const KIT_NOTE = 'Pick your starting ammo and throwable on the squad screen.';

/**
 * A node whose tier is its chart slot, not a step (ID-316): a tool. It needs nothing, and its meta line
 * names its group, never "Tier 3 · Tools".
 */
const isSlotNode = (id: TechId): boolean => TECH[id].branch === 'tools';

/** Card Block's nodes (ID-345): the three tiers of the Block row. */
const isBlockNode = (id: TechId): boolean => TECH[id].branch === 'block';

/** A Skills node's meta line (ID-291): the skill, then its path and tier ("Gunship Run · Readiness I"). */
function skillMeta(id: TechId): string {
  const node = TECH[id];
  const skill = node.branch.startsWith('gunship') ? 'Gunship Run' : 'Airstrike';
  return id === 'gunship' ? `${skill} · Unlock` : `${skill} · ${TECH_SHORT[id]}`;
}

/** The panel's meta line: the Ammo & throwables column, a slot node's group, else "Tier n · Branch". */
function metaLine(tab: TechTab, id: TechId): string {
  const node = TECH[id];
  if (tab === 'kit') return `${COLUMN_NAME.kit[node.tier - 1]!} · ${TECH_BRANCH_NAME[node.branch]}`;
  if (tab === 'skills') return skillMeta(id);
  if (isSlotNode(id)) {
    const group = TECH_GROUPS.find((g) => g.branches.includes(node.branch))!;
    return TECH_GROUP_NAME[group.id];
  }
  return `Tier ${node.tier} · ${TECH_BRANCH_NAME[node.branch]}`;
}

/** A node on the chart: ready (open and affordable), short of Scrap, bought, or locked. */
export type NodeState = 'done' | 'open' | 'short' | 'locked';

/**
 * The Growth rows (ID-315) show their nodes short ("Training II", "Patrols III", "Crafting I"): "Bargain Crafting II" wraps to two lines on a phone's 42 px rows under Linux fonts' wider
 * glyphs, and "Needs Bargain Crafting I" does not fit a 568 px node face.
 */
const SHORT_NAMED: ReadonlySet<TechBranch> = new Set([
  'field-training',
  'swift-patrols',
  'bargain-crafting',
  // Skills (ID-291): "Readiness I" says the row's path; the skill is the root tile's.
  'airstrike-ready',
  'airstrike-fire',
  'gunship-ready',
  'gunship-fire',
]);

/**
 * What a node's face says, and the state it is drawn in; never colour alone. Order as the buying
 * rules': researched, mode locked (a gun grade's, ID-305: its words are the refusal's), prerequisite, Scrap.
 */
export function nodeFace(
  game: Pick<GameState, 'tech' | 'stock' | 'cardBlock'> & ModeProgress,
  id: TechId,
): { state: NodeState; text: string } {
  const node = TECH[id];
  const base = techState(game, id);
  // Card Block (ID-334) shows its list's count once researched, on the highest tier owned (ID-345).
  if (base === 'done' && id === topTier(techOf(game)))
    return { state: 'done', text: `${blocksOf(game).length}/${blockCapOf(game)} blocked` };
  if (base === 'done') return { state: 'done', text: '✓ Researched' };
  if (node.mode !== undefined && !modeOpen(game, id))
    return { state: 'locked', text: refusalText({ code: 'tech-mode', mode: node.mode }) };
  if (base === 'locked')
    return {
      state: 'locked',
      text: `Needs ${node.needs.map((n) => (node.tier === 4 || SHORT_NAMED.has(node.branch) ? TECH_SHORT[n] : TECH_NAME[n])).join(' + ')}`,
    };
  if (game.stock.scrap < node.cost) {
    return {
      state: 'short',
      text: `${thousands(game.stock.scrap)}/${thousands(node.cost)} Scrap`,
    };
  }
  return { state: 'open', text: `${thousands(node.cost)} Scrap` };
}

/** The Research button for a node: its text, whether it is greyed, its tooltip, and the fight line. */
export interface ResearchOffer {
  text: string;
  disabled: boolean;
  title: string;
  /** Shown in words under the button in a fight (a tooltip never shows on a phone). */
  wait: string;
  /** Bought: the button gives way to a "✓ Researched" line. */
  hidden: boolean;
}

export function researchOffer(
  game: Pick<GameState, 'tech' | 'stock'> & ModeProgress,
  id: TechId,
  canBuy: boolean,
): ResearchOffer {
  const node = TECH[id];
  const face = nodeFace(game, id);
  if (face.state === 'done') return { text: '', disabled: true, title: '', wait: '', hidden: true };
  if (face.state === 'locked') {
    return { text: face.text, disabled: true, title: face.text, wait: '', hidden: false };
  }
  const short = face.state === 'short';
  return {
    text: `Research · ${face.text}`,
    disabled: !canBuy || short,
    title: !canBuy ? RESEARCH_WAIT : short ? `Needs ${thousands(node.cost)} Scrap` : '',
    wait: canBuy ? '' : RESEARCH_WAIT,
    hidden: false,
  };
}

/**
 * The confirm before a purchase; a Tier 3 or Tier 4 node repeats what it does, and so does every
 * node of the Ammo & throwables tab, the unlocks too, and Hand-loads (ID-284); and every Logistics node (ID-312).
 */
export const researchQuestion = (id: TechId, cost: number, scrap: number): string => {
  const node = TECH[id];
  const repeats =
    node.tier >= 3 ||
    id === 'hand-loads' ||
    (TECH_TABS.kit as readonly TechBranch[]).includes(node.branch) ||
    (TECH_TABS.skills as readonly TechBranch[]).includes(node.branch) ||
    (TECH_TABS.logistics as readonly TechBranch[]).includes(node.branch);
  const effect = repeats ? `${TECH_EFFECT[id]} ` : '';
  return `Research ${TECH_NAME[id]} for ${thousands(cost)} Scrap? ${effect}You have ${thousands(scrap)}.`;
};

/** What a purchase says once made. */
export const researchText = (id: TechId, cost: number, left: number): string =>
  `Researched ${TECH_NAME[id]} · ${thousands(cost)} Scrap spent, ${thousands(left)} left.`;

export interface ResearchState {
  game: GameState;
  /** Between hordes: buying is allowed. */
  canBuy: boolean;
  /** Closing resumes a fight. */
  resumes: boolean;
}

export interface ResearchOptions {
  state(): ResearchState;
  /** Buys node `id` (asks first, checks again after the answer); null when the player said no. */
  onResearch(id: TechId): Answer | Promise<Answer>;
  /** Card Block's chip (ID-334): blocks or unblocks card `id`, saved at once; refused in a fight. */
  onBlock(id: UpgradeId): { ok: true } | Refused;
  /** Where the Logistics groups' collapsed state is kept (ID-345), a browser setting outside the save. */
  storage?: SaveStorage | null;
  /** The window opened or closed (the rail's lit button follows). */
  onChange?: () => void;
}

export interface ResearchCenter {
  /** The top-bar button. */
  readonly button: HTMLButtonElement;
  /** The window's dialog: what the button controls. */
  readonly dialog: HTMLElement;
  isOpen(): boolean;
  open(from?: HTMLElement | null): void;
  close(): void;
  /** Re-reads the camp: the tab's count, the button's dot, and the chart when it is on show. */
  refresh(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A line-drawn flask, in the text colour. */
function flask(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'research-flask');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3M7.5 15h9',
  );
  svg.append(path);
  return svg;
}

/** A node's edge, in cell units: nodes sit inside their cell with a margin of about this much. */
const EDGE = 0.07;
/** How far apart the vertical trunks of the combo lines run in the gutter before the combo column. */
const TRUNK = 0.05;

/**
 * The connector lines, one per prerequisite, in a viewBox of one unit a cell (tiers by
 * branches). A Tier 1 to 3 line is straight. A Tier 4 combo's lines run at right angles and
 * through the gutters, never behind a node: a parent in the combo's own row runs straight; the
 * other leaves its parent's right edge, drops to the gap between two rows if it has to cross
 * the Tier 3 column, runs to its own vertical trunk in the gutter before Tier 4 (trunks
 * `TRUNK` apart, the line that goes furthest down on the left, so they don't merge) and enters
 * the combo from the left. A combo's lines are faint until its node is `active` (selected or
 * hovered); a researched source is solid, an open one dashed (the CSS).
 */
export function connectors(
  doc: Document,
  have: readonly TechId[] = [],
  active: TechId | null = null,
  tab: TechTab = 'upgrades',
  /** Only these rows (a Logistics group's, ID-345): the lines are drawn for a stretch of rows. */
  rows?: readonly TechBranch[],
): SVGSVGElement {
  const branches: readonly TechBranch[] = rows ?? TECH_TABS[tab];
  const nodes = tabNodes(tab).filter((id) => branches.includes(TECH[id].branch));
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'research-lines');
  svg.setAttribute('viewBox', `0 0 ${columnsOf(tab)} ${branches.length}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const rowOf = (id: TechId): number => branches.indexOf(TECH[id].branch);
  // The bent combo lines, deepest target first, each given its trunk.
  const bent = nodes
    .flatMap((id) =>
      TECH[id].tier === 4
        ? TECH[id].needs
            .filter((from) => rowOf(from) !== rowOf(id))
            .map((from) => [from, id] as const)
        : [],
    )
    .sort((p, q) => rowOf(q[1]) - rowOf(p[1]));
  const trunkOf = (from: TechId, to: TechId): number => {
    const i = bent.findIndex(([f, t]) => f === from && t === to);
    return 3 + (i - (bent.length - 1) / 2) * TRUNK;
  };
  for (const id of nodes) {
    const { needs, tier } = TECH[id];
    const row = rowOf(id);
    for (const from of needs) {
      const parent = TECH[from];
      // Gunship Run's unlock spans its pair of rows (ID-291): its lines leave from the pair's middle.
      const y1 = rowOf(from) + (tab === 'skills' && from === 'gunship' ? 1 : 0.5);
      const y2 = row + 0.5;
      let shape: SVGElement;
      if (tier < 4) {
        shape = doc.createElementNS(SVG_NS, 'line');
        shape.setAttribute('x1', String(parent.tier - 0.5));
        shape.setAttribute('x2', String(tier - 0.5));
        shape.setAttribute('y1', String(y1));
        shape.setAttribute('y2', String(y2));
      } else {
        shape = doc.createElementNS(SVG_NS, 'path');
        const x1 = parent.tier - EDGE;
        const x2 = tier - 1 + EDGE;
        let d = `M ${x1} ${y1}`;
        if (y1 !== y2) {
          const trunk = trunkOf(from, id);
          // Across the Tier 3 column (the parent is left of it): down its left gutter to the
          // gap between its row and the next, then along that gap.
          if (parent.tier < 3) d += ` H ${parent.tier} V ${Math.min(y1, y2) + 0.5} H ${trunk}`;
          else d += ` H ${trunk}`;
          d += ` V ${y2}`;
        }
        d += ` H ${x2}`;
        shape.setAttribute('d', d);
        shape.dataset.combo = 'true';
        shape.dataset.active = String(id === active || from === active);
      }
      shape.dataset.from = from;
      shape.dataset.to = id;
      // Solid once its source is researched.
      shape.dataset.done = String(have.includes(from));
      svg.append(shape);
    }
    // The Airstrike is free (ID-291): its I nodes need nothing, and a line from its fixed tile, always
    // researched, runs from the middle of its pair of rows.
    if (tab === 'skills' && tier === 2 && needs.length === 0) {
      const line = doc.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', '0.5');
      line.setAttribute('x2', String(tier - 0.5));
      line.setAttribute('y1', String(row - (row % 2) + 1));
      line.setAttribute('y2', String(row + 0.5));
      line.dataset.from = 'airstrike';
      line.dataset.to = id;
      line.dataset.done = 'true';
      svg.append(line);
    }
  }
  return svg;
}

export function createResearchCenter(root: HTMLElement, opts: ResearchOptions): ResearchCenter {
  const doc = root.ownerDocument;
  const win = createCampWindow(root);
  if (opts.onChange) win.onChange(opts.onChange);
  let drawn: { game: GameState; can: boolean } | null = null;
  /** The Logistics groups that are collapsed (ID-345), read once from this browser's storage. */
  const folds: LogisticsFolds = readLogisticsFolds(opts.storage ?? null);

  const button = el('button', 'research-button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  // Its key (ID-322): named in the title and to a screen reader, a cap on fine pointers.
  button.title = `Research (${CAMP_KEYS.research})`;
  button.setAttribute('aria-keyshortcuts', CAMP_KEYS.research);
  const dot = el('span', 'research-dot');
  dot.setAttribute('aria-hidden', 'true');
  dot.hidden = true;
  button.append(
    flask(doc),
    el('span', 'research-label', 'Research'),
    dot,
    campKeyCap(doc, CAMP_KEYS.research),
  );
  button.setAttribute('aria-label', 'Research');
  button.addEventListener('click', () => win.open('upgrades', button));
  root.append(button);

  /** One tab: its chart (its own nodes, rows and columns), detail panel and status line. */
  interface View {
    tab: TechTab;
    nodes: TechId[];
    pane: HTMLElement;
    chart: HTMLElement;
    detail: HTMLElement;
    scroll: HTMLElement;
    status: HTMLElement;
    selected: TechId | null;
    /** The first node has been picked for the tab (later, no node is a choice: a collapsed group's, ID-345). */
    seeded: boolean;
    /** Card Block's picker (ID-334, the Logistics tab only) and whether it is on show instead of the chart. */
    picker: HTMLElement | null;
    picking: boolean;
  }
  const views = {} as Record<TechTab, View>;
  for (const tab of TABS) {
    const pane = el('div', 'research-body');
    const chart = el('div', 'research-chart');
    chart.dataset.tab = tab;
    chart.setAttribute('role', 'group');
    chart.setAttribute(
      'aria-label',
      tab === 'kit'
        ? 'Ammo and throwables chart'
        : tab === 'grades'
          ? 'Gun grades chart'
          : tab === 'logistics'
            ? 'Logistics chart'
            : tab === 'skills'
              ? 'Skills chart'
              : 'Upgrade chart',
    );
    const detail = el('section', 'research-detail');
    detail.setAttribute('aria-live', 'polite');
    // The chart scrolls sideways in a narrow window, the detail panel stays put.
    const scroll = el('div', 'research-scroll');
    if (tab === 'kit') scroll.append(el('p', 'menu-note research-kit-note', KIT_NOTE));
    scroll.append(chart);
    // Card Block's picker takes the pane's place while it is open (ID-334).
    const picker = tab === 'logistics' ? el('div', 'research-block-pane') : null;
    if (picker) picker.hidden = true;
    pane.append(scroll, detail, ...(picker ? [picker] : []));
    // A fade at the chart's inline end while more of it is out of sight (a phone).
    const cue = (): void => {
      scroll.dataset.more = String(scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 2);
    };
    scroll.addEventListener('scroll', cue);
    doc.defaultView?.addEventListener('resize', cue);
    const status = el('p', 'menu-note inv-status research-status');
    status.setAttribute('role', 'status');
    views[tab] = {
      tab,
      nodes: tabNodes(tab),
      pane,
      chart,
      detail,
      scroll,
      status,
      selected: null,
      seeded: false,
      picker,
      picking: false,
    };
  }
  const say = (v: View, text: string, refused = false): void => {
    if (refused) v.status.dataset.tone = 'refused';
    else delete v.status.dataset.tone;
    v.status.textContent = text;
  };

  function pick(v: View, id: TechId): void {
    v.selected = id;
    draw(v);
    v.chart.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus({ preventScroll: true });
  }

  /** Lights the combo lines that touch a node; the rest stay faint. */
  function mark(v: View, id: TechId | null): void {
    for (const l of v.chart.querySelectorAll<SVGElement>('[data-combo]')) {
      l.dataset.active = String(id !== null && (l.dataset.from === id || l.dataset.to === id));
    }
  }

  /**
   * A node's second line. "Needs " and the " Scrap" unit are spans of their own, so the phone
   * shell can leave them out of a 96 px node (the words read the same on every other screen).
   */
  function faceEl(text: string): HTMLElement {
    const face = el('span', 'research-node-face');
    const lead = text.startsWith('Needs ') ? 'Needs ' : '';
    const unit = text.endsWith(' Scrap') ? ' Scrap' : '';
    const mid = text.slice(lead.length, text.length - unit.length);
    face.append(
      ...(lead ? [el('span', 'research-face-lead', lead)] : []),
      mid,
      ...(unit ? [el('span', 'research-face-unit', unit)] : []),
    );
    return face;
  }

  /**
   * A node's picture (ID-298): a box that dims with the node's state (the wrapper, so a
   * picture with a filter of its own, the Tar Moat's, keeps it) around the sprite. Decorative:
   * the name and the state words say it all.
   */
  function artEl(id: TechId, state: NodeState): HTMLElement {
    const box = artBox(techArt(id), state);
    // A gun grade's plate takes its grade's colour (ID-305).
    if (TECH[id].branch === 'grades') box.dataset.grade = id.slice('grade-'.length);
    return box;
  }

  /** The picture box for `art`, dimmed by `state`. */
  function artBox(art: ArtId, state: NodeState): HTMLElement {
    const box = el('span', 'research-art');
    box.dataset.art = art;
    box.dataset.state = state;
    box.setAttribute('aria-hidden', 'true');
    const img = doc.createElement('img');
    img.className = 'research-art-img';
    img.alt = '';
    img.decoding = 'sync';
    img.draggable = false;
    img.src = ART_URLS[art]!;
    box.append(img);
    return box;
  }

  /**
   * The Airstrike's root tile on the Skills chart (ID-291): free from the start, so shown researched, not a
   * node (no button, not counted, not selectable), across its pair of rows with a line to each path.
   */
  function freeSkillTile(row: number): HTMLElement {
    const tile = el('div', 'research-node research-fixed');
    tile.dataset.state = 'done';
    tile.dataset.fixed = 'airstrike';
    // The lines land on it by id, as on a node.
    tile.dataset.id = 'airstrike';
    tile.style.gridRow = `${row} / span 2`;
    tile.style.gridColumn = '2';
    tile.setAttribute('role', 'group');
    tile.setAttribute('aria-label', 'Airstrike, free, researched');
    tile.append(
      artBox(SKILL_ICON.airstrike, 'done'),
      el('span', 'research-node-name', ACTIVE_SKILL_NAME.airstrike),
      faceEl('✓ Free'),
    );
    return tile;
  }

  /** One node's button, in grid row `gridRow`. */
  function nodeButton(v: View, game: GameState, id: TechId, gridRow: number): HTMLElement {
    const node = TECH[id];
    const face = nodeFace(game, id);
    const b = el('button', 'research-node');
    b.type = 'button';
    b.dataset.id = id;
    b.dataset.state = face.state;
    // A Tier 4 combo: its edge is purple, as its lines are.
    // (A tool's tier is its chart slot, ID-318: slot 4 is no combo.)
    if (node.tier === 4 && node.branch !== 'tools') b.dataset.combo = 'true';
    b.style.gridRow = String(gridRow);
    b.style.gridColumn = String(node.tier + firstColumn(v.tab) - 1);
    b.setAttribute('aria-pressed', String(id === v.selected));
    b.append(
      artEl(id, face.state),
      el(
        'span',
        'research-node-name',
        SHORT_NAMED.has(node.branch) ? TECH_SHORT[id] : TECH_NAME[id],
      ),
      faceEl(face.text),
    );
    // The short name is not the node's whole name: a screen reader hears the whole one.
    if (SHORT_NAMED.has(node.branch))
      b.setAttribute('aria-label', `${TECH_NAME[id]}, ${face.text}`);
    // A face clipped by its node (a long "Needs …" line) is whole in the tooltip.
    if (!SHORT_NAMED.has(node.branch)) b.title = `${TECH_NAME[id]}, ${face.text}`;
    b.addEventListener('click', () => pick(v, id));
    // A combo's lines light up while its node (or a parent) is hovered or focused.
    for (const on of ['pointerenter', 'focus'] as const) b.addEventListener(on, () => mark(v, id));
    for (const off of ['pointerleave', 'blur'] as const)
      b.addEventListener(off, () => mark(v, v.selected));
    return b;
  }

  /**
   * A Logistics group's label (ID-345): a real button, with its name, a chevron and (folded) its count
   * ("Card pick · 4/8"). Expanded, it sits in the group column over the group's rows; folded, it is the
   * group's one short row.
   */
  function groupButton(
    v: View,
    game: GameState,
    g: ReturnType<typeof groupRows>['groups'][number],
  ): HTMLElement {
    const { done, total } = groupCount(g.id, techOf(game));
    const b = el('button', 'research-group');
    b.type = 'button';
    b.dataset.group = g.id;
    b.setAttribute('aria-expanded', String(!g.folded));
    b.setAttribute('aria-label', `${TECH_GROUP_NAME[g.id]}, ${done} of ${total} researched`);
    b.style.gridRow = `${g.row} / span ${g.span}`;
    b.style.gridColumn = g.folded ? `1 / span ${columnsOf(v.tab) + 2}` : '1';
    const chevron = el('span', 'research-group-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    b.append(el('span', 'research-group-name', TECH_GROUP_NAME[g.id]));
    if (g.folded) b.append(el('span', 'research-group-count', ` · ${done}/${total}`));
    b.append(chevron);
    b.addEventListener('click', () => fold(v, g.id));
    return b;
  }

  /** Collapses or expands a Logistics group; the panel empties if it held the selected node. */
  function fold(v: View, id: TechGroup): void {
    folds[id] = !folds[id];
    writeLogisticsFolds(opts.storage ?? null, folds);
    if (folds[id] && v.selected !== null && groupOf(v.selected) === id) v.selected = null;
    draw(v);
    v.chart.querySelector<HTMLElement>(`[data-group="${id}"]`)?.focus({ preventScroll: true });
  }

  /** The Logistics chart (ID-345): each group's rows under its button, a collapsed group one short row. */
  function drawLogistics(v: View, game: GameState): void {
    const { groups, tracks } = groupRows(folds);
    const nodes: Element[] = [];
    for (const g of groups) {
      nodes.push(groupButton(v, game, g));
      if (g.folded) continue;
      // The lines of a group are one layer over its rows (every row of a layer is the same height).
      const lines = connectors(doc, techOf(game), v.selected, v.tab, g.branches);
      lines.style.gridArea = `${g.row} / 3 / ${g.row + g.span} / ${columnsOf(v.tab) + 3}`;
      nodes.push(lines);
      g.branches.forEach((branch, i) => {
        const row = g.row + i;
        const label = el('span', 'research-branch', TECH_BRANCH_NAME[branch]);
        label.style.gridRow = String(row);
        label.style.gridColumn = '2';
        nodes.push(label);
        for (const id of v.nodes.filter((t) => TECH[t].branch === branch))
          nodes.push(nodeButton(v, game, id, row));
      });
    }
    // The rows are as tall as a row or a folded head (the CSS's custom properties), and a chart with a
    // group folded has the room for taller rows.
    v.chart.style.gridTemplateRows = tracks
      .map((t) => (t === 'head' ? 'var(--logi-head)' : 'var(--logi-row)'))
      .join(' ');
    v.chart.dataset.folded = String(groups.some((g) => g.folded));
    v.chart.replaceChildren(...nodes);
    v.scroll.dispatchEvent(new Event('scroll'));
  }

  function drawChart(v: View, game: GameState): void {
    if (isLogistics(v.tab)) return drawLogistics(v, game);
    const branches: readonly TechBranch[] = TECH_TABS[v.tab];
    const nodes: Element[] = [connectors(doc, techOf(game), v.selected, v.tab)];
    COLUMN_NAME[v.tab].forEach((name, i) => {
      const head = el('span', 'research-tier', name);
      head.style.gridColumn = String(i + 2);
      nodes.push(head);
    });
    branches.forEach((branch, row) => {
      const label = el('span', 'research-branch', TECH_BRANCH_NAME[branch]);
      label.style.gridRow = String(row + firstRow(v.tab));
      nodes.push(label);
      // A row with no unlock (Piercing Rounds, ID-296): a muted dash, not a node, not announced.
      if (
        v.tab === 'kit' &&
        !v.nodes.some((t) => TECH[t].branch === branch && TECH[t].tier === 1)
      ) {
        const none = el('span', 'research-empty', '—');
        none.setAttribute('aria-hidden', 'true');
        none.style.gridRow = String(row + 2);
        none.style.gridColumn = '2';
        nodes.push(none);
      }
      for (const id of v.nodes.filter((t) => TECH[t].branch === branch)) {
        const b = nodeButton(v, game, id, row + firstRow(v.tab));
        // Gunship Run's unlock is the root of both its rows (ID-291).
        if (id === 'gunship') b.style.gridRow = `${row + firstRow(v.tab)} / span 2`;
        nodes.push(b);
      }
    });
    // First, so the chart's last node is one a click selects.
    if (v.tab === 'skills') nodes.unshift(freeSkillTile(firstRow(v.tab)));
    v.chart.replaceChildren(...nodes);
    v.scroll.dispatchEvent(new Event('scroll'));
  }

  function drawDetail(v: View, game: GameState, can: boolean): void {
    // No node picked (the one picked sat in a group that was collapsed, ID-345): the panel is empty.
    if (v.selected === null) {
      v.detail.replaceChildren(el('p', 'research-none', NONE_PICKED));
      return;
    }
    const node = TECH[v.selected];
    const have = techOf(game);
    const needs = el('p', 'research-needs');
    // A Mk II with no unlock before it (Piercing Rounds, ID-296) is open from the start.
    // A gun grade also needs its mode unlocked (ID-305), named as a need of its own.
    const needParts: [boolean, string][] = node.needs.map((n) => [have.includes(n), TECH_NAME[n]]);
    if (node.mode !== undefined)
      needParts.push([modeOpen(game, v.selected), `${MODE_NAME[node.mode]} unlocked`]);
    if (needParts.length === 0)
      needs.textContent =
        node.tier > 1 || isSlotNode(v.selected) ? 'Open from the start' : 'Needs: nothing';
    else {
      needs.append('Needs: ');
      needParts.forEach(([done, name], i) => {
        if (i > 0) needs.append(' + ');
        // The parent still missing is bold, so the one to get next stands out.
        needs.append(
          el(done ? 'span' : 'strong', 'research-parent', `${done ? '✓' : '○'} ${name}`),
        );
      });
    }
    const next = unlocksOf(v.selected);
    const unlocks = el(
      'p',
      'research-unlocks',
      next.length === 0
        ? 'Unlocks: nothing yet'
        : `Unlocks: ${next.map((t) => TECH_NAME[t]).join(', ')}`,
    );
    const offer = researchOffer(game, v.selected, can);
    const parts: HTMLElement[] = [
      artEl(v.selected, nodeFace(game, v.selected).state),
      el('h3', 'research-name', TECH_NAME[v.selected]),
      el('p', 'research-meta', metaLine(v.tab, v.selected)),
      el('p', 'research-effect', TECH_EFFECT[v.selected]),
      needs,
      unlocks,
    ];
    if (offer.hidden) {
      parts.push(el('p', 'research-done', '✓ Researched'));
      if (isBlockNode(v.selected)) {
        const choose = el(
          'button',
          'hud-button btn-primary research-go research-choose',
          'Choose cards',
        );
        choose.type = 'button';
        choose.addEventListener('click', () => {
          v.picking = true;
          draw(v);
          v.picker
            ?.querySelector<HTMLElement>('.research-block-chip')
            ?.focus({ preventScroll: true });
        });
        parts.push(choose);
      }
    } else {
      const go = el('button', 'hud-button btn-primary research-go', offer.text);
      go.type = 'button';
      go.disabled = offer.disabled;
      go.title = offer.title;
      const id = v.selected;
      go.addEventListener('click', () => void buy(v, id));
      parts.push(go);
      if (offer.wait) parts.push(el('p', 'research-wait', offer.wait));
    }
    v.detail.replaceChildren(...parts);
  }

  /** Each tab's name with its count. */
  function relabel(game: GameState): void {
    for (const tab of TABS) win.relabel(tab, labelFor(tab, game));
  }

  /** Card Block's picker (ID-334) in place of the chart and panel: its rows are the next fight's pool. */
  function drawPicker(v: View, game: GameState, can: boolean): void {
    const kit = Object.values(kitOf(game));
    const blocked = blocksOf(game);
    v.picker!.replaceChildren(
      blockPicker(doc, {
        rows: blockChoices(game),
        cap: blockCapOf(game),
        locked: !can,
        starting: kit.some((c) => blocked.includes(c)),
        onToggle: (card) => pressChip(v, card),
        onDone: () => closePicker(v),
      }),
    );
  }

  function pressChip(v: View, card: UpgradeId): void {
    const r = opts.onBlock(card);
    say(v, r.ok ? '' : refusedText(r), !r.ok);
    draw(v);
    v.picker
      ?.querySelector<HTMLElement>(`[data-card="${CSS.escape(card)}"]`)
      ?.focus({ preventScroll: true });
  }

  function closePicker(v: View): void {
    v.picking = false;
    say(v, '');
    draw(v);
    v.detail.querySelector<HTMLElement>('.research-choose')?.focus({ preventScroll: true });
  }

  function draw(v: View): void {
    const { game, canBuy } = opts.state();
    drawn = { game, can: canBuy };
    // First time on show: the first node that can be bought, else the first node.
    // Only a node whose group is not folded (ID-345) is picked; with none showing, the panel is empty.
    const shown = v.nodes.filter((id) => !isLogistics(v.tab) || !folds[groupOf(id)]);
    if (!v.seeded) {
      v.selected = shown.find((id) => techState(game, id) === 'open') ?? shown[0] ?? null;
      v.seeded = true;
    }
    if (v.selected !== null && !shown.includes(v.selected)) v.selected = null;
    drawChart(v, game);
    drawDetail(v, game, canBuy);
    // The picker shows only while Card Block is researched (a reload or a test seed may drop it).
    const picking = v.picking && blockCapOf(game) > 0;
    v.picking = picking;
    v.scroll.hidden = picking;
    v.detail.hidden = picking;
    v.pane.dataset.picker = String(picking);
    if (v.picker) {
      v.picker.hidden = !picking;
      if (picking) drawPicker(v, game, canBuy);
    }
    relabel(game);
  }

  async function buy(v: View, id: TechId): Promise<void> {
    const answer = await opts.onResearch(id);
    if (answer === null) return;
    say(v, answer.ok ? answer.text : refusedText(answer), !answer.ok);
    if (win.isOpen()) draw(v);
  }

  /** The tab on show, or null with the window closed. */
  const shownView = (): View | null => {
    const id = win.current();
    return id !== null && Object.hasOwn(views, id) ? views[id as TechTab] : null;
  };

  const game0 = opts.state().game;
  for (const tab of TABS) {
    const v = views[tab];
    win.add({
      id: tab,
      label: labelFor(tab, game0),
      panel: v.pane,
      status: v.status,
      button,
      show() {
        say(v, '');
        draw(v);
        win.setResumes(opts.state().resumes);
      },
      hide() {
        v.picking = false;
      },
      // Esc steps back out of Card Block's picker first (ID-334).
      escape() {
        if (!v.picking) return false;
        closePicker(v);
        return true;
      },
    });
  }

  return {
    button,
    dialog: win.dialog,
    isOpen: () => win.isOpen(),
    open(from) {
      win.open('upgrades', from);
    },
    close: () => win.close(),
    refresh() {
      const { game, canBuy, resumes } = opts.state();
      const ready = techReady(game) && canBuy;
      dot.hidden = !ready;
      const name = ready ? 'Research, an upgrade is affordable' : 'Research';
      if (button.getAttribute('aria-label') !== name) {
        button.setAttribute('aria-label', name);
        button.title = `${name} (${CAMP_KEYS.research})`;
      }
      button.dataset.ready = String(ready);
      relabel(game);
      const v = shownView();
      if (!v) return;
      win.setResumes(resumes);
      if (drawn && game === drawn.game && canBuy === drawn.can) return;
      draw(v);
    },
  };
}
