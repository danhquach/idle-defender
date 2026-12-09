// Shared leaves of the HUD: the DOM builder `el`, the names of posts and slots, the key letters and prompts, and the small
// labels and chips more than one HUD module reads. Imported by the other hud modules and by hud.ts; imports none of them.
import { gunPower, gunSalvage, isOwned, type Held, type OwnedWeapon } from '../core/armoury.ts';
import { type Camp, type Room } from '../core/camp.ts';
import {
  BOSS_SQUAD_SKILLS,
  HELL_SKILLS,
  type EnemyKind,
  type GunClass,
  type ThemeId,
  type BossSkill,
  type Rarity,
  type SkillId,
} from '../core/data.ts';
import type {
  DefenderSpec,
  FightPostKind,
  HordeState,
  Post,
  UpgradeId,
} from '../core/hordetypes.ts';
import { highestBeaten, isEndless, type KitSlot } from '../core/hordeonly.ts';
import { professionOf } from '../core/loadout.ts';
import { modeOf, type Mode, type ModeProgress } from '../core/modes.ts';
import { affixLines, levelName, hordeName, PROFESSION_NAME, MODE_NAME } from './text/index.ts';
import { type InjuryBand, type PowerBand } from '../core/squadpower.ts';
import { type FitBand } from '../core/traits.ts';
import { type BossSpec } from '../core/waves.ts';
import { heldLine } from './hudclock.ts';
import { type Speed } from '../storage/settings.ts';
import { type ArtId } from './sprites.ts';

/** The key for each fight speed (ID-062): clear of the card keys 1 2 3 and the action bar's. */
export const SPEED_KEYS: Readonly<Record<Speed, string>> = { 1: 'A', 3: 'S', 5: 'D' };
/** The 5× button's title while the empty field fast-forwards (ID-164). */
export const SKIP_TITLE = 'Fast-forwarding the empty field';

/** How long a toast stays up. */
export const TOAST_MS = 2000;
/**
 * How long a picked card's confirm effect plays before the offer closes (ID-103); the
 * fight resumes at once. Matches `hud-card-pick` in page.css.
 */
export const PICK_MS = 240;
/** Whether the player's system asks for less motion; no `matchMedia` counts as yes. */
export const reducedMotion = (): boolean =>
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export const POST_NAME: Readonly<Record<FightPostKind, string>> = {
  tower: 'Tower',
  'wall-walk': 'Wall-walk post',
  ground: 'Ground post',
  line: 'Firing line',
};
export const slotName = (column: number, row: number): string =>
  `Layer ${column + 1}, row ${row + 1}`;
/** A wall-walk spot's name on its segment, top to bottom: "spot 1", "spot 2". */
export const spotName = (spot: number): string => `spot ${spot + 1}`;
export const postName = (p: Pick<Post, 'kind' | 'column' | 'row' | 'spot'>): string =>
  `${POST_NAME[p.kind]} · ${slotName(p.column, p.row)}` +
  (p.kind === 'wall-walk' ? `, ${spotName(p.spot ?? 0)}` : '');

/**
 * A defender's name and the profession their loadout gives them: "Jack — Ripper"; a
 * plain survivor (ID-066) is their name alone.
 */
export const defenderLabel = (d: Pick<DefenderSpec, 'name' | 'loadout' | 'plain'>): string =>
  d.plain ? d.name : `${d.name} — ${PROFESSION_NAME[professionOf(d.loadout)]}`;

export const capital = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * Over the skill row while a skill is armed (ID-100, ID-107), until it is used or put
 * away: touch screens show no tooltip.
 */
export const AIM_PROMPT: Readonly<Record<SkillId, string>> = {
  airstrike: 'Tap or drag to an area · tap Airstrike again to cancel',
  // Gunship Run (ID-291) is never aimed: a tap calls it. The line is here for the record type only.
  gunship: 'Tap Gunship Run to call the helicopter',
};

/** The aim caption while an offer holds the armed skill (ID-159): it waits for the pick. */
export const AIM_HELD_PROMPT = 'Pick a card, then tap an area';

/**
 * A fight key's name (ID-100): a letter key by its place (`KeyQ` is Q on any layout), so
 * the speed and skill keys never both fire from one press; anything else by what it types.
 */
export const fightKeyName = (e: Pick<KeyboardEvent, 'code' | 'key'>): string =>
  /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key.toUpperCase();

/** The fight's skill keys in the horde-only build (ID-100), left to right: clear of A S D, Space and the card keys. */
export const SKILL_KEYS: readonly string[] = ['Q', 'W'];

/** The card pick's keys (ID-210), beside 1 2 3: Skip takes S from the 3× speed while a pick is open. */
export const OFFER_KEYS = { reroll: 'R', skip: 'S', ban: 'B' } as const;

/**
 * How long a new pick ignores R S B, in ms (ID-210): S is the 3× speed key, so a player
 * tapping it for speed as the pick opens must not skip a card they have not seen.
 */
export const OFFER_KEY_GUARD_MS = 300;

/** The Airstrike's Auto toggle key (ID-140), in both builds: clear of the skill, speed and card keys. */
export const AUTO_KEY = 'E';

/**
 * Gunship Run's Auto toggle key (ID-291): clear of the fight keys (A S D, Q W, E, F), the card pick's keys
 * (R S B), 1 2 3 and Space; in the camp C is free too (G T I L M H are the camp's). By key position
 * (`fightKeyName`), so it is C on any layout.
 */
export const GUNSHIP_AUTO_KEY = 'C';

/**
 * The "Best gun for everyone" key (ID-321), between hordes only: clear of the fight keys
 * (A S D, Q W, E, F), the card pick's keys (R S B) and Space. By key position, as the
 * fight's keys are (`fightKeyName`), so it is G on any layout.
 */
export const BEST_GUN_KEY = 'G';

/**
 * The camp buttons' keys (ID-322), between hordes only, as G is: Roster, Weapons, Research,
 * World map and Start Horde. By key position (`fightKeyName`), clear of the fight keys
 * (A S D, Q W, E, F), the card pick's keys (R S B), G and Space.
 */
export const CAMP_KEYS = {
  roster: 'T',
  weapons: 'I',
  research: 'L',
  map: 'M',
  start: 'H',
} as const;

/**
 * A camp button's key cap (ID-322): a key hint the screen reader skips (the button names its
 * key in `aria-keyshortcuts`), hidden on touch screens by the CSS. The CSS draws the letter
 * from `data-cap`, so the button's text stays its name alone.
 */
export function campKeyCap(doc: Document, key: string): HTMLElement {
  const cap = doc.createElement('kbd');
  cap.className = 'menu-key camp-key';
  cap.dataset.cap = key;
  cap.setAttribute('aria-hidden', 'true');
  return cap;
}

/** How long the Airstrike's button or key is held to turn Auto on or off (ID-232), in ms. */
export const HOLD_MS = 500;
/** How long the "Auto on" / "Auto off" note shows above the skill bar (ID-232), in ms. */
export const AUTO_NOTE_MS = 1000;
/** How long the one-time "Tap to aim · Hold for Auto" hint shows if it is not tapped away (ID-232), in ms. */
export const STRIKE_HINT_MS = 5000;
/** The one-time hint's text (ID-232). */
export const STRIKE_HINT = 'Tap to aim · Hold for Auto';

/** One skill in the pick before a horde (ID-100). */
export interface SkillChoice {
  skill: SkillId;
  name: string;
  picked: boolean;
  /** Two are picked and this isn't one: drop one first. */
  full: boolean;
  /** "Stuns, 4 bursts": what it does, whatever is picked. */
  detail: string;
  /** "25s cooldown" */
  cooldown: string;
}

/**
 * The skill pick before a horde (ID-100): each skill, and a line on the pick. A skill picked
 * alone still works ×2 (`SQUAD_SKILLS.solo`), but no text claims it (ID-174, PM): one bomb
 * already fells most enemies, so the ×2 couldn't be seen.
 */
export interface SkillPick {
  options: SkillChoice[];
  /** How many may be picked, "No skill picked", or empty when the only skill is picked (ID-185). */
  note: string;
}

/** One card the starting pick can hold (ID-284). */
export interface KitChoice {
  card: UpgradeId;
  /** The card's name with its Mk: "Incendiary Rounds · Mk II". */
  name: string;
  /** Its effect at Lv 1, with the Mk's numbers. */
  detail: string;
  icon: ArtId;
  picked: boolean;
}

/** One slot of the starting pick (ID-284): its button, the card it holds and the cards it can. */
export interface KitSlotPick {
  slot: KitSlot;
  /** "Start with: Ammo". */
  label: string;
  picked: KitChoice | null;
  options: KitChoice[];
}

/** The starting pick before a horde (ID-284): a button per slot with something unlocked. */
export interface KitPick {
  slots: KitSlotPick[];
  /** The line heading each list: what the slot rule does in a fight. */
  rule: string;
}

export const ENEMY_NAME: Readonly<Record<EnemyKind, string>> = {
  shambler: 'Shambler',
  runner: 'Runner',
  crawler: 'Crawler',
  swollen: 'Swollen',
  spewer: 'Spewer',
  brute: 'Brute',
  screamer: 'Screamer',
  horror: 'Mutated Horror',
};
/** Each boss skill's name (design §9, ID-024, ID-099). */
export const SKILL_NAME: Readonly<Record<BossSkill, string>> = {
  brood: 'Brood',
  charge: 'Charge',
  regen: 'Regen',
  roar: 'Roar',
  slab: 'Slab Throw',
  plates: 'Armour Plates',
  enrage: 'Enrage',
  shield: 'Shield',
  poison: 'Poison',
  // The squad skills (ID-338); the timed fight's tells come with the UI ticket.
  toxic: 'Toxic Bomb',
  howl: 'Howl',
  fling: 'Fling',
};
/**
 * A boss or mini-boss by its kind and skills: "Mutated Horror (Brood, Roar)", "Elite Brute (Roar)".
 * A Hell skill (ID-222) is named first, so on a phone, where the boss bar's name is cut short with
 * an ellipsis, it is an old skill that goes and never the new one.
 */
export const bossName = (b: Pick<BossSpec, 'kind' | 'skills' | 'elite'>): string => {
  const { head, tail } = bossNameParts(b);
  return head + tail;
};

/**
 * A boss's name in two parts (ID-340): the squad skill (Toxic Bomb, Howl, Fling) is listed last, and the
 * bar's ellipsis (ID-222) cuts only `head`, so `tail`, " Howl)", always shows whole. `head + tail` is
 * `bossName`; a boss with no squad skill has an empty `tail`.
 */
export function bossNameParts(b: Pick<BossSpec, 'kind' | 'skills' | 'elite'>): {
  head: string;
  tail: string;
} {
  const rank = (k: BossSkill): number =>
    (HELL_SKILLS as readonly BossSkill[]).includes(k)
      ? 0
      : (BOSS_SQUAD_SKILLS as readonly BossSkill[]).includes(k)
        ? 2
        : 1;
  const skills = [...b.skills].sort((x, y) => rank(x) - rank(y));
  const names = (list: BossSkill[]): string => list.map((k) => SKILL_NAME[k]).join(', ');
  const squad = skills.filter((k) => rank(k) === 2);
  const rest = skills.filter((k) => rank(k) !== 2);
  const open = `${b.elite ? 'Elite ' : ''}${ENEMY_NAME[b.kind]} (`;
  if (squad.length === 0) return { head: `${open}${names(rest)})`, tail: '' };
  return {
    head: `${open}${names(rest)}${rest.length > 0 ? ',' : ''}`,
    tail: `${rest.length > 0 ? ' ' : ''}${names(squad)})`,
  };
}

/** The bosses and mini-boss that came this horde, in order, each with whether it died (ID-099). */
export function bossFates(
  s: Pick<HordeState, 'bosses' | 'enemies'>,
): { name: string; dead: boolean }[] {
  return s.bosses
    .filter((b) => b.id !== null)
    .map((b) => ({ name: bossName(b), dead: !s.enemies.some((e) => e.id === b.id) }));
}

/** A win's first line: "All 10 waves cleared · the Mutated Horror (Brood, Roar) is dead". */
export const clearedLine = (s: HordeState): string =>
  [
    // A timed horde (ID-339): "Held 1:00 · cleared in 0:14 more".
    s.timed ? heldLine(s) : `All ${s.waveCount} waves cleared`,
    ...bossFates(s).map((f) => `the ${f.name} is dead`),
  ].join(' · ');

/** A loss's boss lines: "The Mutated Horror (Brood, Roar) still stood", or "… died". */
export const lostBossLines = (s: HordeState): string[] =>
  bossFates(s).map((f) => `${f.name}: ${f.dead ? 'dead' : 'still stood'}`);

/** A lost horde's button: "Retry Nightmare 5". */
export const retryLabel = (mode: Mode, hordeNumber: number): string =>
  `Retry ${hordeName(mode, hordeNumber)}`;

export const thousands = (n: number): string => Math.round(n).toLocaleString('en-US');

/** A gun Auto Salvage turned into Scrap, on its tile (ID-318): "Salvaged · +10 Scrap". */
export const salvagedText = (w: OwnedWeapon): string =>
  `Salvaged · +${thousands(gunSalvage(w))} Scrap`;

/** The word for a band, shown beside the colour so colour is never the only cue (ID-098). */
export const BAND_WORD: Readonly<Record<PowerBand, string>> = {
  ok: 'ok',
  close: 'close',
  short: 'short',
};

/** Squad Power against a horde's Recommended Power (ID-098), as the screens show it. */
export interface PowerLine {
  power: number;
  rec: number;
  band: PowerBand;
  /** "Power 1,240 · rec 1,400"; "… rec 1,400 for 8" when the squad is over `SQUAD_CAP` (ID-226). */
  text: string;
  /** The meter's fill, 0 to 1 of its length (Squad Power over `POWER_METER_END` × rec). */
  fill: number;
  /** Where the Recommended tick sits, 0 to 1 of the meter's length. */
  tick: number;
}

/** One entry of the horde picker (ID-098). */
export interface HordeChoice {
  horde: number;
  /** The next new horde, not yet beaten. */
  isNew: boolean;
  /** The option's text: "Horde 7 (new) · Boss", "Horde 5 · best to farm". */
  label: string;
  /** The screen's button once this is picked: "Start Horde 7", "Replay Horde 5". */
  button: string;
  power: PowerLine;
  /** How many survivors a win is likely to cost (ID-155): a band, read off the same power. */
  injury: InjuryBand;
  /** "Try Horde 8 to farm" when this horde is not at Squad Power's reach; null when it is. */
  hint: string | null;
  /** The start screen's title and chips for this horde, so they follow the pick. */
  start: { title: string; chips: Chip[] };
  /** Nightmare and Hell only (ID-237): a chip for each kind with a trait the horde brings, bosses included. */
  traits?: TraitChip[];
  /** Nightmare and Hell only (ID-237): how the squad's gun classes fit this horde; absent for an empty squad. */
  fit?: FitChoice;
  /** Absent on a plain horde (ID-238): the theme the horde brings, on every mode. */
  theme?: ThemeChoice;
}

/** A themed horde's theme as the picker shows it (ID-238): its name and tip, and the kind whose sprite is its icon. */
export interface ThemeChoice {
  id: ThemeId;
  name: string;
  tip: string;
  kind: EnemyKind;
}

/** One enemy kind a higher-mode horde brings, with its trait (ID-237): "Hulking · Resists Light · Weak to Heavy". */
export interface TraitChip {
  kind: EnemyKind;
  /** The kind's name: "Brute", "Mutated Horror". */
  name: string;
  /** The trait's name: "Hulking". */
  trait: string;
  /** The trait and what it resists and is weak to, as one line of text. */
  text: string;
  resists: GunClass;
  weak: GunClass;
}

/** The Fit pill (ID-237): the band, and its words and what to add ("Add Heavy or Medium"). */
export interface FitChoice {
  band: FitBand;
  text: string;
}

/** The horde picker (ID-098) between hordes: the next new horde first, then beaten ones, highest first. */
export interface HordePicker {
  options: HordeChoice[];
  /** The horde picked now. */
  value: number;
  /** The best horde to farm: the highest beaten one at 'ok', unless the new horde is; else null. */
  farm: number | null;
  /** Whether the title and chips follow the pick (the start screen's). */
  retitle: boolean;
  /** The mode switch (ID-218), once Nightmare is unlocked; absent before. */
  modes?: ModeChoice[];
}

/** One button of the mode switch (ID-218): a mode, and what it asks while locked. */
export interface ModeChoice {
  mode: Mode;
  label: string;
  /** Open to play. */
  open: boolean;
  /** The mode being played. */
  current: boolean;
  /** The tooltip: its best horde, or what unlocks it. */
  title: string;
  /** What unlocks it, for a locked mode ("Hold Nightmare 50 to unlock Hell"); null when open. */
  hint: string | null;
  /** The same in a few words for the phone shell's one line ("Hell: hold Nightmare 50"); null when open. */
  short: string | null;
}

export interface ResultScreen {
  title: string;
  lines: string[];
  button: string;
  /** A horde-only screen (ID-066): plain names, and only the stats a gun survivor uses. */
  squad?: true;
  /**
   * The horde-only panel laid out (ID-067): chips, loot, one card per survivor (a win: only
   * who levelled up, ID-134); else `lines`.
   */
  debrief?: Debrief;
  /** The horde picker beside the button (ID-098); the button's label follows the pick. */
  picker?: HordePicker;
  /** The skill pick for the next horde (ID-100), horde-only. */
  skills?: SkillPick;
  /** The starting pick for the next horde (ID-284), horde-only; none until something is unlocked. */
  kit?: KitPick;
  /**
   * Camp-level picks and the offers to pick from before "Back to build" (design §11),
   * with the room left after the horde for a survivor to join.
   */
  camp: CampScreen;
}

export type CampScreen = Pick<Camp, 'picks' | 'offers'> & { room: Room };

/** "Lv 12 Military Rifle (+7% damage)": a gun's level, name and affixes (ID-098). */
export const levelLabel = (h: Held): string =>
  isOwned(h) && h.affixes.length
    ? `${levelName(h)} (${affixLines(h, true).join(', ')})`
    : levelName(h);

/**
 * A dmg/s figure that says whose it is (ID-166): "17.2 DPS", the gun's own, or
 * "46.1 DPS with Ivan", in a survivor's hands (their level and profession counted).
 */
export const gunDpsText = (dps: number): string => `${dps.toFixed(1)} DPS`;
/** "DPS with Ivan": what a survivor's figures are, on their gun picker (ID-166). */
export const dpsCaption = (name: string): string => `DPS with ${name}`;
export const dpsWith = (dps: number, name: string): string =>
  `${dps.toFixed(1)} ${dpsCaption(name)}`;

/** "Lv 12 Military Rifle (+7% damage) · 17.2 DPS": a gun's name and affixes, and how hard it hits over time. */
export const gunLabel = (h: Held): string => `${levelLabel(h)} · ${gunDpsText(gunPower(h))}`;

/** A small labelled pill in the debrief's header: its text and colour. */
export interface Chip {
  text: string;
  tone: 'ok' | 'boss' | 'warn';
  /** A hover hint with the chip's detail (ID-179: what the Scrap is made of). */
  title?: string;
  /** The chip is a button that opens the result's details (ID-186), where its sentence is. */
  details?: true;
  /** An enemy kind whose sprite leads the chip (ID-238: a theme's icon); text always says it too. */
  icon?: EnemyKind;
  /**
   * Something that happened (a boss down), shown with the details' tags (ID-200), not with
   * the numbers. A chip with `details` is one too.
   */
  event?: true;
}

/** A win's weapons as the panel's Weapons row (ID-067, ID-196). */
export interface DropTile {
  /** Every gun the win dropped, the drop first, then the bonus guns (ID-122). */
  guns: DropGun[];
  /**
   * "Stash 15/40" after the win's guns are in (bonus ones too), with " · thrown away"
   * when the drop itself went. The panel's one stash count, in a gun's details.
   */
  stash: string;
  /**
   * "Thrown away: Rusty Pistol" (every stash weapon thrown for this win's guns, comma
   * separated), `DROP_LOST_NOTE` when the drop itself went into a stash of better guns
   * ("Replaced by the stronger bonus gun …" when a bonus gun of the same win pushed it
   * out, ID-122), or null.
   */
  thrown: string | null;
  /** Where to go for upgrades when no gun this horde drops would be an upgrade (`squadGain`); else null. */
  farmNote: string | null;
  /** The blueprint the win dropped (ID-209), "Blueprint: LMG"; absent with none. */
  blueprint?: string;
}

/**
 * One survivor in the panel's Squad section (ID-196): their avatar and name, no guns and no
 * stats. The level is only read out with the name.
 */
export interface SquadCard {
  id: string;
  name: string;
  level: number;
  /** Their avatar, as the Roster shows it. */
  art: ArtId;
  /** Levelled up in this horde. */
  levelUp: boolean;
  /** Just accepted into the squad on this screen (ID-157): marked "New". */
  fresh?: true;
}

/** The horde-only panel laid out (ID-067), for the start, win and loss screens. */
export interface Debrief {
  kind: 'start' | 'won' | 'lost';
  chips: Chip[];
  /** A loss: where they got in, and any horror still standing. */
  callout: { head: string; sub: string | null } | null;
  /** A plain line under the header (the start screen's goal, a loss's retry). */
  note: string | null;
  /**
   * A result's warning (ID-238): "Horde 15 next: Stampede. ..." when the game's pending horde is
   * themed (`themeWarning`) after a win; after a loss, the horde lost ("again", what Retry offers).
   */
  warn?: string;
  /**
   * The campaign's next goal (ID-217, `nextGoalLine`), one line on the start screen and a
   * win's result; absent in Endless, on a loss and on the finale's ending screen.
   */
  goal?: string;
  /**
   * A win's sentences (ID-186: the boss reward, who was patched up, who rests, who Auto
   * moved), one each, shown only with the details open; its chips say them short.
   */
  notes?: string[];
  drop: DropTile | null;
  cards: SquadCard[];
  /** The line shown in place of no cards (a win with no level-up, ID-134), else null. */
  empty: string | null;
  /**
   * The start screen's link to the Roster to pick the squad (ID-147), and the bench's line
   * under it (`benchLine`); absent elsewhere.
   */
  roster?: { label: string; line: string | null };
  /**
   * Auto Best Gun (ID-319), present once the node is researched: the "Auto" switch beside "Best gun
   * for everyone" (`on`), and under the squad what it equipped after this win (`line`, null when
   * nothing moved).
   */
  autoGuns?: { on: boolean; line: string | null };
  /**
   * The offer line under the squad (ID-150, ID-182, ID-196), on every win and on a start
   * screen with someone still asking: `showJoin` fills it from who is asking now, and the
   * answers given stay on it.
   */
  join?: true;
}

/** One gun a win dropped, as the panel's Weapons row shows it (ID-196). */
export interface DropGun {
  rarity: Rarity;
  /** "Lv 2 Carbine" */
  short: string;
  /** "16.5 DPS" */
  power: string;
  icon: ArtId;
  /** A small tag under the name (ID-238: "Theme reward"); absent on other guns. */
  tag?: string;
  /** Thrown away: the stash full of better guns. */
  lost: boolean;
  /** Auto Salvage turned it into Scrap on arrival (ID-318): "Salvaged · +10 Scrap", shown greyed in the power's place; absent otherwise. */
  salvaged?: string;
  /** Its details, shown on a click: kind and rarity, role and trait, affixes. */
  lines: string[];
  /** Its class (ID-254) and the `lines` entry that says it, which gets the badge before it. */
  cls?: GunClass | null;
  classLine?: string;
}

/** Why the slot buttons are greyed in a fight (ID-179). */
export const BUY_WAIT = 'Buy slots between hordes';

/**
 * Endless on the start screen (ID-127), past the finale: the best horde reached and the next
 * one to hold. Null in the campaign: the radio is off this panel (ID-196). On a higher mode
 * (ID-218) the chip is always there, "Nightmare · best 12", the mode's own best horde.
 */
export function goalChip(game: ModeProgress): { chip: Chip; note: string | null } | null {
  const mode = modeOf(game);
  if (mode !== 'normal') {
    const best = highestBeaten(game);
    // Before the mode's first win there is no best yet: the chip names the mode alone.
    if (best === 0) return { chip: { text: MODE_NAME[mode], tone: 'warn' }, note: null };
    return {
      chip: { text: `${MODE_NAME[mode]} · best ${best}`, tone: 'warn' },
      note: `Hold ${hordeName(mode, best + 1)} for a new best.`,
    };
  }
  if (!isEndless(game)) return null;
  const best = highestBeaten(game);
  return {
    chip: { text: `Endless · best ${best}`, tone: 'warn' },
    note: `Evacuation called. Hold ${hordeName('normal', best + 1)} for a new best.`,
  };
}

/**
 * A win's XP as its chip says it (ID-186): "+126 XP each", "+126 XP" for one survivor,
 * "+98–126 XP" when they differ; null with nobody.
 */
export function xpChipText(gains: readonly { xp: number }[]): string | null {
  if (gains.length === 0) return null;
  const low = Math.min(...gains.map((g) => g.xp));
  const high = Math.max(...gains.map((g) => g.xp));
  if (low !== high) return `+${thousands(low)}–${thousands(high)} XP`;
  return `+${thousands(high)} XP${gains.length > 1 ? ' each' : ''}`;
}
