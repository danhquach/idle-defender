// @vitest-environment jsdom
// ID-340: the squad skills' words and sounds — the boss bar (the squad skill listed last and never cut,
// its word through the effect), their wind-up growls, and Help's entries (only while timed hordes are on).
import { afterEach, describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { BOSS_SKILL, TIMED_HORDES } from '../core/data.ts';
import { newGame } from '../core/game.ts';
import { newHorde } from '../core/horde.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { setTimedHordes } from '../core/timedhorde.ts';
import { enemy, horror, setup } from '../core/testing.ts';
import { createHud } from './hud.ts';
import { bossBars, bossCue } from './hudcues.ts';
import { bossName, bossNameParts } from './hudbase.ts';
import { createMenu, SQUAD_SKILL_HELP } from './menu.ts';
import { cuesBetween } from './sound.ts';

afterEach(() => setTimedHordes(TIMED_HORDES));

describe('the boss bar names the squad skill last, whole (ID-340)', () => {
  it('lists it after every other skill, a Hell skill still first', () => {
    expect(bossName({ kind: 'horror', skills: ['brood', 'roar', 'howl'], elite: false })).toBe(
      'Mutated Horror (Brood, Roar, Howl)',
    );
    // The squad skill sorts last wherever it was given.
    expect(bossName({ kind: 'horror', skills: ['howl', 'brood', 'roar'], elite: false })).toBe(
      'Mutated Horror (Brood, Roar, Howl)',
    );
    expect(
      bossName({
        kind: 'horror',
        skills: ['slab', 'plates', 'charge', 'enrage', 'toxic'],
        elite: false,
      }),
    ).toBe('Mutated Horror (Enrage, Slab Throw, Armour Plates, Charge, Toxic Bomb)');
    expect(bossName({ kind: 'horror', skills: ['fling', 'poison', 'brood'], elite: false })).toBe(
      'Mutated Horror (Poison, Brood, Fling)',
    );
  });

  it('splits the name so only the head can be cut: the tail is the squad skill and the bracket', () => {
    expect(
      bossNameParts({ kind: 'horror', skills: ['brood', 'roar', 'howl'], elite: false }),
    ).toEqual({
      head: 'Mutated Horror (Brood, Roar,',
      tail: ' Howl)',
    });
    expect(bossNameParts({ kind: 'horror', skills: ['brood', 'roar'], elite: false })).toEqual({
      head: 'Mutated Horror (Brood, Roar)',
      tail: '',
    });
    expect(bossNameParts({ kind: 'horror', skills: ['fling'], elite: false })).toEqual({
      head: 'Mutated Horror (',
      tail: 'Fling)',
    });
  });

  it('says its word through the wind-up and its effect, then nothing', () => {
    const s = newHorde(1, { ...setup(), hordeNumber: 30, harder: true });
    s.toSpawn = 0;
    const holds = { toxic: 'Toxic Bomb!', howl: 'Howl!', fling: 'Fling!' } as const;
    for (const skill of ['toxic', 'howl', 'fling'] as const) {
      const e = horror(s, ['brood', skill], {}, { nextAt: 100 });
      s.bosses[0]!.id = e.id;
      e.horror!.next[skill] = 1.5;
      expect(bossBars({ ...s, time: 1 })[0]).toMatchObject({ cue: holds[skill], winding: true });
      // Gone off at 1.5: the word stays while the effect lasts.
      delete e.horror!.next[skill];
      e.horror!.fired[skill] = 1.5;
      const hold = { toxic: 4.8, howl: 2, fling: 1.8 }[skill];
      expect(bossCue({ time: 1.5 + hold - 0.1 }, e)).toBe(skill);
      expect(bossCue({ time: 1.5 + hold + 0.01 }, e)).toBeNull();
      expect(BOSS_SKILL[skill]).toBeDefined();
      s.enemies = [];
    }
  });
});

describe('the boss bar in the HUD keeps the squad skill whole (ID-340)', () => {
  it('puts the head and the tail in their own spans, the tail never given an ellipsis', () => {
    setTimedHordes(true);
    const g = newGame('horde');
    const s: HordeState = startSquadHorde(
      { ...g, hordeNumber: 30, roster: [recruit(1), recruit(2)], camp: { ...g.camp, recruits: 2 } },
      1,
      1_700_000_000_000,
      30,
    );
    s.enemies = [];
    const boss = horror(s, ['brood', 'roar', 'howl'], {}, { nextAt: 100 });
    s.bosses = [{ ...s.bosses[0]!, skills: ['brood', 'roar', 'howl'], id: boss.id }];
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const noop = (): void => {};
    const hud = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
    hud.update(s);
    const name = root.querySelector('.hud-boss-name')!;
    expect(name.textContent).toBe('Mutated Horror (Brood, Roar, Howl)');
    expect(name.querySelector('.hud-boss-name-head')!.textContent).toBe(
      'Mutated Horror (Brood, Roar,',
    );
    expect(name.querySelector('.hud-boss-name-tail')!.textContent).toBe(' Howl)');
    expect(name.getAttribute('title')).toBe('Mutated Horror (Brood, Roar, Howl)');
    enemy(s, {});
  });
});

describe('the squad skills growl their own wind-up (ID-340)', () => {
  const winding = (skill: Parameters<typeof horror>[1]) => {
    const s = newHorde(7, setup());
    s.toSpawn = 0;
    horror(s, skill, {}, { nextAt: 5 });
    const next = structuredClone(s);
    s.time = 3.7;
    next.time = 3.9;
    return [s, next] as const;
  };
  it('one cue each; the old skills keep the one growl', () => {
    expect(cuesBetween(...winding('toxic'))).toEqual(['boss-windup-toxic']);
    expect(cuesBetween(...winding('howl'))).toEqual(['boss-windup-howl']);
    expect(cuesBetween(...winding('fling'))).toEqual(['boss-windup-fling']);
    expect(cuesBetween(...winding('roar'))).toEqual(['boss-windup']);
  });

  it('a Toxic Bomb cloud landing hisses once; a broken throw’s cloud is silent', () => {
    const [prev, next] = winding('toxic');
    next.fumes = [{ x: 300, y: 300, at: 4, until: 8 }];
    expect(cuesBetween({ ...prev, enemies: [] }, { ...next, enemies: [] })).toEqual([
      'boss-poison',
    ]);
    const later = structuredClone(next);
    later.time += 0.1;
    expect(cuesBetween(next, later)).toEqual([]);
    next.fumes = [{ x: 300, y: 300, at: 4, until: 8, harmless: true }];
    expect(cuesBetween({ ...prev, enemies: [] }, { ...next, enemies: [] })).toEqual([]);
  });

  it('an enemy in the air is not a death', () => {
    const s = newHorde(7, setup());
    const e = enemy(s, {});
    const next = structuredClone(s);
    next.time += 0.1;
    next.enemies = [];
    expect(cuesBetween(s, next)).toEqual(['enemy-die']);
    next.flung = [{ enemy: e, fromX: 1, fromY: 1, at: 0, lands: 0.8, row: 0 }];
    expect(cuesBetween(s, next)).toEqual([]);
  });
});

describe('Help explains each squad skill and its counter (ID-340)', () => {
  function help() {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const menu = createMenu(root, {
      state: () => ({ game: newGame(), fighting: false, held: false }),
      onLoad: () => {},
      onNewCamp: () => {},
      reduceMotion: false,
      onReduceMotion: () => {},
      showFps: false,
      onShowFps: () => {},
      sound: { volumes: { master: 80, music: 60, effects: 80 }, muted: false },
      onVolume: () => {},
      onVolumeSet: () => {},
      onMute: () => {},
      chatter: 'full',
      onChatter: () => {},
    });
    const section = document.querySelector<HTMLElement>('.menu-skills-section')!;
    return { menu, section };
  }

  it('has an entry per skill with its swatch, its numbers and its counter', () => {
    expect(SQUAD_SKILL_HELP.map((h) => h.look)).toEqual(['toxic', 'howl', 'fling']);
    const text = Object.fromEntries(SQUAD_SKILL_HELP.map((h) => [h.look, h.text]));
    expect(text.toxic).toMatch(
      /Break the throw.*3% of its max HP.*drops the drum.*Gas Masks cut the cloud by 100%/,
    );
    expect(text.howl).toMatch(/600 px.*stunned for 2 s.*Flashbang or any stun delays the howl/);
    expect(text.fling).toMatch(/120 px.*Kill the held enemy during the wind-up.*cancelled/);
    const { section } = help();
    expect(section.querySelectorAll('.menu-skills li')).toHaveLength(3);
    for (const look of ['toxic', 'howl', 'fling']) {
      expect(section.querySelector(`.menu-mark-${look}`)!.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('shows only while timed hordes are on, read each time the menu opens', () => {
    setTimedHordes(false);
    const { menu, section } = help();
    expect(section.hidden).toBe(true);
    setTimedHordes(true);
    menu.open();
    expect(section.hidden).toBe(false);
    menu.close();
    setTimedHordes(false);
    menu.open();
    expect(section.hidden).toBe(true);
  });
});
