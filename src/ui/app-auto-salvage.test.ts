// @vitest-environment jsdom
// ID-318: Auto Salvage through the real wiring (app.ts, horde-only): the setting in the Weapons window's stash
// heading, saved at once and kept over a reload; a win with it on pays what the result screen shows. Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { salvageOf, squadDrop, startSquadHorde, winPay } from '../core/hordeonly.ts';
import { createRng } from '../core/rng.ts';
import { xpForLevel } from '../core/stats.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { confirmPanel, skipIntro } from './testing.ts';
import { drawScene } from './render.ts';
import type { Art } from './sprites.ts';

vi.mock('../core/horde.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/horde.ts')>();
  return { ...real, tick: vi.fn(real.tick) };
});
vi.mock('./render.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./render.ts')>();
  return { ...real, drawScene: vi.fn(real.drawScene) };
});

/** A 2D context that takes every call and property and draws nothing. */
const ctx: unknown = new Proxy(function () {}, {
  get: (_t, key) =>
    key === Symbol.toPrimitive
      ? () => 0
      : key === 'canvas'
        ? document.createElement('canvas')
        : ctx,
  set: () => true,
  apply: () => ctx,
});
const art = new Proxy({}, { get: () => document.createElement('img') }) as Art;

let frames: FrameRequestCallback[] = [];
function step(t: number): void {
  const now = frames;
  frames = [];
  for (const f of now) f(t);
}

function boot() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  start(root, art);
  skipIntro();
  const result = () => root.querySelector<HTMLElement>('.hud-result')!;
  const title = () => result().querySelector('.hud-result-title')!.textContent;
  const button = () => result().querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!;
  // The corner as read: its tooltip (the horde) and its live wave line (ID-167).
  const bar = () =>
    `${root.querySelector<HTMLElement>('.hud-corner')!.title} · ${root.querySelector('.hud-corner-wave')!.textContent}`;
  const saved = () => decodeSave(localStorage.getItem(SAVE_KEY))!.game;
  return { root, result, title, button, bar, saved };
}

/** The next tick ends the fight as `outcome`. */
function endNextTick(outcome: 'won' | 'lost'): void {
  const real = vi.mocked(tick).getMockImplementation()!;
  vi.mocked(tick).mockImplementationOnce((s: HordeState, dt: number) => ({
    ...real(s, dt),
    outcome,
  }));
}

beforeEach(() => {
  frames = [];
  localStorage.clear();
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => (frames.push(f), 1));
  vi.stubGlobal('DOMMatrix', function () {
    return ctx;
  } as unknown as typeof DOMMatrix);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as CanvasRenderingContext2D,
  );
  vi.mocked(tick).mockClear();
  vi.mocked(drawScene).mockClear();
  // The browser's popup is gone (ID-191): every question is the game's own panel.
  vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error("window.confirm is banned: use the game's own confirm panel");
  });
});
afterEach(() => {
  vi.useRealTimers();
  // A confirm left open keeps its capture keydown listener on the document, which swallows
  // every key of the tests after it: answer No, whatever a test left asking.
  confirmPanel()?.querySelector<HTMLButtonElement>('.confirm-no')?.click();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Auto Salvage through the app (ID-318)', () => {
  const veteran = (no: number) => ({
    ...recruit(no),
    xp: xpForLevel(30),
    loadout: {
      primary: rollWeapon(createRng(no), `h${no}`, 'rifle', 'relic', 19),
      secondary: null,
      item: null,
    },
  });

  /** Normal 20 with a strong squad (low-grade drops are no upgrade); Auto Salvage researched unless `tech` says. */
  function saCamp(
    tech: GameState['tech'] = ['auto-salvage'],
    setting?: GameState['autoSalvage'],
    seed = 1,
  ) {
    const g = newGame('horde');
    const roster = [1, 2, 3, 4].map(veteran);
    const camp: GameState = {
      ...g,
      hordeNumber: 20,
      roster,
      camp: { ...g.camp, recruits: roster.length },
      ...(tech ? { tech } : {}),
      ...(setting ? { autoSalvage: setting } : {}),
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    vi.spyOn(Date, 'now').mockReturnValue(seed);
    const booted = boot();
    step(0);
    let t = 0;
    const frame = () => step((t += 16));
    const open = () => booted.root.querySelector<HTMLButtonElement>('.inv-button')!.click();
    const scrim = () => document.querySelector<HTMLElement>('.camp-scrim')!;
    const select = () => scrim().querySelector<HTMLSelectElement>('select[data-auto-salvage]');
    const choose = (value: string) => {
      const s = select()!;
      s.value = value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const status = () => scrim().querySelector('.inv-status')!.textContent;
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
    };
    return { ...booted, frame, open, scrim, select, choose, status, fight, camp };
  }

  it('is not drawn until Auto Salvage is researched', () => {
    const m = saCamp([]);
    m.open();
    expect(m.select()).toBeNull();
    expect(m.scrim().querySelector('.inv-auto-salvage-note')).toBeNull();
  });

  it('sits under the stash heading with its four words, Off by default, and the note under it', () => {
    const m = saCamp();
    m.open();
    const s = m.select()!;
    expect([...s.options].map((o) => [o.value, o.textContent])).toEqual([
      ['off', 'Off'],
      ['rusty', 'Rusty'],
      ['common', 'Common and lower'],
      ['military', 'Military and lower'],
    ]);
    expect(s.value).toBe('off');
    expect(m.scrim().querySelector('.inv-auto-salvage-label')!.textContent).toBe('Auto Salvage');
    expect(m.scrim().querySelector('.inv-auto-salvage-note')!.textContent).toBe(
      'Salvaged guns can’t be combined. Keeps upgrades for the squad only.',
    );
    expect(m.scrim().querySelector('.inv-auto-salvage-note')!.children).toHaveLength(0);
  });

  it('a choice is saved at once and says so; Off writes no field; a reload keeps it', () => {
    const m = saCamp();
    m.open();
    m.choose('common');
    expect(m.saved().autoSalvage).toBe('common');
    expect(m.status()).toBe('Auto Salvage: Common and lower.');
    expect(m.select()!.value).toBe('common');
    m.choose('off');
    expect('autoSalvage' in m.saved()).toBe(false);
    expect(m.status()).toBe('Auto Salvage: Off.');
    m.choose('military');
    expect(m.saved().autoSalvage).toBe('military');
    // A reload: the same save, a new app.
    const again = saCamp(['auto-salvage'], 'military');
    again.open();
    expect(again.select()!.value).toBe('military');
  });

  it('a text that is not a setting is Off', () => {
    const m = saCamp(['auto-salvage'], 'rusty');
    m.open();
    const s = m.select()!;
    for (const text of ['prototype', '__proto__']) {
      const bad = document.createElement('option');
      bad.value = text;
      s.append(bad);
      m.choose(text);
      expect('autoSalvage' in m.saved()).toBe(false);
      expect(m.select()!.value).toBe('off');
      m.choose('rusty');
    }
  });

  it('a win pays what the result screen shows: its salvaged tiles, the Scrap and the stash agree', () => {
    // A seed whose drop (from the saved camp) has a gun Auto Salvage takes.
    const saved = decodeSave(
      encodeSave(
        {
          ...newGame('horde'),
          hordeNumber: 20,
          roster: [1, 2, 3, 4].map(veteran),
          camp: { ...newGame('horde').camp, recruits: 4 },
          tech: ['auto-salvage'],
          autoSalvage: 'military',
        },
        NOW,
      ),
    )!.game;
    let seed = 1;
    const salvages = (s: number) => {
      const h = { ...startSquadHorde(saved, s, s, 20), outcome: 'won' as const };
      return (squadDrop(saved, h)?.salvaged?.length ?? 0) > 0;
    };
    while (!salvages(seed) && seed < 2000) seed++;
    expect(salvages(seed), 'a seed whose drop Auto Salvage takes a gun of').toBe(true);
    const h = { ...startSquadHorde(saved, seed, seed, 20), outcome: 'won' as const };
    const drop = squadDrop(saved, h)!;
    const m = saCamp(['auto-salvage'], 'military', seed);
    m.fight();
    endNextTick('won');
    m.frame();
    const chips = [...m.root.querySelectorAll('.debrief-guns .gun-chip')];
    const salvaged = chips.filter((c) => c.classList.contains('gun-chip-lost'));
    expect(chips.length).toBe(1 + drop.bonus.length);
    expect(salvaged.length).toBe(drop.salvaged!.length);
    const paid = salvaged.map((c) => /Salvaged · \+(\d+) Scrap/.exec(c.textContent!)![1]);
    expect(paid.map(Number)).toEqual(drop.salvaged!.map((w) => salvageOf([w])));
    // The save after the win: the Scrap is the win's plus the salvage, the stash holds the rest.
    const after = m.saved();
    const pay = winPay(h).total;
    expect(after.stock.scrap - saved.stock.scrap).toBe(pay + salvageOf(drop.salvaged!));
    expect(after.armoury).toHaveLength(chips.length - salvaged.length);
    for (const w of drop.salvaged!) expect(after.armoury.map((x) => x.uid)).not.toContain(w.uid);
    // The result's Scrap chip counts the salvage in the win's Scrap.
    expect(m.root.querySelector('.hud-result')!.textContent).toContain(
      `+${pay + salvageOf(drop.salvaged!)} Scrap`,
    );
  });
});
