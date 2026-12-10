// Debug mode's balance snapshot (ID-372): the setup of a camp or a fight as plain JSON a tester can
// hand to whoever balances it. Built from the game and the fight as they stand and saved as a
// local file download only: no network, nothing in the URL or the title, nothing logged. No survivor
// names go in (they need no balancing and are not ours to copy); every string in it is an id from
// the game's own tables, never free text.
import { isOwned, type Held, type OwnedWeapon } from '../core/armoury.ts';
import { campLevelOf } from '../core/camp.ts';
import { SQUAD_CAP, type Rarity } from '../core/data.ts';
import type { GameState, RosterDefender } from '../core/game.ts';
import { UPGRADES } from '../core/cards.ts';
import { cardLevel } from '../core/hordelookup.ts';
import { campOf, skillOpen, squadOf, squadSize, startSquadHorde } from '../core/hordeonly.ts';
import type { HordeState, Layer } from '../core/hordetypes.ts';
import { effHorde, localOf, modeBosses, modeOf } from '../core/modes.ts';
import { recommendedPower, squadPower } from '../core/squadpower.ts';
import { levelOf } from '../core/stats.ts';
import { TECH } from '../core/techdata.ts';
import { themeOf } from '../core/themes.ts';

export const SNAPSHOT_SCHEMA = 1;

/** A JSON-safe value. */
type Json = string | number | boolean | null | Json[] | { [k: string]: Json | undefined };
export type Snapshot = { schemaVersion: number; [k: string]: Json | undefined };

/** What a snapshot is built from. */
export interface SnapshotInput {
  /** The game's version number (`__APP_VERSION__`). */
  version: string;
  game: GameState;
  /** The fight on, or its result up; null at camp. */
  horde: HordeState | null;
  /** The horde the next fight is (the picked one), used at camp. */
  nextHorde: number;
  spawnScale: number;
  /** The fight's own plain-enemy count before any spawn change, or null with no fight (debug). */
  spawnBase: number | null;
  /** The spawn changes made during this fight, in order, with the clock they came at. */
  spawnChanges: readonly { clock: number; x: number }[];
  /** The skills' Auto settings. */
  auto: { airstrike: boolean; gunship: boolean };
}

const round = (n: number): number => Math.round(n * 100) / 100;

function gun(h: Held | null): Json {
  if (h === null) return null;
  if (!isOwned(h)) return { base: h };
  const w: OwnedWeapon = h;
  return {
    base: w.base,
    rarity: w.rarity as Rarity,
    level: w.level ?? 1,
    step: w.step ?? 0,
    affixes: w.affixes.map((a) => ({ id: a.id, value: a.value })),
  };
}

function survivor(d: RosterDefender, fight: HordeState | null): Json {
  const line = fight?.defenders.find((x) => x.id === d.id);
  return {
    id: d.id,
    job: d.job ?? null,
    level: levelOf(d.xp ?? 0).level,
    xp: d.xp ?? 0,
    primary: gun(d.loadout.primary),
    secondary: gun(d.loadout.secondary),
    item: d.loadout.item,
    injured: (d.rest ?? 0) > 0 || d.injuredUntil !== null,
    ...(fight
      ? {
          onLine: line !== undefined,
          downed:
            fight.injured.some((i) => i.defender.id === d.id) ||
            (line !== undefined && line.hp <= 0),
          ...(line ? { hp: round(line.hp), maxHp: round(line.maxHp) } : {}),
        }
      : {}),
  };
}

function cardsOf(s: HordeState): Json {
  const add = new Set(Object.values(s.addOn ?? {}));
  const ids = [...new Set([...s.taken, ...add])];
  return ids.map((id) => ({
    id,
    rarity: UPGRADES[id].rarity,
    level: cardLevel(s, id),
    ...(add.has(id) ? { addOn: true } : {}),
  }));
}

/** Each wall layer's HP, its segments summed. */
function wallsOf(layers: readonly Layer[]): Json {
  return layers.map((l) => {
    const segs = l.segments.filter((g) => g.kind !== null);
    return {
      column: l.column,
      hp: round(segs.reduce((n, g) => n + g.hp, 0)),
      maxHp: round(segs.reduce((n, g) => n + g.maxHp, 0)),
    };
  });
}

function fightOf(s: HordeState): Json {
  const field: Record<string, number> = {};
  for (const e of s.enemies) if (e.hp > 0) field[e.kind] = (field[e.kind] ?? 0) + 1;
  const t = s.tally;
  const dealt: Record<string, number> = {};
  for (const [by, n] of Object.entries(t?.dealt ?? {})) dealt[by] = round(n);
  return {
    outcome: s.outcome,
    walls: wallsOf(s.layers),
    enemiesOnField: field,
    ...(s.timed ? { sent: s.timed.sent, total: s.timed.total, dropped: s.timed.dropped ?? 0 } : {}),
    ...(t ? { kills: { ...t.kills }, damage: dealt } : {}),
    swaps: s.swaps?.length ?? 0,
    injuries: s.injured.length,
  };
}

/** The balance snapshot of `i`: fields that do not apply at this moment (no fight at camp) are left out. */
export function balanceSnapshot(i: SnapshotInput): Snapshot {
  const { game, horde: s } = i;
  const mode = s ? (s.mode ?? 'normal') : modeOf(game);
  const size = squadSize(game);
  // The effective horde, as the HUD's Recommended Power reads it.
  const eff = s ? s.hordeNumber : effHorde(mode, i.nextHorde);
  const theme = s ? (s.theme ?? null) : themeOf(game, i.nextHorde, mode);
  const isBoss = (s ? s.bosses : modeBosses(mode, i.nextHorde)).some((b) => !b.elite);
  const squad = squadOf(game);
  // The walls the next fight starts with, from a throwaway fight built as the real one is.
  let walls: Json | undefined;
  try {
    walls = wallsOf(startSquadHorde(game, 0, 0, i.nextHorde).layers);
  } catch {
    walls = undefined;
  }
  const local = s ? localOf(s) : i.nextHorde;
  const bosses = s ? s.bosses : modeBosses(mode, i.nextHorde);
  return {
    schemaVersion: SNAPSHOT_SCHEMA,
    build: {
      version: i.version,
      seed: s ? s.seed : null,
      spawnScale: i.spawnScale,
      ...(s && i.spawnBase !== null
        ? { spawnBase: i.spawnBase, spawnChanges: i.spawnChanges.map((c) => ({ ...c })) }
        : {}),
    },
    horde: {
      number: local,
      effective: eff,
      mode,
      theme,
      isBoss,
      miniBoss: bosses.some((b) => b.elite),
      recommendedPower: recommendedPower(eff, mode, size),
      ...(s?.timed
        ? { clock: { elapsed: round(s.time + (s.timed.skip ?? 0)), total: s.timed.seconds } }
        : {}),
    },
    camp: {
      level: campLevelOf(game.camp.xp).level,
      xp: game.camp.xp,
      scrap: game.stock.scrap,
      research: [...game.research],
      tech: (game.tech ?? []).map((id) => ({ id, tier: TECH[id].tier })),
      kit: { ammo: game.kit?.ammo ?? null, throwable: game.kit?.throwable ?? null },
      // The skills the fight would take, as `startSquadHorde` filters them.
      skillPick: game.skillPick.filter((id) => skillOpen(game, id)),
      ...(walls ? { walls } : {}),
      skillAuto: { airstrike: i.auto.airstrike, gunship: i.auto.gunship },
    },
    squad: {
      size,
      cap: SQUAD_CAP,
      power: squadPower(game),
      survivors: squad.map((d) => survivor(d, s)),
      bench: campOf(game).length - squad.length,
    },
    ...(s ? { cards: cardsOf(s), fight: fightOf(s) } : {}),
  };
}

/** Digits and a few safe marks only: anything else in a version becomes "x". */
const safeVersion = (v: string): string => (/^[0-9A-Za-z.+-]{1,24}$/.test(v) ? v : 'x');
const two = (n: number): string => String(n).padStart(2, '0');

/**
 * `idle-defender-snapshot-v<version>-h<horde>-<YYYYMMDD-HHMMSS>.json`: built from digits and the
 * version only (UTC), so nothing from a save or the page can reach a file name.
 */
export function snapshotFileName(version: string, horde: number, now: Date): string {
  const h = Number.isSafeInteger(horde) && horde > 0 ? horde : 0;
  const t = Number.isNaN(now.getTime()) ? new Date(0) : now;
  const stamp =
    `${t.getUTCFullYear()}${two(t.getUTCMonth() + 1)}${two(t.getUTCDate())}-` +
    `${two(t.getUTCHours())}${two(t.getUTCMinutes())}${two(t.getUTCSeconds())}`;
  return `idle-defender-snapshot-v${safeVersion(version)}-h${h}-${stamp}.json`;
}

/** Hands `snap` to the browser as a file download under `name`: local only, the URL revoked after. */
export function downloadSnapshot(doc: Document, snap: Snapshot, name: string): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' }),
  );
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  doc.body.append(a);
  a.click();
  a.remove();
  // Revoked a moment later, so a slow browser has read the Blob first.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
