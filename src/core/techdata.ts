import type { HigherMode } from './data.ts';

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
  // Skills (ID-291): Gunship Run's unlock, then each skill's Readiness and Firepower paths (I, II); appended last, as the order is save format.
  'gunship',
  'gunship-ready-1',
  'gunship-ready-2',
  'gunship-fire-1',
  'gunship-fire-2',
  'airstrike-ready-1',
  'airstrike-ready-2',
  'airstrike-fire-1',
  'airstrike-fire-2',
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
  | 'tools'
  | 'airstrike-ready'
  | 'airstrike-fire'
  | 'gunship-ready'
  | 'gunship-fire';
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
  'airstrike-ready',
  'airstrike-fire',
  'gunship-ready',
  'gunship-fire',
];
/** The Research window's tabs (ID-284) and the branches each one's chart shows as rows, in order. */
export const TECH_TABS = {
  upgrades: ['wall', 'wire', 'ammo', 'mortars'],
  kit: ['incendiary', 'shock', 'toxin', 'piercing', 'frag', 'flashbang', 'molotov', 'canister'],
  // Skills (ID-291): a tab of its own, so the Upgrades tab (and `REF_NODES`) is unchanged; two rows a skill.
  skills: ['airstrike-ready', 'airstrike-fire', 'gunship-ready', 'gunship-fire'],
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
/** The nodes, one per id; the Scrap costs add up to 146,300 (gun grades 28,000 of it, Logistics 45,100, Skills 14,100). */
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
  // Skills (ID-291, design "Research Center: skills"), 14,100 Scrap. The columns are Skill (1), I (2), II (3). Gunship Run's
  // unlock sits on the first row and both its paths need it; the Airstrike is free, so its I nodes need nothing.
  gunship: { branch: 'gunship-ready', tier: 1, cost: 1500, needs: [] },
  'gunship-ready-1': { branch: 'gunship-ready', tier: 2, cost: 800, needs: ['gunship'] },
  'gunship-ready-2': { branch: 'gunship-ready', tier: 3, cost: 2000, needs: ['gunship-ready-1'] },
  'gunship-fire-1': { branch: 'gunship-fire', tier: 2, cost: 1000, needs: ['gunship'] },
  'gunship-fire-2': { branch: 'gunship-fire', tier: 3, cost: 2500, needs: ['gunship-fire-1'] },
  'airstrike-ready-1': { branch: 'airstrike-ready', tier: 2, cost: 800, needs: [] },
  'airstrike-ready-2': {
    branch: 'airstrike-ready',
    tier: 3,
    cost: 2000,
    needs: ['airstrike-ready-1'],
  },
  'airstrike-fire-1': { branch: 'airstrike-fire', tier: 2, cost: 1000, needs: [] },
  'airstrike-fire-2': {
    branch: 'airstrike-fire',
    tier: 3,
    cost: 2500,
    needs: ['airstrike-fire-1'],
  },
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
  /**
   * Skills (ID-291), tier I then II, the highest of a path counting, the two paths stacking. Readiness:
   * a factor on the cooldown (both skills), the Airstrike's extra bombs, the Gunship's extra stay seconds.
   * Firepower: a factor on the damage (both), the Airstrike's blast radius, the Gunship's fire circle.
   */
  skill: {
    cooldown: [0.9, 0.8],
    bombs: [3, 6],
    stay: [2, 4],
    damage: [1.1, 1.2],
    blast: [1.1, 1.2],
    circle: [1.2, 1.4],
  },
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

/** The nine Skills nodes (ID-291), the last of `TECH_IDS`: save v34 wrote them, an older save has none. */
export const SKILL_NODES = [
  'gunship',
  'gunship-ready-1',
  'gunship-ready-2',
  'gunship-fire-1',
  'gunship-fire-2',
  'airstrike-ready-1',
  'airstrike-ready-2',
  'airstrike-fire-1',
  'airstrike-fire-2',
] as const satisfies readonly TechId[];
