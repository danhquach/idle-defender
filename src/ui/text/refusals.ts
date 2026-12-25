// Every refusal in words (ID-269): core returns a code and its facts (core/refusal.ts), and
// this table is the one place that turns each into the sentence the player reads. A code with
// no sentence here fails tsc.
import { heldName } from './guns.ts';
import {
  restLabel,
  AREA_NAME,
  PERK_NAME,
  RESEARCH_NAME,
  ACTIVE_SKILL_NAME,
  TECH_NAME,
  MODE_NAME,
} from './names.ts';
import type { CampAct, Refusal, RefusalCode, RefusalWhy } from '../../core/refusal.ts';

const CAMP_ACT: Readonly<Record<CampAct, string>> = {
  'let-go': 'let one go',
  combine: 'combine',
  'combine-or-let-go': 'combine or let one go',
};

type Texts = { readonly [C in RefusalCode]: (r: Extract<RefusalWhy, { code: C }>) => string };

const TEXT: Texts = {
  'fight-over': () => 'The fight is over',
  'horde-over': () => 'The horde is over',
  'pick-card': () => 'Pick a card first',
  'pick-replacement': () => 'Pick a replacement first',
  'pick-first': () => 'Pick first',
  'hold-slots': () => 'Survivors hold their slots',
  'on-the-way': () => 'Already on the way',
  'already-there': () => 'Already there',
  'post-reserved': () => 'Post reserved',
  'post-taken': () => 'Post taken',
  'no-wall': () => 'No wall to stand on',
  'research-skill': (r) => `Research ${ACTIVE_SKILL_NAME[r.skill]} first`,
  'skill-locked': (r) => `Research ${ACTIVE_SKILL_NAME[r.skill]} first`,
  'not-ready': () => 'Not ready yet',
  'no-cash': () => 'Not enough cash',
  'aim-field': () => 'Aim at the field',
  'buff-active': () => 'Already active',
  'no-patch': () => 'No wall to patch',
  'no-fix': () => 'No turret to fix',
  'pick-repairs': () => 'No Field Repairs charge',
  'repairs-used': () => 'Already used',
  'wall-full': () => 'The wall is full',
  'no-offer-reroll': () => 'No offer to reroll',
  'no-rerolls': () => 'No rerolls left',
  'no-offer-ban': () => 'No offer to ban from',
  'no-bans': () => 'No bans left',
  'no-card': () => 'No such card',
  'ban-survivor': () => 'A survivor can’t be banned',
  scrap: (r) => `Needs ${r.need} Scrap`,
  'scrap-more': (r) => `Needs ${r.need} more Scrap`,
  'skill-pick-max': (r) => `Pick up to ${r.max}: drop one first`,
  'slots-bought': (r) => `Every ${r.kind} slot is bought`,
  'no-gun': () => 'No such gun',
  'upgrade-gun-only': () => 'Only guns can be upgraded',
  'top-step': (r) => `Already at +${r.max}`,
  'no-blueprint': () => 'No blueprint for that gun',
  'craft-amount': (r) => `Put in ${r.min} to ${r.max} Scrap`,
  'craft-max': () => 'No more guns can be crafted',
  'craft-stash-full': () => 'Stash full',
  'no-survivor': () => 'No such survivor',
  'on-patrol': (r) => `${r.who} is on patrol`,
  'squad-last': () => 'The squad needs someone to fight',
  'resting-for': (r) => restLabel(r.rest),
  'squad-full': (r) => `The squad is full (${r.cap}/${r.cap}): unmark one first`,
  'not-resting': (r) => `${r.who} is not resting`,
  'no-medicine': () => 'No Medicine',
  'no-joiner': () => 'Nobody by that name is asking to join',
  'camp-small': (r) => `Needs ${r.need}+ survivors to ${CAMP_ACT[r.act]} (camp ${r.have})`,
  'combine-self': () => 'A survivor cannot combine with themselves',
  'combine-job': () => 'Only survivors of the same profession combine',
  'stash-full': (r) => `The stash is full (${r.cap}/${r.cap})`,
  'not-in-stash': () => 'That gun is not in the stash',
  'holds-gun': (r) => `${r.who} holds that gun: put it back in the stash first`,
  'pistol-combine': () => 'The free pistol can’t be combined',
  'combine-count': (r) => `Combining takes ${r.count} different guns`,
  'combine-gun-only': () => 'Only guns can be combined',
  'combine-kind': () => 'Combining takes guns of one kind',
  'combine-rarity': () => 'Combining takes guns of one rarity',
  'combine-grade': (r) =>
    r.grade === 'legendary'
      ? 'Research Legendary guns to combine Relics'
      : 'Research Mythic guns to combine Legendaries',
  'combine-top': () => 'A Mythic gun is the best there is: it can’t be combined',
  'combine-all-none': () => 'Nothing to combine (sets of 3 at +0)',
  'upgrade-squad-none': () => 'No squad gun to upgrade',
  'upgrade-squad-top': (r) => `Every squad gun is at +${r.max}`,
  'upgrade-squad-scrap': (r) =>
    `Scrap short: the cheapest step is ${r.need.toLocaleString('en-US')}`,
  'pistol-salvage': () => 'The free pistol can’t be salvaged',
  'salvage-gun-only': () => 'Only guns can be salvaged',
  'area-missing': () => 'That area is not on the map',
  'area-busy': (r) => `A patrol is already out at ${AREA_NAME[r.area]}`,
  'pick-someone': () => 'Pick someone to send',
  'team-max': (r) => `At most ${r.max} can go`,
  'picked-twice': () => 'Someone is picked twice',
  'squad-stays': () => 'Squad survivors stay to defend',
  'pick-camp': () => 'Pick survivors from the camp',
  resting: (r) => `${r.who} is resting`,
  'no-patrol-out': () => 'No patrol is out there',
  'patrol-not-back': () => 'The patrol is not back yet',
  'no-areas': () => 'No areas yet',
  'areas-busy': () => 'Every area has a patrol out',
  'primary-gun': () => 'The primary must be a gun',
  'secondary-sidearm': () => 'Only a sidearm goes in the secondary slot',
  'shield-blade': () => 'A shield needs a blade',
  carries: (r) => `${r.who} carries the ${heldName(r.held)}`,
  'one-weapon-two-slots': () => "One weapon can't fill two slots",
  'queue-full': () => 'The research queue is full',
  researched: () => 'Already researched',
  owned: () => 'Already owned',
  queued: () => 'Already queued',
  'needs-lab': () => 'Needs a Research Lab',
  'needs-lab-level': (r) => `Needs Lab level ${r.level}`,
  'needs-research': (r) => `Needs ${RESEARCH_NAME[r.node]}`,
  'needs-perk': (r) => `Needs ${PERK_NAME[r.perk]}`,
  'perk-top': (r) => `${PERK_NAME[r.perk]} is at the top level`,
  'unknown-tech': () => 'Unknown upgrade',
  'needs-tech': (r) => `Needs ${TECH_NAME[r.node]}`,
  'tech-mode': (r) => `Unlock ${MODE_NAME[r.mode]} to research`,
  'kit-locked': () => 'Research it first',
  'kit-slot': () => 'Not a card for that slot',
  'block-full': (r) =>
    r.next === null
      ? `${r.max} cards blocked. Unblock one first.`
      : `${r.max} cards blocked. Research ${TECH_NAME[r.next]} to block more.`,
  'block-card': () => 'Not a card that can be blocked',
  'tech-scrap': (r) => `Needs ${r.need.toLocaleString('en-US')} Scrap`,
};

/** Refusal `r` as the player reads it. */
export const refusalText = (r: RefusalWhy): string =>
  (TEXT[r.code] as (r: RefusalWhy) => string)(r);

/** A refusal as a panel gets it: a core code, or a sentence the UI made itself (a wait note). */
export type Refused = Refusal | { ok: false; reason: string };

/** Refused `r` as the player reads it. */
export const refusedText = (r: Refused): string => ('reason' in r ? r.reason : refusalText(r));

/** A lock's words, or null when nothing is in the way. */
export const lockText = (r: RefusalWhy | null): string | null => (r ? refusalText(r) : null);
