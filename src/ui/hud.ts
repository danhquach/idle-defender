// HUD over the canvas: status bar, the "camp is falling" warning, the 1-of-3 card
// panel, the replacement panel, the result panel, the horde
// cash shop row with the active skills, the commander's perks and Second Look's
// reroll, and a short toast (refused moves).
// Text reaches the page only through textContent. The panels' content builders live in the
// hud*.ts modules (docs/architecture.md, In-fight HUD); createHud wires them to the page.
import { campAfterPick, roomLock, type CampChoice } from '../core/camp.ts';
import {
  AMMO_CARDS,
  bansLeft,
  rerollsLeft,
  THROWABLE_CARDS,
  UPGRADE_IDS,
  UPGRADES,
} from '../core/cards.ts';
import {
  BOSSES,
  HORDE_ONLY,
  SHOP,
  SHOP_ITEMS,
  SKILL_IDS,
  SQUAD_SKILLS,
  SKILLS,
  type ShopItem,
  type SkillId,
} from '../core/data.ts';
import { bossHorde } from '../core/hordeboss.ts';
import { repairsLeft } from '../core/hordelookup.ts';
import type { Card, HordeState, UpgradeId } from '../core/hordetypes.ts';
import { type KitSlot } from '../core/hordeonly.ts';
import { localOf, MODES, modeOf, type Mode } from '../core/modes.ts';
import { replacePosts } from '../core/replace.ts';
import {
  lockText,
  hordeName,
  SHOP_NAME,
  ACTIVE_SKILL_NAME,
  MODE_NAME,
  KIT_NONE,
} from './text/index.ts';
import { type InjuryBand, type PowerBand } from '../core/squadpower.ts';
import { horrorAbility } from '../core/waves.ts';
import { SPEEDS, type Speed } from '../storage/settings.ts';
import { setVariant } from './kit.ts';
import { createHold } from './hold.ts';
import { classBadge } from './classicon.ts';
import { gradePip } from './gradepip.ts';
import { FIT_TIP, FIT_WORD } from './statlines.ts';
import { REFUSE_NOTE, type JoinCard } from './joining.ts';
import { isShortTouch } from './landscape.ts';
import { railIcon, type RailIcon } from './railicon.ts';
import { HUD_SPACE_SHORT } from './projection.ts';
import {
  ART_URLS,
  avatarOf,
  CARD_ICON,
  ENEMY_ART,
  REPAIRS_ICON,
  SHOP_ICON,
  SKILL_ICON,
  type ArtId,
} from './sprites.ts';
import {
  type PowerLine,
  BAND_WORD,
  type ResultScreen,
  type HordePicker,
  type SkillPick,
  type KitPick,
  type SquadCard,
  el,
  SPEED_KEYS,
  type DropTile,
  campKeyCap,
  CAMP_KEYS,
  AUTO_KEY,
  HOLD_MS,
  STRIKE_HINT,
  SKILL_KEYS,
  reducedMotion,
  PICK_MS,
  fightKeyName,
  OFFER_KEYS,
  OFFER_KEY_GUARD_MS,
  postName,
  defenderLabel,
  type Chip,
  type KitSlotPick,
  type ModeChoice,
  type HordeChoice,
  type Debrief,
  BEST_GUN_KEY,
  type CampScreen,
  SKIP_TITLE,
  TOAST_MS,
  AIM_HELD_PROMPT,
  AIM_PROMPT,
  AUTO_NOTE_MS,
} from './hudbase.ts';
import { POWER_METER_END, phoneLabel, FIT_TONE, traitItem } from './hudpickers.ts';
import {
  SWAPS_TIP,
  type HudButton,
  LOCKED_NOTE,
  REPAIRS_KEY,
  squadStatus,
  swapsLeftCount,
  swapNote,
  SWAP_NOTE,
  xpBar,
  statusText,
  fallingText,
  shopButtons,
  skillButtons,
  repairsButton,
  offerHolds,
  stashNowText,
  scrapNowText,
} from './hudstatus.ts';
import { FIRE_TAG, SCORCH_TAG, swarmMarker, bossBars, swarmCue, swarmEdge } from './hudcues.ts';
import { clockFill, clockLabel, clockLine } from './hudclock.ts';
import { clockOut } from '../core/timedhorde.ts';
import {
  JOIN_YES,
  JOIN_NO,
  HIDE_DETAILS,
  DETAILS,
  BEST_GUNS,
  AUTO_BEST_GUN_LABEL,
  AUTO_GUNS_HINT,
  NEW_BADGE,
  SQUAD_NO_LEVEL_UPS,
} from './hudsquad.ts';
import {
  type HeldCard,
  HELD_GAP,
  cardText,
  effectLine,
  rushLive,
  heldCards,
  momentumLeft,
} from './hudcards.ts';
import { campPickText, survivorText } from './hudresult.ts';

/**
 * The base view's start button: "Start Horde 10 · Boss horde" for a boss horde. The Horde
 * panel's picker names no boss on its button.
 */
export const startLabel = (hordeNumber: number): string =>
  `Start Horde ${hordeNumber}${horrorAbility(hordeNumber) ? ' · Boss horde' : ''}`;

/**
 * The injury band in words (ID-155), beside its colour so colour is never the only cue. Since
 * ID-184 the words say the result ("Win cost: ~1 down"), not just few, some or heavy,
 * and the power band whose colour it borrows.
 */
export const INJURY_WORD: Readonly<Record<InjuryBand, string>> = {
  few: 'nobody down',
  some: '~1 down',
  heavy: '1+ down',
};
export const INJURY_TONE: Readonly<Record<InjuryBand, PowerBand>> = {
  few: 'ok',
  some: 'close',
  heavy: 'short',
};
/** What each injury band means, as measured (ID-155): the pill's tooltip. */
export const INJURY_TIP: Readonly<Record<InjuryBand, string>> = {
  few: 'If you win, usually nobody goes down',
  some: 'If you win, about 1 survivor goes down on average',
  heavy: 'If you win, 1 or more survivors go down on average',
};
/** The words before the injury band (ID-155; "Win cost:" since ID-184). */
export const INJURY_LEAD = 'Win cost:';

/**
 * A Squad Power meter (ID-098): a fill in its band's colour and a tick at Recommended Power.
 * The fight's corner and the next horde's card (ID-200) each have one; `fillPowerMeter` sets it.
 */
function powerMeterNode(): HTMLElement {
  const meter = document.createElement('div');
  meter.className = 'hud-power-meter';
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-label', 'Squad Power against Recommended Power');
  const fill = document.createElement('div');
  fill.className = 'hud-power-fill';
  const tick = document.createElement('div');
  tick.className = 'hud-power-tick';
  meter.append(fill, tick);
  return meter;
}

/**
 * Sets `meter` (`powerMeterNode`) to `l`. The fill never runs past the meter's end: a squad
 * stronger than `POWER_METER_END` × Recommended fills it whole (ID-200).
 */
function fillPowerMeter(meter: HTMLElement, l: PowerLine): void {
  const share = Math.min(1, Math.max(0, l.fill));
  meter.dataset.band = l.band;
  meter.querySelector<HTMLElement>('.hud-power-fill')!.style.width = `${(100 * share).toFixed(1)}%`;
  meter.querySelector<HTMLElement>('.hud-power-tick')!.style.left = `${(100 * l.tick).toFixed(1)}%`;
  const end = Math.round(POWER_METER_END * l.rec);
  meter.setAttribute('aria-valuemax', String(end));
  meter.setAttribute('aria-valuenow', String(Math.min(l.power, end)));
  meter.setAttribute(
    'aria-valuetext',
    `${l.text} (${BAND_WORD[l.band]}; the mark is Recommended Power)`,
  );
}

/** What the card pick's buttons ask for (ID-210); the app checks each against the live fight. */
export type OfferAct = { act: 'reroll' } | { act: 'skip' } | { act: 'ban'; index: number };

export function createHud(
  root: HTMLElement,
  onChoose: (index: number) => void,
  onDone: () => void,
  onReplace: (defenderId: string, postId: number) => void,
  onSkip: () => void,
  onBuy: (item: ShopItem) => void,
  onArm: (skill: SkillId) => void,
  onOffer: (act: OfferAct) => void,
  onCampPick: (choice: CampChoice) => void,
  onSpeed: (speed: Speed) => void,
  /** The horde-only build's HUD (ID-066): the minimal top bar with the XP bar, no shop row. */
  squad: boolean = HORDE_ONLY,
): {
  update(state: HordeState, armed?: SkillId | null): void;
  speed(speed: Speed, paused: boolean): void;
  /**
   * Whether the empty field is running fast (ID-164): the 5× button is outlined, and a chip
   * under the speed buttons says so where there is room for it (not on a phone).
   */
  skipping(on: boolean): void;
  /**
   * Whether a fight is on (ID-165): the pause button shows only then. The app says, as a
   * start screen's preview state reads as fighting too.
   */
  fighting(on: boolean): void;
  /** Where the pause button goes (ID-165); the app sets it once. */
  onPause(handler: () => void): void;
  showResult(screen: ResultScreen): void;
  /** Takes the result or start screen down without its button (debug mode's Start, ID-197). */
  hideResult(): void;
  /**
   * Sets the Scrap balance a shown win screen reports (ID-208) in place: only its "now"
   * figure changes, so nothing open, picked or scrolled on it moves.
   */
  resultScrap(now: number): void;
  /**
   * Sets the stash count a shown win screen's drop tile reports (ID-209) in place ("Stash 15/40"
   * after a craft added a gun): only that figure changes.
   */
  resultStash(count: number, cap: number): void;
  /**
   * The squad as it stands now, by id (ID-157): a "New" card of someone benched or let go
   * since goes. Nothing with the result screen down.
   */
  showSquad(ids: ReadonlySet<string>): void;
  /** Where a horde picked from the picker goes (ID-098); the app sets it once. */
  onHordePick(handler: (horde: number) => void): void;
  /** Where a mode picked on the mode switch goes (ID-218); the app sets it once. */
  onModePick(handler: (mode: Mode) => void): void;
  /** The picker redrawn (ID-098), its bands read off the squad as it stands now. */
  showPicker(picker: HordePicker): void;
  /** Where a skill toggled in the skill pick goes (ID-100); the app sets it once. */
  onSkillPick(handler: (skill: SkillId) => void): void;
  /** The skill pick redrawn (ID-100) once the app has saved a toggle. */
  showSkills(pick: SkillPick): void;
  /** Where a starting card picked from a slot's list goes (null: None); the app sets it once (ID-284). */
  onKitPick(handler: (slot: KitSlot, card: UpgradeId | null) => void): void;
  /** The starting pick redrawn (ID-284) once the app has saved a choice. */
  showKit(pick: KitPick | undefined): void;
  /** Where an Accept or Refuse on the offer tile goes (ID-150); the app sets it once. */
  onJoin(handler: (id: string, accept: boolean) => void): void;
  /**
   * Asked as the result or start screen's button is pressed (ID-150): false keeps the panel
   * up and nothing happens; the app sets it once. It may answer later (the game's confirm,
   * ID-191): the panel stays up meanwhile, and a press then is ignored.
   */
  onLeave(check: () => boolean | Promise<boolean>): void;
  /** The offer tile redrawn (ID-150): who is still asking to join; none hides it. */
  showJoin(cards: readonly JoinCard[], keep?: boolean): void;
  /**
   * An answer given on the offer line (ID-182): `text` (`answerText`) stays on it after the
   * toast is gone. Nothing with the result screen down.
   */
  noteJoin(text: string): void;
  /**
   * Survivor `card` just accepted into the squad (ID-157): their card in the Squad section
   * (added when the screen has none for them, as a win shows only level-ups), marked "New"
   * and scrolled into view. Nothing with the result screen down.
   */
  showJoined(card: SquadCard): void;
  /** Where the Airstrike's Auto toggle goes (ID-140); the app sets it once. */
  onAutoStrike(handler: () => void): void;
  /** Where the Field Repairs button goes (ID-231); the app sets it once. */
  onRepairs(handler: () => void): void;
  /** The Auto toggle shown on or off (ID-140). */
  showAutoStrike(on: boolean): void;
  /** "Auto on" / "Auto off" above the skill bar for `AUTO_NOTE_MS` (ID-232); not on startup. */
  autoNote(on: boolean): void;
  /** The hold ring round the Airstrike button while its key is held (ID-232). */
  strikeHolding(on: boolean): void;
  /** The Airstrike's one-time "Tap to aim · Hold for Auto" hint shown or put away (ID-232). */
  strikeHint(show: boolean): void;
  /** Squad Power against Recommended Power for the fight's corner (ID-098); null hides it. */
  fightPower(line: PowerLine | null): void;
  show(visible: boolean): void;
  /** Shows `text` for `ms` (2 s unless said). */
  toast(text: string, ms?: number): void;
  bottomSpace(): number;
  /**
   * Screen px from the page's top to the held cards' strip's bottom (ID-113), measured
   * with the most cards a horde can hold, so the field never moves as cards come; 0 where
   * the strip never shows.
   */
  topSpace(): number;
} {
  const hud = el('div', 'hud');
  const bar = el('div', squad ? 'hud-bar hud-fight-bar hud-corner-bar' : 'hud-bar hud-fight-bar');
  // The horde-only fight corner (ID-098, layout B): a square horde badge, and beside it one
  // panel with the wave, the fight's level and XP bar, and Squad Power against Recommended.
  const corner = el('div', 'hud-corner');
  const badge = el('div', 'hud-badge');
  const badgeNum = el('span', 'hud-badge-num');
  const badgeBoss = el('span', 'hud-badge-boss', '☠');
  badgeBoss.setAttribute('aria-hidden', 'true');
  const badgeLabel = el('span', 'hud-badge-label');
  badge.append(badgeLabel, badgeNum, badgeBoss);
  const cornerPanel = el('div', 'hud-corner-panel');
  cornerPanel.setAttribute('role', 'group');
  cornerPanel.setAttribute('aria-label', 'Horde status');
  const waveLine = el('p', 'hud-corner-wave');
  // Swaps left (ID-148) at the wave line's end; hidden with nobody on the bench.
  const swapsChip = el('span', 'hud-corner-swaps');
  swapsChip.title = SWAPS_TIP;
  swapsChip.hidden = true;
  // "Swaps left 3": the word "left" is its own span, so the phone strip can drop it ("Swaps 3", ID-367).
  const swapsNum = document.createTextNode('');
  swapsChip.append('Swaps ', el('span', 'hud-swaps-word', 'left '), swapsNum);
  const waveRow = el('div', 'hud-corner-top');
  // A timed horde's clock (ID-339): a thin bar under the line, filling as the clock runs.
  const clockBar = el('div', 'hud-corner-clock');
  clockBar.setAttribute('role', 'meter');
  clockBar.setAttribute('aria-valuemin', '0');
  const clockFillEl = el('div', 'hud-corner-clock-fill');
  clockBar.append(clockFillEl);
  clockBar.hidden = true;
  waveRow.append(waveLine, swapsChip, clockBar);
  // "X takes over from Y" after a mid-fight swap (ID-148), on fight time.
  const swapNoteEl = el('div', 'hud-toast hud-swap-note');
  swapNoteEl.setAttribute('role', 'status');
  swapNoteEl.hidden = true;
  // The note showing, and when (real ms) it last changed.
  let noteShown: string | null = null;
  let noteAt = 0;
  const xpRow = el('div', 'hud-corner-row hud-xp');
  const xpLabel = el('span', 'hud-xp-label');
  const xpMeter = el('meter', 'hud-xp-meter');
  xpMeter.min = 0;
  xpRow.append(xpLabel, xpMeter);
  const powerRow = el('div', 'hud-corner-row hud-power');
  const powerLabel = el('span', 'hud-power-label');
  // Squad Power's fill in its band's colour, a tick at Recommended; the number is always shown.
  const powerMeter = powerMeterNode();
  powerRow.append(powerLabel, powerMeter);
  powerRow.hidden = true;
  cornerPanel.append(waveRow, xpRow, powerRow);
  corner.append(badge, cornerPanel);
  corner.hidden = !squad;
  bar.append(...(squad ? [corner] : []));
  // Squad Power and Recommended Power for the fight under way, set by the app at its start.
  let fightLine: PowerLine | null = null;
  const showFightPower = (): void => {
    powerRow.hidden = fightLine === null;
    if (!fightLine) return;
    const l = fightLine;
    if (powerLabel.textContent !== l.text) powerLabel.textContent = l.text;
    powerRow.dataset.band = l.band;
    fillPowerMeter(powerMeter, l);
  };
  // One row per boss on the field (ID-099): never more than BOSSES.max at once, one more in
  // Hell (ID-218).
  const boss = el('div', 'hud-boss');
  const bossRows = Array.from({ length: BOSSES.max + MODES.hell.extraBoss }, (_, i) => {
    const row = el('div', 'hud-boss-row');
    // Name, skill tag and HP in their own spans, so a tag never pushes the HP out.
    const label = el('div', 'hud-boss-label');
    label.id = `hud-boss-label-${i}`;
    // The name in two spans (ID-340): the ellipsis cuts the head only, so the squad skill shows whole.
    const name = el('span', 'hud-boss-name');
    const nameHead = el('span', 'hud-boss-name-head');
    const nameTail = el('span', 'hud-boss-name-tail');
    name.append(nameHead, nameTail);
    const cue = el('span', 'hud-boss-cue');
    cue.hidden = true;
    // Suppressing Fire (ID-235): a tag by the HP while the boss is under fire.
    const fire = el('span', 'hud-boss-fire');
    fire.textContent = FIRE_TAG;
    fire.hidden = true;
    // Cauterise (ID-245): a tag while the boss is scorched.
    const scorch = el('span', 'hud-boss-scorch');
    scorch.textContent = SCORCH_TAG;
    scorch.hidden = true;
    const hpText = el('span', 'hud-boss-hptext');
    label.append(name, cue, fire, scorch, hpText);
    const meter = el('meter', 'hud-boss-hp');
    meter.min = 0;
    meter.setAttribute('aria-labelledby', label.id);
    row.append(label, meter);
    row.hidden = true;
    boss.append(row);
    return { row, name, nameHead, nameTail, cue, fire, scorch, hpText, meter };
  });
  boss.hidden = true;
  // The swarm banner (ID-121): its title, and the countdown while the wave is incoming.
  const swarm = el('div', 'hud-swarm');
  swarm.setAttribute('role', 'status');
  const swarmTitle = el('span', 'hud-swarm-title');
  const swarmCount = el('span', 'hud-swarm-count');
  // The title speaks; a number read out every second would only be noise.
  swarmCount.setAttribute('aria-hidden', 'true');
  swarm.append(swarmTitle, swarmCount);
  swarm.hidden = true;
  // A red glow at the field's edges while a swarm hits (ID-121).
  const swarmEdgeEl = el('div', 'hud-swarm-edge');
  swarmEdgeEl.hidden = true;
  // Fight speed and the Space pause (ID-062), top right beside the Menu button.
  const speed = el('div', 'hud-speed');
  speed.setAttribute('role', 'group');
  speed.setAttribute('aria-label', 'Game speed');
  // Read out when the fight is held (ID-062); the pause button shows it on screen (ID-165).
  const pausedChip = el('span', 'menu-chip sr-only', 'Paused');
  pausedChip.append(el('kbd', 'menu-key', 'Space'));
  pausedChip.setAttribute('role', 'status');
  pausedChip.hidden = true;
  const speedButtons = SPEEDS.map((sp) => {
    const button = el('button', 'hud-speed-button');
    button.type = 'button';
    button.append(`${sp}×`, el('kbd', 'menu-key', SPEED_KEYS[sp]));
    button.dataset.speed = String(sp);
    button.setAttribute('aria-keyshortcuts', SPEED_KEYS[sp]);
    button.addEventListener('click', () => onSpeed(sp));
    return button;
  });
  // The pause as a button too (ID-165), for mouse and touch: it does what Space does.
  let onPauseToggle: () => void = () => {};
  const pauseButton = el('button', 'hud-speed-button hud-pause');
  pauseButton.type = 'button';
  pauseButton.append(el('span', 'hud-pause-icon'), el('kbd', 'menu-key', 'Space'));
  pauseButton.setAttribute('aria-keyshortcuts', 'Space');
  pauseButton.setAttribute('aria-label', 'Pause');
  pauseButton.setAttribute('aria-pressed', 'false');
  pauseButton.title = 'Pause (Space)';
  pauseButton.hidden = true;
  pauseButton.addEventListener('click', () => onPauseToggle());
  // The empty field fast-forwarded (ID-164): shown under the buttons, so the row never shifts.
  const skipChip = el('span', 'hud-skip-chip', 'Fast-forward »');
  skipChip.setAttribute('aria-hidden', 'true');
  skipChip.hidden = true;
  speed.append(skipChip, pausedChip, ...speedButtons, pauseButton);
  // A held fight on screen (ID-165): the field dims under the word, clicks pass through.
  const pausedVeil = el('div', 'hud-paused-veil');
  pausedVeil.append(el('span', 'hud-paused-word', 'Paused'));
  pausedVeil.setAttribute('aria-hidden', 'true');
  pausedVeil.hidden = true;
  // Whether a fight is on (the app says; a start screen's preview isn't one) and held.
  let fightOn = false;
  let heldNow = false;
  const drawPause = (): void => {
    pauseButton.hidden = !fightOn;
    pausedVeil.hidden = !(fightOn && heldNow);
    pausedChip.hidden = !(fightOn && heldNow);
  };
  const warning = el('div', 'hud-warning');
  warning.setAttribute('role', 'alert');
  warning.hidden = true;
  const cards = el('div', 'hud-panel hud-cards');
  const replace = el('div', 'hud-panel hud-replace');
  replace.hidden = true;
  const result = el('div', 'hud-panel hud-result');
  const resultTitle = el('h2', 'hud-result-title');
  // The horde-only panel's header (ID-196, ID-200): the title, the numbers on one line
  // (waves, Scrap, XP), then a row of small tags for what happened, with "Details".
  const headStats = el('p', 'debrief-stats');
  // A list, so a screen reader parts the numbers instead of running them together.
  headStats.setAttribute('role', 'list');
  const headChips = el('div', 'debrief-chips');
  // The phone shell's next goal (ID-288): beside the numbers, in the header's empty space,
  // instead of a line of its own in the body. Hidden elsewhere, where the body shows it.
  const headGoal = el('p', 'debrief-goal-head');
  headGoal.hidden = true;
  const resultHead = el('div', 'hud-result-head');
  resultHead.append(resultTitle, headStats, headGoal, headChips);
  const resultList = el('ul', 'hud-result-list');
  const picker = el('div', 'hud-picker');
  const campPicker = el('div', 'hud-picker');
  // The body between the header and the footer: on the horde-only panel, the part that scrolls.
  const resultBody = el('div', 'hud-result-scroll');
  resultBody.append(resultList, picker, campPicker);
  // The body fades out at its foot while more is below it (ID-200): a card cut off at the
  // edge reads as "scroll for more", not as something lying under the footer.
  const drawMore = (): void => {
    const more = resultBody.scrollHeight - resultBody.clientHeight - resultBody.scrollTop > 1;
    resultBody.toggleAttribute('data-more', more);
  };
  resultBody.addEventListener('scroll', drawMore, { passive: true });
  // Who is asking to join (ID-150): one row each with Accept and Refuse; hidden once answered.
  const joinBox = el('section', 'debrief-join');
  joinBox.setAttribute('aria-label', 'Asking to join');
  joinBox.hidden = true;
  // The fade follows the body's size and its content's (a window resized, details opened,
  // an answer given). No observer under jsdom.
  if (typeof ResizeObserver !== 'undefined') {
    const watch = new ResizeObserver(drawMore);
    for (const node of [resultBody, picker, joinBox]) watch.observe(node);
  }
  let onAnswerJoin: (id: string, accept: boolean) => void = () => {};
  /** The answers given on the screen's offer line (`Debrief.join`), so far. */
  let joinAnswers: string[] = [];
  // The drop tile on the result screen now up (ID-209): its stash count is refreshed in place.
  let shownDrop: DropTile | null = null;
  // Auto Best Gun's switch and line of the screen shown (ID-319); null before the node is researched.
  let shownAutoGuns: Debrief['autoGuns'] | null = null;
  /**
   * Draws the offer line (ID-182, ID-196) from `cards`, who is asking now: one row each with
   * Accept and Refuse, then each answer given (it stays). Hidden when it has nothing to say.
   */
  function drawJoin(cards: readonly JoinCard[], keep = false): void {
    const had = keep || joinBox.contains(document.activeElement);
    joinBox.hidden = cards.length === 0 && joinAnswers.length === 0;
    // While anyone still asks, the card sticks to the body's top (ID-200): a scroll, or the
    // reveal of a newcomer's card, never takes the answers out of view.
    joinBox.toggleAttribute('data-asking', cards.length > 0);
    // One line each (ID-196): the name and profession, then Accept and Refuse.
    const rows = cards.map((c) => {
      const row = el('div', 'join-row');
      row.dataset.joiner = c.id;
      const answer = (accept: boolean): HTMLButtonElement => {
        // A tick or a cross (ID-200): small; the word is in the button's label and tooltip.
        const b = el('button', 'hud-button join-btn', accept ? JOIN_YES : JOIN_NO);
        b.type = 'button';
        setVariant(b, accept ? 'primary' : 'secondary');
        b.setAttribute('aria-label', `${accept ? 'Accept' : 'Refuse'} ${c.name}`);
        // On hover, the word with what the profession brings, or the refusal note ("Refused
        // survivors are gone for good."), which says it.
        b.title = accept ? `Accept: ${c.job}` : REFUSE_NOTE;
        b.addEventListener('click', () => {
          if (!result.hidden) onAnswerJoin(c.id, accept);
        });
        return b;
      };
      const who = el('p', 'join-who');
      who.append(el('strong', 'join-name', c.name), ` · ${c.profession} asks to join`);
      who.title = `${c.sub}. ${c.job}`;
      row.append(who, answer(true), answer(false));
      return row;
    });
    const answered = joinAnswers.map((t) => el('p', 'join-answer', t));
    joinBox.replaceChildren(...rows, ...answered);
    // An answer keeps the keyboard in the tile, else on the button that moves on.
    if (had) (joinBox.querySelector<HTMLButtonElement>('button') ?? back).focus();
  }
  const back = el('button', 'hud-button');
  back.type = 'button';
  // Start Horde's key (ID-322), horde-only: the cap rides after the label, kept by each redraw.
  const startCap = squad ? campKeyCap(document, CAMP_KEYS.start) : null;
  if (startCap) back.setAttribute('aria-keyshortcuts', CAMP_KEYS.start);
  const backText = (text: string): void => {
    back.replaceChildren(text, ...(startCap ? [startCap] : []));
    if (startCap) back.title = `${text} (${CAMP_KEYS.start})`;
  };
  back.addEventListener('click', () => {
    // Hide at once so a double click can't finish the same horde twice.
    if (result.hidden || back.disabled) return;
    if (leaving) return;
    // Asked first (ID-150: someone still asking to join); a no keeps the panel up.
    const ok = canLeave();
    if (ok === true) {
      finishLeave();
      return;
    }
    if (ok === false) return;
    leaving = true;
    void ok.then(
      (yes) => {
        leaving = false;
        // The panel may have gone, or the button been locked, while the question was up.
        if (yes && !result.hidden && !back.disabled) finishLeave();
      },
      () => {
        leaving = false;
      },
    );
  });
  function finishLeave(): void {
    result.hidden = true;
    onDone();
  }
  let leaving = false;
  let canLeave: () => boolean | Promise<boolean> = () => true;
  // The button sits in a footer: a horde-only panel pins it (ID-067). Two columns (ID-200):
  // the next horde's card (the picker, its power meter and readiness), then the difficulty
  // and the skills over the button (ID-299).
  const foot = el('div', 'hud-result-foot');
  // The horde picker (ID-098), the next horde's card.
  const pickBlock = el('div', 'hud-horde-pick');
  pickBlock.hidden = true;
  // The skill pick for the next horde (ID-100), above the button.
  const skillBlock = el('div', 'hud-skill-pick');
  skillBlock.setAttribute('role', 'group');
  skillBlock.hidden = true;
  let onPickSkill: (skill: SkillId) => void = () => {};
  // The starting pick for the next horde (ID-284): a button per slot, beside the skills; its list
  // sits on the hud root (the panel clips and, on a short window, transforms what is inside it).
  const kitBlock = el('div', 'hud-kit-pick');
  kitBlock.setAttribute('role', 'group');
  kitBlock.setAttribute('aria-label', 'Starting cards');
  kitBlock.hidden = true;
  const kitList = el('div', 'hud-kit-list');
  kitList.setAttribute('role', 'listbox');
  kitList.hidden = true;
  root.append(kitList);
  let onPickKit: (slot: KitSlot, card: UpgradeId | null) => void = () => {};
  let openKit: KitSlot | null = null;
  // The difficulty pick (ID-299), at the head of the skills' column.
  const modeBlock = el('div', 'hud-mode-pick');
  modeBlock.hidden = true;
  const startRow = el('div', 'hud-start-row');
  startRow.append(modeBlock, skillBlock, kitBlock, back);
  foot.append(pickBlock, startRow);
  let onPickHorde: (horde: number) => void = () => {};
  let onPickMode: (mode: Mode) => void = () => {};
  result.append(resultHead, resultBody, foot);
  const toast = el('div', 'hud-toast');
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const shop = el('div', 'hud-shop');
  // The armed skill's caption (ID-100, ID-107), on its own line above the buttons.
  const aimCaption = el('p', 'hud-aim-caption', '');
  aimCaption.setAttribute('role', 'status');
  aimCaption.hidden = true;
  shop.append(aimCaption);
  // Each button: its icon (decoration only, so a screen reader reads the label) and its label.
  const iconButton = (className: string, icon: ArtId, onClick: (e: MouseEvent) => void) => {
    const button = el('button', className);
    button.type = 'button';
    button.addEventListener('click', onClick);
    const img = el('img', 'hud-icon');
    img.src = ART_URLS[icon] ?? '';
    img.alt = '';
    const label = el('span', 'hud-shop-label');
    // Cash is the only cost here, so it is the short one whenever the button is unaffordable;
    // the class reds it only under `.btn-unaffordable`.
    const cost = el('span', 'btn-cost btn-cost-short');
    button.append(img, label, cost);
    shop.append(button);
    return { button, label, cost };
  };
  /** Shows `b` on its button: the label, the cost after a dot, and the kit look (ID-056). */
  const showButton = (
    item: { button: HTMLButtonElement; label: HTMLElement; cost: HTMLElement },
    b: HudButton,
  ): void => {
    const label = b.cost ? `${b.label} · ` : b.label;
    if (item.label.textContent !== label) item.label.textContent = label;
    if (item.cost.textContent !== b.cost) item.cost.textContent = b.cost;
    // Want of cash shows as the red cost, a missing research as a short note.
    setVariant(item.button, b.variant, b.variant === 'locked' ? LOCKED_NOTE : '');
    item.button.disabled = b.disabled;
    item.button.title = b.reason;
  };
  const shopItems = SHOP_ITEMS.map((item) =>
    iconButton('hud-button hud-shop-item', SHOP_ICON[item], () => onBuy(item)),
  );
  const skillItems = SKILL_IDS.map((skill) => {
    const item = iconButton('hud-button hud-shop-item hud-skill', SKILL_ICON[skill], (e) => {
      // The click after an Airstrike hold that fired, or was cancelled, is not a tap (ID-232).
      // Pointer clicks only (`detail` 0 is the keyboard or a script): Enter and Space always
      // aim. It asks the hold, which forgets at the next press, so no flag goes stale.
      if (skill === 'airstrike' && e.detail > 0) {
        const how = strikeHold.outcome;
        if (how === 'hold' || how === 'cancel') return;
      }
      onArm(skill);
    });
    // The horde-only build's key for it (ID-100); empty, and so hidden, in the full game.
    const key = el('kbd', 'menu-key hud-skill-key');
    key.hidden = true;
    item.button.append(key);
    item.button.addEventListener('animationend', () =>
      item.button.classList.remove('hud-skill-ready'),
    );
    return { ...item, key, cooling: false };
  });
  // Airstrike auto-aim (ID-140, ID-232): a small "Auto" pill on the Airstrike button's
  // top-right corner (a button can't hold another, so it is the button's sibling in a
  // wrapper), usable any time in a fight, during picks too. Holding the button for HOLD_MS
  // turns Auto on or off too: a ring fills round it, and the click that follows a fired hold
  // is swallowed. A tap still aims by the button's own click, so Enter and Space work.
  const strikeItem = skillItems[SKILL_IDS.indexOf('airstrike')]!;
  const strikeWrap = el('span', 'hud-strike');
  const autoPill = el('button', 'hud-auto-pill');
  autoPill.type = 'button';
  autoPill.setAttribute('aria-keyshortcuts', AUTO_KEY);
  // Its name is "Auto" and `aria-pressed` says on or off; the tick and the hints are for the
  // eyes only, so a reader never hears them as well.
  autoPill.setAttribute('aria-label', 'Auto');
  const pillTick = el('span', 'hud-auto-tick', '\u2713');
  const pillWord = el('span', 'hud-auto-word', 'Auto');
  // The hint names the hold (PM, ID-232): "Hold Q" with the Airstrike's key (the horde-only
  // build; `update` sets it from the button's slot), "Hold" in the full game, which has no
  // skill keys; on touch, which has no keys, "Press & Hold" (the CSS picks one). E still
  // toggles; the tooltip and `aria-keyshortcuts` say so.
  const pillKey = el('kbd', 'menu-key hud-auto-key hud-auto-desk', 'Hold');
  const pillTouch = el('kbd', 'menu-key hud-auto-key hud-auto-touch', 'Press & Hold');
  for (const part of [pillTick, pillWord, pillKey, pillTouch]) {
    part.setAttribute('aria-hidden', 'true');
    autoPill.append(part);
  }
  // The hold ring: drawn round the button, filling while a hold runs; no input of its own.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const holdRing = document.createElementNS(SVG_NS, 'svg');
  holdRing.setAttribute('class', 'hud-hold-ring');
  holdRing.setAttribute('viewBox', '0 0 100 100');
  holdRing.setAttribute('preserveAspectRatio', 'none');
  holdRing.setAttribute('aria-hidden', 'true');
  const ringPath = document.createElementNS(SVG_NS, 'rect');
  for (const [k, v] of Object.entries({
    x: '1',
    y: '1',
    width: '98',
    height: '98',
    rx: '10',
    pathLength: '100',
  })) {
    ringPath.setAttribute(k, v);
  }
  // The fill takes as long as the hold (the CSS's own 0.5 s is only the fallback).
  ringPath.style.animationDuration = `${HOLD_MS}ms`;
  holdRing.append(ringPath);
  // The one-time hint (ID-232), above the button; the app shows and hides it.
  const strikeHint = el('span', 'hud-strike-hint', STRIKE_HINT);
  strikeHint.setAttribute('role', 'status');
  strikeHint.hidden = true;
  strikeItem.button.before(strikeWrap);
  strikeWrap.append(strikeItem.button, autoPill, holdRing, strikeHint);
  let autoHandler: (() => void) | null = null;
  autoPill.addEventListener('click', () => autoHandler?.());
  const showAuto = (on: boolean): void => {
    autoPill.setAttribute('aria-pressed', String(on));
    strikeWrap.dataset.auto = on ? 'on' : 'off';
    autoPill.title = on
      ? `Airstrike fires by itself on the biggest group (hold the Airstrike or press ${AUTO_KEY} to turn off)`
      : `Turn on to fire the Airstrike by itself on the biggest group (hold the Airstrike or press ${AUTO_KEY})`;
  };
  showAuto(false);
  const strikeHold = createHold(HOLD_MS, () => {
    strikeWrap.classList.remove('hud-strike-holding');
    autoHandler?.();
  });
  // Only the primary button or finger of the button itself starts a hold; the pill is its
  // own button, and a locked Airstrike (no pill) has no Auto to change. No setPointerCapture here: Chrome would retarget the click to the wrapper
  // and the button's own click (the tap that aims) would never fire.
  strikeWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || autoPill.hidden || autoPill.contains(e.target as Node))
      return;
    strikeHold.down();
    strikeWrap.classList.add('hud-strike-holding');
  });
  const endStrikeHold = (e: PointerEvent, how: 'up' | 'cancel'): void => {
    if (!e.isPrimary) return;
    if (how === 'up') strikeHold.up();
    else strikeHold.cancel();
    strikeWrap.classList.remove('hud-strike-holding');
  };
  strikeWrap.addEventListener('pointerup', (e) => endStrikeHold(e, 'up'));
  strikeWrap.addEventListener('pointercancel', (e) => endStrikeHold(e, 'cancel'));
  strikeWrap.addEventListener('pointerleave', (e) => endStrikeHold(e, 'cancel'));
  // A long press never opens the browser's menu (the CSS stops the callout and selection).
  strikeWrap.addEventListener('contextmenu', (e) => e.preventDefault());
  // The "Auto on" / "Auto off" note above the skill bar (ID-232), for a moment.
  const autoNoteEl = el('p', 'hud-auto-note');
  autoNoteEl.setAttribute('role', 'status');
  autoNoteEl.hidden = true;
  shop.append(autoNoteEl);
  let autoNoteTimer: ReturnType<typeof setTimeout> | undefined;
  // Field Repairs (ID-231): its own button after the Airstrike group, usable any time in a
  // fight, during picks too; it never arms or aims. Shown once a Repair Crew pick leaves a charge.
  const repairsItem = iconButton('hud-button hud-shop-item hud-repairs', REPAIRS_ICON, () =>
    repairsHandler?.(),
  );
  let repairsHandler: (() => void) | null = null;
  repairsItem.button.hidden = true;
  repairsItem.button.setAttribute('aria-keyshortcuts', REPAIRS_KEY);
  const repairsKey = el('kbd', 'menu-key hud-skill-key', REPAIRS_KEY);
  repairsKey.setAttribute('aria-hidden', 'true');
  repairsItem.button.append(repairsKey);
  // Its tallest look, so the bar's measured height (`bottomSpace`) covers it.
  repairsItem.label.textContent = 'Field Repairs · used';
  setVariant(repairsItem.button, 'secondary', '');
  // In the horde-only build only the picked skills show, and no cash shop (ID-066, ID-100).
  if (squad) for (const item of shopItems) item.button.hidden = true;
  // Each button starts in its tallest look (name · cost, locked with its note), so the
  // bar's measured height (`bottomSpace`) covers any fight's before the first update,
  // which redraws every button. The HUD stays hidden until then.
  const rest = [
    ...SHOP_ITEMS.map((i) => ({ name: SHOP_NAME[i], cost: SHOP[i].cost })),
    ...SKILL_IDS.map((k) => ({ name: ACTIVE_SKILL_NAME[k], cost: SKILLS[k].cost })),
  ];
  [...shopItems, ...skillItems].forEach((item, i) => {
    item.label.textContent = `${rest[i]!.name} · `;
    item.cost.textContent = String(rest[i]!.cost);
    setVariant(item.button, 'locked', LOCKED_NOTE);
  });
  // The horde-only build's skills are never locked or paid for: their tallest look is
  // the name and a key (ID-100).
  if (squad) {
    for (const item of skillItems) {
      item.label.textContent = item.label.textContent!.replace(' · ', '');
      item.cost.textContent = '';
      item.key.textContent = SKILL_KEYS[0]!;
      item.key.hidden = false;
      setVariant(item.button, 'secondary', '');
    }
  }
  // The upgrade cards held this horde (ID-113), under the corner: one chip each, its
  // level on it; hovering, focusing or tapping one shows its name and effect below.
  const held = el('div', 'hud-held');
  held.setAttribute('role', 'group');
  held.setAttribute('aria-label', 'Upgrade cards held');
  held.hidden = true;
  const heldRow = el('div', 'hud-held-row');
  // The chip's own label reads it out; the tip is for the eyes.
  const heldTip = el('div', 'hud-held-tip');
  heldTip.setAttribute('aria-hidden', 'true');
  heldTip.hidden = true;
  held.append(heldRow, heldTip);
  let heldShown = '';
  let heldSpaceFor: boolean | null = null;
  let heldCardsNow: HeldCard[] = [];
  // The card whose tip shows, and whether a click or tap pinned it open.
  let tipFor: UpgradeId | null = null;
  let tipPinned = false;
  const chipOf = (id: UpgradeId): HTMLButtonElement | undefined =>
    [...heldRow.querySelectorAll<HTMLButtonElement>('.hud-held-card')].find(
      (b) => b.dataset.card === id,
    );
  function showTip(id: UpgradeId | null, pinned = false): void {
    const card = heldCardsNow.find((c) => c.id === id);
    tipFor = card ? card.id : null;
    tipPinned = card !== undefined && pinned;
    for (const b of heldRow.querySelectorAll<HTMLButtonElement>('.hud-held-card'))
      b.setAttribute('aria-expanded', String(b.dataset.card === tipFor));
    heldTip.hidden = !card;
    if (!card) return heldTip.replaceChildren();
    heldTip.replaceChildren(
      el('strong', 'hud-held-tip-title', card.title),
      el('span', 'hud-held-tip-effect', card.effect),
      ...(card.addOn ? [el('span', 'hud-held-tip-addon', card.addOn.line)] : []),
      ...(card.cost ? [el('span', 'hud-held-tip-cost', card.cost)] : []),
      ...(card.live ? [el('span', 'hud-held-tip-live', card.live.text)] : []),
      el('span', 'hud-held-tip-kind', card.kind),
    );
    // Under its chip (where a scrolled row has moved it), kept inside the window: between
    // the rails on the phone shell (ID-273), whose chips scroll sideways.
    const chip = chipOf(card.id);
    const left = held.getBoundingClientRect().left;
    const shell = isShortTouch(window);
    const lo = shell ? HUD_SPACE_SHORT.left - left : 0;
    const hi =
      window.innerWidth - (shell ? HUD_SPACE_SHORT.right : 16) - left - heldTip.offsetWidth;
    // From the boxes, not offsetLeft: engines differ on whether a scrolled parent counts.
    const at = chip ? chip.getBoundingClientRect().left - left : 0;
    heldTip.style.left = `${Math.max(lo, Math.min(at, hi))}px`;
  }
  // Where the strip ends (its rows wrap with the window's width), so the boss bars,
  // warning and toast sit under it, not on it; 0 while it is hidden or not laid out.
  const heldSpace = (): void => {
    const bottom =
      held.hidden || held.offsetHeight === 0 ? 0 : held.offsetTop + held.offsetHeight + HELD_GAP;
    hud.style.setProperty('--hud-held-bottom', `${bottom}px`);
  };
  window.addEventListener('resize', () => {
    heldSpace();
    // The chips may have moved to another row: the open tip goes under its chip again.
    if (tipFor !== null) showTip(tipFor, tipPinned);
  });
  // A tap anywhere else puts a pinned tip away.
  document.addEventListener('pointerdown', (e) => {
    if (tipFor !== null && !(e.target instanceof Node && held.contains(e.target))) showTip(null);
  });
  function drawHeld(list: HeldCard[]): void {
    heldCardsNow = list;
    heldRow.replaceChildren(
      ...list.map((c) => {
        const chip = el(
          'button',
          `hud-held-card hud-held-${UPGRADES[c.id].rarity}${c.id === 'adrenaline-rush' && c.live ? ` hud-held-live${c.live.heavy ? ' hud-held-live-heavy' : ''}` : ''}`,
        );
        chip.type = 'button';
        chip.dataset.card = c.id;
        chip.setAttribute('aria-label', c.spoken);
        chip.setAttribute('aria-expanded', 'false');
        const img = el('img', 'hud-held-icon');
        img.src = ART_URLS[CARD_ICON[c.id]] ?? '';
        img.alt = '';
        chip.append(img);
        // The slot's add-on (ID-350) as a small second icon on the chip's upper left.
        if (c.addOn) {
          const add = el('img', 'hud-held-addon');
          add.src = ART_URLS[CARD_ICON[c.addOn.id]] ?? '';
          add.alt = '';
          add.dataset.addon = c.addOn.id;
          chip.append(add);
        }
        // A running cost's countdown (ID-137) takes the badge's place, in the warning colour.
        if (c.badge) {
          chip.append(
            el('span', c.cost ? 'hud-held-badge hud-held-badge-cost' : 'hud-held-badge', c.badge),
          );
        }
        chip.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'mouse' && !tipPinned) showTip(c.id);
        });
        chip.addEventListener('pointerleave', (e) => {
          if (e.pointerType === 'mouse' && !tipPinned && tipFor === c.id) showTip(null);
        });
        chip.addEventListener('focus', () => {
          if (!tipPinned) showTip(c.id);
        });
        // Focus leaving the strip puts even a pinned tip away, so the keyboard can close it.
        chip.addEventListener('blur', (e) => {
          const out = !(e.relatedTarget instanceof Node && held.contains(e.relatedTarget));
          if (tipFor === c.id && (!tipPinned || out)) showTip(null);
        });
        // A click or tap pins its tip open; a second one on the same chip closes it.
        chip.addEventListener('click', () => {
          if (tipPinned && tipFor === c.id) showTip(null);
          else showTip(c.id, true);
        });
        return chip;
      }),
    );
    // The open tip follows its card's new level, or closes with a replaced card.
    showTip(tipFor, tipPinned);
  }

  cards.hidden = true;
  result.hidden = true;
  hud.append(
    pausedVeil,
    swarmEdgeEl,
    bar,
    speed,
    boss,
    swarm,
    warning,
    toast,
    swapNoteEl,
    shop,
    held,
    cards,
    replace,
    result,
  );
  root.append(hud);

  let shownOffer: Card[] | null = null;
  // The state the offer is drawn from: its counts decide what the buttons and keys may do.
  let shownState: HordeState | null = null;
  // A reroll can deal the same three cards; its button still has to grey out, so the
  // counts are compared too (ID-210).
  let shownCounts = '';
  // Ban's first step (ID-210): the next card tapped, or 1 2 3, is banned instead of taken.
  let banning = false;
  // When the pick opened (performance.now), for the key guard.
  let offerOpenedAt = 0;
  // Momentum's chip flash (ID-245): the last reload seen and when its flash ends (performance.now).
  let momentumReloadSeen: number | undefined;
  let momentumFlashUntil = 0;
  // While a pick's confirm effect plays (ID-103): the panel takes no input and closes after.
  let picking: ReturnType<typeof setTimeout> | undefined;
  function endPick(): void {
    clearTimeout(picking);
    picking = undefined;
    cards.classList.remove('hud-cards-picking');
  }
  // The pick goes out at once and the offer is forgotten, so a second click or key can't
  // pick from it, or from one the player hasn't seen yet. With motion, the picked card
  // flashes and the others fade before the panel closes; without, it closes at once.
  function choose(index: number): void {
    if (cards.hidden || picking !== undefined || !shownOffer?.[index]) return;
    if (banning) {
      // A survivor can't be banned: the card stays, greyed, until Ban is cancelled.
      if (shownOffer[index]!.kind === 'recruit') return;
      banning = false;
      onOffer({ act: 'ban', index });
      return;
    }
    shownOffer = null;
    if (reducedMotion()) {
      cards.hidden = true;
    } else {
      cards.classList.add('hud-cards-picking');
      cards.querySelectorAll('.hud-card')[index]?.classList.add('hud-card-picked');
      picking = setTimeout(() => {
        endPick();
        if (shownOffer === null) {
          cards.hidden = true;
          cards.replaceChildren();
        }
      }, PICK_MS);
    }
    try {
      onChoose(index);
    } catch (e) {
      // A failed pick must not leave the panel locked behind its effect.
      endPick();
      cards.hidden = true;
      throw e;
    }
  }
  /**
   * A button or key of the card pick (ID-210): nothing while a pick's effect plays, with no
   * offer, or when its count is 0. Ban only switches ban mode; the card then asks for it.
   */
  function offerAct(act: 'reroll' | 'skip' | 'ban'): void {
    const state = shownState;
    if (cards.hidden || picking !== undefined || !shownOffer || !state) return;
    if (act === 'ban') {
      if (!canBan(shownOffer, state)) return;
      banning = !banning;
      showOffer(shownOffer, state, 'ban');
      return;
    }
    if (act === 'reroll' && rerollsLeft(state) === 0) return;
    banning = false;
    if (act === 'skip') {
      // Closed at once, as a pick is: a second click or key in the same frame must not
      // skip the next offer (banked XP) before it is drawn.
      shownOffer = null;
      cards.hidden = true;
      cards.replaceChildren();
    }
    onOffer({ act });
  }
  document.addEventListener('keydown', (e) => {
    // Not while the field is inert behind an open window: the whole of it, or on the phone shell
    // (ID-276) every part of it but the rail, which a sheet leaves live.
    if (e.repeat || hud.closest('[inert]')) return;
    const index = ['1', '2', '3'].indexOf(e.key);
    if (index >= 0) choose(index);
    // Reroll, Skip and Ban by their place on the keyboard (ID-210), as the fight's keys are.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A typing field keeps its letters, as the fight's keys leave them (app.ts).
    const t = e.target;
    if (
      t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLSelectElement
    ) {
      return;
    }
    const name = fightKeyName(e);
    const act = (Object.keys(OFFER_KEYS) as (keyof typeof OFFER_KEYS)[]).find(
      (k) => OFFER_KEYS[k] === name,
    );
    if (!act || cards.hidden || !shownOffer) return;
    // The pick has the key: S is its Skip, not the fight's 3× speed (app.ts reads this).
    e.preventDefault();
    if (performance.now() - offerOpenedAt < OFFER_KEY_GUARD_MS) return;
    offerAct(act);
  });

  // Like the cards: hide at once so a second click can't answer the same offer twice.
  let shownReplace = '';
  function answer(act: () => void): void {
    if (replace.hidden) return;
    replace.hidden = true;
    shownReplace = '';
    act();
  }
  function showReplace(state: HordeState): void {
    const offer = state.replace!;
    const name = state.injured.find((i) => i.defender.id === offer.injuredId)?.defender.name ?? '';
    const posts = replacePosts(state);
    const heading = el('h2', 'hud-cards-title', `${name} is injured: send someone in?`);
    const parts: HTMLElement[] = [heading];
    const pick = el('select', 'build-select');
    // One post pick for every bench button.
    for (const p of posts) {
      const o = el('option', '', postName(p));
      o.value = String(p.id);
      pick.append(o);
    }
    if (offer.postId === null) {
      const label = el('label', 'build-field', 'Post');
      label.append(pick);
      parts.push(label);
    } else {
      parts.push(el('p', 'hud-result-body', `Takes ${postName(posts[0]!)}`));
    }
    const row = el('div', 'hud-card-row');
    for (const d of state.bench) {
      const button = el('button', 'hud-card hud-card-recruit');
      button.type = 'button';
      button.append(el('span', 'hud-card-title', `Send in ${defenderLabel(d)}`));
      button.addEventListener('click', () => answer(() => onReplace(d.id, Number(pick.value))));
      row.append(button);
    }
    const skip = el('button', 'hud-button hud-skip', 'Skip');
    skip.type = 'button';
    skip.addEventListener('click', () => answer(onSkip));
    replace.replaceChildren(...parts, row, skip);
  }

  /**
   * Opens or closes a win's details (ID-186): its sentences, the drop's role and affixes,
   * and the camp's line. They open inside the panel's body, which scrolls: the panel keeps
   * its size (ID-196). Every button that toggles them (the chips with a sentence there, and
   * "Details") says which way they are.
   */
  function setDetails(open: boolean): void {
    if (open) result.dataset.details = '';
    else delete result.dataset.details;
    const notes = picker.querySelector<HTMLElement>('.debrief-notes');
    if (notes) notes.hidden = !open;
    for (const b of result.querySelectorAll('[data-details-toggle]')) {
      b.setAttribute('aria-expanded', String(open));
    }
    const main = headChips.querySelector('.debrief-details');
    if (main) main.textContent = open ? HIDE_DETAILS : DETAILS;
  }

  /** A button that opens and closes the details: a chip with a sentence there, or "Details". */
  function detailsButton(cls: string, text: string): HTMLButtonElement {
    const b = el('button', cls, text);
    b.type = 'button';
    b.dataset.detailsToggle = '';
    b.setAttribute('aria-controls', 'hud-debrief-notes');
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => setDetails(result.dataset.details === undefined));
    return b;
  }

  const chipNodes = (list: readonly Chip[]): HTMLElement[] =>
    list.map((c) => {
      if (c.details) {
        const chip = detailsButton('chip chip-toggle chip-details', c.text);
        chip.dataset.tone = c.tone;
        return chip;
      }
      const chip = el('span', 'chip', c.text);
      chip.dataset.tone = c.tone;
      if (c.title) chip.title = c.title;
      if (c.icon) {
        const img = el('img', 'chip-icon');
        img.alt = '';
        img.src = ART_URLS[ENEMY_ART[c.icon].walk[1]] ?? '';
        chip.prepend(img);
      }
      return chip;
    });

  /**
   * The header under the title (ID-200): the numbers (`chips` that are neither an event nor
   * open the details) as one line of plain stats, then the events as small tags, with the
   * "Details" button last when `details` (the screen has sentences to open).
   */
  function drawHead(chips: readonly Chip[], details: boolean): void {
    const isTag = (c: Chip): boolean => c.details === true || c.event === true;
    headStats.replaceChildren(
      ...chips
        .filter((c) => !isTag(c))
        .map((c) => {
          const stat = el('span', 'debrief-stat', c.text);
          stat.setAttribute('role', 'listitem');
          stat.dataset.tone = c.tone;
          if (c.title) stat.title = c.title;
          return stat;
        }),
    );
    headChips.replaceChildren(
      ...chipNodes(chips.filter(isTag)),
      ...(details ? [detailsButton('debrief-details', DETAILS)] : []),
    );
  }

  /** Puts the starting pick's list away; the keyboard goes back to its button with `refocus`. */
  function closeKit(refocus = false): void {
    if (openKit === null) return;
    const slot = openKit;
    openKit = null;
    kitList.hidden = true;
    kitList.replaceChildren();
    for (const b of kitBlock.querySelectorAll<HTMLButtonElement>('.hud-kit-button')) {
      b.setAttribute('aria-expanded', 'false');
    }
    if (refocus) kitBlock.querySelector<HTMLButtonElement>(`[data-slot="${slot}"]`)?.focus();
  }

  /** Opens the list of `s`'s cards over its button: the rule, None, then each unlocked card. */
  function openKitList(s: KitSlotPick, rule: string, anchor: HTMLButtonElement): void {
    closeKit();
    openKit = s.slot;
    anchor.setAttribute('aria-expanded', 'true');
    kitList.setAttribute('aria-label', s.label);
    const choose = (card: UpgradeId | null): void => {
      if (result.hidden) return;
      closeKit(true);
      onPickKit(s.slot, card);
    };
    const option = (
      card: UpgradeId | null,
      name: string,
      detail: string,
      icon: ArtId | null,
      picked: boolean,
    ): HTMLButtonElement => {
      const b = el('button', 'hud-kit-option');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(picked));
      b.dataset.card = card ?? '';
      if (icon) {
        const img = el('img', 'hud-icon hud-kit-icon');
        img.src = ART_URLS[icon] ?? '';
        img.alt = '';
        b.append(img);
      } else {
        const none = el('span', 'hud-kit-icon hud-kit-empty');
        none.setAttribute('aria-hidden', 'true');
        b.append(none);
      }
      const text = el('span', 'hud-kit-option-text');
      text.append(el('span', 'hud-kit-option-name', name));
      if (detail) text.append(el('span', 'hud-kit-option-detail', detail));
      b.append(text);
      b.addEventListener('click', () => choose(card));
      return b;
    };
    const items = [
      option(null, KIT_NONE, '', null, s.picked === null),
      ...s.options.map((o) => option(o.card, o.name, o.detail, o.icon, o.picked)),
    ];
    kitList.replaceChildren(el('p', 'hud-kit-rule', rule), ...items);
    // Off the phone shell the list floats over its button, kept inside the window; on it the
    // CSS makes it a sheet between the rails.
    if (isShortTouch(window)) kitList.removeAttribute('style');
    else {
      const r = anchor.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 16);
      kitList.style.width = `${width}px`;
      kitList.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
      kitList.style.bottom = `${Math.max(8, window.innerHeight - r.top + 6)}px`;
      kitList.style.maxHeight = `${Math.max(120, r.top - 14)}px`;
    }
    kitList.hidden = false;
    (items.find((b) => b.getAttribute('aria-selected') === 'true') ?? items[0]!).focus({
      preventScroll: true,
    });
  }

  kitList.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      // Only the list: a window or panel under it stays as it is.
      e.preventDefault();
      e.stopPropagation();
      closeKit(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...kitList.querySelectorAll<HTMLButtonElement>('.hud-kit-option')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  });
  // A press anywhere else puts the list away.
  document.addEventListener('pointerdown', (e) => {
    if (openKit === null) return;
    const at = e.target as Node | null;
    if (at && (kitList.contains(at) || kitBlock.contains(at))) return;
    closeKit();
  });

  /**
   * The starting pick (ID-284), beside the skills: a button per slot with something unlocked,
   * showing the picked card's icon and name or "None"; a press opens its list. On the phone
   * shell the button is its icon (the words stay for a screen reader). None unlocked: hidden.
   */
  function drawKit(p: KitPick | undefined): void {
    const had = kitBlock.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.slot
      : undefined;
    closeKit();
    kitBlock.hidden = p === undefined || p.slots.length === 0;
    if (!p) {
      kitBlock.replaceChildren();
      return;
    }
    kitBlock.replaceChildren(
      ...p.slots.map((s) => {
        const b = el('button', 'hud-kit-button');
        b.type = 'button';
        b.dataset.slot = s.slot;
        b.dataset.state = s.picked ? 'set' : 'none';
        b.setAttribute('aria-haspopup', 'listbox');
        b.setAttribute('aria-expanded', 'false');
        const now = s.picked?.name ?? KIT_NONE;
        b.setAttribute('aria-label', `${s.label}: ${now}`);
        b.title = s.picked ? s.picked.detail : s.label;
        if (s.picked) {
          const img = el('img', 'hud-icon hud-kit-icon');
          img.src = ART_URLS[s.picked.icon] ?? '';
          img.alt = '';
          b.append(img);
        } else {
          const none = el('span', 'hud-kit-icon hud-kit-empty');
          none.setAttribute('aria-hidden', 'true');
          b.append(none);
        }
        const text = el('span', 'hud-kit-text');
        text.append(el('span', 'hud-kit-label', s.label), el('span', 'hud-kit-card', now));
        b.append(text);
        b.addEventListener('click', () => {
          if (result.hidden) return;
          if (openKit === s.slot) closeKit();
          else openKitList(s, p.rule, b);
        });
        return b;
      }),
    );
    if (had) kitBlock.querySelector<HTMLButtonElement>(`[data-slot="${had}"]`)?.focus();
  }

  /**
   * The skill pick (ID-100), the footer's Skills row (ID-196): a toggle per skill, pressed
   * when picked, and a line on the pick's power. A third skill can't be added while two are
   * picked. A toggle goes to `onPickSkill`; the app redraws it with the pick it saved.
   */
  function drawSkills(p: SkillPick | undefined): void {
    const had = document.activeElement?.closest('.hud-skill-pick')
      ? (document.activeElement as HTMLElement).dataset.skill
      : undefined;
    skillBlock.hidden = p === undefined;
    if (!p) {
      skillBlock.replaceChildren();
      return;
    }
    // "Up to 2" asks for a second skill only while there is one (ID-139: Airstrike alone).
    const most = Math.min(SQUAD_SKILLS.max, p.options.length);
    const label = el('span', 'hud-horde-label', most > 1 ? `Skills (up to ${most})` : 'Skills');
    label.id = 'hud-skill-label';
    skillBlock.setAttribute('aria-labelledby', label.id);
    const row = el('div', 'hud-skill-options');
    for (const o of p.options) {
      const button = el('button', 'hud-skill-option');
      button.type = 'button';
      button.dataset.skill = o.skill;
      button.setAttribute('aria-pressed', String(o.picked));
      button.disabled = o.full;
      button.title = o.full
        ? `Pick up to ${SQUAD_SKILLS.max}: drop one first`
        : [o.detail, o.cooldown].join(' · ');
      const img = el('img', 'hud-icon');
      img.src = ART_URLS[SKILL_ICON[o.skill]] ?? '';
      img.alt = '';
      const head = el('span', 'hud-skill-option-head');
      head.append(img, el('span', 'hud-skill-option-name', o.name));
      button.append(
        head,
        el('span', 'hud-skill-option-detail', o.detail),
        el('span', 'hud-skill-option-detail', o.cooldown),
      );
      button.addEventListener('click', () => {
        if (result.hidden) return;
        onPickSkill(o.skill);
      });
      row.append(button);
    }
    const note = el('p', 'hud-skill-note', p.note);
    note.setAttribute('role', 'status');
    note.hidden = p.note === '';
    skillBlock.replaceChildren(label, row, note);
    if (had) [...row.querySelectorAll('button')].find((b) => b.dataset.skill === had)?.focus();
  }

  /**
   * The difficulty pick (ID-218, ID-299): a select over the skills and Start, the mode in play
   * chosen; a locked mode is a greyed option saying in a few words what opens it (its name and
   * title in full). A choice goes to `onPickMode`; hidden before Nightmare is unlocked.
   */
  function drawModes(choices: readonly ModeChoice[] | undefined): void {
    const had = document.activeElement?.id === 'hud-mode-select';
    modeBlock.hidden = choices === undefined;
    if (!choices) {
      modeBlock.replaceChildren();
      return;
    }
    const select = el('select', 'build-select hud-mode-select');
    select.id = 'hud-mode-select';
    for (const c of choices) {
      const option = el('option', '', c.short ?? c.label);
      option.value = c.mode;
      option.disabled = !c.open;
      option.title = c.title;
      if (c.hint !== null) option.setAttribute('aria-label', c.hint);
      select.append(option);
    }
    const current = choices.find((c) => c.current);
    select.value = current?.mode ?? '';
    select.title = current?.title ?? '';
    const label = el('label', 'hud-horde-label', 'Difficulty');
    label.htmlFor = select.id;
    select.addEventListener('change', () => {
      const c = choices.find((o) => o.mode === select.value);
      if (result.hidden || !c || c.current || !c.open) {
        select.value = current?.mode ?? '';
        return;
      }
      onPickMode(c.mode);
      // A switch redraws the screen; one the app refused (someone still asking to join) leaves
      // this select in place, so it goes back to the mode in play.
      if (select.isConnected) select.value = current?.mode ?? '';
    });
    modeBlock.replaceChildren(label, select);
    if (had) select.focus();
  }

  /**
   * The horde picker (ID-098) beside the button: a select, then Squad Power against that
   * horde's Recommended Power. A pick relabels the button (and, on the start screen, the
   * title and chips) and goes to `onPickHorde`; it never blocks a start.
   */
  function drawPicker(p: HordePicker | undefined): void {
    drawModes(p?.modes);
    const had = document.activeElement?.id === 'hud-horde-select';
    pickBlock.hidden = p === undefined;
    if (!p) {
      pickBlock.replaceChildren();
      return;
    }
    const select = el('select', 'build-select hud-horde-select');
    select.id = 'hud-horde-select';
    for (const o of p.options) {
      // The phone shell's select is narrow: "(new)" goes and "best to farm" is "farm", the
      // whole label staying the option's name for a screen reader.
      const short = isShortTouch(window);
      const option = el('option', '', short ? phoneLabel(o.label) : o.label);
      if (short) option.setAttribute('aria-label', o.label);
      option.value = String(o.horde);
      select.append(option);
    }
    select.value = String(p.value);
    const label = el('label', 'hud-horde-label', 'Next horde');
    label.htmlFor = select.id;
    // Squad Power against the horde's Recommended Power, as the fight's corner meter shows it.
    const meter = powerMeterNode();
    // The power line under it says the same in words: a screen reader hears it once.
    meter.setAttribute('aria-hidden', 'true');
    const line = el('p', 'hud-horde-power');
    const lineText = el('span', 'hud-horde-power-text');
    const band = el('span', 'hud-horde-band');
    line.append(lineText, ' ', band);
    // The injury band (ID-155) under it, in the same shape: words, then the band's pill.
    const hurt = el('p', 'hud-horde-power hud-horde-injury');
    const hurtBand = el('span', 'hud-horde-band');
    hurt.append(`${INJURY_LEAD} `, hurtBand);
    const hint = el('p', 'hud-horde-hint');
    // The Fit pill (ID-237), in the same shape: its label, then the band's pill; and what to add.
    const fitLine = el('p', 'hud-horde-fit');
    const fitBand = el('span', 'hud-horde-band');
    fitLine.title = FIT_TIP;
    fitLine.append('Fit ', fitBand);
    const fitHint = el('p', 'hud-horde-hint hud-horde-fit-hint');
    // The kinds the horde brings and their traits (ID-237): an open row, shut on a phone.
    const traitBox = el('details', 'hud-horde-traits');
    // Shut on a phone, upright or turned sideways.
    traitBox.open = !(
      window.matchMedia?.('(max-width: 640px), (max-height: 500px)').matches ?? false
    );
    // The theme (ID-238) a themed horde brings, on every mode: its kind's sprite, its name and tip.
    const banner = el('div', 'hud-horde-theme');
    const bannerIcon = el('img', 'hud-horde-theme-icon');
    bannerIcon.alt = '';
    const bannerText = el('p', 'hud-horde-theme-text');
    const bannerName = el('b', 'hud-horde-theme-name');
    const bannerTip = el('span', 'hud-horde-theme-tip');
    bannerText.append(bannerName, ' ', bannerTip);
    banner.append(bannerIcon, bannerText);
    const traitList = el('ul', 'hud-trait-list');
    traitBox.append(el('summary', 'hud-horde-traits-head', 'Horde traits'), traitList);
    const choice = (): HordeChoice => p.options.find((o) => String(o.horde) === select.value)!;
    const sync = (): void => {
      const o = choice();
      lineText.textContent = o.power.text;
      band.textContent = BAND_WORD[o.power.band];
      line.dataset.band = o.power.band;
      fillPowerMeter(meter, o.power);
      hurtBand.textContent = INJURY_WORD[o.injury];
      hurtBand.title = INJURY_TIP[o.injury];
      hurt.dataset.band = INJURY_TONE[o.injury];
      hint.textContent = o.hint ?? '';
      hint.hidden = o.hint === null;
      fitLine.hidden = o.fit === undefined;
      if (o.fit) {
        fitBand.textContent = FIT_WORD[o.fit.band];
        fitLine.dataset.band = FIT_TONE[o.fit.band];
      }
      fitHint.textContent = o.fit?.band === 'good' ? '' : (o.fit?.text ?? '');
      fitHint.hidden = fitHint.textContent === '';
      traitBox.hidden = (o.traits ?? []).length === 0;
      traitList.replaceChildren(...(o.traits ?? []).map(traitItem));
      select.title = select.selectedOptions[0]?.textContent ?? '';
      banner.hidden = o.theme === undefined;
      if (o.theme) {
        banner.dataset.theme = o.theme.id;
        bannerIcon.src = ART_URLS[ENEMY_ART[o.theme.kind].walk[1]] ?? '';
        bannerName.textContent = o.theme.name;
        bannerTip.textContent = o.theme.tip;
      }
    };
    sync();
    select.addEventListener('change', () => {
      if (result.hidden) return;
      const o = choice();
      sync();
      backText(o.button);
      if (p.retitle) {
        resultTitle.textContent = o.start.title;
        drawHead(o.start.chips, false);
      }
      onPickHorde(o.horde);
    });
    // The next horde's card (ID-200): its label, the select, the meter, then the power line
    // and what a win is likely to cost on one row, and where to farm instead under them.
    const nums = el('div', 'hud-horde-ready');
    // The fit and the traits are a higher mode's (ID-237): Normal's card is as it was.
    const higher = p.options.some((o) => o.fit !== undefined || o.traits !== undefined);
    // The theme banner (ID-238) is there only when a horde listed has a theme.
    const themed = p.options.some((o) => o.theme !== undefined);
    nums.append(line, hurt, ...(higher ? [fitLine] : []));
    pickBlock.replaceChildren(
      label,
      select,
      ...(themed ? [banner] : []),
      meter,
      nums,
      ...(higher ? [fitHint] : []),
      hint,
      ...(higher ? [traitBox] : []),
    );
    if (had) select.focus();
  }

  /**
   * The horde-only panel's body (ID-067, ID-196): a loss's callout, a win's sentences and
   * loot, the squad (a win's only who levelled up, or one line with none, ID-134), then the
   * screen's line.
   */
  function debriefBlock(d: Debrief): HTMLElement[] {
    const parts: HTMLElement[] = [];
    // The next goal first (ID-217), so a phone shows it without a scroll; the phone shell
    // has it in the header instead (`headGoal`, filled just before this, ID-288).
    if (d.goal && headGoal.hidden) parts.push(el('p', 'debrief-goal', d.goal));
    // A win's warning follows the goal; a loss's comes last, after its callout and retry note.
    const warn = d.warn ? el('p', 'debrief-warn', d.warn) : null;
    if (warn && d.kind !== 'lost') parts.push(warn);
    if ((d.notes ?? []).length > 0) {
      // A win's sentences (ID-186), closed until asked for by the buttons that name it.
      const notes = el('ul', 'debrief-notes');
      notes.id = 'hud-debrief-notes';
      notes.setAttribute('aria-label', 'Result details');
      notes.hidden = true;
      notes.append(...(d.notes ?? []).map((t) => el('li', '', t)));
      parts.push(notes);
    }
    if (d.callout) {
      const callout = el('div', 'debrief-callout');
      callout.append(el('p', 'debrief-callout-head', d.callout.head));
      if (d.callout.sub) callout.append(el('p', 'debrief-callout-sub', d.callout.sub));
      parts.push(callout);
    }
    if (d.drop) parts.push(gunSection(d.drop));
    if (d.cards.length > 0) {
      parts.push(squadSection(d.cards, d.roster));
    } else if (d.empty) {
      parts.push(emptySection(d.empty));
    }
    // What Auto Best Gun equipped after this win (ID-319), under the squad; nothing when nothing moved.
    if (d.autoGuns?.line)
      parts.push(el('p', 'debrief-hint debrief-auto-guns-line', d.autoGuns.line));
    // The offer line (ID-150) is not here: `showResult` puts it first in the body (ID-200).
    if (d.note) parts.push(el('p', 'debrief-note', d.note));
    if (warn && d.kind === 'lost') parts.push(warn);
    return parts;
  }

  /**
   * A win's weapons (ID-196): each dropped gun as its icon, level and name, and DPS. A click
   * on one shows its details under the row (its kind and rarity, role and affixes, then the
   * stash count and anything thrown away); a second click closes them.
   */
  function gunSection(t: DropTile): HTMLElement {
    shownDrop = t;
    const section = el('section', 'debrief-guns');
    section.setAttribute('aria-label', 'Weapons dropped');
    const row = el('div', 'gun-row');
    const details = el('div', 'gun-details');
    details.id = 'hud-gun-details';
    details.hidden = true;
    const buttons = t.guns.map((g) => {
      const b = el('button', 'tile gun-chip');
      b.type = 'button';
      b.dataset.rarity = g.rarity;
      b.classList.toggle('gun-chip-lost', g.lost || g.salvaged !== undefined);
      b.classList.toggle('gun-chip-salvaged', g.salvaged !== undefined);
      b.setAttribute('aria-controls', details.id);
      b.setAttribute('aria-expanded', 'false');
      // The whole name on hover, as one line can end it in "…".
      b.title = g.short;
      // The gun's icon (ID-092), decoration only: its name is right beside it.
      const icon = el('span', 'tile-icon');
      const img = el('img', 'tile-icon-img gun-icon');
      img.alt = '';
      img.dataset.gun = g.icon.slice('weapon-'.length);
      img.src = ART_URLS[g.icon] ?? '';
      icon.append(img);
      // Two columns: the icon, then the level and gun over its DPS.
      const text = el('span', 'gun-chip-text');
      // The level apart from the gun, so the phone shell can set the level beside the DPS; the
      // name's text is still "Lv 2 Carbine".
      const name = el('span', 'gun-chip-name');
      const [, lv, gunName] = /^(Lv \d+ )(.+)$/.exec(g.short) ?? [];
      if (lv && gunName)
        name.append(el('span', 'gun-chip-lv', lv), el('span', 'gun-chip-gun', gunName));
      else name.textContent = g.short;
      text.append(
        name,
        el('span', 'gun-chip-power', g.salvaged ?? (g.lost ? 'Thrown away' : g.power)),
        ...(g.tag ? [el('span', 'gun-chip-tag', g.tag)] : []),
      );
      b.append(icon, text);
      const pip = gradePip(g.rarity);
      if (pip) b.append(pip);
      b.addEventListener('click', () => {
        const open = b.getAttribute('aria-expanded') !== 'true';
        for (const other of buttons) other.setAttribute('aria-expanded', 'false');
        details.hidden = !open;
        if (!open) return;
        b.setAttribute('aria-expanded', 'true');
        details.replaceChildren(
          el('p', 'gun-details-name', g.short),
          ...g.lines.map((line) => {
            const p = el('p', '', line);
            if (g.cls && line === g.classLine) p.prepend(classBadge(g.cls));
            return p;
          }),
          el('p', 'tile-stash', t.stash),
          ...(t.thrown ? [el('p', 'tile-thrown', t.thrown)] : []),
          ...(t.farmNote ? [el('p', 'tile-farm', t.farmNote)] : []),
        );
      });
      return b;
    });
    row.append(...buttons);
    section.append(row, details);
    // The blueprint the win dropped (ID-209), with the loot; crafted in the camp window's Craft tab.
    if (t.blueprint) section.append(el('p', 'gun-blueprint', t.blueprint));
    return section;
  }

  /** The Squad section with no cards: `text` in their place. */
  function emptySection(text: string): HTMLElement {
    const section = el('section', 'debrief-squad');
    const head = el('div', 'debrief-squad-head');
    head.append(el('h3', 'debrief-squad-title', 'Squad'), bestGunsButton(), ...autoGunsSwitch());
    section.append(head, el('p', 'debrief-empty', text));
    return section;
  }

  /** "Best gun for everyone" beside the Squad heading: the app listens for it. */
  function bestGunsButton(): HTMLButtonElement {
    const b = squadAction('debrief-best-guns', BEST_GUNS, 'bestGuns');
    b.dataset.bestGuns = '';
    b.title = `${BEST_GUNS} (${BEST_GUN_KEY})`;
    b.setAttribute('aria-keyshortcuts', BEST_GUN_KEY);
    const key = el('kbd', 'menu-key', BEST_GUN_KEY);
    key.setAttribute('aria-hidden', 'true');
    b.append(key);
    return b;
  }

  /**
   * Auto Best Gun's "Auto" switch beside "Best gun for everyone" (ID-319), once the node is
   * researched (none before): the app listens for its change.
   */
  function autoGunsSwitch(): HTMLLabelElement[] {
    if (!shownAutoGuns) return [];
    const label = el('label', 'debrief-auto-guns');
    const box = el('input', 'menu-check-box');
    box.type = 'checkbox';
    box.checked = shownAutoGuns.on;
    box.dataset.autoBestGun = '';
    box.setAttribute('aria-label', 'Auto best gun after each win');
    label.title = AUTO_GUNS_HINT;
    label.append(box, el('span', 'debrief-auto-guns-word', AUTO_BEST_GUN_LABEL));
    return [label];
  }

  /**
   * A squad action: its words, and an icon the phone shell shows in their place (ID-288; the
   * words stay the button's name).
   */
  function squadAction(cls: string, label: string, icon: RailIcon): HTMLButtonElement {
    const b = el('button', `hud-button ${cls}`);
    b.type = 'button';
    b.append(railIcon(document, icon), el('span', 'debrief-action-label', label));
    return b;
  }

  /** The debrief's Squad section with `cards`, and the start screen's Roster link (`roster`). */
  function squadSection(cards: readonly SquadCard[], roster?: Debrief['roster']): HTMLElement {
    const section = el('section', 'debrief-squad');
    const head = el('div', 'debrief-squad-head');
    head.append(el('h3', 'debrief-squad-title', 'Squad'), bestGunsButton(), ...autoGunsSwitch());
    if (roster) {
      // Opens the Roster, where the squad is picked (ID-147): the app listens for it.
      const change = squadAction('debrief-change-squad', roster.label, 'squad');
      change.dataset.openRoster = '';
      head.append(change);
    }
    const grid = el('div', 'squad-grid');
    grid.append(...cards.map(squadCard));
    section.append(head, grid);
    if (roster?.line) section.append(el('p', 'debrief-hint debrief-bench', roster.line));
    return section;
  }

  /** One survivor in the Squad section (ID-196): their avatar and name, nothing else. */
  function squadCard(c: SquadCard): HTMLElement {
    const card = el('div', 'squad-card');
    card.dataset.defender = c.id;
    card.classList.toggle('squad-card-up', c.levelUp);
    // Decoration only: the name is right beside it.
    const frame = el('span', 'roster-avatar squad-card-avatar');
    const img = el('img', 'roster-avatar-img');
    img.alt = '';
    // No URL, no request: an empty src would fetch the page itself.
    const url = ART_URLS[c.art];
    if (url) img.src = url;
    frame.append(img);
    // The name opens their card in the Roster (ID-086): the app listens for it.
    const name = el('button', 'squad-card-name squad-card-open', c.name);
    name.type = 'button';
    name.dataset.openSurvivor = c.id;
    // The whole name on hover, as one line can end it in "…" (ID-111).
    name.title = c.name;
    name.setAttribute('aria-label', `${c.name}, level ${c.level}: open survivor card`);
    card.append(frame, name);
    if (c.levelUp) {
      // A triangle pointing up beside the name; a reader hears "Level up".
      const up = el('span', 'squad-up', '▲');
      up.setAttribute('role', 'img');
      up.setAttribute('aria-label', 'Level up');
      up.title = 'Level up';
      card.append(up);
    }
    if (c.fresh) markNew(card);
    return card;
  }

  /** Marks `card` as just accepted into the squad (ID-157): a "New" badge and outline. */
  function markNew(card: HTMLElement): void {
    if (card.classList.contains('squad-card-new')) return;
    card.classList.add('squad-card-new');
    card.append(el('span', 'squad-badge squad-badge-new', NEW_BADGE));
  }

  /**
   * Scrolls just enough that `card` sits whole in view (ID-157); a card taller than that
   * space shows from its top. The panel's body scrolls, or in a very short window the
   * whole panel does (page.css).
   */
  function reveal(card: HTMLElement): void {
    const gap = 8;
    const scroller = resultBody.scrollHeight > resultBody.clientHeight ? resultBody : result;
    const box = card.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    const top = frame.top + gap;
    const limit = frame.bottom - gap;
    if (box.top < top) scroller.scrollTop -= top - box.top;
    else if (box.bottom > limit) {
      scroller.scrollTop += Math.min(box.bottom - limit, box.top - top);
    }
  }

  /**
   * The camp's level-up offers, oldest first, one at a time; each pick goes out through
   * `onCampPick`. "Back to build" waits until none is left.
   */
  function campBlock(camp: CampScreen): void {
    const offer = camp.offers[0];
    back.disabled = offer !== undefined;
    if (!offer) {
      campPicker.replaceChildren();
      return;
    }
    const more = camp.offers.length > 1 ? ` (${camp.offers.length} to pick)` : '';
    const row = el('div', 'hud-card-row');
    const choose = (choice: CampChoice, button: HTMLButtonElement): void => {
      button.addEventListener('click', () => {
        if (result.hidden || button.disabled) return;
        const r = campAfterPick(camp, choice);
        if (!r.ok) return;
        onCampPick(choice);
        const room =
          choice === 'join'
            ? { people: camp.room.people - 1, weapons: camp.room.weapons - 1 }
            : camp.room;
        campBlock({ ...r.camp, room });
        (campPicker.querySelector<HTMLButtonElement>('button:enabled') ?? back).focus({
          preventScroll: true,
        });
      });
      row.append(button);
    };
    for (const id of offer.picks) {
      const button = el('button', 'hud-card hud-card-camp');
      button.type = 'button';
      button.append(el('span', 'hud-card-title', campPickText(camp, id)));
      choose(id, button);
    }
    if (offer.survivor) {
      // A survivor wants to join (design §11): taking a pick instead turns them away.
      const button = el('button', 'hud-card hud-card-camp');
      button.type = 'button';
      button.append(
        el('span', 'hud-card-title', `Survivor wants to join: ${survivorText(offer.survivor)}`),
      );
      const lock = lockText(roomLock(camp.room));
      if (lock !== null) {
        button.disabled = true;
        button.append(el('span', 'hud-card-body', lock));
      }
      choose('join', button);
      // With no pick left to take instead, turning them away answers the offer.
      if (offer.picks.length === 0) {
        const away = el('button', 'hud-card hud-card-camp');
        away.type = 'button';
        away.append(el('span', 'hud-card-title', `Turn ${offer.survivor.name} away`));
        choose('away', away);
      }
    }
    campPicker.replaceChildren(el('h3', 'hud-pick-heading', `Camp level up: pick one${more}`), row);
  }

  function showOffer(offer: Card[], state: HordeState, refocus?: 'ban'): void {
    // A redraw under the keyboard keeps it on the button it used (ID-210).
    const focused = refocus ?? (cards.contains(document.activeElement) ? focusName() : undefined);
    shownState = state;
    const heading = el('h2', 'hud-cards-title', banning ? 'Ban which card?' : 'Level up: pick one');
    cards.classList.toggle('hud-cards-banning', banning);
    const row = el('div', 'hud-card-row');
    offer.forEach((card, i) => {
      const { title, body, kind, synergy, pitch, spoken } = cardText(card, state);
      const rarity = card.kind === 'upgrade' ? ` hud-card-${UPGRADES[card.id].rarity}` : '';
      const swap = pitch?.replace ? ' hud-card-swap' : '';
      const addOn = card.kind === 'upgrade' && card.addOn ? ' hud-card-addon' : '';
      const button = el(
        'button',
        `hud-card hud-card-${card.kind}${rarity}${swap}${addOn} hud-card-has-art`,
      );
      button.type = 'button';
      button.setAttribute('aria-label', `${i + 1}. ${spoken}`);
      // The card's icon (ID-103), or a recruit's own avatar, on a plate tinted by its
      // rarity; decoration only, as the label already names the card.
      const plate = el('span', 'hud-card-art');
      const img = el('img', 'hud-card-icon');
      img.src =
        ART_URLS[card.kind === 'upgrade' ? CARD_ICON[card.id] : avatarOf(card.defender)] ?? '';
      img.alt = '';
      if (card.kind === 'upgrade') img.dataset.card = card.id;
      plate.append(img);
      // Every card is one size, its parts in the same place (ID-195): the tag is a badge
      // on the plate's corner, and an ammo swap's warning and a synergy sit at the bottom.
      if (pitch) plate.append(el('span', 'hud-card-tag', pitch.tag));
      button.append(el('span', 'hud-card-key', String(i + 1)), plate);
      button.append(el('span', 'hud-card-title', title));
      if (kind) button.append(el('span', 'hud-card-kind', kind));
      button.append(pitch ? effectLine(pitch, body) : el('span', 'hud-card-body', body));
      const foot = el('span', 'hud-card-foot');
      if (synergy) foot.append(el('span', 'hud-card-synergy', synergy));
      // An ammo swap's loss in one red box (ID-097), always the card's last line (ID-195);
      // the card's own name and tag already say what you'd hold after, so it names only what goes.
      if (pitch?.replace) foot.append(el('span', 'hud-card-warning', pitch.replace.warning));
      // Always there, empty or not, so every card keeps the foot's room (ID-310).
      button.append(foot);
      // A survivor can't be banned: in ban mode that card greys out (ID-210).
      if (banning && card.kind === 'recruit') button.disabled = true;
      button.addEventListener('click', () => choose(i));
      row.append(button);
    });
    // Reroll, Skip and Ban under the cards (ID-210), each with its key and, where it
    // counts, what is left; a spent one is greyed.
    const actions = el('div', 'hud-offer-actions');
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', 'Card pick actions');
    const act = (
      kind: 'reroll' | 'skip' | 'ban',
      label: string,
      title: string,
      off: boolean,
    ): HTMLButtonElement => {
      const b = el('button', `hud-button hud-offer-act hud-offer-${kind}`, label);
      b.type = 'button';
      b.dataset.act = kind;
      b.disabled = off;
      b.title = `${title} (${OFFER_KEYS[kind]})`;
      b.setAttribute('aria-keyshortcuts', OFFER_KEYS[kind]);
      // A dim key hint as the fight's buttons have; page.css hides it on a touch screen.
      const key = el('kbd', 'menu-key hud-offer-key', OFFER_KEYS[kind]);
      key.setAttribute('aria-hidden', 'true');
      b.append(key);
      b.addEventListener('click', () => offerAct(kind));
      return b;
    };
    const left = rerollsLeft(state);
    const ban = act(
      'ban',
      `Ban · ${bansLeft(state)}`,
      'Ban a card for this horde',
      !canBan(offer, state),
    );
    ban.setAttribute('aria-pressed', String(banning));
    actions.append(
      act('reroll', `Reroll · ${left}`, 'Replace all three cards', left === 0),
      act('skip', 'Skip · +1 reroll', 'Take no card, get +1 reroll', false),
      ban,
    );
    // A pick the pool ran dry on shows why there are no cards (ID-210).
    const empty = offer.length === 0 ? [el('p', 'hud-offer-empty', 'No cards left to offer')] : [];
    cards.replaceChildren(heading, row, ...empty, actions);
    if (focused) {
      cards.querySelector<HTMLElement>(`[data-act="${focused}"]`)?.focus({ preventScroll: true });
    }
  }
  /** Whether Ban can start: one is left and the offer has a card that is not a survivor. */
  const canBan = (offer: Card[], state: HordeState): boolean =>
    bansLeft(state) > 0 && offer.some((c) => c.kind === 'upgrade');
  /** The pick button the keyboard is on, by its action, or undefined when it is on a card. */
  const focusName = (): string | undefined =>
    document.activeElement instanceof HTMLElement ? document.activeElement.dataset.act : undefined;

  return {
    show(visible) {
      hud.hidden = !visible;
      if (!visible) toast.hidden = true;
    },
    /**
     * Screen px from the shop bar's top to the page's bottom, laid out even while the
     * HUD is hidden (no paint happens in between), or 0 where nothing is laid out.
     */
    bottomSpace() {
      const was = hud.hidden;
      hud.hidden = false;
      // Horde-only (ID-100): measured with the most skills a pick holds showing, so the
      // fight frame is the same whatever is picked and whether or not a screen is up. The
      // cash shop's buttons stay hidden (never shown in this build), and the aim caption
      // shows only while a skill is armed; everything is put back as it was.
      const shopWas = shop.hidden;
      const skillsWere = skillItems.map((s) => s.button.hidden);
      // The Airstrike's wrapper (ID-232) shows with its button; the Auto pill sits on the
      // button's corner and takes no room of its own.
      const strikeWas = strikeWrap.hidden;
      // So does Field Repairs (ID-231), which shows once a Repair Crew pick leaves a charge.
      const repairsWas = repairsItem.button.hidden;
      repairsItem.button.hidden = false;
      if (squad) {
        shop.hidden = false;
        skillItems.forEach((s, i) => (s.button.hidden = i >= SQUAD_SKILLS.max));
        strikeWrap.hidden = SKILL_IDS.indexOf('airstrike') >= SQUAD_SKILLS.max;
      }
      const box = shop.getBoundingClientRect();
      shop.hidden = shopWas;
      skillItems.forEach((s, i) => (s.button.hidden = skillsWere[i]!));
      strikeWrap.hidden = strikeWas;
      repairsItem.button.hidden = repairsWas;
      hud.hidden = was;
      // The HUD overlays the whole window, as the canvas does.
      return box.height > 0 ? window.innerHeight - box.top : 0;
    },
    topSpace() {
      if (!squad) return 0;
      // A chip for each card one horde can hold (one ammo card), laid out but never
      // painted, then the strip is put back as it was.
      const was = hud.hidden;
      const heldWas = held.hidden;
      const chips = [...heldRow.children];
      const focused = document.activeElement;
      hud.hidden = false;
      held.hidden = false;
      heldRow.replaceChildren(
        ...UPGRADE_IDS.filter(
          (id) => !AMMO_CARDS.slice(1).includes(id) && !THROWABLE_CARDS.slice(1).includes(id),
        ).map(() => el('span', 'hud-held-card')),
      );
      const box = held.getBoundingClientRect();
      heldRow.replaceChildren(...chips);
      // A chip taken out of the page loses the keyboard: it goes back to it.
      if (focused instanceof HTMLElement && heldRow.contains(focused)) focused.focus();
      held.hidden = heldWas;
      hud.hidden = was;
      return box.height > 0 ? box.bottom + HELD_GAP : 0;
    },
    speed(now, paused) {
      speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === now)));
      // A toggle keeps its name (Pause); pressed says it's on (ID-165).
      pauseButton.setAttribute('aria-pressed', String(paused));
      pauseButton.title = paused ? 'Resume (Space)' : 'Pause (Space)';
      // While held, the chosen speed steps back, so the lit pause button reads as the state.
      speed.classList.toggle('hud-speed-held', paused);
      heldNow = paused;
      drawPause();
    },
    skipping(on) {
      if (skipChip.hidden === !on) return;
      skipChip.hidden = !on;
      speed.classList.toggle('hud-speed-skip', on);
      // The outlined 5× says why it is outlined: the chosen speed hasn't changed.
      const top = speedButtons[speedButtons.length - 1]!;
      if (on) top.title = SKIP_TITLE;
      else top.removeAttribute('title');
    },
    fighting(on) {
      fightOn = on;
      drawPause();
    },
    onPause(handler) {
      onPauseToggle = handler;
    },
    toast(text, ms = TOAST_MS) {
      toast.textContent = text;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.hidden = true;
      }, ms);
    },
    update(state, armed = null) {
      if (squad) {
        const status = squadStatus(state);
        if (corner.title !== status) corner.title = status;
        const num = String(localOf(state));
        if (badgeNum.textContent !== num) badgeNum.textContent = num;
        // The mode names the horde (ID-267): "Nightmare" over the number.
        const modeName = MODE_NAME[modeOf(state)];
        if (badgeLabel.textContent !== modeName) badgeLabel.textContent = modeName;
        badge.classList.toggle('hud-badge-boss-on', bossHorde(state));
        badge.setAttribute(
          'aria-label',
          `${hordeName(modeOf(state), localOf(state))}${bossHorde(state) ? ', boss horde' : ''}`,
        );
        // A swarm wave reads "Swarm" in red, in words too so it's never colour alone (ID-121).
        const swarmOn = swarmMarker(state);
        // The clock (ID-339): the corner is only ever the squad's fight.
        const clock = state.timed !== undefined;
        const wave = clockLine(state, swarmOn, isShortTouch(window));
        if (waveLine.textContent !== wave) waveLine.textContent = wave;
        const overtime = clock && clockOut(state);
        waveLine.classList.toggle('hud-corner-wave-swarm', swarmOn && !overtime);
        waveLine.classList.toggle('hud-corner-wave-overtime', overtime);
        clockBar.hidden = !clock;
        if (clock) {
          const f = clockFill(state);
          const width = `${((100 * f.value) / f.max).toFixed(1)}%`;
          if (clockFillEl.style.width !== width) clockFillEl.style.width = width;
          clockBar.classList.toggle('hud-corner-clock-out', overtime);
          const set = (name: string, value: string): void => {
            if (clockBar.getAttribute(name) !== value) clockBar.setAttribute(name, value);
          };
          set('aria-valuemax', String(f.max));
          set('aria-valuenow', String(Math.floor(f.value)));
          set('aria-label', clockLabel(state));
        }
        const swaps = swapsLeftCount(state);
        swapsChip.hidden = swaps === null;
        if (swaps !== null) {
          const n = String(swaps);
          if (swapsNum.data !== n) swapsNum.data = n;
        }
        // Fight time holds it while paused; real time keeps it readable at 3× and 5×.
        const fresh = swapNote(state);
        const at = performance.now();
        if (fresh !== null) {
          if (fresh !== noteShown) noteAt = at;
          noteShown = fresh;
        } else if (state.outcome !== 'fighting' || at - noteAt >= SWAP_NOTE.realMs) {
          noteShown = null;
        }
        swapNoteEl.hidden = noteShown === null;
        if (noteShown !== null && swapNoteEl.textContent !== noteShown) {
          swapNoteEl.textContent = noteShown;
        }
        const x = xpBar(state);
        xpMeter.hidden = x.done === true;
        if (xpLabel.textContent !== x.text) xpLabel.textContent = x.text;
        xpMeter.max = x.max;
        xpMeter.value = x.value;
        xpMeter.setAttribute('aria-label', x.label);
      } else {
        const status = statusText(state);
        if (bar.textContent !== status) bar.textContent = status;
      }
      const bars = bossBars(state);
      boss.hidden = bars.length === 0;
      bossRows.forEach((r, i) => {
        const b = bars[i];
        r.row.hidden = !b;
        if (!b) return;
        if (r.name.textContent !== b.name) {
          r.nameHead.textContent = b.nameHead;
          r.nameTail.textContent = b.nameTail;
          // Three or four skills (ID-218) may not fit a narrow bar: the tooltip names them all.
          r.name.title = b.name;
        }
        if (r.cue.textContent !== (b.cue ?? '')) r.cue.textContent = b.cue ?? '';
        r.cue.hidden = b.cue === null;
        r.cue.classList.toggle('hud-boss-cue-winding', b.winding);
        r.fire.hidden = !b.fire;
        r.scorch.hidden = !b.scorch;
        if (r.hpText.textContent !== b.hpText) r.hpText.textContent = b.hpText;
        r.meter.max = b.maxHp;
        r.meter.value = b.hp;
      });
      const cue = swarmCue(state);
      swarm.hidden = cue === null;
      swarmEdgeEl.hidden = !swarmEdge(state);
      if (cue) {
        swarm.classList.toggle('hud-swarm-hit', cue.phase === 'hit');
        if (swarmTitle.textContent !== cue.title) swarmTitle.textContent = cue.title;
        if (swarmCount.textContent !== cue.count) swarmCount.textContent = cue.count;
        swarmCount.hidden = cue.count === '';
      }
      const falling = fallingText(state);
      if (warning.textContent !== falling) warning.textContent = falling;
      warning.hidden = falling === '';
      shopButtons(state).forEach((b, i) => showButton(shopItems[i]!, b));
      const skills = skillButtons(state, armed);
      skills.forEach((b, i) => {
        const item = skillItems[i]!;
        showButton(item, b);
        item.button.setAttribute('aria-pressed', String(b.armed));
        item.button.hidden = b.hidden;
        if (item === strikeItem) {
          strikeWrap.hidden = b.hidden;
          // A disabled button takes no press (CSS), so the press and the hover land on the
          // wrapper: it carries the reason (cooling, locked) the button's own title can't show.
          const tip = b.disabled ? b.reason : '';
          if (strikeWrap.title !== tip) strikeWrap.title = tip;
        }
        if (item.key.textContent !== (b.key ?? '')) item.key.textContent = b.key ?? '';
        item.key.hidden = b.key === null;
        if (b.key) item.button.setAttribute('aria-keyshortcuts', b.key);
        else item.button.removeAttribute('aria-keyshortcuts');
        // A brief pulse the moment it is ready again (ID-100), on fight time.
        if (item.cooling && !b.cooling && !b.hidden && !reducedMotion()) {
          item.button.classList.remove('hud-skill-ready');
          void item.button.offsetWidth;
          item.button.classList.add('hud-skill-ready');
        }
        item.cooling = b.cooling;
        // The phone's cooldown sweep (ID-275): a plain 0-100 number, set only when it changes.
        if (item === strikeItem) {
          const pct = String(Math.round(b.coolFrac * 100));
          if (strikeWrap.style.getPropertyValue('--cool') !== pct) {
            strikeWrap.style.setProperty('--cool', pct);
          }
        }
      });
      // The Auto pill (ID-140, ID-232) shows with the Airstrike button, whatever its cooldown
      // or a pick, once the skill is picked or researched.
      const strike = skills[SKILL_IDS.indexOf('airstrike')];
      autoPill.hidden = !strike || strike.hidden || !state.skills.includes('airstrike');
      // Its hint names the Airstrike's own key, whichever slot it holds; none: "Hold".
      const holdText = strike?.key ? `Hold ${strike.key}` : 'Hold';
      if (pillKey.textContent !== holdText) pillKey.textContent = holdText;
      const repairs = repairsButton(state);
      showButton(repairsItem, repairs);
      repairsItem.button.hidden = repairs.hidden;
      // Spent shows once its cost has run out; while it runs it pulses instead (ID-275).
      repairsItem.button.classList.toggle('hud-repairs-spent', repairs.spent && !repairs.running);
      repairsItem.button.classList.toggle('hud-repairs-cost', repairs.running);
      const aiming = skills.find((b) => b.armed);
      const prompt = !aiming ? '' : offerHolds(state) ? AIM_HELD_PROMPT : AIM_PROMPT[aiming.skill];
      if (aimCaption.textContent !== prompt) aimCaption.textContent = prompt;
      aimCaption.hidden = !aiming;
      // Horde-only (ID-100): the skill row waits under the start or result screen.
      if (squad) shop.hidden = !result.hidden;
      // The cards held (ID-113): redrawn the moment a pick or an ammo swap changes them;
      // never built in the full game, which doesn't show them.
      // A running Field Repairs cost (ID-137) redraws it each second of its countdown.
      const heldKey = squad
        ? JSON.stringify([
            state.taken.map((id) => [id, state.cardLevels[id]]),
            // An add-on (ID-350) shows on its held card's chip.
            state.addOn ?? null,
            Math.ceil(repairsLeft(state)),
            // Adrenaline's boost (ID-245): its size and each second of its countdown.
            rushLive(state),
          ])
        : '';
      const heldHidden = !squad || state.taken.length === 0 || !result.hidden;
      const heldRedraw = heldKey !== heldShown;
      if (heldRedraw) {
        heldShown = heldKey;
        drawHeld(heldCards(state));
      }
      if (held.hidden !== heldHidden) {
        held.hidden = heldHidden;
        if (heldHidden) showTip(null);
      }
      // Momentum's kills left (ID-245) change with every kill: set in place, never a row
      // rebuild; its chip flashes for a moment after a reload.
      if (squad && !heldHidden && state.taken.includes('momentum')) {
        const chip = chipOf('momentum');
        const badge = chip?.querySelector('.hud-held-badge');
        const left = String(momentumLeft(state));
        if (chip && badge && badge.textContent !== left) {
          badge.textContent = left;
          heldCardsNow = heldCards(state);
          const now = heldCardsNow.find((c) => c.id === 'momentum');
          if (now) chip.setAttribute('aria-label', now.spoken);
          if (tipFor === 'momentum') showTip('momentum', tipPinned);
        }
        // Timed in real time, so the flash reads the same at 5× as at 1×.
        if (state.reloadedAllAt !== momentumReloadSeen) {
          momentumReloadSeen = state.reloadedAllAt;
          if (state.reloadedAllAt !== undefined) momentumFlashUntil = performance.now() + 800;
        }
        chip?.classList.toggle('hud-held-flash', performance.now() < momentumFlashUntil);
      }
      // Its height changes with a redraw, showing or hiding, or the window's width.
      if (heldRedraw || heldSpaceFor !== heldHidden) {
        heldSpaceFor = heldHidden;
        heldSpace();
      }

      // Redraw only when the offer, bench or free posts change (the sim clones each tick).
      const replaceKey = state.replace
        ? JSON.stringify([state.replace, state.bench, replacePosts(state).map((p) => p.id)])
        : '';
      if (replaceKey !== shownReplace) {
        shownReplace = replaceKey;
        replace.hidden = replaceKey === '';
        if (state.replace) {
          showReplace(state);
          replace.querySelector('button')?.focus();
        } else replace.replaceChildren();
      }

      // A level-up on the horde's last kill opens an offer in a fight that is already over
      // (ID-196): its cards would change nothing, so it never shows, and the result is
      // never drawn over an open pick.
      const offer = state.outcome === 'fighting' ? state.offer : null;
      // Ban mode never outlives its pick.
      if (offer === null || shownOffer === null) banning = false;
      if (offer && shownOffer === null) offerOpenedAt = performance.now();
      // The sim clones its state each tick, so compare the offer by content.
      if (
        JSON.stringify(offer) !== JSON.stringify(shownOffer) ||
        `${state.rerolls}:${state.skips}:${state.bans}` !== shownCounts
      ) {
        shownOffer = offer;
        shownCounts = `${state.rerolls}:${state.skips}:${state.bans}`;
        // A new offer cuts a pick's confirm effect short; a closing one waits for it.
        if (offer) {
          endPick();
          // The offer takes the eye: an open card tip goes away (ID-113).
          showTip(null);
        }
        if (picking === undefined) {
          cards.hidden = offer === null;
          if (offer) showOffer(offer, state);
          else cards.replaceChildren();
        }
      }
    },
    hideResult() {
      result.hidden = true;
    },
    resultStash(count, cap) {
      if (shownDrop) shownDrop.stash = stashNowText(shownDrop.stash, count, cap);
      for (const node of result.querySelectorAll<HTMLElement>('.tile-stash')) {
        node.textContent = stashNowText(node.textContent ?? '', count, cap);
      }
    },
    resultScrap(now) {
      for (const node of result.querySelectorAll<HTMLElement>('[title]')) {
        node.title = scrapNowText(node.title, now);
      }
    },
    showResult(screen) {
      const d = screen.debrief;
      resultTitle.textContent = screen.title;
      result.classList.toggle('hud-debrief', d !== undefined);
      if (d) result.dataset.kind = d.kind;
      else delete result.dataset.kind;
      // A debrief lays its lines out itself; anything else is the plain list.
      resultList.hidden = d !== undefined;
      resultList.replaceChildren(...(d ? [] : screen.lines.map((line) => el('li', '', line))));
      joinAnswers = [];
      joinBox.removeAttribute('data-asking');
      back.classList.toggle('btn-primary', d !== undefined);
      drawHead(d?.chips ?? [], (d?.notes ?? []).length > 0);
      const goalUp = d?.goal !== undefined && isShortTouch(window);
      headGoal.hidden = !goalUp;
      headGoal.textContent = goalUp ? d.goal! : '';
      shownDrop = null;
      shownAutoGuns = d?.autoGuns ?? null;
      picker.replaceChildren(...(d ? debriefBlock(d) : []));
      // The offer line (ID-150) is the body's first card (ID-200): on screen without
      // scrolling, and nothing scrolls under it. Kept across redraws; `showJoin` fills it.
      if (d?.join) resultBody.prepend(joinBox);
      else joinBox.remove();
      // A new screen starts scannable: its details closed (ID-186).
      setDetails(false);
      backText(screen.button);
      drawPicker(screen.picker);
      drawSkills(screen.skills);
      drawKit(screen.kit);
      campBlock(screen.camp);
      result.hidden = false;
      if (squad) shop.hidden = true;
      // The next fight starts with every skill ready: no pulse carried over from this one.
      for (const item of skillItems) item.cooling = false;
      // A new screen starts at its top, not where the last one was scrolled to.
      result.scrollTop = 0;
      resultBody.scrollTop = 0;
      drawMore();
      // Without scrolling: the footer's button would pull the panel past the drop tile.
      (campPicker.querySelector<HTMLButtonElement>('button:enabled') ?? back).focus({
        preventScroll: true,
      });
    },
    onHordePick(handler) {
      onPickHorde = handler;
    },
    onModePick(handler) {
      onPickMode = handler;
    },
    showPicker(next) {
      if (!result.hidden) drawPicker(next);
    },
    onSkillPick(handler) {
      onPickSkill = handler;
    },
    onKitPick(handler) {
      onPickKit = handler;
    },
    showKit(next) {
      if (!result.hidden) drawKit(next);
    },
    onJoin(handler) {
      onAnswerJoin = handler;
    },
    onLeave(check) {
      canLeave = check;
    },
    showJoin(cards, keep) {
      drawJoin(cards, keep);
    },
    noteJoin(text) {
      if (!result.hidden) joinAnswers.push(text);
    },
    showJoined(c) {
      if (result.hidden) return;
      let card = [...picker.querySelectorAll<HTMLElement>('.squad-card')].find(
        (x) => x.dataset.defender === c.id,
      );
      if (card) markNew(card);
      else {
        card = squadCard({ ...c, fresh: true });
        const grid = picker.querySelector('.squad-grid');
        if (grid) grid.append(card);
        else {
          // A win with no level-up has only its "nobody levelled up" line: the section
          // becomes one with the newcomer's card.
          const section = squadSection([]);
          section.querySelector('.squad-grid')!.append(card);
          picker.querySelector('.debrief-squad')?.replaceWith(section);
        }
      }
      reveal(card);
    },
    onAutoStrike(handler) {
      autoHandler = handler;
    },
    onRepairs(handler) {
      repairsHandler = handler;
    },
    showAutoStrike(on) {
      showAuto(on);
    },
    autoNote(on) {
      autoNoteEl.textContent = on ? 'Auto on' : 'Auto off';
      autoNoteEl.hidden = false;
      clearTimeout(autoNoteTimer);
      autoNoteTimer = setTimeout(() => (autoNoteEl.hidden = true), AUTO_NOTE_MS);
    },
    strikeHolding(on) {
      strikeWrap.classList.toggle('hud-strike-holding', on);
    },
    strikeHint(show) {
      strikeHint.hidden = !show;
      // Set as it shows, so a screen reader announces the live region (an unhidden one may not be).
      strikeHint.textContent = show ? STRIKE_HINT : '';
    },
    showSkills(next) {
      if (!result.hidden) drawSkills(next);
    },
    fightPower(line) {
      fightLine = line;
      showFightPower();
    },
    showSquad(ids) {
      if (result.hidden) return;
      for (const card of picker.querySelectorAll<HTMLElement>('.squad-card-new')) {
        if (card.dataset.defender !== undefined && !ids.has(card.dataset.defender)) card.remove();
      }
      // A win left with no card says so again (a win's cards are only level-ups otherwise).
      const grid = picker.querySelector('.squad-grid');
      if (result.dataset.kind === 'won' && grid && grid.children.length === 0) {
        grid.closest('.debrief-squad')?.replaceWith(emptySection(SQUAD_NO_LEVEL_UPS));
      }
    },
  };
}
