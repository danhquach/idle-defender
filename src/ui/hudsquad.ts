// The squad screen: the squad cards, the drop tiles and lines, the bench and rest notes, the best-guns line, the start line and the screen itself.
import { gunLevel, gunPower, type Held, type OwnedWeapon } from '../core/armoury.ts';
import {
  BOSS_UNLOCKS,
  FINALE_HORDE,
  RADIO_HORDES,
  THEMES,
  type ModeCard,
  type ResearchCard,
  type WeaponId,
} from '../core/data.ts';
import { levelGains, onMapPatrol, type GameState, type RosterDefender } from '../core/game.ts';
import type { HordeState } from '../core/hordetypes.ts';
import {
  bossReward,
  campOf,
  isFit,
  isReplay,
  joiningOf,
  paramedicPoints,
  atCamp,
  dropGuns,
  rolledGuns,
  salvageOf,
  squadCap,
  squadOf,
  stashCap,
  squadResult,
  type SquadDrop,
} from '../core/hordeonly.ts';
import { heldIn } from '../core/autosalvage.ts';
import { autoBestGunOf } from '../core/autobestgun.ts';
import { techOf } from '../core/techtree.ts';
import {
  advance,
  effHorde,
  localHorde,
  localOf,
  MODE_IDS,
  MODE_UNLOCK_HORDE,
  modeBefore,
  modeOf,
  modeUnlocked,
  type Mode,
  type ModeProgress,
} from '../core/modes.ts';
import {
  affixLines,
  heldName,
  levelName,
  roleLine,
  restLabel,
  hordeName,
  CARD_NAME,
  RARITY_NAME,
  WEAPON_NAME,
  MODE_NAME,
} from './text/index.ts';
import { levelOf } from '../core/stats.ts';
import { classOf } from '../core/traits.ts';
import { horrorAbility, waveCount } from '../core/waves.ts';
import { timedHordes } from '../core/timedhorde.ts';
import { gotInAt, heldChip, holdLine } from './hudclock.ts';
import { classLine, matchupsOpen } from './statlines.ts';
import { askLine, noJoinText } from './joining.ts';
import { avatarOf, GUN_ICON, type GunId } from './sprites.ts';
import {
  xpChipText,
  gunLabel,
  levelLabel,
  type SquadCard,
  type DropTile,
  gunDpsText,
  salvagedText,
  thousands,
  type ResultScreen,
  goalChip,
  clearedLine,
  bossFates,
  lostBossLines,
} from './hudbase.ts';
import {
  hordePicker,
  skillPicker,
  kitPicker,
  themeWarning,
  themeBeatenText,
} from './hudpickers.ts';
import { noCamp } from './hudresult.ts';
import { CHANGE_SQUAD } from './hudoffers.ts';
import { scrapLine, scrapChip, autoChipText, campChipText } from './hudstatus.ts';

/** "Ava +30 XP · level 2 · 5/50 XP to level 3 · level up!". */
function squadXpLine(g: ReturnType<typeof levelGains>[number]): string {
  const up = g.levels > 0 ? ' · level up!' : '';
  return `${g.name} +${g.xp} XP · level ${g.level} · ${g.into}/${g.next} XP to level ${g.level + 1}${up}`;
}

/**
 * "Bench +12 XP each": the share bench survivors earn (ID-206), worded like the squad's chip
 * ("each" for more than one, a range when they differ); null with none benched or no XP.
 */
export const benchXpText = (bench: readonly { xp: number }[]): string | null => {
  const text = xpChipText(bench.filter((b) => b.xp > 0));
  return text === null ? null : `Bench ${text}`;
};

/**
 * A horde-only win's drop lines (ID-067, ID-122), for the stash `game` had before it: the
 * drop, then each bonus gun, and where it went; with the stash full, the weakest weapon
 * thrown away for it.
 */
export function squadDropLines(
  game: Pick<GameState, 'armoury' | 'slots' | 'mode'>,
  drop: SquadDrop,
): string[] {
  const lines: string[] = [];
  const cap = stashCap(game);
  let count = game.armoury.length;
  const thrown = [...drop.thrown];
  for (const w of rolledGuns(drop)) {
    const got =
      w === drop.weapon && !w.uid.startsWith('t')
        ? `Weapon drop (${DROP_KIND[drop.kind]}): ${gunLabel(w)}`
        : `${gunTag(drop, w)}: ${gunLabel(w)}`;
    // Auto Salvage (ID-318) took it on arrival: it never reaches the stash.
    if (heldIn(drop.salvaged, w)) {
      lines.push(`${got} · ${salvagedText(w)}`);
      continue;
    }
    // As `stashWith` puts them in: under the cap it goes in, else one is thrown away.
    if (count < cap) {
      count += 1;
      lines.push(`${got} · into the stash (${count}/${cap})`);
      continue;
    }
    const out = thrown.shift()!;
    lines.push(
      ...(out === w
        ? [
            got,
            `Stash full (${cap}/${cap}): the new ${levelName(w)} was no better than any gun in it, so it was thrown away`,
          ]
        : [
            `${got} · into the stash (${count}/${cap})`,
            `Stash full: the weakest, the ${levelLabel(out)}, was thrown away`,
          ]),
    );
  }
  return [
    ...lines,
    ...(drop.blueprint ? [blueprintLine(drop.blueprint)] : []),
    ...(drop.noUpgrades ? [farmText(modeOf(game), drop.farmFrom)] : []),
  ];
}

/** A dropped blueprint's line (ID-209): "Blueprint: LMG · craft it in the Craft tab". */
export const blueprintLine = (base: WeaponId): string =>
  `Blueprint: ${WEAPON_NAME[base]} · craft it in the Craft tab`;

/** A card for `d` off a win, or with no gain. */
const plainCard = (d: RosterDefender): SquadCard => ({
  id: d.id,
  name: d.name,
  level: levelOf(d.xp).level,
  art: avatarOf(d),
  levelUp: false,
});

/** The card for survivor `id`, just accepted into the squad (ID-157); null when not in it. */
export function joinedCard(game: Pick<GameState, 'roster'>, id: string): SquadCard | null {
  const d = squadOf(game).find((r) => r.id === id);
  return d ? { ...plainCard(d), fresh: true } : null;
}

/** The "New" badge's text on a card just accepted (ID-157). */
export const NEW_BADGE = 'New';

/** The loot tile for `drop`, against the stash `game` had before it. */
export function dropTile(
  game: Pick<GameState, 'armoury' | 'slots' | 'mode'> &
    Partial<Pick<GameState, 'hordeNumber' | 'mode' | 'modes'>>,
  drop: SquadDrop,
): DropTile {
  const { weapon, thrown } = drop;
  const rolled = rolledGuns(drop);
  // What goes into the stash: Auto Salvage's guns (ID-318) never do.
  const own = dropGuns(drop);
  const salvaged = drop.salvaged ?? [];
  const lost = thrown.includes(weapon);
  const count = game.armoury.length + own.length - thrown.length;
  // Stash weapons thrown for room, not this win's own guns.
  const old = thrown.filter((w) => !own.includes(w));
  // Which gun's going in threw the drop away (as `stashWith` puts them in): the drop's own
  // (the stash already full of better guns), or a stronger bonus gun's after it.
  let by: OwnedWeapon | null = null;
  let room = stashCap(game) - game.armoury.length;
  let next = 0;
  for (const w of own) {
    if (room > 0) {
      room -= 1;
      continue;
    }
    if (thrown[next++] === weapon) by = w;
  }
  return {
    farmNote: drop.noUpgrades ? farmText(modeOf(game), drop.farmFrom) : null,
    ...(drop.blueprint ? { blueprint: blueprintLine(drop.blueprint) } : {}),
    stash: `Stash ${count}/${stashCap(game)}${lost ? ' · thrown away' : ''}`,
    // The theme's gun first on screen (ID-238), whatever order the stash takes them in.
    guns: [
      ...rolled.filter((w) => w.uid.startsWith('t')),
      ...rolled.filter((w) => !w.uid.startsWith('t')),
    ].map((w) => {
      const line = classLine(w, matchupsOpen(game)) ?? '';
      return {
        ...(w.uid.startsWith('t') ? { tag: DROP_KIND.theme } : {}),
        rarity: w.rarity,
        short: `Lv ${gunLevel(w)} ${WEAPON_NAME[w.base]}`,
        power: gunDpsText(gunPower(w)),
        icon: GUN_ICON[w.base as GunId],
        lost: thrown.includes(w),
        ...(heldIn(salvaged, w) ? { salvaged: salvagedText(w) } : {}),
        cls: classOf(w),
        classLine: line,
        lines: [
          `${gunTag(drop, w)} · ${RARITY_NAME[w.rarity]}`,
          roleLine(w.base) ?? '',
          line,
          affixLines(w).join(', '),
        ].filter((t) => t !== ''),
      };
    }),
    // "No better", not "weaker": a tie throws the drop away too.
    thrown:
      [
        ...(lost
          ? [
              by && by !== weapon
                ? `Replaced by the stronger bonus gun ${levelName(by)}`
                : DROP_LOST_NOTE,
            ]
          : []),
        ...(old.length > 0 ? [`Thrown away: ${old.map((w) => levelName(w)).join(', ')}`] : []),
        // What the result chip's Scrap is made of (ID-179): the salvage shows by the guns.
        ...(thrown.length > 0 ? [`salvaged for ${thousands(salvageOf(thrown))} Scrap`] : []),
        // Auto Salvage's guns (ID-318), paid on arrival.
        ...(salvaged.length > 0
          ? [`Auto Salvage: ${salvaged.length} for ${thousands(salvageOf(salvaged))} Scrap`]
          : []),
      ].join(' · ') || null,
  };
}

/** What a drop tile says about its kind (ID-098). */
export const DROP_KIND: Readonly<Record<SquadDrop['kind'], string>> = {
  first: 'First clear',
  replay: 'Replay',
  guaranteed: 'Guaranteed upgrade',
  theme: 'Theme reward',
};

/** A win's gun, as its tile and line name it (ID-238 adds a theme's gun last, uid `t<k>`). */
const gunTag = (drop: SquadDrop, w: OwnedWeapon): string =>
  w.uid.startsWith('t') ? DROP_KIND.theme : w === drop.weapon ? DROP_KIND[drop.kind] : 'Bonus gun';

/** A replay where nothing the horde drops could be an upgrade (ID-098, ID-152): where to go. */
export const farmText = (mode: Mode, farmFrom: number | null): string =>
  farmFrom === null
    ? 'Beat a new horde for upgrades'
    : `Farm ${hordeName(mode, farmFrom)}+ for upgrades`;

/** Under a drop the full stash threw away itself (ID-073). */
export const DROP_LOST_NOTE = 'No better than any gun in the stash';

/** A loss's chip and line (ID-073): nothing drops after a loss. */
export const SQUAD_NO_DROP = 'No weapon drop on a loss';

/** How a horde-only horde is lost (ID-066, design §2), for the start screen and Help. */
export const SQUAD_LOSS_RULE = 'You lose if they break through and every survivor is down.';

/**
 * The bench as the start screen sums it up (ID-147): "Bench 3 · 1 resting · 2 open slots:
 * pick on the Roster", each part only when it applies; null with nobody on the bench.
 */
export function benchLine(
  game: Pick<GameState, 'roster' | 'reserve' | 'slots' | 'map'>,
): string | null {
  if (game.reserve.length === 0) return null;
  // Out on a patrol (ID-219): away, so neither resting nor free to fill a slot.
  const away = game.reserve.filter((d) => onMapPatrol(game, d.id)).length;
  const resting = game.reserve.filter((d) => !isFit(d) && !onMapPatrol(game, d.id)).length;
  const fit = game.reserve.length - resting - away;
  const open = Math.min(fit, squadCap(game) - squadOf(game).length);
  return [
    `Bench ${game.reserve.length}`,
    ...(away > 0 ? [`${away} on patrol`] : []),
    ...(resting > 0 ? [`${resting} resting`] : []),
    ...(open > 0 ? [`${open} open ${open === 1 ? 'slot' : 'slots'}: pick on the Roster`] : []),
  ].join(' · ');
}

/**
 * Who Paramedics patched up after a win (ID-155): "Patched up by Paramedics, back next
 * horde: Bob (50% HP), Ava (55% HP)."; null for none.
 */
export function patchNote(patched: readonly { name: string; startHp: number }[]): string | null {
  if (patched.length === 0) return null;
  const who = patched.map((p) => `${p.name} (${Math.round(p.startHp * 100)}% HP)`);
  return `Patched up by Paramedics, back next horde: ${who.join(', ')}.`;
}

/**
 * Who rests after a win (ID-147, ID-155): "Resting: Bob 1 horde, Ava 1 horde. Fill their slots
 * on the Roster." (the last part only with someone fit on the bench to fill them); null for
 * none. With a Paramedic in camp (`medics`) it says the patch-up roll failed: "Resting (not
 * patched up): …".
 */
export function restNote(
  rests: readonly { name: string; rest: number }[],
  benchFit: boolean,
  medics = false,
): string | null {
  if (rests.length === 0) return null;
  const who = rests.map((r) => `${r.name} ${restLabel(r.rest).slice('Resting: '.length)}`);
  const lead = medics ? 'Resting (not patched up)' : 'Resting';
  return `${lead}: ${who.join(', ')}.${benchFit ? ' Fill their slots on the Roster.' : ''}`;
}

/**
 * Who a squad pick moved (ID-154): "in Ava, Bob · out Cy"; null when nobody moved. The
 * Roster's status line and the result screen's Auto note both say it this way.
 */
export function movesText(moves: { in: readonly string[]; out: readonly string[] }): string | null {
  const parts = [
    ...(moves.in.length > 0 ? [`in ${moves.in.join(', ')}`] : []),
    ...(moves.out.length > 0 ? [`out ${moves.out.join(', ')}`] : []),
  ];
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** "Best gun for everyone" (ID-108): the Roster's, the result screen's and the Inventory's button. */
export const BEST_GUNS_LEAD = 'Best gun';
export const BEST_GUNS_TAIL = ' for everyone';
export const BEST_GUNS = `${BEST_GUNS_LEAD}${BEST_GUNS_TAIL}`;
export const BEST_GUNS_NONE = 'Everyone already holds the best gun they can get.';

/** Auto Best Gun (ID-319): the switch's label beside "Best gun for everyone", and the name its result line opens with. */
export const AUTO_BEST_GUN_LABEL = 'Auto';
export const AUTO_BEST_GUN_NAME = 'Auto Best gun';
/** The switch's hover line, and the Roster's status line when it is ticked or cleared (ID-319). */
export const AUTO_GUNS_HINT = 'Auto: after each win, Best gun for everyone runs by itself';
export const AUTO_GUNS_ON =
  'Auto Best gun on: after each win, everyone is re-equipped as Best gun for everyone would.';
export const AUTO_GUNS_OFF = 'Auto Best gun off: guns stay as you hand them out.';

/**
 * What Auto Best Gun equipped after a win (ID-319), under the squad, in the button's own words:
 * "Auto Best gun · Equipped: Mara → Military SMG · Sam → Common Shotgun". Null when nothing moved.
 */
export function autoGunsLine(
  moves: readonly { name: string; to: Held; bench?: true }[],
): string | null {
  return moves.length > 0 ? `${AUTO_BEST_GUN_NAME} · ${bestGunsLine(moves)}` : null;
}

/**
 * The debrief's Auto Best Gun part (ID-319): present once the node is researched, `on` as the
 * game holds it and `line` what it equipped after this win (null when nothing).
 */
const autoGunsOf = (
  game: GameState,
  line: string | null,
): { autoGuns: { on: boolean; line: string | null } } | Record<never, never> =>
  techOf(game).includes('auto-best-gun') ? { autoGuns: { on: autoBestGunOf(game), line } } : {};

/** The most moves `bestGunsLine` names (ID-188): a full camp's would fill a phone's toast. */
export const BEST_GUNS_SHOWN = 4;

/**
 * What "Best gun for everyone" did: each survivor's new gun, a bench survivor's marked
 * "(bench)" (ID-188), or that nobody changed. Past `BEST_GUNS_SHOWN` moves the rest are a
 * count, with how many of them are on the bench; the Roster shows each survivor's gun.
 */
export function bestGunsLine(moves: readonly { name: string; to: Held; bench?: true }[]): string {
  if (moves.length === 0) return BEST_GUNS_NONE;
  const line = (m: (typeof moves)[number]): string =>
    `${m.name}${m.bench ? ' (bench)' : ''} → ${heldName(m.to)}`;
  const shown = moves.slice(0, BEST_GUNS_SHOWN).map(line);
  const rest = moves.slice(BEST_GUNS_SHOWN);
  if (rest.length > 0) {
    const bench = rest.filter((m) => m.bench).length;
    shown.push(`${rest.length} more${bench > 0 ? ` (${bench} on the bench)` : ''}`);
  }
  return `Equipped: ${shown.join(' · ')}`;
}

/** Rounds of `bestGuns` as one (ID-154), and the moves marked by where each ends (ID-188): in `core/hordeonly.ts` since ID-319, which the win's run shares. */
export { joinMoves, markBench } from '../core/hordeonly.ts';

/**
 * In place of a win's cards when nobody levelled up in it (ID-134); it points at the Roster,
 * the only place left on this screen to equip the gun the win dropped.
 */
export const SQUAD_NO_LEVEL_UPS = 'No level-ups this horde. Change guns in the Roster.';

/** The offer line's answers (ID-200): a tick and a cross; each button's label says it in words. */
export const JOIN_YES = '✓';
export const JOIN_NO = '✕';

/**
 * The campaign's next goal (ID-217), for the start screen and a win's result: on Normal, the
 * next boss horde in `RADIO_HORDES` not yet beaten, its radio part and any card it unlocks, or
 * the finale. Past those (Endless) and on a higher mode, the next mode to unlock (ID-218):
 * "Next: hold Normal 50 · unlocks Nightmare". Worked out from the horde number, so a replay
 * names the goal ahead, never the horde replayed. Null once Hell is the only mode left to
 * play, or when the next mode is already open.
 */
export function nextGoalLine(game: ModeProgress): string | null {
  const mode = modeOf(game);
  const n = mode === 'normal' ? RADIO_HORDES.find((h) => h >= game.hordeNumber) : undefined;
  if (n === undefined) {
    const next = MODE_IDS.find((m) => modeBefore(m) === mode);
    if (next === undefined || modeUnlocked(game, next)) return null;
    return `Next: hold ${hordeName(mode, MODE_UNLOCK_HORDE)} · unlocks ${MODE_NAME[next]}`;
  }
  if (n === FINALE_HORDE) return `Next: ${hordeName(mode, n)} · call the evacuation`;
  const card = BOSS_UNLOCKS[n];
  const part = `radio part ${RADIO_HORDES.indexOf(n) + 1}/${RADIO_HORDES.length}`;
  return `Next: ${hordeName(mode, n)} boss · ${part}${card ? ` · ${unlockWords(card).line}` : ''}`;
}

/**
 * The horde-only screen before a horde (ID-066): who fights it, its start button, and the
 * horde picker (ID-098) with `picked` selected (the next new horde by default).
 */
export function squadStart(game: GameState, picked: number = localHorde(game)): ResultScreen {
  const squad = squadOf(game);
  const picker = hordePicker(game, picked, null, true);
  const now = picker.options.find((o) => o.horde === picker.value)!;
  const goal = goalChip(game);
  const next = nextGoalLine(game);
  const bench = benchLine(game);
  // Still asking after a reload on the result screen (ID-150): the offer waits here.
  const asking = joiningOf(game);
  return {
    title: now.start.title,
    lines: [
      `Squad ${squad.length}/${squadCap(game)}: ${squad
        .map((d) => `${d.name} (level ${levelOf(d.xp).level})`)
        .join(', ')}`,
      ...(bench ? [bench] : []),
      ...asking.map(askLine),
      // The clock path (ID-339) says how long to hold; a boss horde is the picker's test (`horrorAbility`),
      // the same horde core gives bosses (`bosses.some(!elite)`); the wave path how many waves.
      `${
        timedHordes()
          ? holdLine(horrorAbility(now.horde) !== null)
          : `${waveCount(effHorde(modeOf(game), now.horde))} waves. Hold the wall.`
      } ${SQUAD_LOSS_RULE}`,
      ...(goal?.note ? [goal.note] : []),
      ...(next ? [next] : []),
    ],
    button: now.button,
    squad: true,
    picker,
    skills: skillPicker(game.skillPick),
    kit: kitPicker(game),
    camp: noCamp(game),
    debrief: {
      kind: 'start',
      chips: now.start.chips,
      callout: null,
      // One line under the squad: the rule, and in Endless the horde to hold.
      note: goal?.note ? `${goal.note} ${SQUAD_LOSS_RULE}` : SQUAD_LOSS_RULE,
      ...(next ? { goal: next } : {}),
      drop: null,
      cards: squad.map((d) => plainCard(d)),
      empty: null,
      roster: { label: CHANGE_SQUAD, line: bench },
      ...autoGunsOf(game, null),
      ...(asking.length > 0 ? { join: true as const } : {}),
    },
  };
}

/** A loss's XP, as its chip and line say it (ID-098). */
export const lossXpText = (xp: number, timed = false): string =>
  xp > 0 ? `+${xp} XP each` : timed ? 'No XP: no stage held' : 'No XP: no wave cleared';

/** The finale's result title (ID-127): the ending screen before Endless. */
export const EVACUATION_TITLE = 'The evacuation is called';

/**
 * A boss unlock in words (ID-352): a card is "new card X"; Field Repairs is the skill Repair Crew
 * then gives, no card, so it says that. `line` for the next-goal line, `note` for the result's
 * details (with its leading space), `chip` for the result's chip.
 */
function unlockWords(unlock: ModeCard | ResearchCard): {
  line: string;
  note: string;
  chip: string;
} {
  if (unlock === 'field-repairs') {
    return {
      line: 'Repair Crew gains Field Repairs',
      note: ' Repair Crew now gives Field Repairs.',
      chip: 'Repair Crew: Field Repairs',
    };
  }
  const name = CARD_NAME[unlock];
  return {
    line: `new card ${name}`,
    note: ` New card unlocked: ${name}.`,
    chip: `New card: ${name}`,
  };
}

/**
 * What a boss horde's first clear says (ID-127, no word of the radio since ID-196): the card it
 * unlocked, or, for the finale, the ending and Endless after it.
 */
export function bossRewardNote(reward: NonNullable<ReturnType<typeof bossReward>>): string {
  if (reward.finale) {
    return 'You held the camp and the evacuation is called. Play on in Endless for a best horde.';
  }
  const unlock = reward.unlock ? unlockWords(reward.unlock).note : '';
  return `Boss horde beaten.${unlock}`;
}

/** The button that opens and closes a win's details (ID-186). */
export const DETAILS = 'Details';
/** The same button with them open (ID-186): its words say the state, not only its caret. */
export const HIDE_DETAILS = 'Hide details';

/**
 * The horde-only result screen (ID-066) for horde `s`, fought from `game`: a win's XP,
 * level-ups and any survivor asking to join (a boss horde's first clear also finds a radio
 * part and may unlock a card, and the finale's is the ending screen, ID-127); a replay's win
 * says so, and its rare newcomer (ID-170) asks to join the same way. A win's cards are only
 * who levelled up in it (ID-134); a loss keeps every card. A loss says where they got in, the
 * small XP it paid (ID-098) and that the horde comes again in full. The picker
 * (ID-098) starts on the next new horde after a first clear, else on the same horde; its
 * bands read the squad as `game` holds it, so the app redraws it once the win is saved.
 */
export function squadScreen(game: GameState, s: HordeState): ResultScreen {
  if (s.outcome === 'fighting') throw new RangeError('squadScreen: the horde is still on');
  const {
    gains,
    bench,
    joined,
    noJoin,
    rests,
    patched,
    next,
    drop,
    scrap,
    auto,
    autoGuns,
    theme: beaten,
  } = squadResult(game, s);
  // Auto Best Gun (ID-319): what it equipped after this win, so a re-equip never happens unseen.
  const gunsLine = autoGunsLine(autoGuns ?? []);
  const benchXp = benchXpText(bench);
  // "Auto" (ID-154): who it moved once the fight was over, so a pick never changes unseen.
  const moved = auto ? movesText(auto) : null;
  const autoNote = moved ? `Auto squad: ${moved}.` : null;
  const won = s.outcome === 'won';
  const horde = localOf(s);
  const name = hordeName(modeOf(s), horde);
  const replay = isReplay(game, horde);
  const first = won && !replay;
  // The picker as it stands once a first clear has moved on to the next horde.
  const after = first ? advance(game, s.mode ?? 'normal') : game;
  const picker = hordePicker(after, first ? localHorde(after) : horde, won ? null : horde);
  const goOn = picker.options.find((o) => o.horde === picker.value)!.button;
  // A bench survivor who swapped in (ID-148) gained XP too: the whole camp is looked up.
  const camp = campOf(game);
  const xpCards = (): SquadCard[] =>
    // Bench survivors only when they levelled up (ID-206): a big bench never crowds the panel.
    [...gains, ...bench.filter((g) => g.levels > 0)].flatMap((g): SquadCard[] => {
      const d = camp.find((r) => r.id === g.id);
      return d
        ? [{ id: g.id, name: g.name, level: g.level, art: avatarOf(d), levelUp: g.levels > 0 }]
        : [];
    });
  if (won) {
    // A win shows only who levelled up in it (ID-134): the rest change guns from the Roster.
    const ups = xpCards().filter((c) => c.levelUp);
    const reward = bossReward(game, horde);
    const ending = reward?.finale === true;
    const rewardNote = reward ? bossRewardNote(reward) : null;
    // Slots still open once any newcomer has taken one (ID-150), with someone fit on the
    // bench to fill them.
    const room = squadCap(next) - next.roster.length - joined.length;
    // Out on a World map patrol (ID-219): away, so neither fills a slot nor patches anyone up.
    const benchFit = room > 0 && next.reserve.some((d) => isFit(d) && !onMapPatrol(next, d.id));
    const rested = restNote(rests, benchFit, paramedicPoints(atCamp(game)) > 0);
    const patch = patchNote(patched);
    // Each sentence waits in the details (ID-186); its chip says it short and opens them.
    const size = game.roster.length + game.reserve.length;
    // Each sentence waits in the details (ID-186), why nobody asked to join among them
    // (ID-196); its chip says it short and opens them.
    const notes = [
      rewardNote,
      patch,
      rested,
      autoNote,
      noJoin ? noJoinText(noJoin, size, s.tech) : null,
    ].filter((t) => t !== null);
    const xpChip = xpChipText(gains);
    // The goal ahead once this win has counted (ID-217); none on the ending.
    const goalLine = ending ? null : nextGoalLine(after);
    // The horde the game has pending after this win (ID-238), whatever the picker preselects.
    const warn = ending ? null : themeWarning(next);
    return {
      title: ending
        ? EVACUATION_TITLE
        : replay
          ? `${name} - You hold the line (replay)`
          : `${name} - You hold the line`,
      lines: [
        clearedLine(s),
        ...gains.map(squadXpLine),
        ...(benchXp ? [benchXp] : []),
        ...(drop ? squadDropLines(game, drop) : []),
        scrapLine(scrap),
        ...(rewardNote ? [rewardNote] : []),
        ...(rested ? [rested] : []),
        ...(autoNote ? [autoNote] : []),
        ...(gunsLine ? [gunsLine] : []),
        ...(goalLine ? [goalLine] : []),
      ],
      button: ending ? 'Continue' : goOn,
      squad: true,
      picker,
      skills: skillPicker(game.skillPick),
      kit: kitPicker(game),
      camp: noCamp(game),
      debrief: {
        kind: 'won',
        chips: [
          // The ending names the horde its title doesn't (ID-127).
          ...(ending ? [{ text: `${name} held`, tone: 'ok' as const }] : []),
          { text: s.timed ? heldChip(s) : `${s.waveCount}/${s.waveCount} waves`, tone: 'ok' },
          // A theme's first clear and its gun (ID-238), always in the header, with the theme's icon.
          ...(beaten
            ? [
                {
                  text: themeBeatenText(beaten.id, 'gun'),
                  tone: 'ok' as const,
                  event: true as const,
                  icon: THEMES[beaten.id].kind,
                },
              ]
            : []),
          { text: scrapChip(scrap), tone: 'ok', title: scrapLine(scrap) },
          ...(xpChip ? [{ text: xpChip, tone: 'ok' as const }] : []),
          ...(benchXp ? [{ text: benchXp, tone: 'ok' as const }] : []),
          // Good news on a win (ID-196): green, not the boss chip's red.
          ...bossFates(s).map((f) => ({
            text: `${f.name} dead`,
            tone: 'ok' as const,
            event: true as const,
          })),
          // A boss's first clear (ID-127): the card it unlocked; its sentence is in the details.
          ...(reward?.unlock
            ? [
                {
                  text: unlockWords(reward.unlock).chip,
                  tone: 'warn' as const,
                  details: true as const,
                },
              ]
            : []),
          ...(patch
            ? [
                {
                  text: `${patched.length} patched up`,
                  tone: 'ok' as const,
                  details: true as const,
                },
              ]
            : []),
          ...(rested
            ? [{ text: `${rests.length} resting`, tone: 'warn' as const, details: true as const }]
            : []),
          ...(auto && moved
            ? [{ text: autoChipText(auto), tone: 'ok' as const, details: true as const }]
            : []),
          ...(noJoin
            ? [{ text: campChipText(noJoin, size), tone: 'ok' as const, details: true as const }]
            : []),
        ],
        callout: null,
        note: null,
        ...(goalLine ? { goal: goalLine } : {}),
        ...(warn ? { warn } : {}),
        notes,
        drop: drop ? dropTile(game, drop) : null,
        cards: ups,
        empty: ups.length > 0 ? null : SQUAD_NO_LEVEL_UPS,
        ...autoGunsOf(game, gunsLine),
        // The offer line (ID-150, ID-170, ID-182), on every win: newcomers ask there
        // (`showJoin`); with nobody, the details say why.
        join: true,
      },
    };
  }
  const inner = [...s.breaches].sort((a, b) => b.column - a.column).at(-1);
  const where = inner
    ? s.timed
      ? `They got in ${gotInAt(s, inner)}`
      : `They got in during wave ${inner.wave} of ${s.waveCount}`
    : 'They got in';
  const bossLost = lostBossLines(s);
  const xp = gains[0]?.xp ?? 0;
  // The horde that was lost is what Retry offers (ID-238), so it is the one warned about.
  const lostWarn = themeWarning(game, { local: horde, mode: s.mode ?? 'normal' });
  // One line (ID-196), so the panel's body shows it whole under two rows of squad.
  const again = `Retry ${name}, or farm an easier horde: the squad and the wall are back at full strength`;
  return {
    title: `${name} - Camp has fallen`,
    lines: [
      `${where} · nobody left standing`,
      ...bossLost,
      lossXpText(xp, s.timed !== undefined),
      ...(xp > 0 ? gains.map(squadXpLine) : []),
      ...(xp > 0 && benchXp ? [benchXp] : []),
      SQUAD_NO_DROP,
      again,
      ...(autoNote ? [autoNote] : []),
    ],
    button: goOn,
    squad: true,
    picker,
    skills: skillPicker(game.skillPick),
    kit: kitPicker(game),
    camp: noCamp(game),
    debrief: {
      kind: 'lost',
      chips: [
        // The clock path (ID-339): how long it held, before what that paid.
        ...(s.timed ? [{ text: heldChip(s), tone: 'warn' as const }] : []),
        { text: lossXpText(xp, s.timed !== undefined), tone: 'warn' },
        ...(benchXp ? [{ text: benchXp, tone: 'warn' as const }] : []),
        { text: SQUAD_NO_DROP, tone: 'warn' },
      ],
      callout: {
        head: `${where} · nobody left standing`,
        // One line per boss (pre-line in page.css).
        sub: bossLost.length > 0 ? bossLost.join('\n') : null,
      },
      note: autoNote ? `${again}. ${autoNote}` : again,
      ...(lostWarn ? { warn: lostWarn } : {}),
      drop: null,
      cards: xp > 0 ? xpCards() : squadOf(game).map((d) => plainCard(d)),
      empty: null,
      ...autoGunsOf(game, null),
    },
  };
}
