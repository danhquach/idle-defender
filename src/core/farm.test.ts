// ID-098: farming beaten hordes. Replays, first-clear and replay drops, the bad-luck
// guarantee, gun levels, a replay's and a loss's XP, and Squad Power.
import { describe, expect, it } from 'vitest';
import {
  dropCanBeat,
  firstClearWeights,
  gunLevel,
  gunPower,
  replayWeights,
  rollUpgrade,
  squadDropWeights,
  statsOf,
  type OwnedWeapon,
} from './armoury.ts';
import { recruit } from './camp.ts';
import {
  FARM,
  HORROR,
  POWER,
  TIMED,
  BASE_RARITY_ORDER,
  RARITY_ORDER,
  SQUAD_CAP,
  SQUAD_XP_RATE,
  WEAPONS,
  type JobId,
  type BaseRarity,
  type Rarity,
} from './data.ts';
import { hordeXp, newGame, type GameState } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import {
  combineGuns,
  finishSquadHorde,
  highestBeaten,
  isReplay,
  squadDrop,
  squadGain,
  squadResult,
  squadSpec,
  squadXpGains,
  startSquadHorde,
  weakestHeld,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { MODES } from './modes.ts';
import { hordeHp, powerBand, recommendedPower, squadPower, survivorPower } from './squadpower.ts';
import { gunWorth, ratedDps, xpForLevel } from './stats.ts';
import { speedScale, timedSeconds } from './timedhorde.ts';

const NOW = 1_700_000_000_000;

/** A horde-only game with `n` survivors, the next new horde `next`, and `stash`. */
function farmGame(n: number, next: number, stash: OwnedWeapon[] = []): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: next,
    roster: Array.from({ length: n }, (_, i) => recruit(i + 1)),
    camp: { ...g.camp, recruits: n },
    armoury: stash,
  };
}

/** Horde `n` of `game` from `seed`, forced to `outcome` with `wave` reached. */
const ended = (
  game: GameState,
  n: number,
  outcome: 'won' | 'lost',
  seed = 1,
  wave?: number,
): HordeState => {
  const s = startSquadHorde(game, seed, NOW, n);
  return { ...s, outcome, wave: wave ?? (outcome === 'won' ? s.waveCount : s.wave) };
};

const gun = (
  uid: string,
  base: keyof typeof WEAPONS,
  rarity: Rarity,
  level?: number,
): OwnedWeapon => ({ uid, base, rarity, affixes: [], ...(level ? { level } : {}) });

const total = (w: Record<BaseRarity, number>): number =>
  BASE_RARITY_ORDER.reduce((s, r) => s + w[r], 0);

describe('gun level (ID-098)', () => {
  it('multiplies base damage by 1.06 a level above 1, before rarity and affixes (ID-102)', () => {
    const one = gun('h1', 'rifle', 'military');
    const two = gun('h2', 'rifle', 'military', 2);
    const twenty = gun('h20', 'rifle', 'military', 20);
    expect(statsOf(two).damage / statsOf(one).damage).toBeCloseTo(1.06);
    expect(statsOf(twenty).damage / statsOf(one).damage).toBeCloseTo(1.06 ** 19);
    expect(gunPower(twenty)).toBeGreaterThan(gunPower(one));
  });

  it('is 1 for the free pistol and a gun with none', () => {
    expect(gunLevel('pistol')).toBe(1);
    expect(gunLevel(gun('h3', 'smg', 'common'))).toBe(1);
  });

  it('lets a high-level Common beat a low-level Military', () => {
    expect(gunPower(gun('a', 'rifle', 'common', 20))).toBeGreaterThan(
      gunPower(gun('b', 'rifle', 'military', 1)),
    );
  });

  it('combines 3 guns of any levels into one at the highest', () => {
    const g = farmGame(1, 9, [
      gun('h2', 'smg', 'common', 2),
      gun('h7', 'smg', 'common', 7),
      gun('h4', 'smg', 'common', 4),
    ]);
    const r = combineGuns(g, ['h2', 'h7', 'h4']);
    expect(r.ok && r.weapon.level).toBe(7);
    expect(r.ok && r.weapon.rarity).toBe('military');
  });

  it('a combine of level-1 guns stays level 1', () => {
    const g = farmGame(1, 9, [
      gun('h2', 'smg', 'common'),
      gun('h3', 'smg', 'common'),
      gun('h4', 'smg', 'common'),
    ]);
    const r = combineGuns(g, ['h2', 'h3', 'h4']);
    expect(r.ok && gunLevel(r.weapon)).toBe(1);
  });
});

describe('drop weights (ID-098)', () => {
  it('a first clear moves each rarity up one, Relic staying Relic', () => {
    expect(firstClearWeights(1)).toEqual({
      rusty: 0,
      common: 50,
      military: 50,
      prototype: 0,
      relic: 0,
    });
    expect(firstClearWeights(10)).toEqual({
      rusty: 0,
      common: 0,
      military: 25,
      prototype: 40,
      relic: 35,
    });
    for (const n of [1, 4, 7, 10, 30])
      expect(total(firstClearWeights(n))).toBe(total(squadDropWeights(n)));
  });

  it('a replay halves the top rarity, moving the rest to the one below', () => {
    expect(replayWeights(1)).toEqual({
      rusty: 75,
      common: 25,
      military: 0,
      prototype: 0,
      relic: 0,
    });
    expect(replayWeights(10)).toEqual({
      rusty: 0,
      common: 25,
      military: 40,
      prototype: 30,
      relic: 5,
    });
  });

  it('each bad-luck count moves 5 points up one band, from the lowest rarity', () => {
    const base = replayWeights(4);
    const two = replayWeights(4, 2);
    expect(two.rusty).toBe(base.rusty - 2 * FARM.badLuckStep);
    expect(two.common).toBe(base.common + 2 * FARM.badLuckStep);
    expect(total(two)).toBe(total(base));
    // Past the lowest rarity's weight it moves on from the next one.
    const many = replayWeights(1, 20);
    expect(many.rusty).toBe(0);
    expect(total(many)).toBe(100);
  });
});

describe('the horde picker (ID-098)', () => {
  it('opens the next new horde and every one beaten, no other', () => {
    const g = farmGame(3, 5);
    expect(highestBeaten(g)).toBe(4);
    for (const n of [1, 4, 5]) expect(startSquadHorde(g, 1, NOW, n).hordeNumber).toBe(n);
    expect(() => startSquadHorde(g, 1, NOW, 6)).toThrow(RangeError);
    expect(() => startSquadHorde(g, 1, NOW, 0)).toThrow(RangeError);
    expect(() => startSquadHorde(g, 1, NOW, 2.5)).toThrow(RangeError);
    expect(startSquadHorde(g, 1, NOW).hordeNumber).toBe(5);
    expect(isReplay(g, 4)).toBe(true);
    expect(isReplay(g, 5)).toBe(false);
  });

  it('a replay is a normal horde of that number', () => {
    const g = farmGame(3, 5);
    const replay = startSquadHorde(g, 7, NOW, 2);
    const fresh = startSquadHorde({ ...g, hordeNumber: 2 }, 7, NOW);
    expect(replay.waveCount).toBe(fresh.waveCount);
    expect(replay.hpScale).toBe(fresh.hpScale);
  });

  it('a replay win keeps the next new horde, adds nobody and counts a replay', () => {
    const g = farmGame(2, 5);
    const after = finishSquadHorde(g, ended(g, 3, 'won'));
    expect(after.hordeNumber).toBe(5);
    expect(after.roster).toHaveLength(2);
    expect(after.farm.replays).toBe(1);
    expect(squadResult(g, ended(g, 3, 'won')).joined).toEqual([]);
  });

  it('a first clear moves on, adds a survivor and leaves the farm alone', () => {
    const g = { ...farmGame(2, 5), farm: { replays: 3, badLuck: 2 } };
    const after = finishSquadHorde(g, ended(g, 5, 'won'));
    expect(after.hordeNumber).toBe(6);
    // The new survivor asks to join (ID-150).
    expect(after.roster).toHaveLength(2);
    expect(after.joining).toHaveLength(1);
    expect(after.farm).toEqual({ replays: 3, badLuck: 2 });
  });

  it('refuses a horde past the next new one', () => {
    const g = farmGame(2, 5);
    const s = ended({ ...g, hordeNumber: 6 }, 6, 'won');
    expect(() => finishSquadHorde(g, s)).toThrow(RangeError);
  });
});

describe('first-clear and replay drops (ID-098)', () => {
  it('a first clear drops `h<n>` at gun level n, from the moved-up band', () => {
    const g = farmGame(1, 4);
    for (let seed = 1; seed <= 40; seed++) {
      const d = squadDrop(g, ended(g, 4, 'won', seed))!;
      expect(d.kind).toBe('first');
      expect(d.weapon.uid).toBe('h4');
      expect(d.weapon.level).toBe(4);
      expect(firstClearWeights(4)[d.weapon.rarity as BaseRarity]).toBeGreaterThan(0);
    }
  });

  it("a replay drops `r<k>` (the k-th replay win) at the horde's level", () => {
    const g = { ...farmGame(1, 8), farm: { replays: 4, badLuck: 0 } };
    const d = squadDrop(g, ended(g, 6, 'won'))!;
    expect(d.kind).toBe('replay');
    expect(d.weapon.uid).toBe('r5');
    expect(d.weapon.level).toBe(6);
  });

  it('nothing drops on a loss', () => {
    const g = farmGame(1, 8);
    expect(squadDrop(g, ended(g, 6, 'lost'))).toBeNull();
    expect(finishSquadHorde(g, ended(g, 6, 'lost', 1, 1)).armoury).toEqual([]);
  });

  it('the same seed drops the same gun', () => {
    const g = farmGame(1, 8);
    expect(squadDrop(g, ended(g, 6, 'won', 9))).toEqual(squadDrop(g, ended(g, 6, 'won', 9)));
  });
});

describe('the bad-luck guarantee (ID-098)', () => {
  /** A squad of one holding `held`, the next new horde `next`. */
  const holding = (held: OwnedWeapon, next: number, badLuck = 0): GameState => {
    const g = farmGame(1, next);
    return {
      ...g,
      roster: [{ ...g.roster[0]!, loadout: { primary: held, secondary: null, item: null } }],
      farm: { replays: 0, badLuck },
    };
  };

  it('the weakest held gun counts the free pistol', () => {
    const g = farmGame(2, 3);
    expect(weakestHeld(g)).toBe('pistol');
  });

  it('a replay drop that is no upgrade adds 1; an upgrade resets it', () => {
    // A Military LMG at level 5: Horde 3 replays can beat it at times, not always (ID-135: the
    // Carbine lost its crit, so every drop beat a Military Rifle).
    const held = gun('h9', 'lmg', 'military', 5);
    let saw = { up: false, down: false };
    for (let seed = 1; seed <= 200 && !(saw.up && saw.down); seed++) {
      const g = holding(held, 9, 2);
      const s = ended(g, 8, 'won', seed);
      const d = squadDrop(g, s)!;
      const after = finishSquadHorde(g, s);
      if (d.upgrade) {
        expect(after.farm.badLuck).toBe(0);
        saw = { ...saw, up: true };
      } else {
        expect(after.farm.badLuck).toBe(3);
        saw = { ...saw, down: true };
      }
    }
    expect(saw).toEqual({ up: true, down: true });
  });

  it('one short of the guarantee, a drop that is no upgrade reaches it', () => {
    const held = gun('h9', 'lmg', 'military', 5);
    let seed = 1;
    const g = holding(held, 9, FARM.guarantee - 1);
    while (squadDrop(g, ended(g, 8, 'won', seed))!.upgrade && seed < 500) seed++;
    expect(seed).toBeLessThan(500);
    expect(finishSquadHorde(g, ended(g, 8, 'won', seed)).farm.badLuck).toBe(FARM.guarantee);
  });

  it('at the guarantee, the next replay drop is a sure upgrade', () => {
    const held = gun('h9', 'smg', 'military', 9);
    for (let seed = 1; seed <= 30; seed++) {
      const g = holding(held, 10, FARM.guarantee);
      const s = ended(g, 9, 'won', seed);
      const d = squadDrop(g, s)!;
      expect(d.kind).toBe('guaranteed');
      expect(d.upgrade).toBe(true);
      // A sure upgrade is one by Squad Power's rating (ID-248), not by paper dmg/s.
      expect(squadGain(g)(d.weapon)).toBeGreaterThan(0);
      expect(RARITY_ORDER.indexOf(d.weapon.rarity)).toBeGreaterThanOrEqual(
        RARITY_ORDER.indexOf('military'),
      );
      expect(finishSquadHorde(g, s).farm.badLuck).toBe(0);
    }
  });

  it('with no gun here able to beat the weakest, nothing counts and there is no reroll', () => {
    const held = gun('h30', 'shotgun', 'relic', 40);
    const g = holding(held, 41, 3);
    expect(dropCanBeat(replayWeights(2, 3), 2, squadGain(g))).toBe(false);
    const s = ended(g, 2, 'won');
    const d = squadDrop(g, s)!;
    expect(d.noUpgrades).toBe(true);
    expect(d.kind).toBe('replay');
    // It names the lowest horde that could drop an upgrade, and none below it can.
    const from = d.farmFrom!;
    expect(from).toBeGreaterThan(2);
    expect(dropCanBeat(replayWeights(from, 3), from, squadGain(g))).toBe(true);
    expect(dropCanBeat(replayWeights(from - 1, 3), from - 1, squadGain(g))).toBe(false);
    expect(finishSquadHorde(g, s).farm.badLuck).toBe(3);
    // At the guarantee too: an ordinary replay drop, no endless reroll.
    const full = holding(held, 41, FARM.guarantee);
    expect(squadDrop(full, ended(full, 2, 'won'))!.kind).toBe('replay');
  });

  it('names no horde to farm when no horde up to the next new one could beat the weakest', () => {
    const held = gun('h40', 'shotgun', 'relic', 1000);
    const g = holding(held, 41, 0);
    const d = squadDrop(g, ended(g, 2, 'won'))!;
    expect(d.noUpgrades).toBe(true);
    expect(d.farmFrom).toBeNull();
  });

  it('past the most replays a save holds, a replay pays XP but drops nothing and counts nothing', () => {
    const g = { ...farmGame(1, 9), farm: { replays: FARM.maxReplays, badLuck: 2 } };
    const s = ended(g, 6, 'won');
    expect(squadDrop(g, s)).toBeNull();
    const after = finishSquadHorde(g, s);
    expect(after.armoury).toEqual(g.armoury);
    expect(after.farm).toEqual(g.farm);
    expect(after.roster[0]!.xp).toBeGreaterThan(g.roster[0]!.xp);
    // A first clear still drops as ever.
    expect(squadDrop(g, ended(g, 9, 'won'))!.kind).toBe('first');
  });

  it('first clears neither count toward nor reset it', () => {
    const g = holding(gun('h1', 'rifle', 'relic', 1), 3, 2);
    expect(finishSquadHorde(g, ended(g, 3, 'won')).farm.badLuck).toBe(2);
  });

  it('rollUpgrade always ends, and returns null when nothing can beat the gun', () => {
    const rng = createRng(1);
    expect(rollUpgrade(rng, 'r1', replayWeights(1), 1, 1e9, 'rusty')).toBeNull();
    const w = rollUpgrade(
      rng,
      'r1',
      replayWeights(10),
      10,
      gunPower(gun('x', 'rifle', 'military', 10)),
      'military',
    );
    expect(w && gunPower(w)).toBeGreaterThan(gunPower(gun('x', 'rifle', 'military', 10)));
  });
});

describe('an upgrade counts the survivor’s level and profession (ID-152)', () => {
  /** A squad of one Lv `level` `job` holding `held`, the next new horde `next`. */
  const holdingAs = (
    held: OwnedWeapon,
    job: JobId,
    next: number,
    badLuck = 0,
    level = 21,
  ): GameState => {
    const g = farmGame(1, next);
    return {
      ...g,
      roster: [
        {
          ...g.roster[0]!,
          job,
          xp: xpForLevel(level),
          loadout: { primary: held, secondary: null, item: null },
        },
      ],
      farm: { replays: 0, badLuck },
    };
  };

  it('a gun of their profession, weaker on its own, is an upgrade; for an any-gun job it isn’t', () => {
    // ID-248: judged by Squad Power's rating. A Military Assault Rifle outrates a Common Sniper
    // rifle for a Mechanic (no profession gun), but not for a Hunter, whose job the Sniper suits.
    const assault = gun('h1', 'assault', 'military');
    const sniper = gun('x', 'sniper', 'common');
    expect(gunPower(sniper)).toBeLessThan(gunPower(assault));
    expect(squadGain(holdingAs(assault, 'hunter', 3))(sniper)).toBeGreaterThan(0);
    expect(squadGain(holdingAs(assault, 'mechanic', 3))(sniper)).toBeLessThanOrEqual(0);
  });

  it('a gun stronger on its own is no upgrade when it counts for less in Squad Power (ID-248)', () => {
    // A Common Pump Shotgun out-hits a Relic Carbine on paper dmg/s, but its factor in Squad
    // Power is far lower: it is not an upgrade, and the Carbine is still what they hold.
    const carbine = gun('h1', 'rifle', 'relic');
    const pump = gun('x', 'shotgun', 'common');
    const g = holdingAs(carbine, 'mechanic', 3);
    const who = squadSpec(g.roster[0]!);
    expect(gunPower(pump)).toBeGreaterThan(gunPower(carbine));
    expect(ratedDps(who, pump)).toBeLessThan(ratedDps(who, carbine));
    expect(squadGain(g)(pump)).toBeLessThanOrEqual(0);
    // The weakest held gun is theirs, as Squad Power rates it.
    expect(weakestHeld(g)).toEqual(carbine);
  });

  it('a Pump Shotgun that beats the held Carbine on paper but not in Power is not an upgrade (ID-248)', () => {
    // At level 1 with no squad job, and with no squad at all: the rated worth decides.
    const carbine = gun('h1', 'rifle', 'common');
    const pump = gun('x', 'shotgun', 'common');
    expect(gunPower(pump)).toBeGreaterThan(gunPower(carbine));
    expect(gunWorth(pump)).toBeLessThan(gunWorth(carbine));
    const g = farmGame(1, 3);
    const held = {
      ...g,
      roster: [{ ...g.roster[0]!, loadout: { primary: carbine, secondary: null, item: null } }],
    };
    expect(squadGain(held)(pump)).toBeLessThanOrEqual(0);
    // Both guns beat the free pistol, the Carbine by more.
    const none = { ...g, roster: [] };
    expect(squadGain(none)(pump)).toBeGreaterThan(0);
    expect(squadGain(none)(carbine)).toBeGreaterThan(squadGain(none)(pump));
  });

  it('a replay’s upgrade flag and the bad-luck count follow the gain, not the gun alone', () => {
    const held = gun('h4', 'shotgun', 'common', 5);
    const g = holdingAs(held, 'police', 9, 2);
    const gain = squadGain(g);
    let differs = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = ended(g, 8, 'won', seed);
      const d = squadDrop(g, s)!;
      const guns = [d.weapon, ...d.bonus];
      expect(d.upgrade).toBe(guns.some((w) => gain(w) > 0));
      if (d.upgrade !== guns.some((w) => gunPower(w) > gunPower(held))) differs += 1;
      expect(finishSquadHorde(g, s).farm.badLuck).toBe(d.upgrade ? 0 : 3);
    }
    // Some drops hit harder than the Pump Shotgun on paper yet do less for a Police officer.
    expect(differs).toBeGreaterThan(0);
  });

  it('with no squad, an upgrade is a gun worth more than the free pistol', () => {
    const g = { ...farmGame(1, 3), roster: [] };
    const gain = squadGain(g);
    expect(gain(gun('x', 'smg', 'common'))).toBeCloseTo(
      gunWorth(gun('x', 'smg', 'common')) - gunWorth('pistol'),
      9,
    );
    expect(weakestHeld(g)).toBe('pistol');
  });

  it('at the guarantee, the sure upgrade is one in their hands', () => {
    const held = gun('h9', 'sniper', 'military', 9);
    for (let seed = 1; seed <= 10; seed++) {
      const g = holdingAs(held, 'hunter', 10, FARM.guarantee);
      const d = squadDrop(g, ended(g, 9, 'won', seed))!;
      expect(d.kind).toBe('guaranteed');
      expect(d.upgrade).toBe(true);
      expect(squadGain(g)(d.weapon)).toBeGreaterThan(0);
    }
  });
});

describe('XP from replays and losses (ID-098)', () => {
  const xpOf = (g: GameState, s: HordeState): number => squadXpGains(g, s)[0]!.xp;
  const win = (n: number): number => Math.floor(hordeXp(n) * SQUAD_XP_RATE);
  /** `s` lost with the clock at `held` whole stages (a timed loss pays its share, ID-336). */
  const lostHolding = (s: HordeState, held: number): HordeState => ({
    ...s,
    outcome: 'lost' as const,
    time: (held * s.timed!.seconds) / s.waveCount,
  });

  it("a replay pays that horde's XP, half when more than 3 below the highest beaten", () => {
    const g = farmGame(1, 10);
    expect(xpOf(g, ended(g, 6, 'won'))).toBe(win(6));
    expect(xpOf(g, ended(g, 5, 'won'))).toBe(Math.floor(win(5) * FARM.farXp));
    expect(xpOf(g, ended(g, 10, 'won'))).toBe(win(10));
  });

  it('a loss on a far-down replay pays its share of the halved XP', () => {
    const g = farmGame(1, 10);
    const s = startSquadHorde(g, 1, NOW, 5);
    // On the clock a loss pays for the stages held: one short of all of them.
    const lost = lostHolding(s, s.waveCount - 1);
    expect(xpOf(g, lost)).toBe(
      Math.floor(
        (hordeXp(5) * SQUAD_XP_RATE * FARM.farXp * 0.25 * (s.waveCount - 1)) / s.waveCount,
      ),
    );
  });

  it("a loss pays 25% of a win's XP times the stages held share; 0 stages → 0", () => {
    const g = farmGame(1, 6);
    const s = startSquadHorde(g, 1, NOW, 6);
    const lost = (held: number) => lostHolding(s, held);
    expect(xpOf(g, lost(0))).toBe(0);
    expect(xpOf(g, lost(2))).toBe(
      Math.floor((hordeXp(6) * SQUAD_XP_RATE * 0.25 * 2) / s.waveCount),
    );
    const after = finishSquadHorde(g, lost(2));
    expect(after.roster[0]!.xp).toBe(xpOf(g, lost(2)));
    expect(after.hordeNumber).toBe(6);
    expect(finishSquadHorde(g, lost(0))).toBe(g);
    expect(squadResult(g, lost(2)).gains[0]!.xp).toBe(xpOf(g, lost(2)));
  });
});

describe('Squad Power and Recommended Power (ID-098)', () => {
  it('sums each squad survivor, a better gun and a higher level each raising it (ID-146)', () => {
    const g = farmGame(2, 3);
    const one = farmGame(1, 3);
    expect(squadPower(g)).toBeGreaterThan(squadPower(one));
    const armed = {
      ...one,
      roster: [
        {
          ...one.roster[0]!,
          loadout: { primary: gun('h2', 'rifle', 'military', 5), secondary: null, item: null },
        },
      ],
    };
    expect(squadPower(armed)).toBeGreaterThan(squadPower(one));
    const levelled = {
      ...armed,
      roster: [
        {
          ...armed.roster[0]!,
          loadout: { primary: gun('h2', 'rifle', 'military', 9), secondary: null, item: null },
        },
      ],
    };
    expect(squadPower(levelled)).toBeGreaterThan(squadPower(armed));
    const at = (xp: number) => survivorPower({ ...one.roster[0]!, xp });
    expect(at(xpForLevel(5))).toBeGreaterThan(at(0));
    expect(at(xpForLevel(20))).toBeGreaterThan(at(xpForLevel(5)));
  });

  it('counts only the squad, at most SQUAD_CAP', () => {
    const g = farmGame(SQUAD_CAP, 9);
    const more = { ...g, roster: [...g.roster, recruit(SQUAD_CAP + 1)] };
    expect(squadPower(more)).toBe(squadPower(g));
  });

  it("Recommended Power grows with the horde's enemy HP; a boss horde is a spike (ID-102)", () => {
    // The dips between neighbours, named so a new one fails by number (ID-342).
    const hpDips: number[] = [];
    for (let n = 2; n <= 55; n++) if (hordeHp(n) <= hordeHp(n - 1)) hpDips.push(n);
    // ID-366: the boss hordes' clock HP factor (0.85) is dearer than a plain horde's (0.6), so the dips are the hordes after a boss horde only.
    expect(hpDips).toEqual([11, 21, 31, 41, 51]);
    for (let n = 1; n < 45; n++) {
      // On the clock (ID-341) the fitted early table dips a little between neighbours (Horde 6 asks
      // less than Horde 5), so growth is held ten hordes apart.
      expect(hordeHp(n + 10), `Horde ${n + 10}`).toBeGreaterThan(hordeHp(n));
      expect(recommendedPower(n + 10), `Horde ${n + 10}`).toBeGreaterThan(recommendedPower(n));
      const boss = n % HORROR.every === 0;
      // Past a boss horde, the next may ask for less than it, but more than the one before it.
      const before = boss ? recommendedPower(n - 1) : undefined;
      if (before !== undefined)
        expect(recommendedPower(n + 1), `Horde ${n + 1}`).toBeGreaterThan(before);
    }
    // Past the fitted early table, × `late` (ID-136); a horde inside it by its own `early` entry.
    const { k, late, rise, early, boss } = POWER.rec.timed;
    const asked = (n: number, isBoss: boolean): number => {
      const stage = early[n - 1] ?? late * rise ** (n - early.length);
      const bossFactor = isBoss ? boss * MODES.normal.recBoss * TIMED.recBoss.normal : 1;
      return Math.round(
        (stage * bossFactor * k * speedScale(n) * hordeHp(n)) / timedSeconds(isBoss),
      );
    };
    expect(recommendedPower(12)).toBe(asked(12, false));
    expect(recommendedPower(20)).toBe(asked(20, true));
    expect(recommendedPower(10)).toBe(asked(10, true));
    expect(recommendedPower(40)).toBe(asked(40, true));
  });

  it('a new game (one survivor, a pistol) is green at Horde 1, which it always wins', () => {
    const g = newGame('horde');
    expect(powerBand(squadPower(g), recommendedPower(1))).toBe('ok');
    expect(recommendedPower(2)).toBeLessThan(recommendedPower(3));
  });

  it('bands: green at or above, amber within 15% below, red further', () => {
    expect(powerBand(1000, 1000)).toBe('ok');
    expect(powerBand(1200, 1000)).toBe('ok');
    expect(powerBand(850, 1000)).toBe('close');
    expect(powerBand(849, 1000)).toBe('short');
  });
});
