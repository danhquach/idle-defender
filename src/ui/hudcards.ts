// The words and the strip of the cards: a card pick's text, an effect line, and the held cards' chips.
import { addOnFor, slotOf, UPGRADES } from '../core/cards.ts';
import { CARD } from '../core/data.ts';
import { cardLevel, repairsLeft, rushWindow } from '../core/hordelookup.ts';
import type { Card, HordeState, UpgradeId } from '../core/hordetypes.ts';
import {
  addOnHeld,
  addOnLine,
  addOnName,
  addOnPitch,
  addOnTitle,
  effectAt,
  type CardPitch,
  cardPitch,
  synergyText,
  CARD_NAME,
  CARD_TEXT,
} from './text/index.ts';
import { defenderLabel, capital, el } from './hudbase.ts';

/**
 * A card's words (design §8): an upgrade's rarity and category ("Rare behaviour"), the
 * synergy it turns on, if any, and what the pick gives (ID-097, `pitch`): its tag ("New",
 * "Lv 1 → 2"), its effect before and after, and an ammo swap's warning. `spoken` is the
 * whole card in words for a screen reader, arrows read as "to".
 */
export function cardText(
  card: Card,
  state: HordeState,
): {
  title: string;
  body: string;
  kind?: string;
  synergy?: string;
  pitch?: CardPitch;
  spoken: string;
} {
  if (card.kind === 'recruit') {
    const title = `Recruit ${defenderLabel(card.defender)}`;
    // Its kind line says "Recruit" (ID-103), so it never reads as a rare card.
    return {
      title,
      body: 'Takes a free post',
      kind: 'Recruit',
      spoken: `${title}. Takes a free post`,
    };
  }
  const u = UPGRADES[card.id];
  // An add-on (ID-350) names the card it is for; its words are its own and it swaps nothing.
  const held = card.addOn ? addOnFor(state, card.id) : null;
  if (held) {
    const p = addOnPitch(card.id);
    const kind = `${capital(u.rarity)} ${u.category}`;
    const synergy = synergyText(state, card.id);
    return {
      // One line for the name (every offer card is one size, ID-310): the held card goes under it.
      title: addOnName(card.id),
      body: p.text,
      kind: addOnHeld(held),
      ...(synergy ? { synergy: `Synergy — ${synergy}` } : {}),
      pitch: p,
      spoken: [
        addOnTitle(card.id, held),
        p.text,
        kind,
        ...(synergy ? [`Synergy: ${synergy}`] : []),
      ].join('. '),
    };
  }
  const synergy = synergyText(state, card.id);
  const p = cardPitch(state, card.id);
  const e = p.effect;
  const body = e ? `${e.pre}${e.from === null ? '' : `${e.from} → `}${e.to}${e.post}` : p.text;
  const kind = `${capital(u.rarity)} ${u.category}`;
  const said = (s: string): string => s.replaceAll('→', 'to').replaceAll('×', 'times ');
  const spoken = [
    CARD_NAME[card.id],
    p.tagSpoken,
    said(body),
    kind,
    ...(p.replace ? [p.replace.warning, said(p.replace.swap)] : []),
    ...(synergy ? [`Synergy: ${synergy}`] : []),
  ].join('. ');
  return {
    title: CARD_NAME[card.id],
    body,
    kind,
    ...(synergy ? { synergy: `Synergy — ${synergy}` } : {}),
    pitch: p,
    spoken,
  };
}

/**
 * An offer card's effect line (ID-097): its words, with the number that changes
 * highlighted ("Enemies <15% → 25%> slower"), all as text nodes; `body` when the card has
 * no number.
 */
export function effectLine(p: CardPitch, body: string): HTMLElement {
  const line = el('span', 'hud-card-body');
  const e = p.effect;
  if (!e) {
    line.textContent = body;
    return line;
  }
  const change = el('strong', 'hud-card-change', e.from === null ? e.to : `${e.from} → ${e.to}`);
  line.append(e.pre, change, e.post);
  return line;
}

/** An upgrade card held this horde, as the fight's card strip shows it (ID-113). */
export interface HeldCard {
  id: UpgradeId;
  /** The level on its chip: "Lv 2", "Max", "×3" for a repeatable card, "" for a unique one. */
  badge: string;
  /** Its name and level: "Ricochet · Lv 2", "Sharpshooter · ×3", "Frag Grenades · Unique". */
  title: string;
  /** What it does at the level held, with its numbers. */
  effect: string;
  /** Its rarity and category: "Rare behaviour". */
  kind: string;
  /** The whole entry in words, for a screen reader. */
  spoken: string;
  /** A timed cost still running (ID-137): "Fire rate −25%, 4 s left"; absent when none. */
  cost?: string;
  /**
   * What the card is doing now (ID-245): Momentum's "Next reload in 12 kills", Adrenaline's
   * "Fire rate +20%, 2 s left" (`heavy` for 35%); absent when idle.
   */
  live?: { text: string; heavy?: true };
  /** The slot's add-on (ID-350), shown as a small second icon on the chip: its id and its tip line. */
  addOn?: { id: UpgradeId; line: string };
}

/** Kills left until Momentum's next reload (ID-245). */
export const momentumLeft = (s: Pick<HordeState, 'streak'>): number =>
  CARD.momentum.kills - (s.streak ?? 0);

/**
 * Adrenaline's boost now (ID-245, ID-356): its size (`rate`, the one in force), whether it is the
 * heavy one, and the whole seconds left of the window that gives it; null with none running.
 */
export function rushLive(
  s: Partial<Pick<HordeState, 'time' | 'rush'>>,
): { heavy: boolean; rate: number; secs: number } | null {
  const r = s.rush;
  if (!r || s.time === undefined) return null;
  const w = rushWindow({ time: s.time, rush: r });
  return w ? { heavy: w.heavy, rate: w.rate, secs: Math.ceil(w.end - s.time) } : null;
}

/** Screen px kept clear under the held cards' strip (ID-113), past its chips' level badges. */
export const HELD_GAP = 8;

/** The upgrade cards held this horde, in pick order (ID-113); a replaced ammo card is gone. */
export function heldCards(
  s: Pick<HordeState, 'taken' | 'cardLevels'> &
    Partial<Pick<HordeState, 'time' | 'repairsUntil' | 'streak' | 'rush' | 'tech' | 'addOn'>>,
): HeldCard[] {
  // Field Repairs' fire-rate cost while it runs (ID-137): its seconds left on the chip.
  const left =
    s.time === undefined ? 0 : repairsLeft({ time: s.time, repairsUntil: s.repairsUntil });
  return s.taken.map((id) => {
    const u = UPGRADES[id];
    const n = cardLevel(s, id);
    const max = u.levels !== null && n >= u.levels;
    const level =
      u.levels === 1 ? 'Unique' : u.levels === null ? `×${n}` : `Lv ${n}${max ? ' · Max' : ''}`;
    const badge = u.levels === 1 ? '' : max ? 'Max' : level;
    const e = effectAt(id, n, s.tech ?? []);
    const effect = e ? `${e.pre}${e.value}${e.post}` : CARD_TEXT[id];
    const kind = `${capital(u.rarity)} ${u.category}`;
    const spokenLevel =
      u.levels === 1
        ? 'unique'
        : u.levels === null
          ? `taken ${n} times`
          : `level ${max ? 'max' : n}`;
    const secs = id === 'repair-crew' && left > 0 ? Math.ceil(left) : 0;
    const cost = secs
      ? `Fire rate −${Math.round((1 - CARD.repairCrew.fireRate) * 100)}%, ${secs} s left`
      : undefined;
    // Momentum's kills to the next reload, Adrenaline's running boost (ID-245).
    const rush = id === 'adrenaline-rush' ? rushLive(s) : null;
    const live: HeldCard['live'] | undefined =
      id === 'momentum'
        ? { text: `Next reload in ${momentumLeft(s)} kills` }
        : rush
          ? {
              text: `Fire rate +${Math.round(rush.rate * 100)}%, ${rush.secs} s left`,
              ...(rush.heavy ? { heavy: true as const } : {}),
            }
          : undefined;
    const slot = slotOf(id);
    const addOnId = slot ? s.addOn?.[slot] : undefined;
    const addOn = addOnId === undefined ? undefined : { id: addOnId, line: addOnLine(addOnId) };
    return {
      id,
      badge: secs
        ? `${secs}s`
        : id === 'momentum'
          ? String(momentumLeft(s))
          : rush
            ? `${rush.secs}s`
            : badge,
      title: `${CARD_NAME[id]} · ${level}`,
      effect,
      kind,
      spoken: `${CARD_NAME[id]}, ${spokenLevel}. ${effect.replaceAll('×', 'times ')}. ${cost ? `${cost.replace('−', 'minus ')}. ` : ''}${live ? `${live.text}. ` : ''}${addOn ? `${addOn.line}. ` : ''}${kind}`,
      ...(addOn ? { addOn } : {}),
      ...(cost ? { cost } : {}),
      ...(live ? { live } : {}),
    };
  });
}
