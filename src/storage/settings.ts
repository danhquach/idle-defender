// Player settings (ID-039, ID-062): kept in this browser under their own key, outside the save
// and the backup code. A stored value is untrusted on the way back in: only the exact
// strings written here count, and anything else falls back to the default.
import { TECH_GROUPS, type TechGroup } from '../core/techdata.ts';
import type { SaveStorage } from './save.ts';

export const MOTION_KEY = 'idle-defender.reduce-motion';

/** Whether to reduce motion: the stored choice, else `systemAsks` (prefers-reduced-motion). */
export function readReduceMotion(storage: SaveStorage | null, systemAsks: boolean): boolean {
  let raw: string | null;
  try {
    raw = storage?.getItem(MOTION_KEY) ?? null;
  } catch {
    return systemAsks;
  }
  return raw === '1' ? true : raw === '0' ? false : systemAsks;
}

/** Stores the choice; where the browser refuses it, it still applies until reload. */
export function writeReduceMotion(storage: SaveStorage | null, on: boolean): void {
  try {
    storage?.setItem(MOTION_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

export const SHOW_FPS_KEY = 'idle-defender.show-fps';

/** Whether the frame rate shows on screen (ID-328): only the stored '1' is on, anything else off. */
export function readShowFps(storage: SaveStorage | null): boolean {
  try {
    return storage?.getItem(SHOW_FPS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Stores the choice; where the browser refuses it, it still applies until reload. */
export function writeShowFps(storage: SaveStorage | null, on: boolean): void {
  try {
    storage?.setItem(SHOW_FPS_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

export const AUTO_STRIKE_KEY = 'idle-defender.airstrike-auto';

/** Whether the Airstrike's auto-aim is on (ID-140): only the stored '1' is on, anything else off. */
export function readAutoStrike(storage: SaveStorage | null): boolean {
  try {
    return storage?.getItem(AUTO_STRIKE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Stores the toggle; where the browser refuses it, it still applies until reload. */
export function writeAutoStrike(storage: SaveStorage | null, on: boolean): void {
  try {
    storage?.setItem(AUTO_STRIKE_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

export const AUTO_GUNSHIP_KEY = 'idle-defender.gunship-auto';

/** Whether Gunship Run's Auto is on (ID-291), kept apart from the Airstrike's: only the stored '1' is on. */
export function readAutoGunship(storage: SaveStorage | null): boolean {
  try {
    return storage?.getItem(AUTO_GUNSHIP_KEY) === '1';
  } catch {
    return false;
  }
}

/** Stores the toggle; where the browser refuses it, it still applies until reload. */
export function writeAutoGunship(storage: SaveStorage | null, on: boolean): void {
  try {
    storage?.setItem(AUTO_GUNSHIP_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

export const SPEED_KEY = 'idle-defender.game-speed';
/** The fight speeds (ID-062, ID-145): how many times fight time runs to real time. */
export const SPEEDS = [1, 3, 5] as const;
export type Speed = (typeof SPEEDS)[number];

/** The stored fight speed, else 1× (an old saved 2× too, ID-145). */
export function readSpeed(storage: SaveStorage | null): Speed {
  let raw: string | null;
  try {
    raw = storage?.getItem(SPEED_KEY) ?? null;
  } catch {
    return 1;
  }
  return raw === '3' ? 3 : raw === '5' ? 5 : 1;
}

/** Stores the speed; where the browser refuses it, it still applies until reload. */
export function writeSpeed(storage: SaveStorage | null, speed: Speed): void {
  try {
    storage?.setItem(SPEED_KEY, String(speed));
  } catch {
    // Storage blocked or full.
  }
}

// Sound (ID-080): three volumes, 0–100 in steps of 5 (the slider's), and a mute switch.
export type Volume = 'master' | 'music' | 'effects';
export const VOLUMES: readonly Volume[] = ['master', 'music', 'effects'];
export const VOLUME_KEYS: Readonly<Record<Volume, string>> = {
  master: 'idle-defender.volume-master',
  music: 'idle-defender.volume-music',
  effects: 'idle-defender.volume-effects',
};
export const MUTE_KEY = 'idle-defender.mute';
export const VOLUME_DEFAULTS: Readonly<Record<Volume, number>> = {
  master: 80,
  music: 60,
  effects: 80,
};
export interface SoundSettings {
  volumes: Record<Volume, number>;
  muted: boolean;
}
// "0", "5" … "100": no sign, space, leading zero, other digit forms or off-step value.
const VOLUME_TEXT = /^(?:100|[1-9]?[05])$/;

/** The stored volumes and mute; anything but the exact strings written here is the default. */
export function readSound(storage: SaveStorage | null): SoundSettings {
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const volumes = { ...VOLUME_DEFAULTS };
  for (const v of VOLUMES) {
    const raw = read(VOLUME_KEYS[v]);
    if (raw !== null && raw.length <= 3 && VOLUME_TEXT.test(raw)) volumes[v] = Number(raw);
  }
  return { volumes, muted: read(MUTE_KEY) === '1' };
}

/** A volume as stored: 0–100 to the nearest 5 (anything else is clamped, NaN is 0). */
export function clampVolume(n: number): number {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n / 5) * 5)) : 0;
}

/** Stores one volume; where the browser refuses it, it still applies until reload. */
export function writeVolume(storage: SaveStorage | null, which: Volume, level: number): void {
  try {
    storage?.setItem(VOLUME_KEYS[which], String(clampVolume(level)));
  } catch {
    // Storage blocked or full.
  }
}

/** Stores the mute switch; where the browser refuses it, it still applies until reload. */
export function writeMute(storage: SaveStorage | null, on: boolean): void {
  try {
    storage?.setItem(MUTE_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

// Chatter (ID-085): how much survivors say in a fight. Only the exact strings written here
// count; anything else is Full.
export type ChatterLevel = 'off' | 'low' | 'full';
export const CHATTER_LEVELS: readonly ChatterLevel[] = ['off', 'low', 'full'];
export const CHATTER_KEY = 'idle-defender.chatter';

/** The stored chatter level, else Full. */
export function readChatter(storage: SaveStorage | null): ChatterLevel {
  let raw: string | null;
  try {
    raw = storage?.getItem(CHATTER_KEY) ?? null;
  } catch {
    return 'full';
  }
  return raw === 'off' ? 'off' : raw === 'low' ? 'low' : 'full';
}

/** Stores the level; where the browser refuses it, it still applies until reload. */
export function writeChatter(storage: SaveStorage | null, level: ChatterLevel): void {
  try {
    storage?.setItem(CHATTER_KEY, level);
  } catch {
    // Storage blocked or full.
  }
}

// The how-to-play card (ID-106): shown once, on a first launch. Only "1" counts as seen.
export const HOW_TO_SEEN_KEY = 'idle-defender.how-to-seen';

/** Whether the first-launch card has been shown in this browser. */
export function readHowToSeen(storage: SaveStorage | null): boolean {
  try {
    return storage?.getItem(HOW_TO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Marks the card shown; where the browser refuses it, it shows again next launch. */
export function writeHowToSeen(storage: SaveStorage | null): void {
  try {
    storage?.setItem(HOW_TO_SEEN_KEY, '1');
  } catch {
    // Storage blocked or full.
  }
}

// The Airstrike's one-time hint (ID-232): "Tap to aim · Hold for Auto", shown the first time
// the skill is in a fight. Only "1" counts as seen.
export const AIRSTRIKE_HINT_SEEN_KEY = 'idle-defender.airstrike-hint-seen';

/** Whether the Airstrike's hint has been shown in this browser. */
export function readAirstrikeHintSeen(storage: SaveStorage | null): boolean {
  try {
    return storage?.getItem(AIRSTRIKE_HINT_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Marks the hint shown; where the browser refuses it, it shows again next launch. */
export function writeAirstrikeHintSeen(storage: SaveStorage | null): void {
  try {
    storage?.setItem(AIRSTRIKE_HINT_SEEN_KEY, '1');
  } catch {
    // Storage blocked or full.
  }
}

// The Roster's folds (ID-256): Bench, On patrol and Details open or closed, kept in this
// browser. Only the exact string "1" means closed; anything else (missing, odd, a throwing
// store) is open.
export const ROSTER_FOLD_KEYS = {
  bench: 'idle-defender.roster-bench-closed',
  patrol: 'idle-defender.roster-patrol-closed',
  details: 'idle-defender.roster-details-closed',
} as const;

export type RosterFold = keyof typeof ROSTER_FOLD_KEYS;

/** Which Roster sections are closed (true) in this browser; read once. */
export function readRosterFolds(storage: SaveStorage | null): Record<RosterFold, boolean> {
  const closed = (fold: RosterFold): boolean => {
    try {
      return storage?.getItem(ROSTER_FOLD_KEYS[fold]) === '1';
    } catch {
      return false;
    }
  };
  return { bench: closed('bench'), patrol: closed('patrol'), details: closed('details') };
}

/** Keeps a section closed ("1") or open ("0"); where the browser refuses it, it is not kept. */
export function writeRosterFold(
  storage: SaveStorage | null,
  fold: RosterFold,
  closed: boolean,
): void {
  try {
    storage?.setItem(ROSTER_FOLD_KEYS[fold], closed ? '1' : '0');
  } catch {
    // Storage blocked or full.
  }
}

// The Research window's Logistics groups (ID-345): which are collapsed, kept in this browser (a UI
// setting, never in the save). One key holds a small JSON object of group id to boolean. The stored text
// is untrusted: it is read only if it is short, parses to a plain object, and every key is a known group
// id with a true or false value; anything else (an unknown or extra key, a string, a number, null, an
// array, a long or malformed value) reads as every group expanded, never part of it.
export const LOGISTICS_FOLDS_KEY = 'idle-defender.logistics-collapsed';
/** Longest stored text read (five groups with their ids come to about 90 characters). */
const FOLDS_MAX_CHARS = 200;

export type LogisticsFolds = Record<TechGroup, boolean>;

const allOpen = (): LogisticsFolds =>
  Object.fromEntries(TECH_GROUPS.map((g) => [g.id, false])) as LogisticsFolds;

/** Which Logistics groups are collapsed (true) in this browser; read once, all expanded by default. */
export function readLogisticsFolds(storage: SaveStorage | null): LogisticsFolds {
  let raw: string | null;
  try {
    raw = storage?.getItem(LOGISTICS_FOLDS_KEY) ?? null;
  } catch {
    return allOpen();
  }
  if (raw === null || raw.length > FOLDS_MAX_CHARS) return allOpen();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return allOpen();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return allOpen();
  const known = new Set<string>(TECH_GROUPS.map((g) => g.id));
  const keys = Object.keys(parsed);
  if (keys.length > known.size || keys.some((k) => !known.has(k))) return allOpen();
  const out = allOpen();
  for (const g of TECH_GROUPS) {
    if (!Object.hasOwn(parsed, g.id)) continue;
    const value: unknown = (parsed as Record<string, unknown>)[g.id];
    if (typeof value !== 'boolean') return allOpen();
    out[g.id] = value;
  }
  return out;
}

/** Keeps the collapsed groups; where the browser refuses it, they are not kept. */
export function writeLogisticsFolds(storage: SaveStorage | null, folds: LogisticsFolds): void {
  try {
    storage?.setItem(LOGISTICS_FOLDS_KEY, JSON.stringify(folds));
  } catch {
    // Storage blocked or full.
  }
}
