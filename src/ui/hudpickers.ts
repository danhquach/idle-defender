// The pickers: skill, ammo kit and horde pickers, with the skill help, theme and trait chips and the power meter.
import { techOf } from '../core/techtree.ts';
import { bombCount, gunshipStay, skillCooldown } from '../core/hordelookup.ts';
import {
  SQUAD_CAP,
  SQUAD_SKILLS,
  ENEMY_TRAITS,
  THEME,
  THEMES,
  type EnemyKind,
  type GunClass,
  type ThemeId,
  type HigherMode,
  type SkillId,
} from '../core/data.ts';
import { type GameState } from '../core/game.ts';
import {
  kitCards,
  kitOf,
  skillChoices,
  squadCap,
  squadOf,
  squadSize,
  squadSpec,
  survivorPower,
} from '../core/hordeonly.ts';
import {
  beatenIn,
  effHorde,
  localHorde,
  MODE_IDS,
  modeOf,
  modeUnlocked,
  type Mode,
  type ModeProgress,
} from '../core/modes.ts';
import {
  hordeName,
  unlockHint,
  unlockShort,
  ACTIVE_SKILL_NAME,
  THEME_NAME,
  THEME_TIP,
  MODE_NAME,
  traitName,
  KIT_LABEL,
  KIT_RULE,
  kitEffect,
  kitName,
} from './text/index.ts';
import {
  hordeKindHp,
  injuryBand,
  powerBand,
  recommendedPower,
  squadPower,
  type PowerBand,
} from '../core/squadpower.ts';
import { themeIn, themeOf, themeSequence } from '../core/themes.ts';
import { classOf, fitContext, fitOfSquad, type FitBand } from '../core/traits.ts';
import { horrorAbility } from '../core/waves.ts';
import { clockChip } from './hudclock.ts';
import { classChip } from './classicon.ts';
import { fitText, traitText } from './statlines.ts';
import { CARD_ICON } from './sprites.ts';
import {
  type SkillPick,
  type KitPick,
  type KitSlotPick,
  type KitChoice,
  SKILL_KEYS,
  type PowerLine,
  thousands,
  type ThemeChoice,
  type ModeChoice,
  el,
  type TraitChip,
  ENEMY_NAME,
  type HordePicker,
  goalChip,
  type HordeChoice,
  retryLabel,
} from './hudbase.ts';

/**
 * What each skill does, for the pick before a horde (ID-100), with the numbers as researched (ID-291): the
 * Airstrike's bombs, Gunship Run's stay (the time it fires, not the visit: the fly-in and out are extra).
 */
const skillBlurb = (game: Pick<GameState, 'tech'>, skill: SkillId): string =>
  skill === 'airstrike'
    ? `Bombs an area you pick, ${bombCount(game)} bombs`
    : `Helicopter fires ${gunshipStay(game)} s at the worst enemy or the thickest group`;

/**
 * The skill pick before a horde (ID-100, ID-291): the skills the game has open (`skillChoices`: the Airstrike,
 * and Gunship Run once its node is researched), each with its cooldown as researched.
 */
export function skillPicker(game: Pick<GameState, 'skillPick' | 'tech'>): SkillPick {
  const pick = game.skillPick;
  const choices = skillChoices(game);
  const full = pick.length >= SQUAD_SKILLS.max;
  // With one skill to pick (the Airstrike alone, ID-139) it is always alone: no "up to 2" or "alone".
  const only = choices.length === 1 ? ACTIVE_SKILL_NAME[choices[0]!] : null;
  return {
    options: choices.map((skill) => {
      const picked = pick.includes(skill);
      return {
        skill,
        name: ACTIVE_SKILL_NAME[skill],
        picked,
        full: full && !picked,
        detail: skillBlurb(game, skill),
        cooldown: `${Number(skillCooldown(game, skill).toFixed(2))}s cooldown`,
      };
    }),
    note:
      pick.length === 0
        ? only
          ? 'No skill picked'
          : `Pick up to ${SQUAD_SKILLS.max}`
        : only
          ? ''
          : `${pick.length} of ${SQUAD_SKILLS.max} picked`,
  };
}

/** The starting pick as the squad screen shows it; none while nothing is unlocked. */
export function kitPicker(game: Pick<GameState, 'tech' | 'kit'>): KitPick | undefined {
  const tech = techOf(game);
  const kit = kitOf(game);
  const slots = (['ammo', 'throwable'] as const).flatMap((slot): KitSlotPick[] => {
    const options = kitCards(game, slot).map((card): KitChoice => ({
      card,
      name: kitName(tech, card),
      detail: kitEffect(tech, card),
      icon: CARD_ICON[card],
      picked: kit[slot] === card,
    }));
    if (options.length === 0) return [];
    return [
      { slot, label: KIT_LABEL[slot], picked: options.find((o) => o.picked) ?? null, options },
    ];
  });
  return slots.length > 0 ? { slots, rule: KIT_RULE } : undefined;
}

/** The skills as the help texts tell them (ID-193): how many may be picked and their keys. */
export interface SkillHelp {
  /** "Pick the Airstrike before each horde…", or "Pick up to 2…" with more than one skill. */
  line: string;
  /** The keys in play, one per skill that can be picked: ["Q"] while there is one skill. */
  keys: readonly string[];
  /** "Key: Q.", or "Keys: Q W." */
  keyHint: string;
  /** There is one skill, so the texts say "skill", not "skills". */
  one: boolean;
}

export function skillHelp(
  ids: readonly SkillId[] = ['airstrike'],
  max: number = SQUAD_SKILLS.max,
): SkillHelp {
  const keys = SKILL_KEYS.slice(0, Math.min(max, ids.length));
  const one = ids.length === 1;
  const line = one
    ? `Pick the ${ACTIVE_SKILL_NAME[ids[0]!]} before each horde, then tap or click it when it is ready.`
    : keys.length === 1
      ? 'Pick 1 skill before each horde, then tap or click it when it is ready.'
      : `Pick up to ${keys.length} before each horde, then tap or click them when they are ready.`;
  const keyHint = `${keys.length === 1 ? 'Key' : 'Keys'}: ${keys.join(' ')}.`;
  return { line, keys, keyHint, one };
}

/**
 * A beaten horde's button (ID-098): "Replay Normal 5". The picker's buttons name no boss:
 * the select beside them says "Boss", and the start screen's pill "Boss horde".
 */
export const replayLabel = (mode: Mode, hordeNumber: number): string =>
  `Replay ${hordeName(mode, hordeNumber)}`;

/** The meter's end, as a share of Recommended Power (ID-098): the tick sits at 1 / this. */
export const POWER_METER_END = 1.2;

/**
 * `size` is the squad Recommended Power is for (`squadSize`): above `SQUAD_CAP` it asks more
 * (ID-224), so the text names it then (ID-226); 6 or fewer reads as before.
 */
export function powerLine(power: number, rec: number, size: number = SQUAD_CAP): PowerLine {
  const forSize = size > SQUAD_CAP ? ` for ${size}` : '';
  return {
    power,
    rec,
    band: powerBand(power, rec),
    text: `Power ${thousands(power)} · rec ${thousands(rec)}${forSize}`,
    fill: rec > 0 ? Math.min(1, power / (POWER_METER_END * rec)) : 1,
    tick: 1 / POWER_METER_END,
  };
}

/** A horde option's text for the phone shell's narrow select (ID-278). */
export const phoneLabel = (label: string): string =>
  label.replace(' (new)', '').replace('best to farm', 'farm');

/** The theme `id` as the picker shows it. */
const themeChoice = (id: ThemeId): ThemeChoice => ({
  id,
  name: THEME_NAME[id],
  tip: THEME_TIP[id],
  kind: THEMES[id].kind,
});

/**
 * The warning a result screen gives before a themed horde (ID-238): the game's pending horde
 * (the next new one, or the same one again after a loss) when it is themed, else null.
 */
export function themeWarning(
  game: Pick<GameState, 'themes' | 'mode' | 'modes' | 'hordeNumber'>,
  /** After a loss: the horde lost (what Retry offers) and its mode, "Hell 25 again". */
  lost?: { local: number; mode: Mode },
): string | null {
  const local = lost?.local ?? localHorde(game);
  const id = lost ? themeOf(game, local, lost.mode) : themeOf(game, local);
  return id
    ? `${hordeName(lost?.mode ?? modeOf(game), local)} ${lost ? 'again' : 'next'}: ${THEME_NAME[id]} — a themed horde`
    : null;
}

/** The result chip for a theme's first clear (ID-238): "Iron Wall beaten · reward gun" or "· +10 Genes". */
export const themeBeatenText = (id: ThemeId, reward: 'gun' | 'genes'): string =>
  `${THEME_NAME[id]} beaten · ${reward === 'gun' ? 'reward gun' : `+${THEME.genes} Genes`}`;

/**
 * The mode switch (ID-218): Normal, Nightmare and Hell once Nightmare is unlocked, each
 * locked one with what unlocks it; null before that.
 */
export function modeChoices(game: ModeProgress): ModeChoice[] | null {
  if (!modeUnlocked(game, 'nightmare')) return null;
  return MODE_IDS.map((mode) => {
    const open = modeUnlocked(game, mode);
    const best = beatenIn(game, mode);
    return {
      mode,
      label: MODE_NAME[mode],
      open,
      current: mode === modeOf(game),
      title: open ? `${MODE_NAME[mode]} · best ${best}` : unlockHint(mode),
      hint: open ? null : unlockHint(mode),
      short: open ? null : unlockShort(mode),
    };
  });
}

/**
 * Hordes the picker lists (ID-098): the next new one and the highest beaten below it. A
 * replay far down pays half the XP and weaker guns, and a save's horde can be very high,
 * so the list stays short.
 */
export const PICKER_HORDES = 50;

/** The Fit pill's band words and the power tones they borrow (ID-237). */
export const FIT_TONE: Readonly<Record<FitBand, PowerBand>> = {
  good: 'ok',
  fair: 'close',
  poor: 'short',
};

/** "Resists [chip]": one unbreakable span, so a narrow line breaks only between the halves. */
function half(label: string, cls: GunClass): HTMLElement {
  const span = el('span', 'hud-trait-half');
  span.append(label, classChip(cls));
  return span;
}

/** One kind's trait chip (ID-237): its name, the trait as text, then the two classes with their icons. */
export function traitItem(c: TraitChip): HTMLElement {
  const li = el('li', 'hud-trait');
  li.dataset.kind = c.kind;
  li.append(
    el('b', 'hud-trait-kind', c.name),
    ' ',
    el('span', 'hud-trait-name', c.trait),
    ' · ',
    half('Resists ', c.resists),
    ' ',
    half('· Weak to ', c.weak),
  );
  return li;
}

/** A chip for each kind with a trait among a horde's HP by kind (`hordeKindHp`), in kind order (ID-237). */
function traitChips(hp: readonly (readonly [EnemyKind, number])[]): TraitChip[] {
  return hp.flatMap(([kind]) => {
    const t = ENEMY_TRAITS[kind];
    return t
      ? [
          {
            kind,
            name: ENEMY_NAME[kind],
            trait: traitName(kind),
            text: traitText(kind)!,
            resists: t.resists,
            weak: t.weak,
          },
        ]
      : [];
  });
}

/**
 * The picker for `game`, `picked` selected (the next new horde when it isn't listed): the
 * next new horde first, labelled new, then the beaten ones, highest first, `PICKER_HORDES`
 * in all. `retry` is the horde just lost, whose button says "Retry". Advice only: every
 * listed horde is pickable.
 */
export function hordePicker(
  game: Pick<GameState, 'roster' | 'hordeNumber' | 'mode' | 'modes' | 'slots' | 'themes'>,
  picked: number = localHorde(game),
  retry: number | null = null,
  retitle = false,
): HordePicker {
  const squad = squadPower(game);
  // The squad as the fit sees it, worked out once for every horde listed (ID-237).
  const members = squadOf(game).map((d) => ({
    power: survivorPower(d),
    cls: classOf(squadSpec(d).loadout.primary),
  }));
  const goal = goalChip(game);
  const options: HordeChoice[] = [];
  // The hordes are the mode's own (ID-218); the power and waves are those of their strength.
  const mode = modeOf(game);
  const top = localHorde(game);
  const size = squadSize(game);
  const rec = (n: number): number => recommendedPower(effHorde(mode, n), mode, size);
  const lowest = Math.max(1, top - PICKER_HORDES + 1);
  // The themes (ID-238) of every horde listed, from one walk of the mode's picks.
  const themes = themeSequence(game.themes?.seed ?? 0, mode, top);
  // The best place to farm (ID-098): the highest beaten horde the squad already holds.
  let farm: number | null = null;
  if (powerBand(squad, rec(top)) !== 'ok') {
    for (let n = top - 1; n >= lowest; n--) {
      if (powerBand(squad, rec(n)) === 'ok') {
        farm = n;
        break;
      }
    }
  }
  for (let n = top; n >= lowest; n--) {
    const isNew = n === top;
    const power = powerLine(squad, rec(n), size);
    const boss = horrorAbility(n) !== null;
    // The traits and the fit (ID-237), in a higher mode only: Normal's picker is as it was.
    // One HP split a horde, shared by its chips and its fit.
    const theme = themeIn(themes, n);
    const kindHp = mode === 'normal' ? null : hordeKindHp(effHorde(mode, n), mode, size, theme);
    const fit = kindHp && fitOfSquad(fitContext(mode as HigherMode, kindHp), members);
    options.push({
      ...(kindHp ? { traits: traitChips(kindHp) } : {}),
      ...(fit ? { fit: { band: fit.band, text: fitText(fit) } } : {}),
      ...(theme ? { theme: themeChoice(theme) } : {}),
      horde: n,
      isNew,
      // Short, so the select never cuts it (ID-196): the pick's readiness is the line
      // under it (`power`), said once.
      label: [
        `${hordeName(mode, n)}${isNew ? ' (new)' : ''}`,
        ...(boss ? ['Boss'] : []),
        ...(theme ? [THEME_NAME[theme]] : []),
        ...(n === farm ? ['best to farm'] : []),
      ].join(' · '),
      button:
        n === retry
          ? retryLabel(mode, n)
          : isNew
            ? `Start ${hordeName(mode, n)}`
            : replayLabel(mode, n),
      power,
      injury: injuryBand(squad, power.rec),
      hint:
        power.band === 'ok'
          ? null
          : farm !== null
            ? `Try ${hordeName(mode, farm)} to farm`
            : 'No beaten horde is at your power yet',
      start: {
        // The chips say "Boss horde" and "Replay", once.
        title: hordeName(mode, n),
        // Endless (ID-127) leads, whichever horde is picked.
        chips: [
          ...(goal ? [goal.chip] : []),
          ...(boss ? [{ text: 'Boss horde', tone: 'boss' as const }] : []),
          ...(theme ? [{ text: THEME_NAME[theme], tone: 'boss' as const }] : []),
          ...(isNew ? [] : [{ text: 'Replay', tone: 'ok' as const }]),
          {
            // `boss` is `horrorAbility(n)`: the horde core gives bosses (`bosses.some(!elite)`) and the 90 s clock.
            text: clockChip(boss),
            tone: 'ok' as const,
          },
          { text: `Squad ${squadOf(game).length}/${squadCap(game)}`, tone: 'ok' as const },
        ],
      },
    });
  }
  const open = Number.isInteger(picked) && picked >= lowest && picked <= top;
  const modes = modeChoices(game);
  return { options, value: open ? picked : top, farm, retitle, ...(modes ? { modes } : {}) };
}
