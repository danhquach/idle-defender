// The battery bank between hordes (design §7, as built ID-015): batteries load into it.
// Pure: returns a new game, or `game` itself when nothing changes. The generator's state
// stays in the save; building and running it went with the full game (ID-376).
import {
  BANK_CAP,
  BATTERIES,
  BATTERY_IDS,
  BATTERY_RESEARCH,
  START_POWER,
  type Battery,
  type ResearchId,
} from './data.ts';
import type { GameState } from './game.ts';

export interface Power {
  /** Charge in the bank, 0 … the bank cap; a fight draws it down. */
  bank: number;
  gas: number;
  /** Batteries waiting in storage, by quality. */
  batteries: Record<Battery, number>;
  /**
   * The generator, or null when not built. `at` is when the Gas burning now started
   * (ms); null while it is idle (no Gas or no room), so idle time earns nothing.
   */
  generator: { at: number | null } | null;
}

/** A new game's power: an empty bank, the starting batteries and Gas, no generator. */
export function newPower(): Power {
  const batteries = {} as Record<Battery, number>;
  for (const b of BATTERY_IDS) batteries[b] = START_POWER.batteries[b] ?? 0;
  return { bank: 0, gas: START_POWER.gas, batteries, generator: null };
}

/** The bank's cap: `BANK_CAP`, plus what each battery node researched adds (ID-035). */
export function bankCap(game: { readonly research: readonly ResearchId[] }): number {
  let cap = BANK_CAP;
  for (const [id, r] of Object.entries(BATTERY_RESEARCH)) {
    if (game.research.includes(id as ResearchId)) cap += r.bankCap;
  }
  return cap;
}

/** Loads whole batteries into the bank, largest first, while each fits under the cap. */
export function loadBatteries(game: GameState): GameState {
  const { bank, batteries } = game.power;
  const cap = bankCap(game);
  let charge = bank;
  const left = { ...batteries };
  for (const b of [...BATTERY_IDS].reverse()) {
    const fit = Math.floor((cap - charge) / BATTERIES[b].charge);
    const n = Math.max(0, Math.min(left[b], fit));
    left[b] -= n;
    charge += n * BATTERIES[b].charge;
  }
  if (charge === bank) return game;
  return { ...game, power: { ...game.power, bank: charge, batteries: left } };
}
