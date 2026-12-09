// ID-039, ID-062, ID-080, ID-085, ID-106, ID-140, ID-328: Reduce motion, Show FPS, the fight speed, sound, chatter, the how-to card and Airstrike auto-aim are stored on their own
// and read back through an allow-list.
import { describe, expect, it } from 'vitest';
import {
  AIRSTRIKE_HINT_SEEN_KEY,
  AUTO_GUNSHIP_KEY,
  AUTO_STRIKE_KEY,
  CHATTER_KEY,
  clampVolume,
  HOW_TO_SEEN_KEY,
  LOGISTICS_FOLDS_KEY,
  MOTION_KEY,
  MUTE_KEY,
  readAirstrikeHintSeen,
  readAutoGunship,
  readAutoStrike,
  readChatter,
  readHowToSeen,
  readLogisticsFolds,
  readRosterFolds,
  readReduceMotion,
  readShowFps,
  readSound,
  SHOW_FPS_KEY,
  readSpeed,
  SPEED_KEY,
  VOLUME_DEFAULTS,
  ROSTER_FOLD_KEYS,
  VOLUME_KEYS,
  writeAirstrikeHintSeen,
  writeAutoGunship,
  writeAutoStrike,
  writeChatter,
  writeHowToSeen,
  writeLogisticsFolds,
  writeMute,
  writeRosterFold,
  writeReduceMotion,
  writeShowFps,
  writeSpeed,
  writeVolume,
} from './settings.ts';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const throwing = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('full');
  },
};

describe('Gunship Run auto setting (ID-291)', () => {
  it('is off by default, round-trips and is kept apart from the Airstrike’s', () => {
    expect(AUTO_GUNSHIP_KEY).toBe('idle-defender.gunship-auto');
    expect(AUTO_GUNSHIP_KEY).not.toBe(AUTO_STRIKE_KEY);
    const s = memory();
    expect(readAutoGunship(s)).toBe(false);
    expect(readAutoGunship(null)).toBe(false);
    writeAutoGunship(s, true);
    expect(s.data.get(AUTO_GUNSHIP_KEY)).toBe('1');
    expect(readAutoGunship(s)).toBe(true);
    expect(readAutoStrike(s)).toBe(false);
    writeAutoStrike(s, true);
    writeAutoGunship(s, false);
    expect(s.data.get(AUTO_GUNSHIP_KEY)).toBe('0');
    expect(readAutoGunship(s)).toBe(false);
    expect(readAutoStrike(s)).toBe(true);
  });

  it('only the exact stored "1" is on; hostile text, look-alikes and huge values load as off', () => {
    const cp = (n: number): string => String.fromCodePoint(n);
    const hostile = [
      'true',
      'on',
      ' 1',
      '1 ',
      '01',
      cp(0xff11),
      '1' + cp(0x200b),
      cp(0x202e) + '1',
      '{"__proto__":{"x":1}}',
      '[1]',
      'null',
      '',
      '1'.repeat(100_000),
    ];
    for (const v of hostile) expect(readAutoGunship(memory({ [AUTO_GUNSHIP_KEY]: v }))).toBe(false);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readAutoGunship(throwing)).toBe(false);
    expect(() => writeAutoGunship(throwing, true)).not.toThrow();
    expect(() => writeAutoGunship(null, true)).not.toThrow();
  });
});

describe('Reduce motion setting', () => {
  it('follows the system until the player chooses', () => {
    expect(readReduceMotion(memory(), true)).toBe(true);
    expect(readReduceMotion(memory(), false)).toBe(false);
    expect(readReduceMotion(null, true)).toBe(true);
  });

  it('a stored choice wins over the system', () => {
    expect(readReduceMotion(memory({ [MOTION_KEY]: '0' }), true)).toBe(false);
    expect(readReduceMotion(memory({ [MOTION_KEY]: '1' }), false)).toBe(true);
  });

  it('round-trips through storage', () => {
    const s = memory();
    writeReduceMotion(s, true);
    expect(s.data.get(MOTION_KEY)).toBe('1');
    expect(readReduceMotion(s, false)).toBe(true);
    writeReduceMotion(s, false);
    expect(readReduceMotion(s, true)).toBe(false);
  });

  it('anything but the exact stored strings falls back to the system', () => {
    const hostile = [
      'true',
      ' 1',
      '1 ',
      '01',
      '１',
      '1\u200b',
      '\u202e1',
      '{"__proto__":{"x":1}}',
      'null',
      '',
      '1'.repeat(100_000),
    ];
    for (const v of hostile) {
      expect(readReduceMotion(memory({ [MOTION_KEY]: v }), true)).toBe(true);
      expect(readReduceMotion(memory({ [MOTION_KEY]: v }), false)).toBe(false);
    }
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readReduceMotion(throwing, true)).toBe(true);
    expect(() => writeReduceMotion(throwing, true)).not.toThrow();
    expect(() => writeReduceMotion(null, true)).not.toThrow();
  });
});

describe('Airstrike auto-aim setting (ID-140)', () => {
  it('is off until the player turns it on', () => {
    expect(readAutoStrike(memory())).toBe(false);
    expect(readAutoStrike(null)).toBe(false);
  });

  it('round-trips through storage', () => {
    const s = memory();
    writeAutoStrike(s, true);
    expect(s.data.get(AUTO_STRIKE_KEY)).toBe('1');
    expect(readAutoStrike(s)).toBe(true);
    writeAutoStrike(s, false);
    expect(s.data.get(AUTO_STRIKE_KEY)).toBe('0');
    expect(readAutoStrike(s)).toBe(false);
  });

  it('anything but the exact stored "1" loads as off', () => {
    const hostile = [
      'true',
      'on',
      ' 1',
      '1 ',
      '01',
      '１',
      '1\u200b',
      '\u202e1',
      '{"__proto__":{"x":1}}',
      '[1]',
      'null',
      '',
      '1'.repeat(100_000),
    ];
    for (const v of hostile) expect(readAutoStrike(memory({ [AUTO_STRIKE_KEY]: v }))).toBe(false);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readAutoStrike(throwing)).toBe(false);
    expect(() => writeAutoStrike(throwing, true)).not.toThrow();
    expect(() => writeAutoStrike(null, true)).not.toThrow();
  });
});

describe('Game speed setting (ID-062, ID-145)', () => {
  it('starts at 1× until the player chooses', () => {
    expect(readSpeed(memory())).toBe(1);
    expect(readSpeed(null)).toBe(1);
  });

  it('round-trips each speed through storage', () => {
    const s = memory();
    for (const speed of [5, 3, 1] as const) {
      writeSpeed(s, speed);
      expect(s.data.get(SPEED_KEY)).toBe(String(speed));
      expect(readSpeed(s)).toBe(speed);
    }
  });

  it('an old saved 2× loads as 1× (ID-145)', () => {
    expect(readSpeed(memory({ [SPEED_KEY]: '2' }))).toBe(1);
  });

  it('anything but the exact stored strings falls back to 1×', () => {
    const hostile = [
      '0',
      '2',
      '4',
      '6',
      '-5',
      '5.0',
      ' 5',
      '5 ',
      '05',
      '5e0',
      '0x5',
      '５',
      '٥',
      '5\u200b',
      '\u202e5',
      '"5"',
      '[5]',
      '{"__proto__":{"speed":5}}',
      '5'.repeat(100_000),
      '-3',
      '1.5',
      '3.0',
      ' 3',
      '3 ',
      '03',
      '3e0',
      '0x3',
      'Infinity',
      'NaN',
      '３',
      '٣',
      '3\u200b',
      '\u202e3',
      '"3"',
      '[3]',
      '{"__proto__":{"speed":3}}',
      'constructor',
      'null',
      '',
      '3'.repeat(100_000),
    ];
    for (const v of hostile) expect(readSpeed(memory({ [SPEED_KEY]: v }))).toBe(1);
    expect(({} as Record<string, unknown>).speed).toBeUndefined();
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readSpeed(throwing)).toBe(1);
    expect(() => writeSpeed(throwing, 3)).not.toThrow();
    expect(() => writeSpeed(null, 3)).not.toThrow();
  });
});

describe('Sound settings (ID-080)', () => {
  const defaults = { volumes: { ...VOLUME_DEFAULTS }, muted: false };

  it('starts at the defaults, unmuted, until the player chooses', () => {
    expect(readSound(memory())).toEqual(defaults);
    expect(readSound(null)).toEqual(defaults);
    expect(VOLUME_DEFAULTS).toEqual({ master: 80, music: 60, effects: 80 });
  });

  it('round-trips every volume and the mute through storage', () => {
    const s = memory();
    for (const [which, level] of [
      ['master', 0],
      ['music', 100],
      ['effects', 45],
    ] as const) {
      writeVolume(s, which, level);
      expect(s.data.get(VOLUME_KEYS[which])).toBe(String(level));
    }
    writeMute(s, true);
    expect(s.data.get(MUTE_KEY)).toBe('1');
    expect(readSound(s)).toEqual({ volumes: { master: 0, music: 100, effects: 45 }, muted: true });
    writeMute(s, false);
    expect(readSound(s).muted).toBe(false);
  });

  it('writes only 0–100 in steps of 5', () => {
    const s = memory();
    for (const [level, stored] of [
      [-5, '0'],
      [150, '100'],
      [33.6, '35'],
      [62, '60'],
      [Number.NaN, '0'],
      [Number.POSITIVE_INFINITY, '0'],
    ] as const) {
      writeVolume(s, 'music', level);
      expect(s.data.get(VOLUME_KEYS.music)).toBe(stored);
    }
    expect(clampVolume(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('anything but the exact stored strings falls back to the default', () => {
    const hostile = [
      '-1',
      '101',
      '1000',
      '007',
      '62',
      '3',
      '99',
      '00',
      '5.5',
      '50.0',
      ' 50',
      '50 ',
      '+50',
      '5e1',
      '0x32',
      'Infinity',
      'NaN',
      '５０',
      '٥٠',
      '50\u200b',
      '\u202e50',
      '"50"',
      '[50]',
      '{"__proto__":{"volume":50}}',
      'constructor',
      'null',
      '',
      '5'.repeat(100_000),
    ];
    for (const v of hostile) {
      const s = memory({
        [VOLUME_KEYS.master]: v,
        [VOLUME_KEYS.music]: v,
        [VOLUME_KEYS.effects]: v,
        [MUTE_KEY]: v,
      });
      expect(readSound(s)).toEqual(defaults);
    }
    for (const v of ['true', ' 1', '1 ', '01', '１', '1\u200b', 'yes']) {
      expect(readSound(memory({ [MUTE_KEY]: v })).muted).toBe(false);
    }
    expect(({} as Record<string, unknown>).volume).toBeUndefined();
  });

  it('a bad value spoils only its own setting', () => {
    const s = memory({ [VOLUME_KEYS.master]: 'x', [VOLUME_KEYS.music]: '15', [MUTE_KEY]: '1' });
    expect(readSound(s)).toEqual({
      volumes: { master: 80, music: 15, effects: 80 },
      muted: true,
    });
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readSound(throwing)).toEqual(defaults);
    expect(() => writeVolume(throwing, 'master', 10)).not.toThrow();
    expect(() => writeMute(throwing, true)).not.toThrow();
    expect(() => writeVolume(null, 'master', 10)).not.toThrow();
    expect(() => writeMute(null, true)).not.toThrow();
  });
});

describe('Chatter setting (ID-085)', () => {
  it('starts at Full and reads back what was written', () => {
    const store = memory();
    expect(readChatter(store)).toBe('full');
    for (const level of ['off', 'low', 'full'] as const) {
      writeChatter(store, level);
      expect(store.data.get(CHATTER_KEY)).toBe(level);
      expect(readChatter(store)).toBe(level);
    }
  });

  it('reads anything but the exact strings it writes as Full', () => {
    const hostile = [
      '',
      'OFF',
      ' off',
      'off ',
      'of\u200bf',
      '\u202eoff',
      'оff', // Cyrillic о
      'low\0',
      '"off"',
      '{"__proto__":{"polluted":1}}',
      '<img src=x onerror=alert(1)>',
      'off'.repeat(100_000),
      'constructor',
      '__proto__',
      'toString',
    ];
    for (const raw of hostile) {
      expect(readChatter(memory({ [CHATTER_KEY]: raw }))).toBe('full');
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('plays on where storage is blocked or full', () => {
    expect(readChatter(throwing)).toBe('full');
    expect(readChatter(null)).toBe('full');
    expect(() => writeChatter(throwing, 'off')).not.toThrow();
    expect(() => writeChatter(null, 'low')).not.toThrow();
  });
});

describe('How-to-play card seen (ID-106)', () => {
  it('starts unseen and reads back as seen once written', () => {
    const store = memory();
    expect(readHowToSeen(store)).toBe(false);
    writeHowToSeen(store);
    expect(store.data.get(HOW_TO_SEEN_KEY)).toBe('1');
    expect(readHowToSeen(store)).toBe(true);
  });

  it('reads anything but the exact "1" as unseen', () => {
    const hostile = [
      '',
      '0',
      'true',
      ' 1',
      '1 ',
      '1\u200b',
      '\u202e1',
      '١', // Arabic-Indic one
      '"1"',
      '{"__proto__":{"polluted":1}}',
      '<img src=x onerror=alert(1)>',
      '1'.repeat(100_000),
      '__proto__',
    ];
    for (const raw of hostile) {
      expect(readHowToSeen(memory({ [HOW_TO_SEEN_KEY]: raw }))).toBe(false);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('plays on where storage is blocked or full', () => {
    expect(readHowToSeen(throwing)).toBe(false);
    expect(readHowToSeen(null)).toBe(false);
    expect(() => writeHowToSeen(throwing)).not.toThrow();
    expect(() => writeHowToSeen(null)).not.toThrow();
  });
});

describe('Airstrike hint seen (ID-232)', () => {
  it('starts unseen and reads back as seen once written', () => {
    const store = memory();
    expect(readAirstrikeHintSeen(store)).toBe(false);
    writeAirstrikeHintSeen(store);
    expect(store.data.get(AIRSTRIKE_HINT_SEEN_KEY)).toBe('1');
    expect(readAirstrikeHintSeen(store)).toBe(true);
  });

  it('reads anything but the exact "1" as unseen', () => {
    const hostile = [
      '',
      '0',
      'true',
      ' 1',
      '1 ',
      '01',
      '1\u200b',
      '\u202e1',
      '\uff11',
      '"1"',
      '{"__proto__":{"polluted":1}}',
      '__proto__',
      '<img src=x onerror=alert(1)>',
      '1'.repeat(1_000_000),
    ];
    for (const raw of hostile) {
      expect(readAirstrikeHintSeen(memory({ [AIRSTRIKE_HINT_SEEN_KEY]: raw }))).toBe(false);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('plays on where storage is blocked or full', () => {
    expect(readAirstrikeHintSeen(throwing)).toBe(false);
    expect(readAirstrikeHintSeen(null)).toBe(false);
    expect(() => writeAirstrikeHintSeen(throwing)).not.toThrow();
    expect(() => writeAirstrikeHintSeen(null)).not.toThrow();
  });
});

describe('the Roster folds (ID-256)', () => {
  const open = { bench: false, patrol: false, details: false };
  const zeroWidth = String.fromCodePoint(0x200b);
  const fullwidthOne = String.fromCodePoint(0xff11);

  it('nothing stored: all open', () => {
    expect(readRosterFolds(memory())).toEqual(open);
    expect(readRosterFolds(null)).toEqual(open);
  });

  it("only the exact '1' closes a section, each on its own key", () => {
    expect(readRosterFolds(memory({ [ROSTER_FOLD_KEYS.bench]: '1' }))).toEqual({
      ...open,
      bench: true,
    });
    expect(readRosterFolds(memory({ [ROSTER_FOLD_KEYS.patrol]: '1' }))).toEqual({
      ...open,
      patrol: true,
    });
    expect(readRosterFolds(memory({ [ROSTER_FOLD_KEYS.details]: '1' }))).toEqual({
      ...open,
      details: true,
    });
  });

  it.each([
    ['true'],
    [' 1'],
    ['1 '],
    [`1${zeroWidth}`],
    [fullwidthOne],
    ['01'],
    ['{"__proto__":1}'],
    ['x'.repeat(1_000_000)],
    ['1'.repeat(1_000_000)],
    [''],
    ['0'],
  ])('a hostile stored value (%#) reads as open', (raw) => {
    const s = memory({
      [ROSTER_FOLD_KEYS.bench]: raw,
      [ROSTER_FOLD_KEYS.patrol]: raw,
      [ROSTER_FOLD_KEYS.details]: raw,
    });
    expect(readRosterFolds(s)).toEqual(open);
  });

  it('undefined and a throwing store read as open', () => {
    expect(readRosterFolds({ getItem: () => undefined as never, setItem: () => {} })).toEqual(open);
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {},
    };
    expect(readRosterFolds(throwing)).toEqual(open);
    const getter = {
      get getItem(): never {
        throw new Error('blocked');
      },
      setItem: () => {},
    };
    expect(readRosterFolds(getter)).toEqual(open);
  });

  it("writes exactly '1' or '0' on the constant keys, and never throws", () => {
    const s = memory();
    writeRosterFold(s, 'bench', true);
    writeRosterFold(s, 'patrol', true);
    writeRosterFold(s, 'details', true);
    expect([...s.data]).toEqual([
      [ROSTER_FOLD_KEYS.bench, '1'],
      [ROSTER_FOLD_KEYS.patrol, '1'],
      [ROSTER_FOLD_KEYS.details, '1'],
    ]);
    writeRosterFold(s, 'bench', false);
    expect(s.data.get(ROSTER_FOLD_KEYS.bench)).toBe('0');
    expect(() => writeRosterFold(null, 'bench', true)).not.toThrow();
    expect(() =>
      writeRosterFold(
        {
          getItem: () => null,
          setItem: () => {
            throw new Error('full');
          },
        },
        'details',
        true,
      ),
    ).not.toThrow();
  });
});

describe('Show FPS setting (ID-328)', () => {
  it('is off unless stored on, and round-trips', () => {
    expect(readShowFps(memory())).toBe(false);
    expect(readShowFps(null)).toBe(false);
    const s = memory();
    writeShowFps(s, true);
    expect(s.data.get(SHOW_FPS_KEY)).toBe('1');
    expect(readShowFps(s)).toBe(true);
    writeShowFps(s, false);
    expect(s.data.get(SHOW_FPS_KEY)).toBe('0');
    expect(readShowFps(s)).toBe(false);
  });

  it('reads anything but the exact stored "1" as off', () => {
    const hostile = [
      '1 ',
      ' 1',
      'true',
      'on',
      '01',
      '１',
      '1\u200b',
      '\u202e1',
      '{"__proto__":{"x":1}}',
      'null',
      '',
      '1'.repeat(100_000),
    ];
    for (const v of hostile) expect(readShowFps(memory({ [SHOW_FPS_KEY]: v }))).toBe(false);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('storage that throws or is missing never breaks it', () => {
    expect(readShowFps(throwing)).toBe(false);
    expect(() => writeShowFps(throwing, true)).not.toThrow();
    expect(() => writeShowFps(null, true)).not.toThrow();
  });
});

describe('Logistics folds (ID-345)', () => {
  const open = { 'card-pick': false, scrap: false, finds: false, growth: false, tools: false };
  const ch = (code: number): string => String.fromCharCode(code);
  const keyed = (key: string): string => JSON.stringify({ [key]: true });

  it('nothing stored, or no storage: every group expanded', () => {
    expect(readLogisticsFolds(memory())).toEqual(open);
    expect(readLogisticsFolds(null)).toEqual(open);
  });

  it('round-trips, one boolean a known group', () => {
    const s = memory();
    const folds = { ...open, 'card-pick': true, tools: true };
    writeLogisticsFolds(s, folds);
    expect(JSON.parse(s.data.get(LOGISTICS_FOLDS_KEY)!)).toEqual(folds);
    expect(readLogisticsFolds(s)).toEqual(folds);
  });

  it('a partial object reads the groups it names and leaves the rest expanded', () => {
    expect(readLogisticsFolds(memory({ [LOGISTICS_FOLDS_KEY]: '{"scrap":true}' }))).toEqual({
      ...open,
      scrap: true,
    });
  });

  it.each([
    ['not JSON', 'collapsed'],
    ['empty', ''],
    ['null', 'null'],
    ['a number', '7'],
    ['a string', '"card-pick"'],
    ['true', 'true'],
    ['an array', '[true,false]'],
    ['an array of ids', '["card-pick"]'],
    ['an unknown group', '{"card-pick":true,"bogus":true}'],
    ['only an unknown group', '{"bogus":true}'],
    ['a __proto__ key', '{"__proto__":{"scrap":true}}'],
    ['a constructor key', '{"constructor":true}'],
    ['a toString key', '{"toString":true}'],
    ['a string value', '{"card-pick":"true"}'],
    ['a 1 value', '{"card-pick":1}'],
    ['a null value', '{"card-pick":null}'],
    ['a nested object value', '{"card-pick":{"a":true}}'],
    ['a valid group beside a bad value', '{"scrap":true,"tools":"yes"}'],
    ['an upper-case id', '{"Card-Pick":true}'],
    ['a padded id', '{" scrap":true}'],
    ['a zero-width id', keyed('scrap' + ch(0x200b))],
    ['a bidi override', keyed(ch(0x202e) + 'scrap')],
    ['a Cyrillic look-alike', keyed(ch(0x0455) + 'crap')],
    ['an oversized value', JSON.stringify({ scrap: true, pad: 'x'.repeat(1_000_000) })],
    ['an oversized array', '[' + 'true,'.repeat(100_000) + 'true]'],
    ['a huge string', 'x'.repeat(1_000_000)],
    ['deep nesting', '['.repeat(10_000) + ']'.repeat(10_000)],
  ])('a hostile stored value (%s) reads as every group expanded', (_, raw) => {
    expect(readLogisticsFolds(memory({ [LOGISTICS_FOLDS_KEY]: raw }))).toEqual(open);
    expect(({} as Record<string, unknown>).scrap).toBeUndefined();
  });

  it('a throwing store reads as every group expanded, and writing to one is harmless', () => {
    const bad = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {},
    };
    expect(readLogisticsFolds(bad)).toEqual(open);
    expect(() => writeLogisticsFolds(bad, open)).not.toThrow();
    expect(() => writeLogisticsFolds(null, open)).not.toThrow();
  });
});
