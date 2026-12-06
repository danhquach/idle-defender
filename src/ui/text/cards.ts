// The upgrade cards in words (ID-269): names, plain texts, each card's effect with its number
// at a level, and what a pick would give (`cardPitch`). Core holds the cards' numbers (CARD,
// UPGRADES' levels) and which synergy is on (`synergyOf`); the words live here.
import { repairGain, replaces, synergyOf, UPGRADES, type Synergy } from '../../core/cards.ts';
import { CARD, CARD_MAX_LEVEL } from '../../core/data.ts';
import { TECH_FX, type TechId } from '../../core/techdata.ts';
import { cardLevel, type MkCard, took } from '../../core/hordelookup.ts';
import type { HordeState, UpgradeId } from '../../core/hordetypes.ts';

/** Flashbang's cost in words (ID-139). */
const glareText = `squad range −${Math.round((1 - CARD.flashbang.glare) * 100)}% while held`;
/**
 * Oil Bomb's card text (ID-263): one builder for the table's constant (nothing researched) and
 * the offer card's (`cardPitch`), so the two can't drift. Quick Mortars shortens the wait;
 * Napalm Mortar lands the slick burning. Short, for the offer card (ID-310).
 */
function oilText(tech: readonly TechId[]): string {
  const every = tech.includes('quick-mortars') ? TECH_FX.oilEvery : CARD.oil.every;
  const napalm = tech.includes('napalm-mortar');
  const lit = napalm ? 'lands burning' : 'fire lights it';
  return `Slick every ${every} s: ${Math.round(CARD.oil.slow * 100)}% slower; ${lit} (${Math.round(CARD.oil.burn * 100)}% Shambler HP/s)`;
}

/**
 * Toxin Canister's words (ID-286) at `seconds` and a cloud tick `share` (the level's and the Mk's):
 * the card text and `effectAt` both build on it, so they can't drift. It names fire and its cost;
 * held to the offer card's size (hud-offer.test.ts, ID-310).
 */
const canisterWords = (
  seconds: number,
  share: number,
): { pre: string; value: string; post: string } => {
  const p = (x: number): string => `${Number((x * 100).toFixed(2))}%`;
  return {
    pre: `Cloud: ${p(share)} Shambler HP/s, `,
    value: `${seconds} s`,
    post: `; fire pops it; guns −${Math.round((1 - CARD.canister.haze) * 100)}% in it`,
  };
};
const canisterText = (seconds: number, share: number): string => {
  const w = canisterWords(seconds, share);
  return w.pre + w.value + w.post;
};

/** Each card's name. */
export const CARD_NAME: Readonly<Record<UpgradeId, string>> = {
  sharpshooter: 'Sharpshooter',
  'rapid-fire': 'Rapid Fire',
  'long-sight': 'Long Sight',
  'repair-crew': 'Repair Crew',
  bulwark: 'Bulwark',
  'piercing-rounds': 'Piercing Rounds',
  ricochet: 'Ricochet',
  'speed-loaders': 'Speed Loaders',
  'extended-mags': 'Extended Mags',
  'incendiary-rounds': 'Incendiary Rounds',
  'shock-rounds': 'Shock Rounds',
  'toxin-rounds': 'Toxin Rounds',
  'concussion-rounds': 'Concussion Rounds',
  'frag-grenades': 'Frag Grenades',
  flashbang: 'Flashbang',
  molotov: 'Molotov',
  'toxin-canister': 'Toxin Canister',
  'barbed-wire': 'Barbed Wire',
  'aim-for-the-head': 'Aim for the Head',
  'hollow-point-rounds': 'Hollow Points',
  'vests-medkits': 'Vests & Medkits',
  'scavenged-ammo': 'Scavenged Ammo',
  'oil-bomb': 'Oil Bomb',
  recharge: 'Recharge',
  'power-surge': 'Power Surge',
  'hollow-points': 'Heavy Rounds',
  'suppressing-fire': 'Suppressing Fire',
  cauterise: 'Cauterise',
  momentum: 'Momentum',
  'gas-masks': 'Gas Masks',
  'breaching-rounds': 'Breaching Rounds',
  'adrenaline-rush': 'Adrenaline',
  'wall-machine-gun': 'Wall Machine Gun',
  'shock-net': 'Shock Net',
  'tar-moat': 'Tar Moat',
};

/** Each card's effect in words; a card with an `effectAt` shows that instead, with its numbers. */
export const CARD_TEXT: Readonly<Record<UpgradeId, string>> = {
  sharpshooter: 'More damage',
  'rapid-fire': 'Faster fire',
  'long-sight': 'More range, accuracy and far crits',
  'repair-crew': `Wall +${Math.round(CARD.repairCrew.wall * 100)}%, survivors +${Math.round(CARD.repairCrew.heal * 100)}% HP`,
  bulwark: 'More wall HP, a harder outer wall, cover for survivors',
  'piercing-rounds': 'Squad bullets go through 1 more enemy',
  ricochet: 'A bullet’s first hit bounces to the nearest other enemy',
  'speed-loaders': 'Faster reloads; the first shot after hits harder',
  'extended-mags': 'Gun magazines hold more rounds',
  'incendiary-rounds': 'Bullets set the enemy they hit on fire for 3 s',
  'shock-rounds': 'Bullet hits briefly paralyse the enemy',
  'toxin-rounds': `Bullets poison the enemy they hit for ${CARD.toxin.seconds} s; one that dies poisoned bursts and poisons the enemies near it`,
  // The gain and its cost (ID-137), as every epic card names both.
  'concussion-rounds': `Knockback ${CARD.concussion.cap} px; +${Math.round(CARD.concussion.daze * 100)}% damage taken ${CARD.concussion.dazeFor} s; −${Math.round((1 - CARD.concussion.fireRate) * 100)}% fire rate`,
  'frag-grenades': `Hits the biggest group: ${Math.round(CARD.frag.share * 100)}% Shambler HP; thrower waits ${CARD.frag.pause} s`,
  // The gain and its cost: "… for 3 s; squad range −15% while held".
  flashbang: `Stuns within ${CARD.flashbang.radius} px for ${CARD.flashbang.seconds[0]} s; ${glareText}`,
  'toxin-canister': canisterText(CARD.canister.seconds[0]!, CARD.canister.share),
  molotov: `Fire, ${CARD.molotov.seconds[0]} s: ${Math.round(CARD.molotov.burn * 100)}% Shambler HP/s; enemies ${Math.round(CARD.molotov.panic * 100)}% faster in it`,
  'barbed-wire':
    'Wire strung out in the field slows enemies crossing it and cuts them harder; heals slowly',
  'aim-for-the-head': 'Squad hits crit more often',
  'hollow-point-rounds': 'Squad crits hit harder',
  'vests-medkits': 'Survivors take less from each hit and get one auto medkit',
  'scavenged-ammo': 'Each gun shot has a chance not to use a round',
  // The gain and its cost (ID-137); the shell's flight and burn-out left to play (ID-310).
  'oil-bomb': oilText([]),
  // The Tier 4 cards (ID-264): no cost, and the pick spends an epic slot (the cost is that).
  'wall-machine-gun': `${CARD.wallGun.burst}-round burst every ${CARD.wallGun.every} s; stronger vs big hordes; ignores ${Math.round(TECH_FX.pierce * 100)}% armour`,
  'shock-net': `Every ${CARD.net.every} s, enemies near the wire are stunned for ${CARD.net.seconds} s`,
  'tar-moat': `Field tar: ${Math.round(CARD.moat.slow * 100)}% slower; lit by fire or contact (${Math.round(CARD.moat.burn * 100)}% Shambler HP/s)`,
  recharge: 'Add 25% of the bank’s cap to the battery bank',
  'power-surge': 'Turrets draw no charge until this wave ends',
  // The gain and its cost (ID-136): "+38% damage, +25% reload time".
  'hollow-points': `+${Math.round((CARD.heavyRounds.damage - 1) * 100)}% damage, +${Math.round((CARD.heavyRounds.reload - 1) * 100)}% reload time`,
  'suppressing-fire': `Hit enemies ${Math.round(CARD.suppress.slow * 100)}% slower; hit bosses use skills ${Math.round(CARD.suppress.recharge * 100)}% slower`,
  cauterise: `Scorch: +${Math.round(CARD.cauterise.taken * 100)}% damage taken for ${CARD.cauterise.seconds} s; scorched bosses can’t heal`,
  momentum: `${CARD.momentum.kills} kills: guns reload. Boss kill: throws refill`,
  'gas-masks': `Poison and gas can’t hurt; heal ${Math.round(CARD.gasMasks.heal * 100)}%/s in a pool`,
  'breaching-rounds': `Ignore Shield/plates cut; +${Math.round(CARD.breach.boss * 100)}% dmg to bosses`,
  'adrenaline-rush': `Hurt: +${Math.round(CARD.rush.rate * 100)}% fire ${CARD.rush.seconds} s (${Math.round(CARD.rush.heavyRate * 100)}% big hit); wall hit +${Math.round(CARD.rush.wallRate * 100)}%`,
};

/** Each synergy as a line for its card. */
export const SYNERGY_TEXT: Readonly<Record<Synergy, string>> = {
  'ricochet-pierce': 'Piercing: bounces pierce',
  'pierce-ricochet': 'Ricochet: bounces pierce',
  'oil-both': 'Incendiary, Molotov: light it',
  'oil-incendiary': 'Incendiary: hits light it',
  'incendiary-oil': 'Oil Bomb: hits light it',
  'oil-molotov': 'Molotov: fire lights it',
  'molotov-oil': 'Oil Bomb: fire lights it',
};

/** The synergy taking `id` would turn on (or has on), as a line for its card; null if none. */
export function synergyText(state: HordeState, id: UpgradeId): string | null {
  const s = synergyOf(state, id);
  return s === null ? null : SYNERGY_TEXT[s];
}

/** A card's Mk from the researched nodes (ID-284): 0, 1 (Mk II) or 2 (Mk III), the highest counting. */
const mkTech = (tech: readonly TechId[], card: MkCard): 0 | 1 | 2 =>
  tech.includes(`${card}-mk3`) ? 2 : tech.includes(`${card}-mk2`) ? 1 : 0;
/** The Mk's factor from `factors` (Mk II, Mk III), 1 with none. */
const mkFactor = (tech: readonly TechId[], card: MkCard, factors: readonly number[]): number => {
  const mk = mkTech(tech, card);
  return mk === 0 ? 1 : factors[mk - 1]!;
};
/** A share as a percent to two decimals when not whole (a Mk's numbers): 3.45%, 28.75%. */
const pct2 = (x: number): string => `${Number((x * 100).toFixed(2))}%`;
/** Frag Grenades' card text with the Mk's burst (ID-284). */
const fragText = (tech: readonly TechId[]): string =>
  `Hits the biggest group: ${pct2(CARD.frag.share * mkFactor(tech, 'frag-grenades', TECH_FX.mk.frag))} Shambler HP; thrower waits ${CARD.frag.pause} s`;

/** A share as a percent, to one decimal when not whole: 25%, 7.5%. */
const pct = (x: number): string => `${Number((x * 100).toFixed(1))}%`;

/** The add-on cards in one word (ID-350), for "Add-on: Shock for your Incendiary". */
export const ADDON_NAME: Readonly<Partial<Record<UpgradeId, string>>> = {
  'incendiary-rounds': 'Incendiary',
  'shock-rounds': 'Shock',
  'toxin-rounds': 'Toxin',
  'frag-grenades': 'Frag',
  flashbang: 'Flashbang',
  molotov: 'Molotov',
  'toxin-canister': 'Canister',
};

/** What each card does as its slot's add-on (ID-350), from `CARD.addOn`; 48 characters at most. */
export const ADDON_TEXT: Readonly<Partial<Record<UpgradeId, string>>> = {
  'incendiary-rounds': `Burns ${pct(CARD.addOn.burn)} Shambler HP/s for ${CARD.burn.seconds} s`,
  'shock-rounds': `Hits paralyse for ${CARD.addOn.shock} s`,
  'toxin-rounds': `Poisons ${pct(CARD.addOn.toxin)} Shambler HP/s for ${CARD.toxin.seconds} s; no burst`,
  'frag-grenades': `Throw also bursts: ${pct(CARD.addOn.frag)} Shambler HP`,
  flashbang: `Throw also stuns ${CARD.addOn.flash} s within ${CARD.flashbang.radius} px`,
  molotov: `Throw also leaves a fire: ${pct(CARD.addOn.fire.burn)} HP/s for ${CARD.addOn.fire.seconds} s`,
  'toxin-canister': `Throw also leaves a cloud: ${pct(CARD.addOn.cloud.share)} HP/s for ${CARD.addOn.cloud.seconds} s`,
};

/**
 * An add-on card's name in full (ID-350): "Add-on: Shock for your Incendiary", as a screen reader hears it.
 * The offer card is one size with a one-line name (ID-310), so it splits this: `addOnName` and `addOnHeld`.
 */
export const addOnTitle = (id: UpgradeId, held: UpgradeId): string =>
  `Add-on: ${ADDON_NAME[id] ?? CARD_NAME[id]} for your ${ADDON_NAME[held] ?? CARD_NAME[held]}`;

/** The name line of an add-on offer card (ID-350): "Shock add-on". */
export const addOnName = (id: UpgradeId): string => `${ADDON_NAME[id] ?? CARD_NAME[id]} add-on`;

/** The line under it, where a card says its rarity (ID-350): "For your Incendiary". */
export const addOnHeld = (held: UpgradeId): string =>
  `For your ${ADDON_NAME[held] ?? CARD_NAME[held]}`;

/** What picking `id` as an add-on gives (ID-350), as its offer card spells it. */
export const addOnPitch = (id: UpgradeId): CardPitch => ({
  tag: 'Add-on',
  tagSpoken: 'Add-on',
  effect: null,
  text: ADDON_TEXT[id] ?? CARD_TEXT[id],
});

/** A held card's add-on line for its chip's tip (ID-350): "Add-on: Shock. Hits paralyse for 0.1 s". */
export const addOnLine = (id: UpgradeId): string =>
  `Add-on: ${ADDON_NAME[id] ?? CARD_NAME[id]}. ${ADDON_TEXT[id] ?? CARD_TEXT[id]}`;
/** A factor with at most 2 decimals and no trailing zeros: 1.33, 1.67, 2. */
const factor = (x: number): string => String(Number(x.toFixed(2)));

/**
 * A card's effect with its number at level or stack `n` (ID-097): `pre`, the number, then
 * `post`. Null for a card whose words have no number that changes (its `text` stands).
 */
export function effectAt(
  id: UpgradeId,
  n: number,
  /** The Research Center nodes researched (ID-284): a card's Mk shows its stronger numbers. */
  tech: readonly TechId[] = [],
): { pre: string; value: string; post: string } | null {
  const lv = (levels: readonly number[]): number => levels[Math.min(levels.length, n) - 1]!;
  switch (id) {
    case 'sharpshooter':
      return { pre: '', value: `+${pct(CARD.step.damage * n)}`, post: ' damage' };
    case 'rapid-fire':
      return { pre: '', value: `+${pct(CARD.step.fireRate * n)}`, post: ' fire rate' };
    case 'long-sight':
      return {
        pre: '',
        value: `+${pct(CARD.step.range * n)}`,
        post: ` range, −${pct(Math.min(CARD.sight.spread * n, CARD.sight.spreadCap))} spread, +${pct(Math.min(CARD.sight.farCrit * n, CARD.sight.farCritCap))} far crit`,
      };
    case 'bulwark':
      return {
        pre: 'Wall HP ',
        value: `+${pct(lv(CARD.bulwark.hp))}`,
        post: `, outer wall −${pct(lv(CARD.bulwark.shield))}, squad −${pct(lv(CARD.bulwark.cover))} till a breach`,
      };
    case 'speed-loaders':
      return {
        pre: 'Reload/throw ',
        value: `−${pct(1 - lv(CARD.loaders))}`,
        post: `, 1st shot +${pct(lv(CARD.loadersFirst))} dmg`,
      };
    case 'extended-mags':
      return { pre: 'Magazines hold ', value: `×${factor(lv(CARD.mags))}`, post: ' the rounds' };
    case 'aim-for-the-head':
      return { pre: 'Squad crit chance ', value: `+${pct(lv(CARD.crit))}`, post: '' };
    case 'hollow-point-rounds':
      return {
        pre: 'Squad crit damage ',
        value: `+${pct(lv(CARD.critDamage))}`,
        post: ', added to the ×2',
      };
    case 'vests-medkits':
      return {
        pre: 'Survivor hits ',
        value: `−${lv(CARD.vests.armour)} HP`,
        post: `; heal ${pct(lv(CARD.vests.heal))} once under ${pct(CARD.vests.below)} HP`,
      };
    case 'scavenged-ammo':
      return {
        pre: 'Each gun shot has a ',
        value: pct(Math.min(1, lv(CARD.scavenge))),
        post: ' chance not to use a round',
      };
    case 'piercing-rounds':
      return {
        pre: 'Pierce 1 more enemy ',
        value: pct2(
          Math.min(1, lv(CARD.pierce) * mkFactor(tech, 'piercing-rounds', TECH_FX.mk.pierceChance)),
        ),
        post: ' of the time' + (mkTech(tech, 'piercing-rounds') === 2 ? '; stacking bleed' : ''),
      };
    case 'ricochet':
      return {
        pre: 'First hit bounces at ',
        value: pct(lv(CARD.ricochet.share)),
        post: ' damage',
      };
    case 'incendiary-rounds':
      return {
        pre: 'Burn: ',
        value: pct2(lv(CARD.burn.share) * mkFactor(tech, 'incendiary-rounds', TECH_FX.mk.burn)),
        post:
          ` Shambler HP/s for ${CARD.burn.seconds} s` +
          (mkTech(tech, 'incendiary-rounds') === 2
            ? `; ${Math.round(CARD.burn.burst.chance * 100)}% ignite and explode`
            : ''),
      };
    case 'shock-rounds':
      return {
        pre: 'Paralyse ',
        value: `${Number((lv(CARD.shock.seconds) * mkFactor(tech, 'shock-rounds', TECH_FX.mk.shock)).toFixed(3))} s`,
        post:
          mkTech(tech, 'shock-rounds') === 2
            ? ` (half on big enemies); ${TECH_FX.mk.chain.jumps}-jump chain lightning`
            : ' (half on big enemies)',
      };
    case 'toxin-rounds':
      return {
        pre: 'Poison: ',
        value: pct2(lv(CARD.toxin.share) * mkFactor(tech, 'toxin-rounds', TECH_FX.mk.toxin)),
        post: ` Shambler HP/s, ${CARD.toxin.seconds} s; kills burst for ${pct2(CARD.toxin.burst * mkFactor(tech, 'toxin-rounds', TECH_FX.mk.toxinBurst))}`,
      };
    // The count shows on the held chip; the card keeps to the effect (ID-310).
    case 'flashbang': {
      const mk = mkTech(tech, 'flashbang');
      const radius = mk === 2 ? CARD.flashbang.radius * TECH_FX.mk.reach : CARD.flashbang.radius;
      const stun = mk === 0 ? 0 : TECH_FX.mk.stun[mk - 1]!;
      return {
        pre: `Stuns within ${Number(radius.toFixed(1))} px for `,
        value: `${Number((lv(CARD.flashbang.seconds) + stun).toFixed(2))} s`,
        post: `; ${glareText}`,
      };
    }
    case 'molotov': {
      const extra = mkTech(tech, 'molotov') === 2 ? TECH_FX.mk.fireSeconds : 0;
      return {
        pre: 'Fire, ',
        value: `${lv(CARD.molotov.seconds) + extra} s`,
        post: `: ${pct2(CARD.molotov.burn * mkFactor(tech, 'molotov', TECH_FX.mk.fire))} Shambler HP/s; enemies ${pct(CARD.molotov.panic)} faster in it`,
      };
    }
    case 'toxin-canister': {
      const mk = mkTech(tech, 'toxin-canister');
      const extra = mk === 2 ? TECH_FX.mk.gasSeconds : 0;
      const share = CARD.canister.share * mkFactor(tech, 'toxin-canister', TECH_FX.mk.gas);
      return canisterWords(lv(CARD.canister.seconds) + extra, share);
    }
    case 'barbed-wire':
      return {
        pre: 'Wire slows ',
        value: pct(lv(CARD.wire.slow)),
        post: ' and cuts harder; heals slowly',
      };
    default:
      return null;
  }
}

/** A card's effect in one line at level `level` with the Mk's numbers (ID-284): the list's detail. */
export function cardLine(id: UpgradeId, level: number, tech: readonly TechId[] = []): string {
  if (id === 'frag-grenades') return fragText(tech);
  const at = effectAt(id, level, tech);
  return at ? `${at.pre}${at.value}${at.post}` : CARD_TEXT[id];
}

/** What picking a card would give (ID-097), as its offer card spells it out. */
export interface CardPitch {
  /** "New", "Lv 1 → 2", "Lv 2 → Max", "Unique", "×3 → ×4" or "Repeatable". */
  tag: string;
  /** The tag in words, for a screen reader: "Level 1 to 2". */
  tagSpoken: string;
  /** The effect: `pre`, then `from` → `to` (the number that changes), then `post`. */
  effect: { pre: string; from: string | null; to: string; post: string } | null;
  /** The effect in plain words, when `effect` is null. */
  text: string;
  /** Picking it replaces the other ammo card (ID-097): the warning, and what you'd hold before and after. */
  replace?: { warning: string; swap: string };
}

/** A level as shown: "Lv 2", or "Lv Max" at the top. */
const levelName = (n: number, max: number): string => (n >= max ? 'Max' : String(n));

/** What picking upgrade `id` would give now, from what the squad holds (ID-097). */
export function cardPitch(state: HordeState, id: UpgradeId): CardPitch {
  const u = UPGRADES[id];
  const held = took(state, id) ? cardLevel(state, id) : 0;
  const next = held + 1;
  const tech = state.tech ?? [];
  const at = effectAt(id, next, tech);
  const was = held > 0 ? effectAt(id, held, tech) : null;
  let effect: CardPitch['effect'] = at
    ? { pre: at.pre, from: was ? was.value : null, to: at.value, post: at.post }
    : null;
  let text = CARD_TEXT[id];
  if (id === 'repair-crew') {
    // What it would restore, the HP in bold like any card's number: the wall's, then the survivors'.
    const { hp, segments, heal, survivors } = repairGain(state);
    // The pitch names only what the pick restores (ID-324): the Field Repairs charge a pick
    // also gives once Horde 20's boss is beaten (ID-352) is the skill's own story, told by
    // its button and the boss-beaten words — the Cards index line words this card the same way.
    // Short, so the longest case fits the one-size card on Linux fonts too (ID-310).
    if (segments > 0) {
      const post = survivors > 0 ? `, survivors +${Math.round(heal)} HP` : '';
      effect = { pre: 'Wall +', from: null, to: `${Math.round(hp)} HP`, post };
      text = `Wall +${Math.round(hp)} HP${post}`;
    } else if (survivors > 0) {
      effect = { pre: 'Survivors +', from: null, to: `${Math.round(heal)} HP`, post: '' };
      text = `Survivors +${Math.round(heal)} HP`;
    }
  }
  // Research Center (ID-263, ID-284): the constant texts are the unresearched numbers.
  if (id === 'frag-grenades') text = fragText(tech);
  if (id === 'oil-bomb') text = oilText(tech);
  let tag: string;
  let tagSpoken: string;
  if (u.levels === 1) {
    tag = tagSpoken = 'Unique';
  } else if (u.levels === null) {
    if (at === null) tag = tagSpoken = 'Repeatable';
    else if (held === 0) tag = tagSpoken = 'New';
    else {
      tag = `×${held} → ×${next}`;
      tagSpoken = `Stack ${held} to ${next}`;
    }
  } else if (held === 0) {
    tag = tagSpoken = 'New';
  } else {
    const to = levelName(next, u.levels);
    tag = `Lv ${held} → ${to}`;
    tagSpoken = `Level ${held} to ${to === 'Max' ? 'max' : to}`;
  }
  // Only a card shown as a plain upgrade over a held slot swaps (ID-350: an offer never does).
  const other = replaces(state, id);
  const out: CardPitch = { tag, tagSpoken, effect, text };
  if (other) {
    const o = UPGRADES[other];
    // A unique card (Frag Grenades, ID-139) has no levels to lose.
    const lvl =
      o.levels === 1 ? '' : ` Lv ${levelName(cardLevel(state, other), o.levels ?? CARD_MAX_LEVEL)}`;
    const to = u.levels === 1 ? '' : ' Lv 1';
    out.replace = {
      // Two lines at most in the foot (ID-310): an ammo card goes by its first word
      // ("Replaces Incendiary (levels lost)") so the box fits an iPad's card.
      warning: `Replaces ${CARD_NAME[other].replace(/ Rounds$/, '')}${lvl ? ' (levels lost)' : ''}`,
      swap: `${CARD_NAME[other]}${lvl} → ${CARD_NAME[id]}${to}`,
    };
  }
  return out;
}
