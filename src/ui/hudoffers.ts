// The gun offers: the slot offer, the upgrade offer, the salvage offer and the bulk salvage, with their questions and texts.
import { gunLevel, gunSalvage, gunStep, type OwnedWeapon } from '../core/armoury.ts';
import {
  GUN_UPGRADE,
  MAX_COUNT,
  RARITY_ORDER,
  STASH_SLOT,
  WEAPONS,
  type AutoSalvage,
  type Rarity,
  type WeaponId,
} from '../core/data.ts';
import type { CombinePlan } from '../core/combineall.ts';
import type { UpgradePlan } from '../core/bulkupgrade.ts';
import { type GameState } from '../core/game.ts';
import {
  salvageGun,
  nextSquadSlotCost,
  nextStashSlotCost,
  upgradeCost,
} from '../core/hordeonly.ts';
import { type Refused, AUTO_SALVAGE_NAME, levelName, RARITY_NAME } from './text/index.ts';
import { thousands, BUY_WAIT } from './hudbase.ts';

/** Which slots a purchase gives (ID-179). */
export type SlotKind = 'squad' | 'stash';

/** A buy button (ID-179): its text, whether it is greyed, and its tooltip. */
export interface SlotOffer {
  text: string;
  disabled: boolean;
  title: string;
  cost: number;
}

/**
 * The button that buys the next squad slot or stash slots (ID-179): "+1 slot · 500 Scrap";
 * with too little Scrap it is greyed and shows progress, "+1 slot · 120/1,200 Scrap"; greyed with
 * `BUY_WAIT` in a fight (`canBuy` false). Null once every slot is bought.
 */
export function slotOffer(
  game: Pick<GameState, 'slots' | 'stock'>,
  kind: SlotKind,
  canBuy: boolean,
): SlotOffer | null {
  const cost = kind === 'squad' ? nextSquadSlotCost(game) : nextStashSlotCost(game);
  if (cost === null) return null;
  const what = kind === 'squad' ? '+1 slot' : `+${STASH_SLOT.add} slots`;
  const short = game.stock.scrap < cost;
  const price = short
    ? `${thousands(game.stock.scrap)}/${thousands(cost)} Scrap`
    : `${thousands(cost)} Scrap`;
  return {
    text: `${what} · ${price}`,
    disabled: !canBuy || short,
    title: !canBuy ? BUY_WAIT : short ? `Needs ${thousands(cost)} Scrap` : '',
    cost,
  };
}

/** A gun's Upgrade button (ID-208): its text, whether it is greyed, its tooltip and its price. */
export interface UpgradeOffer {
  /** The gun it upgrades. */
  uid: string;
  /** The label: short enough for the details' dock ("Upgrade +2 · 60 Scrap"). */
  text: string;
  /** The label in full words ("Upgrade to +2 · 60 Scrap"), for the tooltip and screen readers. */
  full: string;
  disabled: boolean;
  title: string;
  /** The Scrap the next step costs; null at the top step. */
  cost: number | null;
}

/** A non-breaking space: keeps a number and its unit on one line when a label wraps. */
const NBSP = String.fromCharCode(160);

/**
 * The button that raises gun `w` one step (ID-208): "Upgrade +2 · 60 Scrap"; with too little
 * Scrap it is greyed and shows progress, "Upgrade +2 · 20/60 Scrap", its tooltip the full
 * wording and the shortfall; at the top step "Maxed at +5", greyed. The cost's space before
 * "Scrap" doesn't break. It works in a fight too, so there is no `canBuy`.
 */
export function upgradeOffer(w: OwnedWeapon, scrap: number): UpgradeOffer {
  const cost = upgradeCost(w);
  if (cost === null) {
    return {
      uid: w.uid,
      text: `Maxed at +${GUN_UPGRADE.max}`,
      full: `Maxed at +${GUN_UPGRADE.max}`,
      disabled: true,
      title: `Already at +${GUN_UPGRADE.max}`,
      cost,
    };
  }
  const short = scrap < cost;
  const step = gunStep(w) + 1;
  const price = `${thousands(cost)} Scrap`;
  const full = `Upgrade to +${step} · ${price}`;
  // The button's cost keeps "Scrap" with its number when the label wraps (ID-208).
  const tight = `${thousands(cost)}${NBSP}Scrap`;
  return {
    uid: w.uid,
    text: short ? `Upgrade +${step} · ${thousands(scrap)}/${tight}` : `Upgrade +${step} · ${tight}`,
    full,
    disabled: short,
    title: short ? `${full}. Needs ${price} (${thousands(cost - scrap)} short)` : full,
    cost,
  };
}

/** What an upgrade says once made (ID-208): `w` is the upgraded gun. */
export const upgradeText = (w: OwnedWeapon, cost: number, left: number): string =>
  `Upgraded ${levelName(w)} · ${thousands(cost)} Scrap spent, ${thousands(left)} left.`;

/** A stash gun's Salvage button (ID-207): its text, its full wording and the Scrap it pays. */
export interface SalvageOffer {
  /** The gun it salvages. */
  uid: string;
  /** The Scrap it pays: the rarity's, and half what the upgrade steps cost. */
  amount: number;
  /** The label ("Salvage · +25 Scrap"). */
  text: string;
  /** The label in full words, for the tooltip and screen readers. */
  full: string;
}

/** The rarities whose salvage asks first (ID-207): a gun that took luck or Combines to get. */
const SALVAGE_ASKS: readonly Rarity[] = ['prototype', 'relic', 'legendary', 'mythic'];

/** Whether salvaging gun `w` asks first, with the game's confirm panel (ID-207). */
export const salvageAsks = (w: OwnedWeapon): boolean => SALVAGE_ASKS.includes(w.rarity);

/**
 * The button that salvages stash gun `w` (ID-207): "Salvage · +25 Scrap", the amount including
 * half the Scrap its upgrade steps cost (`gunSalvage`). The number keeps "Scrap" with it when
 * the label wraps. With the balance `scrap` given, the amount stops at what still fits under the
 * Scrap cap.
 */
export function salvageOffer(w: OwnedWeapon, scrap?: number): SalvageOffer {
  // At the Scrap cap the label shows what the player will actually get.
  const amount =
    scrap === undefined ? gunSalvage(w) : Math.min(gunSalvage(w), Math.max(0, MAX_COUNT - scrap));
  return {
    uid: w.uid,
    amount,
    text: `Salvage · +${thousands(amount)}${NBSP}Scrap`,
    full: `Salvage ${levelName(w)} for ${thousands(amount)} Scrap`,
  };
}

/** The confirm before salvaging a Prototype or Relic (ID-207). */
export const salvageQuestion = (w: OwnedWeapon, amount: number): string =>
  `Salvage ${levelName(w)} for ${thousands(amount)} Scrap? The gun is gone for good.`;

/** What a hand salvage says once made (ID-207): `w` is the gun that went. */
export const salvageText = (w: OwnedWeapon, scrap: number, now: number): string =>
  `Salvaged ${levelName(w)} · +${thousands(scrap)} Scrap, ${thousands(now)} now.`;

/** The button that salvages the ticked stash guns together (ID-215). */
export interface BulkSalvageOffer {
  count: number;
  /** The Scrap it pays: each gun's own salvage, the sum stopping at the Scrap cap. */
  amount: number;
  /** The label ("Salvage 12 · +95 Scrap"). */
  text: string;
  /** The label in full words, for the tooltip and screen readers. */
  full: string;
}

const guns = (n: number): string => `${n} ${n === 1 ? 'gun' : 'guns'}`;

/**
 * The Salvage button for the stash guns `ws` (ID-215): the count and the total, each gun paying
 * what a single salvage pays; with the balance `scrap` given, the total stops at the Scrap cap.
 */
export function bulkSalvageOffer(ws: readonly OwnedWeapon[], scrap?: number): BulkSalvageOffer {
  const sum = ws.reduce((t, w) => t + gunSalvage(w), 0);
  const amount = scrap === undefined ? sum : Math.min(sum, Math.max(0, MAX_COUNT - scrap));
  return {
    count: ws.length,
    amount,
    text: `Salvage ${ws.length} · +${thousands(amount)}${NBSP}Scrap`,
    full: `Salvage ${guns(ws.length)} for ${thousands(amount)} Scrap`,
  };
}

/**
 * The confirm before salvaging `ws` together when one is a Prototype or Relic (ID-215), naming
 * how many of each; null when none is.
 */
export function bulkSalvageQuestion(ws: readonly OwnedWeapon[], amount: number): string | null {
  const rare = SALVAGE_ASKS.flatMap((r) => {
    const n = ws.filter((w) => w.rarity === r).length;
    return n > 0 ? [`${n} ${RARITY_NAME[r]}`] : [];
  });
  if (rare.length === 0) return null;
  // All of one rarity: "Salvage 12 Prototype guns", not "(12 Prototype)" again.
  const one = SALVAGE_ASKS.find((r) => ws.every((w) => w.rarity === r));
  if (one) {
    return `Salvage ${ws.length} ${RARITY_NAME[one]} ${ws.length === 1 ? 'gun' : 'guns'} for ${thousands(amount)} Scrap? The guns are gone for good.`;
  }
  return `Salvage ${guns(ws.length)} (${rare.join(', ')}) for ${thousands(amount)} Scrap? The guns are gone for good.`;
}

/**
 * The confirm before Combine all (ID-316): what the stash is left with, not the steps. The made
 * guns are listed strongest grade first, then in `WEAPONS` order, then the higher level first,
 * the same ones together ("Lv 12 Military Carbine ×2").
 */
export function combineAllQuestion(plan: Pick<CombinePlan, 'combines' | 'used' | 'made'>): string {
  const at = (w: OwnedWeapon): number => RARITY_ORDER.indexOf(w.rarity);
  const kind = (w: OwnedWeapon): number => Object.keys(WEAPONS).indexOf(w.base satisfies WeaponId);
  const lines = new Map<string, number>();
  for (const w of [...plan.made].sort(
    (a, b) => at(b) - at(a) || kind(a) - kind(b) || gunLevel(b) - gunLevel(a),
  )) {
    lines.set(levelName(w), (lines.get(levelName(w)) ?? 0) + 1);
  }
  const makes = [...lines].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(' · ');
  const combines = `${plan.combines} ${plan.combines === 1 ? 'combine' : 'combines'}`;
  return `Combine ${guns(plan.used.length)} into ${plan.made.length} (${combines})? Makes: ${makes}. The ${plan.used.length} guns are gone for good.`;
}

/** What Combine all says once done (ID-316). */
export const combineAllText = (plan: Pick<CombinePlan, 'used' | 'made'>): string =>
  `Combined ${guns(plan.used.length)} into ${plan.made.length}.`;

/**
 * The confirm before Upgrade squad (ID-317): how many guns go up one step, for how much, against
 * what the player has. Short of Scrap it says how many of the possible guns it does, that the
 * cheapest go first and how many don't fit; guns at the top step are counted last.
 */
export function upgradeSquadQuestion(
  plan: Pick<UpgradePlan, 'steps' | 'total' | 'eligible' | 'top'>,
  scrap: number,
): string {
  const n = plan.steps.length;
  const left = plan.eligible - n;
  const gunsOf = (k: number): string => `${k} squad ${k === 1 ? 'gun' : 'guns'}`;
  const price = `${thousands(plan.total)} Scrap? You have ${thousands(scrap)}.`;
  const head =
    left === 0
      ? `Upgrade ${gunsOf(n)} by +1 for ${price}`
      : `Upgrade ${n} of ${gunsOf(plan.eligible)} by +1 for ${price} The cheapest go first; ${left} ${left === 1 ? 'doesn’t' : 'don’t'} fit.`;
  return plan.top === 0
    ? head
    : `${head} ${plan.top} ${plan.top === 1 ? 'is' : 'are'} already at +${GUN_UPGRADE.max}.`;
}

/** What Upgrade squad says once done (ID-317): `left` is the Scrap that remains. */
export const upgradeSquadText = (
  plan: Pick<UpgradePlan, 'steps' | 'total'>,
  left: number,
): string =>
  `Upgraded ${plan.steps.length} squad ${plan.steps.length === 1 ? 'gun' : 'guns'} · ${thousands(plan.total)} Scrap spent, ${thousands(left)} left.`;

/** What changing Auto Salvage's setting says (ID-318); `null` is Off. */
export const autoSalvageText = (setting: AutoSalvage | null): string =>
  `Auto Salvage: ${AUTO_SALVAGE_NAME[setting ?? 'off']}.`;

/** What a bulk salvage did (ID-215). */
export const bulkSalvageText = (n: number, scrap: number, now: number): string =>
  `Salvaged ${guns(n)} · +${thousands(scrap)} Scrap, ${thousands(now)} now.`;

/**
 * `game` with the stash guns `uids` salvaged together (ID-215), each as `salvageGun` does it:
 * all of them or none. Refused for an empty or repeated list, or any gun a single salvage
 * refuses (held, gone, not a gun).
 */
export function salvageGuns(
  game: GameState,
  uids: readonly string[],
): { ok: true; game: GameState; weapons: OwnedWeapon[]; scrap: number } | Refused {
  if (uids.length === 0) return { ok: false, reason: 'No guns ticked' };
  if (new Set(uids).size !== uids.length) return { ok: false, reason: 'A gun is ticked twice' };
  let at = game;
  const weapons: OwnedWeapon[] = [];
  for (const uid of uids) {
    const r = salvageGun(at, uid);
    if (!r.ok) return r;
    at = r.game;
    weapons.push(r.weapon);
  }
  return { ok: true, game: at, weapons, scrap: at.stock.scrap - game.stock.scrap };
}

/** The confirm before a purchase (ID-179). */
export const buyQuestion = (kind: SlotKind, cost: number, scrap: number): string =>
  `Buy ${kind === 'squad' ? '1 squad slot' : `${STASH_SLOT.add} stash slots`} for ${thousands(cost)} Scrap? You have ${thousands(scrap)}.`;

/** What a purchase says once made (ID-179). */
export const buyText = (kind: SlotKind, cost: number, left: number): string =>
  `Bought ${kind === 'squad' ? '1 squad slot' : `${STASH_SLOT.add} stash slots`} · ${thousands(cost)} Scrap spent, ${thousands(left)} left.`;

/** The start screen's link to the Roster, where the squad is picked (ID-147). */
export const CHANGE_SQUAD = 'Change squad';
