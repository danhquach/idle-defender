import {
  BOSSES,
  ELITE,
  ENEMIES,
  ENEMY_MIX,
  HORROR,
  HORROR_ABILITIES,
  SWARM,
  THEME,
  THEMES,
  WAVE_GROWTH,
  type BossSkill,
  type EnemyKind,
  type HorrorAbility,
  type ThemeId,
} from './data.ts';

function whole(name: string, n: number): void {
  if (!Number.isInteger(n) || n < 1)
    throw new RangeError(`${name}: expected a whole number >= 1, got ${n}`);
}

/** Waves in a horde: 5, one more every second horde, at most 10. */
export function waveCount(hordeNumber: number): number {
  whole('waveCount', hordeNumber);
  return Math.min(10, 5 + Math.floor((hordeNumber - 1) / 2));
}

/**
 * Enemies in a wave: +4 per wave, ×`WAVE_GROWTH.rate` per horde; under the horde-only
 * build's `harder` rules only up to Horde `WAVE_GROWTH.until` (ID-102).
 */
export function waveSize(hordeNumber: number, wave: number, harder = false): number {
  whole('waveSize', hordeNumber);
  whole('waveSize', wave);
  const grown = (harder ? Math.min(hordeNumber, WAVE_GROWTH.until) : hordeNumber) - 1;
  return Math.round((8 + 4 * (wave - 1)) * WAVE_GROWTH.rate ** grown);
}

/** Enemy HP's growth per horde (design §9; 1.15 before ID-020). */
export const HP_GROWTH = 1.17;

/**
 * Enemy HP's factor in the full game's Hordes 1, 2 and 3 on top of the growth (ID-097), so
 * the first hordes are sure wins; 1 from Horde 4 on.
 */
const EARLY_HP: readonly number[] = [1, 0.9, 0.85];

/** The full game's HP factor for a horde: `HP_GROWTH` per horde, eased by `EARLY_HP` in Hordes 1–3. */
export const baseScale = (hordeNumber: number): number =>
  (EARLY_HP[hordeNumber - 1] ?? 1) * HP_GROWTH ** (hordeNumber - 1);

/**
 * Enemy HP: ×1.10 per wave, and ×`scale` for the horde: `HP_GROWTH` per horde by default,
 * eased by `EARLY_HP` in Hordes 1–3 (the horde-only build has its own curve, ID-066).
 */
export function enemyHp(
  kind: EnemyKind,
  hordeNumber: number,
  wave: number,
  scale: number = baseScale(hordeNumber),
): number {
  whole('enemyHp', hordeNumber);
  whole('enemyHp', wave);
  return Math.round(ENEMIES[kind].hp * 1.1 ** (wave - 1) * scale);
}

/**
 * Each kind's share of a wave in Horde `hordeNumber` (design §9); Shamblers take the rest.
 * A `swarm` wave (ID-099) has `SWARM.runners` times the Runners.
 */
export function waveMix(hordeNumber: number, swarm = false): [EnemyKind, number][] {
  whole('waveMix', hordeNumber);
  const mix: [EnemyKind, number][] = [];
  for (const [kind, m] of Object.entries(ENEMY_MIX) as [
    EnemyKind,
    { from: number; share: number },
  ][]) {
    if (hordeNumber >= m.from) {
      mix.push([kind, kind === 'runner' && swarm ? m.share * SWARM.runners : m.share]);
    }
  }
  const rest = 1 - mix.reduce((sum, [, share]) => sum + share, 0);
  return [['shambler', rest], ...mix];
}

/** The kind a roll in `[0, 1)` picks from Horde `hordeNumber`'s mix (a swarm wave's, `swarm`). */
export function kindFor(hordeNumber: number, roll: number, swarm = false): EnemyKind {
  let left = roll;
  const mix = waveMix(hordeNumber, swarm);
  for (const [kind, share] of mix) {
    if (left < share) return kind;
    left -= share;
  }
  return mix[mix.length - 1]![0];
}

/**
 * Whether a mode's horde `local` is a themed one (ID-238): from `THEME.from`, the middle of
 * each boss cycle (15, 25, 35, ...). The modes' offsets (50, 100) keep the parity, so it is
 * the effective horde's too.
 */
export const isThemed = (local: number): boolean =>
  Number.isInteger(local) && local >= THEME.from && local % HORROR.every === HORROR.every / 2;

/** Each kind's share of a themed wave (ID-238): the theme's kind, Shamblers for the rest. */
export function themeMix(theme: ThemeId): [EnemyKind, number][] {
  const { kind, share } = THEMES[theme];
  return [
    ['shambler', 1 - share],
    [kind, share],
  ];
}

/** The kind a roll in `[0, 1)` picks from a themed wave's mix (as `kindFor`). */
export function themeKind(theme: ThemeId, roll: number): EnemyKind {
  const { kind, share } = THEMES[theme];
  return roll < 1 - share ? 'shambler' : kind;
}

/**
 * How a themed wave keeps a plain wave's total HP and XP (ID-238): its enemies come
 * `count` times as many as the plain wave's, each with `hp` times the HP and a kill paying
 * `xp` times the XP (a rate of the whole, see `killXp` in horde.ts). `count` is the ratio of
 * the plain mix's mean base HP to the theme's, at most `THEME.maxCount`; past that cap each
 * enemy's HP takes the rest. `n` is the horde's strength, `swarm` a swarm wave (its plain
 * mix has twice the Runners).
 */
export interface ThemeScale {
  count: number;
  hp: number;
  xp: number;
}

const scales = new Map<string, ThemeScale>();

export function themeScale(theme: ThemeId, n: number, swarm: boolean): ThemeScale {
  const key = `${theme}:${n}:${swarm}`;
  const known = scales.get(key);
  if (known) return known;
  const mean = (mix: [EnemyKind, number][], of: (k: EnemyKind) => number): number =>
    mix.reduce((sum, [kind, share]) => sum + share * of(kind), 0);
  const plain = waveMix(n, swarm);
  const themed = themeMix(theme);
  const ratio = mean(plain, (k) => ENEMIES[k].hp) / mean(themed, (k) => ENEMIES[k].hp);
  const count = Math.min(ratio, THEME.maxCount);
  const out = {
    count,
    hp: ratio / count,
    xp: mean(plain, (k) => ENEMIES[k].xp) / (count * mean(themed, (k) => ENEMIES[k].xp)),
  };
  scales.set(key, out);
  return out;
}

/**
 * The ability of Horde `hordeNumber`'s Mutated Horror, or null when it is no boss horde
 * (design §9): every `HORROR.every`th horde, the abilities taken in turn.
 */
export function horrorAbility(hordeNumber: number): HorrorAbility | null {
  whole('horrorAbility', hordeNumber);
  if (hordeNumber % HORROR.every !== 0) return null;
  return HORROR_ABILITIES[(hordeNumber / HORROR.every - 1) % HORROR_ABILITIES.length]!;
}

/**
 * A boss or mini-boss a horde brings (ID-099): its kind, skills, the stage it comes with (the
 * wave of the full game, the clock's stage on the clock: its HP is that stage's), its HP as a
 * multiple of its kind's, and whether it is an elite (a mini-boss) rather than a Mutated Horror.
 * `at` is the seconds into a timed horde's clock it comes at (ID-336), set when the horde starts.
 */
export interface BossSpec {
  kind: EnemyKind;
  skills: BossSkill[];
  stage: number;
  hp: number;
  elite: boolean;
  at?: number;
}

/**
 * The bosses and mini-boss Horde `hordeNumber` brings, fixed by its number so a replay
 * meets the same ones. The full game: a boss horde's one Horror with its one ability
 * (ID-024). `harder` (the horde-only build, ID-099): `BOSSES` Horrors with two skills each,
 * or on an odd horde from `ELITE.from` one elite in the middle wave, and from `ELITE.more`
 * one more in the last wave (ID-128).
 */
export function hordeBosses(hordeNumber: number, harder: boolean): BossSpec[] {
  whole('hordeBosses', hordeNumber);
  const last = waveCount(hordeNumber);
  const ability = horrorAbility(hordeNumber);
  if (!harder) {
    return ability ? [{ kind: 'horror', skills: [ability], stage: last, hp: 1, elite: false }] : [];
  }
  if (ability) {
    const k = hordeNumber / HORROR.every;
    const set = BOSSES.sets[(k - 1) % BOSSES.sets.length]!;
    return set.slice(0, Math.min(k, BOSSES.max)).map((pair) => ({
      kind: 'horror' as const,
      skills: [...pair],
      stage: last,
      hp: BOSSES.hp,
      elite: false,
    }));
  }
  const elite = (i: number, stage: number): BossSpec => ({
    kind: ELITE.kinds[i % ELITE.kinds.length]!,
    skills: [ELITE.skills[i % ELITE.skills.length]!],
    stage,
    hp: ELITE.hp,
    elite: true,
  });
  const out: BossSpec[] = [];
  // ID-163: Horde `preview.horde` brings the first elite's kind and skill early, at
  // `preview.hp` times its kind's HP, in its last wave, so the wall is threatened before
  // Horde 5's full elite.
  if (hordeNumber === ELITE.preview.horde) out.push({ ...elite(0, last), hp: ELITE.preview.hp });
  if (hordeNumber >= ELITE.from && hordeNumber % 2 === 1) {
    out.push(elite((hordeNumber - ELITE.from) / 2, Math.ceil(last / 2)));
  }
  // ID-128: one more with the last wave, its kind and skill the next in turn after the
  // middle wave's, so an odd horde's two differ in kind.
  if (hordeNumber >= ELITE.more)
    out.push(elite(Math.floor((hordeNumber - ELITE.from) / 2) + 1, last));
  return out;
}

/**
 * Whether wave `wave` of horde-only Horde `hordeNumber` is a swarm wave (ID-099, `SWARM`):
 * its share of the waves (at least one), spread evenly back from the last wave, which is
 * always one (ID-102: counted from wave 1 before, so a growing share slid them onto
 * smaller waves and a horde could bring less than the one before).
 */
export function swarmWave(hordeNumber: number, wave: number): boolean {
  whole('swarmWave', hordeNumber);
  whole('swarmWave', wave);
  if (hordeNumber < SWARM.from) return false;
  const waves = waveCount(hordeNumber);
  const share = Math.min(SWARM.cap, SWARM.share + SWARM.growth * (hordeNumber - SWARM.from));
  const count = Math.max(1, Math.floor(waves * share + 1e-9));
  for (let i = 0; i < count; i++) if (wave === waves - Math.round((i * waves) / count)) return true;
  return false;
}

/** Fight XP needed to go from `level` to the next. */
export function xpToNext(level: number): number {
  whole('xpToNext', level);
  return Math.round(10 * 1.4 ** (level - 1));
}
