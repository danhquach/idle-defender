// The full game's wave pacing (ID-171, ID-342): how fast a horde's enemies come, in one place.
// The horde-only build's timed hordes run on a clock instead (`timedhorde.ts`). Pure.

/** How a horde's waves come. */
export interface Pace {
  /** Seconds between two spawns. */
  readonly interval: number;
  /** Seconds of quiet before each wave after the first. */
  readonly break: number;
}

/**
 * The full game's pacing, every horde (design §9). The next wave comes once the field is
 * clear (no overlap); the last wave is always cleared to win.
 */
export const FULL_PACE: Pace = { interval: 0.8, break: 3 };
