// The fight's status bar and buttons: status and squad text, the XP bar, the shop and skill buttons, the repairs button,
// the scrap chip and the World map globe button.
import {
  BANK_CAP,
  CARD,
  FALL_WARNING,
  SHOP,
  SHOP_ITEMS,
  SKILL_IDS,
  SKILLS,
  type ShopItem,
  type SkillId,
} from '../core/data.ts';
import { bossHorde } from '../core/hordeboss.ts';
import { repairsLeft, skillCooldown } from '../core/hordelookup.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { type NoJoin } from '../core/hordeonly.ts';
import { localOf, modeOf } from '../core/modes.ts';
import { buffLeft, isBuff, shopLock } from '../core/shop.ts';
import { repairsLock, repairsState, skillLeft, skillLock } from '../core/skills.ts';
import type { Refusal } from '../core/refusal.ts';
import { lockText, hordeName, PERK_NAME, SHOP_NAME, ACTIVE_SKILL_NAME } from './text/index.ts';
import { xpToNext } from '../core/waves.ts';
import { clockLine, picksDone } from './hudclock.ts';
import type { ButtonVariant } from './kit.ts';
import {
  SKILL_KEYS,
  AUTO_KEY,
  GUNSHIP_AUTO_KEY,
  el,
  CAMP_KEYS,
  campKeyCap,
  thousands,
  type ResultScreen,
} from './hudbase.ts';

/** A level as a whole number, rounded down but never to 0 while any is left. */
export const wholeLeft = (n: number): number => (n > 0 ? Math.max(1, Math.floor(n)) : 0);

/** The battery bank as "Bank 420/1,000" (design §7); `cap` grows with research (ID-035). */
export const bankText = (charge: number, cap: number = BANK_CAP): string =>
  `Bank ${wholeLeft(charge).toLocaleString('en-US')}/${cap.toLocaleString('en-US')}`;

export function statusText(s: HordeState): string {
  return [
    bossHorde(s) ? `Horde ${localOf(s)} (boss)` : `Horde ${localOf(s)}`,
    // A timed horde (ID-343) has no waves: the clock and the field count, as the corner's line does.
    s.timed ? clockLine(s, false) : `Wave ${s.wave}/${s.waveCount}`,
    `Lv ${s.level} (${s.xp}/${xpToNext(s.level)})`,
    bankText(s.energy, s.bankCap),
    // Scavenger's Eye pays fractions of cash; only whole ones are shown.
    `Cash ${Math.floor(s.cash)}`,
    ...(s.perks.length ? [`Perks: ${s.perks.map((p) => PERK_NAME[p]).join(', ')}`] : []),
  ].join(' · ');
}

/**
 * The horde-only corner's tooltip (ID-066): "Normal 3 · Swaps left 1", the mode naming the
 * horde (ID-267). Wave progress and
 * the enemies left are on the wave line only (ID-167): a tooltip keeps the text it opened
 * with, so a count here went stale beside the live one as a wave ended or began.
 */
export function squadStatus(s: HordeState): string {
  const swaps = swapsText(s);
  const name = hordeName(modeOf(s), localOf(s));
  return [bossHorde(s) ? `${name} (boss)` : name, ...(swaps ? [swaps] : [])].join(' · ');
}

/**
 * The mid-fight swaps counter (ID-148): "Swaps left 2", the swaps still to come (no more
 * than the bench has left). Null in a fight that started with nobody on the bench.
 */
export function swapsText(s: Pick<HordeState, 'subs' | 'swaps' | 'swapsLeft'>): string | null {
  const n = swapsLeftCount(s);
  return n === null ? null : `Swaps left ${n}`;
}

/** The number in "Swaps left N" (ID-148), null where the counter is hidden: the HUD chip shows it alone. */
export function swapsLeftCount(s: Pick<HordeState, 'subs' | 'swaps' | 'swapsLeft'>): number | null {
  if (!s.subs || !s.swaps || s.swapsLeft === undefined) return null;
  if (s.subs.length + s.swaps.length === 0) return null;
  return Math.min(s.swapsLeft, s.subs.length);
}
/** The swaps counter's tooltip (ID-148). */
export const SWAPS_TIP = 'Bench survivors who can still take over from a badly hurt one this fight';

/**
 * How long "X takes over from Y" shows after a mid-fight swap (ID-148): `fight` s of fight
 * time (held while paused) and at least `realMs` of real time, so it reads at 5× too. The
 * real-time hold restarts whenever the text changes, a joined swap dropping out included.
 */
export const SWAP_NOTE = { fight: 3, realMs: 2000 } as const;

/**
 * The mid-fight swaps' note (ID-148): each swap in the last `SWAP_NOTE.fight` s, in order
 * ("Lena takes over from Eli · Owen takes over from Nora"), so a quick second swap never
 * hides the first; null for none.
 */
export function swapNote(s: Pick<HordeState, 'swaps' | 'time' | 'outcome'>): string | null {
  if (s.outcome !== 'fighting') return null;
  const recent = (s.swaps ?? []).filter((x) => s.time - x.at < SWAP_NOTE.fight);
  if (recent.length === 0) return null;
  return recent.map((x) => `${x.inName} takes over from ${x.outName}`).join(' · ');
}

/**
 * The fight XP bar (ID-066): the fight's level (not a survivor's), and XP into it out of
 * what the next one costs: "Fight Lv 2 · 7/14 XP".
 */
export function xpBar(s: Pick<HordeState, 'level' | 'xp' | 'timed'>): {
  label: string;
  /** The corner panel's short form (ID-098): "Lv 5 · 62/100". */
  text: string;
  value: number;
  max: number;
  /** A timed fight that has had every pick it offers (ID-339): no bar, so none shows full and never opens. */
  done?: true;
} {
  const max = xpToNext(s.level);
  if (picksDone(s)) {
    return {
      label: `Fight Lv ${s.level} · all picks taken`,
      text: `Lv ${s.level} · picks done`,
      value: 0,
      max,
      done: true,
    };
  }
  return {
    label: `Fight Lv ${s.level} · ${s.xp}/${max} XP`,
    text: `Lv ${s.level} · ${s.xp}/${max}`,
    value: Math.min(s.xp, max),
    max,
  };
}

/**
 * A shop or skill button's look (ID-056). Locked is kept for a gate opened outside the
 * fight (a skill not yet researched), so it holds all fight; want of cash alone (the lock
 * run again with unlimited cash passes) is unaffordable; a passing refusal (cooling down,
 * already running, a pick open, nothing to patch or fix) leaves the plain button,
 * disabled, so no button changes shape mid-fight.
 */
const variantOf = (
  lock: Refusal | null,
  withCash: () => Refusal | null,
  gated = false,
): ButtonVariant =>
  gated ? 'locked' : lock !== null && withCash() === null ? 'unaffordable' : 'secondary';

/** A locked HUD button's visible note; the full reason stays its tooltip. */
export const LOCKED_NOTE = 'Needs research';

/** A shop or skill button: its label, its cost ('' while it shows seconds left) and look. */
export type HudButton = {
  label: string;
  cost: string;
  variant: ButtonVariant;
  disabled: boolean;
  reason: string;
};

/** The shop row: a button per item, each a dry run of `buy` (a running buff shows its seconds left). */
export function shopButtons(s: HordeState): (HudButton & { item: ShopItem })[] {
  return SHOP_ITEMS.map((item) => {
    const lock = shopLock(s, item);
    const left = isBuff(item) ? buffLeft(s, item) : 0;
    return {
      item,
      label: left > 0 ? `${SHOP_NAME[item]} ${Math.ceil(left)}s` : SHOP_NAME[item],
      cost: left > 0 ? '' : String(SHOP[item].cost),
      variant: variantOf(lock, () => shopLock({ ...s, cash: Infinity }, item)),
      disabled: lock !== null,
      reason: lockText(lock) ?? '',
    };
  });
}

/**
 * A card or replacement offer holds the skills mid-fight (ID-159): an armed skill stays
 * armed for after the pick rather than being put away.
 */
export function offerHolds(s: Pick<HordeState, 'outcome' | 'offer' | 'replace'>): boolean {
  return s.outcome === 'fighting' && (s.offer !== null || s.replace !== null);
}

/** The share of a cooldown still to run, from 1 (just used) to 0 (ready), clamped. */
export function coolFrac(left: number, cooldown: number): number {
  return cooldown > 0 ? Math.min(1, Math.max(0, left / cooldown)) : 0;
}

/**
 * The skill buttons: each a dry run of `useSkill` before aiming (one cooling down shows
 * its seconds left); the armed one is pressed until it is used or put away.
 */
export function skillButtons(
  s: HordeState,
  armed: SkillId | null,
): (HudButton & {
  skill: SkillId;
  armed: boolean;
  hidden: boolean;
  key: string | null;
  /** Counting down its cooldown. */
  cooling: boolean;
  /** Cooldown still to run, 1 just used down to 0 ready: the phone's sweep (ID-275). */
  coolFrac: number;
})[] {
  return SKILL_IDS.map((skill) => {
    const lock = skillLock(s, skill);
    const left = skillLeft(s, skill);
    const { cost } = SKILLS[skill];
    // Readiness (ID-291) shortens it: the sweep runs over the researched number.
    const cooldown = skillCooldown(s, skill);
    const autoKey = skill === 'gunship' ? GUNSHIP_AUTO_KEY : AUTO_KEY;
    const aims = SKILLS[skill].aim === 'area';
    const name = ACTIVE_SKILL_NAME[skill];
    // The horde-only build (ID-100): only the picked skills show, free, each with its key.
    const free = s.freeSkills !== undefined;
    const slot = skillSlots(s).indexOf(skill);
    const key = free ? (SKILL_KEYS[slot] ?? null) : null;
    // A lone pick's ×2 (`skillPower`) works in the background, unlabelled (ID-174, PM).
    return {
      skill,
      label: left > 0 ? `${name} ${Math.ceil(left)}s` : name,
      cost: left > 0 || free ? '' : String(cost),
      variant: variantOf(
        lock,
        () => skillLock({ ...s, cash: Infinity }, skill),
        !s.skills.includes(skill),
      ),
      disabled: lock !== null,
      // How to aim and how to turn Auto on (ID-232): the tap, the hold and the E key.
      // The full game has no skill key: a click aims, a hold or E sets Auto.
      reason:
        lockText(lock) ??
        (aims
          ? key
            ? `${key}: aim · Hold ${key} or press ${autoKey}: Auto`
            : `Click: aim · Hold or press ${autoKey}: Auto`
          : key
            ? `${key}: call · Hold ${key} or press ${autoKey}: Auto`
            : `Click: call · Hold or press ${autoKey}: Auto`),
      // Still pressed while a card offer holds the skills: the pick leaves it armed (ID-159).
      armed: skill === armed && (lock === null || offerHolds(s)),
      hidden: free && slot < 0,
      key,
      cooling: left > 0,
      coolFrac: coolFrac(left, cooldown),
    };
  });
}

/** The Field Repairs button's key (ID-231), in both builds: clear of the skill, speed, card and Auto keys. */
export const REPAIRS_KEY = 'F';

/**
 * Field Repairs' button (ID-231), a dry run of `useRepairs`: hidden until a Repair Crew pick leaves a charge,
 * "Field Repairs 5s" while its fire-rate cost runs, "Field Repairs · used" once spent, and a
 * full wall or a held-over horde shows disabled with the reason. Never armed or aimed.
 */
export function repairsButton(
  s: HordeState,
): HudButton & { hidden: boolean; spent: boolean; running: boolean } {
  const state = repairsState(s);
  const lock = repairsLock(s);
  const left = repairsLeft(s);
  const spent = state === 'spent';
  const reason = `Repair every wall segment to full, −${Math.round((1 - CARD.repairCrew.fireRate) * 100)}% fire rate for ${CARD.repairCrew.seconds} s (key ${REPAIRS_KEY})`;
  return {
    label:
      left > 0
        ? `Field Repairs ${Math.ceil(left)}s`
        : spent
          ? 'Field Repairs · used'
          : 'Field Repairs',
    cost: '',
    variant: 'secondary',
    disabled: lock !== null,
    reason: lockText(lock) ?? reason,
    hidden: state === 'none',
    spent,
    // Its fire-rate cost is running (ID-137): the phone's icon pulses (ID-275).
    running: left > 0,
  };
}

/** The fight's skills as their buttons stand, left to right (ID-100): `SKILL_KEYS` follow it. */
export const skillSlots = (s: Pick<HordeState, 'skills'>): SkillId[] =>
  SKILL_IDS.filter((k) => s.skills.includes(k));

/**
 * The World map button in the top bar (ID-219), left of Roster: a globe; the app opens the
 * World map tab from it and keeps it live with `setMapButton`.
 */
export function createMapButton(root: HTMLElement): HTMLButtonElement {
  const b = el('button', 'map-button');
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  setMapButton(b, { label: 'World map', out: 0, ready: false });
  root.append(b);
  return b;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A line-drawn globe (outline, meridian, equator and two parallels), in the text colour. */
function globe(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'map-globe');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shapes: [string, Record<string, string>][] = [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['ellipse', { cx: '12', cy: '12', rx: '4', ry: '9' }],
    ['path', { d: 'M3 12h18M4.6 7.5h14.8M4.6 16.5h14.8' }],
  ];
  for (const [tag, attrs] of shapes) {
    const shape = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
    svg.append(shape);
  }
  return svg;
}

/**
 * Sets the World map button to `map`: a globe, with a badge for the patrols out or "!" when
 * a report is ready; its name (and hover title) says the same. Leaves it alone when nothing
 * changed.
 */
export function setMapButton(
  b: HTMLElement,
  map: { label: string; out: number; ready: boolean },
): void {
  const name = map.ready ? `${map.label}, report ready` : map.label;
  if (b.getAttribute('aria-label') === name) return;
  b.setAttribute('aria-label', name);
  // Set on the first draw too (no aria-label yet), so the key (ID-322) is always named.
  b.title = `${name} (${CAMP_KEYS.map})`;
  b.setAttribute('aria-keyshortcuts', CAMP_KEYS.map);
  b.dataset.ready = String(map.ready);
  const doc = b.ownerDocument;
  const parts: Node[] = [globe(doc)];
  if (map.ready || map.out > 0) {
    const badge = doc.createElement('span');
    badge.className = map.ready ? 'map-badge map-badge-ready' : 'map-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = map.ready ? '!' : String(map.out);
    parts.push(badge);
  }
  parts.push(campKeyCap(doc, CAMP_KEYS.map));
  b.replaceChildren(...parts);
}

/** "+35 Scrap": what a win paid, short, for the result screen's chip (ID-179). */
export const scrapChipText = (scrap: { total: number }): string =>
  `+${thousands(scrap.total)} Scrap`;

/**
 * The chip's text (ID-313): the win's own figure, then Scrap Haul's and a Scrap Find hit's parts
 * when they were paid: "+300 Scrap · Haul +48 · Scrap Find +80"; "+35 Scrap" with neither.
 */
export const scrapChip = (scrap: { total: number; haul?: number; find?: number }): string => {
  const haul = scrap.haul ?? 0;
  const find = scrap.find ?? 0;
  return (
    scrapChipText({ total: scrap.total - haul - find }) +
    (haul > 0 ? ` · Haul +${thousands(haul)}` : '') +
    (find > 0 ? ` · Scrap Find +${thousands(find)}` : '')
  );
};

/**
 * "+35 Scrap (20 from salvage) · now 655": what a win paid and the balance after it, for the
 * result line (ID-179). With Scrap Haul or a Scrap Find hit (ID-313) the parts follow the win's own
 * figure: "+300 Scrap (20 from salvage) · Haul +48 · Scrap Find +80 · now 1,000".
 */
export const scrapLine = (scrap: {
  total: number;
  salvage: number;
  now: number;
  haul?: number;
  find?: number;
}): string => {
  const salvage = scrap.salvage > 0 ? ` (${thousands(scrap.salvage)} from salvage)` : '';
  const [first, ...parts] = scrapChip(scrap).split(' · ');
  return [`${first}${salvage}`, ...parts, `now ${thousands(scrap.now)}`].join(' · ');
};

const SCRAP_NOW = /· now [\d,]+/;

/** `text` (a `scrapLine`) with its "now" figure replaced by `now` (ID-208); other text as it is. */
export const scrapNowText = (text: string, now: number): string =>
  text.replace(SCRAP_NOW, `· now ${thousands(now)}`);

/** `text` (a drop tile's "Stash 15/40 …") with its count and cap replaced (ID-209); other text as it is. */
export const stashNowText = (text: string, count: number, cap: number): string =>
  text.replace(/^Stash \d+\/\d+/, `Stash ${count}/${cap}`);

/** A win's result screen with its drop tile's stash count set (ID-209), for a screen not yet shown. */
export function withStashNow(screen: ResultScreen, count: number, cap: number): ResultScreen {
  const d = screen.debrief;
  if (!d?.drop) return screen;
  return {
    ...screen,
    debrief: { ...d, drop: { ...d.drop, stash: stashNowText(d.drop.stash, count, cap) } },
  };
}

/**
 * A win's result screen with the Scrap balance it shows set to `now` (ID-208): only the "now"
 * figure in its Scrap lines and chip tooltips, nothing else, for a screen not yet shown.
 */
export function withScrapNow(screen: ResultScreen, now: number): ResultScreen {
  const d = screen.debrief;
  return {
    ...screen,
    lines: screen.lines.map((l) => scrapNowText(l, now)),
    ...(d
      ? {
          debrief: {
            ...d,
            chips: d.chips.map((c) => (c.title ? { ...c, title: scrapNowText(c.title, now) } : c)),
          },
        }
      : {}),
  };
}

/**
 * The Scrap balance in the top bar (ID-179), left of the Roster button: a read-only chip
 * on the page itself (not in the game's root), so it stays above the dialogs.
 */
export function createScrapChip(doc: Document): { set(n: number, medicine?: number): void } {
  const chip = doc.createElement('div');
  chip.className = 'scrap-chip';
  chip.setAttribute('role', 'status');
  chip.setAttribute('aria-live', 'polite');
  const label = doc.createElement('span');
  label.className = 'scrap-chip-label';
  const amount = doc.createElement('b');
  doc.body.append(chip);
  // Its width, for the speed buttons to keep clear of however long it grows (ID-239): they
  // sit left of it in the top row. No observer under jsdom.
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const w = Math.ceil(chip.getBoundingClientRect().width);
      doc.documentElement.style.setProperty('--scrap-chip-w', `${w}px`);
    }).observe(chip);
  }
  return {
    // Medicine (ID-219) rides beside the Scrap once a patrol has brought some.
    set(n, medicine = 0) {
      const full = thousands(n);
      const title = medicine > 0 ? `Scrap ${full} · Medicine ${medicine}` : `Scrap ${full}`;
      if (chip.title === title) return;
      label.textContent = 'Scrap';
      amount.textContent = shortCount(n);
      const parts: (Node | string)[] = [label, ' ', amount];
      if (medicine > 0) {
        const med = doc.createElement('span');
        med.className = 'scrap-chip-label medicine-chip-label';
        med.textContent = 'Med';
        const count = doc.createElement('b');
        count.className = 'medicine-chip-count';
        count.textContent = String(medicine);
        parts.push(' ', med, ' ', count);
      }
      chip.replaceChildren(...parts);
      chip.title = title;
      chip.setAttribute(
        'aria-label',
        medicine > 0 ? `Scrap balance: ${full}. Medicine: ${medicine}` : `Scrap balance: ${full}`,
      );
    },
  };
}

/**
 * A count short enough for the top bar (ID-179): whole up to 99,999 ("12,345"), then
 * "123k", "4.5M", "6.7B", "8.9T", so the Scrap chip never grows into the speed buttons.
 */
export function shortCount(n: number): string {
  if (n < 100_000) return thousands(n);
  const units: [number, string][] = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k'],
  ];
  for (const [size, unit] of units) {
    if (n >= size) {
      const v = Math.floor((n / size) * 10) / 10;
      return `${v >= 100 ? Math.floor(v) : v}${unit}`;
    }
  }
  return thousands(n);
}

/** "Auto: 2 in · 1 out": how many "Auto" moved, for its chip (ID-186); `movesText` names them. */
export function autoChipText(moves: { in: readonly string[]; out: readonly string[] }): string {
  const parts = [
    ...(moves.in.length > 0 ? [`${moves.in.length} in`] : []),
    ...(moves.out.length > 0 ? [`${moves.out.length} out`] : []),
  ];
  return `Auto: ${parts.join(' · ')}`;
}

/** "Camp 6 · nobody new" (or "· full"): the camp as a chip (ID-186) when nobody asks. */
export const campChipText = (why: NoJoin, size: number): string =>
  `Camp ${size} · ${why === 'camp-full' ? 'full' : 'nobody new'}`;

/** The countdown while the camp is falling, else ''. */
export function fallingText(s: HordeState): string {
  if (s.fallingFor <= 0 || s.outcome !== 'fighting') return '';
  return `The camp is falling — ${Math.ceil(FALL_WARNING - s.fallingFor)} s`;
}
