// The horde-only build (ID-066): the new game, the squad on the wall, survivors joining up
// to the cap, loss and retry, no professions, and the fight's limits (cards, cash, perks).
import { describe, expect, it } from 'vitest';
import { rollWeapon, type OwnedWeapon } from './armoury.ts';
import { squadBase } from './base.ts';
import { recruit } from './camp.ts';
import { eligible, isModeCard, isTechCard, rollOffer, UPGRADE_IDS, UPGRADES } from './cards.ts';
import {
  BENCH_XP_SHARE,
  MAX_COUNT,
  BOSS_UNLOCKS,
  COLUMNS,
  FINALE_HORDE,
  RADIO_HORDES,
  ENEMY_RADIUS,
  FIELD,
  SQUAD_SKILLS,
  SQUAD_SPAWN_X,
  STEP,
  WALL,
  WEAPONS,
  HORDE_ONLY,
  SQUAD_CAP,
  type GunBase,
  SQUAD_HP_GROWTH,
  SQUAD_LINE,
  SQUAD_WALL,
  SQUAD_XP_RATE,
  START_PERK,
  START_SKILLS,
  TIMED,
} from './data.ts';
import { hordeXp, newGame, type GameState, type RosterDefender } from './game.ts';
import { gunRange } from './hordeshots.ts';
import { moveDefender, tick } from './horde.ts';
import type { DefenderSpec } from './hordetypes.ts';
import {
  acceptJoins,
  benchXpGains,
  bossReward,
  capSquad,
  finishSquadHorde,
  isEndless,
  radioParts,
  squadUnlocks,
  joiners,
  SQUAD_CARDS,
  squadHpScale,
  squadOf,
  squadResult,
  squadXpGains,
  squadSpec,
  SQUAD_SLOTS,
  slotsByReach,
  squadLine,
  startSquadHorde,
} from './hordeonly.ts';
import { gunOf, type Loadout } from './loadout.ts';
import { createRng } from './rng.ts';
import { enemy } from './testing.ts';
import { playSquadHorde } from './sim.ts';
import { horrorAbility } from './waves.ts';
import {
  critChance,
  damageFactor,
  fireRateFactor,
  reloadTime,
  spreadOf,
  xpForLevel,
} from './stats.ts';

const NOW = 1_700_000_000_000;

/** A survivor with `xp`, as the roster holds one. */
const survivor = (no: number, xp = 0): RosterDefender => ({ ...recruit(no), xp });

/** A horde-only game with `n` survivors (recruits 1…n) at Horde `horde`. */
function squadGame(n: number, horde = 1): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: horde,
    roster: Array.from({ length: n }, (_, i) => survivor(i + 1)),
    camp: { ...g.camp, recruits: n },
  };
}

/** Horde `game.hordeNumber` forced to `outcome` on its first step (for finish tests). */
const ended = (game: GameState, outcome: 'won' | 'lost') => ({
  ...startSquadHorde(game, 1, NOW),
  outcome,
});

describe('the horde-only flag and new game (ID-066)', () => {
  it('the build is horde-only', () => {
    expect(HORDE_ONLY).toBe(true);
  });

  it('starts at Horde 1 with one survivor carrying a pistol, no named starters', () => {
    const g = newGame('horde');
    expect(g.hordeNumber).toBe(1);
    expect(g.roster).toHaveLength(1);
    expect(g.roster[0]).toEqual(recruit(1));
    expect(g.roster[0]!.loadout).toEqual({ primary: 'pistol', secondary: null, item: null });
    expect(g.roster.map((d) => d.id)).not.toContain('bob');
    expect(g.camp.recruits).toBe(1);
    expect(g.reserve).toEqual([]);
    // The rest is the full game's, kept as it is: each fight brings its own base.
    expect({ ...g, roster: [], camp: { ...g.camp, recruits: 0 } }).toEqual({
      ...newGame(),
      roster: [],
    });
  });

  it('keeps the full state shape: the same fields as the full game, from the same factory', () => {
    expect(Object.keys(newGame('horde')).sort()).toEqual(Object.keys(newGame()).sort());
    expect(newGame()).toEqual(newGame('full'));
  });

  it('the horde-only base: one wall of the squad tier and nothing else (ID-068)', () => {
    const b = squadBase();
    expect(b.layers).toHaveLength(1);
    expect(b.layers[0]!.slots.every((s) => s !== null && s.tier === SQUAD_WALL)).toBe(true);
    expect(b.layers[0]!.slots.every((s) => s!.hp === s!.maxHp)).toBe(true);
    expect(b.posts).toEqual([]);
    expect(b.turrets).toEqual([]);
    expect(b.traps).toEqual([]);
  });
});

describe('the squad in a horde (ID-066)', () => {
  it('every survivor starts on the firing line, in their slot from the middle out; nobody on the bench', () => {
    const g = squadGame(SQUAD_CAP);
    const s = startSquadHorde(g, 7, NOW);
    expect(s.defenders.map((d) => d.id)).toEqual(g.roster.map((d) => d.id));
    expect(s.defenders.map((d) => s.posts[d.postId]!.kind)).toEqual(Array(SQUAD_CAP).fill('line'));
    expect(s.defenders.map((d) => d.postId)).toEqual([...SQUAD_LINE.order]);
    for (const d of s.defenders) expect(s.posts[d.postId]!.defenderId).toBe(d.id);
    expect(s.bench).toEqual([]);
    expect(s.tookPart).toEqual(g.roster.map((d) => d.id));
  });

  it('fights on a full wall whatever the saved base holds', () => {
    const g = squadGame(2);
    for (const seg of g.base.layers[0]!.slots) if (seg) seg.hp = 1;
    const s = startSquadHorde(g, 7, NOW);
    for (const seg of s.layers[0]!.segments) expect(seg.hp).toBe(seg.maxHp);
  });

  it('only the squad cap fights: the rest of an over-full roster sits out', () => {
    const g = squadGame(SQUAD_CAP + 2);
    expect(startSquadHorde(g, 7, NOW).defenders).toHaveLength(SQUAD_CAP);
    expect(squadOf(g)).toEqual(g.roster.slice(0, SQUAD_CAP));
  });

  it('ignores injuries and patrols: everyone fights', () => {
    const g = squadGame(3);
    g.roster[1]!.injuredUntil = NOW + 1e9;
    expect(startSquadHorde(g, 7, NOW).defenders).toHaveLength(3);
  });

  it('no cash, shop or research; the new game’s skills, free (ID-100); Steady Fire always on at level 1', () => {
    const s = startSquadHorde(squadGame(1), 7, NOW);
    expect(s.cash).toBe(0);
    expect(s.cashRate).toBe(0);
    expect(s.skills).toEqual([...START_SKILLS]);
    expect(s.freeSkills).toEqual({ power: SQUAD_SKILLS.solo }); // the lone Airstrike works ×2 (ID-139)
    expect(s.research).toEqual([]);
    expect(s.perks).toEqual([START_PERK]);
    expect(s.perkLevels).toEqual({ [START_PERK]: 1 });
    expect(s.turrets).toEqual([]);
  });

  it('beaten boss hordes add their cards to the pool for good, replays included (ID-127)', () => {
    const at = (horde: number, fight = horde) =>
      startSquadHorde(squadGame(1, horde), 7, NOW, fight).research;
    expect(at(10)).toEqual([]);
    expect(at(11)).toEqual(['hollow-points']);
    expect(at(11, 3)).toEqual(['hollow-points']);
    expect(at(20)).toEqual(['hollow-points']);
    expect(at(21)).toEqual(['hollow-points', 'field-repairs']);
    expect(at(40)).toEqual(['hollow-points', 'field-repairs']);
    // Heavy Rounds is a card the squad's pool can offer once unlocked; Field Repairs (ID-352) is the skill Repair Crew then gives.
    const s = startSquadHorde(squadGame(1, 21), 7, NOW);
    expect(eligible(s, 'hollow-points')).toBe(true);
    expect(eligible({ ...s, research: [] }, 'hollow-points')).toBe(false);
    expect(s.research).toContain('field-repairs');
  });

  it('a survivor carries only their primary and their profession, no loadout profession; a non-gun primary becomes the pistol', () => {
    const d: RosterDefender = {
      ...survivor(1),
      loadout: { primary: 'pistol', secondary: 'knife', item: 'shield' },
    };
    expect(squadSpec(d)).toEqual({
      id: d.id,
      name: d.name,
      loadout: { primary: 'pistol', secondary: null, item: null },
      xp: d.xp,
      plain: true,
      job: d.job,
    });
    const odd = { ...d, loadout: { ...d.loadout, primary: 'knife' as const } };
    expect(squadSpec(odd).loadout.primary).toBe('pistol');
    expect(startSquadHorde({ ...squadGame(1), roster: [d] }, 1, NOW).defenders[0]!.plain).toBe(
      true,
    );
  });

  it('offers only stat, behaviour and barrier cards: no power or recruit cards', () => {
    const allowed = ['stat', 'behaviour', 'barrier'];
    expect(SQUAD_CARDS.every((id) => allowed.includes(UPGRADES[id].category))).toBe(true);
    // Every allowed card is in: the list is the categories, not a hand pick; but for the mode
    // cards (ID-222) and the Tier 4 research cards (ID-264), which join a fight's pool only once a
    // mode unlocks them or their node is researched.
    expect([...SQUAD_CARDS].sort()).toEqual(
      UPGRADE_IDS.filter(
        (id) => allowed.includes(UPGRADES[id].category) && !isModeCard(id) && !isTechCard(id),
      ).sort(),
    );
    // The ID-077 set, and none of the cards it replaced.
    for (const id of [
      'speed-loaders',
      'extended-mags',
      'concussion-rounds',
      'shock-rounds',
      'toxin-rounds',
      'toxin-canister',
      'incendiary-rounds',
      'frag-grenades',
      'barbed-wire',
    ] as const) {
      expect(SQUAD_CARDS).toContain(id);
    }
    for (const gone of [
      'split-shot',
      'explode-on-kill',
      'chain-lightning',
      'cleave',
      'slow-field',
      'spiked-walls',
      'burning-rounds',
      'stopping-power',
    ]) {
      expect(UPGRADE_IDS as readonly string[]).not.toContain(gone);
    }
    const s = startSquadHorde(squadGame(SQUAD_CAP), 3, NOW);
    for (let seed = 1; seed <= 300; seed++) {
      for (const card of rollOffer(createRng(seed), s)) {
        expect(card.kind).toBe('upgrade');
        if (card.kind === 'upgrade') expect(SQUAD_CARDS).toContain(card.id);
      }
    }
  });

  it('enemy HP climbs SQUAD_HP_GROWTH.early per horde to the cap, then late', () => {
    // Hordes 1–2 eased so they're sure wins (ID-097); Horde 3 at full growth and Horde 4
    // a step above it (ID-163), so the wall is threatened before Horde 5.
    expect(squadHpScale(1)).toBe(0.8);
    expect(squadHpScale(2)).toBeCloseTo(0.9 * SQUAD_HP_GROWTH.early, 9);
    expect(squadHpScale(3)).toBeCloseTo(SQUAD_HP_GROWTH.early ** 2, 9);
    expect(squadHpScale(4)).toBeCloseTo(1.2 * SQUAD_HP_GROWTH.early ** 3, 9);
    // Never above Horde 5's: each of Horde 4's enemies is no tougher than the next horde's.
    expect(squadHpScale(4)).toBeLessThanOrEqual(squadHpScale(5));
    expect(squadHpScale(SQUAD_CAP)).toBeCloseTo(SQUAD_HP_GROWTH.early ** (SQUAD_CAP - 1), 9);
    // Hordes 8–10 eased (ID-102): Brutes join at 8, the first boss at 10. Full growth from 11.
    for (const [n, ease] of [
      [8, 0.85],
      [9, 0.75],
      [10, 0.75],
    ] as const) {
      expect(squadHpScale(n)).toBeCloseTo(
        ease * SQUAD_HP_GROWTH.early ** (SQUAD_CAP - 1) * SQUAD_HP_GROWTH.late ** (n - SQUAD_CAP),
        9,
      );
    }
    // From Horde 11 the last factor holds (ID-128: the size held waves no longer bring).
    for (const n of [SQUAD_CAP + 5, 20, 40]) {
      expect(squadHpScale(n)).toBeCloseTo(
        1.15 * SQUAD_HP_GROWTH.early ** (SQUAD_CAP - 1) * SQUAD_HP_GROWTH.late ** (n - SQUAD_CAP),
        9,
      );
    }
    let s = startSquadHorde(squadGame(1, 3), 2, NOW);
    while (s.enemies.length === 0) s = tick(s, 1);
    // The clock's own factor on a plain horde (ID-366) rides on the squad's HP scale.
    expect(s.hpScale).toBeCloseTo(squadHpScale(3) * TIMED.clockHp.horde, 9);
    expect(s.enemies[0]!.maxHp).toBe(Math.round(s.enemies[0]!.maxHp));
  });
});

describe('no professions (ID-066)', () => {
  const gunner = { loadout: { primary: 'pistol', secondary: null, item: null } } as const;
  const plain = { ...gunner, plain: true } as const;

  it('a plain survivor gets no Gunner fire rate, reload, crit or spread', () => {
    expect(fireRateFactor(plain, 'pistol')).toBe(1);
    expect(fireRateFactor(gunner, 'pistol')).toBeGreaterThan(1);
    expect(reloadTime(plain, 'pistol')).toBeGreaterThan(reloadTime(gunner, 'pistol'));
    expect(critChance(plain)).toBe(0);
    expect(spreadOf(plain, 'pistol')).toBeGreaterThan(spreadOf(gunner, 'pistol'));
  });

  it('a plain survivor keeps their level bonus (ID-146), and gets no off-profession penalty', () => {
    const xp = xpForLevel(11);
    expect(critChance({ ...plain, xp })).toBeGreaterThan(0);
    expect(reloadTime({ ...plain, xp }, 'pistol')).toBeLessThan(reloadTime(plain, 'pistol'));
    expect(spreadOf({ ...plain, xp }, 'pistol')).toBeLessThan(spreadOf(plain, 'pistol'));
    // A Ripper's loadout with a specialised gun: the penalty is a profession's, so none.
    const sniper: OwnedWeapon = { uid: 'h1', base: 'sniper', rarity: 'common', affixes: [] };
    const ripper: Loadout = { primary: sniper, secondary: 'knife', item: null };
    expect(damageFactor({ loadout: ripper }, sniper)).toBeLessThan(1);
    expect(damageFactor({ loadout: ripper, plain: true }, sniper)).toBe(1);
    expect(reloadTime({ loadout: ripper, plain: true }, sniper)).toBeLessThan(
      reloadTime({ loadout: ripper }, sniper),
    );
  });
});

describe('after a horde (ID-066)', () => {
  it('a win gives each survivor XP at the squad rate and moves on', () => {
    const g = squadGame(2, 4);
    const next = finishSquadHorde(g, ended(g, 'won'));
    expect(next.hordeNumber).toBe(5);
    const xp = Math.floor(hordeXp(4) * SQUAD_XP_RATE);
    expect(next.roster.slice(0, 2).map((d) => d.xp)).toEqual([xp, xp]);
  });

  it('a win has one survivor ask to join; accepted, they are in the squad for the next horde', () => {
    const g = squadGame(2);
    const asked = finishSquadHorde(g, ended(g, 'won'));
    // Asking (ID-150): not in the camp until accepted.
    expect(asked.roster.map((d) => d.id)).toEqual(['recruit-1', 'recruit-2']);
    expect(asked.joining).toEqual([recruit(3, 1)]); // rolled with the horde's seed (ID-149)
    const next = acceptJoins(asked);
    expect(next.roster.map((d) => d.id)).toEqual(['recruit-1', 'recruit-2', 'recruit-3']);
    expect(next.joining).toBeUndefined();
    expect(next.camp.recruits).toBe(3);
    expect(next.camp.offers).toEqual([]);
    expect(startSquadHorde(next, 1, NOW).defenders.map((d) => d.id)).toContain('recruit-3');
    expect(squadResult(g, ended(g, 'won')).joined).toEqual([recruit(3, 1)]);
  });

  it('past 6, a win whose roll misses adds nobody (seed 1, ID-147)', () => {
    const g = squadGame(SQUAD_CAP);
    expect(joiners(g, 1)).toEqual([]);
    const next = finishSquadHorde(g, ended(g, 'won'));
    expect(next.roster).toHaveLength(SQUAD_CAP);
    expect(next.camp.recruits).toBe(SQUAD_CAP);
    expect(squadResult(g, ended(g, 'won')).joined).toEqual([]);
  });

  it('a loss with no wave cleared gives nothing and changes nothing: the same horde again', () => {
    const g = squadGame(3, 6);
    const lost = ended(g, 'lost');
    expect(finishSquadHorde(g, lost)).toBe(g);
    const r = squadResult(g, lost);
    expect(r.gains.map((x) => x.xp)).toEqual([0, 0, 0]);
    expect(r).toMatchObject({ joined: [], rests: [], drop: null });
  });

  it('a real loss, then the retry: every survivor back at full HP and the wall full', () => {
    const g = squadGame(1, 8);
    const lost = playSquadHorde(g, 1);
    expect(lost.outcome).toBe('lost');
    expect(lost.defenders.length + lost.injured.length).toBe(1);
    expect(lost.layers[0]!.segments.some((seg) => seg.hp < seg.maxHp)).toBe(true);
    const back = finishSquadHorde(g, lost);
    expect(back.hordeNumber).toBe(8);
    // On the clock a loss pays the XP of the stages held; nothing else about the roster moves.
    expect(back.roster.map((d) => ({ ...d, xp: 0 }))).toEqual(
      g.roster.map((d) => ({ ...d, xp: 0 })),
    );
    const again = startSquadHorde(back, 2, NOW);
    expect(again.hordeNumber).toBe(8);
    expect(again.defenders.map((d) => d.hp)).toEqual(again.defenders.map((d) => d.maxHp));
    expect(again.injured).toEqual([]);
    for (const seg of again.layers[0]!.segments) expect(seg.hp).toBe(seg.maxHp);
  });

  it('refuses a horde still on, or another game’s', () => {
    const g = squadGame(1, 3);
    expect(() => finishSquadHorde(g, startSquadHorde(g, 1, NOW))).toThrow(RangeError);
    expect(() => finishSquadHorde({ ...g, hordeNumber: 2 }, ended(g, 'won'))).toThrow(RangeError);
    expect(() => squadResult(g, startSquadHorde(g, 1, NOW))).toThrow(RangeError);
  });

  it('the finale is a win like any other: play goes on as Endless', () => {
    const g = squadGame(SQUAD_CAP, FINALE_HORDE);
    const next = finishSquadHorde(g, ended(g, 'won'));
    expect(next.hordeNumber).toBe(FINALE_HORDE + 1);
    expect(isEndless(g)).toBe(false);
    expect(isEndless(next)).toBe(true);
  });
});

describe('the evacuation goal (ID-127)', () => {
  it('the radio parts are the boss hordes 10, 20 and 30, the last the finale', () => {
    expect(RADIO_HORDES).toEqual([10, 20, 30]);
    expect(FINALE_HORDE).toBe(30);
    for (const n of RADIO_HORDES) expect(horrorAbility(n)).not.toBeNull();
    for (const n of Object.keys(BOSS_UNLOCKS)) expect(RADIO_HORDES).toContain(Number(n));
  });

  it('counts parts from the hordes beaten, so a save needs nothing new', () => {
    const parts = (horde: number): number => radioParts({ hordeNumber: horde });
    expect([1, 10, 11, 20, 21, 30, 31, 99].map(parts)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(isEndless({ hordeNumber: 30 })).toBe(false);
    expect(isEndless({ hordeNumber: 31 })).toBe(true);
    expect(squadUnlocks({ hordeNumber: 1 })).toEqual([]);
  });

  it('a boss horde’s first clear gives its part and unlock; replays and other hordes nothing', () => {
    expect(bossReward({ hordeNumber: 10 }, 10)).toEqual({
      part: 1,
      unlock: 'hollow-points',
      finale: false,
    });
    expect(bossReward({ hordeNumber: 20 }, 20)).toEqual({
      part: 2,
      unlock: 'field-repairs',
      finale: false,
    });
    expect(bossReward({ hordeNumber: 30 }, 30)).toEqual({ part: 3, unlock: null, finale: true });
    expect(bossReward({ hordeNumber: 11 }, 10)).toBeNull();
    expect(bossReward({ hordeNumber: 31 }, 30)).toBeNull();
    expect(bossReward({ hordeNumber: 40 }, 40)).toBeNull();
    expect(bossReward({ hordeNumber: 5 }, 5)).toBeNull();
  });
});

describe('the squad cap on an older roster (ID-066)', () => {
  it('keeps the 6 with the most XP, in roster order; the rest go to the reserve', () => {
    const roster = [10, 50, 0, 40, 30, 20, 60, 5].map((xp, i) => survivor(i + 1, xp));
    const g = { ...newGame('horde'), roster, reserve: [survivor(20)] };
    const capped = capSquad(g);
    expect(capped.roster.map((d) => d.xp)).toEqual([10, 50, 40, 30, 20, 60]);
    expect(capped.reserve.map((d) => d.id)).toEqual(['recruit-20', 'recruit-3', 'recruit-8']);
  });

  it('a tie keeps the earlier one; a roster at the cap or under is left as it is', () => {
    const roster = Array.from({ length: SQUAD_CAP + 1 }, (_, i) => survivor(i + 1, 5));
    expect(capSquad({ ...newGame('horde'), roster }).reserve.map((d) => d.id)).toEqual([
      `recruit-${SQUAD_CAP + 1}`,
    ]);
    const g = squadGame(SQUAD_CAP);
    expect(capSquad(g)).toBe(g);
  });
});

describe('the firing line (ID-068)', () => {
  const front = COLUMNS[0]! + WALL.depth;

  it('six fixed slots in one row behind the wall, spaced evenly top to bottom', () => {
    expect(SQUAD_SLOTS).toHaveLength(SQUAD_CAP);
    for (const p of SQUAD_SLOTS) {
      expect(p.x).toBe(COLUMNS[0]! + SQUAD_LINE.offset);
      expect(p.x).toBeLessThan(COLUMNS[0]!);
    }
    const ys = SQUAD_SLOTS.map((p) => p.y);
    const gap = FIELD.height / SQUAD_CAP;
    expect(ys[0]).toBeCloseTo(gap / 2, 9);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]!).toBeCloseTo(gap, 9));
    expect(FIELD.height - ys.at(-1)!).toBeCloseTo(gap / 2, 9);
  });

  it('every slot is a line post in the fight, in slot order, after the base’s (none)', () => {
    const s = startSquadHorde(squadGame(1), 7, NOW);
    expect(s.posts.map((p) => p.kind)).toEqual(Array(SQUAD_CAP).fill('line'));
    expect(s.posts.map((p) => ({ x: p.x, y: p.y }))).toEqual(SQUAD_SLOTS);
    expect(s.posts.map((p) => p.id)).toEqual(SQUAD_SLOTS.map((_, i) => i));
  });

  it('fills the slots in join order, from the middle out, each slot once', () => {
    expect([...SQUAD_LINE.order].sort((a, b) => a - b)).toEqual(SQUAD_SLOTS.map((_, i) => i));
    for (let n = 1; n <= SQUAD_CAP; n++) {
      const g = squadGame(n);
      const s = startSquadHorde(g, 7, NOW);
      const byId = new Map(s.defenders.map((d) => [d.id, d.postId]));
      expect(g.roster.map((d) => byId.get(d.id))).toEqual(SQUAD_LINE.order.slice(0, n));
      // The rest of the line stays empty.
      expect(s.posts.filter((p) => p.defenderId === null)).toHaveLength(SQUAD_CAP - n);
    }
    // The first two flank the middle; the last two are the ends.
    const mid = FIELD.height / 2;
    const at = (k: number) => SQUAD_SLOTS[SQUAD_LINE.order[k]!]!.y;
    expect(Math.abs(at(0) - mid)).toBeCloseTo(Math.abs(at(1) - mid), 9);
    expect(SQUAD_LINE.order.slice(-2).sort((a, b) => a - b)).toEqual([0, SQUAD_CAP - 1]);
  });

  it('no towers, turrets, ground or wall-walk posts or traps in the fight state', () => {
    for (let n = 1; n <= SQUAD_CAP; n++) {
      const s = startSquadHorde(squadGame(n), 7, NOW);
      expect(s.turrets).toEqual([]);
      expect(s.traps).toEqual([]);
      expect(s.posts.every((p) => p.kind === 'line')).toBe(true);
    }
    // A full game base with towers in the save doesn't leak into the fight.
    const g = squadGame(2);
    expect(g.base.posts.some((p) => p.kind === 'tower')).toBe(true);
    expect(startSquadHorde(g, 7, NOW).posts.some((p) => p.kind !== 'line')).toBe(false);
  });

  it('a slot shoots at a tower’s range: the starting pistol reaches the whole wall from the first slot', () => {
    const s = startSquadHorde(squadGame(1), 7, NOW);
    const first = s.posts[SQUAD_LINE.order[0]!]!;
    expect(gunRange(s, first, 'pistol')).toBe(gunOf('pistol').range * SQUAD_LINE.range);
    const r = ENEMY_RADIUS;
    for (const y of [r, FIELD.height / 2, FIELD.height - r]) {
      expect(Math.hypot(front + r - first.x, y - first.y)).toBeLessThanOrEqual(
        gunRange(s, first, 'pistol'),
      );
    }
  });

  it('with the line full, every gun reaches the wall’s front from some slot', () => {
    const s = startSquadHorde(squadGame(SQUAD_CAP), 7, NOW);
    // The shortest-ranged gun there is, at the line's factor (no range cards yet).
    const shortest = Math.min(
      ...Object.values(WEAPONS)
        .filter((w) => w.kind === 'gun' || w.kind === 'sidearm')
        .map((w) => (w as { range: number }).range),
    );
    expect(gunRange(s, s.posts[0]!, 'pistol')).toBe(
      (WEAPONS.pistol as { range: number }).range * SQUAD_LINE.range,
    );
    for (let y = ENEMY_RADIUS; y <= FIELD.height - ENEMY_RADIUS; y += 4) {
      const near = Math.min(...s.posts.map((p) => Math.hypot(front + ENEMY_RADIUS - p.x, y - p.y)));
      expect(near).toBeLessThanOrEqual(shortest * SQUAD_LINE.range);
    }
  });

  it.each([
    ['in front of the survivor', 0.5],
    ['at the wall’s top end', 0],
    ['at the wall’s bottom end', 1],
  ])('an enemy pressed against the wall %s is shot over the wall', (_, share) => {
    let s = startSquadHorde(squadGame(1), 7, NOW);
    s.toSpawn = 0;
    const y =
      share === 0.5 ? s.defenders[0]!.y : ENEMY_RADIUS + share * (FIELD.height - 2 * ENEMY_RADIUS);
    const e = enemy(s, { x: front + ENEMY_RADIUS, y, hp: 1e6, maxHp: 1e6 });
    s = tick(s, 3);
    const after = s.enemies.find((x) => x.id === e.id)!;
    // Still held at the wall, and hit from behind it.
    expect(after.x).toBeGreaterThanOrEqual(front);
    expect(after.hp).toBeLessThan(1e6);
    expect(s.layers[0]!.segments.every((seg) => seg.hp > 0)).toBe(true);
  });

  it('enemies spawn at the nearer squad spawn edge, inside the field', () => {
    expect(SQUAD_SPAWN_X).toBeLessThan(FIELD.right);
    expect(SQUAD_SPAWN_X).toBeGreaterThan(front);
    let s = startSquadHorde(squadGame(1), 7, NOW);
    expect(s.spawnX).toBe(SQUAD_SPAWN_X);
    // The clock's spawn curve starts slow: step until the first enemy has come.
    for (let i = 0; i < 1200 && s.enemies.length === 0; i++) s = tick(s, STEP);
    expect(s.enemies.length).toBeGreaterThan(0);
    for (const e of s.enemies) expect(e.x).toBeLessThanOrEqual(SQUAD_SPAWN_X);
    expect(s.enemies[0]!.x).toBeGreaterThan(SQUAD_SPAWN_X - 10);
  });
});

describe('fixed slots (ID-068)', () => {
  it('a survivor can’t move onto an empty slot or off their own', () => {
    const s = startSquadHorde(squadGame(2), 7, NOW);
    const free = s.posts.find((p) => p.defenderId === null)!;
    const moved = moveDefender(s, s.defenders[0]!.id, free.id);
    expect(moved).toEqual({ ok: false, code: 'hold-slots' });
  });
});

describe('the firing line by gun reach (ID-248, #505)', () => {
  type Base = GunBase | 'knife';
  const spec = (id: number, base: Base): DefenderSpec => ({
    id: `r${id}`,
    name: `R${id}`,
    loadout: {
      primary: base === 'knife' ? base : rollWeapon(createRng(id), `g${id}`, base, 'military', 1),
      secondary: null,
      item: null,
    },
  });
  const specs = (bases: readonly Base[]): DefenderSpec[] => bases.map((b, i) => spec(i + 1, b));

  it('a squad of one gun keeps the old slots exactly, at every size', () => {
    for (let n = 1; n <= 8; n++) {
      const order = squadLine(n).order;
      expect(slotsByReach(specs(Array(n).fill('rifle')), order)).toEqual(order.slice(0, n));
    }
  });

  it('a mix puts the shotguns in the middle and the Sniper rifles on the edges', () => {
    const bases = ['sniper', 'shotgun', 'rifle', 'sniper', 'shotgun', 'rifle'] as const;
    const order = squadLine(6).order;
    const slots = slotsByReach(specs([...bases]), order);
    // Shortest first: shotguns (squad 1, 4), then Carbines (2, 5), then Sniper rifles (0, 3).
    expect(slots[1]).toBe(order[0]);
    expect(slots[4]).toBe(order[1]);
    expect(slots[2]).toBe(order[2]);
    expect(slots[5]).toBe(order[3]);
    expect(slots[0]).toBe(order[4]);
    expect(slots[3]).toBe(order[5]);
    expect([slots[0]!, slots[3]!].sort((a, b) => a - b)).toEqual([0, 5]);
  });

  it('sizes 1, 6, 7 and 8 each use every slot of their line once', () => {
    for (const n of [1, 6, 7, 8]) {
      const order = squadLine(n).order;
      const bases = Array.from(
        { length: n },
        (_, i) => (['sniper', 'shotgun', 'rifle'] as const)[i % 3]!,
      );
      const slots = slotsByReach(specs([...bases]), order);
      expect([...slots].sort((a, b) => a - b)).toEqual(
        [...order.slice(0, n)].sort((a, b) => a - b),
      );
      // The first shotgun (squad 1) has the shortest reach and takes the middle.
      if (n > 1) expect(slots[1]).toBe(order[0]);
    }
    const eight = slotsByReach(
      specs(['sniper', 'sniper', 'rifle', 'rifle', 'shotgun', 'shotgun', 'smg', 'smg']),
      squadLine(8).order,
    );
    expect(eight[4]).toBe(squadLine(8).order[0]);
    expect([eight[0]!, eight[1]!].sort((a, b) => a - b)).toEqual([0, 7]);
  });

  it('a non-gun primary counts as reach 0 and takes the middle', () => {
    const order = squadLine(3).order;
    const slots = slotsByReach(specs(['shotgun', 'rifle', 'knife']), order);
    expect(slots[2]).toBe(order[0]);
    expect(slots[0]).toBe(order[1]);
    expect(slots[1]).toBe(order[2]);
  });

  it('startSquadHorde stands the squad by reach, the first survivor still the one set out', () => {
    const g = squadGame(6);
    const bases = ['sniper', 'shotgun', 'rifle', 'sniper', 'shotgun', 'rifle'] as const;
    const mixed: GameState = {
      ...g,
      roster: g.roster.map((d, i) => ({
        ...d,
        loadout: { ...d.loadout, primary: spec(i + 1, bases[i]!).loadout.primary },
      })),
    };
    const s = startSquadHorde(mixed, 7, NOW);
    const post = new Map(s.defenders.map((d) => [d.id, d.postId]));
    const order = SQUAD_LINE.order;
    expect(mixed.roster.map((d) => post.get(d.id))).toEqual([
      order[4],
      order[0],
      order[2],
      order[5],
      order[1],
      order[3],
    ]);
    expect(s.defenders[0]!.id).toBe(mixed.roster[0]!.id);
    // Each post holds who stands on it.
    for (const d of s.defenders) expect(s.posts[d.postId]!.defenderId).toBe(d.id);
  });
});

describe('bench XP share (ID-206)', () => {
  /** Two fighters (recruits 1-2) and two on the bench (3-4), at Horde 4. */
  const benched = (): GameState => ({
    ...squadGame(2, 4),
    reserve: [survivor(3), survivor(4)],
    camp: { ...squadGame(2, 4).camp, recruits: 4 },
  });
  const xpOf = (g: GameState, id: string): number =>
    [...g.roster, ...g.reserve].find((d) => d.id === id)!.xp;
  const fighterXp = Math.floor(hordeXp(4) * SQUAD_XP_RATE);

  it('the share is one constant, 25% by default', () => {
    expect(BENCH_XP_SHARE).toBe(0.25);
  });

  it('a win gives each bench survivor the share of a fighter, rounded down; fighters unchanged', () => {
    const g = benched();
    const next = finishSquadHorde(g, ended(g, 'won'));
    const share = Math.floor(fighterXp * BENCH_XP_SHARE);
    expect(share).toBeGreaterThan(0);
    expect(xpOf(next, 'recruit-1')).toBe(fighterXp);
    expect(xpOf(next, 'recruit-2')).toBe(fighterXp);
    expect(xpOf(next, 'recruit-3')).toBe(share);
    expect(xpOf(next, 'recruit-4')).toBe(share);
  });

  it('rounds down: fighters +50 pays the bench +12', () => {
    const g = benched();
    const h = ended(g, 'won');
    const gains = benchXpGains(g, h, [{ xp: 50 }]);
    expect(gains.map((x) => x.xp)).toEqual([12, 12]);
  });

  it('a loss pays the bench a share of the fighters loss XP', () => {
    const g = benched();
    const h = { ...ended(g, 'lost'), wave: 6 };
    const fought = squadXpGains(g, h)[0]!.xp;
    const next = finishSquadHorde(g, h);
    expect(xpOf(next, 'recruit-1')).toBe(fought);
    expect(xpOf(next, 'recruit-3')).toBe(Math.floor(fought * BENCH_XP_SHARE));
  });

  it('a loss that paid nothing pays the bench nothing', () => {
    const g = benched();
    const next = finishSquadHorde(g, ended(g, 'lost'));
    expect(squadXpGains(g, ended(g, 'lost')).every((x) => x.xp === 0)).toBe(true);
    expect(xpOf(next, 'recruit-3')).toBe(0);
  });

  it('a bench survivor who swapped in fought: full XP, not the share', () => {
    const g = benched();
    const won = ended(g, 'won');
    // Recruit 3 came off the bench mid-fight (ID-148): on the wall, and in `tookPart`.
    const h = {
      ...won,
      defenders: [...won.defenders, { ...won.defenders[0]!, id: 'recruit-3', name: 'Recruit 3' }],
      tookPart: [...won.tookPart, 'recruit-3'],
    };
    const next = finishSquadHorde(g, h);
    expect(xpOf(next, 'recruit-3')).toBe(fighterXp);
    expect(xpOf(next, 'recruit-4')).toBe(Math.floor(fighterXp * BENCH_XP_SHARE));
  });

  it('a resting bench survivor gets the share too', () => {
    const g = benched();
    g.reserve[0] = { ...g.reserve[0]!, rest: 2 };
    const next = finishSquadHorde(g, ended(g, 'won'));
    expect(xpOf(next, 'recruit-3')).toBe(Math.floor(fighterXp * BENCH_XP_SHARE));
  });

  it('the result reports the bench gains and a bench level-up like a fighter', () => {
    const g = benched();
    // One XP short of level 2: the share tips them over.
    g.reserve[0] = { ...g.reserve[0]!, xp: xpForLevel(2) - 1 };
    const r = squadResult(g, ended(g, 'won'));
    expect(r.gains.map((x) => x.id)).toEqual(['recruit-1', 'recruit-2']);
    expect(r.bench.map((x) => x.id)).toEqual(['recruit-3', 'recruit-4']);
    expect(r.bench[0]!.levels).toBe(1);
    expect(r.bench[0]!.level).toBe(2);
    expect(r.bench[1]!.levels).toBe(0);
    expect(r.bench[0]!.xp).toBe(Math.floor(fighterXp * BENCH_XP_SHARE));
  });

  it('nobody fought: no bench gains', () => {
    expect(benchXpGains(benched(), ended(benched(), 'won'), [])).toEqual([]);
  });

  it('uses the mean of differing fighter XP, floored', () => {
    const g = benched();
    const gains = benchXpGains(g, ended(g, 'won'), [{ xp: 50 }, { xp: 70 }]);
    expect(gains.map((x) => x.xp)).toEqual([15, 15]);
    expect(benchXpGains(g, ended(g, 'won'), [{ xp: 10 }, { xp: 11 }])[0]!.xp).toBe(2);
  });

  it('bench XP is capped where a save reads it', () => {
    const g = benched();
    g.reserve[0] = { ...g.reserve[0]!, xp: MAX_COUNT - 1 };
    const next = finishSquadHorde(g, ended(g, 'won'));
    expect(xpOf(next, 'recruit-3')).toBe(MAX_COUNT);
  });

  it('with nobody on the bench, nothing changes', () => {
    const g = squadGame(2, 4);
    expect(squadResult(g, ended(g, 'won')).bench).toEqual([]);
  });
});
