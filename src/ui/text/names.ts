// Names the screens build from ids and numbers (ID-269): a mode's horde, a mode's unlock, a
// rest, a patrol place, a research queue entry; and every id-keyed name table (each typed by
// its core table, so a new id without a name fails tsc).
import { tripMsCut } from '../../core/scout.ts';
import { MODE_UNLOCK_HORDE, modeBefore, type Mode } from '../../core/modes.ts';
import {
  BAN,
  BLUEPRINT,
  CARD,
  COMBINE_COUNT,
  CRAFT,
  DANGER_IDS,
  GUN_UPGRADE,
  MAP_REROLL,
  GRADES,
  RARITIES,
  REROLL,
  SQUAD_BONUS,
  SQUAD_CAP,
  SQUAD_JOIN,
  TOP_CRIT,
  AREAS,
  AUTO_SALVAGE,
  DANGERS,
  ENEMY_TRAITS,
  ITEMS,
  JOBS,
  LOCATIONS,
  PLAZAS,
  ORDERS,
  PERKS,
  CAMP_PICKS,
  BATTERIES,
  SHOP,
  SKILLS,
  THEMES,
  TIERS,
  TRAPS,
  isPlaza,
  type AutoSalvage,
  type PlaceId,
  type Profession,
  type ResearchId,
} from '../../core/data.ts';
import {
  CARD_BLOCK,
  TECH_FX,
  type TechBranch,
  type TechGroup,
  type TechId,
} from '../../core/techdata.ts';
import { perkOfEntry, type QueueId } from '../../core/research.ts';
import { RARITY_NAME } from './guns.ts';

/** Horde `local` of `mode` as the screens name it (ID-267): "Normal 12", "Nightmare 30", "Hell 15". */
export const hordeName = (mode: Mode, local: number): string => `${MODE_NAME[mode]} ${local}`;

/** What a locked `mode` asks, as the start screen says it. */
export const unlockHint = (mode: Mode): string => {
  const before = modeBefore(mode);
  return before === null
    ? ''
    : `Hold ${hordeName(before, MODE_UNLOCK_HORDE)} to unlock ${MODE_NAME[mode]}`;
};

/** The same in a few words, for a narrow line: "Hell: hold Nightmare 50"; empty for an open mode. */
export const unlockShort = (mode: Mode): string => {
  const before = modeBefore(mode);
  return before === null ? '' : `${MODE_NAME[mode]}: hold ${hordeName(before, MODE_UNLOCK_HORDE)}`;
};

/** "Resting: 2 hordes" / "Resting: 1 horde" (ID-147). */
export const restLabel = (rest: number): string =>
  `Resting: ${rest} ${rest === 1 ? 'horde' : 'hordes'}`;

/** A patrol place's name: a plaza's or a location's. */
export const placeName = (id: PlaceId): string =>
  isPlaza(id) ? PLAZA_NAME[id] : LOCATION_NAME[id];

/**
 * A research queue entry's name: a node's, or "Fortify level 3" for a perk's next level
 * (`level` from `entryOf` / `entryLevel`).
 */
export function entryName(id: QueueId, level: number | null): string {
  const perk = perkOfEntry(id);
  return perk === null || level === null
    ? RESEARCH_NAME[id as ResearchId]
    : `${PERK_NAME[perk]} level ${level}`;
}

/** Each World map area's name. */
export const AREA_NAME: Readonly<Record<keyof typeof AREAS, string>> = {
  police: 'Police station',
  military: 'Military depot',
  pharmacy: 'Pharmacy',
  hospital: 'Hospital',
  hardware: 'Hardware store',
  electronics: 'Electronics store',
};

/** Each danger level's name. */
export const DANGER_NAME: Readonly<Record<keyof typeof DANGERS, string>> = {
  safe: 'Safe',
  risky: 'Risky',
  dangerous: 'Dangerous',
};

/** Each enemy trait's name (Nightmare and Hell). */
export const ENEMY_TRAIT_NAME: Readonly<Partial<Record<keyof typeof ENEMY_TRAITS, string>>> = {
  runner: 'Swift',
  crawler: 'Skittering',
  spewer: 'Slick',
  swollen: 'Bloated',
  screamer: 'Darting',
  brute: 'Plated',
  horror: 'Hulking',
};

/** Each carried item's name. */
export const ITEM_NAME: Readonly<Record<keyof typeof ITEMS, string>> = {
  shield: 'Shield',
};

/** Each profession's name. */
export const JOB_NAME: Readonly<Record<keyof typeof JOBS, string>> = {
  police: 'Police officer',
  soldier: 'Soldier',
  hunter: 'Hunter',
  guard: 'Security guard',
  builder: 'Construction worker',
  paramedic: 'Paramedic',
  mechanic: 'Mechanic',
  chef: 'Chef',
  teacher: 'Teacher',
  scavenger: 'Scavenger',
  student: 'Student',
};

/** Each patrol location's name (full game). */
export const LOCATION_NAME: Readonly<Record<keyof typeof LOCATIONS, string>> = {
  'gas-station': 'Gas station',
  supermarket: 'Supermarket',
  electronics: 'Electronics store',
  hardware: 'Hardware store',
  pharmacy: 'Pharmacy',
  construction: 'Construction site',
  police: 'Police station',
  hospital: 'Hospital',
  military: 'Military depot',
  crater: 'The crater',
};

/** Each plaza's name (full game). */
export const PLAZA_NAME: Readonly<Record<keyof typeof PLAZAS, string>> = {
  riverside: 'Riverside Plaza',
  'strip-mall': 'Strip mall',
};

/** Each patrol order's name (full game). */
export const ORDER_NAME: Readonly<Record<keyof typeof ORDERS, string>> = {
  loot: 'Save the loot',
  balanced: 'Balanced',
  people: 'Save the people',
};

/** Each commander perk's name. */
export const PERK_NAME: Readonly<Record<keyof typeof PERKS, string>> = {
  'steady-fire': 'Steady Fire',
  'scavengers-eye': "Scavenger's Eye",
  fortify: 'Fortify',
  'butchers-hunger': "Butcher's Hunger",
  'rally-call': 'Rally Call',
  'second-look': 'Second Look',
  overclock: 'Overclock',
  'power-saver': 'Power Saver',
};

/** Each commander perk's effect. */
export const PERK_TEXT: Readonly<Record<keyof typeof PERKS, string>> = {
  'steady-fire': 'Guns fire 12.5% faster',
  'scavengers-eye': '+25% horde cash',
  fortify: 'Barrier segments +30% max HP',
  'butchers-hunger': 'Blade and tool kills heal the nearest damaged wall 3 HP',
  'rally-call': 'Recruit cards appear twice as often',
  'second-look': 'Extra card rerolls: 1 a wave',
  overclock: 'Turrets +20% damage, +10% energy use',
  'power-saver': 'Turrets use 25% less energy',
};

/** Each camp pick's name (full game). */
export const CAMP_PICK_NAME: Readonly<Record<keyof typeof CAMP_PICKS, string>> = {
  scavenging: 'Scavenging',
  stockpile: 'Stockpile',
  salvage: 'Salvage Crew',
  medic: 'Field Medic',
  foraging: 'Foraging',
};

/** Each camp pick's effect (full game). */
export const CAMP_PICK_TEXT: Readonly<Record<keyof typeof CAMP_PICKS, string>> = {
  scavenging: '+5% horde cash per kill',
  stockpile: 'Start each horde with +10 cash',
  salvage: 'Repairs cost 10% less',
  medic: 'Injuries heal 10% faster',
  foraging: '+5% patrol materials and Gas',
};

/** Each battery's name (full game). */
export const BATTERY_NAME: Readonly<Record<keyof typeof BATTERIES, string>> = {
  makeshift: 'Makeshift',
  standard: 'Standard',
  'high-capacity': 'High-capacity',
  military: 'Military',
};

/** Each shop item's name. */
export const SHOP_NAME: Readonly<Record<keyof typeof SHOP, string>> = {
  adrenaline: 'Adrenaline',
  overdrive: 'Overdrive',
  patch: 'Patch wall',
  fix: 'Fix turret',
};

/** Each active skill's name (the boss skills' are `SKILL_NAME` in hudbase.ts). */
export const ACTIVE_SKILL_NAME: Readonly<Record<keyof typeof SKILLS, string>> = {
  airstrike: 'Airstrike',
  gunship: 'Gunship Run',
};

/** Each horde theme's name. */
export const THEME_NAME: Readonly<Record<keyof typeof THEMES, string>> = {
  stampede: 'Stampede',
  ironwall: 'Iron Wall',
  crawl: 'Crawl',
  bloat: 'Bloat Tide',
};

/** Each horde theme's tip. */
export const THEME_TIP: Readonly<Record<keyof typeof THEMES, string>> = {
  stampede: 'Fast and many. Bring fast-firing guns, slows and knockback.',
  ironwall: 'Few, armoured, very tough. Bring heavy guns and armour piercing.',
  crawl: 'Low and hard to hit; they climb the wall. Bring spread or light guns.',
  bloat: 'Their blasts break the wall. Long-range guns kill them far out; take Bulwark.',
};

/** Each wall tier's name. */
export const TIER_NAME: Readonly<Record<keyof typeof TIERS, string>> = {
  wood: 'Wood',
  metal: 'Metal',
  concrete: 'Concrete',
  reinforced: 'Reinforced',
};

/** Each trap's name. */
export const TRAP_NAME: Readonly<Record<keyof typeof TRAPS, string>> = {
  spikes: 'Spikes',
  wire: 'Barbed wire',
};

/** Each research node's name (full game). */
export const RESEARCH_NAME: Readonly<Record<ResearchId, string>> = {
  'metal-walls': 'Metal walls',
  'auto-turret': 'Auto-turret',
  airstrike: 'Airstrike',
  'scavengers-eye': "Scavenger's Eye",
  fortify: 'Fortify',
  'butchers-hunger': "Butcher's Hunger",
  'rally-call': 'Rally Call',
  'second-look': 'Second Look',
  overclock: 'Overclock',
  'power-saver': 'Power Saver',
  'perk-slot-2': 'Perk slot 2',
  'perk-slot-3': 'Perk slot 3',
  'perk-slot-4': 'Perk slot 4',
  'high-capacity-batteries': 'High-capacity batteries',
  'military-batteries': 'Military batteries',
  'sharpened-spikes': 'Sharpened spikes',
  'razor-wire': 'Razor wire',
  'glue-traps': 'Glue traps',
  'incendiary-traps': 'Incendiary traps',
  'corrosive-traps': 'Corrosive traps',
  'paralyzing-traps': 'Paralyzing traps',
  'hollow-points': 'Heavy Rounds card',
  'field-repairs': 'Field Repairs skill',
  'more-cars': 'More cars',
};

/** A loadout's profession, as the full game names it. */
export const PROFESSION_NAME: Readonly<Record<Profession, string>> = {
  gunner: 'Gunner',
  ripper: 'Ripper',
  engineer: 'Engineer',
};

/** Each difficulty mode's name. */
export const MODE_NAME: Readonly<Record<Mode, string>> = {
  normal: 'Normal',
  nightmare: 'Nightmare',
  hell: 'Hell',
};

/** An enemy kind's trait name (Nightmare and Hell); '' for a kind with none. */
export const traitName = (kind: keyof typeof ENEMY_TRAITS): string => ENEMY_TRAIT_NAME[kind] ?? '';

/** Each Research Center node's name (ID-263). */
export const TECH_NAME: Readonly<Record<TechId, string>> = {
  'reinforced-wall': 'Reinforced Wall',
  'steel-plating': 'Steel Plating',
  'spiked-wall': 'Spiked Wall',
  'razor-wire': 'Razor Wire',
  'thick-coils': 'Thick Coils',
  'electric-wire': 'Electric Wire',
  'hand-loads': 'Hand-loads',
  'armour-piercing': 'Armour-piercing',
  'quick-mortars': 'Quick Mortars',
  'wide-slick': 'Wide Slick',
  'napalm-mortar': 'Napalm Mortar',
  'wall-machine-gun': 'Wall Machine Gun',
  'shock-net': 'Shock Net',
  'tar-moat': 'Tar Moat',
  'incendiary-rounds': 'Incendiary Rounds',
  'incendiary-rounds-mk2': 'Incendiary Mk II',
  'incendiary-rounds-mk3': 'Incendiary Mk III',
  'shock-rounds': 'Shock Rounds',
  'shock-rounds-mk2': 'Shock Mk II',
  'shock-rounds-mk3': 'Shock Mk III',
  'frag-grenades': 'Frag Grenades',
  'frag-grenades-mk2': 'Frag Mk II',
  'frag-grenades-mk3': 'Frag Mk III',
  flashbang: 'Flashbang',
  'flashbang-mk2': 'Flashbang Mk II',
  'flashbang-mk3': 'Flashbang Mk III',
  molotov: 'Molotov',
  'molotov-mk2': 'Molotov Mk II',
  'molotov-mk3': 'Molotov Mk III',
  'toxin-rounds': 'Toxin Rounds',
  'toxin-rounds-mk2': 'Toxin Mk II',
  'toxin-rounds-mk3': 'Toxin Mk III',
  'toxin-canister': 'Toxin Canister',
  'toxin-canister-mk2': 'Canister Mk II',
  'toxin-canister-mk3': 'Canister Mk III',
  'piercing-rounds-mk2': 'Piercing Mk II',
  'piercing-rounds-mk3': 'Piercing Mk III',
  'grade-legendary': 'Legendary guns',
  'grade-mythic': 'Mythic guns',
  'extra-reroll-1': 'Extra Reroll I',
  'extra-reroll-2': 'Extra Reroll II',
  'extra-reroll-3': 'Extra Reroll III',
  'extra-ban-1': 'Extra Ban I',
  'extra-ban-2': 'Extra Ban II',
  'scrap-find-1': 'Scrap Find I',
  'scrap-find-2': 'Scrap Find II',
  'scrap-find-3': 'Scrap Find III',
  'scrap-haul-1': 'Scrap Haul I',
  'scrap-haul-2': 'Scrap Haul II',
  'scrap-haul-3': 'Scrap Haul III',
  'recruiter-1': 'Recruiter I',
  'recruiter-2': 'Recruiter II',
  'recruiter-3': 'Recruiter III',
  'gun-runner-1': 'Gun Runner I',
  'gun-runner-2': 'Gun Runner II',
  'gun-runner-3': 'Gun Runner III',
  'draftsman-1': 'Draftsman I',
  'draftsman-2': 'Draftsman II',
  'draftsman-3': 'Draftsman III',
  'field-training-1': 'Field Training I',
  'field-training-2': 'Field Training II',
  'field-training-3': 'Field Training III',
  'swift-patrols-1': 'Swift Patrols I',
  'swift-patrols-2': 'Swift Patrols II',
  'swift-patrols-3': 'Swift Patrols III',
  'bargain-crafting-1': 'Bargain Crafting I',
  'bargain-crafting-2': 'Bargain Crafting II',
  'auto-combine': 'Auto Combine',
  'bulk-upgrade': 'Bulk Upgrade',
  'auto-salvage': 'Auto Salvage',
  'auto-best-gun': 'Auto Best Gun',
  'card-block-1': 'Card Block I',
  'card-block-2': 'Card Block II',
  'card-block': 'Card Block III',
  // Skills (ID-291).
  gunship: 'Gunship Run',
  'gunship-ready-1': 'Gunship Readiness I',
  'gunship-ready-2': 'Gunship Readiness II',
  'gunship-fire-1': 'Gunship Firepower I',
  'gunship-fire-2': 'Gunship Firepower II',
  'airstrike-ready-1': 'Airstrike Readiness I',
  'airstrike-ready-2': 'Airstrike Readiness II',
  'airstrike-fire-1': 'Airstrike Firepower I',
  'airstrike-fire-2': 'Airstrike Firepower II',
};

/** Each node in one word, for a Tier 4 combo's locked face ("Needs Armour + Spiked"; ID-264). */
export const TECH_SHORT: Readonly<Record<TechId, string>> = {
  'reinforced-wall': 'Reinforced',
  'steel-plating': 'Steel',
  'spiked-wall': 'Spiked',
  'razor-wire': 'Razor',
  'thick-coils': 'Coils',
  'electric-wire': 'Electric',
  'hand-loads': 'Hand-loads',
  'armour-piercing': 'Armour',
  'quick-mortars': 'Quick',
  'wide-slick': 'Wide',
  'napalm-mortar': 'Napalm',
  'wall-machine-gun': 'Gun',
  'shock-net': 'Net',
  'tar-moat': 'Moat',
  'incendiary-rounds': 'Incendiary',
  'incendiary-rounds-mk2': 'Incendiary Mk II',
  'incendiary-rounds-mk3': 'Incendiary Mk III',
  'shock-rounds': 'Shock',
  'shock-rounds-mk2': 'Shock Mk II',
  'shock-rounds-mk3': 'Shock Mk III',
  'frag-grenades': 'Frag',
  'frag-grenades-mk2': 'Frag Mk II',
  'frag-grenades-mk3': 'Frag Mk III',
  flashbang: 'Flashbang',
  'flashbang-mk2': 'Flashbang Mk II',
  'flashbang-mk3': 'Flashbang Mk III',
  molotov: 'Molotov',
  'molotov-mk2': 'Molotov Mk II',
  'molotov-mk3': 'Molotov Mk III',
  'toxin-rounds': 'Toxin',
  'toxin-rounds-mk2': 'Toxin Mk II',
  'toxin-rounds-mk3': 'Toxin Mk III',
  'toxin-canister': 'Canister',
  'toxin-canister-mk2': 'Canister Mk II',
  'toxin-canister-mk3': 'Canister Mk III',
  'piercing-rounds-mk2': 'Piercing Mk II',
  'piercing-rounds-mk3': 'Piercing Mk III',
  'grade-legendary': 'Legendary',
  'grade-mythic': 'Mythic',
  'extra-reroll-1': 'Reroll I',
  'extra-reroll-2': 'Reroll II',
  'extra-reroll-3': 'Reroll III',
  'extra-ban-1': 'Ban I',
  'extra-ban-2': 'Ban II',
  'scrap-find-1': 'Find I',
  'scrap-find-2': 'Find II',
  'scrap-find-3': 'Find III',
  'scrap-haul-1': 'Haul I',
  'scrap-haul-2': 'Haul II',
  'scrap-haul-3': 'Haul III',
  'recruiter-1': 'Recruit I',
  'recruiter-2': 'Recruit II',
  'recruiter-3': 'Recruit III',
  'gun-runner-1': 'Runner I',
  'gun-runner-2': 'Runner II',
  'gun-runner-3': 'Runner III',
  'draftsman-1': 'Draft I',
  'draftsman-2': 'Draft II',
  'draftsman-3': 'Draft III',
  'field-training-1': 'Training I',
  'field-training-2': 'Training II',
  'field-training-3': 'Training III',
  'swift-patrols-1': 'Patrols I',
  'swift-patrols-2': 'Patrols II',
  'swift-patrols-3': 'Patrols III',
  'bargain-crafting-1': 'Crafting I',
  'bargain-crafting-2': 'Crafting II',
  'auto-combine': 'Auto Combine',
  'bulk-upgrade': 'Bulk Upgrade',
  'auto-salvage': 'Auto Salvage',
  'auto-best-gun': 'Auto Best Gun',
  'card-block-1': 'Block I',
  'card-block-2': 'Block II',
  'card-block': 'Block III',
  // Skills (ID-291): the chart's faces carry the tier; the row says which skill.
  gunship: 'Gunship Run',
  'gunship-ready-1': 'Readiness I',
  'gunship-ready-2': 'Readiness II',
  'gunship-fire-1': 'Firepower I',
  'gunship-fire-2': 'Firepower II',
  'airstrike-ready-1': 'Readiness I',
  'airstrike-ready-2': 'Readiness II',
  'airstrike-fire-1': 'Firepower I',
  'airstrike-fire-2': 'Firepower II',
};

/** A number to at most 3 decimals, no trailing zeros: 0.345, 3.5, 4. */
const sec = (x: number): string => String(Number(x.toFixed(3)));
/** A share as a percent to at most 2 decimals: 3.45, 28.75, 13. */
const pc = (x: number): string => String(Number((x * 100).toFixed(2)));
/** A list of numbers as "a / b / c". */
const per = (xs: readonly number[], f: (x: number) => string): string => xs.map(f).join(' / ');
const MK = TECH_FX.mk;
const mkPct = (f: number): string => `+${Math.round((f - 1) * 100)}%`;

/** "4 Rerolls a horde, in place of 3." for a node that raises a per-horde count from `from` to `to` (ID-312). */
const countWords = (noun: string, to: number, from: number, first: boolean): string =>
  `${to} ${noun} a horde, in place of ${first ? '' : 'the '}${from}.`;

/** The cap of Card Block tier `id` (ID-345). */
const tierCap = (id: TechId): number => CARD_BLOCK.tiers.find((t) => t.id === id)!.cap;

/** "Unlocks “Blocked cards” here: up to 2 upgrade cards are never offered in a fight…" (Card Block I, ID-345); a later tier names the cap it replaces. */
const blockWords = (cap: number, from: number | null): string =>
  from === null
    ? `Unlocks “Blocked cards” here: up to ${cap} upgrade cards are never offered in a fight. Set between hordes; a Ban still lasts one fight.`
    : `Up to ${cap} blocked cards, in place of ${from}.`;

/** "Each win has a 10% chance to pay +50% of its Scrap." (Scrap Find I, ID-313); a later tier names the chance it replaces. */
const findWords = (chance: number, from: number | null): string =>
  from === null
    ? `Each win has a ${pc(chance)}% chance to pay +${TECH_FX.scrapFindShare}% of its Scrap.`
    : `${pc(chance)}% chance, in place of the ${pc(from)}%.`;

/** "Win Scrap +10%." (Scrap Haul I, ID-313); a later tier names the share it replaces. */
const haulWords = (pct: number, from: number | null): string =>
  from === null ? `Win Scrap +${pct}%.` : `Win Scrap +${pct}%, in place of the +${from}%.`;

/** "A survivor joins a first clear at 20% (with 6 survivors or more) and a replay win at 6%, in place of 15% and 5%." (Recruiter I, ID-314); a later tier names the chances it replaces. */
const recruitWords = (first: number, replay: number, from: readonly [number, number]): string =>
  `A survivor joins a first clear at ${pc(first)}% (with ${SQUAD_CAP} survivors or more) and a replay win at ${pc(replay)}%, in place of ${pc(from[0])}% and ${pc(from[1])}%.`;

/** "Each of a win's 2 bonus-gun rolls hits at 55%, in place of 50%." (Gun Runner I, ID-314). */
const runnerWords = (chance: number, from: number): string =>
  `Each of a win's ${SQUAD_BONUS.rolls} bonus-gun rolls hits at ${pc(chance)}%, in place of ${pc(from)}%.`;

/** "A win drops a blueprint at 20%, in place of 15%." (Draftsman I, ID-314). */
const draftWords = (chance: number, from: number): string =>
  `A win drops a blueprint at ${pc(chance)}%, in place of ${pc(from)}%.`;

/** "Survivor XP from a horde +10%." (Field Training I, ID-315); a later tier names the bonus it replaces. */
const trainWords = (pct: number, from: number | null): string =>
  from === null
    ? `Survivor XP from a horde +${pct}%.`
    : `Survivor XP from a horde +${pct}%, in place of the +${from}%.`;

/** A trip's minutes at each danger with `cut` percent off: "27 / 54 / 108". */
const tripMinutes = (cut: number): string =>
  DANGER_IDS.map((d) => String(tripMsCut(d, cut) / 60_000)).join(' / ');

/** "World map trips 10% shorter (27 / 54 / 108 min); the map Reroll costs 45% of a win's Scrap (50% today)." (Swift Patrols I, ID-315); a later tier names what it replaces. */
const swiftWords = (
  id: keyof typeof TECH_FX.trip,
  prev: keyof typeof TECH_FX.trip | null,
): string => {
  const share = Math.round(MAP_REROLL.share * 100);
  const cut = TECH_FX.trip[id];
  const reroll = share - TECH_FX.rerollCut[id];
  return prev === null
    ? `World map trips ${cut}% shorter (${tripMinutes(cut)} min); the map Reroll costs ${reroll}% of a win's Scrap (${share}% today).`
    : `${cut}% shorter (${tripMinutes(cut)} min), in place of ${TECH_FX.trip[prev]}%; Reroll ${reroll}%, in place of ${share - TECH_FX.rerollCut[prev]}%.`;
};

/** A craft's lowest and highest Scrap with `cut` percent off: "17 to 187". */
const craftRange = (cut: number): string =>
  `${Math.ceil((CRAFT.min * (100 - cut)) / 100)} to ${Math.ceil(((CRAFT.min + CRAFT.step * CRAFT.steps) * (100 - cut)) / 100)}`;

/** "A craft costs 15% less Scrap (20 to 220 becomes 17 to 187); a salvaged blueprint pays 7 Scrap (5 today)." (Bargain Crafting I, ID-315); II names what it replaces. */
const bargainWords = (
  id: keyof typeof TECH_FX.craftCut,
  prev: keyof typeof TECH_FX.craftCut | null,
): string => {
  const cut = TECH_FX.craftCut[id];
  const pays = TECH_FX.blueprintSalvage[id];
  return prev === null
    ? `A craft costs ${cut}% less Scrap (${craftRange(0)} becomes ${craftRange(cut)}); a salvaged blueprint pays ${pays} Scrap (${BLUEPRINT.salvage} today).`
    : `${cut}% less (${craftRange(cut)}), in place of ${TECH_FX.craftCut[prev]}%; a salvaged blueprint pays ${pays}, in place of ${TECH_FX.blueprintSalvage[prev]}.`;
};

const SK = TECH_FX.skill;
const SKG = SKILLS.gunship;
const SKA = SKILLS.airstrike;
/** A factor as "+10%" / "-20%". */
const up = (f: number): string => `+${Math.round((f - 1) * 100)}%`;
const down = (f: number): string => `-${Math.round((1 - f) * 100)}%`;
/** A px or s number rounded to at most 2 decimals, so 60.000000000000004 reads 60. */
const n2 = (x: number): string => String(Number(x.toFixed(2)));

/** An Airstrike Readiness node's words (ID-291): the bombs and the cooldown, tier `t` (0 or 1), replacing the one before. */
const strikeReady = (t: 0 | 1): string =>
  `+${SK.bombs[t]} bombs (${SKA.count + SK.bombs[t]} in all, still one every ${SKA.every} s) and the cooldown ${down(SK.cooldown[t])} (${n2(SKA.cooldown * SK.cooldown[t])} s)${t === 1 ? ', in place of Readiness I' : ''}.`;
/** An Airstrike Firepower node's words (ID-291): bomb damage and each bomb's blast radius. */
const strikeFire = (t: 0 | 1): string =>
  `Bomb damage ${up(SK.damage[t])} and each bomb’s blast radius ${up(SK.blast[t])} (${n2(SKA.radius * SK.blast[t])} px)${t === 1 ? ', in place of Firepower I' : ''}.`;
/** A Gunship Run Readiness node's words (ID-291): the fire time (not the visit: the fly-in and out are extra) and the cooldown. */
const gunReady = (t: 0 | 1): string =>
  `Fires for ${SK.stay[t]} s longer (${SKG.stay + SK.stay[t]} s in all) and the cooldown ${down(SK.cooldown[t])} (${n2(SKG.cooldown * SK.cooldown[t])} s)${t === 1 ? ', in place of Readiness I' : ''}.`;
/** A Gunship Run Firepower node's words (ID-291): gatling damage and the fire circle. */
const gunFire = (t: 0 | 1): string =>
  `Gatling damage ${up(SK.damage[t])} and the fire circle ${up(SK.circle[t])} wider (${n2(SKG.radius * SK.circle[t])} px)${t === 1 ? ', in place of Firepower I' : ''}.`;

/** What each Research Center node does, in the detail panel and a confirm (ID-263, ID-284). */
export const TECH_EFFECT: Readonly<Record<TechId, string>> = {
  'reinforced-wall': 'Wall HP +15% in every fight.',
  'steel-plating': 'Wall HP +30% in every fight, in place of the +15%.',
  'spiked-wall': "Crawlers climbing the wall lose 20% of a Shambler's HP a second.",
  'razor-wire': "Barbed Wire's bleed +25%.",
  'thick-coils': 'Barbed Wire rows have +50% HP.',
  'electric-wire':
    "An enemy entering Barbed Wire is stunned for 1 s (then can't be stunned again for 3 s).",
  'hand-loads': `The first round of every squad gun's magazine always crits, at ×${TOP_CRIT} or the survivor's own crit multiplier when that is higher.`,
  'armour-piercing':
    'While the squad holds Heavy Rounds, Incendiary Rounds, Shock Rounds, Toxin Rounds, Piercing Rounds or Scavenged Ammo, its bullets ignore 20% of armour.',
  'quick-mortars': 'Oil Bomb fires every 16 s instead of 20 (the first throw is as soon as ever).',
  'wide-slick': 'Oil Bomb slicks are 25% wider.',
  'napalm-mortar': 'Oil Bomb slicks land already burning, and stay for their full 10 s.',
  // The Tier 4 words read the card's numbers from CARD, so they can't drift (ID-264).
  'wall-machine-gun': `A wall-mounted gun fires a ${CARD.wallGun.burst}-round burst every ${CARD.wallGun.every} s at the nearest enemy, anywhere on the field. Ignores part of its armour and keeps pace with bigger hordes.`,
  'shock-net': `Every ${CARD.net.every} s, stuns enemies near the wire for ${CARD.net.seconds} s.`,
  'tar-moat': `A tar strip out in the field, in the wire band, slows enemies by ${Math.round(CARD.moat.slow * 100)}%. It catches fire after ${CARD.moat.fuse} s, or at once if something lights it.`,
  // Ammo and throwables (ID-284); every number is read from the tables, so the words can't drift.
  'incendiary-rounds': 'Can be the squad’s starting ammo card.',
  'incendiary-rounds-mk2': `Burn ${mkPct(MK.burn[0])} (${per(
    CARD.burn.share.map((x) => x * MK.burn[0]),
    pc,
  )}% of a Shambler’s HP a second).`,
  'incendiary-rounds-mk3': `Burn ${mkPct(MK.burn[1])} (${per(
    CARD.burn.share.map((x) => x * MK.burn[1]),
    pc,
  )}%), in place of the ${mkPct(MK.burn[0])}. Ignite and explode: each hit has a ${Math.round(CARD.burn.burst.chance * 100)}% chance to burst for ${Math.round(CARD.burn.burst.share * 100)}% of a Shambler’s HP on every enemy within ${CARD.burn.burst.radius} px and set them on fire.`,
  'shock-rounds': 'Can be the squad’s starting ammo card.',
  'shock-rounds-mk2': `Paralysis ${mkPct(MK.shock[0])} (${per(
    CARD.shock.seconds.map((x) => x * MK.shock[0]),
    sec,
  )} s; half for the heavy kinds).`,
  'shock-rounds-mk3': `Paralysis ${mkPct(MK.shock[1])} (${per(
    CARD.shock.seconds.map((x) => x * MK.shock[1]),
    sec,
  )} s), in place of the ${mkPct(MK.shock[0])}. Chain lightning: hits arc to the nearest other enemy within ${MK.chain.range} px, up to ${MK.chain.jumps} jumps, each for ${Math.round(MK.chain.share * 100)}% of the hit’s damage and a shock.`,
  'frag-grenades': 'Can be the squad’s starting throwable.',
  'frag-grenades-mk2': `Burst ${mkPct(MK.frag[0])} (${pc(CARD.frag.share * MK.frag[0])}% of a Shambler’s HP).`,
  'frag-grenades-mk3': `Burst ${mkPct(MK.frag[1])} (${pc(CARD.frag.share * MK.frag[1])}%) and a ${Math.round((MK.reach - 1) * 100)}% wider burst (${sec(CARD.frag.radius * MK.reach)} px), in place of the ${mkPct(MK.frag[0])}.`,
  flashbang: 'Can be the squad’s starting throwable.',
  'flashbang-mk2': `Stun +${sec(MK.stun[0])} s (${per(
    CARD.flashbang.seconds.map((x) => x + MK.stun[0]),
    sec,
  )} s).`,
  'flashbang-mk3': `Stun +${sec(MK.stun[1])} s (${per(
    CARD.flashbang.seconds.map((x) => x + MK.stun[1]),
    sec,
  )} s) and a ${Math.round((MK.reach - 1) * 100)}% wider radius (${sec(CARD.flashbang.radius * MK.reach)} px), in place of the +${sec(MK.stun[0])} s.`,
  molotov: 'Can be the squad’s starting throwable.',
  'molotov-mk2': `Fire damage ${mkPct(MK.fire[0])} (${pc(CARD.molotov.burn * MK.fire[0])}% of a Shambler’s HP a second).`,
  'molotov-mk3': `Fire damage ${mkPct(MK.fire[1])} (${pc(CARD.molotov.burn * MK.fire[1])}%) and +${MK.fireSeconds} s burn time (${per(
    CARD.molotov.seconds.map((x) => x + MK.fireSeconds),
    sec,
  )} s), in place of the ${mkPct(MK.fire[0])}.`,
  // ID-285: the poison's share and the death burst each take their own Mk factor.
  'toxin-rounds': 'Can be the squad’s starting ammo card.',
  'toxin-rounds-mk2': `Poison ${mkPct(MK.toxin[0])} (${per(
    CARD.toxin.share.map((x) => x * MK.toxin[0]),
    pc,
  )}% of a Shambler’s HP a second) and burst ${mkPct(MK.toxinBurst[0])} (${pc(CARD.toxin.burst * MK.toxinBurst[0])}%).`,
  'toxin-rounds-mk3': `Poison ${mkPct(MK.toxin[1])} (${per(
    CARD.toxin.share.map((x) => x * MK.toxin[1]),
    pc,
  )}%) and burst ${mkPct(MK.toxinBurst[1])} (${pc(CARD.toxin.burst * MK.toxinBurst[1])}%), in place of the ${mkPct(MK.toxin[0])}.`,
  // ID-286: the cloud's tick and the explosion each take their own Mk factor.
  'toxin-canister': 'Can be the squad’s starting throwable.',
  'toxin-canister-mk2': `Cloud ${mkPct(MK.gas[0])} (${pc(CARD.canister.share * MK.gas[0])}% of a Shambler’s HP a second) and explosion ${mkPct(MK.gasBurst[0])} (${per(
    CARD.canister.burst.map((x) => x * MK.gasBurst[0]),
    pc,
  )}%).`,
  'toxin-canister-mk3': `Cloud ${mkPct(MK.gas[1])} (${pc(CARD.canister.share * MK.gas[1])}%), explosion ${mkPct(MK.gasBurst[1])} (${per(
    CARD.canister.burst.map((x) => x * MK.gasBurst[1]),
    pc,
  )}%) and +${MK.gasSeconds} s cloud time (${per(
    CARD.canister.seconds.map((x) => x + MK.gasSeconds),
    sec,
  )} s), in place of the ${mkPct(MK.gas[0])}.`,
  // ID-296: the factor and the chances it gives at the card's three levels; Mk III adds the bleed.
  'piercing-rounds-mk2': `Pierce chance ×${MK.pierceChance[0]} (${per(
    CARD.pierce.map((x) => Math.min(1, x * MK.pierceChance[0])),
    pc,
  )}%).`,
  'piercing-rounds-mk3': `Pierce chance ×${MK.pierceChance[1]} (${per(
    CARD.pierce.map((x) => Math.min(1, x * MK.pierceChance[1])),
    pc,
  )}%), in place of the ×${MK.pierceChance[0]}. Bleed: every hit an enemy survives, each one a bullet pierces too, adds a stack of ${pc(CARD.pierceBleed.share)}% of a Shambler’s HP a second for ${CARD.pierceBleed.seconds} s, up to ${CARD.pierceBleed.stacks} stacks, each with its own timer.`,
  'grade-legendary': `Legendary guns exist: ${pc(GRADES.legendary.chance)}% of gun drops from Horde ${GRADES.legendary.from} on come Legendary, and 3 Relics of one base gun combine into a Legendary (×${RARITIES.legendary.power} power, ${RARITIES.legendary.affixes} affixes).`,
  'grade-mythic': `Mythic guns exist: on boss hordes ${pc(GRADES.mythic.chance)}% of gun drops come Mythic, and 3 Legendaries of one base gun combine into a Mythic (×${RARITIES.mythic.power} power, ${RARITIES.mythic.affixes} affixes), which combines no further.`,
  // Logistics (ID-312): the counts are read from the tables, so the words can't drift.
  'extra-reroll-1': countWords(
    'Rerolls',
    REROLL.perHorde + TECH_FX.rerolls['extra-reroll-1'],
    REROLL.perHorde,
    true,
  ),
  'extra-reroll-2': countWords(
    'Rerolls',
    REROLL.perHorde + TECH_FX.rerolls['extra-reroll-2'],
    REROLL.perHorde + TECH_FX.rerolls['extra-reroll-1'],
    false,
  ),
  'extra-reroll-3': countWords(
    'Rerolls',
    REROLL.perHorde + TECH_FX.rerolls['extra-reroll-3'],
    REROLL.perHorde + TECH_FX.rerolls['extra-reroll-2'],
    false,
  ),
  'extra-ban-1': countWords('Bans', BAN.perHorde + TECH_FX.bans['extra-ban-1'], BAN.perHorde, true),
  'extra-ban-2': countWords(
    'Bans',
    BAN.perHorde + TECH_FX.bans['extra-ban-2'],
    BAN.perHorde + TECH_FX.bans['extra-ban-1'],
    false,
  ),
  // Logistics (ID-313): the numbers are read from the tables, so the words can't drift.
  'scrap-find-1': findWords(TECH_FX.scrapFind['scrap-find-1'], null),
  'scrap-find-2': findWords(TECH_FX.scrapFind['scrap-find-2'], TECH_FX.scrapFind['scrap-find-1']),
  'scrap-find-3': findWords(TECH_FX.scrapFind['scrap-find-3'], TECH_FX.scrapFind['scrap-find-2']),
  'scrap-haul-1': haulWords(TECH_FX.haul['scrap-haul-1'], null),
  'scrap-haul-2': haulWords(TECH_FX.haul['scrap-haul-2'], TECH_FX.haul['scrap-haul-1']),
  'scrap-haul-3': haulWords(TECH_FX.haul['scrap-haul-3'], TECH_FX.haul['scrap-haul-2']),
  // Logistics (ID-314): the numbers are read from the tables, so the words can't drift.
  'recruiter-1': recruitWords(TECH_FX.join['recruiter-1'], TECH_FX.joinReplay['recruiter-1'], [
    SQUAD_JOIN.chance,
    SQUAD_JOIN.replay,
  ]),
  'recruiter-2': recruitWords(TECH_FX.join['recruiter-2'], TECH_FX.joinReplay['recruiter-2'], [
    TECH_FX.join['recruiter-1'],
    TECH_FX.joinReplay['recruiter-1'],
  ]),
  'recruiter-3': recruitWords(TECH_FX.join['recruiter-3'], TECH_FX.joinReplay['recruiter-3'], [
    TECH_FX.join['recruiter-2'],
    TECH_FX.joinReplay['recruiter-2'],
  ]),
  'gun-runner-1': runnerWords(TECH_FX.bonus['gun-runner-1'], SQUAD_BONUS.chance),
  'gun-runner-2': runnerWords(TECH_FX.bonus['gun-runner-2'], TECH_FX.bonus['gun-runner-1']),
  'gun-runner-3': runnerWords(TECH_FX.bonus['gun-runner-3'], TECH_FX.bonus['gun-runner-2']),
  'draftsman-1': draftWords(TECH_FX.blueprint['draftsman-1'], BLUEPRINT.chance),
  'draftsman-2': draftWords(TECH_FX.blueprint['draftsman-2'], TECH_FX.blueprint['draftsman-1']),
  'draftsman-3': draftWords(TECH_FX.blueprint['draftsman-3'], TECH_FX.blueprint['draftsman-2']),
  // Logistics (ID-315): read from the tables, so the words can't drift.
  'field-training-1': trainWords(TECH_FX.xp['field-training-1'], null),
  'field-training-2': trainWords(TECH_FX.xp['field-training-2'], TECH_FX.xp['field-training-1']),
  'field-training-3': trainWords(TECH_FX.xp['field-training-3'], TECH_FX.xp['field-training-2']),
  'swift-patrols-1': swiftWords('swift-patrols-1', null),
  'swift-patrols-2': swiftWords('swift-patrols-2', 'swift-patrols-1'),
  'swift-patrols-3': swiftWords('swift-patrols-3', 'swift-patrols-2'),
  'bargain-crafting-1': bargainWords('bargain-crafting-1', null),
  'bargain-crafting-2': bargainWords('bargain-crafting-2', 'bargain-crafting-1'),
  // Logistics (ID-316): the tool's words; the counts are COMBINE_COUNT's.
  'auto-combine': `Unlocks the “Combine all” button in the Weapons window, between hordes: every set of ${COMBINE_COUNT} stash guns of one kind and rarity at +0 combines, again and again while new sets form. Guns in a survivor’s hands and guns with an upgrade step are left alone.`,
  // Logistics (ID-317): the tool's words; the top step is GUN_UPGRADE.max.
  'bulk-upgrade': `Unlocks the “Upgrade squad” button in the Weapons window’s squad heading, between hordes: each squad survivor’s primary gun goes up one upgrade step (+${GUN_UPGRADE.max} at most), each for its own upgrade price. The free pistol, the bench and the stash are left alone. When Scrap is short, the cheapest steps go first.`,
  // Logistics (ID-318): the tool's words; the Scrap is each rarity's `salvage`.
  'auto-salvage': `Unlocks the “Auto Salvage” setting in the Weapons window’s stash heading: new guns of the grade you pick or lower turn into Scrap as they arrive (${AUTO_SALVAGE.map((r) => `${RARITIES[r].salvage}`).join(' / ')} for ${AUTO_SALVAGE.map((r) => RARITY_NAME[r]).join(' / ')}) and never enter the stash. Guns you already own, a gun that would be an upgrade for a squad survivor, a theme’s first-clear gun and crafted or combined guns are never salvaged.`,
  // Logistics (ID-319): the tool's words.
  'auto-best-gun': `Unlocks the “Auto” switch beside “Best gun for everyone”: after each win, everyone is re-equipped as the button would. Never after a loss or patrol report, and it never takes a gun from a survivor on patrol.`,
  // Logistics (ID-334, ID-345): the three tiers' words; the numbers are `CARD_BLOCK.tiers`' caps.
  'card-block-1': blockWords(tierCap('card-block-1'), null),
  'card-block-2': blockWords(tierCap('card-block-2'), tierCap('card-block-1')),
  'card-block': blockWords(tierCap('card-block'), tierCap('card-block-2')),
  // Skills (ID-291): the unlock's words, then each path's tiers; the numbers are `SKILLS` and `TECH_FX.skill`.
  gunship: `Gunship Run can be picked before a horde: a helicopter flies in, fires its gatling at the most dangerous enemy or the densest group for ${SKG.stay} s, and flies off. ${SKG.cooldown} s cooldown.`,
  'gunship-ready-1': gunReady(0),
  'gunship-ready-2': gunReady(1),
  'gunship-fire-1': gunFire(0),
  'gunship-fire-2': gunFire(1),
  'airstrike-ready-1': strikeReady(0),
  'airstrike-ready-2': strikeReady(1),
  'airstrike-fire-1': strikeFire(0),
  'airstrike-fire-2': strikeFire(1),
};

/** Each Research Center branch's name, the chart's rows (ID-263). */
export const TECH_BRANCH_NAME: Readonly<Record<TechBranch, string>> = {
  wall: 'Wall',
  wire: 'Barbed Wire',
  ammo: 'Ammo',
  mortars: 'Mortars',
  incendiary: 'Incendiary',
  shock: 'Shock',
  toxin: 'Toxin',
  canister: 'Canister',
  piercing: 'Piercing',
  frag: 'Frag',
  flashbang: 'Flashbang',
  molotov: 'Molotov',
  grades: 'Guns',
  reroll: 'Reroll',
  ban: 'Ban',
  block: 'Block',
  'scrap-find': 'Find',
  'scrap-haul': 'Haul',
  recruiter: 'Recruiter',
  'gun-runner': 'Gun Runner',
  draftsman: 'Draftsman',
  'field-training': 'Training',
  'swift-patrols': 'Patrols',
  'bargain-crafting': 'Crafting',
  tools: 'Tools',
  // Skills (ID-291): two rows a skill; the skill's name is the root tile's.
  'airstrike-ready': 'Readiness',
  'airstrike-fire': 'Firepower',
  'gunship-ready': 'Readiness',
  'gunship-fire': 'Firepower',
};

/** Each group of the Logistics tab's rows (ID-312). */
export const TECH_GROUP_NAME: Readonly<Record<TechGroup, string>> = {
  'card-pick': 'Card pick',
  scrap: 'Scrap',
  finds: 'Finds',
  growth: 'Growth',
  tools: 'Tools',
};

/** Auto Salvage's setting as the Weapons window's select shows it (ID-318); Off is the default. */
export const AUTO_SALVAGE_NAME: Readonly<Record<'off' | AutoSalvage, string>> = {
  off: 'Off',
  rusty: 'Rusty',
  common: 'Common and lower',
  military: 'Military and lower',
};

/** The line under the setting (ID-318). */
export const AUTO_SALVAGE_NOTE =
  'Salvaged guns can’t be combined. Keeps upgrades for the squad only.';
