// ID-377, design §12: save version 35 holds nothing only the full game used. Every older
// version loads with the same survivors, guns, Scrap and progress. The fixtures and what each
// must load as were frozen from the version 34 reader before it changed: never regenerate them.
import { describe, expect, it } from 'vitest';
import { equip, type GameState } from '../core/game.ts';
import { exportCode, importCode } from './code.ts';
import { decodeSave, encodeSave, SAVE_VERSION, type Save } from './save.ts';
import text from './testing-versions.json?raw';
import { NOW } from './testing.ts';

// A save is poked at freely to build hostile ones.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

interface Fixture {
  name: string;
  raw: { v: number; savedAt: number; game: Loose };
  expected: Save;
}
const FIXTURES = JSON.parse(text) as Fixture[];
/** One plain save of each version 1 to 34. */
const PLAIN = FIXTURES.filter((f) => /^v[0-9]+$/.test(f.name));

const load = (f: Fixture): Save => decodeSave(JSON.stringify(f.raw))!;

describe('every older save loads as it did (ID-377)', () => {
  it('has a fixture of every version before 35', () => {
    expect(SAVE_VERSION).toBe(35);
    expect(PLAIN.map((f) => f.raw.v)).toEqual(Array.from({ length: 34 }, (_, i) => i + 1));
  });

  it.each(FIXTURES)('$name: the same survivors, guns, Scrap and progress', (f) => {
    expect(load(f)).toEqual(f.expected);
  });

  it.each(FIXTURES)('$name: saves as version 35 and reloads the same, every time', (f) => {
    const { game } = load(f);
    const once = encodeSave(game, NOW);
    expect(JSON.parse(once).v).toBe(35);
    const back = decodeSave(once);
    expect(back).toEqual({ game, savedAt: NOW });
    expect(encodeSave(back!.game, NOW)).toBe(once);
  });

  it.each(FIXTURES)('$name: its backup code loads', (f) => {
    expect(importCode(exportCode(JSON.stringify(f.raw)))).toEqual({ ok: true, save: f.expected });
  });

  it('brings home everyone on a full-game patrol, who could never be re-equipped', () => {
    let seen = 0;
    for (const f of FIXTURES) {
      const away: string[] = (f.raw.game.patrols ?? []).flatMap((p: Loose) => p.members);
      const game: GameState = load(f).game;
      for (const id of away) {
        if (game.reserve.some((d) => d.id === id)) continue;
        const bare = { primary: 'pistol', secondary: null, item: null } as const;
        expect(equip(game, id, bare).ok, `${f.name} ${id}`).toBe(true);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

/** Every key the full game's data sat under, by where it sat. */
const DROPPED = {
  game: [
    ...['base', 'tiers', 'lab', 'research', 'power', 'perks', 'queue', 'perkLevels'],
    ...['patrols', 'patrolsSent', 'reports', 'leftBehind'],
  ],
  camp: ['upgrades', 'picks', 'offers', 'recruitAt', 'cars'],
  stock: ['wood', 'metal', 'concrete', 'parts', 'food', 'medicine', 'chemicals', 'genes'],
};

/** JSON no old reader would have taken where these keys sat. */
const HOSTILE: readonly string[] = [
  `[${'0,'.repeat(5000)}0]`,
  '['.repeat(5000) + ']'.repeat(5000),
  '{"__proto__":{"polluted":1}}',
  '{"constructor":{"prototype":{"polluted":1}}}',
  '[{"__proto__":{"polluted":1},"members":["bob"],"weapons":[{"uid":"h1"}]}]',
  JSON.stringify(`<img src=x onerror=alert(1)>${String.fromCodePoint(0x202e)}`),
  '-1e999',
  'null',
  'true',
];

const clean = (): void => {
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
};

describe('the dropped keys in an older save are never read (ID-377)', () => {
  it.each(PLAIN)('$name: junk in them changes nothing it loads or saves', (f) => {
    const expected = encodeSave(load(f).game, NOW);
    let tried = 0;
    // One key at a time, so each junk can be huge and still fit under the size cap.
    for (const [place, keys] of Object.entries(DROPPED)) {
      for (const key of keys) {
        const save = structuredClone(f.raw);
        const at = place === 'game' ? save.game : save.game[place];
        // Only the keys this version wrote: a newer one is refused, as it always was.
        if (!at || !Object.hasOwn(at, key)) continue;
        at[key] = 'JUNK';
        tried++;
        const holed = JSON.stringify(save);
        for (const junk of HOSTILE) {
          const got = decodeSave(holed.replace('"JUNK"', () => junk));
          expect(got, `${key} ${junk.slice(0, 40)}`).toEqual(f.expected);
          expect(encodeSave(got!.game, NOW)).toBe(expected);
          clean();
        }
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('refuses a key before the version that first wrote it', () => {
    const v4 = structuredClone(PLAIN[3]!.raw);
    for (const key of ['leftBehind', 'queue', 'perkLevels']) {
      const game = { ...v4.game, [key]: [] };
      expect(decodeSave(JSON.stringify({ ...v4, game })), key).toBeNull();
    }
  });

  it('a prototype key beside them is still refused', () => {
    for (const f of PLAIN) {
      const raw = JSON.stringify(f.raw).replace(
        '"stock":{',
        '"stock":{"__proto__":{"polluted":1},',
      );
      expect(decodeSave(raw), f.name).toBeNull();
      clean();
    }
  });
});

describe('a version 35 save holds none of them (ID-377)', () => {
  const current = encodeSave(load(PLAIN[33]!).game, NOW);
  const rows = Object.entries(DROPPED).flatMap(([place, keys]) =>
    keys.map((key) => [place, key] as const),
  );

  it.each(rows)('refuses %s.%s', (place, key) => {
    for (const junk of ['0', '[]', '{}', 'null']) {
      const save = JSON.parse(current);
      (place === 'game' ? save.game : save.game[place])[key] = 'JUNK';
      const raw = JSON.stringify(save).replace('"JUNK"', () => junk);
      expect(decodeSave(raw), junk).toBeNull();
    }
    expect(decodeSave(current)).not.toBeNull();
  });
});
