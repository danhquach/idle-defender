// The balance snapshot (ID-372): its shape pinned at camp, mid-fight and on the result, no survivor
// names in it, and a file name built from digits and the version only.
import { describe, expect, it } from 'vitest';
import { rollWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import { createRng } from '../core/rng.ts';
import { startTally } from '../core/tally.ts';
import { winNow } from '../core/debug.ts';
import { balanceSnapshot, SNAPSHOT_SCHEMA, snapshotFileName, type Snapshot } from './snapshot.ts';

const NOW = 1_700_000_000_000;
const NAME = 'Zed<img src=x onerror=alert(1)>';

function camp(): GameState {
  const g = newGame('horde', 1);
  const r = { ...recruit(2, 3), name: NAME };
  const rifle = rollWeapon(createRng(1), 'h1', 'rifle', 'military', 3);
  return {
    ...g,
    hordeNumber: 5,
    roster: [
      ...g.roster.map((d, i) =>
        i === 0 ? { ...d, name: NAME, loadout: { ...d.loadout, primary: rifle } } : d,
      ),
      r,
    ],
    tech: ['reinforced-wall'],
  };
}
const input = (over: Partial<Parameters<typeof balanceSnapshot>[0]> = {}) => ({
  version: '0.5.302',
  game: camp(),
  horde: null,
  nextHorde: 5,
  spawnScale: 2,
  spawnBase: null as number | null,
  spawnChanges: [] as { clock: number; x: number }[],
  auto: { airstrike: true, gunship: false },
  ...over,
});
const keys = (o: unknown): string[] => Object.keys(o as object).sort();
const section = (s: Snapshot, k: string): Record<string, unknown> =>
  s[k] as unknown as Record<string, unknown>;

function fight() {
  const s = startSquadHorde(camp(), 11, NOW, 5);
  startTally(s);
  let x = s;
  for (let i = 0; i < 300; i++) x = tick(x, 0.1);
  return x;
}

describe('balance snapshot shape (ID-372)', () => {
  it('at camp: no fight, no cards', () => {
    const s = balanceSnapshot(input());
    expect(s.schemaVersion).toBe(SNAPSHOT_SCHEMA);
    expect(keys(s)).toEqual(['build', 'camp', 'horde', 'schemaVersion', 'squad']);
    expect(section(s, 'build')).toEqual({ version: '0.5.302', seed: null, spawnScale: 2 });
    expect(keys(section(s, 'horde'))).toEqual([
      'effective',
      'isBoss',
      'miniBoss',
      'mode',
      'number',
      'recommendedPower',
      'theme',
    ]);
    expect(keys(section(s, 'camp'))).toEqual([
      'kit',
      'level',
      'research',
      'scrap',
      'skillAuto',
      'skillPick',
      'tech',
      'walls',
      'xp',
    ]);
    expect(section(s, 'camp').kit).toEqual({ ammo: null, throwable: null });
    expect(section(s, 'camp').walls).toEqual([
      { column: 0, hp: expect.any(Number), maxHp: expect.any(Number) },
    ]);
    expect(section(s, 'camp').tech).toEqual([{ id: 'reinforced-wall', tier: 1 }]);
    expect(section(s, 'camp').skillAuto).toEqual({ airstrike: true, gunship: false });
    expect(keys(section(s, 'squad'))).toEqual(['bench', 'cap', 'power', 'size', 'survivors']);
    const [first] = section(s, 'squad').survivors as Record<string, unknown>[];
    expect(keys(first)).toEqual([
      'id',
      'injured',
      'item',
      'job',
      'level',
      'primary',
      'secondary',
      'xp',
    ]);
  });

  it('a held gun lists its base, rarity, level, step and affixes', () => {
    const s = balanceSnapshot(input());
    const [first, second] = section(s, 'squad').survivors as Record<string, unknown>[];
    expect(keys(first!.primary)).toEqual(['affixes', 'base', 'level', 'rarity', 'step']);
    expect(first!.primary).toEqual(
      expect.objectContaining({ base: 'rifle', rarity: 'military', level: 3 }),
    );
    expect((first!.primary as { affixes: unknown[] }).affixes.length).toBeGreaterThan(0);
    expect(second!.primary).toEqual({ base: 'pistol' });
    expect(first!.id).not.toBe(second!.id);
  });

  it('mid-fight: the fight, its clock, cards and tally', () => {
    const f = fight();
    const s = balanceSnapshot(input({ horde: f }));
    expect(keys(s)).toEqual(['build', 'camp', 'cards', 'fight', 'horde', 'schemaVersion', 'squad']);
    expect(section(s, 'build').seed).toBe(11);
    expect(keys(section(s, 'horde'))).toEqual([
      'clock',
      'effective',
      'isBoss',
      'miniBoss',
      'mode',
      'number',
      'recommendedPower',
      'theme',
    ]);
    expect(keys(section(s, 'fight'))).toEqual([
      'damage',
      'dropped',
      'enemiesOnField',
      'injuries',
      'kills',
      'outcome',
      'sent',
      'swaps',
      'total',
      'walls',
    ]);
    expect(section(s, 'fight').outcome).toBe('fighting');
    const [first] = section(s, 'squad').survivors as Record<string, unknown>[];
    expect(keys(first)).toEqual([
      'downed',
      'hp',
      'id',
      'injured',
      'item',
      'job',
      'level',
      'maxHp',
      'onLine',
      'primary',
      'secondary',
      'xp',
    ]);
    expect(Object.keys(section(s, 'fight').damage as object).length).toBeGreaterThan(0);
  });

  it('records the spawn base and the changes made during the fight', () => {
    const f = fight();
    const s = balanceSnapshot(
      input({ horde: f, spawnBase: 150, spawnChanges: [{ clock: 12.5, x: 2 }] }),
    );
    expect(section(s, 'build')).toEqual({
      version: '0.5.302',
      seed: 11,
      spawnScale: 2,
      spawnBase: 150,
      spawnChanges: [{ clock: 12.5, x: 2 }],
    });
  });

  it("names the mode's own horde, and the effective one the fight uses", () => {
    const g = { ...camp(), mode: 'nightmare' as const, modes: { nightmare: 3 }, hordeNumber: 40 };
    const at = balanceSnapshot(input({ game: g, nextHorde: 3 }));
    expect(section(at, 'horde').number).toBe(3);
    expect(section(at, 'horde').effective).toBeGreaterThan(3);
    const f = startSquadHorde(g, 5, NOW, 3);
    const mid = balanceSnapshot(input({ game: g, horde: f }));
    expect(section(mid, 'horde').number).toBe(3);
    expect(section(mid, 'horde').effective).toBe(f.hordeNumber);
    expect(section(mid, 'horde').mode).toBe('nightmare');
  });

  it('lists the kit, and only the skills the fight would take', () => {
    const g = {
      ...camp(),
      kit: { ammo: 'sharpshooter' as const },
      skillPick: ['gunship' as const, 'airstrike' as const],
    };
    const s = balanceSnapshot(input({ game: g }));
    expect(section(s, 'camp').kit).toEqual({ ammo: 'sharpshooter', throwable: null });
    expect(section(s, 'camp').skillPick).toEqual(['airstrike']);
    const open = balanceSnapshot(input({ game: { ...g, tech: ['gunship'] } }));
    expect(section(open, 'camp').skillPick).toEqual(['gunship', 'airstrike']);
  });

  it('flags a mini-boss horde', () => {
    const flags = [1, 5, 10, 20, 30].map(
      (n) => section(balanceSnapshot(input({ nextHorde: n })), 'horde').miniBoss,
    );
    expect(flags.every((x) => typeof x === 'boolean')).toBe(true);
  });

  it("on the result: the outcome is the fight's", () => {
    const r = winNow(fight());
    if (!r.ok) throw new Error(r.reason);
    let x = r.state;
    for (let i = 0; i < 5 && x.outcome === 'fighting'; i++) x = tick(x, 0.1);
    const s = balanceSnapshot(input({ horde: x }));
    expect(section(s, 'fight').outcome).toBe('won');
    expect(s.cards).toBeDefined();
  });

  it('is JSON-safe and carries no survivor name', () => {
    for (const horde of [null, fight()]) {
      const json = JSON.stringify(balanceSnapshot(input({ horde })));
      expect(JSON.parse(json)).toBeTypeOf('object');
      expect(json).not.toContain('"name"');
      expect(json).not.toContain(NAME);
      expect(json).not.toContain('Zed');
      expect(json).not.toContain('<');
    }
  });

  it('leaves the game and the fight as they were', () => {
    const g = camp();
    const f = fight();
    const before = JSON.stringify([g, f]);
    balanceSnapshot(input({ game: g, horde: f }));
    expect(JSON.stringify([g, f])).toBe(before);
  });
});

describe('snapshot file name (ID-372)', () => {
  const at = new Date(Date.UTC(2026, 11, 10, 5, 7, 9));
  it('is version, horde and a UTC stamp', () => {
    expect(snapshotFileName('0.5.302', 12, at)).toBe(
      'idle-defender-snapshot-v0.5.302-h12-20261210-050709.json',
    );
  });

  it.each([
    '../../etc/passwd',
    'a b',
    '1.0\n2',
    '<x>',
    '',
    'v'.repeat(100),
    '\x1b[31m1',
    '1;rm -rf',
  ])('turns the odd version %j into x', (v) => {
    expect(snapshotFileName(v, 3, at)).toBe('idle-defender-snapshot-vx-h3-20261210-050709.json');
  });

  it.each([NaN, -4, 0.5, Infinity, 1e300])('turns the odd horde %j into 0', (h) => {
    expect(snapshotFileName('1.0.0', h, at)).toMatch(/-h0-/);
  });

  it('survives a bad date, and only ever holds name-safe characters', () => {
    const n = snapshotFileName('1.0.0', 4, new Date(NaN));
    expect(n).toMatch(/^idle-defender-snapshot-v[0-9A-Za-z.+-]+-h[0-9]+-[0-9]{8}-[0-9]{6}\.json$/);
  });
});
