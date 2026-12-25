// ID-264: a game without the Tier 4 cards plays byte for byte as it did before them. The digests
// are of the finished horde's whole state (its RNG position included), recorded on main.
import { describe, expect, it } from 'vitest';
import { squadAt } from './balance/shared.ts';
import type { TechId } from './techdata.ts';
import { playSquadHorde } from './sim.ts';
import { startSquadHorde } from './hordeonly.ts';
import { asRecorded } from './testing.ts';

/** FNV-1a over the JSON text: enough to tell any change in the numbers. */
function digest(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16)}:${text.length}`;
}

const TIER_1_3: TechId[] = [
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
];

const ARMS: Record<string, { n: number; level: number; tech?: TechId[] }> = {
  'bare-h4': { n: 4, level: 4 },
  'bare-h9': { n: 9, level: 8 },
  'empty-h9': { n: 9, level: 8, tech: [] },
  'tier13-h4': { n: 4, level: 4, tech: TIER_1_3 },
  'tier13-h9': { n: 9, level: 8, tech: TIER_1_3 },
};

/**
 * Digest and RNG position (`rng.s`) of each arm's finished horde, recorded on origin/main at
 * 0.5.206 (Node 25); re-recorded in ID-287 (non-fighting jobs reload slower). ID-285: Toxin Rounds
 * joins every fight's offer pool, so every arm's offers reshuffle; re-recorded (Node 25) after checking
 * that the old values come back with Toxin left out of `SQUAD_CARDS`. ID-286: Toxin Canister joins the pool
 * too (its id is in the state's text, tier13-h9's play reshuffles); re-recorded (Node 25) after checking that
 * the ID-285 values come back with the Canister left out of `SQUAD_CARDS`. ID-320: the two tier13
 * arms re-recorded (Node 25): their plays pick Long Sight or Speed Loaders, whose new effects
 * (tighter spread, a shorter throw gap) change those fights; with the effects backed out, the
 * recorded values above reproduce exactly. The bare and empty arms are unchanged.
 * ID-351: every arm re-recorded (Node 25): Reinforce and Sandbags became Bulwark, one card offered from the
 * start, so every play's offers reshuffle. NODE_22 holds CI's Node 22 values.
 * ID-354: every arm re-recorded (Node 25): Kevlar Vests and First Aid Kits became Vests & Medkits, one card
 * offered from the start (no hurt-survivor gate), so every play's offers reshuffle.
 * ID-352: every arm re-recorded (Node 25): Patch Up and Field Repairs became Repair Crew (rare, offered for a
 * hurt survivor too, and it heals), so every play's offers reshuffle.
 * ID-353: bare-h9 and empty-h9 re-recorded (Node 25): their plays pick Barbed Wire, whose slow and bleed rose;
 * their NODE_22 entries are dropped until CI's Node 22 values are filled in. The other arms are unchanged.
 * ID-350: bare-h4, bare-h9, empty-h9 and tier13-h4 re-recorded (Node 25): a slot that holds a card offers its
 * other cards as add-ons, never as swaps, so those plays' offers reshuffle; their NODE_22 entries (bare-h9,
 * empty-h9) are dropped until CI's Node 22 values are filled in. tier13-h9 is unchanged.
 * ID-355: tier13-h9 re-recorded (Node 25): its play picks Long Sight or Speed Loaders, whose far crit and
 * first-shot bonus change the fight; with both set to 0 the value above reproduces exactly. Its NODE_22
 * entry is dropped until CI's Node 22 value is filled in. The other arms are unchanged.
 * ID-357: bare-h9 and empty-h9 re-recorded (Node 25): their plays pick Barbed Wire, whose level 1 and 2
 * slow and bleed were tuned down; their NODE_22 entries are taken from CI.
 * ID-342: every arm re-recorded (Node 25): the file no longer forces the wave path, so the arms are the
 * clock's plays (the shipping fight since ID-343). The claim they pin is unchanged: no Tier 4 key, and the
 * same RNG position, without the Tier 4 cards. The new values were taken on origin/main (16572f2) with the
 * wave-path import removed, before this ticket's code changes. Their NODE_22 entries are dropped until
 * CI's Node 22 values are filled in.
 * ID-342 (commit 2): the digests re-recorded once more, for the boss field `wave` becoming `stage` (one
 * character longer per boss entry); each equals the value above with `stage` read back as `wave`, and
 * the RNG positions are unchanged.
 * ID-366: every arm re-recorded (Node 25) for the 150 s / 210 s clock, its clock HP factor and the last surge: the fights
 * are different fights. The claim pinned is unchanged: no Tier 4 key, and the RNG position of a play without the Tier 4
 * cards. The Node 22 entries are dropped until CI's values are filled in.
 */
const RECORDED: Record<string, [string, number]> = {
  'bare-h4': ['282ac0ab:5423', 1877610303],
  'bare-h9': ['de5dc9b7:6555', 1172427724],
  'empty-h9': ['de5dc9b7:6555', 1172427724],
  'tier13-h4': ['bc21fdf6:5669', 2765210761],
  'tier13-h9': ['49d9ace:6695', 4079172083],
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there, as in golden-timed.test.ts. The
 * RNG positions are the same; only float text in the state differs. Taken from the branch on CI.
 */
const NODE_22: Record<string, [string, number]> = {
  // ID-366: taken from CI after the 150 s clock re-recorded every arm.
  'bare-h9': ['2233d0c8:6552', 1172427724],
  'empty-h9': ['2233d0c8:6552', 1172427724],
  'tier13-h9': ['ba126db3:6692', 4079172083],
};

/** Node's major version: picks the digests recorded on that runtime. */
const nodeMajor = Number(process.versions.node.split('.')[0]);
const EXPECTED = nodeMajor === 22 ? { ...RECORDED, ...NODE_22 } : RECORDED;

const NEW_KEYS = ['nextGunAt', 'nextNetAt', 'moat', 'gunDps', 'nettedUntil', 'clouds'];

describe('Tier 4 leaves games without it byte-identical (ID-264)', () => {
  for (const [name, arm] of Object.entries(ARMS)) {
    it(`${name}: same digest and RNG position as on main, no new key`, () => {
      const game = { ...squadAt(arm.n, arm.level), ...(arm.tech ? { tech: arm.tech } : {}) };
      const done = playSquadHorde(game, 11, undefined, undefined, arm.n);
      const text = JSON.stringify(done) + JSON.stringify(startSquadHorde(game, 11, 0));
      for (const k of NEW_KEYS) expect(text).not.toContain(`"${k}"`);
      expect([digest(asRecorded(done)), done.rng.s]).toEqual(EXPECTED[name]);
    });
  }
});
