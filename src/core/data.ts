// Every M1 number lives here. Each is a design starting point (docs/design.md),
// tuned in play, never scattered through the simulation.

/** Fixed simulation step in seconds: results never depend on frame rate. */
export const STEP = 1 / 30;

/** The open field: `x` runs 0…right (camp left, horde from the right), `y` 0…height. */
export const FIELD = { right: 1600, height: 800 } as const;

/** The camp line: an enemy inside the camp with no defender to hit waits here. */
export const CAMP = { x: 120 } as const;
/** Wall thickness along `x`; a layer's wall spans `[x, x + depth]`. */
export const WALL = { depth: 20 } as const;
/** Segments per layer, top to bottom; row `r` covers `y` in `[r, r + 1) * SEGMENT_HEIGHT`. */
export const SEGMENTS = 10;
export const SEGMENT_HEIGHT = FIELD.height / SEGMENTS;
/** The starting layer's gate row and tower rows (design §11): the gate near the middle. */
export const START_BASE = { gate: 5, towers: [4, 6] } as const;

// --- Horde-only build (ID-066): one loop, fight a horde → result → next horde. ---
/**
 * The one switch for the horde-only build: the world map, patrols, the build panel,
 * research, the workbench, the camp level and the perk screen can't be reached, and a
 * new game is the horde-only preset. Their code and state stay, to come back later.
 */
export const HORDE_ONLY = true;
/**
 * The most survivors in the squad, one per slot on the firing line; one more joins after
 * each first clear until the camp has this many (ID-147: the rest wait on the bench).
 */
export const SQUAD_CAP = 6;
/**
 * New survivors once the camp has `SQUAD_CAP` (ID-147), starting points: each first clear has
 * `chance` that one joins, and then `second` that another comes with them. A replay win that
 * drops a gun has `replay` that one joins, at any camp size, never a second (ID-170). The
 * camp stops growing at `max` survivors, so a save stays bounded.
 */
export const SQUAD_JOIN = { chance: 0.15, second: 0.2, replay: 0.05, max: 40 } as const;
/**
 * Combining survivors (ID-170), starting points: the keeper takes in a survivor of the same
 * profession and gains `share` of their lifetime XP, at least `minLevels` level-ups' worth
 * from level 1 (so a fresh Lv 1 joiner still counts). The one taken in leaves the camp.
 */
export const SURVIVOR_COMBINE = { share: 0.5, minLevels: 1 } as const;
/**
 * Hordes a survivor rests after a won fight (ID-147, ID-155): `downed` if they dropped to 0
 * HP; anyone who ends it standing, at any HP, rests none. A lost fight rests nobody
 * (everyone is down by then). Rest counts down one per horde played, won or lost; `max` is
 * the most a survivor can owe. ID-155 dropped ID-147's 2 hordes for the downed and 1 for
 * under 25% HP: a win left most of the squad resting.
 */
export const INJURY_REST = {
  downed: 1,
  max: 1,
} as const;
/** Treating a resting survivor between hordes (ID-220): the Medicine it uses ends the whole rest. */
export const TREAT = { medicine: 1 } as const;
/** The most a v19–v21 save's survivor could rest (ID-147); such a rest loads cut to `INJURY_REST.max`. */
export const OLD_REST_MAX = 2;
/**
 * Paramedics patch up the downed (ID-155), starting points. Each Paramedic in the camp (squad
 * or bench, resting or not, the downed one too) has `base` points plus `level` × P / (P +
 * `LEVEL_HALF`), P = level − 1 (20 at level 1, 30 at 21, never 40); they all add up. After a
 * win each downed survivor has the camp's points as a % chance, at most `chance`, to skip
 * their rest: they fight the next horde at `hp` of max HP plus `over` of a % for each point
 * past `from`, at most `hpCap`, and at full HP after it.
 */
export const PATCH_UP = {
  base: 20,
  level: 20,
  chance: 0.8,
  hp: 0.5,
  from: 80,
  over: 0.5,
  hpCap: 0.8,
} as const;
/**
 * Mid-fight swaps (ID-148), starting points: a survivor on the line who drops under `below`
 * of their max HP (still standing) pulls back, and a fit bench survivor takes their slot.
 * At most `max` a fight. The newcomer runs in from `from` px behind the slot at `run`× the
 * walk; the hurt one limps back at `limp`× the walk until `away` px behind it. The fight's
 * view shows `from` px behind the line, so both are seen (ID-148).
 */
export const MID_SWAP = {
  below: 0.2,
  max: 3,
  from: 70,
  run: 1.75,
  limp: 0.5,
  away: 100,
} as const;
/**
 * The horde-only firing line (ID-068): one row of `SQUAD_CAP` fixed slots on the ground,
 * `offset` behind the wall's `x` and spaced evenly top to bottom, where survivors stand
 * and shoot over the wall with `range` × their gun's range (a tower's, as before). `order`
 * is the slot each survivor takes, in join order: from the middle out, so a lone survivor
 * with a pistol reaches an enemy anywhere along the wall's front.
 */
export const SQUAD_LINE = { offset: -30, range: 1.25, order: [2, 3, 1, 4, 0, 5] } as const;
/**
 * The firing line's fill order for a squad of 7 or 8 (ID-179): slot indexes on a line of that
 * many, from the middle out as `SQUAD_LINE.order` does. A squad of `SQUAD_CAP` or fewer
 * uses `SQUAD_LINE.order` on the line of `SQUAD_CAP`.
 */
export const SQUAD_LINE_WIDE: Readonly<Record<7 | 8, readonly number[]>> = {
  7: [3, 2, 4, 1, 5, 0, 6],
  8: [3, 4, 2, 5, 1, 6, 0, 7],
};
/**
 * The horde-only spawn edge (ID-068): nearer the wall than `FIELD.right`, so the fight's
 * frame (from the firing line to here) zooms in on the wall, all ten rows in view.
 */
export const SQUAD_SPAWN_X = 1540;
/** The horde-only wall's tier (one layer, full HP every horde). */
export const SQUAD_WALL: Tier = 'concrete';
/**
 * Enemy HP's growth per horde in the horde-only build: `early` up to the squad's cap (each
 * win adds a survivor), then `late`: steep enough that every new horde asks for more Squad
 * Power than the last (ID-099; 1.03 before). The balance pass (ID-102) kept `late` at 1.06
 * and matched the gun level's step to it (`GUN_LEVEL_DAMAGE`), so farming can always
 * close the gap. A squad above `SQUAD_CAP` meets a steeper late stretch (`SQUAD_BIG_HP`).
 */
export const SQUAD_HP_GROWTH = { early: 1.2, late: 1.06 } as const;
/**
 * A bigger squad's late Normal (ID-224): a squad of `SQUAD_CAP_MAX` (8) meets enemy HP growing
 * `growth` a horde instead of `SQUAD_HP_GROWTH.late` over Hordes `from`+1 to `to` (31–50),
 * the bump reached at `to` held from there on (Nightmare, Hell); each bought slot in use takes
 * its share of the step (7: half), a squad of `SQUAD_CAP` or fewer none. At equal Squad Power
 * 6 and 8 win alike, but two slots are a cheap +33%, so a squad of 8 skipped late Normal; this
 * keeps it a little easier than 6, not a skip (×1.26 at Horde 50). Recommended Power counts it
 * too. Beyond Horde 50 it drifts from the gun level's step (ID-102), capped at that ×1.26.
 */
export const SQUAD_BIG_HP = { from: 30, to: 50, growth: 1.0725 } as const;
/**
 * The Research Center's HP ramp (ID-265): from Horde `from` to `to` a fight's enemy HP grows
 * by `factor` in all (geometrically, a step a horde), held from `to` on, so Nightmare and Hell
 * carry it too (it works on the effective horde). Tier 1 to 4 research makes fights easier, and
 * this keeps the reference player (`balance/refplayer.ts`, 65% of the Scrap earned spent on
 * research) where the unresearched player stood. It scales the fight only: Recommended Power
 * and `hordeHp` stay the bare player's, and the Wall Machine Gun's demand includes it.
 */
export const SQUAD_RESEARCH_HP = { from: 30, to: 40, factor: 1.08 } as const;
/**
 * Enemy HP's factor in horde-only Hordes 1, 2, … on top of the growth, the last one from
 * there on (ID-097, ID-102, ID-128): the first two are sure wins while the player learns
 * the cards; Horde 3 takes the growth in full and Horde 4 a step more (ID-163), each enemy
 * no tougher than Horde 5's, so the wall is threatened before Horde 5; Hordes 8 and 9
 * soften the step where Brutes join the mix, and Horde 10 the first boss, so the expected
 * squad wins them at the first try on most seeds. From Horde 7 on, waves no longer grow (`WAVE_GROWTH.until`), so their size moves into HP.
 */
export const SQUAD_EARLY_HP: readonly number[] = [
  0.8, 0.9, 1, 1.2, 1, 1, 1, 0.85, 0.75, 0.75, 1.15,
];
/**
 * Survivor XP for a horde-only win, as a multiple of the full game's (`DEFENDER_XP`). ID-366: 2 x 1.6,
 * a fight on the longer clock costs 1.58 times the seconds and the pay per played minute holds.
 */
export const SQUAD_XP_RATE = 3.2;
/**
 * The share of a fighter's horde XP each bench survivor gets (ID-206), win or loss:
 * 25% of the fighters' average, rounded down. Tune the bench's catch-up here.
 */
export const BENCH_XP_SHARE = 0.25;
/**
 * A difficulty mode above Normal (ID-218, `modes.ts`): Nightmare, then Hell. Normal is no
 * mode: it is the game as it was, with no mode saved.
 */
export type HigherMode = 'nightmare' | 'hell';
/**
 * The cards the difficulty modes unlock (ID-222): conditional and utility, each answering a
 * boss skill, never flat damage or HP; offered only in a higher mode, once unlocked.
 */
export type ModeCard =
  | 'suppressing-fire'
  | 'cauterise'
  | 'momentum'
  | 'gas-masks'
  | 'breaching-rounds'
  | 'adrenaline-rush';
/**
 * The card a mode's boss horde 10, 20 and 30 unlocks on its first clear (ID-222), for that
 * mode and every one above it. Read off the mode's saved progress, never stored.
 */
export const MODE_UNLOCKS: Readonly<Record<HigherMode, Readonly<Record<10 | 20 | 30, ModeCard>>>> =
  {
    nightmare: { 10: 'suppressing-fire', 20: 'cauterise', 30: 'momentum' },
    hell: { 10: 'gas-masks', 20: 'breaching-rounds', 30: 'adrenaline-rush' },
  };
/** Every mode card, in unlock order. */
export const MODE_CARDS: readonly ModeCard[] = [
  'suppressing-fire',
  'cauterise',
  'momentum',
  'gas-masks',
  'breaching-rounds',
  'adrenaline-rush',
];
/**
 * The campaign's goal (ID-127, design §11): each boss horde's first clear yields a radio
 * part, in this order; the last is the finale, whose win calls the evacuation, and play goes
 * on after it as Endless.
 */
export const RADIO_HORDES: readonly number[] = [10, 20, 30];
/** The finale (ID-127): the last radio part's boss horde. */
export const FINALE_HORDE = RADIO_HORDES.at(-1)!;
/** A card a boss horde's first clear adds to the horde-only card pool for good (ID-127). */
export const BOSS_UNLOCKS: Readonly<Record<number, ResearchCard>> = {
  10: 'hollow-points',
  20: 'field-repairs',
};
/**
 * The most weapons the horde-only stash holds (ID-067; 20 before ID-122); past it the
 * weakest is thrown away.
 */
export const STASH_CAP = 40;
/**
 * Scrap a horde-only win pays (ID-179), first clear or replay: `base` + `perHorde` × the
 * horde's number. ID-366: 1.6 times the old 10 + 5, as the longer clock costs 1.58 times a
 * fight's seconds. A loss pays nothing. A gun thrown away from a full stash is salvaged for
 * its rarity's `salvage` Scrap on top.
 */
export const SQUAD_SCRAP = { base: 16, perHorde: 8 } as const;
/**
 * Bought squad slots (ID-179), starting points: the Scrap price of each purchase in turn, so
 * the squad's cap goes `SQUAD_CAP` → +1 → +2 (6 → 7 → 8).
 */
export const SQUAD_SLOT_COSTS: readonly number[] = [500, 1200];
/**
 * Bought stash slots (ID-179), starting points: each purchase adds `add` slots and costs the
 * next of `costs` Scrap, so the stash goes `STASH_CAP` → 50 → … → 80 (40 → 80).
 */
export const STASH_SLOT = { add: 10, costs: [150, 250, 400, 600] } as const;
/** The most survivors the squad can hold once every slot is bought (ID-179). */
export const SQUAD_CAP_MAX = SQUAD_CAP + SQUAD_SLOT_COSTS.length;
/** The most guns the stash can hold once every slot is bought (ID-179). */
export const STASH_CAP_MAX = STASH_CAP + STASH_SLOT.add * STASH_SLOT.costs.length;
/**
 * Bonus guns on a horde-only win (ID-122), first clear or replay: after the win's drop,
 * `rolls` more tries, each `chance` to drop one more gun, its rarity by the horde's band
 * moved down one rarity (`bonusWeights`), so low grades come most.
 */
export const SQUAD_BONUS = { rolls: 2, chance: 0.5 } as const;
/**
 * Blueprints (ID-209), starting points (the PM's call): a won horde drops one (a gun type, no
 * rarity) at `chance`, at most one a horde, from its own random stream so the gun drops
 * never move; the most of one gun type held is `cap`; a blueprint turned away salvages for
 * `salvage` Scrap.
 */
export const BLUEPRINT = { chance: 0.15, cap: 99, salvage: 5 } as const;

/** What a world-map area can drop (ID-219). */
export type AreaLoot = 'weapon' | 'blueprint' | 'scrap' | 'medicine';
/** The world map's areas (ID-219), proposed, to tune. */
export const AREA_IDS = [
  'police',
  'military',
  'pharmacy',
  'hospital',
  'hardware',
  'electronics',
] as const;
export type AreaId = (typeof AREA_IDS)[number];
/** An area's danger (ID-219), fixed when it spawns on the map. */
export const DANGER_IDS = ['safe', 'risky', 'dangerous'] as const;
export type Danger = (typeof DANGER_IDS)[number];
/**
 * Each area (ID-219): its name, the loot it mostly drops and sometimes drops, extra gun rarity
 * steps (the Military depot's better guns) and the Medicine one find brings (from, to).
 */
export const AREAS: Readonly<
  Record<
    AreaId,
    {
      mostly: AreaLoot;
      sometimes: AreaLoot;
      rarity: number;
      medicine: readonly [number, number];
    }
  >
> = {
  police: {
    mostly: 'weapon',
    sometimes: 'scrap',
    rarity: 0,
    medicine: [1, 2],
  },
  military: {
    mostly: 'weapon',
    sometimes: 'blueprint',
    rarity: 1,
    medicine: [1, 2],
  },
  pharmacy: {
    mostly: 'medicine',
    sometimes: 'scrap',
    rarity: 0,
    medicine: [1, 2],
  },
  hospital: {
    mostly: 'medicine',
    sometimes: 'blueprint',
    rarity: 0,
    medicine: [2, 4],
  },
  hardware: {
    mostly: 'scrap',
    sometimes: 'blueprint',
    rarity: 0,
    medicine: [1, 2],
  },
  electronics: {
    mostly: 'blueprint',
    sometimes: 'scrap',
    rarity: 0,
    medicine: [1, 2],
  },
};
/**
 * Each danger (ID-219), proposed, to tune: trip `minutes`; the `drop` chance per member's roll;
 * gun rarity `steps` up from a replay at the best horde; `xp`, the share of a win's XP at the
 * best horde; `need`, the team power it asks for, in survivors at the best horde's Recommended
 * Power per squad survivor; `scrap`, one Scrap find as a share of that win's Scrap.
 */
export const DANGERS: Readonly<
  Record<
    Danger,
    {
      minutes: number;
      drop: number;
      steps: number;
      xp: number;
      need: number;
      scrap: number;
    }
  >
> = {
  safe: { minutes: 30, drop: 0.4, steps: 0, xp: 0.25, need: 1, scrap: 0.5 },
  risky: { minutes: 60, drop: 0.6, steps: 1, xp: 0.5, need: 2, scrap: 1 },
  dangerous: { minutes: 120, drop: 0.8, steps: 2, xp: 1, need: 3, scrap: 1.5 },
};
/**
 * Map patrols (ID-219), proposed, to tune: `areas` on the map; team size `min`–`max`; a find
 * is `mostly` times as likely as a `sometimes` one; the injury chance is `injury` / (1 + `k` ×
 * ratio²), ratio the team's power over the danger's need; a stronger team adds up to `dropBonus`
 * to each roll's chance (full at a ratio of 2), at most `dropMax`; the team's rating is Safe at
 * a ratio of `safeAt` or more, Risky at `riskyAt`, else Dangerous; Medicine is kept up to
 * `medicineMax`.
 */
export const MAP_PATROL = {
  areas: 4,
  min: 1,
  max: 4,
  mostly: 3,
  injury: 0.7,
  k: 3.25,
  dropBonus: 0.15,
  dropMax: 0.95,
  safeAt: 1.5,
  riskyAt: 0.75,
  medicineMax: 999,
} as const;
/**
 * The World map's Reroll (ID-252), proposed, to tune: the Scrap it costs is `share` of one win's
 * Scrap at the best horde beaten (`winScrap`), rounded up to `round`, at least `min`.
 */
export const MAP_REROLL = { share: 0.5, min: 10, round: 5 } as const;
/**
 * The most area draws a save counts (`WorldMap.drawn`); a draw past it clamps here and repeats
 * (unreachable in play: a draw happens per report or reroll).
 */
export const MAP_DRAWS_MAX = 1e9;
/**
 * Crafting a gun from a blueprint (ID-209), starting points (the PM's call): the Scrap put in
 * runs from `min` up in `steps` more steps of `step`. At `min` the rarity odds (percent) are
 * `from` (the horde drop's band); each extra step moves them evenly toward `to`, the most
 * Scrap's. Relic is only in `to`.
 */
export const CRAFT = {
  min: 20,
  step: 20,
  steps: 10,
  from: { rusty: 30, common: 45, military: 20, prototype: 5, relic: 0 },
  to: { rusty: 0, common: 20, military: 45, prototype: 30, relic: 5 },
} as const satisfies {
  min: number;
  step: number;
  steps: number;
  from: Record<BaseRarity, number>;
  to: Record<BaseRarity, number>;
};
/** The most guns a save counts as crafted: a crafted gun's uid is `f<n>`, n up to this. */
export const CRAFT_MADE_MAX = 99_999;
/** Stash guns of one base weapon and rarity that combine into one of the next rarity (ID-091). */
export const COMBINE_COUNT = 3;
/**
 * A horde-only win's weapon (ID-067, design §6 Gear): one every win, a gun picked evenly,
 * its rarity by the weights of the last band whose `from` the horde has reached.
 */
export const SQUAD_DROP: readonly { from: number; rarity: Record<BaseRarity, number> }[] = [
  { from: 1, rarity: { rusty: 50, common: 50, military: 0, prototype: 0, relic: 0 } },
  { from: 4, rarity: { rusty: 25, common: 45, military: 25, prototype: 5, relic: 0 } },
  { from: 7, rarity: { rusty: 10, common: 35, military: 35, prototype: 15, relic: 5 } },
  { from: 10, rarity: { rusty: 0, common: 25, military: 40, prototype: 25, relic: 10 } },
];
/**
 * A gun's level (ID-098): each level above 1 multiplies its base damage by 1 + this
 * (ID-102: compounding, matched to `SQUAD_HP_GROWTH.late`; 5% added a level before; a squad
 * above `SQUAD_CAP` meets steeper HP over Hordes 31–50, `SQUAD_BIG_HP`).
 */
export const GUN_LEVEL_DAMAGE = 0.06;
/**
 * A gun's upgrade steps (ID-208): +1 up to +`max`, each one bought with Scrap. A step adds
 * `damage` of the gun's base damage on top of its level and rarity (×(1 + `damage` × step));
 * reaching step `s` costs `cost` × `s` × the gun's level in Scrap. Starting points: the damage
 * and the cost per step are the PM's call.
 */
export const GUN_UPGRADE = { max: 5, damage: 0.04, cost: 10 } as const;
/**
 * The share of the Scrap a gun's upgrade steps cost that salvaging it pays back (ID-207), on
 * top of its rarity's `salvage`, rounded down. Combine inputs pay none. A starting point.
 */
export const UPGRADE_REFUND = 0.5;
/**
 * Squad Power and Recommended Power (ID-098). A survivor's power is their gun's sustained
 * dmg/s × (1 + `aim` × the level's spread cut) × (1 + `tough` × the level's extra HP
 * share) × `scale` (ID-146: the level bonus; Sharp Mind and Instinct before; Instinct's
 * damage near the wall had a `wall` term). A horde's Recommended Power is `rec.timed.k` × its
 * enemy HP over the clock's seconds (ID-102: the dmg/s it asks for; ID-341 put it on the clock),
 * fitted so a squad at it wins about half the time with the scripted player's cards and skills
 * (ID-128: an average build; with no cards before); × `rec.timed.early` in the first Hordes (sure
 * wins in Hordes 1 and 2; Hordes 3 and 4 (ID-163) put the campaign's squad at about 2.6× and
 * 2.2× it, closing in on Horde 5 in steps). A surge's HP is weighted `rec.timed.swarm` more
 * (ID-099): it comes twice as fast, so it asks for more dmg/s than its HP alone says. A boss
 * horde's is × `rec.timed.boss` (ID-102): its bosses' skills ask for more than their HP says.
 * Past the early table it is × `rec.timed.late` (ID-136): Heavy Rounds, unlocked by Horde 10's
 * boss, became an epic trade-off, so the card build there is weaker. Amber is within `close`
 * below it. ID-342: the wave path's own fit (`rec.k`, `early`, `late`, `swarm`, `boss`) went with it.
 */
export const POWER = {
  aim: 0.5,
  tough: 0.5,
  scale: 10,
  rec: {
    /**
     * Recommended Power's fit on the clock (ID-341): `k`, the `early` hordes' own factors, `late` after
     * them, `swarm`, `boss`. Refitted by the balance pass; `boss` is 0.82 with `TIMED.bossAt` 117, `bossHp` 0.4 and the bosses 35 s apart (ID-364). ID-366: the 150 s / 210 s clock, `TIMED.clockHp` and the last surge refit `k` (3 to 6), `boss` (1.5 to 1.06) and `early` Hordes 1-3, 6-10 so the number shown stays today's, within a few percent (Normal 10/30/50: 2,234 / 15,904 / 61,214).
     * ID-365: #736 left Recommended at those numbers while plain hordes got `clockHp` 0.6 and boss hordes 0.85, so it over-asked on boss hordes and Hordes 9-15 and under-asked on plain Hordes 16-49 (1-9 of 20 won at 1.0x); `late` 0.96 to 1.12, `boss` 1.06 to 0.82 and `early` Hordes 9, 10, 15 (1.56 / 1.16 / 1.4 to 1.36 / 1.39 / 1.22; Horde 9 must stay at 1.33 or more or it dips under Horde 8) put it back to about a coin flip. Recommended only: no fight moves.
     * ID-360: Hordes 1-8 are refitted so each step of Recommended is at most 2x (the old table jumped 4.6x at
     * Horde 3 and was flat over Hordes 5-8 while squads doubled); no fight moves, only what the HUD, the patrols
     * and the tests read. ID-364: with boss 1.5 no Normal step is over 2x (Horde 30 is 1.784). ID-366: the largest Normal step is Horde 4's 1.978 (136 to 271).
     */
    timed: {
      k: 6,
      early: [
        1, 0.72, 0.99, 1.2, 0.82, 1.3, 1.25, 1.35, 1.36, 1.39, 1.25, 1.25, 1.25, 1.25, 1.22,
      ] as number[],
      late: 1.12,
      /** `late` compounds by this a horde past the last `early` horde (1 = flat, as the wave path's): the clock's difficulty rises faster than its HP does. */
      rise: 1,
      swarm: 2,
      boss: 0.82,
    },
  },
  close: 0.15,
  /**
   * Each gun's worth in Squad Power next to the rifle's (ID-247): paper dmg/s ignores reach
   * and cone, the reload share of a cycle, and few big bullets, so a shotgun's dmg/s on paper
   * takes about half as many wins as a rifle's. Measured as the one-gun squad's power at
   * which it holds the horde (6 of 10 seeds) over the all-rifle squad's, geometric mean of
   * Nightmare 9, Hell 1 and Normal 20, rounded: rifle 1, sniper 0.85, LMG 0.74, shotgun 0.47.
   * Fitted on scripted-player squads at gun-level parity, not on per-rarity rolls. Only Squad
   * Power and the scripted player's gun choice read it; the DPS labels stay paper dmg/s.
   */
  gun: {
    rifle: 1,
    smg: 0.94,
    assault: 0.92,
    pistol: 0.9,
    handcannon: 0.9,
    sniper: 0.85,
    lmg: 0.74,
    cartridge: 0.64,
    machinepistol: 0.61,
    shotgun: 0.47,
  } satisfies Record<GunBase, number>,
} as const;
/**
 * The injury band before a horde (ID-155): how many survivors a win is likely to cost, read
 * from Squad Power over Recommended Power. Few at `few` times it or more, some at `some` or
 * more, else heavy. Measured (16 campaigns to Horde 18, 607 wins): downed per win 0.03 at
 * 2.5× and up, 0.38 at 2–2.5×, 0.71 at 1.8–2×, 0.95 at 1.6–1.8×, 1.25 at 1.4–1.6×; at 1.6×
 * and under, 1 win in 3 downs two or more.
 */
export const INJURY_BAND = { few: 2, some: 1.6 } as const;
/**
 * Active skills in the horde-only build (ID-100, farming design Part 3): up to `max`
 * picked before each horde; one picked alone works `solo` times as hard (same cooldown).
 */
export const SQUAD_SKILLS = { max: 2, solo: 2 } as const;

/** The skills a new game starts with picked (ID-100); Flashbang and Molotov before ID-139. */
export const START_SKILLS: readonly SkillId[] = ['airstrike'];

/**
 * Farming beaten hordes (ID-098, design §11 Farming): a replay more than `farOff` hordes
 * below the highest beaten pays `farXp` of the XP; a loss pays `lossXp` of what a win of
 * that horde would, for each share of the waves cleared. Each replay win whose drop is no
 * upgrade adds 1 to the bad-luck count, and each count moves `badLuckStep` points of
 * rarity weight up one band; at `guarantee` the next replay drop is a sure upgrade.
 */
export const FARM = {
  farOff: 3,
  farXp: 0.5,
  lossXp: 0.25,
  badLuckStep: 5,
  guarantee: 5,
  // The most replay wins kept (a replay drop's uid is `r` and up to 6 digits): past it, a
  // replay pays XP and drops nothing.
  maxReplays: 999_999,
  // How many hordes above a replay "Farm Horde N+" looks through.
  search: 50,
} as const;

/** A Shambler's body radius, and a defender's: the default body size. */
export const ENEMY_RADIUS = 12;
/** Most a crowded enemy is pushed aside per second. */
export const SEPARATION_SPEED = 60;
/** How close to a wall an enemy must be to slide toward a broken segment. */
export const GAP_SENSE = 200;

// --- Professions (M4). The loadout decides the profession; design §6. ---

export type Profession = 'gunner' | 'ripper' | 'engineer';

/** How a gun's bullets look in flight (design §15): a streak `length` px behind the slug, in `colour`. */
export interface Tracer {
  readonly length: number;
  readonly colour: string;
}
/**
 * A gun shoots within `range` (× the post's multiplier), `magazine` rounds between
 * reloads of `reload` s. Each round is `pellets` bullets of `damage` each; they fly at
 * `speed` px/s, each turned off the aim by up to `spread` degrees either way (design §6
 * Ballistics), go through `pierce` enemies, and look like `tracer`. A sidearm goes in
 * either slot and suits everyone; a specialised gun is primary only and suits Gunners
 * (design §6 Loadout).
 */
export interface Gun {
  readonly kind: 'sidearm' | 'gun';
  readonly damage: number;
  readonly fireInterval: number;
  readonly range: number;
  readonly magazine: number;
  readonly reload: number;
  readonly speed: number;
  readonly spread: number;
  readonly pellets: number;
  readonly pierce: number;
  readonly tracer: Tracer;
  /**
   * Burst fire (ID-135, the Carbine): `rounds` shots `gap` s apart, then a pause, so the
   * average time a shot stays `fireInterval` (every dmg/s figure holds).
   */
  readonly burst?: { readonly rounds: number; readonly gap: number };
  /**
   * Loaded shell by shell (ID-135, the Pump Shotgun): `reload` is a full magazine's time,
   * one shell at a time; it fires mid-load only at an enemy near the wall.
   */
  readonly shells?: true;
}
/** A blade (secondary) strikes within `reach` of its holder's post; never from a tower. */
export interface Blade {
  readonly kind: 'blade';
  readonly damage: number;
  readonly fireInterval: number;
  readonly reach: number;
}
/**
 * A tool (secondary) strikes weakly within `reach` and mostly repairs: `repair` HP/s
 * of its holder's layer (their row ±1); it speeds up defenders within `buffRadius` by
 * `ENGINEER_BUFF`.
 */
export interface Tool {
  readonly kind: 'tool';
  readonly damage: number;
  readonly fireInterval: number;
  readonly reach: number;
  readonly repair: number;
  readonly buffRadius: number;
}
export type Weapon = Gun | Blade | Tool;

export const WEAPONS = {
  pistol: {
    kind: 'sidearm',
    damage: 6.2,
    fireInterval: 0.6,
    range: 600,
    magazine: 10,
    reload: 1.5,
    speed: 1800,
    spread: 2.5,
    pellets: 1,
    pierce: 0,
    tracer: { length: 12, colour: '#ffd36a' },
  },
  smg: {
    kind: 'gun',
    damage: 4.5,
    fireInterval: 0.17,
    range: 480,
    magazine: 30,
    reload: 1.6,
    speed: 1600,
    spread: 3.5,
    pellets: 1,
    pierce: 0,
    tracer: { length: 10, colour: '#ffd36a' },
  },
  // Shown as the Carbine since ID-135 (the id stays, so saves load).
  rifle: {
    kind: 'gun',
    damage: 7,
    fireInterval: 0.4,
    range: 750,
    magazine: 21,
    reload: 2,
    speed: 2200,
    spread: 1,
    pellets: 1,
    pierce: 0,
    tracer: { length: 16, colour: '#ffe08a' },
    burst: { rounds: 3, gap: 0.08 },
  },
  // Shown as the Pump Shotgun since ID-135. ID-199: four heavy pellets in a tighter cone
  // and a slower load (6 × 7 every 3.6 s out-damaged every gun on paper).
  shotgun: {
    kind: 'gun',
    damage: 10,
    fireInterval: 0.8,
    range: 350,
    magazine: 6,
    reload: 5.4,
    speed: 1400,
    spread: 9,
    pellets: 4,
    pierce: 0,
    tracer: { length: 8, colour: '#ffc04a' },
    shells: true,
  },
  lmg: {
    kind: 'gun',
    damage: 6.5,
    fireInterval: 0.22,
    range: 500,
    magazine: 80,
    reload: 5,
    speed: 2000,
    spread: 6,
    pellets: 1,
    pierce: 0,
    tracer: { length: 14, colour: '#ffb347' },
  },
  sniper: {
    kind: 'gun',
    // ID-199: +10% (35 → 38) as the shotguns came down. ID-233: 38 → 50, so its dmg/s
    // matches the LMG's and its big hits pay off on armour, heavies and bosses.
    damage: 50,
    fireInterval: 2,
    range: 1100,
    magazine: 5,
    reload: 3.5,
    speed: 3000,
    spread: 0.5,
    pellets: 1,
    pierce: 0,
    tracer: { length: 24, colour: '#fff3c4' },
  },
  // ID-135: two owned sidearms (never free like the pistol) and two more specialised guns.
  handcannon: {
    kind: 'sidearm',
    // ID-233: 20 → 28, so its dmg/s matches the Machine Pistol's and the Cartridge's.
    damage: 28,
    fireInterval: 1,
    range: 500,
    magazine: 6,
    reload: 2.5,
    speed: 2000,
    spread: 0.75,
    pellets: 1,
    pierce: 0,
    tracer: { length: 16, colour: '#ffc04a' },
  },
  machinepistol: {
    kind: 'sidearm',
    damage: 3.5,
    fireInterval: 0.08,
    range: 380,
    magazine: 16,
    reload: 1.6,
    speed: 1600,
    spread: 9,
    pellets: 1,
    pierce: 0,
    tracer: { length: 8, colour: '#ffd36a' },
  },
  assault: {
    kind: 'gun',
    damage: 8.8, // ID-199: +10% (was 8)
    fireInterval: 0.35,
    range: 500,
    magazine: 30,
    reload: 2.2,
    speed: 2100,
    spread: 2,
    pellets: 1,
    pierce: 0,
    tracer: { length: 14, colour: '#ffe08a' },
  },
  cartridge: {
    kind: 'gun',
    damage: 3.5,
    fireInterval: 0.6,
    range: 380,
    magazine: 8,
    reload: 3.5, // ID-199: 2.5 s matched the LMG's dmg/s
    speed: 1400,
    spread: 12,
    pellets: 6,
    pierce: 0,
    tracer: { length: 8, colour: '#ffc04a' },
  },
  knife: { kind: 'blade', damage: 10, fireInterval: 0.5, reach: 50 },
  toolkit: {
    kind: 'tool',
    damage: 4,
    fireInterval: 0.6,
    reach: 50,
    repair: 3,
    buffRadius: 100,
  },
} as const satisfies Record<string, Weapon>;
export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
/** Free, unlimited Common weapons, held by id; every other weapon is an owned item (design §6 Gear). */
export const FREE_WEAPONS = ['pistol', 'knife', 'toolkit'] as const satisfies readonly WeaponId[];
export type FreeWeaponId = (typeof FREE_WEAPONS)[number];

// --- Gear (M4): owned weapons of a rarity with rolled affixes; design §6 Gear. ---

/** The five rarities the drop, craft and patrol tables are written for (Rusty to Relic). */
export type BaseRarity = 'rusty' | 'common' | 'military' | 'prototype' | 'relic';
/** What a gun may be: the five base rarities, and the two grades above Relic (ID-303, ID-304). */
export type Rarity = BaseRarity | 'legendary' | 'mythic';
/**
 * `power` multiplies damage (and a tool's repair), `affixes` is how many it rolls
 * (fewer when its kind fits fewer), `salvage` the Scrap it turns into when the
 * armoury is full.
 */
export const RARITIES = {
  rusty: { power: 0.8, affixes: 0, salvage: 5 },
  common: { power: 1, affixes: 0, salvage: 10 },
  military: { power: 1.15, affixes: 1, salvage: 25 },
  prototype: { power: 1.3, affixes: 2, salvage: 50 },
  relic: { power: 1.5, affixes: 3, salvage: 100 },
  legendary: { power: 1.8, affixes: 4, salvage: 250 },
  mythic: { power: 2.1, affixes: 5, salvage: 600 },
} as const satisfies Record<Rarity, { power: number; affixes: number; salvage: number }>;
/** The five base rarities, lowest first: what every five-cell table loops over. */
export const BASE_RARITY_ORDER: readonly BaseRarity[] = [
  'rusty',
  'common',
  'military',
  'prototype',
  'relic',
];
/** Every rarity, lowest first (ID-303: Legendary and Mythic after Relic). */
export const RARITY_ORDER: readonly Rarity[] = [...BASE_RARITY_ORDER, 'legendary', 'mythic'];
/** Auto Salvage's settings above Off (ID-318): each turns new guns of that rarity or lower into Scrap; a rarity name, so the order is `RARITY_ORDER`'s. */
export const AUTO_SALVAGE = ['rusty', 'common', 'military'] as const;
export type AutoSalvage = (typeof AUTO_SALVAGE)[number];
/**
 * The gun grades above Relic (ID-303, ID-304), each switched on by a Research Center node (`node`).
 * A win's gun drop rolls one extra, upgrade-only draw per gun place: Legendary from effective
 * horde `from` on at `chance`; Mythic on boss hordes only at `chance`, and only with both nodes.
 * A combine of `COMBINE_COUNT` guns of the grade before makes one. Starting points.
 */
export const GRADES = {
  legendary: { node: 'grade-legendary', chance: 0.005, from: 10 },
  mythic: { node: 'grade-mythic', chance: 0.002 },
} as const;
export type GradeId = keyof typeof GRADES;
/**
 * A horde-only Pistol drop's lowest rarity (ID-135): every survivor has a free Common one,
 * so a dropped one is at least Military.
 */
export const PISTOL_DROP_FLOOR: Rarity = 'military';

export type AffixId =
  | 'damage'
  | 'fireRate'
  | 'magazine'
  | 'reload'
  | 'pierce'
  | 'repair'
  | 'crit'
  | 'critDamage'
  | 'closeDamage'
  | 'cone'
  | 'pellets'
  | 'bossDamage';
type WeaponKind = Weapon['kind'];
const GUNS: readonly WeaponKind[] = ['sidearm', 'gun'];
/** The weapons that shoot: the sidearms (the free pistol, ID-135's two) and the specialised guns. */
export type GunBase =
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'lmg'
  | 'sniper'
  | 'handcannon'
  | 'machinepistol'
  | 'assault'
  | 'cartridge';
/** An affix's roll range, [min, max]. */
interface Range {
  readonly min: number;
  readonly max: number;
}
/**
 * Each affix rolls a whole number in [min, max]: a percent, or for pierce and pellets
 * the extra enemies or pellets. `kinds` are the weapons it fits. A role affix (ID-101)
 * also names the only `bases` that roll it; a general affix that is also a gun's role
 * affix rolls that gun's `role` range instead.
 */
export const AFFIXES = {
  damage: { min: 5, max: 15, kinds: ['sidearm', 'gun', 'blade', 'tool'] },
  fireRate: { min: 5, max: 15, kinds: ['sidearm', 'gun', 'blade', 'tool'] },
  magazine: {
    min: 20,
    max: 50,
    kinds: GUNS,
    role: { lmg: { min: 40, max: 80 }, machinepistol: { min: 50, max: 100 } },
  },
  reload: { min: 10, max: 25, kinds: GUNS },
  pierce: { min: 1, max: 1, kinds: GUNS, role: { sniper: { min: 1, max: 2 } } },
  repair: { min: 10, max: 25, kinds: ['tool'] },
  // Role affixes (ID-101): percent points of crit chance; crit damage's share added to ×2.
  crit: { min: 3, max: 8, kinds: GUNS, bases: ['pistol', 'rifle', 'assault', 'lmg'] },
  critDamage: { min: 20, max: 50, kinds: GUNS, bases: ['rifle'] },
  closeDamage: { min: 10, max: 25, kinds: GUNS, bases: ['smg'] },
  cone: { min: 20, max: 40, kinds: GUNS, bases: ['shotgun', 'cartridge'] },
  // ID-199: one more pellet at most on the Pump Shotgun's four (two was +50%).
  pellets: {
    min: 1,
    max: 2,
    kinds: GUNS,
    bases: ['shotgun', 'cartridge'],
    role: { shotgun: { min: 1, max: 1 } },
  },
  bossDamage: { min: 15, max: 35, kinds: GUNS, bases: ['sniper', 'handcannon'] },
} as const satisfies Record<
  AffixId,
  Range & {
    kinds: readonly WeaponKind[];
    bases?: readonly GunBase[];
    role?: Partial<Record<GunBase, Range>>;
  }
>;
export const AFFIX_IDS = Object.keys(AFFIXES) as AffixId[];

/**
 * Gun classes (ID-237, design §11): how a gun sits against the enemy traits of Nightmare
 * and Hell. Every gun has one; Normal ignores them.
 */
export type GunClass = 'light' | 'medium' | 'heavy' | 'spread';
export const GUN_CLASSES: readonly GunClass[] = ['light', 'medium', 'heavy', 'spread'];
export const GUN_CLASS = {
  pistol: 'light',
  smg: 'light',
  machinepistol: 'light',
  lmg: 'light',
  rifle: 'medium',
  assault: 'medium',
  sniper: 'heavy',
  handcannon: 'heavy',
  shotgun: 'spread',
  cartridge: 'spread',
} as const satisfies Record<GunBase, GunClass>;
/**
 * What each enemy kind resists and is weak to in Nightmare and Hell (ID-237, table B of the
 * design): a bullet of the `resists` class deals the mode's `resist` share, of the `weak`
 * class its `weak` share. The Shambler has no trait. `name` is the trait's word.
 */
export const ENEMY_TRAITS: Readonly<
  Record<EnemyKind, { readonly resists: GunClass; readonly weak: GunClass } | null>
> = {
  shambler: null,
  runner: { resists: 'heavy', weak: 'light' },
  crawler: { resists: 'heavy', weak: 'light' },
  spewer: { resists: 'heavy', weak: 'medium' },
  swollen: { resists: 'spread', weak: 'light' },
  screamer: { resists: 'medium', weak: 'spread' },
  brute: { resists: 'light', weak: 'heavy' },
  horror: { resists: 'light', weak: 'heavy' },
};
/** The first `TRAIT_WORDS` damage numbers of each fit in a fight carry a word (ID-237). */
export const TRAIT_WORDS = 3;
/**
 * The Fit pill's bands (ID-237): a squad's effective power over its Squad Power. Good needs
 * `good` and every kind's cover (the squad's power against it, over its total) at least `floor`,
 * so no one-class squad reads Good; Fair `fair`; below, Poor.
 */
export const FIT = { good: 0.93, fair: 0.85, floor: 0.7 } as const;

/**
 * The built-in traits' numbers (ID-101, reworked in ID-135).
 * SMG: `close.bonus` more damage to an enemy within `close.range` px of the wall's front.
 * Crit chance a gun adds: `crit` by base (the Carbine, the Assault Rifle, the LMG, the Sniper rifle);
 * the Sniper rifle also adds `sniper.critDamage` to a crit's multiplier, its crits ignore
 * armour, and each shot has `sniper.pierce` chance to go through 1 more enemy.
 * Knockback: a Hand Cannon hit pushes an enemy `knock.hand` px back at any range; a
 * shotgun shot pushes one near the wall (`close.range`) `knock.shotgun` px, once a shot
 * however many of its pellets land, in any step; a heavy kind `knock.heavy` of it; each enemy at most
 * `knock.cap` px in all.
 */
export const TRAIT = {
  close: { range: 250, bonus: 0.25 },
  crit: { rifle: 0.1, assault: 0.05, lmg: 0.08, sniper: 0.2 },
  sniper: { critDamage: 0.5, pierce: 0.1 },
  knock: { hand: 12, shotgun: 25, heavy: 0.5, cap: 100 },
} as const;

/**
 * A horde win's weapon drop (design §4): `base + perHorde × n` chance, capped; the
 * base weapon even across `WEAPONS`, the rarity by `rarity` weight (no Relic).
 */
export const WEAPON_DROP = {
  base: 0.1,
  perHorde: 0.01,
  cap: 0.3,
  rarity: { rusty: 30, common: 45, military: 20, prototype: 5, relic: 0 },
} as const satisfies {
  base: number;
  perHorde: number;
  cap: number;
  rarity: Record<BaseRarity, number>;
};
/** Owned weapons the camp keeps, in the armoury and in hands together. */
export const ARMOURY_CAP = 30;
/** A piercing bullet goes through an enemy and hits the next one it crosses within `reach` px. */
export const PIERCE = { reach: 200 } as const;

export type ItemId = 'shield';
export const ITEMS: Readonly<Record<ItemId, true>> = { shield: true };

/**
 * A Gunner with any gun: fire rate and reload speed up, crit chance on top of Aim's, spread
 * cone × `spread`. Fire rate 12.5% since ID-125 (15% before): shots then went off on whole
 * ticks, so 15% gave a pistol 12.5%; true-rate shots keep what it really gave.
 */
export const GUNNER = { fireRate: 0.125, reload: 0.25, crit: 0.05, spread: 0.5 } as const;
/** A non-Gunner with a specialised gun: damage down, reload time up. */
export const OFF_PROFESSION = { damage: 0.3, reload: 0.5 } as const;
/** A Gunner's sidearm fires while the primary reloads, at enemies within this many px. */
export const SIDEARM_CLOSE = 200;
/** A shield (Ripper only): damage taken down; the holder's gun fire rate and walk speed down. */
export const SHIELD = { damageTaken: 0.3, fireRate: 0.2, walk: 0.2 } as const;

/** Fire-rate bonus for defenders beside an Engineer; several Engineers don't stack. */
export const ENGINEER_BUFF = 0.15;

export type EnemyKind =
  'shambler' | 'runner' | 'crawler' | 'swollen' | 'spewer' | 'brute' | 'screamer' | 'horror';
/** Design §9, as built ID-023 (starting points). `radius` is the body bullets hit. */
export const ENEMIES: Readonly<
  Record<
    EnemyKind,
    {
      readonly hp: number;
      readonly speed: number;
      readonly damage: number;
      readonly attackInterval: number;
      readonly radius: number;
      readonly xp: number;
      /** Horde cash its kill pays (design §4). */
      readonly cash: number;
    }
  >
> = {
  shambler: { hp: 20, speed: 30, damage: 5, attackInterval: 1, radius: 12, xp: 1, cash: 2 },
  runner: { hp: 15, speed: 75, damage: 3, attackInterval: 0.8, radius: 10, xp: 1, cash: 2 },
  crawler: { hp: 40, speed: 40, damage: 20, attackInterval: 1, radius: 9, xp: 2, cash: 3 },
  // Its hit is its blast (SWOLLEN); `damage` is what it does to a defender in the camp.
  swollen: { hp: 60, speed: 18, damage: 50, attackInterval: 1, radius: 18, xp: 3, cash: 4 },
  spewer: { hp: 25, speed: 28, damage: 8, attackInterval: 2, radius: 12, xp: 2, cash: 3 },
  brute: { hp: 150, speed: 20, damage: 25, attackInterval: 1.5, radius: 20, xp: 5, cash: 6 },
  screamer: { hp: 30, speed: 30, damage: 2, attackInterval: 1, radius: 12, xp: 3, cash: 4 },
  // The boss (ID-024): never rolled, one per boss horde (HORROR).
  horror: { hp: 150, speed: 15, damage: 60, attackInterval: 2, radius: 32, xp: 50, cash: 40 },
};
/**
 * The share of a wave each kind takes from the horde it joins (design §9); Shamblers
 * fill the rest. Horde 1, the tutorial, is Shamblers only.
 */
export const ENEMY_MIX: Readonly<Partial<Record<EnemyKind, { from: number; share: number }>>> = {
  runner: { from: 2, share: 0.15 },
  crawler: { from: 5, share: 0.1 },
  spewer: { from: 6, share: 0.1 },
  swollen: { from: 7, share: 0.1 },
  brute: { from: 8, share: 0.1 },
  screamer: { from: 9, share: 0.1 },
};
/** A Crawler climbs the first standing segment it reaches for `time` s, then drops behind it. */
export const CRAWLER = { climb: 3 } as const;
/**
 * A Swollen at a standing segment blows up: `wall` to it, `splash` to the segments above
 * and below; its burst is drawn for `burst` s.
 */
export const SWOLLEN = { wall: 150, splash: 50, burst: 0.4 } as const;
/**
 * A Spewer stops `stop` px short of its stop line (so the wall-walk is in reach) and
 * spits at anything within `range`; each glob is drawn for `splash` s (it lands at once).
 */
export const SPEWER = { stop: 150, range: 250, splash: 0.3 } as const;
/** Each bullet hitting a Brute does `armour` less damage, but at least `min`. */
export const BRUTE = { armour: 3, min: 1 } as const;
/** Other enemies within `radius` of a Screamer move `speed` faster; several don't stack. */
export const SCREAMER = { radius: 150, speed: 0.3 } as const;

/** A Mutated Horror's one ability (design §9, ID-024); boss hordes take them in this order. */
export type HorrorAbility = 'brood' | 'charge' | 'regen';
export const HORROR_ABILITIES: readonly HorrorAbility[] = ['brood', 'charge', 'regen'];
/**
 * Design §9, as built ID-024 (starting points): every `every`th horde is a boss horde,
 * whose last wave brings a Mutated Horror. Armour like a Brute's. Brood: every
 * `brood.every` s, `brood.count` Shamblers around it. Charge: every `charge.every` s,
 * `charge.speed`× speed for `charge.time` s; its first wall hit in a charge does
 * `charge.hit`×. Regen: `regen.rate` of its max HP per second, once `regen.after` s
 * have passed without a hit. Ability clocks run on fight time and wait out a stun.
 */
export const HORROR = {
  every: 10,
  armour: 2,
  min: 1,
  brood: { every: 35, count: 2 },
  charge: { every: 10, time: 2, speed: 3, hit: 2 },
  regen: { rate: 0.03, after: 0.3 },
} as const;

/**
 * A boss's skill (ID-099): one of the Mutated Horror's old abilities (Brood, Charge, Regen)
 * or a new one. A full-game Horror has one (`HORROR_ABILITIES`); a horde-only boss two, and
 * a mini-boss one.
 */
export type BossSkill = HorrorAbility | 'roar' | 'slab' | 'plates' | HellSkill | SquadSkill;
/**
 * The squad skills (ID-338, timed hordes only): the skills that aim at the survivors. Toxic
 * Bomb, Howl and Fling; a boss gets one on later boss hordes (`hordeboss.ts`'s `withSquadSkills`).
 */
export type SquadSkill = 'toxic' | 'howl' | 'fling';
/** The squad skills in the order bosses take them in turn. */
export const BOSS_SQUAD_SKILLS: readonly SquadSkill[] = ['toxic', 'howl', 'fling'];
/**
 * Hell's new boss skills (ID-222): each Hell boss has one next to its three others. Enrage
 * and Shield go off once; Poison pool repeats.
 */
export type HellSkill = 'enrage' | 'shield' | 'poison';
/** The Hell skills in the order Hell's bosses take them (`modeBosses`). */
export const HELL_SKILLS: readonly HellSkill[] = ['enrage', 'shield', 'poison'];
/** The skills that go off on a clock (each winds up first); Regen and Armour plates don't. */
export const TIMED_SKILLS: readonly BossSkill[] = [
  'brood',
  'charge',
  'roar',
  'slab',
  'enrage',
  'shield',
  'poison',
  'toxic',
  'howl',
  'fling',
];
/**
 * The new boss skills (ID-099; kept by the balance pass, ID-102). Each timed
 * skill winds up for `windUp` s before it goes off (a glow, a pose and a sound), so it can
 * be read and answered. Roar: every `roar.every` s, the other enemies within `roar.radius`
 * px move `roar.speed` faster for `roar.time` s. Slab throw: every `slab.every` s, from at
 * least `slab.range` px out, a slab that lands `slab.flight` s later and breaks the working
 * Barbed Wire row nearest its row (with the card), or else deals `slab.damage` to the
 * nearest standing wall segment. Armour plates: bullets do `plates.factor` of their damage
 * until `plates.share` of its HP is gone (a Sniper rifle's rounds go through). A horde-only
 * Brood grows by `broodGrow` Shamblers each time.
 */
export const BOSS_SKILL = {
  windUp: 1.2,
  roar: { every: 14, radius: 300, speed: 0.4, time: 4 },
  slab: { every: 16, range: 150, flight: 0.6, damage: 300 },
  plates: { share: 0.25, factor: 0.5 },
  broodGrow: 1,
  /**
   * Hell's skills (ID-222; starting points for the balance pass). Enrage: below `at` of its
   * max HP it winds up once (a tell from exactly `at`, so the effect lands one `windUp`
   * later), then for good moves `speed` faster (on top of a charge's) and hits walls and
   * survivors `damage` harder. Shield: `after` s into the fight it winds up once, then for
   * as long as it lives and is not stunned the other enemies within `radius` px take
   * `factor` of a bullet's damage (an armour-piercing round, fire, frags and skills are
   * not reduced). Poison pool: every `every` s a glob flies `flight` s to the nearest
   * living survivor's slot and leaves a pool of `radius` px for `seconds` s, taking
   * `rate` of each survivor's max HP a second off those standing in it.
   */
  enrage: { at: 0.5, speed: 0.4, damage: 0.5 },
  shield: { after: 4, radius: 220, factor: 0.6 },
  poison: { every: 15, flight: 0.6, radius: 70, seconds: 6, rate: 0.04 },
  /**
   * The squad skills (ID-338, timed hordes only; starting points for the balance pass). Toxic
   * Bomb: every `every` s a drum flies `flight` s to the slot whose cloud covers the most living
   * survivors and leaves a cloud of `radius` px for `seconds` s, taking `rate` of each survivor's
   * max HP a second off HP; `break` of the boss's max HP dealt during the wind-up makes it drop
   * the drum at its own feet (a harmless cloud). Howl: every `every` s every survivor within
   * `radius` px is stunned `stun` s (no shots, no throws; reloads, turrets, wall guns and player
   * skills go on), then immune `immune` s. Fling: every `every` s it grabs the nearest plain
   * enemy within `reach` px and throws it `flight` s at the outermost standing wall segment's
   * face for `damage` to the segment (`SWOLLEN.wall`); the grabbed enemy dying in the wind-up
   * cancels it.
   */
  toxic: { every: 18, flight: 0.8, radius: 130, seconds: 4, rate: 0.05, break: 0.03 },
  howl: { every: 20, radius: 600, stun: 2, immune: 4 },
  fling: { every: 14, reach: 120, flight: 0.8, damage: SWOLLEN.wall },
} as const;
/**
 * Horde-only boss hordes (ID-099): still every `HORROR.every`th horde, with Horde n's
 * `n / HORROR.every` Mutated Horrors (at most `max`), each `hp` times a Horror's HP and with
 * its own two skills. Boss hordes take `sets` in turn: the k-th boss of a horde gets pair k
 * of its set, so no two of a horde's bosses share a skill.
 */
export const BOSSES: {
  readonly max: number;
  readonly hp: number;
  readonly sets: readonly (readonly (readonly [BossSkill, BossSkill])[])[];
} = {
  max: 3,
  hp: 4,
  sets: [
    [
      ['brood', 'roar'],
      ['slab', 'plates'],
      ['charge', 'regen'],
    ],
    [
      ['slab', 'roar'],
      ['charge', 'plates'],
      ['brood', 'regen'],
    ],
    [
      ['plates', 'roar'],
      ['brood', 'slab'],
      ['charge', 'regen'],
    ],
    [
      ['charge', 'roar'],
      ['regen', 'slab'],
      ['brood', 'plates'],
    ],
  ],
};
/**
 * Horde-only mini-bosses (ID-099): from Horde `from`, every odd horde (never a boss horde)
 * brings one elite with the first spawn of its middle wave: `kinds` and `skills` taken in
 * turn by horde, `hp` times its kind's HP and drawn `size` times as big. From Horde `more`
 * (ID-128), every horde that is no boss horde brings one more, with its last wave. An elite
 * Swollen still bursts at the wall, `blast` times as hard: its skill and HP are what get it
 * there. Horde `preview.horde` (ID-163) brings the first one early, at `preview.hp` times its
 * kind's HP, with its last wave.
 */
export const ELITE: {
  readonly from: number;
  readonly more: number;
  readonly hp: number;
  readonly size: number;
  readonly blast: number;
  readonly kinds: readonly EnemyKind[];
  readonly skills: readonly BossSkill[];
  readonly preview: { readonly horde: number; readonly hp: number };
} = {
  from: 5,
  more: 11,
  hp: 4,
  preview: { horde: 4, hp: 2.5 },
  size: 1.4,
  blast: 2,
  kinds: ['brute', 'swollen'],
  skills: ['roar', 'plates', 'slab', 'charge', 'regen'],
};
/**
 * Horde-only swarm waves (ID-099): from Horde `from`, a `share` of a horde's waves, growing
 * `growth` a horde up to `cap`, spread evenly (one in four at first: waves 4 and 8). A swarm
 * wave spawns `size` times the enemies over the same time, with Runners at `runners` times
 * their share.
 */
export const SWARM = { from: 5, share: 0.25, growth: 0.01, cap: 0.5, size: 2, runners: 2 } as const;

/**
 * A timed horde's numbers (design "Timed hordes" parts 1-2, starting values for the balance
 * pass): the clock's `seconds` (a boss horde's longer); `rate`, enemies a second from Horde
 * `from` (the wave path's average, enemies over its spawn time); `hpMid`, the count-weighted mean of
 * today's wave HP factor from Horde `from`; `ramp`, the spawn curve's first and last
 * second (`lo`, `hi`, reached at `peakAt` of the clock); `surge`, the `seconds`-long burst at
 * `rate` times the curve that replaces swarm waves (`counts`: how many from Horde `from`, a
 * boss horde `boss` more; the first `from` is `SWARM.from`; `warn` seconds of warning for
 * the UI); `elite`, a mini-boss's arrival as a share of the clock (the middle wave's, the
 * last wave's); `bossAt`, the last Horror's arrival in seconds (`bossGap`: the one before each); `liveCap`, the most enemies
 * standing; `picks`, the card picks a fight offers at most (a `horde`'s, a `boss` horde's;
 * the cap is what the game enforces). `every` (ID-366: 25 s of clock, one pick per 5 s of real time
 * at 5x) is the design pacing the caps were chosen for; no game code reads it, and a test pins it.
 * Scaling by horde (part 4, ID-337), on the effective horde: `speed`, every kind's walk factor,
 * 1 to Horde `from`, `step` more a horde after, at most `cap`; `speedMax`, px/s no walk
 * passes after every buff (a boss's Charge exempt); `armour`, a Brute's and a Horror's armour
 * and its minimum × (1 + `step`) a horde past `from` (the gun level's step, so a level-matched
 * bullet loses the same share as at Horde `from`, where Brutes join).
 * Bosses (part 5, ID-338): `bossClock`, every repeating boss skill's clock × max(`floor`, 1 −
 * `step` × (b − 1)) for the b-th boss horde (a mini-boss ×1; the wind-up stays); `squadSkill`, a
 * squad skill on the first boss of boss horde b from `from`, on every boss from `all`.
 */
export const TIMED = {
  seconds: { horde: 150, boss: 210 },
  rate: [
    { from: 1, rate: 1.0 },
    { from: 5, rate: 1.4 },
    { from: 6, rate: 1.8 },
    { from: 7, rate: 1.9 },
    { from: 11, rate: 2.0 },
    { from: 20, rate: 2.1 },
    { from: 30, rate: 2.3 },
  ],
  hpMid: [
    { from: 1, x: 1.28 },
    { from: 3, x: 1.36 },
    { from: 5, x: 1.52 },
    { from: 7, x: 1.6 },
    { from: 9, x: 1.71 },
    { from: 11, x: 1.8 },
  ],
  ramp: { lo: 0.5, hi: 1.5, peakAt: 0.8 },
  surge: {
    seconds: 6,
    rate: 2,
    warn: 3,
    counts: [
      { from: 5, n: 1 },
      { from: 11, n: 2 },
      { from: 30, n: 3 },
    ],
    boss: 1,
    /** ID-366: the last surge's rate (times the curve), the others keep `rate`. */
    last: { rate: 3 },
  },
  elite: { mid: 0.4, last: 0.75 },
  bossAt: 117,
  liveCap: 300,
  picks: { horde: 6, boss: 9, every: 25 },
  speed: { from: 10, step: 0.0125, cap: 1.5 },
  speedMax: 180,
  armour: { from: 8, step: GUN_LEVEL_DAMAGE },
  bossClock: { step: 0.05, floor: 0.6 },
  squadSkill: { from: 2, all: 4 },
  /**
   * The balance pass's timed-only levers (ID-341), each on the clock
   * path only, because the constant it adjusts also feeds the wave path (a change there would move
   * every wave digest): `earlyHp`, a factor on enemy HP by horde (the last holds), in place of
   * `SQUAD_EARLY_HP`'s; `modeHp`, a factor on a mode's `hpScale`; `recBoss`, on its `recBoss`; `recPlain`, a factor on a non-boss horde's Recommended Power in a mode (ID-360: Nightmare's and Hell's plain hordes asked less than the squad needs, 1 to 6 of 20 won at Recommended on the first ten);
   * `bigHp`, the exponent on the bigger squad's HP factor (`SQUAD_BIG_HP`; 2 on the clock);
   * `researchHp`, the same on the research ramp (`SQUAD_RESEARCH_HP`); `bossHp`, a factor on a
   * boss's HP (`BOSSES.hp`; a mini-boss keeps its own); `rush`, a speed factor on every
   * enemy once the clock is out (design part 3).
   */
  earlyHp: [0.45, 1, 1, 1, 1.5, 1.3, 1.2, 1.1, 1.05, 1, 1] as readonly number[],
  /** ID-365: Hell 0.82 to 0.97, so Nightmare 50's hold squad no longer wins Hell 1 20 of 20 (Hell 1 is a plain horde, 0.6 clock HP; Nightmare 50 a boss horde, 0.85). 0.97 sits on a cliff: 0.95 wins 15 of 20, 0.97 9, 1.0 5. */
  modeHp: { normal: 1, nightmare: 0.9, hell: 0.97 } as Readonly<
    Record<'normal' | HigherMode, number>
  >,
  /** ID-365: Recommended only; Nightmare 0.9, Hell 0.77 (x `MODES.hell.recBoss` 1.3 = 1.0: Hell's extra boss ask is gone). */
  recBoss: { normal: 1, nightmare: 0.9, hell: 0.77 } as Readonly<
    Record<'normal' | HigherMode, number>
  >,
  /** ID-360: on a non-boss horde's Recommended Power (Recommended only; no fight moves). ID-365: Nightmare 1.19 to 0.94, Hell 1.19 to 0.9 (the clock fights got easier for a plain horde). */
  recPlain: { normal: 1, nightmare: 0.94, hell: 0.9 } as Readonly<
    Record<'normal' | HigherMode, number>
  >,
  bigHp: 2,
  researchHp: 3,
  bossHp: 0.4,
  /** ID-364: seconds between a boss horde's Horror arrivals, the last at `bossAt`; the first comes no sooner than `bossFirst`. */
  bossGap: 35,
  bossFirst: 47,
  /** ID-366: once the clock is out every enemy walks 1.5 times as fast (2 before the longer clock). */
  rush: 1.5,
  /**
   * ID-366: a factor on every enemy's HP on the longer clock, by kind of horde (a boss horde's, a
   * plain one's; an elite-only horde in a higher mode reads as plain). The spawn pace holds, so
   * 2.5 times the bodies come; each is weaker, or the same squad needs about 35% more damage a
   * second. Read by the fight's `hpScale` and by Recommended Power alike (`timedTune`).
   */
  clockHp: { horde: 0.6, boss: 0.85 },
} as const;

/**
 * Themed hordes (ID-238): every horde of a mode from Horde `THEME.from`, on the horde at the
 * middle of a boss cycle (15, 25, 35, ...), is built around one enemy kind.
 * THEME_IDS' order is save format (a gun's uid `t<k>` names `THEME_IDS[k - 1]`): append only,
 * never reorder or remove, and at most 9 (the save's uid pattern is `t[1-N]`).
 */
export type ThemeId = 'stampede' | 'ironwall' | 'crawl' | 'bloat';
export const THEME_IDS: readonly ThemeId[] = ['stampede', 'ironwall', 'crawl', 'bloat'];
/**
 * Each theme: its `name`, the enemy `kind` it is built around, that kind's `share` of every
 * wave (Shamblers take the rest), a `tip`, and the gun bases that `answers` it (the first-clear
 * reward is one of them). An answer is never a class its kind resists in ID-237's traits.
 * Bloat Tide's answers are the two longest-ranged guns (the Carbine 750 px, the Sniper rifle
 * 1100 px, the next 600): range, not class, is what kills a Swollen far out.
 */
export const THEMES: Readonly<
  Record<
    ThemeId,
    {
      readonly kind: EnemyKind;
      readonly share: number;
      readonly answers: readonly GunBase[];
    }
  >
> = {
  stampede: {
    kind: 'runner',
    share: 0.7,
    answers: ['smg', 'lmg'],
  },
  ironwall: {
    kind: 'brute',
    share: 0.4,
    answers: ['sniper', 'handcannon'],
  },
  crawl: {
    kind: 'crawler',
    share: 0.25,
    answers: ['shotgun', 'cartridge'],
  },
  bloat: {
    kind: 'swollen',
    share: 0.4,
    answers: ['rifle', 'sniper'],
  },
};
/**
 * Themed hordes' numbers: from local Horde `from`; a theme's wave has at most `maxCount`
 * times the plain wave's enemies (the rest of the HP goes into each enemy, so the total stays
 * equal); a Genes reward `genes` for the first clear of each theme in the full game; the
 * horde-only first-clear gun's rarity is at least `rarityFloor`.
 */
export const THEME = { from: 15, maxCount: 1.6, genes: 10, rarityFloor: 'military' } as const;

/**
 * Enemies in a wave grow ×`rate` a horde up to Horde `until`, then hold in the horde-only
 * build (ID-102: Horde 10, no cap before; ID-128: earlier): past it, HP growth makes a horde
 * harder, so a fight's length stops growing.
 */
export const WAVE_GROWTH = { rate: 1.1, until: 6 } as const;
// How fast enemies come (spawn gap, break, overlap) lives in pacing.ts (ID-171).
/** How long a blade or tool strike stays on screen, in seconds. */
export const STRIKE_FLASH = 0.15;
/**
 * How long a gun's muzzle flash shows, in seconds (design §15): long enough to light at
 * least one 60 fps frame at 3× (ID-070), and at 5× while a frame runs at most 3 steps,
 * at 50 fps and up (ID-145).
 */
export const MUZZLE_FLASH = 0.08;
/** How long a bullet's impact (a puff on a hit, dust on a miss) shows, in seconds. */
export const IMPACT_FLASH = 0.25;
/** How long a chain-lightning arc shows (ID-294), in fight seconds (it reads at 5x), and how many are kept. */
export const ARC_FLASH = 0.25;
export const ARC_CAP = 40;
/**
 * Damage numbers (ID-082), fight seconds: a hit lands in the newest number on its target
 * younger than `merge` with the same crit (so a volley or a fire reads as one), and a
 * number is kept `keep` s (long enough to show its full 0.9 s of real time at 5×, ID-145),
 * at most `cap` at once (newest kept).
 */
export const DAMAGE_POP = { merge: 0.25, keep: 4.5, cap: 40 } as const;

// --- The base (M2). Grid, tiers and costs; design §3 and §11. ---

/** Every resource the camp stores (design §11, ID-025); Gas and batteries live in `Power`. */
export const MATERIALS = [
  'scrap',
  'wood',
  'metal',
  'concrete',
  'parts',
  'food',
  'medicine',
  'chemicals',
  'genes',
] as const;
export type Material = (typeof MATERIALS)[number];
export type Stock = Record<Material, number>;
/**
 * The building materials: always on the stock bar, and all a save from before ID-025
 * (v3 and older) holds.
 */
export const BUILDING_MATERIALS: readonly Material[] = ['scrap', 'wood', 'metal', 'concrete'];
/** A full stock: `partial`'s counts, 0 for the rest. */
export const stockOf = (partial: Partial<Stock> = {}): Stock =>
  Object.fromEntries(MATERIALS.map((m) => [m, partial[m] ?? 0])) as Stock;

/** Wall `x` of each buildable layer, inner (left) to outer (right). */
export const COLUMNS: readonly number[] = [500, 760, 1020];

export type Tier = 'wood' | 'metal' | 'concrete' | 'reinforced';
/** In upgrade order. */
export const TIER_ORDER: readonly Tier[] = ['wood', 'metal', 'concrete', 'reinforced'];
export const TIERS: Readonly<Record<Tier, { readonly hp: number; readonly cost: Partial<Stock> }>> =
  {
    wood: { hp: 200, cost: { wood: 10, scrap: 5 } },
    metal: { hp: 400, cost: { metal: 10, scrap: 10 } },
    concrete: { hp: 800, cost: { concrete: 10, scrap: 15 } },
    reinforced: { hp: 1600, cost: { concrete: 10, metal: 10, scrap: 20 } },
  };
/** A gate has this share of its tier's HP and costs the same. */
export const GATE_HP = 0.75;

export type PostKind = 'tower' | 'wall-walk' | 'ground';
export const POST_KINDS: readonly PostKind[] = ['tower', 'wall-walk', 'ground'];
/**
 * Wall-walk spots side by side on each wall or gate segment, top to bottom; each holds
 * a post or a turret. Spot `s` stands at `y = (row + (s + 0.5) / WALK_SPOTS) × SEGMENT_HEIGHT`.
 */
export const WALK_SPOTS = 2; // the drawn platform (PIECE.walk in ui/projection.ts) is sized to fit two
/** Post `x` relative to its column's wall `x`. */
export const POST_OFFSET: Readonly<Record<PostKind, number>> = {
  'wall-walk': 10,
  tower: -80,
  ground: -160,
};
/** Range multiplier by post kind, for every gun; a sidearm fired on the move uses `ground`. */
export const POST_RANGE: Readonly<Record<PostKind, number>> = {
  tower: 1.25,
  'wall-walk': 1,
  ground: 0.75,
};
export const POST_COST: Readonly<Record<PostKind, Partial<Stock>>> = {
  tower: { wood: 20, scrap: 10 },
  'wall-walk': { wood: 5, scrap: 5 },
  ground: { wood: 5 },
};

/** How fast a defender walks between posts, in px/s. */
export const WALK_SPEED = 80;

/** Design §11 Start: 3 Food so a first loss doesn't leave the injured with none. */
export const START_STOCK: Readonly<Stock> = stockOf({ scrap: 60, wood: 60, food: 3 });
export const START_TIERS: readonly Tier[] = ['wood'];

// --- Horde rules (M3). Design §2, §4 and §11. ---

/** Defender HP in a horde, before Grit. */
export const DEFENDER_HP = 100;
/** How close a Shambler inside the camp must be to hit a defender: body to body. */
export const MELEE_REACH = 2 * ENEMY_RADIUS;
/** How close an enemy of `kind` inside the camp must be to hit a defender. */
export const meleeReach = (kind: EnemyKind): number => ENEMIES[kind].radius + ENEMY_RADIUS;
/** Seconds the camp holds with an enemy inside and no defender left, before the horde is lost. */
export const FALL_WARNING = 10;
/**
 * Horde payout: a win pays `base + perHorde × n` of each material (n = horde number);
 * a loss pays `lossShare × wave reached / wave count` of that, rounded down (design §2).
 */
export const HORDE_PAYOUT = {
  win: { scrap: { base: 15, perHorde: 5 }, wood: { base: 20, perHorde: 10 } },
  lossShare: 0.25,
} as const;
/**
 * Mutated Genes for a win (design §4, §11, ID-025 starting points): `base + ⌊n / every⌋`,
 * plus 1 per `perMutants` mutants killed and `boss` for a boss horde. A loss pays none.
 */
export const GENES = { base: 2, every: 5, perMutants: 5, boss: 10 } as const;
/** The enemy kinds that count as mutants for Genes (design §9). */
export const MUTANTS: readonly EnemyKind[] = ['crawler', 'spewer', 'swollen', 'brute', 'screamer'];
/**
 * A win's material find (design §4 "a small chance of materials"): `chance` of
 * `base + ⌊n / every⌋` of one of `materials`, evenly.
 */
export const FIND = {
  chance: 0.2,
  base: 2,
  every: 5,
  materials: ['parts', 'metal', 'food', 'medicine', 'chemicals'],
} as const satisfies {
  chance: number;
  base: number;
  every: number;
  materials: readonly Material[];
};
/** Defender XP for a win: `base + perHorde × n`, in full to everyone who took part. */
export const DEFENDER_XP = { base: 10, perHorde: 5 } as const;
/** Real time an injured defender rests before they can defend again, in ms (design §11). */
export const RECOVERY_MS = 2 * 60 * 60 * 1000;
/** Rest each Food or Medicine used cuts, in ms (design §11): 4 Food or 2 Medicine is a full rest. */
export const TREATMENT_MS = { food: 30 * 60 * 1000, medicine: 60 * 60 * 1000 } as const;

// --- The camp (M8). Design §11, as built ID-033 (starting points). ---

/**
 * Camp capacity, the roster floor and camp levels: `slots` people to start, `perUpgrade`
 * more per material camp upgrade; below `floor` living defenders a free recruit arrives
 * every `recruitMs`; camp XP from level L to L + 1 is `levelXp × L`.
 */
export const CAMP_SIZE = {
  slots: 5,
  perUpgrade: 2,
  floor: 3,
  recruitMs: 60 * 60 * 1000,
  levelXp: 30,
} as const;
/** What each material camp upgrade costs, the first one first. */
export const CAMP_UPGRADES: readonly Partial<Stock>[] = [
  { wood: 60, scrap: 40 },
  { wood: 80, metal: 40, scrap: 60 },
  { metal: 80, concrete: 40, scrap: 80 },
];

export type CampPickId = 'scavenging' | 'stockpile' | 'salvage' | 'medic' | 'foraging';
export const CAMP_PICK_IDS: readonly CampPickId[] = [
  'scavenging',
  'stockpile',
  'salvage',
  'medic',
  'foraging',
];
/** Ranks each camp-level pick stacks to. */
export const CAMP_PICK_RANKS = 5;
/**
 * The permanent camp-level picks (design §11 Camp level), each `per` rank: kill cash
 * (+%), cash at the start of a horde, repair cost (−%), injury rest (−%), patrol
 * materials and Gas (+%).
 */
export const CAMP_PICKS: Readonly<Record<CampPickId, { per: number }>> = {
  scavenging: { per: 5 },
  stockpile: { per: 10 },
  salvage: { per: 10 },
  medic: { per: 10 },
  foraging: { per: 5 },
};
/** Names the roster floor's free recruits are given. */
export const RECRUIT_NAMES: readonly string[] = [
  'Ava',
  'Ben',
  'Cole',
  'Dana',
  'Eli',
  'Faye',
  'Gus',
  'Hana',
  'Ivan',
  'Jade',
  'Kai',
  'Lena',
  'Max',
  'Nora',
  'Owen',
  'Rosa',
];
/**
 * Survivors (design §10, §11, as built ID-032, starting points): a patrol back from a
 * tier-T location has `tries` chances of `perTier × T` each to find one; a camp level-up
 * offer has a `camp` chance that one of its slots is a survivor, of level 1 to the camp
 * level, at most `campLevel`.
 */
export const SURVIVOR = { perTier: 0.05, tries: 2, camp: 0.1, campLevel: 5 } as const;

/** Chance per card slot of a recruit; a squad of `largeFrom` or more uses `large`. */
export const RECRUIT_CHANCE = { small: 0.3, large: 0.15, largeFrom: 3 } as const;

export type CardRarity = 'common' | 'rare' | 'epic';
/**
 * Design §8, as built ID-022: each offer slot's rarity odds in wave `w` (from 1) are
 * `start + per × (w − 1)` percent, held at `limit` (common never below, the rest never above).
 */
export const RARITY: Readonly<
  Record<CardRarity, { readonly start: number; readonly per: number; readonly limit: number }>
> = {
  common: { start: 70, per: -4, limit: 40 },
  rare: { start: 25, per: 3, limit: 45 },
  epic: { start: 5, per: 1, limit: 15 },
};

/** A levelled in-horde card's top level (ID-097): levels 1, 2 and 3 (max). */
export const CARD_MAX_LEVEL = 3;

/**
 * The card pick's Reroll and Skip (ID-210, design §8): rerolls a horde, and the reroll a
 * Skip gives back. Second Look's rerolls add to `perHorde`. Unused ones never carry over.
 */
export const REROLL = { perHorde: 3, perSkip: 1 } as const;

/** The card pick's Ban (ID-210): bans a horde; a banned card is not offered again this horde. */
export const BAN = { perHorde: 1 } as const;

/** The big enemies a card's push or paralysis does half to (design §8). */
export const HEAVY_KINDS: readonly EnemyKind[] = ['brute', 'swollen', 'horror'];

/**
 * What the in-horde cards do (design §8, as built ID-022, reworked ID-077, levels ID-097).
 * A levelled card's numbers are per level, from level 1 to its max; a repeatable card's
 * `step` is added once per pick. Shares are of the bullet's damage; radii and ranges in px;
 * times in s.
 */
export const CARD = {
  /**
   * Heavy Rounds (id hollow-points; a research card, ID-035, renamed in ID-103): squad
   * damage factor, and the squad reload time factor it costs (ID-136; ×1.4 and no cost before).
   */
  heavyRounds: { damage: 1.38, reload: 1.25 },
  /**
   * The repeatable cards' step a pick (ID-097), added up then multiplied once with the
   * rest: Sharpshooter's damage, Rapid Fire's fire rate and Long Sight's range.
   */
  step: { damage: 0.1, fireRate: 0.075, range: 0.06 },
  /**
   * Long Sight's accuracy (ID-320): share off every gun's spread cone per pick, its own
   * bonus (multiplied after the level and profession bonus in `spreadOf`), capped so a
   * run that stacks the card can never narrow the cone to nothing. Its far crit (ID-355): `farCrit`
   * crit chance per pick against an enemy further than `far` of the gun's range, capped at
   * `farCritCap` (the spread cap's ten picks).
   */
  sight: { spread: 0.02, spreadCap: 0.2, farCrit: 0.03, farCritCap: 0.3, far: 0.6 },
  /**
   * Repair Crew (ID-352; numbers kept in ID-357's balance pass): a pick repairs every wall segment by `wall` of its max HP
   * and heals every survivor on the line by `heal` of theirs. Its Field Repairs skill (ID-231), given
   * once Horde 20's boss is beaten, costs (ID-137) the squad's fire rate × `fireRate` for `seconds`
   * of fight time after the use.
   */
  repairCrew: { wall: 0.4, heal: 0.25, fireRate: 0.75, seconds: 5 },
  ricochet: { range: 150, share: [0.1, 0.18, 0.25] },
  /** Piercing Rounds: chance a squad shot gets +1 pierce, per level (ID-124: 75% at max). */
  pierce: [0.25, 0.5, 0.75],
  /**
   * Piercing Rounds Mk III's bleed (ID-296, starting values): every squad bullet hit on an enemy that
   * survives it adds a stack of `share` of this wave's Shambler HP a second for `seconds`, at most
   * `stacks` on an enemy, each with its own timer.
   */
  pierceBleed: { share: 0.005, seconds: 4, stacks: 5 },
  /**
   * Incendiary Rounds: burn per second, per level, for `seconds`, as a share of this wave's
   * Shambler HP (ID-124), so it keeps up with the hordes as Molotov's fire does.
   */
  burn: {
    share: [0.03, 0.06, 0.09],
    seconds: 3,
    /**
     * Incendiary Mk III's ignite and explode (ID-295; starting values for balance): each hit has
     * `chance` to burst for `share` of this wave's Shambler HP on every living enemy within
     * `radius` px, and each of them starts burning. The same at every card level.
     */
    burst: { chance: 0.1, share: 0.2, radius: 40 },
  },
  /**
   * Shock Rounds: s a hit paralyses for, per level (`heavy` of it for the big kinds); an
   * enemy can't be paralysed again until `immune` s after its last paralysis ends.
   */
  shock: { seconds: [0.2, 0.3, 0.4], heavy: 0.5, immune: 1, heavyKinds: HEAVY_KINDS },
  /**
   * Toxin Rounds (ID-285): a hit poisons the enemy for `seconds` (a new hit restarts it, never
   * stacks): per second, per level, a share of this wave's Shambler HP, armour ignored. An
   * enemy that dies poisoned bursts for `burst` of the same HP on every living enemy within
   * `radius` px and poisons them (that poison carries no burst, so it never chains).
   */
  toxin: { share: [0.02, 0.03, 0.04], seconds: 4, burst: 0.15, radius: 50 },
  /** Speed Loaders: squad reload time factor, per level; the same factor shortens the throw gap (ID-320). */
  loaders: [0.9, 0.8, 0.7],
  /** Speed Loaders (ID-355): damage added to the first shot after each reload, per level. */
  loadersFirst: [0.2, 0.35, 0.5],
  /** Extended Mags: squad magazine size factor, per level. */
  mags: [4 / 3, 5 / 3, 2],
  /** Aim for the Head (ID-130): squad crit chance added, per level, on top of guns and levels. */
  crit: [0.05, 0.1, 0.15],
  /**
   * Hollow Points (ID-130; id hollow-point-rounds, as hollow-points is Heavy Rounds): squad
   * crit damage added to the ×2, per level.
   */
  critDamage: [0.25, 0.5, 0.75],
  /**
   * Vests & Medkits (ID-354, Kevlar Vests and First Aid Kits in one), per level: `armour` flat damage
   * off each hit a survivor on the line takes, added to the level's armour (a hit still keeps
   * `ARMOUR_FLOOR` of its damage); `heal` the share of max HP the auto medkit gives at once, the first
   * time a hit or a Poison tick leaves a survivor standing under `below` of their max HP (once per survivor per fight).
   */
  vests: { armour: [2, 4, 6], below: 0.4, heal: [0.3, 0.4, 0.5] },
  /**
   * Bulwark (ID-351, Reinforce and Sandbags in one), per level: `hp` the total share of each segment's
   * starting max HP added; `shield` the share of each hit the outermost built layer doesn't take
   * (Sandbags' ID-132 effect); `cover` the share of each hit a survivor on the line doesn't take while
   * the outermost built layer has no broken segment.
   */
  bulwark: { hp: [0.15, 0.3, 0.45], shield: [0.1, 0.2, 0.3], cover: [0.05, 0.1, 0.15] },
  /** Scavenged Ammo (ID-132): chance a squad gun's shot uses no round, per level. */
  scavenge: [0.2, 0.3, 0.4],
  /**
   * Oil Bomb (ID-132): two mortars, `mortar.back` px behind the outermost layer and
   * `mortar.end` px in from each end of the wall, lob a tar bomb every `every` s between
   * them at the thickest group within `range` of one (as Frag Grenades picks), landing
   * `flight` s later; it leaves a slick of `radius` px for `seconds` s, in which enemies move
   * `slow` slower. An Incendiary Rounds hit on an enemy inside, or a Molotov's fire overlapping
   * it (ID-181), lights it: it burns everyone
   * inside for `burn` of this wave's Shambler HP a second for `burnFor` s, then it is gone.
   */
  oil: {
    every: 20,
    range: 600,
    mortar: { back: 36, end: 22 },
    flight: 1.5,
    radius: 90,
    slow: 0.6,
    seconds: 10,
    burn: 0.2,
    burnFor: 3,
  },
  /**
   * Wall Machine Gun (ID-264, research): one gun mid-wall on the outermost built layer fires a
   * `burst` of rounds every `every` s at the nearest enemy outside the camp (reach `range` px,
   * no spread, no pierce). It deals `share` of the horde's demand rate a second (`hordeHp` over
   * the clock's seconds), fixed at the fight's start; each round is `gap` px behind the last.
   */
  wallGun: { share: 0.27, every: 2, burst: 6, range: 2000, gap: 70 },
  /**
   * Shock Net (ID-264, research): every `every` s each enemy in the wire band (`CARD.wire`'s
   * `from`–`to`) that a Flashbang could stun, and not netted in the last `seconds`, is stunned
   * `seconds` s. It never writes the Flashbang's daze clock.
   */
  net: { every: 4, seconds: 2 },
  /**
   * Tar Moat (ID-264, research): a strip along the wire band (`CARD.wire`'s `from`–`to`, ID-353); enemies
   * inside move `slow` slower. A full moat lights `fuse` s after the first enemy steps in, or
   * at once from a lit slick, a Molotov fire or an Incendiary hit inside. Lit, it burns everyone
   * inside for `burn` of this wave's Shambler HP a second for `CARD.oil.burnFor` s, then is gone
   * and refills `refill` s later.
   */
  moat: { slow: 0.5, fuse: 2, burn: 0.1, refill: 10 },
  /**
   * Concussion Rounds (was Stopping Power): px of knock-back per point of damage dealt;
   * `heavy` of it for the big kinds; none again until `gap` s after the last push, and at
   * most `cap` px in all for each enemy (ID-124). Each such hit also dazes the enemy for
   * `dazeFor` s, even once its push is used up: the squad's bullets deal it `daze` more
   * (ID-137). Its cost (ID-137): the squad's fire rate × `fireRate` while it is held.
   */
  concussion: {
    perDamage: 0.5,
    heavy: 0.5,
    gap: 0.5,
    cap: 100,
    heavyKinds: HEAVY_KINDS,
    daze: 0.3,
    dazeFor: 1,
    fireRate: 0.9,
  },
  /**
   * Frag Grenades: each survivor carries 3, one back every `every` s (ID-178), at an enemy within `range` of a survivor, landing
   * `flight` s later within `radius` for `share` of this wave's Shambler HP (ID-124; was a
   * flat 20); its blast is drawn for `flash` s. Its cost (ID-137): the thrower fires no
   * shot for `pause` s after each throw.
   */
  frag: { every: 8, range: 600, flight: 0.6, share: 0.25, radius: 70, flash: 1.2, pause: 1.5 },
  /**
   * The throwable slot's supply (ID-178): each survivor carries up to `carry` throws; a throw
   * uses one, and one comes back each `every` s of the held card, up to `carry`. The squad
   * throws at most one every `gap` s (Speed Loaders shorten it, ID-320), so a burst
   * spreads over the field instead of one spot.
   */
  throws: { carry: 3, gap: 1.5 },
  /**
   * The mode cards (ID-222; starting points). Suppressing Fire (ID-235): an enemy a squad
   * bullet hit is under fire for `seconds`: it moves `slow` slower (a boss or mini-boss
   * `bossSlow`), and a boss's skill clocks run `recharge` slower, a wind-up `windUp` slower.
   * Hits under fire don't extend it, and once it ends that enemy can't be put under fire again
   * for `cooldown` s (at most `seconds` in every `seconds + cooldown`). Cauterise (ID-245): a
   * squad bullet's hit scorches an enemy for `seconds` (a Regen boss `bossSeconds`): it takes
   * `taken` more damage from every source, and a scorched Regen boss can't heal. A scorch
   * doesn't stack. Momentum (ID-245): every `kills` kills reload every gun, and a boss's or
   * mini-boss's death refills every survivor's throws (ID-356). Gas Masks: Poison pools hurt survivors `cut`
   * less (1 = not at all) and a survivor in one heals `heal` of max HP a second. Breaching Rounds:
   * squad bullets take back `share` of Armour plates' and Shield's cut (1 = all) and deal `boss` more
   * to a boss or mini-boss (ID-356). Adrenaline (`rush`, ID-245): when a survivor loses HP the squad fires `rate` faster
   * for `seconds`; a hit of `heavy` of that survivor's max HP gives `heavyRate`; a hit on the
   * wall gives `wallRate` for `seconds` (ID-356; the larger rate applies, never the sum); the view
   * fades the glow over the last `fade` s.
   */
  suppress: { seconds: 1, cooldown: 2, slow: 0.15, bossSlow: 0.05, recharge: 0.3, windUp: 0.5 },
  cauterise: { seconds: 3, bossSeconds: 5, taken: 0.1 },
  momentum: { kills: 15 },
  rush: { seconds: 3, rate: 0.2, heavyRate: 0.35, wallRate: 0.1, heavy: 0.1, fade: 0.5 },
  gasMasks: { cut: 1, heal: 0.01 },
  breach: { share: 1, boss: 0.1 },
  /** Enemies on the field before Flashbang and Molotov are offered (ID-139: a group to throw at). */
  crowd: 12,
  /**
   * Flashbang (ID-139; an active skill before): each survivor carries 3, one back every `every` s, on the
   * line, thrown as a Frag Grenade is (`range`, `flight`), stunning (no moving, no
   * attacking) every enemy within `radius` of where it lands for `seconds` at the card's
   * level. An enemy can't be stunned again until `immune` s after its stun ends, and isn't
   * aimed at until then, so the squad can't hold a group (or a boss) for good. Its cost:
   * the squad's gun range × `glare` while it is held.
   */
  flashbang: {
    every: 10,
    range: 600,
    flight: 0.6,
    radius: 100,
    seconds: [3, 4, 5],
    immune: 3,
    glare: 0.85,
  },
  /**
   * Molotov (ID-139; an active skill before): each survivor carries 3, one back every `every` s,
   * thrown as a Frag Grenade is, leaving a fire of `radius` where it lands that burns for
   * `seconds` at the card's level, each second `burn` of this wave's Shambler HP to every
   * enemy inside (`fireDps`). Its cost: enemies inside a fire move `panic` faster. The
   * skill's 0.4 a second for 6 s came 5 fires every 30 s; thrown this often (ID-139's
   * balance pass) that won every small fight, so its fires are weaker and shorter.
   */
  molotov: {
    every: 12,
    range: 600,
    flight: 0.6,
    radius: 50,
    burn: 0.1,
    seconds: [4, 6, 8],
    panic: 0.3,
  },
  /**
   * Toxin Canister (ID-286): each survivor carries 3, one back every `every` s, thrown as a Frag
   * Grenade is, leaving a toxin cloud of `radius` px (the drawn circle is the hit circle) that
   * lasts `seconds` at the card's level. Every enemy inside loses `share` of this wave's Shambler
   * HP a second (armour ignored; clouds never stack). Fire (an Incendiary hit on an enemy inside,
   * a Molotov fire, a lit Oil Bomb slick or a lit Tar Moat overlapping it) sets it off once: it is
   * used up and bursts for `burst` at the card's level on every enemy within `radius`, armour
   * ignored. Its cost: squad bullets deal `haze` of their damage to an enemy inside a cloud.
   */
  canister: {
    every: 12,
    range: 600,
    flight: 0.6,
    radius: 70,
    share: 0.04,
    seconds: [8, 10, 12],
    burst: [0.3, 0.33, 0.36],
    haze: 0.9,
  },
  /**
   * Add-ons (ID-350; numbers kept in ID-357's balance pass): while an ammo or throwable slot holds a card,
   * its other cards are offered as one add-on of about a third of their level 1 effect, fixed at the
   * hit or the throw, with no card level and no Mk. Ammo: `burn` and `toxin` are shares of
   * Shambler HP a second (for the cards' own `seconds`; Toxin has no burst), `shock` is the
   * paralysis in s. Throwables: `frag` is the burst's share of Shambler HP (card radius), `flash` the
   * stun in s (card radius), `fire` a small Molotov fire (`burn` a second for `seconds`) and `cloud`
   * a small Toxin Canister cloud (`share` a second for `seconds`, `burst` once when fire sets it off);
   * a fire and a cloud keep the full radius.
   */
  addOn: {
    burn: 0.01,
    shock: 0.1,
    toxin: 0.01,
    frag: 0.08,
    flash: 1,
    fire: { burn: 0.033, seconds: 2 },
    cloud: { share: 0.0133, seconds: 3, burst: 0.1 },
  },
  /**
   * Barbed Wire: the band `from`–`to` px in front of the outermost layer, and how much it
   * slows per level. Each row of it (one per segment) has HP (`durability`) per level (ID-104),
   * × the wave's enemies over `perWave` when that's more (ID-123; 30 since ID-133, which
   * keeps wear across wave breaks, was 60); an enemy entering a working row takes its kind's
   * `wear` off it (ID-090, ID-104). ID-236: every row heals `heal` of its max HP a second
   * by level, broken or not; a broken row (0 HP) works again at `back` of its max; an enemy
   * in a working row bleeds `bleed` of this wave's Shambler HP a second by level (the ticket's
   * 1–3% heal and 5–12% bleed won every Horde 4 card fight at every level; design §8).
   */
  wire: {
    from: 250,
    to: 400,
    slow: [0.2, 0.3, 0.45],
    durability: [10, 20, 30],
    perWave: 30,
    /** A timed horde's wire sizes to the enemies standing plus those due in this many seconds (ID-336). */
    window: 15,
    heal: [0.003, 0.006, 0.01],
    back: 0.25,
    bleed: [0.003, 0.007, 0.018],
    wear: {
      shambler: 1,
      runner: 1,
      crawler: 1,
      spewer: 1,
      screamer: 1,
      swollen: 3,
      brute: 4,
      horror: 10,
    } satisfies Record<EnemyKind, number>,
  },
  /** Share of `BANK_CAP` a Recharge adds. */
  recharge: 0.25,
} as const;

// --- Defender levels and titles (M4). Design §6. ---

/** XP from level L to L + 1 is `LEVEL_XP × L`. */
export const LEVEL_XP = 25;
/**
 * What a survivor's level gives (design §6 Levels, ID-146): a little of everything, with
 * no points to spend. With P = level − 1, each bonus with cap C is `C × P / (P + LEVEL_HALF)`:
 * half its cap at level `LEVEL_HALF + 1`, shrinking as levels go up, never the cap.
 */
export const LEVEL_BONUS = {
  /** Max HP over `DEFENDER_HP`, rounded to whole HP. */
  hp: 60,
  /** Flat damage off each hit taken (a hit keeps `ARMOUR_FLOOR` of its damage). */
  armour: 2,
  /** Share more fire rate on every gun, sidearm included; not blades or tools. */
  fireRate: 0.3,
  /** Share off every reload time. */
  reload: 0.3,
  /** Share off every gun's spread cone. */
  spread: 0.3,
  /** Crit chance on every hit, gun shot or blade or tool strike. */
  crit: 0.2,
} as const;
export type LevelBonusId = keyof typeof LEVEL_BONUS;
/** The level past 1 where each `LEVEL_BONUS` gives half its cap. */
export const LEVEL_HALF = 20;
/** A hit keeps at least this share of its damage, whatever the armour. */
export const ARMOUR_FLOOR = 0.5;
/** A crit's damage multiplier, before a gun's or a card's crit damage. */
export const CRIT_DAMAGE = 2;
/**
 * A crit whose multiplier is at least this shows its damage number orange, not yellow (ID-262):
 * 90% of the ×3.61 ceiling (×2, +0.5 from the Sniper rifle's trait or a Carbine's crit damage
 * affix, +0.75 from Hollow Points at level 3, the Hunter's +0.36 cap). Crit damage never rolls,
 * so it marks a near-ceiling build: every crit that survivor lands with that gun.
 */
export const TOP_CRIT = 3.25;

// --- Professions (ID-149). Design §6 Professions. ---

/**
 * What a profession's level can add: the six `LEVEL_BONUS` stats, plus crit damage (added
 * to a crit's multiplier), magazine size (share more rounds), injury dodge (chance a hit
 * that would drop the survivor to 0 HP leaves them at 1 HP), own XP (share more), and the
 * squad and camp effects: max HP for every survivor on the field, horde XP for every
 * survivor who fought, the wall's own repair (share of each standing segment's max HP a
 * second), the wall's extra max HP (share of each segment's), the squad's healing (share of
 * each survivor's max HP a second) and a won horde's bonus-gun chance (added to
 * `SQUAD_BONUS.chance`). The squad and camp effects (`FIELD_EFFECTS`) count from the field
 * only and never stack, whichever job has them.
 */
export type JobEffect =
  | LevelBonusId
  | 'critDamage'
  | 'magazine'
  | 'dodge'
  | 'xp'
  | 'squadHp'
  | 'squadXp'
  | 'wallRepair'
  | 'dropChance'
  | 'wallHp'
  | 'squadHeal'
  | 'patchUp';

/**
 * Who a profession helps: a fighting job only with its guns (`guns`), a self job its holder
 * with any gun, a squad job everyone on the field, a camp job the camp after a won horde.
 */
export type JobKind = 'fight' | 'self' | 'squad' | 'camp';

export interface Job {
  readonly kind: JobKind;
  /** A fighting job's guns: its bonus works only with these. */
  readonly guns?: readonly GunBase[];
  /** Each effect's cap: the bonus at level L is cap × P / (P + `LEVEL_HALF`), P = L − 1. */
  readonly bonus: Readonly<Partial<Record<JobEffect, number>>>;
}

/**
 * The professions (design §6, ID-149), starting points. Every profession gets about the same
 * budget, counted in `LEVEL_BONUS` caps (the all-round bonus is 6 of them): a fighting job
 * about 40% of it (2.4 caps) on its two specialty stats, only with its guns; a self job about
 * 25% (1.5 caps) with any gun; a squad or camp job spends its share on the shared effect,
 * which never stacks (only the highest level of a job on the field counts). Same curve as the
 * level's bonus, so every profession bonus shrinks with level and is 0 at level 1. Then
 * measured (the professions balance test): the Soldier and Security guard trimmed to 2 caps,
 * the Construction worker raised and given a little wall, the Paramedic a squad heal, and the
 * Student's XP doubled.
 */
export const JOBS = {
  police: {
    kind: 'fight',
    guns: ['pistol', 'handcannon', 'machinepistol', 'shotgun', 'cartridge'],
    bonus: { reload: 0.36, fireRate: 0.36 },
  },
  soldier: {
    kind: 'fight',
    guns: ['assault', 'lmg'],
    bonus: { spread: 0.3, magazine: 0.3 },
  },
  hunter: {
    kind: 'fight',
    guns: ['sniper', 'rifle'],
    bonus: { crit: 0.24, critDamage: 0.36 },
  },
  guard: {
    kind: 'fight',
    guns: ['smg', 'machinepistol'],
    bonus: { fireRate: 0.3, reload: 0.3 },
  },
  // Survival first (ID-149 retune: the squad is worn down on the line), plus a little wall.
  builder: {
    kind: 'self',
    bonus: { hp: 70, armour: 2.5, wallHp: 0.1 },
  },
  // The heal stays under 0.5% a second (the old First Aid Kits' first level, ID-131) at any level.
  // `patchUp` is the level's part of their points toward the downed skipping rest
  // (`PATCH_UP`, ID-155): `PATCH_UP.base` more on top, from level 1.
  paramedic: {
    kind: 'self',
    bonus: { dodge: 0.4, squadHeal: 0.004, patchUp: PATCH_UP.level },
  },
  mechanic: { kind: 'squad', bonus: { wallRepair: 0.004 } },
  chef: { kind: 'squad', bonus: { squadHp: 20 } },
  teacher: { kind: 'squad', bonus: { squadXp: 0.3 } },
  scavenger: { kind: 'camp', bonus: { dropChance: 0.3 } },
  student: {
    kind: 'self',
    // A tenth of the all-round caps on top, and XP.
    bonus: {
      xp: 1,
      hp: 6,
      armour: 0.2,
      fireRate: 0.03,
      reload: 0.03,
      spread: 0.03,
      crit: 0.02,
    },
  },
} as const satisfies Record<string, Job>;
export type JobId = keyof typeof JOBS;
/**
 * A non-fighting job's reload (ID-287, design §6 Professions): never trained to handle a gun,
 * they reload every gun `reload` slower (reload time ×1.10), from level 1, and a heavier gun
 * (`HEAVIER_GUNS`) `heavier` more on top (×1.15). The fighting jobs have none. Eased from the
 * issue's ×1.15 / ×1.20, which tipped the horde balance tests (Hell 30, Nightmare 1).
 */
export const UNTRAINED = { reload: 0.1, heavier: 0.05 } as const;
/**
 * The heavier guns (ID-287): by the gun's weight in the hands, which has nothing to do with
 * the gun classes enemy traits use (`GUN_CLASS`, where the LMG is light).
 */
export const HEAVIER_GUNS = [
  'lmg',
  'sniper',
  'assault',
  'shotgun',
  'cartridge',
  'handcannon',
] as const satisfies readonly GunBase[];
/** The effects that work for the squad or camp from the field, and never stack (ID-149). */
export const FIELD_EFFECTS: readonly JobEffect[] = [
  'squadHp',
  'squadXp',
  'wallRepair',
  'wallHp',
  'squadHeal',
  'dropChance',
];
export const JOB_IDS = Object.keys(JOBS) as JobId[];

// --- Research Lab, turrets and energy (M5). Design §7 and §11. ---

/** What each Research Lab level costs, level 1 first (design §11, as built ID-014). */
export const LAB_LEVELS: readonly Partial<Stock>[] = [
  { wood: 30, scrap: 20 },
  { wood: 80, scrap: 60 },
];

/**
 * Active skills, commander perks and research cards are researched under their own ids
 * (ID-019, ID-020, ID-035).
 */
export type ResearchId =
  | 'metal-walls'
  | 'auto-turret'
  | 'airstrike'
  | Exclude<PerkId, typeof START_PERK>
  | PerkSlotId
  | 'high-capacity-batteries'
  | 'military-batteries'
  | 'sharpened-spikes'
  | 'razor-wire'
  | ChemicalTrap
  | ResearchCard
  | 'more-cars';
/** A research node's branch, for grouping on the research screen (ID-036). */
export type Branch = 'barriers' | 'skills' | 'perks' | 'power' | 'traps' | 'cards' | 'camp';
/**
 * A research node (design §11, as built ID-035): its branch, the Lab level and earlier
 * node it needs, its price in Mutated Genes, the minutes it takes in the queue, and the
 * barrier tier it unlocks, if any.
 */
export interface ResearchNode {
  readonly branch: Branch;
  readonly lab: number;
  readonly needs: ResearchId | null;
  readonly genes: number;
  readonly minutes: number;
  readonly tier: Tier | null;
}
const node = (
  branch: Branch,
  lab: number,
  needs: ResearchId | null,
  genes: number,
  minutes: number,
  tier: Tier | null = null,
): ResearchNode => ({ branch, lab, needs, genes, minutes, tier });
/** The research tree (design §11, ID-035 starting points). */
export const RESEARCH: Readonly<Record<ResearchId, ResearchNode>> = {
  'metal-walls': node('barriers', 1, null, 10, 15, 'metal'),
  'auto-turret': node('power', 2, 'metal-walls', 40, 60),
  // Flashbang (10) and Molotov (20, after Flashbang) led here until ID-139 made them cards.
  airstrike: node('skills', 2, null, 60, 60),
  'scavengers-eye': node('perks', 1, null, 15, 30),
  fortify: node('perks', 1, null, 20, 30),
  'butchers-hunger': node('perks', 1, null, 15, 30),
  'rally-call': node('perks', 1, null, 15, 30),
  'second-look': node('perks', 2, null, 60, 60),
  overclock: node('perks', 2, 'auto-turret', 80, 90),
  'power-saver': node('perks', 2, 'auto-turret', 80, 90),
  'perk-slot-2': node('perks', 1, null, 15, 45),
  'perk-slot-3': node('perks', 2, 'perk-slot-2', 120, 90),
  'perk-slot-4': node('perks', 2, 'perk-slot-3', 300, 120),
  'high-capacity-batteries': node('power', 2, 'auto-turret', 60, 60),
  'military-batteries': node('power', 2, 'high-capacity-batteries', 200, 120),
  'sharpened-spikes': node('traps', 1, null, 10, 15),
  'razor-wire': node('traps', 1, null, 10, 15),
  'glue-traps': node('traps', 1, null, 20, 30),
  'incendiary-traps': node('traps', 2, 'glue-traps', 60, 60),
  'corrosive-traps': node('traps', 2, 'glue-traps', 100, 90),
  'paralyzing-traps': node('traps', 2, 'glue-traps', 150, 120),
  'hollow-points': node('cards', 1, null, 25, 45),
  'field-repairs': node('cards', 2, null, 80, 90),
  'more-cars': node('camp', 2, null, 150, 120),
};
export const RESEARCH_IDS = Object.keys(RESEARCH) as ResearchId[];

/** Chemical trap kits, each unlocked by its own node and crafted at the workbench (ID-034). */
export type ChemicalTrap =
  'glue-traps' | 'incendiary-traps' | 'corrosive-traps' | 'paralyzing-traps';
/**
 * What a research node or boss clear unlocks (design §8, ID-035): the Heavy Rounds card, and, since
 * ID-352, `field-repairs`, which is no card but the skill Repair Crew then gives (the id stays so a
 * save listing it loads unchanged).
 */
export type ResearchCard = 'hollow-points' | 'field-repairs';
export const RESEARCH_CARDS: readonly ResearchCard[] = ['hollow-points', 'field-repairs'];
/** Battery nodes: the battery each lets the workbench craft (ID-034), and the bank cap each adds. */
export const BATTERY_RESEARCH: Readonly<
  Record<'high-capacity-batteries' | 'military-batteries', { battery: Battery; bankCap: number }>
> = {
  'high-capacity-batteries': { battery: 'high-capacity', bankCap: 500 },
  'military-batteries': { battery: 'military', bankCap: 500 },
};
/** Basic trap upgrades: Sharpened spikes multiply spike damage; Razor wire holds tighter. */
export const TRAP_RESEARCH = {
  'sharpened-spikes': { kind: 'spikes', damage: 1.5 },
  'razor-wire': { kind: 'wire', slow: 0.35 },
} as const;
/**
 * The research queue (ID-035): one node runs at a time, with up to `size − 1` waiting.
 * Perk levels share it: owned perks go up to `top`, each level adding `step` of the perk's
 * level-1 bonus; level L + 1 costs `genes[L − 1]` and takes `minutes[L − 1]`.
 */
export const RESEARCH_QUEUE = { size: 4 } as const;
export const PERK_LEVEL = { top: 3, step: 0.5, genes: [75, 250], minutes: [60, 120] } as const;
/** What a boss horde win pays in Genes instead of a perk, once every perk is owned. */
export const BOSS_PERK_GENES = 10;

/** A turret sits on a tower or a wall-walk spot of the grid (design §7). */
export type TurretMount = Extract<PostKind, 'tower' | 'wall-walk'>;
export const TURRET_MOUNTS: readonly TurretMount[] = ['tower', 'wall-walk'];
/** Condition runs 0 (jammed) … `MAX_CONDITION`. */
export const MAX_CONDITION = 100;
/**
 * The Auto-turret (design §7): its cost and gun (bullets at `speed` px/s, ±`spread`°, looking like `tracer`); `draw` charge per second it has a
 * target; condition lost per shot (`shotWear`) and per point of damage its wall
 * segment takes (`hitWear`); below `slowBelow` it fires slower, down to half speed.
 * A full repair costs `repairScrap`; salvage refunds `salvage` × cost × condition share.
 * A standing Engineer within its tool's `buffRadius` repairs `engineerRepair` condition/s.
 */
export const TURRET = {
  cost: { scrap: 40, wood: 20 },
  damage: 5,
  fireInterval: 0.5,
  range: 500,
  speed: 2000,
  spread: 1,
  tracer: { length: 14, colour: '#ffe9a0' },
  draw: 1,
  shotWear: 0.2,
  hitWear: 0.5,
  slowBelow: 50,
  repairScrap: 20,
  salvage: 0.5,
  engineerRepair: 0.5,
} as const;
/** Turret range multiplier by mount. */
export const TURRET_RANGE: Readonly<Record<TurretMount, number>> = {
  tower: 1.25,
  'wall-walk': 1,
};

// --- Battery bank and generator (ID-015). Design §7. ---

export type Battery = 'makeshift' | 'standard' | 'high-capacity' | 'military';
/** Charge each battery quality holds, smallest first (design §7, as built ID-015). */
export const BATTERIES: Readonly<Record<Battery, { readonly charge: number }>> = {
  makeshift: { charge: 60 },
  standard: { charge: 100 },
  'high-capacity': { charge: 160 },
  military: { charge: 250 },
};
export const BATTERY_IDS = Object.keys(BATTERIES) as Battery[];
/** The bank holds at most this much charge: 10 Standard batteries' worth, more with research (ID-035). */
export const BANK_CAP = 10 * BATTERIES.standard.charge;
/**
 * The generator (design §7): built once for `cost`; burns 1 Gas every `gasMs` of real
 * time for `gasCharge` charge, while there is Gas and room in the bank.
 */
export const GENERATOR = {
  cost: { scrap: 40, wood: 20 },
  gasMs: 10 * 60 * 1000,
  gasCharge: BATTERIES.standard.charge / 2,
} as const;
/** A new game's batteries and Gas (design §11 start, PM decision D1 for ID-015). */
export const START_POWER: {
  readonly gas: number;
  readonly batteries: Partial<Record<Battery, number>>;
} = { gas: 4, batteries: { makeshift: 2 } };
/** Far past anything a game reaches; keeps every count a safe integer, and a save refuses more. */
export const MAX_COUNT = 1e12;
/** Gas each won horde pays, a stand-in until patrols bring it (PM decision D1). */
export const GAS_PER_WIN = 1;

// --- Basic traps (ID-017). Design §7. ---

export type TrapKind = 'spikes' | 'wire';
/** The outer layer's trap strip: one cell per row, `x` in `[x, x + width]` (PM decision D1). */
export const TRAP_STRIP = { x: 1100, width: 120 } as const;
/**
 * A basic trap (design §7): its cost, the damage it deals an enemy that triggers it,
 * and the speed factor it holds that enemy to while inside its cell.
 */
export const TRAPS: Readonly<
  Record<
    TrapKind,
    {
      readonly cost: Partial<Stock>;
      readonly damage: number;
      readonly slow: number;
    }
  >
> = {
  spikes: { cost: { wood: 15, scrap: 10 }, damage: 8, slow: 1 },
  wire: { cost: { wood: 10, scrap: 15 }, damage: 0, slow: 0.5 },
};
export const TRAP_KINDS = Object.keys(TRAPS) as TrapKind[];
/** Durability a trap is built with; each trigger costs 1, and at 0 it is broken (PM decision D2). */
export const TRAP_DURABILITY = 30;
/** Removing a trap refunds this share of its cost × its durability share, rounded down. */
export const TRAP_REFUND = 0.5;

// --- Horde cash shop (ID-018). Design §4. ---

export type BuffId = 'adrenaline' | 'overdrive';
export type ShopItem = BuffId | 'patch' | 'fix';
/**
 * What horde cash buys mid-fight: two timed buffs for defenders and turrets
 * (`damage` / `fireRate` factors, `seconds` of fight time), a wall patch (`hp` to the
 * most damaged standing segment) and a turret fix (`condition` to the most worn turret).
 */
export const SHOP = {
  adrenaline: { cost: 30, damage: 1.25, fireRate: 1, seconds: 30 },
  overdrive: { cost: 30, damage: 1, fireRate: 1.25, seconds: 30 },
  patch: { cost: 20, hp: 100 },
  fix: { cost: 20, condition: 30 },
} as const;
export const SHOP_ITEMS = Object.keys(SHOP) as ShopItem[];
export const BUFF_IDS: readonly BuffId[] = ['adrenaline', 'overdrive'];

// --- Active skills (ID-019). Design §4. ---

// Flashbang and Molotov were skills here until ID-139 made them throwable cards (`CARD`).
export type SkillId = 'airstrike';
/**
 * Skills bought with horde cash, each researched at the Lab first and hitting enemies
 * only, within `radius` of where each lands. `aim` is what the player picks: an area
 * (ID-107, ID-139). An airstrike's `count` bombs drop from the sky at seeded random spots
 * spread evenly over the circle of `area` round the aim (kept past the outer wall, inside
 * the field), one every `every` s, each landing `THROW_FALL` s after it is dropped and
 * dealing `share` of this wave's Shambler HP (`bombDamage`). `cooldown` is fight seconds
 * after a use. Before ID-139 it carpet bombed a row from the outer wall's front, a flat 40 a
 * bomb on a 40 s cooldown (design §4 has the tuning).
 */
export const SKILLS = {
  airstrike: {
    aim: 'area',
    area: 260,
    count: 12,
    cost: 40,
    cooldown: 60,
    radius: 60,
    share: 4,
    every: 0.1,
  },
} as const;
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
/**
 * Airstrike auto-aim (ID-140): it fires only where its circle covers at least `min` live
 * enemies, looking again every `look` fight s while it holds.
 */
export const AUTO_AIM = { min: 4, look: 0.25 } as const;
/** Fight seconds an airstrike bomb falls from the sky before it lands (ID-107). */
export const THROW_FALL = 0.5;
/** How long a skill's explosion stays on screen, in seconds (ID-107: its fireball, smoke and scorch). */
export const SKILL_FLASH = 1.2;
/** How long an Incendiary Mk III burst shows (ID-295), in fight seconds, and how many show at once. */
export const IGNITE_FLASH = 0.5;
export const IGNITE_CAP = 12;

// --- Commander perks (ID-020). Design §5. ---

export type PerkId =
  | 'steady-fire'
  | 'scavengers-eye'
  | 'fortify'
  | 'butchers-hunger'
  | 'rally-call'
  | 'second-look'
  | 'overclock'
  | 'power-saver';
/** Battlefield-wide effects the commander equips between hordes, one per perk slot. */
export const PERKS: Readonly<Record<PerkId, true>> = {
  'steady-fire': true,
  'scavengers-eye': true,
  fortify: true,
  'butchers-hunger': true,
  'rally-call': true,
  'second-look': true,
  overclock: true,
  'power-saver': true,
};
export const PERK_IDS = Object.keys(PERKS) as PerkId[];
/** The perk a new game has unlocked and equipped; every other one is researched. */
export const START_PERK = 'steady-fire';
export type PerkSlotId = 'perk-slot-2' | 'perk-slot-3' | 'perk-slot-4';
/** Research nodes that each add a perk slot to the 1 a new game has. */
export const PERK_SLOT_IDS: readonly PerkSlotId[] = ['perk-slot-2', 'perk-slot-3', 'perk-slot-4'];
/** Perk effect sizes (design §5, starting points; as built ID-020). */
export const PERK = {
  /** Steady Fire: gun fire-rate factor (×1.15 before ID-125's true-rate shots; see `GUNNER`). */
  steadyFire: 1.125,
  /** Scavenger's Eye: kill-cash factor. */
  cash: 1.25,
  /** Fortify: segment max-HP factor for the fight. */
  fortify: 1.3,
  /** Butcher's Hunger: HP a blade or tool kill heals. */
  butcherHeal: 3,
  /** Rally Call: recruit-chance factor. */
  rally: 2,
  /** Overclock: turret damage and charge-draw factors. */
  overclock: { damage: 1.2, draw: 1.1 },
  /** Power Saver: turret charge-draw factor. */
  powerSaver: 0.75,
} as const;

// --- World map and patrols (M7). Design §10, as built ID-026 (starting points). ---

export type LocationId =
  | 'gas-station'
  | 'supermarket'
  | 'electronics'
  | 'hardware'
  | 'pharmacy'
  | 'construction'
  | 'police'
  | 'hospital'
  | 'military'
  | 'crater';

/**
 * One loot-table line, picked by `weight`: some of a material, some Gas, one battery,
 * a weapon of one of `bases`, or (the crater) a roll on another location's table.
 */
export type LootEntry =
  | { kind: 'material'; id: Material; min: number; max: number; weight: number }
  | { kind: 'gas'; min: number; max: number; weight: number }
  | { kind: 'battery'; id: Battery; weight: number }
  | { kind: 'weapon'; bases: readonly WeaponId[]; weight: number }
  | { kind: 'anything'; weight: number };

export interface Location {
  /** Danger tier, 1 (Safe) … 5. */
  readonly tier: number;
  /** Minutes each way, and minutes searching. */
  readonly travel: number;
  readonly search: number;
  /** The horde number from which it shows on the map; null until research reveals it (ID-035). */
  readonly reveal: number | null;
  readonly loot: readonly LootEntry[];
}

const mat = (id: Material, min: number, max: number, weight: number): LootEntry => ({
  kind: 'material',
  id,
  min,
  max,
  weight,
});

/**
 * The single-building locations (design §10). "Mostly" lines weigh about 3× the
 * "sometimes" ones. Stand-ins until the items exist: the toolkit for Tools, the knife
 * for a machete or chainsaw; ammo-type affixes are left out.
 */
export const LOCATIONS: Readonly<Record<LocationId, Location>> = {
  'gas-station': {
    tier: 1,
    travel: 5,
    search: 5,
    reveal: 1,
    loot: [
      { kind: 'gas', min: 1, max: 2, weight: 30 },
      { kind: 'battery', id: 'makeshift', weight: 20 },
      mat('food', 1, 2, 30),
      mat('scrap', 3, 6, 10),
    ],
  },
  supermarket: {
    tier: 1,
    travel: 7,
    search: 6,
    reveal: 1,
    loot: [mat('food', 2, 3, 60), { kind: 'battery', id: 'makeshift', weight: 15 }],
  },
  electronics: {
    tier: 2,
    travel: 15,
    search: 15,
    reveal: 1,
    loot: [
      mat('parts', 2, 4, 40),
      { kind: 'battery', id: 'standard', weight: 20 },
      mat('scrap', 4, 8, 15),
    ],
  },
  hardware: {
    tier: 2,
    travel: 20,
    search: 20,
    reveal: 4,
    loot: [
      mat('wood', 8, 15, 25),
      mat('metal', 3, 6, 20),
      mat('scrap', 5, 10, 15),
      { kind: 'weapon', bases: ['toolkit'], weight: 5 },
    ],
  },
  pharmacy: {
    tier: 2,
    travel: 20,
    search: 20,
    reveal: 6,
    loot: [mat('medicine', 1, 3, 60), mat('chemicals', 1, 2, 20)],
  },
  construction: {
    tier: 3,
    travel: 40,
    search: 40,
    reveal: null,
    loot: [
      mat('concrete', 5, 10, 30),
      mat('metal', 4, 8, 30),
      { kind: 'weapon', bases: ['knife'], weight: 10 },
    ],
  },
  police: {
    tier: 3,
    travel: 40,
    search: 40,
    reveal: null,
    loot: [{ kind: 'weapon', bases: ['pistol', 'shotgun', 'smg'], weight: 60 }],
  },
  hospital: {
    tier: 4,
    travel: 60,
    search: 60,
    reveal: null,
    loot: [mat('medicine', 3, 6, 60), mat('chemicals', 2, 4, 15), mat('genes', 1, 3, 5)],
  },
  military: {
    tier: 4,
    travel: 80,
    search: 80,
    reveal: null,
    loot: [
      { kind: 'weapon', bases: ['rifle', 'lmg', 'sniper'], weight: 30 },
      { kind: 'battery', id: 'high-capacity', weight: 30 },
      mat('parts', 3, 6, 20),
    ],
  },
  crater: {
    tier: 5,
    travel: 160,
    search: 160,
    reveal: null,
    loot: [
      mat('genes', 3, 6, 30),
      { kind: 'weapon', bases: ['pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'sniper'], weight: 30 },
      { kind: 'anything', weight: 20 },
    ],
  },
};
export const LOCATION_IDS = Object.keys(LOCATIONS) as LocationId[];

export type PlazaId = 'riverside' | 'strip-mall';
/** A place a patrol can go: a single building or a plaza (design §10 Plazas, ID-029). */
export type PlaceId = LocationId | PlazaId;

export interface Plaza {
  /** The buildings it holds, in the order they are searched. */
  readonly buildings: readonly LocationId[];
  /** The horde number from which it shows on the map. */
  readonly reveal: number;
}

/** Several buildings in one trip, with a big-horde risk a single building never has (ID-029). */
export const PLAZAS: Readonly<Record<PlazaId, Plaza>> = {
  riverside: {
    buildings: ['gas-station', 'pharmacy', 'hardware'],
    reveal: 6,
  },
  'strip-mall': { buildings: ['supermarket', 'electronics'], reveal: 3 },
};
export const PLAZA_IDS = Object.keys(PLAZAS) as PlazaId[];
export const PLACE_IDS: readonly PlaceId[] = [...LOCATION_IDS, ...PLAZA_IDS];

export const isPlaza = (id: PlaceId): id is PlazaId => Object.hasOwn(PLAZAS, id);
/** The buildings a trip to `id` can search: a plaza's, or the location itself. */
export const buildingsOf = (id: PlaceId): readonly LocationId[] =>
  isPlaza(id) ? PLAZAS[id].buildings : [id];
/** The horde number from which `id` shows on the map; null until research reveals it. */
export const revealOf = (id: PlaceId): number | null =>
  isPlaza(id) ? PLAZAS[id].reveal : LOCATIONS[id].reveal;

/** Loot focus (ID-029): one loot type to favour, or "anything". */
export type Focus = 'anything' | Material | 'gas' | 'batteries' | 'weapons';
export const FOCUS_IDS: readonly Focus[] = [
  'anything',
  ...MATERIALS,
  'gas',
  'batteries',
  'weapons',
];
/** The focus a loot line answers to; the crater's "anything" is never focusable. */
export function focusOf(e: LootEntry): Focus | null {
  switch (e.kind) {
    case 'material':
      return e.id;
    case 'gas':
      return 'gas';
    case 'battery':
      return 'batteries';
    case 'weapon':
      return 'weapons';
    case 'anything':
      return null;
  }
}

/**
 * What the party protects when things go wrong (ID-029): the share of the loot kept, and
 * the factor on the death and wipe odds.
 */
export const ORDERS = {
  loot: { keep: 0.8, risk: 1.25 },
  balanced: { keep: 0.4, risk: 1 },
  people: { keep: 0, risk: 0.5 },
} as const;
export type Order = keyof typeof ORDERS;
export const ORDER_IDS = Object.keys(ORDERS) as Order[];

/**
 * Where each location and the camp sit on the world map (ID-028), as shares of the
 * map's width and height. A longer trip sits farther from the camp.
 */
export const MAP_CAMP = { x: 0.08, y: 0.5 } as const;
export const MAP_SPOTS: Readonly<Record<PlaceId, { readonly x: number; readonly y: number }>> = {
  'gas-station': { x: 0.22, y: 0.38 },
  supermarket: { x: 0.25, y: 0.66 },
  electronics: { x: 0.34, y: 0.28 },
  hardware: { x: 0.44, y: 0.5 },
  pharmacy: { x: 0.4, y: 0.8 },
  construction: { x: 0.58, y: 0.28 },
  police: { x: 0.6, y: 0.72 },
  hospital: { x: 0.74, y: 0.2 },
  military: { x: 0.8, y: 0.76 },
  crater: { x: 0.92, y: 0.5 },
  // Plazas (ID-029): a trip of 51 and 85 minutes, so between the places of that length.
  'strip-mall': { x: 0.4, y: 0.65 },
  riverside: { x: 0.48, y: 0.15 },
};

/**
 * Patrol rules (design §10, ID-026 starting points):
 * - `unlock`: the horde number from which patrols can be sent (after Horde 2).
 * - `rolls`: loot rolls per search; `bonusRolls` more at most, one per `need × tier` of party strength.
 * - `bump`: chance per bonus roll that a weapon comes one rarity up.
 * - `rarity`: a found weapon's rarity weights by tier (index 0 = tier 1).
 * - `xpDanger`: patrol XP multiplier per tier above 1 (tier 5 = 3×).
 * - `reports`: patrol reports kept, newest last.
 * - `max`: patrols a game can send, so every patrol number fits in a weapon uid.
 * - `danger`: a location's danger is `danger × need × tier` of party strength (ID-027).
 * - `risk`: each rating, safest first, from the lowest strength-to-danger ratio it
 *   covers, with the chance each member is injured or killed and the party wiped out.
 * - `left`: weapons the dead may leave across the map; past that the oldest is lost,
 *   so a save stays small.
 * - `focus`: weight factor on the loot type a patrol favours (ID-029).
 * - `horde`: a plaza's big horde (ID-029): `chance` 10% + `perTier` per tier above 1 +
 *   `perBuilding` per building after the first (never for a single building); its
 *   strength is `strength` × the trip's danger; `odds` rows, best first, from the lowest
 *   party-to-horde ratio each covers; `xp` factor, `genes` and `injured` factor.
 */
export const PATROL = {
  unlock: 3,
  rolls: 3,
  bonusRolls: 2,
  need: 3,
  bump: 0.25,
  rarity: [
    { rusty: 50, common: 40, military: 10, prototype: 0, relic: 0 },
    { rusty: 35, common: 45, military: 18, prototype: 2, relic: 0 },
    { rusty: 20, common: 45, military: 28, prototype: 7, relic: 0 },
    { rusty: 5, common: 35, military: 40, prototype: 18, relic: 2 },
    { rusty: 0, common: 15, military: 40, prototype: 30, relic: 15 },
  ],
  xpDanger: 0.5,
  reports: 20,
  max: 999_999,
  danger: 2,
  risk: [
    { rating: 'safe', from: 1, injured: 0.05, dead: 0, wipe: 0 },
    { rating: 'risky', from: 0.6, injured: 0.15, dead: 0.03, wipe: 0 },
    { rating: 'dangerous', from: 0.3, injured: 0.3, dead: 0.1, wipe: 0.05 },
    { rating: 'deadly', from: 0, injured: 0.4, dead: 0.2, wipe: 0.2 },
  ],
  left: 40,
  focus: 2,
  horde: {
    chance: 0.1,
    perTier: 0.05,
    perBuilding: 0.05,
    strength: 1.5,
    xp: 1.5,
    genes: { min: 1, max: 2 },
    injured: 2,
    odds: [
      { from: 1, defeat: 0.7, fence: 0.25, overrun: 0.05 },
      { from: 0.6, defeat: 0.35, fence: 0.45, overrun: 0.2 },
      { from: 0.3, defeat: 0.1, fence: 0.4, overrun: 0.5 },
      { from: 0, defeat: 0, fence: 0.25, overrun: 0.75 },
    ],
  },
} as const satisfies {
  unlock: number;
  rolls: number;
  bonusRolls: number;
  need: number;
  bump: number;
  rarity: readonly Record<BaseRarity, number>[];
  xpDanger: number;
  reports: number;
  max: number;
  danger: number;
  risk: readonly {
    rating: string;
    from: number;
    injured: number;
    dead: number;
    wipe: number;
  }[];
  left: number;
  focus: number;
  horde: {
    chance: number;
    perTier: number;
    perBuilding: number;
    strength: number;
    xp: number;
    genes: { min: number; max: number };
    injured: number;
    odds: readonly { from: number; defeat: number; fence: number; overrun: number }[];
  };
};
/**
 * The camp's car (design §10 Vehicle, ID-030, starting points): built for `cost`, at most
 * `limit`, and `more` more once More cars is researched (ID-035). A patrol that takes it travels each way in
 * half the time, rounded up; it burns 1 Gas per `gasPer` minutes of the round trip,
 * rounded up, and never less than the most Gas the trip could bring home.
 */
export const CAR = {
  cost: { metal: 40, parts: 20, scrap: 30 },
  limit: 1,
  more: 1,
  gasPer: 10,
} as const satisfies { cost: Partial<Stock>; limit: number; more: number; gasPer: number };
/** How a patrol's odds read before it leaves (design §10 Risk and reward). */
export type RiskRating = (typeof PATROL.risk)[number]['rating'];

// --- Research Center (ID-263). Design §11 "Research Center". ---

/** Research Center nodes (ID-263). The order is save format: append only. A node's prerequisite comes before it. */
export const TECH_IDS = [
  'reinforced-wall',
  'steel-plating',
  'spiked-wall',
  'razor-wire',
  'thick-coils',
  'electric-wire',
  'hand-loads',
  'armour-piercing',
  'quick-mortars',
  'wide-slick',
  'napalm-mortar',
  // Tier 4 (ID-264): each needs two parents, and gives a card (`TECH_CARD`).
  'wall-machine-gun',
  'shock-net',
  'tar-moat',
  // Ammo and throwables (ID-284): per card an unlock (its id is the card's), then Mk II and Mk III.
  'incendiary-rounds',
  'incendiary-rounds-mk2',
  'incendiary-rounds-mk3',
  'shock-rounds',
  'shock-rounds-mk2',
  'shock-rounds-mk3',
  'frag-grenades',
  'frag-grenades-mk2',
  'frag-grenades-mk3',
  'flashbang',
  'flashbang-mk2',
  'flashbang-mk3',
  'molotov',
  'molotov-mk2',
  'molotov-mk3',
  // Toxin Rounds (ID-285): appended last, as the order is save format.
  'toxin-rounds',
  'toxin-rounds-mk2',
  'toxin-rounds-mk3',
  // Toxin Canister (ID-286): appended last, as the order is save format.
  'toxin-canister',
  'toxin-canister-mk2',
  'toxin-canister-mk3',
  // Piercing Rounds (ID-296): Mk II and Mk III only (not a slot card, so no unlock); appended last, as the order is save format.
  'piercing-rounds-mk2',
  'piercing-rounds-mk3',
  // Gun grades (ID-303, ID-304): appended last, as the order is save format.
  'grade-legendary',
  'grade-mythic',
  // Logistics (ID-312, design "Research Center: Logistics"): appended last, as the order is save format.
  'extra-reroll-1',
  'extra-reroll-2',
  'extra-reroll-3',
  'extra-ban-1',
  'extra-ban-2',
  // Logistics (ID-313): Scrap Find and Scrap Haul, appended last, as the order is save format.
  'scrap-find-1',
  'scrap-find-2',
  'scrap-find-3',
  'scrap-haul-1',
  'scrap-haul-2',
  'scrap-haul-3',
  // Logistics (ID-314): Recruiter, Gun Runner and Draftsman, appended last, as the order is save format.
  'recruiter-1',
  'recruiter-2',
  'recruiter-3',
  'gun-runner-1',
  'gun-runner-2',
  'gun-runner-3',
  'draftsman-1',
  'draftsman-2',
  'draftsman-3',
  // Logistics (ID-315): Field Training, Swift Patrols and Bargain Crafting, appended last, as the order is save format.
  'field-training-1',
  'field-training-2',
  'field-training-3',
  'swift-patrols-1',
  'swift-patrols-2',
  'swift-patrols-3',
  'bargain-crafting-1',
  'bargain-crafting-2',
  // Logistics (ID-316): the Auto Combine tool (Tools, slot 3), appended last, as the order is save format.
  'auto-combine',
  // Logistics (ID-317): the Bulk Upgrade tool (Tools, slot 2), appended last, as the order is save format.
  'bulk-upgrade',
  // Logistics (ID-318): the Auto Salvage tool (Tools, slot 4), appended last, as the order is save format.
  'auto-salvage',
  // Logistics (ID-319): the Auto Best Gun tool (Tools, slot 1), appended last, as the order is save format.
  'auto-best-gun',
  // Logistics (ID-334): the Card Block node, appended last, as the order is save format. Since ID-345 it is
  // Card Block III (the Block row's last tier); its first two tiers follow it, so a tier is listed after the
  // node that needs it (`cleanTech` reads the prerequisites to a fixed point, not in list order).
  'card-block',
  // Logistics (ID-345): Card Block I and II, appended last, as the order is save format.
  'card-block-1',
  'card-block-2',
] as const;
export type TechId = (typeof TECH_IDS)[number];
export type TechBranch =
  | 'wall'
  | 'wire'
  | 'ammo'
  | 'mortars'
  | 'incendiary'
  | 'shock'
  | 'toxin'
  | 'piercing'
  | 'frag'
  | 'flashbang'
  | 'molotov'
  | 'canister'
  | 'grades'
  | 'reroll'
  | 'ban'
  | 'block'
  | 'scrap-find'
  | 'scrap-haul'
  | 'recruiter'
  | 'gun-runner'
  | 'draftsman'
  | 'field-training'
  | 'swift-patrols'
  | 'bargain-crafting'
  | 'tools';
/** The chart's rows, top to bottom (their names are `TECH_BRANCH_NAME`, ui/text/names.ts). */
export const TECH_BRANCHES: readonly TechBranch[] = [
  'wall',
  'wire',
  'ammo',
  'mortars',
  'incendiary',
  'shock',
  'toxin',
  'piercing',
  'frag',
  'flashbang',
  'molotov',
  'canister',
  'grades',
  'reroll',
  'ban',
  'block',
  'scrap-find',
  'scrap-haul',
  'recruiter',
  'gun-runner',
  'draftsman',
  'field-training',
  'swift-patrols',
  'bargain-crafting',
  'tools',
];
/** The Research window's tabs (ID-284) and the branches each one's chart shows as rows, in order. */
export const TECH_TABS = {
  upgrades: ['wall', 'wire', 'ammo', 'mortars'],
  kit: ['incendiary', 'shock', 'toxin', 'piercing', 'frag', 'flashbang', 'molotov', 'canister'],
  // Gun grades (ID-304): a tab of its own, so the Upgrades tab (and `REF_NODES`) is unchanged.
  grades: ['grades'],
  // Logistics (ID-312): the quality-of-life nodes, a row per branch, grown a few rows a ticket.
  logistics: [
    'reroll',
    'ban',
    'block',
    'scrap-find',
    'scrap-haul',
    'recruiter',
    'gun-runner',
    'draftsman',
    'field-training',
    'swift-patrols',
    'bargain-crafting',
    'tools',
  ],
} as const satisfies Record<string, readonly TechBranch[]>;
export type TechTab = keyof typeof TECH_TABS;
/** A labelled group of the Logistics tab's rows (names: `TECH_GROUP_NAME`, ui/text/names.ts). */
export type TechGroup = 'card-pick' | 'scrap' | 'finds' | 'growth' | 'tools';
/** The Logistics tab's groups, top to bottom, each over its rows (a row is a branch of `TECH_TABS.logistics`). */
export const TECH_GROUPS: readonly { id: TechGroup; branches: readonly TechBranch[] }[] = [
  { id: 'card-pick', branches: ['reroll', 'ban', 'block'] },
  { id: 'scrap', branches: ['scrap-find', 'scrap-haul'] },
  { id: 'finds', branches: ['recruiter', 'gun-runner', 'draftsman'] },
  { id: 'growth', branches: ['field-training', 'swift-patrols', 'bargain-crafting'] },
  { id: 'tools', branches: ['tools'] },
];
/** A node's numbers; its name and effect words are `TECH_NAME` / `TECH_EFFECT` (ui/text/names.ts). */
export interface TechNode {
  branch: TechBranch;
  tier: 1 | 2 | 3 | 4;
  /** Scrap. */
  cost: number;
  /** The nodes that all have to be researched first, the same-row parent first; none for a Tier 1 node. */
  needs: readonly TechId[];
  /** A higher mode that must be unlocked before this node can be researched (permanent, ID-304). */
  mode?: HigherMode;
}
/** The nodes, one per id; the Scrap costs add up to 132,200 (gun grades 28,000 of it, Logistics 45,100). */
export const TECH: Readonly<Record<TechId, TechNode>> = {
  'reinforced-wall': {
    branch: 'wall',
    tier: 1,
    cost: 200,
    needs: [],
  },
  'steel-plating': {
    branch: 'wall',
    tier: 2,
    cost: 600,
    needs: ['reinforced-wall'],
  },
  'spiked-wall': {
    branch: 'wall',
    tier: 3,
    cost: 1500,
    needs: ['steel-plating'],
  },
  'razor-wire': {
    branch: 'wire',
    tier: 1,
    cost: 200,
    needs: [],
  },
  'thick-coils': {
    branch: 'wire',
    tier: 2,
    cost: 600,
    needs: ['razor-wire'],
  },
  'electric-wire': {
    branch: 'wire',
    tier: 3,
    cost: 1500,
    needs: ['thick-coils'],
  },
  'hand-loads': {
    branch: 'ammo',
    tier: 1,
    cost: 400,
    needs: [],
  },
  'armour-piercing': {
    branch: 'ammo',
    tier: 2,
    cost: 1200,
    needs: ['hand-loads'],
  },
  'quick-mortars': {
    branch: 'mortars',
    tier: 1,
    cost: 300,
    needs: [],
  },
  'wide-slick': {
    branch: 'mortars',
    tier: 2,
    cost: 800,
    needs: ['quick-mortars'],
  },
  'napalm-mortar': {
    branch: 'mortars',
    tier: 3,
    cost: 2000,
    needs: ['wide-slick'],
  },
  'wall-machine-gun': {
    branch: 'ammo',
    tier: 4,
    cost: 6000,
    needs: ['armour-piercing', 'spiked-wall'],
  },
  'shock-net': {
    branch: 'wire',
    tier: 4,
    cost: 5500,
    needs: ['electric-wire', 'steel-plating'],
  },
  'tar-moat': {
    branch: 'mortars',
    tier: 4,
    cost: 5000,
    needs: ['napalm-mortar', 'spiked-wall'],
  },
  'incendiary-rounds': {
    branch: 'incendiary',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'incendiary-rounds-mk2': {
    branch: 'incendiary',
    tier: 2,
    cost: 1000,
    needs: ['incendiary-rounds'],
  },
  'incendiary-rounds-mk3': {
    branch: 'incendiary',
    tier: 3,
    cost: 2500,
    needs: ['incendiary-rounds-mk2'],
  },
  'shock-rounds': {
    branch: 'shock',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'shock-rounds-mk2': {
    branch: 'shock',
    tier: 2,
    cost: 1000,
    needs: ['shock-rounds'],
  },
  'shock-rounds-mk3': {
    branch: 'shock',
    tier: 3,
    cost: 2500,
    needs: ['shock-rounds-mk2'],
  },
  'frag-grenades': {
    branch: 'frag',
    tier: 1,
    cost: 800,
    needs: [],
  },
  'frag-grenades-mk2': {
    branch: 'frag',
    tier: 2,
    cost: 1500,
    needs: ['frag-grenades'],
  },
  'frag-grenades-mk3': {
    branch: 'frag',
    tier: 3,
    cost: 3500,
    needs: ['frag-grenades-mk2'],
  },
  flashbang: {
    branch: 'flashbang',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'flashbang-mk2': {
    branch: 'flashbang',
    tier: 2,
    cost: 1000,
    needs: ['flashbang'],
  },
  'flashbang-mk3': {
    branch: 'flashbang',
    tier: 3,
    cost: 2500,
    needs: ['flashbang-mk2'],
  },
  molotov: {
    branch: 'molotov',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'molotov-mk2': {
    branch: 'molotov',
    tier: 2,
    cost: 1000,
    needs: ['molotov'],
  },
  'molotov-mk3': {
    branch: 'molotov',
    tier: 3,
    cost: 2500,
    needs: ['molotov-mk2'],
  },
  'toxin-canister': {
    branch: 'canister',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'toxin-canister-mk2': {
    branch: 'canister',
    tier: 2,
    cost: 1000,
    needs: ['toxin-canister'],
  },
  'toxin-canister-mk3': {
    branch: 'canister',
    tier: 3,
    cost: 2500,
    needs: ['toxin-canister-mk2'],
  },
  // Piercing Rounds is not a slot card: no unlock node, so its Mk II is open from the start (ID-296).
  'piercing-rounds-mk2': {
    branch: 'piercing',
    tier: 2,
    cost: 1000,
    needs: [],
  },
  'piercing-rounds-mk3': {
    branch: 'piercing',
    tier: 3,
    cost: 2500,
    needs: ['piercing-rounds-mk2'],
  },
  // Gun grades (ID-303, ID-304): each also needs its mode unlocked (`mode`).
  'grade-legendary': {
    branch: 'grades',
    tier: 1,
    cost: 8000,
    needs: [],
    mode: 'nightmare',
  },
  'grade-mythic': {
    branch: 'grades',
    tier: 2,
    cost: 20_000,
    needs: ['grade-legendary'],
    mode: 'hell',
  },
  'toxin-rounds': {
    branch: 'toxin',
    tier: 1,
    cost: 500,
    needs: [],
  },
  'toxin-rounds-mk2': {
    branch: 'toxin',
    tier: 2,
    cost: 1000,
    needs: ['toxin-rounds'],
  },
  'toxin-rounds-mk3': {
    branch: 'toxin',
    tier: 3,
    cost: 2500,
    needs: ['toxin-rounds-mk2'],
  },
  // Logistics (ID-312): Card pick, five nodes, 5,100 Scrap.
  'extra-reroll-1': { branch: 'reroll', tier: 1, cost: 300, needs: [] },
  'extra-reroll-2': { branch: 'reroll', tier: 2, cost: 800, needs: ['extra-reroll-1'] },
  'extra-reroll-3': { branch: 'reroll', tier: 3, cost: 2000, needs: ['extra-reroll-2'] },
  'extra-ban-1': { branch: 'ban', tier: 1, cost: 500, needs: [] },
  'extra-ban-2': { branch: 'ban', tier: 2, cost: 1500, needs: ['extra-ban-1'] },
  // Logistics (ID-313): Scrap, six nodes, 8,500 Scrap.
  'scrap-find-1': { branch: 'scrap-find', tier: 1, cost: 300, needs: [] },
  'scrap-find-2': { branch: 'scrap-find', tier: 2, cost: 800, needs: ['scrap-find-1'] },
  'scrap-find-3': { branch: 'scrap-find', tier: 3, cost: 1800, needs: ['scrap-find-2'] },
  'scrap-haul-1': { branch: 'scrap-haul', tier: 1, cost: 600, needs: [] },
  'scrap-haul-2': { branch: 'scrap-haul', tier: 2, cost: 1500, needs: ['scrap-haul-1'] },
  'scrap-haul-3': { branch: 'scrap-haul', tier: 3, cost: 3500, needs: ['scrap-haul-2'] },
  // Logistics (ID-314): Finds, nine nodes, 11,800 Scrap.
  'recruiter-1': { branch: 'recruiter', tier: 1, cost: 500, needs: [] },
  'recruiter-2': { branch: 'recruiter', tier: 2, cost: 1200, needs: ['recruiter-1'] },
  'recruiter-3': { branch: 'recruiter', tier: 3, cost: 2500, needs: ['recruiter-2'] },
  'gun-runner-1': { branch: 'gun-runner', tier: 1, cost: 500, needs: [] },
  'gun-runner-2': { branch: 'gun-runner', tier: 2, cost: 1200, needs: ['gun-runner-1'] },
  'gun-runner-3': { branch: 'gun-runner', tier: 3, cost: 2500, needs: ['gun-runner-2'] },
  'draftsman-1': { branch: 'draftsman', tier: 1, cost: 400, needs: [] },
  'draftsman-2': { branch: 'draftsman', tier: 2, cost: 1000, needs: ['draftsman-1'] },
  'draftsman-3': { branch: 'draftsman', tier: 3, cost: 2000, needs: ['draftsman-2'] },
  // Logistics (ID-315): Growth, eight nodes, 12,600 Scrap.
  'field-training-1': { branch: 'field-training', tier: 1, cost: 600, needs: [] },
  'field-training-2': {
    branch: 'field-training',
    tier: 2,
    cost: 1500,
    needs: ['field-training-1'],
  },
  'field-training-3': {
    branch: 'field-training',
    tier: 3,
    cost: 3500,
    needs: ['field-training-2'],
  },
  'swift-patrols-1': { branch: 'swift-patrols', tier: 1, cost: 500, needs: [] },
  'swift-patrols-2': { branch: 'swift-patrols', tier: 2, cost: 1200, needs: ['swift-patrols-1'] },
  'swift-patrols-3': { branch: 'swift-patrols', tier: 3, cost: 2500, needs: ['swift-patrols-2'] },
  'bargain-crafting-1': { branch: 'bargain-crafting', tier: 1, cost: 800, needs: [] },
  'bargain-crafting-2': {
    branch: 'bargain-crafting',
    tier: 2,
    cost: 2000,
    needs: ['bargain-crafting-1'],
  },
  // Logistics (ID-316): Tools, a node for each tool, open from the start; its tier is its chart slot (Auto Combine: slot 3), 600 Scrap.
  'auto-combine': { branch: 'tools', tier: 3, cost: 600, needs: [] },
  // Logistics (ID-317): Bulk Upgrade, Tools slot 2, open from the start, 400 Scrap.
  'bulk-upgrade': { branch: 'tools', tier: 2, cost: 400, needs: [] },
  // Logistics (ID-318): Auto Salvage, Tools slot 4, open from the start, 800 Scrap.
  'auto-salvage': { branch: 'tools', tier: 4, cost: 800, needs: [] },
  // Logistics (ID-319): Auto Best Gun, Tools slot 1, open from the start, 300 Scrap.
  'auto-best-gun': { branch: 'tools', tier: 1, cost: 300, needs: [] },
  // Logistics (ID-334, ID-345): Card Block in three tiers on the Block row, 5,000 Scrap; the third keeps the first ticket's id.
  'card-block-1': { branch: 'block', tier: 1, cost: 500, needs: [] },
  'card-block-2': { branch: 'block', tier: 2, cost: 1500, needs: ['card-block-1'] },
  'card-block': { branch: 'block', tier: 3, cost: 3000, needs: ['card-block-2'] },
};
/**
 * Card Block (ID-334, ID-345): how many upgrade cards the player can keep out of every fight's offers. The
 * cap is the highest tier owned (`tiers`, highest first); the top tier's cap (6) is the most.
 */
export const CARD_BLOCK = {
  tiers: [
    { id: 'card-block', cap: 6 },
    { id: 'card-block-2', cap: 4 },
    { id: 'card-block-1', cap: 2 },
  ],
} as const;
/** The card a Tier 4 node puts in the fight's pool (ID-264); its id is the node's. */
export const TECH_CARD = {
  'wall-machine-gun': 'wall-machine-gun',
  'shock-net': 'shock-net',
  'tar-moat': 'tar-moat',
} as const;
/** The effect numbers of the nodes (ID-263), starting points; Spiked Wall's `spikes` is the first lever. */
export const TECH_FX = {
  /** Wall HP share added; the highest researched counts, not the sum. */
  wallHp: { 'reinforced-wall': 0.15, 'steel-plating': 0.3 },
  /** Rerolls and Bans a horde added to `REROLL.perHorde` / `BAN.perHorde` (ID-312); the highest researched counts, not the sum. */
  rerolls: { 'extra-reroll-1': 1, 'extra-reroll-2': 2, 'extra-reroll-3': 3 },
  bans: { 'extra-ban-1': 1, 'extra-ban-2': 2 },
  /** A win's Scrap added by Scrap Haul, in percent of the win (ID-313); the highest researched counts, not the sum. */
  haul: { 'scrap-haul-1': 10, 'scrap-haul-2': 20, 'scrap-haul-3': 30 },
  /** The chance a won horde pays Scrap Find's extra (ID-313), and the share of the win it adds, in percent (50 = half). */
  scrapFind: { 'scrap-find-1': 0.1, 'scrap-find-2': 0.2, 'scrap-find-3': 0.3 },
  scrapFindShare: 50,
  /**
   * The thresholds the Finds nodes put in place of `SQUAD_JOIN.chance` / `replay`, `SQUAD_BONUS.chance`
   * and `BLUEPRINT.chance` (ID-314), each the whole new chance; the highest researched counts, not the sum.
   */
  join: { 'recruiter-1': 0.2, 'recruiter-2': 0.25, 'recruiter-3': 0.3 },
  joinReplay: { 'recruiter-1': 0.06, 'recruiter-2': 0.07, 'recruiter-3': 0.08 },
  bonus: { 'gun-runner-1': 0.55, 'gun-runner-2': 0.6, 'gun-runner-3': 0.65 },
  blueprint: { 'draftsman-1': 0.2, 'draftsman-2': 0.25, 'draftsman-3': 0.3 },
  /** Field Training's survivor XP bonus from a horde, in percent (ID-315); the highest researched counts, not the sum. */
  xp: { 'field-training-1': 10, 'field-training-2': 20, 'field-training-3': 30 },
  /** Swift Patrols: percent off a World map trip's time at send, and points off the map Reroll's `MAP_REROLL.share` (percent) (ID-315). */
  trip: { 'swift-patrols-1': 10, 'swift-patrols-2': 20, 'swift-patrols-3': 30 },
  rerollCut: { 'swift-patrols-1': 5, 'swift-patrols-2': 10, 'swift-patrols-3': 15 },
  /** Bargain Crafting: percent off a craft's Scrap, and the Scrap a blueprint salvaged by hand pays instead of `BLUEPRINT.salvage` (ID-315). */
  craftCut: { 'bargain-crafting-1': 15, 'bargain-crafting-2': 30 },
  blueprintSalvage: { 'bargain-crafting-1': 7, 'bargain-crafting-2': 10 },
  /** Share of this wave's Shambler HP a second a climbing Crawler loses. */
  spikes: 0.2,
  /** Barbed Wire's bleed factor, and its row HP factor. */
  bleed: 1.25,
  wireHp: 1.5,
  /** Electric Wire's stun in seconds (the immunity after it is the Flashbang's). */
  shockSeconds: 1,
  /** Armour-piercing's share of armour ignored. */
  pierce: 0.2,
  /** Quick Mortars' seconds between Oil Bombs, and Wide Slick's radius factor. */
  oilEvery: 16,
  slick: 1.25,
  /**
   * Mk II and Mk III (ID-284), the highest counts: a factor on Incendiary's burn, Shock's paralysis,
   * Frag's burst, Molotov's fire damage, Toxin Rounds' poison (`toxin`) and its death burst (`toxinBurst`), Toxin Canister's cloud tick (`gas`) and explosion (`gasBurst`; Mk III adds `gasSeconds` to its cloud); Flashbang's extra stun seconds; Mk III's wider reach (a
   * factor on Frag's burst, Flashbang's landing circle) and Molotov's extra fire seconds.
   */
  mk: {
    burn: [1.15, 1.3],
    shock: [1.15, 1.3],
    toxin: [1.15, 1.3],
    toxinBurst: [1.15, 1.3],
    gas: [1.15, 1.3],
    gasBurst: [1.15, 1.3],
    gasSeconds: 2,
    /** Piercing Rounds Mk II and Mk III (ID-296): a factor on the chance of +1 pierce (the card's own cap of 100% holds). */
    pierceChance: [1.1, 1.2],
    frag: [1.15, 1.3],
    fire: [1.15, 1.3],
    stun: [0.5, 1],
    reach: 1.1,
    fireSeconds: 1,
    /**
     * Shock Rounds Mk III's chain lightning (ID-294): each hit arcs to the nearest other enemy within
     * `range` px of the last one struck, up to `jumps` times, each jump `share` of the hit's damage.
     */
    chain: { range: 80, jumps: 2, share: 0.5 },
  },
  /** The cards the Ammo branch strengthens (Armour-piercing acts while one is held; they get offer weight). */
  ammoCards: [
    'hollow-points',
    'incendiary-rounds',
    'shock-rounds',
    'toxin-rounds',
    'piercing-rounds',
    'scavenged-ammo',
  ],
  /** Offer weight a researched node adds to its branch's cards, and the cap on all the extra weight (share of the pool). */
  weight: { perNode: 0.15, cap: 0.25 },
} as const;
