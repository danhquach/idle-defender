// ID-264: a game without the Tier 4 cards plays byte for byte as it did before them. The digests
// are of the finished horde's whole state (its RNG position included), recorded on main.
import './testing-waves.ts';
import { describe, expect, it } from 'vitest';
import { squadAt } from './balance/shared.ts';
import type { TechId } from './data.ts';
import { playSquadHorde } from './sim.ts';
import { startSquadHorde } from './hordeonly.ts';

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
 */
const RECORDED: Record<string, [string, number]> = {
  'bare-h4': ['94226f3:5317', 1889432106],
  'bare-h9': ['29ecf4be:7233', 1620602782],
  'empty-h9': ['29ecf4be:7233', 1620602782],
  'tier13-h4': ['326a5729:5636', 1272749036],
  'tier13-h9': ['55d01a28:6855', 3143956386],
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there, as in golden-normal.test.ts. The
 * RNG positions are the same; only float text in the state differs. Taken from the branch on CI.
 */
const NODE_22: Record<string, [string, number]> = {
  // ID-352: taken from the branch on CI after the re-record above (the old entries went stale).
  // ID-353: bare-h9 and empty-h9 re-taken from CI after their Node 25 values changed.
  // ID-355: tier13-h9 taken from CI after its Node 25 value changed.
  // ID-350: bare-h9 and empty-h9 taken from CI after their Node 25 values changed.
  // ID-357: bare-h9 and empty-h9 taken from CI after their Node 25 values changed.
  'bare-h9': ['2ba2eb9a:7228', 1620602782],
  'empty-h9': ['2ba2eb9a:7228', 1620602782],
  'tier13-h9': ['b412759e:6850', 3143956386],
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
      expect([digest(done), done.rng.s]).toEqual(EXPECTED[name]);
    });
  }
});
