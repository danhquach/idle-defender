// The Roster (ID-086, reworked by ID-108): a top-bar button that opens the camp window
// (ID-183, campwindow.ts) on its compact Roster tab: "Best gun for everyone" in the
// window's header, one row of squad tabs (portrait, name, level, profession), the
// selected survivor beside their gun slot, and one panel that
// is either their details (ID-146, ID-149: what the level and the profession give, and every
// stat split into the two) or "Choose a gun". A gun is compared with the one
// held before it is equipped. The bench (ID-147) has its own row of tabs under the squad's:
// between hordes a survivor moves between the two, unless they are resting; "Best squad"
// and "Auto" (ID-154) on the squad's label row pick the strongest fit six. Survivors away
// on a World map patrol have a row of their own under the bench's (ID-230). Like the
// Inventory, the field goes inert behind it and an open Roster holds a fight. Text reaches
// the page only through textContent.
import { baseOf, isOwned, type Held } from '../core/armoury.ts';
import { classOf } from '../core/traits.ts';
import { JOBS, type GunClass, type Rarity } from '../core/data.ts';
import type { GameState, RosterDefender } from '../core/game.ts';
import {
  combinePartners,
  isFit,
  letGoLock,
  restOf,
  squadCap,
  squadOf,
  handWorth,
  squadSpec,
  stashCap,
  type GunMove,
  type GunWorthGame,
  type SquadMoves,
} from '../core/hordeonly.ts';
import { patrolOf, type MapPatrol } from '../core/scout.ts';
import { startingHp } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { fieldMaxHp, jobFits, levelOf, maxHpOf, survivorDps } from '../core/stats.ts';
import { bestUpgrade, gunCompare, gunName, gunTiles, heldGunOf, rarityOf } from './gunpick.ts';
import {
  createCampWindow,
  onScreen,
  shortLabel,
  shortOffer,
  type CampWindow,
} from './campwindow.ts';
import { isShortTouch, watchShortTouch } from './landscape.ts';
import type { Answer } from './confirm.ts';
import { BEST_GUN_KEY, CAMP_KEYS, campKeyCap, dpsCaption, el } from './hudbase.ts';
import {
  AUTO_BEST_GUN_LABEL,
  AUTO_GUNS_HINT,
  AUTO_GUNS_OFF,
  AUTO_GUNS_ON,
  BEST_GUNS,
  BEST_GUNS_LEAD,
  BEST_GUNS_TAIL,
  bestGunsLine,
  movesText,
} from './hudsquad.ts';
import { autoBestGunOf } from '../core/autobestgun.ts';
import { techOf } from '../core/techtree.ts';
import { shortCount } from './hudstatus.ts';
import { slotOffer } from './hudoffers.ts';
import { GUNS_WAIT } from './invview.ts';

import {
  JOB_SHORT,
  jobInfo,
  NO_BONUS,
  NONE,
  statRows,
  type FieldMember,
  type StatRow,
} from './jobtext.ts';
import {
  MAP_GUN_AWAY,
  patrolGroupLabel,
  patrolMission,
  patrolName,
  patrolsShown,
  patrolTime,
} from './maptext.ts';
import { readRosterFolds, writeRosterFold } from '../storage/settings.ts';
import type { SaveStorage } from '../storage/save.ts';
import { classBadge, classChip } from './classicon.ts';
import { gradePip } from './gradepip.ts';
import { className, classLine, levelText, matchupsOpen } from './statlines.ts';
import { ART_URLS, avatarOf, GUN_ICON, type ArtId, type GunId } from './sprites.ts';
import { railIcon } from './railicon.ts';
import {
  lockText,
  refusedText,
  type Refused,
  heldName,
  restLabel,
  JOB_NAME,
  WEAPON_NAME,
  roleOf,
} from './text/index.ts';

/** One survivor's tab on the Roster. */
export interface RosterTile {
  id: string;
  name: string;
  level: number;
  /** Their profession (ID-149): "Hunter"; `jobShort` where room is short. */
  job: string;
  jobShort: string;
  /**
   * "HP 105/105", or "HP 58/105 · patched up" (ID-155); "Injured", "Down" or "Resting: 1 horde" (ID-147) in place of it when they
   * can't fight.
   */
  health: string;
  down: boolean;
  /** Out on a World map patrol (ID-219): away, shown plainly, not as hurt. */
  away: boolean;
  /** On the bench (ID-147), not in the squad. */
  bench: boolean;
  /** Hordes left to rest (ID-147); 0 when fit. */
  rest: number;
  /** "Military Rifle"; the free pistol is "Pistol". */
  gun: string;
  /** "Lv 3 Military Rifle" / "Pistol" (ID-180), for the tab's label. */
  gunFull: string;
  /** The held gun's icon (ID-180). */
  gunIcon: ArtId;
  /** Their DPS with it, as the gun slot shows (ID-152), "17.2". */
  dps: string;
  /** The same DPS as the card prints it (ID-259): `cardDps`, at most five characters. */
  dpsCard: string;
  /**
   * A fighting job holding one of its guns (ID-149), so the profession's bonus works: the
   * card's ★ (ID-180), as the gun picker marks it.
   */
  fits: boolean;
  rarity: Rarity;
  /** The held gun's class (ID-254), for the badge on its tile; null when it has none. */
  cls: GunClass | null;
  art: ArtId;
}

/** A camp as the Roster reads it: the squad, and the bench if there is one (ID-147). */
type Camp = Pick<GameState, 'roster' | 'slots' | 'map'> & { reserve?: readonly RosterDefender[] };

/**
 * The Roster's tabs for `game` at `now`: the squad in roster order, then the bench (ID-147),
 * the fit first so the ones to pick come before the resting (each part in bench order).
 * In a fight (`fight`), HP is the fight's and a survivor down in it is marked "Down";
 * between hordes HP is full, one resting for hordes is "Resting: N hordes", and one still
 * resting by the clock (an older camp save) is "Injured".
 */
export function rosterTiles(game: Camp, now: number, fight: HordeState | null): RosterTile[] {
  const bench = new Set((game.reserve ?? []).map((d) => d.id));
  const reserve = game.reserve ?? [];
  // Out on a patrol (ID-219) after the fit, before the resting; drawn in their own row (ID-230).
  const away = (d: RosterDefender): boolean => patrolOf(game, d.id) !== null;
  const ordered = [
    ...reserve.filter((d) => isFit(d) && !away(d)),
    ...reserve.filter(away),
    ...reserve.filter((d) => !isFit(d) && !away(d)),
  ];
  const squad = squadOf(game);
  // A Chef's HP is there when the squad takes the field (ID-408), so the tab says so already.
  const chefHp = fieldMaxHp(squad);
  return [...game.roster, ...ordered].map((d) => {
    const extra = squad.some((s) => s.id === d.id) ? chefHp : 0;
    const held = heldGunOf(d);
    // One figure, printed two ways: in full for the label, short on the card (ID-259).
    const power = survivorDps(squadSpec(d), held);
    const inFight = fight?.defenders.find((f) => f.id === d.id);
    const downInFight = fight?.injured.some((i) => i.defender.id === d.id) ?? false;
    const resting = d.injuredUntil !== null && d.injuredUntil > now;
    const out = patrolOf(game, d.id);
    let health: string;
    // Where and until when are said once, on the patrol's block (ID-234).
    if (out) health = 'On patrol';
    else if (inFight) health = `HP ${Math.max(0, Math.ceil(inFight.hp))}/${inFight.maxHp}`;
    else if (downInFight) health = 'Down';
    else if (!isFit(d)) health = restLabel(restOf(d));
    else if (resting) health = 'Injured';
    // Patched up after being downed (ID-155): the HP they start the next horde at.
    else if (d.startHp !== undefined) {
      health = `HP ${startingHp(maxHpOf(d), d.startHp) + extra}/${maxHpOf(d) + extra} · patched\u00a0up`;
    } else health = `HP ${maxHpOf(d) + extra}/${maxHpOf(d) + extra}`;
    return {
      id: d.id,
      name: d.name,
      level: levelOf(d.xp).level,
      job: JOB_NAME[d.job],
      jobShort: JOB_SHORT[d.job],
      health,
      down: out === null && !inFight && (downInFight || resting || !isFit(d)),
      away: out !== null,
      bench: bench.has(d.id),
      rest: restOf(d),
      gun: heldName(held),
      gunFull: gunName(held),
      gunIcon: GUN_ICON[baseOf(held) as GunId],
      dps: power.toFixed(1),
      dpsCard: cardDps(power),
      fits: JOBS[d.job].kind === 'fight' && jobFits(d.job, held),
      rarity: rarityOf(held),
      cls: classOf(held),
      art: avatarOf(d),
    };
  });
}

function avatar(art: ArtId, className: string, hurt = false): HTMLElement {
  // Decoration only: the name is right beside it.
  const frame = el('div', className);
  // Injured (ID-220): greyed, with a bandage across the corner (the words say it too).
  frame.classList.toggle('roster-avatar-hurt', hurt);
  const img = el('img', 'roster-avatar-img');
  img.alt = '';
  // No URL, no request: an empty src would fetch the page itself.
  const url = ART_URLS[art];
  if (url) img.src = url;
  frame.append(img);
  if (hurt) {
    const bandage = el('span', 'roster-bandage');
    bandage.setAttribute('aria-hidden', 'true');
    frame.append(bandage);
  }
  return frame;
}

/**
 * A gun's icon on its rarity's tint (ID-092, ID-180), so the dark gun art reads: the gun
 * slot's, and each tab's (`extra` class).
 */
function gunIcon(rarity: Rarity, art: ArtId, extra = ''): HTMLElement {
  const icon = el('span', `rv-gico${extra ? ` ${extra}` : ''}`);
  icon.dataset.rarity = rarity;
  const url = ART_URLS[art];
  if (url) {
    const img = el('img', 'rv-gico-img');
    img.alt = '';
    img.src = url;
    icon.append(img);
  }
  const pip = gradePip(rarity);
  if (pip) icon.append(pip);
  return icon;
}

export interface RosterOptions {
  /** Where the Bench and Details folds are kept (ID-256); none keeps them for this visit only. */
  storage?: SaveStorage | null;
  /**
   * The camp now, the fight under way if any, whether guns can be changed, and whether
   * closing resumes a fight (Close label).
   */
  state: () => {
    game: Pick<GameState, 'roster' | 'armoury' | 'autoSquad'> &
      Partial<
        Pick<
          GameState,
          | 'slots'
          | 'stock'
          | 'map'
          | 'medicine'
          | 'mode'
          | 'modes'
          | 'hordeNumber'
          | 'themes'
          | 'tech'
          | 'autoBestGun'
        >
      > & {
        reserve?: readonly RosterDefender[];
      };
    fight: HordeState | null;
    canGear: boolean;
    resumes: boolean;
  };
  /** Equip: give survivor `id` the free pistol ('pistol') or the stash gun with uid `choice`. */
  onEquip: (id: string, choice: string) => { ok: true } | Refused;
  /** Move survivor `id` between the squad and the bench (ID-147), or why not. */
  onToggleSquad: (id: string) => { ok: true } | Refused;
  /** Treat resting survivor `id` with 1 Medicine (ID-220, between hordes), or why not. */
  onTreat?: (id: string) => { ok: true } | Refused;
  /**
   * Let survivor `id` go for good (ID-150), after the app's confirm (ID-191, answered by the
   * player, so it may take a while): what to say once they have gone, why not, or null when
   * the player said no.
   */
  onLetGo: (id: string) => Answer | Promise<Answer>;
  /**
   * Survivor `keeper` takes in `fed` of the same profession (ID-170), after the app's
   * confirm: what to say once done, why not, or null when the player said no.
   */
  onCombine: (keeper: string, fed: string) => Answer | Promise<Answer>;
  /**
   * Buys the next squad slot (ID-179, between hordes), after the app's confirm: what to say
   * once bought, why not, or null when the player said no. Without it the button does nothing.
   */
  onBuySquad?: () => Answer | Promise<Answer>;
  /** "Best gun for everyone": the guns handed out, or why not. */
  onBestGuns: () => { ok: true; moves: GunMove[] } | Refused;
  /** "Best squad" (ID-154): who moved, or why not. */
  onBestSquad: () => { ok: true; moves: SquadMoves } | Refused;
  /** "Auto" ticked or unticked (ID-154): who the tick moved, or why not. */
  onAutoSquad: (on: boolean) => { ok: true; moves: SquadMoves } | Refused;
  /** Auto Best Gun's switch (ID-319): saved at once; the switch shows only once the node is researched. */
  onAutoBestGun?: (on: boolean) => { ok: true } | Refused;
}

export interface Roster {
  isOpen(): boolean;
  /**
   * Opens on survivor `id`'s level (the first survivor without one); closing gives the keyboard back to `from` (what was clicked), else to what had it.
   */
  open(id?: string, from?: HTMLElement, opts?: { guns?: boolean }): void;
  /** Closes at once. */
  close(): void;
  /** Re-reads the camp: call when it changes. */
  refresh(): void;
  /** Once a second (ID-234): the patrols' countdowns; a redraw when one comes back. */
  tick(now: number): void;
}

/**
 * The Roster button, top-right left of the Inventory, and the Roster tab it opens in the camp
 * window `win` (ID-183; a window of its own when none is given).
 */
export function createRoster(
  root: HTMLElement,
  opts: RosterOptions,
  win: CampWindow = createCampWindow(root),
): Roster {
  const doc = root.ownerDocument;
  let opened = false;
  // The survivor shown, and whether the panel is the gun picker (with the gun looked at).
  let current: string | null = null;
  let picking = false;
  let picked: string | null = null;
  // The Combine pick (ID-170) open under the current survivor's buttons.
  let combining = false;
  // Folds (ID-256): the stored choice read once. Details also opens for this visit alone when a
  // survivor is picked or asked for (`detailsOpen`), without changing what is kept. A patrol's
  // block folds for this visit only (by its number), inside the On patrol section's kept fold.
  const folds = readRosterFolds(opts.storage ?? null);
  let benchOpen = !folds.bench;
  let patrolOpen = !folds.patrol;
  // The kept Details fold, live (the stored one changes with it); `detailsOpen` is what shows now.
  let keptDetails = !folds.details;
  let detailsOpen = keptDetails;
  // The phone shell (ID-277) opens every visit with the pane shut: whether it did, so leaving the
  // shell puts the kept fold back.
  let phoneShut = false;
  const phone = (): boolean => isShortTouch(window);
  const patrolsClosed = new Set<number>();
  let status = { text: '', tone: 'ok' as 'ok' | 'danger' };
  const button = el('button', 'roster-button', 'Roster');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  // Its key (ID-322): named in the title and to a screen reader, a cap on fine pointers.
  button.title = `Roster (${CAMP_KEYS.roster})`;
  button.setAttribute('aria-keyshortcuts', CAMP_KEYS.roster);
  button.append(railIcon(doc, 'roster'), campKeyCap(doc, CAMP_KEYS.roster));
  button.addEventListener('click', () => api.open());
  root.append(button);

  // The Roster tab of the camp window (ID-183): everything here sits in `pane`.
  const pane = el('div', 'roster-dialog');
  // "Best gun for everyone", in the window's header.
  const bestButton = el('button', 'hud-button rv-btn rv-best');
  shortLabel(bestButton, BEST_GUNS_LEAD, BEST_GUNS_TAIL);
  bestButton.type = 'button';
  bestButton.dataset.key = 'best';
  bestButton.title = `${BEST_GUNS} (${BEST_GUN_KEY})`;
  bestButton.setAttribute('aria-keyshortcuts', BEST_GUN_KEY);
  const bestKey = el('kbd', 'menu-key', BEST_GUN_KEY);
  bestKey.setAttribute('aria-hidden', 'true');
  bestButton.append(bestKey);
  // Auto Best Gun's "Auto" switch beside it (ID-319), shown once the node is researched.
  const gunsBox = el('input', 'menu-check-box');
  gunsBox.type = 'checkbox';
  gunsBox.id = 'rv-auto-guns';
  gunsBox.dataset.key = 'auto-guns';
  gunsBox.dataset.autoBestGun = '';
  const gunsLabel = el('label', 'rv-auto rv-auto-guns');
  gunsLabel.htmlFor = gunsBox.id;
  gunsLabel.append(gunsBox, el('span', '', AUTO_BEST_GUN_LABEL));
  gunsLabel.hidden = true;
  const tabs = el('ul', 'rv-tabs');
  tabs.setAttribute('aria-label', 'Squad');
  // The bench (ID-147): its own row under the squad's, with a label over each row.
  const squadLabel = el('p', 'rv-tabs-label');
  // "Best squad" and "Auto" (ID-154) on the squad label's row, shown with a bench only.
  const bestSquadButton = el('button', 'hud-button rv-btn rv-best-squad', 'Best squad');
  bestSquadButton.type = 'button';
  bestSquadButton.dataset.key = 'best-squad';
  const autoBox = el('input', 'menu-check-box');
  autoBox.type = 'checkbox';
  autoBox.id = 'rv-auto-squad';
  autoBox.dataset.key = 'auto-squad';
  const autoLabel = el('label', 'rv-auto');
  autoLabel.htmlFor = autoBox.id;
  autoLabel.append(autoBox, el('span', '', 'Auto'));
  // The next squad slot for Scrap (ID-179), shown while slots remain.
  const buySquadButton = el('button', 'hud-button rv-btn rv-buy-squad');
  buySquadButton.type = 'button';
  buySquadButton.dataset.key = 'buy-squad';
  // In a fight, why both are greyed, in words (a tooltip never shows on a phone).
  const squadWait = el('p', 'rv-squad-wait', SQUAD_WAIT);
  const squadRow = el('div', 'rv-squad-row');
  squadRow.append(squadLabel, buySquadButton, bestSquadButton, autoLabel, squadWait);
  /** A header button that folds the region `id`: the key keeps the keyboard on it across a redraw. */
  function foldButton(cls: string, key: string, id: string): HTMLButtonElement {
    const b = el('button', `rv-fold ${cls}`);
    b.type = 'button';
    b.dataset.key = key;
    b.setAttribute('aria-controls', id);
    return b;
  }
  const benchLabel = foldButton('rv-tabs-label', 'fold:bench', 'rv-fold-bench');
  const benchTabs = el('ul', 'rv-tabs rv-bench');
  benchTabs.setAttribute('aria-label', 'Bench');
  const benchBody = el('div', 'rv-fold-body');
  benchBody.id = 'rv-fold-bench';
  benchBody.append(benchTabs);
  benchLabel.addEventListener('click', () => {
    benchOpen = !benchOpen;
    writeRosterFold(opts.storage ?? null, 'bench', !benchOpen);
    // Opened again: scrolled to the survivor shown once more (ID-241).
    benchScrolled = null;
    draw('fold:bench');
  });
  // Out on a World map patrol (ID-230): under the bench, one block per patrol (ID-234), each
  // named and timed in a header over its members' cards, the bench's look. The whole section
  // folds from its title too, kept like the Bench's; each block's own fold is inside it.
  const patrolLabel = foldButton('rv-tabs-label', 'fold:patrols', 'rv-fold-patrols');
  const patrolBlocks = el('div', 'rv-patrols');
  const patrolBody = el('div', 'rv-fold-body');
  patrolBody.id = 'rv-fold-patrols';
  patrolBody.append(patrolBlocks);
  patrolLabel.addEventListener('click', () => {
    patrolOpen = !patrolOpen;
    writeRosterFold(opts.storage ?? null, 'patrol', !patrolOpen);
    draw('fold:patrols');
  });
  // The blocks drawn last, and what they were drawn from (`patrolKey`): `tick` moves their times.
  let shown: { p: MapPatrol; block: HTMLElement; time: HTMLElement }[] = [];
  let shownKey = '';
  /** The bench tab last scrolled into view (ID-241), so a refresh never fights the player's scroll. */
  let benchScrolled: string | null = null;
  /**
   * The bench wraps and scrolls down (ID-241): a bench tab newly shown is scrolled into the
   * bench's view, the bench alone (the dialog stays put). Once per pick; a laid-out bench only.
   */
  function revealBenchTab(): void {
    if (current === benchScrolled) return;
    const tab = [...benchTabs.querySelectorAll<HTMLElement>('.rv-tab')].find(
      (t) => t.dataset.defender === current,
    );
    const box = benchTabs.getBoundingClientRect();
    if (!tab || box.height === 0) {
      // Not on the bench (yet): "Move to bench" keeps them picked, so reveal them then.
      if (!tab) benchScrolled = null;
      return;
    }
    benchScrolled = current;
    const r = tab.getBoundingClientRect();
    if (r.top < box.top) benchTabs.scrollTop -= box.top - r.top;
    else if (r.bottom > box.bottom) benchTabs.scrollTop += r.bottom - box.bottom;
  }
  const top = el('div', 'rv-top');
  const panel = el('div', 'rv-panel');
  // Details (ID-256): the survivor row and the panel, under a title that folds them.
  const detailsLabel = foldButton('rv-box-title', 'fold:details', 'rv-fold-details');
  detailsLabel.textContent = 'Details';
  const detailsBody = el('div', 'rv-fold-body');
  detailsBody.id = 'rv-fold-details';
  detailsBody.append(top, panel);
  // The phone shell's pane close, "×" (ID-277): shown with the pane open; Esc and a re-tap of the
  // card close it too.
  const paneClose = el('button', 'pane-x', '×');
  paneClose.type = 'button';
  paneClose.hidden = true;
  paneClose.dataset.key = 'pane-close';
  paneClose.setAttribute('aria-label', 'Close details');
  paneClose.addEventListener('click', () => closePane());
  /**
   * The phone shell's header holds the squad's controls (its count, the slot to buy, Best squad,
   * Auto) beside "Best gun" (ID-277); anywhere else they are the Squad box's first row.
   */
  function placeSquadRow(): void {
    const tools = bestButton.parentElement;
    if (phone() && tools) {
      if (squadRow.parentElement !== tools) tools.insertBefore(squadRow, bestButton);
    } else if (squadRow.parentElement !== squadBox) squadBox.prepend(squadRow);
  }
  /** Shuts the pane on the phone (the kept fold is untouched); the keyboard goes back to the card. */
  function closePane(): void {
    detailsOpen = false;
    picking = false;
    picked = null;
    combining = false;
    draw(`tab:${current}`);
  }
  /** Every visit on the phone starts with the pane shut; off it the kept fold is the way it was. */
  function settleFold(): void {
    if (phone()) {
      detailsOpen = false;
      phoneShut = true;
      picking = false;
      picked = null;
      combining = false;
    } else if (phoneShut) {
      detailsOpen = keptDetails;
      phoneShut = false;
    }
  }
  let unwatch: (() => void) | null = null;
  detailsLabel.addEventListener('click', () => {
    if (phone()) {
      closePane();
      return;
    }
    detailsOpen = !detailsOpen;
    keptDetails = detailsOpen;
    // Folded shut, the gun picker and the Combine pick (both inside Details) go with it, so
    // Esc never meets a picker nobody can see.
    if (!detailsOpen) {
      picking = false;
      picked = null;
      combining = false;
    }
    writeRosterFold(opts.storage ?? null, 'details', !detailsOpen);
    draw('fold:details');
  });
  // Each section in a box of its own (ID-256); Squad has no fold, Bench and Patrol hide when empty.
  const box = (name: string, ...kids: HTMLElement[]): HTMLElement => {
    const s = el('section', `rv-box rv-box-${name}`);
    s.append(...kids);
    return s;
  };
  const squadBox = box('squad', squadRow, tabs);
  const benchBox = box('bench', benchLabel, benchBody);
  const patrolBox = box('patrol', patrolLabel, patrolBody);
  const detailsBox = box('details', paneClose, detailsLabel, detailsBody);
  const statusLine = el('p', 'rv-status');
  statusLine.setAttribute('role', 'status');
  pane.append(squadBox, benchBox, patrolBox, detailsBox);

  /** What "Best squad" or a tick of "Auto" did, on the status line. */
  bestSquadButton.addEventListener('click', () => {
    const r = opts.onBestSquad();
    const moved = r.ok ? movesText(r.moves) : null;
    if (!r.ok) setStatus(refusedText(r), 'danger');
    else setStatus(moved ? `Squad: ${moved}` : 'The squad is already the strongest it can be.');
    draw('best-squad');
  });
  autoBox.addEventListener('change', () => {
    const on = autoBox.checked;
    const r = opts.onAutoSquad(on);
    const moved = r.ok ? movesText(r.moves) : null;
    if (!r.ok) setStatus(refusedText(r), 'danger');
    else if (!on) setStatus('Auto off: the squad stays as you pick it.');
    // Says when it runs: a tooltip never shows on a phone.
    else setStatus(`${AUTO_ON}${moved ? ` Squad: ${moved}` : ''}`);
    draw('auto-squad');
  });

  buySquadButton.addEventListener('click', async () => {
    const r = await opts.onBuySquad?.();
    if (!r) return;
    setStatus(r.ok ? r.text : refusedText(r), r.ok ? 'ok' : 'danger');
    draw('buy-squad');
  });

  bestButton.addEventListener('click', () => {
    const r = opts.onBestGuns();
    picking = false;
    picked = null;
    setStatus(r.ok ? bestGunsLine(r.moves) : refusedText(r), r.ok ? 'ok' : 'danger');
    draw('best');
  });
  gunsBox.addEventListener('change', () => {
    const r = opts.onAutoBestGun?.(gunsBox.checked);
    if (r && !r.ok) setStatus(refusedText(r), 'danger');
    else if (r) {
      // Says when it runs: a tooltip never shows on a phone.
      setStatus(gunsBox.checked ? AUTO_GUNS_ON : AUTO_GUNS_OFF);
    }
    draw('auto-guns');
  });
  function setStatus(text: string, tone: 'ok' | 'danger' = 'ok'): void {
    status = { text, tone };
  }

  const keyOf = (): string | undefined =>
    (doc.activeElement as HTMLElement | null)?.dataset?.key ?? undefined;

  /** Draws everything; keeps the keyboard on `key` (default: where it is) when it is still there. */
  function draw(focus?: string): void {
    const { game, fight, canGear, resumes } = opts.state();
    if (!opened) return;
    placeSquadRow();
    const want = focus ?? keyOf();
    const camp = [...game.roster, ...(game.reserve ?? [])];
    let d = camp.find((r) => r.id === current);
    if (!d) {
      d = game.roster[0];
      current = d?.id ?? null;
      picking = false;
      picked = null;
    }
    if (!canGear) {
      picking = false;
      picked = null;
      combining = false;
    }
    win.setResumes(resumes);
    bestButton.disabled = !canGear;
    const guns = techOf(game).includes('auto-best-gun') && opts.onAutoBestGun !== undefined;
    gunsLabel.hidden = !guns;
    gunsBox.disabled = !canGear;
    gunsBox.checked = autoBestGunOf(game);
    gunsLabel.title = canGear ? AUTO_GUNS_HINT : GUNS_WAIT;
    gunsBox.setAttribute(
      'aria-label',
      `Auto best gun after each win${canGear ? '' : `. ${GUNS_WAIT}`}`,
    );
    bestButton.title = canGear ? `${BEST_GUNS} (${BEST_GUN_KEY})` : GUNS_WAIT;

    const now = Date.now();
    const marks = rosterTiles(game, now, fight);
    // At camp on the bench, and away on a patrol (ID-230): two rows, each counted apart.
    const benched = marks.filter((t) => t.bench && !t.away);
    const patrol = marks.filter((t) => t.bench && t.away);
    const squadMarks = marks.filter((t) => !t.bench);
    const squadText = `Squad ${squadMarks.length}/${squadCap(game)}`;
    tabs.setAttribute('aria-label', squadText);
    tabs.replaceChildren(...squadMarks.map((t) => tabItem(t, t.id === current)));
    // How many cards (ID-189): the CSS splits them into even rows for the width.
    tabs.dataset.count = String(squadMarks.length);
    benchTabs.dataset.count = String(benched.length);
    // With nobody off the squad the rows need no labels: the Roster looks as it did.
    // The Squad title always shows; the bench's controls only with a bench (or a patrol).
    const hasOthers = benched.length + patrol.length > 0;
    benchBox.hidden = benchLabel.hidden = benchTabs.hidden = benched.length === 0;
    benchBody.hidden = !benchOpen;
    benchLabel.setAttribute('aria-expanded', String(benchOpen));
    patrolBox.hidden = patrolLabel.hidden = patrolBlocks.hidden = patrol.length === 0;
    patrolBody.hidden = !patrolOpen;
    patrolLabel.setAttribute('aria-expanded', String(patrolOpen));
    detailsBody.hidden = !detailsOpen;
    detailsLabel.setAttribute('aria-expanded', String(detailsOpen));
    // For the phone shell's CSS (ID-277): the attribute is there only with the pane open.
    const paneOn = phone() && detailsOpen;
    if (paneOn) pane.dataset.details = 'open';
    else delete pane.dataset.details;
    paneClose.hidden = !paneOn;
    const offer = game.stock
      ? slotOffer({ slots: game.slots, stock: game.stock }, 'squad', canGear)
      : null;
    buySquadButton.hidden = offer === null || !hasOthers;
    bestSquadButton.hidden = autoLabel.hidden = !hasOthers;
    if (offer) {
      buySquadButton.replaceChildren(...shortOffer(offer.text));
      buySquadButton.disabled = offer.disabled;
      buySquadButton.title = offer.title;
      buySquadButton.setAttribute(
        'aria-label',
        `Buy 1 squad slot. ${offer.text}${offer.title ? `. ${offer.title}` : ''}`,
      );
    }
    bestSquadButton.disabled = autoBox.disabled = !canGear;
    squadWait.hidden = canGear || !hasOthers;
    bestSquadButton.title = canGear ? '' : SQUAD_WAIT;
    autoLabel.title = canGear ? AUTO_HINT : SQUAD_WAIT;
    // A screen reader hears why they are greyed (a tooltip never shows on a phone).
    const wait = canGear ? '' : `. ${SQUAD_WAIT}`;
    bestSquadButton.setAttribute('aria-label', `Best squad${wait}`);
    autoBox.setAttribute('aria-label', `Auto best squad${wait}`);
    autoBox.checked = game.autoSquad === true;
    setTitle(squadLabel, 'Squad', `${squadMarks.length}/${squadCap(game)}`);
    // Just the words: the arrow is the button's CSS.
    setTitle(benchLabel, 'Bench', String(benched.length));
    benchTabs.replaceChildren(...benched.map((t) => tabItem(t, t.id === current)));
    revealBenchTab();
    setTitle(patrolLabel, 'On patrol', String(patrol.length));
    // One block per patrol (ID-234), the soonest back first; its members in the order sent.
    shown = patrolsShown(game).flatMap((p) => {
      const members = p.members
        .map((id) => patrol.find((t) => t.id === id))
        .filter((t): t is RosterTile => t !== undefined);
      // Nobody of it in the camp any more: no empty block.
      if (members.length === 0) return [];
      const block = el('section', 'rv-patrol-block');
      block.setAttribute('role', 'group');
      block.setAttribute('aria-label', patrolGroupLabel(p, now));
      const regionId = `rv-fold-patrol-${p.no}`;
      const head = foldButton('rv-patrol-head', `fold:patrol:${p.no}`, regionId);
      const time = el('span', 'rv-patrol-time', patrolTime(p, now));
      const title = el('span', 'rv-patrol-name');
      title.append(el('span', 'rv-patrol-title', patrolName(p)), time);
      head.append(title, el('span', 'rv-patrol-mission', patrolMission(p)));
      // Fixed, so the countdown's rewrites never change what a screen reader hears here.
      head.setAttribute('aria-label', `${patrolName(p)}, ${patrolMission(p)}`);
      const open = !patrolsClosed.has(p.no);
      head.setAttribute('aria-expanded', String(open));
      const list = el('ul', 'rv-tabs rv-bench rv-patrol');
      list.dataset.count = String(members.length);
      list.replaceChildren(...members.map((t) => tabItem(t, t.id === current)));
      const region = el('div', 'rv-fold-body');
      region.id = regionId;
      region.hidden = !open;
      region.append(list);
      head.addEventListener('click', () => {
        if (patrolsClosed.has(p.no)) patrolsClosed.delete(p.no);
        else patrolsClosed.add(p.no);
        draw(`fold:patrol:${p.no}`);
      });
      block.append(head, region);
      return { p, block, time };
    });
    shownKey = patrolKey(game);
    // A patrol that is gone forgets its fold.
    for (const no of patrolsClosed) if (!shown.some((s) => s.p.no === no)) patrolsClosed.delete(no);
    patrolBlocks.replaceChildren(...shown.map((s) => s.block));
    if (d) {
      top.replaceChildren(
        ...survivorRow(
          d,
          marks.find((t) => t.id === d.id)!,
          canGear,
        ),
      );
      const squad = squadOf(game);
      panel.replaceChildren(
        ...(picking
          ? pickerPanel(d, game, canGear)
          : levelPanel(d, squad, fight ? fight.defenders : squad)),
      );
    } else {
      top.replaceChildren();
      panel.replaceChildren();
    }
    statusLine.textContent = status.text;
    statusLine.dataset.tone = status.tone;
    focusKey(want);
  }

  /** Puts the keyboard on the control named `key`, else the nearest thing that is left. */
  function focusKey(key: string | undefined): void {
    if (key === undefined) return;
    const find = (k: string): HTMLButtonElement | undefined =>
      [...win.dialog.querySelectorAll<HTMLButtonElement>('[data-key]')].find(
        (b) => b.dataset.key === k && !b.disabled && !b.closest('[hidden]') && onScreen(b),
      );
    // On the phone a control the CSS hides (a card behind the pane, the survivor row under the gun
    // picker) is no target: the keyboard goes to the pane's own buttons, never to the page.
    const target =
      find(key) ??
      (picking && phone() ? find('level') : undefined) ??
      find(`tab:${current}`) ??
      find('pane-close') ??
      find('close');
    target?.focus();
  }

  /** A comparison cell; the Class row's carries the class badge before its name (ID-254). */
  function compareCell(text: string, cls?: GunClass | null): HTMLElement {
    const td = el('td', '');
    if (cls) td.append(classBadge(cls));
    td.append(text);
    return td;
  }

  function tabItem(t: RosterTile, selected: boolean): HTMLElement {
    const li = el('li', 'rv-cell');
    const tab = el('button', 'rv-tab');
    tab.type = 'button';
    tab.dataset.key = `tab:${t.id}`;
    tab.dataset.defender = t.id;
    // One state, announced once: the survivor shown is the current one.
    if (selected) tab.setAttribute('aria-current', 'true');
    // Injured, resting between hordes (ID-220): tinted, the portrait greyed and bandaged; the
    // label says the visible word too (label in name), with how long.
    const hurt = t.rest > 0 && !t.away;
    const label = `${t.name}, level ${t.level}, ${t.job}, ${hurt ? `${INJURED}, ` : ''}${t.health}, ${t.gunFull}, ${t.cls ? `class ${className(t.cls)}, ` : ''}${t.dps} DPS${t.fits ? `, suits a ${t.job}` : ''}`;
    tab.title = label;
    tab.setAttribute('aria-label', label);
    tab.classList.toggle('rv-tab-down', t.down);
    tab.classList.toggle('rv-tab-away', t.away);
    tab.classList.toggle('rv-tab-hurt', hurt);
    const text = el('span', 'rv-tab-text');
    // Name, level, then the profession on a line of its own (ID-149), so a narrow tab never
    // cuts it; on a phone the level drops out and the short profession name stays.
    text.append(
      el('span', 'rv-tab-name', t.name),
      el('span', 'rv-tab-level', `Lv ${t.level}`),
      // Resting (ID-147, ID-220): "Injured" in words where the profession was; not colour alone.
      // How long is in the label and on the card.
      el('span', 'rv-tab-job', t.away ? 'Out' : t.rest > 0 ? INJURED : t.jobShort),
    );
    // Two columns (ID-180): portrait | name, level, profession; the held gun on its rarity
    // tint | their DPS with it (the number the gun slot shows) and the ★.
    const stat = el('span', 'rv-tab-stat');
    stat.append(el('span', 'rv-tab-dps', t.dpsCard));
    // Their gun suits their profession (ID-149): the gun picker's ★, after the DPS. The label
    // says it in words.
    if (t.fits) {
      const star = el('span', 'rv-tab-fit', '★');
      star.setAttribute('aria-hidden', 'true');
      stat.append(star);
    }
    // The gun's class badge sits in the tile's bottom-right corner (ID-254), inside the tile so
    // the gap to the DPS is untouched; the label says the class in words.
    const gun = gunIcon(t.rarity, t.gunIcon, 'rv-tab-gun');
    if (t.cls) gun.append(classBadge(t.cls));
    tab.append(avatar(t.art, 'roster-avatar roster-avatar-xs', hurt), text, gun, stat);
    tab.addEventListener('click', () => {
      // A card picked shows its details, even folded (for this visit; the kept choice stays).
      const unfold = !detailsOpen;
      // On the phone the card shown is tapped again to put the pane away (ID-277).
      if (phone() && t.id === current && !unfold) {
        closePane();
        return;
      }
      detailsOpen = true;
      if (t.id === current && !unfold) return;
      const other = t.id !== current;
      current = t.id;
      picking = false;
      picked = null;
      combining = false;
      draw(`tab:${t.id}`);
      // Another survivor's pane starts at its top.
      if (other) detailsBox.scrollTop = 0;
    });
    li.append(tab);
    return li;
  }

  function survivorRow(d: RosterDefender, mark: RosterTile, canGear: boolean): HTMLElement[] {
    const { level, into, next } = levelOf(d.xp);
    const pct = next > 0 ? Math.min(100, (100 * into) / next) : 100;
    // One row (ID-189): portrait | name, level line, XP, buttons | gun slot, each sized to
    // its content. The level and XP show here once; the details panel has no head of its own.
    const text = el('div', 'rv-who-text');
    const track = el('div', 'rv-xp');
    track.setAttribute('role', 'img');
    track.setAttribute('aria-label', `${into}/${next} XP to Lv ${level + 1}`);
    const fill = el('div', 'rv-xp-fill');
    fill.style.width = `${pct}%`;
    track.append(fill);
    const xpRow = el('div', 'rv-xprow');
    xpRow.append(track, el('span', 'rv-xp-text', `${into}/${next} XP`));
    const { game } = opts.state();
    // Out on a patrol (ID-234): which one, by the name its block on the Roster has.
    const out = patrolOf(game, d.id);
    const sub = el('p', 'rv-who-level');
    sub.append(
      `Level ${level} · ${mark.job} · `,
      el('span', mark.down ? 'roster-tile-down' : '', out ? patrolName(out) : mark.health),
    );
    // Injured (ID-220): a tag beside the name, so the card says it before the level line.
    const hurt = mark.rest > 0 && !mark.away;
    const head = el('div', 'rv-who-head');
    head.append(el('h3', 'rv-who-name', d.name));
    if (hurt) head.append(el('span', 'rv-hurt-tag', INJURED));
    text.append(head, sub, xpRow);
    // Only with a bench to swap with (ID-147): a camp of six or fewer has no choice to make.
    // Someone resting gets none: "Resting: N hordes" on the line above says why.
    // Let go (ID-150) always shows: greyed at 6 or fewer, where a press says why.
    const actions = el('div', 'rv-actions');
    // Out on a patrol (ID-219): their patrol, named on the line above, says why there is none.
    if ((game.reserve ?? []).length > 0 && isFit(d) && !patrolOf(game, d.id)) {
      actions.append(squadButton(d, mark, canGear));
    }
    // Resting (ID-220): Medicine ends the rest, in the squad button's place.
    if (opts.onTreat && !isFit(d) && !patrolOf(game, d.id)) {
      actions.append(treatButton(d, (game.medicine ?? 0) > 0, canGear, opts.onTreat));
    }
    const camp = { roster: game.roster, reserve: game.reserve ?? [] };
    // Combine (ID-170) only with someone of the same profession to take in.
    const partners = combinePartners(camp, d.id);
    if (partners.length > 0) actions.append(combineButton(d, canGear));
    actions.append(letGoButton(d, canGear));
    text.append(actions);
    // The lock's reason beside the button too (ID-150): the status line can sit below the fold.
    // With a Combine button it names both, so neither reads as the other's answer (ID-170).
    // It runs on after the buttons when it fits (ID-189).
    const lock = lockText(letGoLock(camp, partners.length > 0 ? 'combine-or-let-go' : undefined));
    // A pick left open never comes back by itself once the lock or the partners go.
    if (lock || partners.length === 0) combining = false;
    if (canGear && lock) actions.append(el('p', 'rv-letgo-why', lock));
    // The Combine pick takes a row of its own under the name and the gun slot (ID-189), so
    // its buttons never squeeze into the name's column.
    const pick = canGear && !lock && combining ? [combinePick(d, partners)] : [];

    // Out on a World map patrol (ID-219): the gun went with them, so it can't change.
    const gear = canGear && !mark.away;
    const why = mark.away ? MAP_GUN_AWAY : GUNS_WAIT;
    const held = heldGunOf(d);
    const slot = el('button', 'rv-slot');
    slot.type = 'button';
    slot.dataset.key = 'slot';
    slot.dataset.rarity = rarityOf(held);
    slot.setAttribute('aria-expanded', String(picking));
    slot.setAttribute('aria-disabled', String(!gear));
    const dps = heldDps(held, d);
    slot.setAttribute(
      'aria-label',
      `Gun: ${gunName(held)}, ${dps} ${dpsCaption(d.name)}. ${gear ? (picking ? 'Back to stats' : 'Change gun') : why}`,
    );
    const icon = gunIcon(rarityOf(held), GUN_ICON[baseOf(held) as GunId]);
    const gtext = el('span', 'rv-slot-text');
    const name = el('span', 'rv-slot-name', gunName(held));
    name.dataset.rarity = rarityOf(held);
    const line = el('span', 'rv-slot-line');
    // Name, DPS and role on three short lines (ID-189), so the slot is only as wide as its gun.
    line.append(el('b', '', dps), ` ${dpsCaption(d.name)}`);
    gtext.append(name, line, el('span', 'rv-slot-role', roleName(held)));
    // The gun's class (ID-237): icon and name, the matchups in its tooltip once Nightmare is open.
    const heldClass = classOf(held);
    if (heldClass)
      gtext.append(classChip(heldClass, classLine(held, matchupsOpen(game)) ?? undefined));
    if (!gear) gtext.append(el('span', 'rv-slot-note', why));
    slot.append(icon, gtext);
    if (gear) {
      // On a phone only the arrow shows: the cue that the slot opens the picker stays.
      const chev = el('span', 'rv-slot-chev');
      chev.append(
        el('span', 'rv-slot-chev-word', picking ? 'Close ' : 'Change '),
        picking ? '▴' : '▾',
      );
      slot.append(chev);
    }
    slot.addEventListener('click', () => {
      if (!gear) {
        setStatus(why);
        draw('slot');
        return;
      }
      if (picking) {
        picking = false;
        picked = null;
      } else {
        picking = true;
        const { game } = opts.state();
        picked = bestUpgrade(gunTiles(game, d.id)) ?? null;
      }
      draw('slot');
    });
    return [avatar(mark.art, 'roster-avatar roster-avatar-lg', hurt), text, slot, ...pick];
  }

  /**
   * Moves fit survivor `d` between the squad and the bench (ID-147): "Move to bench" in the
   * squad, "Add to squad" on the bench, greyed with `SQUAD_WAIT` in a fight. A refusal (the
   * last in the squad, a full squad) shows on the status line.
   */
  function squadButton(d: RosterDefender, mark: RosterTile, canGear: boolean): HTMLElement {
    const label = mark.bench ? 'Add to squad' : 'Move to bench';
    const b = el('button', 'hud-button rv-btn rv-squad', label);
    b.type = 'button';
    b.dataset.key = 'squad';
    b.disabled = !canGear;
    b.title = canGear ? '' : SQUAD_WAIT;
    b.setAttribute('aria-label', `${label}: ${d.name}${canGear ? '' : `. ${SQUAD_WAIT}`}`);
    b.addEventListener('click', () => {
      const r = opts.onToggleSquad(d.id);
      if (!r.ok) setStatus(refusedText(r), 'danger');
      else
        setStatus(mark.bench ? `${d.name} moves into the squad.` : `${d.name} moves to the bench.`);
      draw('squad');
    });
    return b;
  }

  /**
   * "Treat · 1 Medicine" on resting survivor `d` (ID-220): "No Medicine", greyed, with none
   * in stock; greyed with `TREAT_WAIT` in a fight. What it did shows on the status line.
   */
  function treatButton(
    d: RosterDefender,
    stocked: boolean,
    canGear: boolean,
    onTreat: NonNullable<RosterOptions['onTreat']>,
  ): HTMLElement {
    const b = el(
      'button',
      'hud-button rv-btn rv-squad rv-treat',
      stocked ? TREAT_LABEL : NO_MEDICINE,
    );
    b.type = 'button';
    b.dataset.key = 'treat';
    b.disabled = !canGear || !stocked;
    const why = !canGear ? TREAT_WAIT : stocked ? '' : NO_MEDICINE;
    b.title = why;
    b.setAttribute('aria-label', `Treat ${d.name} with 1 Medicine${why ? `. ${why}` : ''}`);
    b.addEventListener('click', () => {
      const r = onTreat(d.id);
      if (r.ok) setStatus(treatedText(d.name));
      else setStatus(refusedText(r), 'danger');
      draw('treat');
    });
    return b;
  }

  /**
   * Opens or closes the pick of who `d` takes in (ID-170). Locked as Let go is (6 or fewer:
   * greyed, a press says why), greyed with `SQUAD_WAIT` in a fight.
   */
  function combineButton(d: RosterDefender, canGear: boolean): HTMLElement {
    const { game } = opts.state();
    const lock = lockText(
      letGoLock({ roster: game.roster, reserve: game.reserve ?? [] }, 'combine'),
    );
    const b = el('button', 'hud-button rv-btn rv-squad rv-combine', 'Combine');
    b.type = 'button';
    b.dataset.key = 'combine';
    b.disabled = !canGear;
    b.title = canGear ? (lock ?? '') : SQUAD_WAIT;
    b.classList.toggle('rv-letgo-locked', lock !== null);
    b.setAttribute('aria-disabled', String(!canGear || lock !== null));
    b.setAttribute('aria-expanded', String(combining && lock === null));
    const why = !canGear ? SQUAD_WAIT : lock;
    b.setAttribute(
      'aria-label',
      `Combine another ${JOB_NAME[d.job]} into ${d.name}${why ? `. ${why}` : ''}`,
    );
    b.addEventListener('click', () => {
      if (lock) {
        setStatus(lock, 'danger');
        draw('combine');
        return;
      }
      combining = !combining;
      draw(combining ? 'combine-pick' : 'combine');
    });
    return b;
  }

  /** Who `d` can take in (ID-170): one button each (name, level, gun), then Cancel. */
  function combinePick(d: RosterDefender, partners: readonly RosterDefender[]): HTMLElement {
    const box = el('div', 'rv-combine-pick');
    box.append(
      el('p', 'rv-combine-note', `Take in another ${JOB_NAME[d.job]}: they leave for good.`),
    );
    const row = el('div', 'rv-actions');
    partners.forEach((p, i) => {
      const label = `${p.name} · Lv ${levelOf(p.xp).level} · ${gunName(heldGunOf(p))}`;
      const b = el('button', 'hud-button rv-btn rv-squad', label);
      b.type = 'button';
      if (i === 0) b.dataset.key = 'combine-pick';
      b.setAttribute('aria-label', `Combine ${p.name} into ${d.name}: ${label}`);
      b.addEventListener('click', async () => {
        const r = await opts.onCombine(d.id, p.id);
        if (r === null) return;
        combining = false;
        if (!r.ok) setStatus(refusedText(r), 'danger');
        else setStatus(r.text);
        draw('combine');
      });
      row.append(b);
    });
    const cancel = el('button', 'hud-button rv-btn rv-squad', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      combining = false;
      draw('combine');
    });
    row.append(cancel);
    box.append(row);
    return box;
  }

  /**
   * Lets `d` go for good (ID-150), after the app's confirm. At 6 or fewer in the camp it
   * looks greyed and a press says why on the status line (a tooltip never shows on a phone);
   * greyed with `SQUAD_WAIT` in a fight.
   */
  function letGoButton(d: RosterDefender, canGear: boolean): HTMLElement {
    const { game } = opts.state();
    const lock = lockText(letGoLock({ roster: game.roster, reserve: game.reserve ?? [] }));
    const b = el('button', 'hud-button rv-btn rv-squad rv-letgo', 'Let go');
    b.type = 'button';
    b.dataset.key = 'letgo';
    b.disabled = !canGear;
    b.title = canGear ? (lock ?? '') : SQUAD_WAIT;
    b.classList.toggle('rv-letgo-locked', lock !== null);
    b.setAttribute('aria-disabled', String(!canGear || lock !== null));
    const why = !canGear ? SQUAD_WAIT : lock;
    b.setAttribute('aria-label', `Let ${d.name} go${why ? `. ${why}` : ''}`);
    b.addEventListener('click', async () => {
      if (lock) {
        setStatus(lock, 'danger');
        draw('letgo');
        return;
      }
      const r = await opts.onLetGo(d.id);
      if (r === null) return;
      if (!r.ok) setStatus(refusedText(r), 'danger');
      else setStatus(r.text);
      draw('letgo');
    });
    return b;
  }

  /**
   * The details panel (ID-146, ID-149, ID-189): the profession's benefit highlighted (greyed
   * with "No bonus with this gun" for a fighting job off its guns; the no-stack note for a
   * shared job another of `squad` has), then every stat split into the level's part and the
   * profession's, in two short tables side by side. The level and XP are on the row above;
   * what the level gives is the Level column, so its line shows only at level 1, where that
   * column is empty and the line says what levels will bring.
   */
  function levelPanel(
    d: RosterDefender,
    squad: readonly RosterDefender[],
    field: readonly FieldMember[],
  ): HTMLElement[] {
    const { level } = levelOf(d.xp);
    const held = heldGunOf(d);
    const info = jobInfo(d, held, squad);
    const job = el('div', 'rv-job');
    job.toggleAttribute('data-off', info.off);
    job.append(el('p', 'rv-job-line', info.line));
    if (info.off) job.append(el('p', 'rv-job-note', NO_BONUS));
    if (info.note) job.append(el('p', 'rv-job-note', info.note));
    const rows = statRows(d, held, field);
    const half = Math.ceil(rows.length / 2);
    const cols = el('div', 'rv-statcols');
    cols.append(statTable(rows.slice(0, half)), statTable(rows.slice(half)));
    const out = [job, cols];
    if (level <= 1) out.push(el('p', 'rv-level', levelText(level)));
    return out;
  }

  /** One of the two stat tables: label, total, the level's part, the profession's ("—" faint). */
  function statTable(rows: readonly StatRow[]): HTMLElement {
    const table = el('table', 'rv-stats');
    const head = el('tr', '');
    for (const h of ['', 'Total', 'Level', 'Profession']) {
      const th = el('th', '', h);
      th.scope = 'col';
      head.append(th);
    }
    const thead = el('thead', '');
    thead.append(head);
    const body = el('tbody', '');
    for (const r of rows) {
      const tr = el('tr', '');
      const th = el('th', '', r.label);
      th.scope = 'row';
      const lvCell = el('td', 'rv-stat-lv', r.level);
      lvCell.toggleAttribute('data-none', r.level === NONE);
      const jobCell = el('td', 'rv-stat-job', r.job);
      jobCell.toggleAttribute('data-none', r.job === NONE);
      jobCell.toggleAttribute('data-off', r.off);
      if (r.off) jobCell.title = NO_BONUS;
      const total = el('td', 'rv-stat-total', r.total);
      tr.append(th, total, lvCell, jobCell);
      body.append(tr);
      // A Chef's part of Max HP (ID-408), so the total matches the HP in a fight. It gets a
      // full-width row of its own, so it never runs over the Level column (ID-216).
      if (r.field) {
        const note = el('tr', 'rv-stat-fieldrow');
        const cell = el('td', 'rv-stat-field');
        cell.colSpan = 4;
        // A row of its own has no row head, so a screen reader is told which stat it is part of.
        cell.append(el('span', 'sr-only', `${r.label}: `), `(${r.field})`);
        note.append(cell);
        body.append(note);
      }
    }
    table.append(thead, body);
    return table;
  }

  function pickerPanel(
    d: RosterDefender,
    game: Pick<GameState, 'armoury'> & GunWorthGame,
    canGear: boolean,
  ): HTMLElement[] {
    const held = heldGunOf(d);
    const higher = game.mode !== undefined;
    const tiles = gunTiles(game, d.id);
    if (picked !== null && !tiles.some((t) => t.choice === picked)) picked = null;
    const headRow = el('div', 'rv-phead');
    // Back to the stats panel (ID-189: it has no "Level" head any more).
    const back = el('button', 'hud-button rv-btn', 'Stats');
    back.type = 'button';
    back.dataset.key = 'level';
    back.addEventListener('click', () => {
      picking = false;
      picked = null;
      draw('slot');
    });
    headRow.append(
      el('span', 'rv-ttl', 'Choose a gun'),
      el('span', 'rv-left', `By Power · stash ${game.armoury.length}/${stashCap(game)}`),
      back,
    );
    const out: HTMLElement[] = [headRow];
    const choice = tiles.find((t) => t.choice === picked);
    if (choice) {
      const cmp = gunCompare(held, choice.held, squadSpec(d), handWorth(game, d));
      const box = el('div', 'rv-cmp');
      const verdict = el('div', 'rv-verdict');
      const v = el('div', 'rv-v');
      const gname = el('b', 'rv-v-name', cmp.newName);
      gname.dataset.rarity = choice.rarity;
      v.append(gname, cmp.verdict);
      v.dataset.kind = cmp.kind;
      // A tile tap changes the comparison: read the new verdict out.
      v.setAttribute('aria-live', 'polite');
      const equipButton = el('button', 'hud-button rv-btn primary', 'Equip');
      equipButton.type = 'button';
      equipButton.dataset.key = 'equip';
      equipButton.disabled = !canGear;
      equipButton.setAttribute('aria-label', `Equip ${cmp.newName}`);
      equipButton.addEventListener('click', () => equipPicked(d, held, choice.choice, cmp.newName));
      verdict.append(v, equipButton);
      const table = el('table', 'rv-ctab');
      const head = el('tr', '');
      // On a phone the gun types drop out of the heads ("Now", "New"): the verdict names it.
      const nowHead = el('th', '', 'Now');
      nowHead.append(el('span', 'rv-th-type', `: ${heldType(held)}`));
      const newHead = el('th', '', 'New');
      newHead.append(el('span', 'rv-th-type', `: ${choice.type}`));
      head.append(el('th', '', ''), nowHead, newHead, el('th', '', 'Change'));
      const thead = el('thead', '');
      thead.append(head);
      const body = el('tbody', '');
      for (const r of cmp.rows) {
        const tr = el('tr', '');
        const change = el('td', 'rv-chg', r.change);
        if (r.tone) change.dataset.tone = r.tone;
        // The dmg/s row is theirs (ID-152); the gun's own numbers follow.
        const label = r.label === 'DPS' ? `${d.name}'s DPS` : r.label;
        tr.append(
          el('th', '', label),
          compareCell(r.now, r.nowCls),
          compareCell(r.next, r.nextCls),
          change,
        );
        for (const th of tr.querySelectorAll('th')) th.scope = 'row';
        body.append(tr);
      }
      table.append(thead, body);
      box.append(verdict, table);
      out.push(box);
    } else {
      out.push(
        el(
          'p',
          'rv-empty',
          tiles.length === 0
            ? `No other gun to choose: every horde won drops one.`
            : `No upgrade in the stash. Tap a gun to compare it with ${gunName(held)}.`,
        ),
      );
    }
    const grid = el('ul', 'rv-grid');
    grid.setAttribute('aria-label', 'Guns that fit');
    // A fighting job's guns are marked (ID-149): only they give the profession's bonus.
    const fighter = JOBS[d.job].kind === 'fight';
    const suits = (h: Held): boolean => fighter && jobFits(d.job, h);
    for (const t of tiles) {
      const li = el('li', 'rv-cell');
      const tile = el('button', 'rv-tile');
      tile.type = 'button';
      tile.dataset.key = `tile:${t.choice}`;
      tile.dataset.choice = t.choice;
      tile.dataset.rarity = t.rarity;
      tile.setAttribute('aria-pressed', String(t.choice === picked));
      const label = suits(t.held) ? `${t.label}, suits a ${JOB_NAME[d.job]}` : t.label;
      tile.setAttribute('aria-label', label);
      tile.title = `${label}. ${DPS_HINT}`;
      const delta = el('span', 'rv-d', t.delta.text);
      delta.dataset.kind = t.delta.kind;
      // The first word fits a tile ("Sniper", not "Sniper r…"); the label has it in full.
      const type = el('span', 'rv-ty');
      type.append(`${t.type.split(' ')[0]}${t.free ? ' ∞' : ''}`);
      // Power is the tile's main number (ID-248); paper DPS is the smaller line under it.
      const pwr = el('span', 'rv-pw', t.powerText);
      pwr.title = 'Power';
      // The gun's class (ID-237): its icon inline before the DPS number, off the name line so the
      // name stays whole; its name is the DPS line's title.
      const dps = el('span', 'rv-dps');
      const tileClass = classOf(t.held);
      if (tileClass) {
        dps.title = className(tileClass);
        dps.append(classBadge(tileClass));
      }
      dps.append(t.dps);
      tile.append(delta, type, pwr, dps);
      const tilePip = gradePip(t.rarity);
      if (tilePip) tile.append(tilePip);
      if (suits(t.held)) {
        const mark = el('span', 'rv-fit', '★');
        mark.setAttribute('aria-hidden', 'true');
        tile.append(mark);
      }
      tile.addEventListener('click', () => {
        picked = t.choice;
        draw(`tile:${t.choice}`);
        // On a short phone a bottom-row tile sits below the fold: bring the comparison and
        // its Equip into view (jsdom has no scrollIntoView).
        pane.querySelector<HTMLElement>('.rv-cmp')?.scrollIntoView?.({ block: 'nearest' });
      });
      li.append(tile);
      grid.append(li);
    }
    out.push(grid);
    out.push(
      el(
        'p',
        'rv-hint',
        `Frame colour = rarity. Big number = ${d.name}'s Power with the gun, small = DPS (level and profession counted); ▲ ▼ compare Power with the gun held now.${
          higher && squadOf(game).some((m) => m.id === d.id)
            ? " Power is against the next horde's traits."
            : ''
        }${
          fighter
            ? ` ★ suits a ${JOB_NAME[d.job]}: the profession's bonus works only with these.`
            : ''
        }`,
      ),
    );
    return out;
  }

  /** Equips `choice` on `d`; says who holds what, or why not. */
  function equipPicked(d: RosterDefender, held: Held, choice: string, newName: string): void {
    const r = opts.onEquip(d.id, choice);
    if (!r.ok) {
      setStatus(refusedText(r), 'danger');
      draw('equip');
      return;
    }
    const back = isOwned(held) ? `; ${gunName(held)} is back in the stash` : '';
    setStatus(
      choice === 'pistol'
        ? `${d.name} now holds the free pistol${back}.`
        : `${d.name} now holds ${newName}${back}.`,
    );
    picking = false;
    picked = null;
    draw('slot');
  }

  win.add({
    id: 'roster',
    label: 'Roster',
    panel: pane,
    tools: [bestButton, gunsLabel],
    status: statusLine,
    button,
    show() {
      opened = true;
      status = { text: '', tone: 'ok' };
      picking = false;
      picked = null;
      combining = false;
      settleFold();
      // A phone turned (or a window resized) while this is open: the pane and the layout follow.
      unwatch?.();
      unwatch = watchShortTouch(window, () => {
        settleFold();
        draw();
      });
      draw(`tab:${current}`);
      pane.scrollTop = 0;
    },
    hide() {
      unwatch?.();
      unwatch = null;
      opened = false;
    },
    // Esc steps back one layer first: the gun picker, then (on the phone) the pane.
    escape() {
      if (picking) {
        picking = false;
        picked = null;
        draw('slot');
        return true;
      }
      if (phone() && detailsOpen) {
        closePane();
        return true;
      }
      return false;
    },
  });

  const api: Roster = {
    isOpen: () => opened,
    open(id, from, how) {
      const { game, fight, canGear } = opts.state();
      const asked = [...game.roster, ...(game.reserve ?? [])].find((r) => r.id === id);
      current = (asked ?? game.roster[0])?.id ?? null;
      // A survivor asked for by name shows their details, even folded (not kept).
      if (id !== undefined) detailsOpen = true;
      // Asked for by name: shown, even if the player scrolled the bench since (ID-241).
      benchScrolled = null;
      // The phone shell asks for the gun picker straight away (ID-274), when that survivor can
      // change guns; away on a patrol, or in a fight, their card shows with its status as ever.
      const guns =
        how?.guns === true &&
        canGear &&
        current !== null &&
        rosterTiles(game, Date.now(), fight).some((t) => t.id === current && !t.away);
      const pickGuns = (): void => {
        picking = true;
        picked = bestUpgrade(gunTiles(game, current!)) ?? null;
        draw('slot');
        // Short window: the choices sit below the card, so the picker's top scrolls into view.
        pane.querySelector<HTMLElement>('.rv-phead')?.scrollIntoView?.({ block: 'start' });
      };
      if (opened) {
        // Already on show: the survivor asked for, on their level.
        picking = false;
        picked = null;
        combining = false;
        if (guns) pickGuns();
        else draw(`tab:${current}`);
        return;
      }
      // What had the keyboard (the button, or a name on the squad screen) gets it back.
      const at = from ?? (doc.activeElement as HTMLElement | null);
      at?.blur?.();
      win.open('roster', at);
      // After the window opens: its show() starts every visit on the card, and on the phone with
      // the pane shut; a survivor asked for by name has it open (ID-277).
      if (id !== undefined && phone()) detailsOpen = true;
      if (guns) pickGuns();
      else if (id !== undefined && phone()) draw(`tab:${current}`);
    },
    close() {
      if (opened) win.close();
    },
    refresh() {
      draw();
    },
    tick(now) {
      if (!opened) return;
      // A patrol sent or taken without a refresh: drawn again (who is where changed).
      if (patrolKey(opts.state().game) !== shownKey) {
        draw();
        return;
      }
      // Otherwise only the times move, "Back · report ready" too, written in place only when
      // their words change: a timer never redraws what the player is using.
      for (const { p, block, time } of shown) {
        const text = patrolTime(p, now);
        if (time.textContent !== text) time.textContent = text;
        const label = patrolGroupLabel(p, now);
        if (block.getAttribute('aria-label') !== label) block.setAttribute('aria-label', label);
      }
    },
  };

  return api;
}

/** A section title, "Bench 2": the words, then the count in plain weight; the text reads whole. */
function setTitle(title: HTMLElement, words: string, count: string): void {
  title.replaceChildren(`${words} `, el('span', 'rv-count', count));
}

/** What the blocks are drawn from: each patrol and its members. */
const patrolKey = (game: Pick<GameState, 'map'>): string =>
  patrolsShown(game)
    .map((p) => `${p.no}:${p.members.join(',')}`)
    .join('|');

/** What "Auto" does (ID-154), on its tooltip. */
const AUTO_HINT = 'Keep the best squad after each horde, a joiner, a let-go and Best gun';
/** What a tick of "Auto" says (ID-154). */
export const AUTO_ON =
  'Auto on: the best squad is picked again after each horde, joiner, let-go and Best gun.';

/** The tile hover hint (ID-247, ID-248): the DPS is paper damage; Power is what Best gun goes by. */
const DPS_HINT = 'Power counts reach and reload too, as Best gun does.';

/** Why the squad can't change now (ID-147): it is picked between hordes. */
export const SQUAD_WAIT = 'Pick the squad between hordes';

/** How the Roster names a survivor resting from an injury (ID-220), on their tab and card. */
export const INJURED = 'Injured';
/** The Treat button's words (ID-220): its cost, and what it says with no Medicine in stock. */
export const TREAT_LABEL = 'Treat · 1 Medicine';
export const NO_MEDICINE = 'No Medicine';
/** Why nobody can be treated now (ID-220): Medicine is used between hordes, never mid-fight. */
export const TREAT_WAIT = 'Treat the injured between hordes';
/** What a treat says on the status line. */
export const treatedText = (name: string): string => `${name} is treated: fit for the next horde.`;

/**
 * A card's DPS (ID-259), short enough for a phone's four-to-a-row card: tenths below 1,000
 * ("987.6"), whole up to 99,999 ("12345"), then the top bar's short form ("123k", "4.5M").
 * The card's label keeps the full figure.
 */
export function cardDps(n: number): string {
  // 999.95 and up would print "1000.0": six characters.
  if (n < 999.95) return n.toFixed(1);
  if (n < 100_000) return String(Math.floor(n));
  return shortCount(n);
}

/** A held gun's dmg/s in survivor `d`'s hands, as printed (level and profession, ID-152): the picker's figure. */
const heldDps = (h: Held, d: RosterDefender): string => survivorDps(squadSpec(d), h).toFixed(1);
/** The base gun's name: "SMG". */
const heldType = (h: Held): string => WEAPON_NAME[baseOf(h)];
/** The gun's role: "Marksman". */
const roleName = (h: Held): string => roleOf(baseOf(h))?.role ?? '';
