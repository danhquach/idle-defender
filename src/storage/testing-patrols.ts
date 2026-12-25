// Saves' patrol states, for the storage tests; never imported by game code. Sending and
// settling went with the full game (ID-376), so these are written out: what a player's save
// from that build still holds. The save format itself goes in ID-377.
import { newCamp, type Survivor } from '../core/camp.ts';
import { stockOf, type LocationId, type PlaceId } from '../core/data.ts';
import { newGame, type GameState, type RosterDefender } from '../core/game.ts';
import { partyStrength, type Patrol, type PatrolReport } from '../core/patrol.ts';
import { NOW } from './testing.ts';

const NO_BATTERIES = { makeshift: 0, standard: 0, 'high-capacity': 0, military: 0 };
const nothingLost = () => ({
  stock: stockOf(),
  gas: 0,
  batteries: { ...NO_BATTERIES },
  weapons: 0,
});

/** A patrol report: a party home after searching one building, unhurt, unless `over` says otherwise. */
const report = (
  over: Partial<PatrolReport> &
    Pick<PatrolReport, 'no' | 'location' | 'names' | 'returnedAt' | 'xp'>,
): PatrolReport => {
  const { no, location, names, returnedAt, xp, ...rest } = over;
  return {
    // In the order the game wrote them: the save tests edit a save's text.
    no: no,
    location: location,
    buildings: [location as LocationId],
    searched: 1,
    bigHorde: null,
    order: 'balanced',
    focus: 'anything',
    lost: nothingLost(),
    names: names,
    injured: [],
    dead: [],
    wiped: false,
    returnedAt: returnedAt,
    stock: stockOf(),
    gas: 0,
    batteries: { ...NO_BATTERIES },
    weapons: [],
    recovered: [],
    xp: xp,
    survivors: [],
    ...rest,
  };
};

/** The starting roster with each named defender changed by `over`. */
const crew = (over: Record<string, Partial<RosterDefender>>): RosterDefender[] =>
  newGame()
    .roster.filter((d) => d.id in over)
    .map((d) => ({ ...d, ...over[d.id] }));

/** `game` with one more patrol out: `members` on foot to `location`, or as `over` says. */
export function patrolOut(
  game: GameState,
  location: PlaceId,
  members: string[],
  over: Partial<Patrol> = {},
): GameState {
  const no = game.patrolsSent + 1;
  const patrol: Patrol = {
    no,
    location,
    buildings: [location as LocationId],
    focus: 'anything',
    order: 'balanced',
    members,
    sentAt: NOW - 900000,
    sentHorde: game.hordeNumber,
    strength: partyStrength(game.roster.filter((d) => members.includes(d.id))),
    seed: 0,
    car: null,
    ...over,
  };
  return { ...game, patrols: [...game.patrols, patrol], patrolsSent: no };
}

const at = (hordeNumber: number): GameState => ({ ...newGame(), hordeNumber });

/** The first two reports of `patrolling`: the gas station, then the police station with its weapons. */
const firstReports = (): PatrolReport[] => [
  report({
    no: 1,
    location: 'gas-station',
    buildings: ['gas-station'],
    names: ['Bob'],
    returnedAt: NOW - 9900000,
    stock: stockOf({ scrap: 4 }),
    gas: 3,
    xp: 6,
  }),
  report({
    no: 2,
    location: 'police',
    buildings: ['police'],
    names: ['Bob'],
    returnedAt: NOW - 4200000,
    weapons: [
      { base: 'pistol', rarity: 'common', kept: true },
      { base: 'shotgun', rarity: 'rusty', kept: true },
      { base: 'smg', rarity: 'military', kept: true },
    ],
    xp: 100,
    survivors: [
      {
        id: 's2-0',
        name: 'Gus',
        xp: 0,
        weapon: { uid: 's2-0', base: 'handcannon', rarity: 'common', affixes: [] },
      },
    ],
  }),
];

/**
 * Horde 3: Bob back from the gas station (patrol 1), a police patrol (2) back with its
 * weapons, and Jack and John out at the electronics store (3).
 */
export function patrolling(): GameState {
  const g: GameState = {
    ...at(3),
    stock: stockOf({ scrap: 64, wood: 60, food: 3 }),
    roster: crew({ bob: { xp: 106 }, jack: {}, john: {} }),
    armoury: [
      { uid: 'p2-0', base: 'pistol', rarity: 'common', affixes: [] },
      { uid: 'p2-1', base: 'shotgun', rarity: 'rusty', affixes: [] },
      { uid: 'p2-2', base: 'smg', rarity: 'military', affixes: [{ id: 'fireRate', value: 6 }] },
    ],
    power: {
      bank: 120,
      gas: 7,
      batteries: { makeshift: 0, standard: 0, 'high-capacity': 0, military: 0 },
      generator: null,
    },
    patrolsSent: 2,
    reports: firstReports(),
  };
  return patrolOut(g, 'electronics', ['jack', 'john'], { seed: 6 });
}

/**
 * Patrolling's camp an hour on: John took a police gun to the electronics store and died
 * there, leaving it behind; Jack came back injured.
 */
export function losing(): GameState {
  return {
    ...patrolling(),
    roster: crew({ bob: { xp: 106 }, jack: { xp: 28, injuredUntil: NOW + 9000000 } }),
    armoury: [
      { uid: 'p2-1', base: 'shotgun', rarity: 'rusty', affixes: [] },
      { uid: 'p2-2', base: 'smg', rarity: 'military', affixes: [{ id: 'fireRate', value: 6 }] },
    ],
    patrols: [],
    reports: [
      ...firstReports(),
      report({
        no: 3,
        location: 'electronics',
        buildings: ['electronics'],
        lost: {
          ...nothingLost(),
          stock: stockOf({ parts: 8 }),
          batteries: { ...NO_BATTERIES, ...{ standard: 1 } },
        },
        names: ['Jack', 'John'],
        injured: ['Jack'],
        dead: ['John'],
        returnedAt: NOW + 1800000,
        xp: 28,
      }),
    ],
    leftBehind: [
      {
        location: 'electronics',
        weapon: { uid: 'p2-0', base: 'pistol', rarity: 'common', affixes: [] },
      },
    ],
    camp: { ...newCamp(), recruitAt: NOW + 5400000 },
  };
}

/** Horde 6: Jack and John out at Riverside Plaza, searching the gas station and the hardware store. */
export const plazaOut = (): GameState =>
  patrolOut(at(6), 'riverside', ['jack', 'john'], {
    buildings: ['gas-station', 'hardware'],
    focus: 'gas',
    order: 'loot',
    seed: 7,
  });

/** Jack back from Riverside, fenced off by a big horde with nobody lost: the report holds a retreat. */
export const fenced = (): GameState => ({
  ...at(6),
  roster: crew({ bob: {}, jack: { xp: 65, injuredUntil: NOW + 300000 }, john: {} }),
  patrolsSent: 1,
  reports: [
    report({
      no: 1,
      location: 'riverside',
      buildings: ['gas-station', 'hardware'],
      searched: 0,
      bigHorde: 'fence',
      order: 'loot',
      lost: {
        ...nothingLost(),
        stock: stockOf({ metal: 12 }),
        gas: 2,
        batteries: { ...NO_BATTERIES, ...{ makeshift: 1 } },
      },
      names: ['Jack'],
      injured: ['Jack'],
      returnedAt: NOW - 6900000,
      xp: 65,
    }),
  ],
});

/** Horde 3: Bob back from the gas station. */
export const gasBack = (): GameState => ({
  ...at(3),
  roster: crew({ bob: { xp: 6 }, jack: {}, john: {} }),
  power: {
    bank: 180,
    gas: 6,
    batteries: { makeshift: 0, standard: 0, 'high-capacity': 0, military: 0 },
    generator: null,
  },
  patrolsSent: 1,
  reports: [
    report({
      no: 1,
      location: 'gas-station',
      buildings: ['gas-station'],
      names: ['Bob'],
      returnedAt: NOW - 9900000,
      gas: 2,
      batteries: { ...NO_BATTERIES, ...{ makeshift: 1 } },
      xp: 6,
    }),
  ],
});

/** A camp with its car out with Bob to the electronics store, and Jack on foot to the gas station. */
export function driving(): GameState {
  const g = at(3);
  const camp: GameState = {
    ...g,
    roster: [...g.roster, { ...g.roster[0]!, id: 'dan', name: 'Dan' }],
    power: { ...g.power, gas: 16 },
    camp: { ...g.camp, upgrades: 1, cars: 1 },
  };
  const out = patrolOut(camp, 'electronics', ['bob'], { seed: 5, car: 0 });
  return patrolOut(out, 'gas-station', ['jack'], { seed: 5 });
}

/** Survivors a patrol or a camp level-up brought, waiting to join. */
export const SURVIVORS = {
  's5-0': {
    id: 's5-0',
    name: 'Lena',
    xp: 75,
    weapon: { uid: 's5-0', base: 'pistol', rarity: 'common', affixes: [] },
  },
  c2: {
    id: 'c2',
    name: 'Lena',
    xp: 25,
    weapon: { uid: 'c2', base: 'pistol', rarity: 'common', affixes: [] },
  },
  's7-0': {
    id: 's7-0',
    name: 'Owen',
    xp: 0,
    weapon: { uid: 's7-0', base: 'shotgun', rarity: 'rusty', affixes: [] },
  },
  's7-1': {
    id: 's7-1',
    name: 'Lena',
    xp: 0,
    weapon: { uid: 's7-1', base: 'cartridge', rarity: 'rusty', affixes: [] },
  },
  c3: {
    id: 'c3',
    name: 'Ivan',
    xp: 75,
    weapon: {
      uid: 'c3',
      base: 'pistol',
      rarity: 'military',
      affixes: [{ id: 'fireRate', value: 10 }],
    },
  },
} satisfies Record<string, Survivor>;

/** `s5-0` and `c2` of `SURVIVORS`, as they joined the roster. */
export const joinedSurvivors = (): RosterDefender[] => [
  {
    id: 's5-0',
    name: 'Lena',
    loadout: {
      primary: { uid: 's5-0', base: 'pistol', rarity: 'common', affixes: [] },
      secondary: null,
      item: null,
    },
    xp: 75,
    job: 'teacher',
    injuredUntil: null,
  },
  {
    id: 'c2',
    name: 'Lena',
    loadout: {
      primary: { uid: 'c2', base: 'pistol', rarity: 'common', affixes: [] },
      secondary: null,
      item: null,
    },
    xp: 25,
    job: 'guard',
    injuredUntil: null,
  },
];
