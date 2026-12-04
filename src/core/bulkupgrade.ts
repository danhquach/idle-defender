// Upgrade squad (Bulk Upgrade, ID-317): the bulk planner behind the Weapons window's "Upgrade squad"
// button. Pure: no RNG, no clock, no DOM. The confirm's preview, the greyed state and the commit all
// read `planUpgradeSquad`, so what is asked is what is done.
import { gunStep, isOwned, type OwnedWeapon } from './armoury.ts';
import { GUN_UPGRADE } from './data.ts';
import type { GameState } from './game.ts';
import { squadOf, upgradeCost, upgradeGun } from './hordeonly.ts';
import { isGun } from './loadout.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';

/** What Upgrade squad would do: the game after it and each gun raised, with the Scrap each took. */
export interface UpgradePlan {
  ok: true;
  game: GameState;
  /** The guns after their step and what each cost, in squad order. */
  steps: { weapon: OwnedWeapon; cost: number }[];
  /** The Scrap all the steps cost. */
  total: number;
  /** How many squad guns could go up a step (the ones at the top step are not counted). */
  eligible: number;
  /** How many squad guns are already at the top step (`GUN_UPGRADE.max`). */
  top: number;
}

/** The guns Upgrade squad looks at: the primary of each `squadOf` survivor, when it is an owned gun (the free pistol is not). */
export const squadGuns = (game: Pick<GameState, 'roster' | 'slots'>): OwnedWeapon[] =>
  squadOf(game).flatMap((d) => {
    const p = d.loadout.primary;
    return isOwned(p) && isGun(p) ? [p] : [];
  });

type Picks = {
  open: { uid: string; cost: number }[];
  take: Set<string>;
  spent: number;
  top: number;
};

/** What Upgrade squad would raise, or why not: the one pick the button's greyed state and the plan read. Reads only. */
function pickSteps(game: Pick<GameState, 'roster' | 'slots' | 'tech' | 'stock'>): Picks | Refusal {
  if (!techOf(game).includes('bulk-upgrade')) return { ok: false, code: 'kit-locked' };
  const guns = squadGuns(game);
  const open = guns.flatMap((w) => {
    const cost = upgradeCost(w);
    return cost === null ? [] : [{ uid: w.uid, cost }];
  });
  const top = guns.filter((w) => gunStep(w) >= GUN_UPGRADE.max).length;
  if (guns.length === 0) return { ok: false, code: 'upgrade-squad-none' };
  if (open.length === 0) return { ok: false, code: 'upgrade-squad-top', max: GUN_UPGRADE.max };
  // The cheapest first; a stable sort keeps squad order between equals. The first that does not fit ends it (the rest cost no less).
  const take = new Set<string>();
  let spent = 0;
  for (const g of [...open].sort((a, b) => a.cost - b.cost)) {
    if (spent + g.cost > game.stock.scrap) break;
    spent += g.cost;
    take.add(g.uid);
  }
  if (take.size === 0) {
    return { ok: false, code: 'upgrade-squad-scrap', need: Math.min(...open.map((g) => g.cost)) };
  }
  return { open, take, spent, top };
}

/** Why Upgrade squad can do nothing for `game`, or null when it can (the button's greyed state; no game is built). */
export function upgradeSquadRefusal(
  game: Pick<GameState, 'roster' | 'slots' | 'tech' | 'stock'>,
): Refusal | null {
  const r = pickSteps(game);
  return 'ok' in r ? r : null;
}

/**
 * Raises each squad survivor's primary gun one upgrade step, each for its own `upgradeCost`
 * (through `upgradeGun`, so it is the single Upgrade's step): a gun at the top step, the free
 * pistol, a secondary, the bench and the stash are left alone. When Scrap is short the cheapest
 * steps go first (ties in squad order) until the next does not fit, which upgrades the most guns
 * the Scrap allows. `game` is untouched.
 *
 * Refused while Bulk Upgrade is not researched (`kit-locked`), with no squad gun (`upgrade-squad-none`),
 * with every squad gun at the top step (`upgrade-squad-top`) and when not even the cheapest step
 * fits (`upgrade-squad-scrap`, naming it).
 */
export function planUpgradeSquad(game: GameState): UpgradePlan | Refusal {
  const picks = pickSteps(game);
  if ('ok' in picks) return picks;
  let now = game;
  const steps: UpgradePlan['steps'] = [];
  for (const g of picks.open.filter((x) => picks.take.has(x.uid))) {
    const r = upgradeGun(now, g.uid);
    // `upgradeGun` takes what `upgradeCost` priced: a refusal is a planner/upgrade disagreement.
    if (!r.ok) throw new Error(`Upgrade squad: upgradeGun refused its own pick (${r.code})`);
    now = r.game;
    steps.push({ weapon: r.weapon, cost: r.cost });
  }
  return {
    ok: true,
    game: now,
    steps,
    total: picks.spent,
    eligible: picks.open.length,
    top: picks.top,
  };
}
