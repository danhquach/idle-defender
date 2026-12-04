// @vitest-environment jsdom
// ID-319: Auto Best Gun through the real wiring (app.ts, horde-only): the "Auto" switch beside "Best gun for everyone"
// in the Roster and on the start and result screens, saved at once and kept over a reload; a win with it on re-equips
// the camp as the button would and the result screen says so. Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollWeapon, type OwnedWeapon } from '../core/armoury.ts';
import { createRng } from '../core/rng.ts';
import { recruit } from '../core/camp.ts';
import { bestGuns, squadOf } from '../core/hordeonly.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { GUNS_WAIT } from './invview.ts';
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

describe('Auto Best Gun through the app (ID-319)', () => {
  const gun = (
    uid: string,
    rarity: OwnedWeapon['rarity'],
    base: OwnedWeapon['base'],
    level: number,
  ): OwnedWeapon => rollWeapon(createRng(level), uid, base, rarity, level);
  const stash = (): OwnedWeapon[] => [
    gun('h1', 'relic', 'rifle', 4),
    gun('h2', 'military', 'shotgun', 4),
    gun('h3', 'common', 'smg', 3),
    gun('h4', 'military', 'smg', 3),
  ];

  /** Normal 5, four survivors on the free pistol, a stash of better guns; the node researched unless `tech` says. */
  function abCamp(tech: GameState['tech'] = ['auto-best-gun'], on = false, seed = 1) {
    const g = newGame('horde');
    const roster = [1, 2, 3, 4].map((no) => recruit(no));
    const camp: GameState = {
      ...g,
      hordeNumber: 5,
      roster,
      camp: { ...g.camp, recruits: roster.length },
      armoury: stash(),
      ...(tech ? { tech } : {}),
      ...(on ? { autoBestGun: true as const } : {}),
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    vi.spyOn(Date, 'now').mockReturnValue(seed);
    const booted = boot();
    step(0);
    let t = 0;
    const frame = () => step((t += 16));
    const startBox = () =>
      booted.root.querySelector<HTMLInputElement>('.debrief-auto-guns input[data-auto-best-gun]');
    const rosterBox = () => document.querySelector<HTMLInputElement>('#rv-auto-guns');
    const tap = (box: HTMLInputElement | null) => box!.click();
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
    };
    const openRoster = () =>
      booted.root.querySelector<HTMLButtonElement>('.roster-button')!.click();
    const line = () => booted.root.querySelector('.debrief-auto-guns-line');
    return { ...booted, frame, startBox, rosterBox, tap, fight, openRoster, line, camp };
  }

  it('is not drawn until Auto Best Gun is researched', () => {
    const m = abCamp([]);
    expect(m.startBox()).toBeNull();
    m.openRoster();
    expect(m.rosterBox()!.closest('label')!.hidden).toBe(true);
  });

  it('sits beside "Best gun for everyone" on the start screen, off by default', () => {
    const m = abCamp();
    const head = m.root.querySelector('.debrief-squad-head')!;
    const best = head.querySelector('.debrief-best-guns')!;
    const label = head.querySelector('.debrief-auto-guns')!;
    expect(label.previousElementSibling).toBe(best);
    expect(label.textContent).toBe('Auto');
    expect(m.startBox()!.checked).toBe(false);
    expect(m.startBox()!.getAttribute('aria-label')).toBe('Auto best gun after each win');
  });

  it('ticking it is saved at once and moves no gun; unticking writes no field; a reload keeps it', () => {
    const m = abCamp();
    const before = m.saved().roster.map((d) => d.loadout.primary);
    m.tap(m.startBox());
    expect(m.saved().autoBestGun).toBe(true);
    expect(m.saved().roster.map((d) => d.loadout.primary)).toEqual(before);
    expect(m.startBox()!.checked).toBe(true);
    m.tap(m.startBox());
    expect('autoBestGun' in m.saved()).toBe(false);
    m.tap(m.startBox());
    // A reload: the same save, a new app.
    const again = abCamp(['auto-best-gun'], true);
    expect(again.startBox()!.checked).toBe(true);
    again.openRoster();
    expect(again.rosterBox()!.checked).toBe(true);
    expect(again.rosterBox()!.closest('label')!.hidden).toBe(false);
  });

  it('the Roster has the same switch, kept in step with the start screen', () => {
    const m = abCamp();
    m.openRoster();
    const box = m.rosterBox()!;
    expect(box.closest('label')!.textContent).toBe('Auto');
    expect(box.checked).toBe(false);
    box.click();
    expect(m.saved().autoBestGun).toBe(true);
    expect(m.startBox()!.checked).toBe(true);
    box.click();
    expect('autoBestGun' in m.saved()).toBe(false);
    expect(m.startBox()!.checked).toBe(false);
  });

  it('a win with it on equips the camp as the button would, says so under the squad, and a tap moves nothing', () => {
    const m = abCamp(['auto-best-gun'], true);
    m.fight();
    endNextTick('won');
    m.frame();
    const after = m.saved();
    // What the button would do for the camp the win left, with nothing left to do.
    const { game: again, moves } = bestGuns(after);
    expect(moves).toEqual([]);
    expect(again).toEqual(after);
    expect(squadOf(after).every((d) => d.loadout.primary !== 'pistol')).toBe(true);
    const text = m.line()!.textContent!;
    expect(text.startsWith('Auto Best gun · Equipped: ')).toBe(true);
    for (const d of squadOf(after).slice(0, 4)) expect(text).toContain(d.name);
    expect(text).toContain(' → ');
    // The switch shows on, on the result screen too; a tap on the button moves nothing.
    expect(m.startBox()!.checked).toBe(true);
    m.root.querySelector<HTMLButtonElement>('[data-best-guns]')!.click();
    expect(m.root.querySelector('.hud-toast')!.textContent).toBe(
      'Everyone already holds the best gun they can get.',
    );
    expect(m.saved()).toEqual(after);
  });

  it("in a fight the Roster switch is greyed with the reason, and a forced change on the screens' switch puts the box back and says why", () => {
    const m = abCamp();
    m.fight();
    m.openRoster();
    const box = m.rosterBox()!;
    expect(box.disabled).toBe(true);
    expect(box.closest('label')!.title).toBe(GUNS_WAIT);
    expect(box.getAttribute('aria-label')).toContain(GUNS_WAIT);
    // The roster's own refusal path: nothing is saved.
    box.disabled = false;
    box.click();
    expect('autoBestGun' in m.saved()).toBe(false);
    // The start screen's switch is gone in a fight; a screen's box that fires anyway is put back, with a toast.
    const stray = document.createElement('label');
    stray.className = 'debrief-auto-guns';
    const sbox = document.createElement('input');
    sbox.type = 'checkbox';
    sbox.dataset.autoBestGun = '';
    stray.append(sbox);
    m.root.append(stray);
    sbox.checked = true;
    sbox.dispatchEvent(new Event('change', { bubbles: true }));
    expect(sbox.checked).toBe(false);
    expect('autoBestGun' in m.saved()).toBe(false);
    expect(m.root.querySelector('.hud-toast')!.textContent).toBe(GUNS_WAIT);
  });

  it('a win with it off equips nothing and says nothing', () => {
    const m = abCamp();
    m.fight();
    endNextTick('won');
    m.frame();
    expect(m.saved().roster.every((d) => d.loadout.primary === 'pistol')).toBe(true);
    expect(m.line()).toBeNull();
    expect(m.startBox()!.checked).toBe(false);
  });

  it('a loss with it on equips nothing and says nothing', () => {
    const m = abCamp(['auto-best-gun'], true);
    m.fight();
    endNextTick('lost');
    m.frame();
    expect(m.saved().roster.every((d) => d.loadout.primary === 'pistol')).toBe(true);
    expect(m.line()).toBeNull();
  });
});
