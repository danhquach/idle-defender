// @vitest-environment jsdom
// ID-343: the clock ships on, so a horde-only player never reads the word "wave" (design "Timed hordes"
// part 6). Rendered: the HUD, the squad screens and the picker on timed fights of every kind and mode. Tables:
// every player-text table that holds the word is listed, and each is shown unreachable in horde-only. The
// guard on the guard: the same collector finds "Wave 1/" with the flag off. And the wave-path helpers that
// read an enemy's `wave` (the stage on a clock) stay dark on a timed Horde 11+.
import { afterEach, describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { TIMED_HORDES } from '../core/data.ts';
import { UPGRADES } from '../core/cards.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { BLOCK_POOL, SQUAD_PERKS, startSquadHorde } from '../core/hordeonly.ts';
import { setTimedHordes } from '../core/timedhorde.ts';
import { inMode } from '../core/balance/shared.ts';
import { enemy } from '../core/testing.ts';
import { CHAT_LINES } from './chatter.ts';
import { createHud } from './hud.ts';
import { swarmMarker } from './hudcues.ts';
import { squadScreen, squadStart } from './hudsquad.ts';
import { statusText } from './hudstatus.ts';
import {
  ADDON_NAME,
  ADDON_TEXT,
  CARD_NAME,
  CARD_TEXT,
  MODE_NAME,
  PERK_TEXT,
  TECH_EFFECT,
  TECH_NAME,
  TECH_SHORT,
  UNLOCK_TEXT,
} from './text/index.ts';

const NOW = 1_700_000_000_000;
const noop = (): void => {};
const WAVE = /\bwaves?\b/i;

afterEach(() => setTimedHordes(TIMED_HORDES));

function squadGame(horde: number, mode: 'normal' | 'nightmare'): GameState {
  const g = newGame('horde');
  const base: GameState = {
    ...g,
    hordeNumber: mode === 'normal' ? horde : 51,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
  };
  return mode === 'normal' ? base : inMode(base, 'nightmare', horde);
}

/** Every text node, `aria-label` and `title` under `root`, hidden ones too. */
function dump(root: HTMLElement): string {
  const attrs = [...root.querySelectorAll('*')].flatMap((e) => [
    e.getAttribute('aria-label') ?? '',
    e.getAttribute('title') ?? '',
  ]);
  return [root.textContent ?? '', ...attrs].join('\n');
}

const mount = () => {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const h = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
  return { root, h };
};

/** A fight's HUD, start screen and result screens, as text: one string per state shown. */
function shown(g: GameState, n: number): string[] {
  const out: string[] = [];
  const { root, h } = mount();
  const s = startSquadHorde(g, 1, NOW, n);
  h.showResult(squadStart(g));
  out.push(dump(root));
  out.push(JSON.stringify(squadStart(g)));
  for (const t of [0, 20, 59, 61, 75]) {
    const f: HordeState = { ...s, enemies: [], time: t };
    for (let i = 0; i < 3; i++) enemy(f, i === 0 ? { surge: true } : {});
    f.swarm = t === 20;
    h.update(f);
    out.push(dump(root));
  }
  const won: HordeState = { ...s, enemies: [], outcome: 'won', time: 60 };
  const lost = (t: number): HordeState => ({
    ...s,
    enemies: [],
    outcome: 'lost',
    time: t,
    breaches: [{ column: 0, row: 0, wave: 2, time: t, through: 'gap' as const }],
  });
  for (const end of [won, lost(0.5), lost(42), lost(70)]) {
    h.showResult(squadScreen(g, end));
    out.push(dump(root));
    out.push(JSON.stringify(squadScreen(g, end)));
  }
  return out;
}

describe('no "wave" in a horde-only player’s text (ID-343)', () => {
  it('the HUD, the start screen and the result and defeat screens, on the shipping default', () => {
    expect(TIMED_HORDES).toBe(true);
    const bad: string[] = [];
    let count = 0;
    for (const mode of ['normal', 'nightmare'] as const) {
      for (const n of [1, 5, 10, 15]) {
        for (const text of shown(squadGame(n, mode), n)) {
          count++;
          if (WAVE.test(text))
            bad.push(`${mode} ${n}: ${text.match(/.{0,40}\bwaves?\b.{0,40}/is)?.[0]}`);
        }
      }
    }
    expect(count).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it('the status bar text names the clock, not a wave', () => {
    const s = startSquadHorde(squadGame(5, 'normal'), 1, NOW, 5);
    expect(s.timed).toBeDefined();
    expect(statusText(s)).not.toMatch(WAVE);
    expect(statusText(s)).toMatch(/^Horde 5 · \d+:\d\d · \d+ on the field · Lv /);
  });

  it('guard on the guard: with the flag off the same collector finds "Wave 1/"', () => {
    setTimedHordes(false);
    const found = shown(squadGame(5, 'normal'), 5).filter((t) => /Wave 1\//.test(t));
    expect(found.length).toBeGreaterThan(0);
    expect(shown(squadGame(5, 'normal'), 5).some((t) => WAVE.test(t))).toBe(true);
  });

  // The word's only homes in the text tables (the strings are matched, not listed by hand).
  const tables: Record<string, unknown> = {
    CARD_NAME,
    CARD_TEXT,
    ADDON_NAME,
    ADDON_TEXT,
    MODE_NAME,
    PERK_TEXT,
    TECH_NAME,
    TECH_SHORT,
    TECH_EFFECT,
    UNLOCK_TEXT,
  };
  const homes = (): string[] =>
    Object.entries(tables).flatMap(([name, table]) =>
      Object.entries(table as Record<string, string>)
        .filter(([, text]) => typeof text === 'string' && WAVE.test(text))
        .map(([key]) => `${name}.${key}`),
    );

  it('the only wave words in the text tables are the full-game ones, and none is reachable', () => {
    expect(homes().sort()).toEqual(['CARD_TEXT.power-surge', 'PERK_TEXT.second-look']);
    // Power Surge is a power card (turrets, never in a horde-only fight) and not in the pool of any
    // fight the offer function deals from, nor in the Cards index (the block pool).
    expect(UPGRADES['power-surge'].category).toBe('power');
    expect(BLOCK_POOL).not.toContain('power-surge');
    const pools = new Set<string>(BLOCK_POOL);
    for (const mode of ['normal', 'nightmare'] as const) {
      for (const n of [1, 5, 10, 20, 30, 50]) {
        const s = startSquadHorde(squadGame(n, mode), 1, NOW, n);
        for (const id of s.cardPool ?? []) pools.add(id);
        // Second Look is a commander perk: a horde-only fight carries only the start perk.
        expect(s.perks).toEqual([...SQUAD_PERKS]);
        expect(s.perks).not.toContain('second-look');
      }
    }
    expect(pools.has('power-surge')).toBe(false);
    for (const id of pools) {
      expect(
        `${CARD_NAME[id as keyof typeof CARD_NAME]} ${CARD_TEXT[id as keyof typeof CARD_TEXT]}`,
      ).not.toMatch(WAVE);
    }
  });

  it('the chatter line of a cleared wave is the only one, and a timed fight never says it', () => {
    const lines = Object.values(CHAT_LINES).flatMap((byEvent) =>
      Object.entries(byEvent).flatMap(([event, said]) =>
        said.filter((l) => WAVE.test(l)).map(() => event),
      ),
    );
    expect(new Set(lines)).toEqual(new Set(['cleared']));
  });
});

describe('the wave-path helpers on a timed Horde 11+ (ID-343)', () => {
  it.each([11, 12, 20])(
    'Horde %i: the swarm marker follows the surge, never an enemy’s stage',
    (n) => {
      let s = startSquadHorde(squadGame(n, 'normal'), 1, NOW, n);
      expect(s.timed).toBeDefined();
      for (let t = 0; t < 120 && s.outcome === 'fighting'; t += 0.5) {
        s = tick(s, 0.5);
        const clockRule =
          s.outcome === 'fighting' &&
          (s.swarm || s.enemies.some((e) => e.hp > 0 && e.surge === true));
        expect(swarmMarker(s), `Horde ${n} at ${t} s`).toBe(clockRule);
        expect(statusText(s)).not.toMatch(WAVE);
      }
    },
  );
});
