// The Weapons tab's view model: the stash and bench items, the sort and filter picks, the combine preview, the drag and drop rules
// and the slot label. Pure functions: no DOM is built here.
import {
  affixCount,
  baseOf,
  gunLevel,
  gunPower,
  gunStep,
  isOwned,
  type Held,
  type OwnedWeapon,
} from '../core/armoury.ts';
import {
  COMBINE_COUNT,
  RARITY_ORDER,
  type AutoSalvage,
  type GunBase,
  type GradeId,
  type GunClass,
  type Rarity,
  type WeaponId,
} from '../core/data.ts';
import { onMapPatrol, type GameState, type RosterDefender } from '../core/game.ts';
import {
  combineKept,
  combineSets,
  nextRarity,
  squadOf,
  squadSize,
  squadSpec,
  stashCap,
  type CombineSet,
  type GunChoice,
} from '../core/hordeonly.ts';
import { upgradeSquadRefusal } from '../core/bulkupgrade.ts';
import { nextCombineSet } from '../core/combineall.ts';
import { autoSalvageOf } from '../core/autosalvage.ts';
import { isGun } from '../core/loadout.ts';
import { effHorde, modeOf } from '../core/modes.ts';
import { techOf } from '../core/techtree.ts';
import { classOf } from '../core/traits.ts';
import { recommendedPower, squadPower } from '../core/squadpower.ts';
import { survivorDps } from '../core/stats.ts';
import { dpsWith, gunDpsText, levelLabel, type PowerLine } from './hudbase.ts';
import {
  salvageOffer,
  slotOffer,
  upgradeOffer,
  type SalvageOffer,
  type SlotOffer,
  type UpgradeOffer,
} from './hudoffers.ts';
import { powerLine } from './hudpickers.ts';
import { classLine, matchupsOpen } from './statlines.ts';
import { MAP_GUN_AWAY, patrolName, patrolsShown } from './maptext.ts';
import { GUN_ICON, type ArtId, type GunId } from './sprites.ts';
import {
  refusalText,
  affixLines,
  heldName,
  hordeName,
  RARITY_NAME,
  WEAPON_NAME,
  roleOf,
} from './text/index.ts';

/** One weapon as the Inventory shows it. */
export interface InventoryItem {
  /** Which slot it is, kept across redraws: `stash:<uid>` or `squad:<id>`. */
  key: string;
  /** "Military Rifle"; the free pistol is "Pistol". */
  name: string;
  base: WeaponId;
  rarity: Rarity;
  /** Each affix as a line: "+7% damage"; a role affix marked "(role)" (ID-101). */
  affixes: string[];
  /** The gun's role and built-in trait (ID-101); null for a weapon that is no gun. */
  role: { role: string; trait: string } | null;
  /** The gun's class (ID-237) and its line: "Light", or with the matchups once Nightmare is open; null for no gun. */
  cls: GunClass | null;
  classLine: string | null;
  /** "17.2 DPS", the gun's own (ID-166); null for a weapon that is no gun (an older save's blade or tool). */
  power: string | null;
  /** The slot's badge: dmg/s rounded ("17"); null for no gun. */
  badge: string | null;
  /** Gun level (ID-098); the free pistol and older saves' guns are 1. */
  level: number;
  /** The slot's level badge (ID-098): "Lv 12"; null for no gun. */
  levelBadge: string | null;
  /** The slot's upgrade badge (ID-208): "+2"; null at +0 and for no gun. */
  stepBadge: string | null;
  /** The gun's icon; null for a weapon that is no gun. */
  icon: ArtId | null;
  /** Who fights with it ("Held by Ana") or "In the stash". */
  where: string;
  /** The survivor who fights with it; null in the stash and for the free pistol. */
  holder: string | null;
  /** "26.7 DPS with Ivan": its figure in its holder's hands (ID-166); null when nobody holds it. */
  powerWith: string | null;
  /** The stash gun itself, for its set's Combine; null for a gun in hand or the pistol. */
  owned: OwnedWeapon | null;
  /** The gun's Upgrade button (ID-208); null for the free pistol, a non-gun, or with no Scrap known. */
  upgrade: UpgradeOffer | null;
  /** The gun's Salvage button (ID-207); null for a gun in hand, the free pistol, or a non-gun. */
  salvage: SalvageOffer | null;
  /** True for the free pistol, wherever it is (a survivor's hands too); absent for an owned gun. */
  free?: boolean;
}

/** A survivor and the gun they fight with (ID-242: the squad's, the bench's, a patrol's). */
export interface Seat {
  id: string;
  name: string;
  gun: InventoryItem;
  /** The stash gun they hold, null on the free pistol. */
  uid: string | null;
}

/** The Combine all button (ID-316): drawn once Auto Combine is researched; greyed, with `title` saying why. */
export interface CombineAllOffer {
  disabled: boolean;
  title: string;
  /** The reason when it is greyed for want of work (not for a fight), also shown as a line under the heading so a touch screen reads it; else ''. */
  note: string;
}

/** The Upgrade squad button (ID-317): drawn once Bulk Upgrade is researched; greyed, with `title` saying why. */
export interface UpgradeSquadOffer {
  disabled: boolean;
  title: string;
  /** As `CombineAllOffer.note`. */
  note: string;
}

/** The Auto Salvage setting (ID-318): drawn once the node is researched; `value` is Off or the rarity, as saved. */
export interface AutoSalvageOffer {
  value: 'off' | AutoSalvage;
}

export interface InventoryView {
  /** "Stash 12/40"; "Stash 40/40 (full)" once the next drop would throw the weakest away. */
  stashHeading: string;
  /** The button that buys more stash slots (ID-179); null once every slot is bought. */
  buy: SlotOffer | null;
  /** Combine all, beside the buy button; null until Auto Combine is researched (ID-316). */
  combineAll: CombineAllOffer | null;
  /** Upgrade squad, in the squad heading; null until Bulk Upgrade is researched (ID-317). */
  upgradeSquad: UpgradeSquadOffer | null;
  /** Auto Salvage, under the stash heading; null until Auto Salvage is researched (ID-318). */
  autoSalvage: AutoSalvageOffer | null;
  /** The stash, strongest first; anything that is no gun after the guns. Every gun, whatever the pick. */
  stash: InventoryItem[];
  /** The stash as the grid shows it (ID-192): `stash` under `pick`'s filters, in `pick`'s sort. */
  shown: InventoryItem[];
  /** The sort and filters in force (always known values). */
  pick: StashPick;
  /** The two filters' choices (ID-192): the values the stash holds, and the picked one. */
  picks: { type: PickOption[]; rarity: PickOption[] };
  /** Empty places left under the cap (0 when full, or past it from an older save). */
  free: number;
  /**
   * Each survivor in the squad and the gun they fight with, in squad order; `uid` is the
   * stash gun they hold, null on the free pistol.
   */
  squad: Seat[];
  /** Survivors at camp off the squad (ID-242), keys `bench:<id>`; not those out on a patrol. */
  bench: Seat[];
  /** The patrols out, the soonest back first, each with its members (keys `patrol:<id>`). */
  patrols: { no: number; name: string; members: Seat[] }[];
  /**
   * Squad Power against the Recommended Power of the horde the next fight is (ID-098);
   * null where there is no horde to compare with.
   */
  power: PowerLine | null;
  /** The horde `power` compares with, named by its mode ("Nightmare 12"); null with no power line. */
  powerHorde: string | null;
  /** Every stash set that can combine now (ID-091): ready ones first, then by base weapon and rarity. */
  combine: CombineRow[];
}

/** How the stash is sorted and filtered while the Inventory is open (ID-192). */
export interface StashPick {
  sort: SortKey;
  type: 'all' | GunType;
  rarity: 'all' | Rarity;
}
export type SortKey = 'dps' | 'rarity' | 'newest';
export type GunType = 'pistol' | 'smg' | 'rifle' | 'sniper' | 'shotgun' | 'lmg';
export type PickKind = keyof StashPick;
/** One choice of a filter, its label counting the stash guns it would show. */
export interface PickOption {
  value: string;
  label: string;
}

export const DEFAULT_PICK: Readonly<StashPick> = { sort: 'dps', type: 'all', rarity: 'all' };
export const SORT_LABELS: Record<SortKey, string> = {
  dps: 'Sort: DPS',
  rarity: 'Sort: Rarity',
  newest: 'Sort: Newest',
};
/** The gun types the filter offers, in the order it lists them, with their plural names. */
export const GUN_TYPE_NAMES: Record<GunType, string> = {
  pistol: 'Pistols',
  smg: 'SMGs',
  rifle: 'Rifles',
  sniper: 'Snipers',
  shotgun: 'Shotguns',
  lmg: 'LMGs',
};
/** Every base gun in its type; blades and tools are in none (only "All types" shows them). */
const TYPE_OF: Record<GunBase, GunType> = {
  pistol: 'pistol',
  handcannon: 'pistol',
  machinepistol: 'pistol',
  smg: 'smg',
  rifle: 'rifle',
  assault: 'rifle',
  sniper: 'sniper',
  shotgun: 'shotgun',
  cartridge: 'shotgun',
  lmg: 'lmg',
};
const typeOf = (base: string): GunType | null =>
  Object.hasOwn(TYPE_OF, base) ? TYPE_OF[base as GunBase] : null;

export const SORT_KEYS = Object.keys(SORT_LABELS) as SortKey[];
const TYPE_KEYS = Object.keys(GUN_TYPE_NAMES) as GunType[];
/** Rarities from the best down, as the filter lists them. */
const RARITY_DESC = [...RARITY_ORDER].reverse();

/**
 * `raw` (a select's value: page data) as a valid choice for `kind`: an allow-list, so
 * anything else (unknown, odd case, spaces, an inherited name) is the default.
 */
export function pickValue(kind: PickKind, raw: unknown): StashPick[PickKind] {
  const known: readonly string[] =
    kind === 'sort' ? SORT_KEYS : kind === 'type' ? ['all', ...TYPE_KEYS] : ['all', ...RARITY_DESC];
  return typeof raw === 'string' && known.includes(raw)
    ? (raw as StashPick[PickKind])
    : DEFAULT_PICK[kind];
}

/** `pick` with every field checked against the allow-list. */
const cleanPick = (pick: Partial<Record<PickKind, unknown>>): StashPick => ({
  sort: pickValue('sort', pick.sort) as SortKey,
  type: pickValue('type', pick.type) as StashPick['type'],
  rarity: pickValue('rarity', pick.rarity) as StashPick['rarity'],
});

export const isFiltered = (p: StashPick): boolean => p.type !== 'all' || p.rarity !== 'all';

/** One base weapon at one rarity in the stash, as the Combine shows it (ID-091). */
export interface CombineRow {
  /** "Rusty SMG". */
  name: string;
  base: WeaponId;
  rarity: Rarity;
  /** "2/3" while short; "4 in stash" once it can combine. */
  count: string;
  /** "1 more for a Common SMG"; "3 make a Common SMG". */
  note: string;
  /** The gun a combine makes, as `note` names it ("Common SMG"), and its rarity (ID-305: a grade is coloured). */
  makes: string;
  makesRarity: Rarity;
  /** The guns a combine uses up, weakest first; null while short of `COMBINE_COUNT`. */
  uses: OwnedWeapon[] | null;
}

/** The Combine all button for `game`: greyed with `COMBINE_WAIT` in a fight, with the none-to-combine words when no set can (ID-316). */
function combineAllOffer(
  game: Pick<GameState, 'armoury' | 'tech'>,
  canCombine: boolean,
): CombineAllOffer {
  const none = nextCombineSet(game) === undefined;
  const why = none ? refusalText({ code: 'combine-all-none' }) : '';
  return {
    disabled: !canCombine || none,
    title: !canCombine ? COMBINE_WAIT : why,
    note: canCombine ? why : '',
  };
}

/** The Upgrade squad button for `game`: greyed with `UPGRADE_WAIT` in a fight, with the planner's reason when nothing can go up (ID-317). */
function upgradeSquadOffer(
  game: Pick<GameState, 'roster' | 'slots' | 'tech' | 'stock'>,
  canUpgrade: boolean,
): UpgradeSquadOffer {
  const refusal = upgradeSquadRefusal(game);
  const why = refusal ? refusalText(refusal) : '';
  return {
    disabled: !canUpgrade || refusal !== null,
    title: !canUpgrade ? UPGRADE_WAIT : why,
    note: canUpgrade ? why : '',
  };
}

/** What the Combine confirm shows: the guns used up and what comes out. */
export interface CombinePreview {
  used: InventoryItem[];
  makes: InventoryItem;
}

export const STASH_EMPTY = 'Empty. Every horde won drops a gun here.';
export const IN_STASH = 'In the stash.';
export const INVENTORY_NOTE =
  'Pick each survivor’s gun in the Roster, or use Best gun for everyone.';
export const COMBINE_NOTE = `${COMBINE_COUNT} stash guns of one kind and rarity make 1 of the next rarity.`;
export const COMBINE_HELD = 'Only stash guns combine: put it back in the stash first.';
/** A survivor on the free pistol (ID-212): it never goes to the stash, so it never combines. */
export const COMBINE_PISTOL = 'The free pistol doesn’t combine.';
/** Upgrade squad's wait note (ID-317): the single Upgrade still works in a fight. */
export const UPGRADE_WAIT = 'Upgrade the squad between hordes, on the start or result screen.';
export const COMBINE_WAIT = 'Combine between hordes, on the start or result screen.';
export const NO_AFFIXES = 'No affixes';
export const COMBINE_NOT_GUN = 'Only guns combine.';
export const DRAG_NOTE =
  'Drag a gun onto a survivor to equip it, into the stash to take it off them, or onto a gun like it to combine.';
export const DRAG_NOTE_TOUCH =
  'Tap a gun for its buttons, or hold and drag it onto a survivor to equip, into the stash to unequip, or onto a gun like it to combine.';
export const GUNS_WAIT = 'Change guns between hordes, on the start or result screen.';
export const STASH_FULL = 'Stash full';

const powerOf = (h: Held): number => (isGun(h) ? gunPower(h) : -1);

/** `h` as a slot: `key` names the slot, `where` says who has it, `holder` fights with it. */
export function item(
  h: Held,
  key: string,
  where: string,
  holder: string | null = null,
  matchups = false,
): InventoryItem {
  const base = baseOf(h);
  const gun = isGun(h);
  const power = gun ? gunPower(h) : 0;
  return {
    key,
    name: heldName(h),
    base,
    rarity: isOwned(h) ? h.rarity : 'common',
    affixes: affixLines(h),
    role: roleOf(base),
    cls: gun ? classOf(h) : null,
    classLine: gun ? classLine(h, matchups) : null,
    power: gun ? gunDpsText(power) : null,
    badge: gun ? String(Math.round(power)) : null,
    level: gunLevel(h),
    levelBadge: gun ? `Lv ${gunLevel(h)}` : null,
    stepBadge: gun && gunStep(h) > 0 ? `+${gunStep(h)}` : null,
    icon: gun ? GUN_ICON[base as GunId] : null,
    where,
    holder,
    powerWith: null,
    owned: key.startsWith('stash:') && isOwned(h) ? h : null,
    upgrade: null,
    salvage: null,
    free: !isOwned(h),
  };
}

/**
 * What the Inventory shows for `game`; with `horde` (the horde the next fight is: the one
 * picked on the start screen, or the one under way) it also shows Squad Power against that
 * horde's Recommended Power (ID-098).
 */
export function inventoryView(
  game: Pick<GameState, 'armoury' | 'roster'> &
    Partial<
      Pick<
        GameState,
        | 'slots'
        | 'stock'
        | 'mode'
        | 'modes'
        | 'hordeNumber'
        | 'reserve'
        | 'map'
        | 'tech'
        | 'autoSalvage'
      >
    >,
  horde: number | null = null,
  canBuy = false,
  pickIn: Partial<Record<PickKind, unknown>> = DEFAULT_PICK,
  canCombine = false,
): InventoryView {
  const n = game.armoury.length;
  const cap = stashCap(game);
  const matchups = matchupsOpen(game);
  const pick = cleanPick(pickIn);
  const rows = game.armoury.map((h, at) => ({ h, at, power: powerOf(h), gun: isGun(h) }));
  const scrap = game.stock?.scrap;
  // Upgrade (ID-208): a gun of the stash or in hand, priced against the Scrap there is.
  const upgradable = (it: InventoryItem, h: Held): InventoryItem =>
    scrap !== undefined && isOwned(h) && isGun(h) ? { ...it, upgrade: upgradeOffer(h, scrap) } : it;
  // Salvage (ID-207): a stash gun only; one in hand must go back first.
  const salvageable = (it: InventoryItem, h: Held): InventoryItem =>
    isOwned(h) && isGun(h) ? { ...it, salvage: salvageOffer(h, scrap) } : it;
  const toItem = ({ h }: (typeof rows)[number]): InventoryItem =>
    salvageable(upgradable(item(h, `stash:${h.uid}`, IN_STASH, null, matchups), h), h);
  const rarityAt = (h: Held): number => (isOwned(h) ? RARITY_ORDER.indexOf(h.rarity) : -1);
  // Guns first in every sort, a blade or tool (an older save's) after them; ties keep the
  // armoury's order. The armoury itself is never reordered (view only).
  const byDps = (a: (typeof rows)[number], b: (typeof rows)[number]): number =>
    Number(b.gun) - Number(a.gun) || b.power - a.power || a.at - b.at;
  const sorts: Record<SortKey, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
    dps: byDps,
    rarity: (a, b) =>
      Number(b.gun) - Number(a.gun) ||
      rarityAt(b.h) - rarityAt(a.h) ||
      b.power - a.power ||
      a.at - b.at,
    // The armoury appends: the later the place, the newer the gun.
    newest: (a, b) => Number(b.gun) - Number(a.gun) || b.at - a.at,
  };
  const count = (keep: (r: (typeof rows)[number]) => boolean): number => rows.filter(keep).length;
  const option = (value: string, name: string, c: number): PickOption => ({
    value,
    label: `${name} (${c})`,
  });
  const shown = rows
    .filter(
      (r) =>
        (pick.type === 'all' || typeOf(baseOf(r.h)) === pick.type) &&
        (pick.rarity === 'all' || (isOwned(r.h) && r.h.rarity === pick.rarity)),
    )
    .sort(sorts[pick.sort])
    .map(toItem);
  // What a survivor fights with: a primary that is no gun fights as the pistol (as `squadSpec`).
  const seat = (d: RosterDefender, kind: string, where: string, up: boolean): Seat => {
    const held = isGun(d.loadout.primary) ? d.loadout.primary : 'pistol';
    const it = item(held, `${kind}:${d.id}`, where, d.name, matchups);
    return {
      id: d.id,
      name: d.name,
      gun: {
        ...(up ? upgradable(it, held) : it),
        // Both figures side by side (ID-166): the gun's own, and in their hands.
        powerWith: dpsWith(survivorDps(squadSpec(d), held), d.name),
      },
      uid: isOwned(held) ? held.uid : null,
    };
  };
  const reserve = game.reserve ?? [];
  return {
    // An older save's stash past the cap is kept as it is (design §6), and is full too.
    stashHeading: `Stash ${n}/${cap}${n >= cap ? ' (full)' : ''}${
      isFiltered(pick) && n > 0 ? ` · ${shown.length} shown` : ''
    }`,
    buy: game.stock ? slotOffer({ slots: game.slots, stock: game.stock }, 'stash', canBuy) : null,
    combineAll: techOf(game).includes('auto-combine') ? combineAllOffer(game, canCombine) : null,
    upgradeSquad:
      game.stock && techOf(game).includes('bulk-upgrade')
        ? upgradeSquadOffer({ ...game, stock: game.stock }, canCombine)
        : null,
    autoSalvage: techOf(game).includes('auto-salvage')
      ? { value: autoSalvageOf(game) ?? 'off' }
      : null,
    // A stable sort: equal guns keep the stash's order.
    stash: [...rows].sort(byDps).map(toItem),
    shown,
    pick,
    picks: {
      type: [
        { value: 'all', label: 'All types' },
        ...TYPE_KEYS.flatMap((t) => {
          const c = count((r) => typeOf(baseOf(r.h)) === t);
          return c > 0 || pick.type === t ? [option(t, GUN_TYPE_NAMES[t], c)] : [];
        }),
      ],
      rarity: [
        { value: 'all', label: 'All rarities' },
        ...RARITY_DESC.flatMap((r) => {
          const c = count((x) => isOwned(x.h) && x.h.rarity === r);
          return c > 0 || pick.rarity === r ? [option(r, RARITY_NAME[r], c)] : [];
        }),
      ],
    },
    free: Math.max(0, cap - n),
    squad: squadOf(game).map((d) => seat(d, 'squad', `Held by ${d.name}.`, true)),
    // The reserve holds the patrol's members too: the bench is the ones at camp.
    bench: reserve
      .filter((d) => !onMapPatrol(game, d.id))
      .map((d) => seat(d, 'bench', `On the bench with ${d.name}.`, true)),
    patrols: patrolsShown(game).flatMap((p) => {
      const members = p.members.flatMap((id) => {
        const d = reserve.find((r) => r.id === id);
        // Their gun is out with them: no Upgrade.
        return d ? [seat(d, 'patrol', MAP_GUN_AWAY, false)] : [];
      });
      return members.length > 0 ? [{ no: p.no, name: patrolName(p), members }] : [];
    }),
    // `horde` is the mode's own horde (ID-218); its power is that of its strength.
    power:
      horde === null
        ? null
        : powerLine(
            squadPower(game),
            recommendedPower(effHorde(modeOf(game), horde), modeOf(game), squadSize(game)),
            squadSize(game),
          ),
    powerHorde: horde === null ? null : hordeName(modeOf(game), horde),
    combine: combineRows(game),
  };
}

/** "Common SMG": a base weapon's name at `rarity`. */
const kindName = (set: Pick<CombineSet, 'base'>, rarity: Rarity): string =>
  `${RARITY_NAME[rarity]} ${WEAPON_NAME[set.base]}`;

function combineRows(game: Pick<GameState, 'armoury' | 'tech'>): CombineRow[] {
  const rows = combineSets(game).flatMap((set): CombineRow[] => {
    if (!set.next) return [];
    const n = set.guns.length;
    const makes = kindName(set, set.next);
    const ready = n >= COMBINE_COUNT;
    return [
      {
        name: kindName(set, set.rarity),
        base: set.base,
        rarity: set.rarity,
        count: ready ? `${n} in stash` : `${n}/${COMBINE_COUNT}`,
        note: ready
          ? `${COMBINE_COUNT} make a ${makes}`
          : `${COMBINE_COUNT - n} more for a ${makes}`,
        makes,
        makesRarity: set.next,
        uses: ready ? set.guns.slice(0, COMBINE_COUNT) : null,
      },
    ];
  });
  // A stable sort: the ready sets first, each part in combineSets' order.
  return rows.sort((a, b) => Number(!a.uses) - Number(!b.uses));
}

/**
 * Why a stash gun of `rarity` has no Combine row: Mythic is the top; below it the next grade is
 * not researched yet (ID-305, the core's refusal words).
 */
export const noRowText = (rarity: Rarity): string => {
  const next = nextRarity(rarity);
  const grade: GradeId | null = next === 'legendary' || next === 'mythic' ? next : null;
  return refusalText(grade === null ? { code: 'combine-top' } : { code: 'combine-grade', grade });
};

/** The set `w` belongs to, or null at Mythic (no set: it combines no further). */
export const rowOf = (rows: readonly CombineRow[], w: OwnedWeapon): CombineRow | null =>
  rows.find((r) => r.base === w.base && r.rarity === w.rarity) ?? null;

/** What dropping one slot on another does (ID-095); `refused` says why, `none` puts it back. */
export type Drop =
  | { kind: 'equip'; defender: string; choice: GunChoice }
  | { kind: 'combine'; uses: OwnedWeapon[] }
  | { kind: 'refused'; reason: string }
  | { kind: 'none' };

/** Whether slot `key` can be picked up: a stash gun, or a survivor's stash gun. */
export function canDrag(view: InventoryView, key: string): boolean {
  if (view.squad.some((s) => s.gun.key === key && s.uid !== null)) return true;
  return view.stash.some((it) => it.key === key && it.power !== null);
}

/**
 * Dropping slot `from` on `to`: a slot's key, `stash` (the stash grid itself, an empty
 * place or its heading) or null (nothing). A stash gun on a survivor
 * equips it; a survivor's gun anywhere in the stash takes it off them; a stash gun on
 * another of its set opens that set's Combine (the weakest 3, as its button does).
 */
export function dropAction(view: InventoryView, from: string, to: string | null): Drop {
  if (to === null || to === from || !canDrag(view, from)) return { kind: 'none' };
  const onto = view.squad.find((s) => s.gun.key === to);
  const mine = view.squad.find((s) => s.gun.key === from);
  if (mine) {
    // Into the stash, onto a stash gun too: a gun in hand never combines.
    if (to !== 'stash' && !to.startsWith('stash:')) return { kind: 'none' };
    if (view.free === 0) return { kind: 'refused', reason: STASH_FULL };
    return { kind: 'equip', defender: mine.id, choice: 'pistol' };
  }
  const gun = view.stash.find((it) => it.key === from)!.owned!;
  if (onto) return { kind: 'equip', defender: onto.id, choice: gun.uid };
  const other = view.stash.find((it) => it.key === to)?.owned;
  if (!other) return { kind: 'none' };
  if (!isGun(other)) return { kind: 'refused', reason: COMBINE_NOT_GUN };
  if (other.base !== gun.base || other.rarity !== gun.rarity) {
    const name = (k: string): string => view.stash.find((it) => it.key === k)!.name;
    return {
      kind: 'refused',
      reason: `${name(from)} and ${name(to)} don't combine.`,
    };
  }
  const row = rowOf(view.combine, other);
  if (!row) return { kind: 'refused', reason: noRowText(other.rarity) };
  if (!row.uses) return { kind: 'refused', reason: row.note };
  return { kind: 'combine', uses: row.uses };
}

/** The line read out after equip `d` from `view` (the camp before it): "Mara now holds …". */
export function equipMessage(view: InventoryView, d: Extract<Drop, { kind: 'equip' }>): string {
  const s = [...view.squad, ...view.bench].find((x) => x.id === d.defender);
  if (!s) return '';
  const back = s.uid === null ? '' : `; ${s.gun.name} is back in the stash`;
  if (d.choice === 'pistol') return `${s.name} now holds the free pistol${back}`;
  const it = view.stash.find((x) => x.owned?.uid === d.choice);
  return `${s.name} now holds ${it?.name ?? 'it'}${back}`;
}

/**
 * The confirm for combining `uses` (ID-091): the guns used up, and what comes out — its
 * rarity, how many affixes it rolls, and its dmg/s before them (the exact figure with none).
 */
export function combinePreview(uses: readonly OwnedWeapon[]): CombinePreview {
  const first = uses[0]!;
  const next = nextRarity(first.rarity)!;
  const n = affixCount(first.base, next);
  // The result takes the highest level of the guns used (ID-098) and that gun's step (ID-208).
  const { level, step } = combineKept(uses);
  const made: OwnedWeapon = {
    uid: '',
    base: first.base,
    rarity: next,
    affixes: [],
    level,
    ...(step > 0 ? { step } : {}),
  };
  const bare = gunPower(made);
  return {
    used: uses.map((w) => item(w, `stash:${w.uid}`, IN_STASH)),
    makes: {
      ...item(made, 'makes', ''),
      affixes: [
        n === 0 ? NO_AFFIXES : `${n} random ${n === 1 ? 'affix' : 'affixes'}, rolled on combine`,
      ],
      // With affixes still to roll, the figure is the gun's base, before them.
      power: `${gunDpsText(bare)}${n === 0 ? '' : ' before affixes'}`,
    },
  };
}

/** The line after a combine: "Made: Common SMG, 14.2 DPS"; with its affixes in brackets. */
export const combineResult = (w: OwnedWeapon): string =>
  `Made: ${levelLabel(w)}, ${gunDpsText(gunPower(w))}`;

/** "Lv 12 Military Rifle" (ID-098): the level in front of the name, for a gun. */
export const levelled = (it: InventoryItem): string =>
  it.levelBadge ? `${it.levelBadge} ${it.name}` : it.name;

/**
 * A slot's screen-reader name: "Military Rifle, Military rarity, Marksman: +10% crit chance,
 * 17.2 DPS, 2 affixes".
 */
export function slotLabel(it: InventoryItem, ready = false): string {
  const parts = [it.name, `${RARITY_NAME[it.rarity]} rarity`];
  if (it.role) parts.push(`${it.role.role}: ${it.role.trait}`);
  if (it.classLine) parts.push(`class ${it.classLine}`);
  if (it.levelBadge) parts.push(`level ${it.level}`);
  if (it.power) parts.push(it.power);
  parts.push(
    it.affixes.length === 0
      ? 'no affixes'
      : `${it.affixes.length} ${it.affixes.length === 1 ? 'affix' : 'affixes'}`,
  );
  if (it.holder !== null) parts.push(`held by ${it.holder}`);
  if (ready) parts.push('can combine');
  return parts.join(', ');
}
