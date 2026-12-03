// @vitest-environment jsdom
// The Roster through the real wiring (app.ts, horde-only): the Roster, the Roster with the result screen, Best gun with Auto on. Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { LEVEL_ONE_TEXT } from './statlines.ts';
import { start } from './app.ts';
import { confirmPanel, skipIntro } from './testing.ts';
import { BEST_GUNS, BEST_GUNS_NONE } from './hudsquad.ts';
import { GUNS_WAIT } from './invview.ts';
import { SHORT_TOUCH } from './landscape.ts';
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

/** Presses Accept for the first survivor asking to join (ID-150). */
function accept(root: ParentNode): void {
  const b = [...root.querySelectorAll<HTMLButtonElement>('.join-btn')].find(
    (x) => x.getAttribute('aria-label')?.startsWith('Accept ') === true,
  );
  if (!b) throw new Error('nobody is asking to join');
  b.click();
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

describe('the Roster in the game (app.ts, ID-086, ID-108, ID-146)', () => {
  /**
   * A camp at Normal 2 with survivor 1 at level 4 and survivor 2 fresh; `xp` 149 puts
   * survivor 1 one XP short of level 4, so a win levels them up (ID-134).
   */
  function seeded(armoury: ReturnType<typeof rollWeapon>[] = [], xp = 150) {
    const g = newGame('horde');
    const camp = {
      ...g,
      hordeNumber: 2,
      roster: [{ ...recruit(1), xp }, recruit(2)],
      camp: { ...g.camp, recruits: 2 },
      armoury,
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    const booted = boot();
    step(0);
    const scrim = document.querySelector<HTMLElement>('.camp-scrim')!;
    const rosterButton = booted.root.querySelector<HTMLButtonElement>('.roster-button')!;
    const key = (k: string) => scrim.querySelector<HTMLButtonElement>(`[data-key="${k}"]`)!;
    return { ...booted, scrim, rosterButton, key };
  }

  /** What no screen shows any more (ID-146): stat buttons, a points badge or count, Undo. */
  const NO_STAT_UI =
    '.hud-pick-stat, .squad-plus, .squad-points, .squad-undo, .squad-pick, .roster-dot, ' +
    '.rv-badge, .rv-sb, .rv-stat, [data-key="undo"], [data-key^="add:"]';

  it('the button has no points badge, and the start screen has no stat UI (ID-146)', () => {
    const { root, rosterButton, scrim } = seeded();
    expect(rosterButton.querySelector('.roster-dot')).toBeNull();
    expect(rosterButton.textContent).toBe('Roster');
    expect(root.querySelector(NO_STAT_UI)).toBeNull();
    rosterButton.click();
    expect(scrim.querySelector(NO_STAT_UI)).toBeNull();
    expect(root.textContent).not.toMatch(/stat point|points? left|Undo/);
  });

  it('the start screen’s cards read each survivor’s level aloud; the Roster shows the level line (ID-146, ID-196)', () => {
    const { root, scrim, rosterButton } = seeded();
    const cardLabel = (id: string) =>
      root
        .querySelector(`.squad-card[data-defender="${id}"] .squad-card-open`)!
        .getAttribute('aria-label');
    expect(cardLabel('recruit-1')).toMatch(/, level 4: open survivor card$/);
    expect(cardLabel('recruit-2')).toMatch(/, level 1: open survivor card$/);
    expect(root.querySelector('.squad-card-bonus')).toBeNull();
    rosterButton.click();
    expect(scrim.querySelector('.rv-who-level')!.textContent).toMatch(/^Level 4 · /);
    scrim.querySelector<HTMLButtonElement>('.rv-tab[data-defender="recruit-2"]')!.click();
    expect(scrim.querySelector('.rv-level')!.textContent).toBe(LEVEL_ONE_TEXT);
  });

  it('a gun picked in the Roster is equipped and saved; Best gun for everyone hands out the stash', () => {
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const mil = rollWeapon(createRng(2), 'c1', 'smg', 'military');
    const { scrim, rosterButton, key, saved } = seeded([mil, relic]);
    rosterButton.click();
    key('slot').click();
    key('equip').click();
    expect(saved().roster[0]!.loadout.primary).toMatchObject({ uid: expect.any(String) });
    expect(scrim.querySelector('.rv-status')!.textContent).toContain('now holds');
    key('best').click();
    expect(scrim.querySelector('.rv-status')!.textContent).toMatch(/^Equipped: /);
    expect(saved().roster.map((d) => d.loadout.primary)).not.toContain('pistol');
    expect(saved().armoury).toEqual([]);
    key('best').click();
    expect(scrim.querySelector('.rv-status')!.textContent).toBe(
      'Everyone already holds the best gun they can get.',
    );
  });

  it('the G key runs Best gun for everyone on the start screen and in the Roster (ID-321)', () => {
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const mil = rollWeapon(createRng(2), 'c1', 'smg', 'military');
    const { root, scrim, rosterButton, saved } = seeded([mil, relic]);
    const pressG = (init: KeyboardEventInit = {}) =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', bubbles: true, ...init }),
      );
    // The start screen's button names the key.
    const start = root.querySelector<HTMLButtonElement>('[data-best-guns]')!;
    expect(start.getAttribute('aria-keyshortcuts')).toBe('G');
    expect(start.title).toBe('Best gun for everyone (G)');
    expect(start.querySelector('kbd')!.textContent).toBe('G');
    // A held key's repeat does nothing.
    pressG({ repeat: true });
    expect(saved().armoury).toHaveLength(2);
    pressG();
    expect(saved().armoury).toEqual([]);
    expect(saved().roster.map((d) => d.loadout.primary)).not.toContain('pistol');
    // In the Roster the same key answers on its status line, as its button does.
    // The press is aimed inside the window, whose own key handler keeps its keys:
    // the game's capture listener still hears it first (ID-321).
    rosterButton.click();
    expect(scrim.querySelector<HTMLButtonElement>('.rv-best')!.title).toBe(
      'Best gun for everyone (G)',
    );
    scrim
      .querySelector<HTMLButtonElement>('.rv-best')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', bubbles: true }));
    expect(scrim.querySelector('.rv-status')!.textContent).toBe(
      'Everyone already holds the best gun they can get.',
    );
  });

  it('the G key does nothing in a fight (ID-321)', () => {
    const mil = rollWeapon(createRng(2), 'c1', 'smg', 'military');
    const { button, saved } = seeded([mil]);
    button().click();
    step(16);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', bubbles: true }));
    expect(saved().armoury).toHaveLength(1);
  });

  describe('the camp buttons’ keys (ID-322)', () => {
    const press = (code: string, init: KeyboardEventInit = {}, at: EventTarget = document) =>
      at.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: code.slice(3).toLowerCase(),
          code,
          bubbles: true,
          ...init,
        }),
      );
    /** The tab on show in each open window: the camp window's, then Research's ('upgrades'). */
    const shown = () =>
      [...document.querySelectorAll<HTMLElement>('.camp-scrim')]
        .filter((s) => !s.hidden)
        .map((s) => s.querySelector<HTMLElement>('[role="dialog"]')!.dataset.tab);
    const escape = () =>
      document
        .querySelector('.camp-scrim:not([hidden]) [role="dialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    it('each button names its key: title, aria-keyshortcuts and a key cap, its name unchanged', () => {
      const { root, button } = seeded();
      const keys: [string, string, string][] = [
        ['.roster-button', 'T', 'Roster (T)'],
        ['.inv-button', 'I', 'Weapons (I)'],
        ['.research-button', 'L', 'Research (L)'],
        ['.map-button', 'M', 'World map (M)'],
      ];
      for (const [sel, key, title] of keys) {
        const b = root.querySelector<HTMLButtonElement>(`:scope > ${sel}`)!;
        expect(b.title).toBe(title);
        expect(b.getAttribute('aria-keyshortcuts')).toBe(key);
        const cap = b.querySelector<HTMLElement>('kbd.camp-key')!;
        expect(cap.dataset.cap).toBe(key);
        expect(cap.getAttribute('aria-hidden')).toBe('true');
        expect(cap.textContent).toBe('');
      }
      expect(root.querySelector('.roster-button')!.textContent).toBe('Roster');
      expect(root.querySelector('.inv-button')!.textContent).toBe('Weapons');
      expect(button().textContent).toBe('Start Normal 2');
      expect(button().title).toBe('Start Normal 2 (H)');
      expect(button().getAttribute('aria-keyshortcuts')).toBe('H');
      expect(button().querySelector<HTMLElement>('kbd.camp-key')!.dataset.cap).toBe('H');
      // A redraw of the label (another horde picked) keeps the cap and names the key.
      const pick = root.querySelector<HTMLSelectElement>('.hud-result select')!;
      pick.value = [...pick.options].find((o) => o.textContent!.startsWith('Normal 1'))!.value;
      pick.dispatchEvent(new Event('change'));
      expect(button().textContent).toBe('Replay Normal 1');
      expect(button().title).toBe('Replay Normal 1 (H)');
      expect(button().querySelector('kbd.camp-key')).not.toBeNull();
    });

    it('T I L M open their windows; with the camp window open T I M switch tabs, L and H wait', () => {
      const { result } = seeded();
      press('KeyT');
      expect(shown()).toEqual(['roster']);
      press('KeyI');
      expect(shown()).toEqual(['weapons']);
      // The same tab again changes nothing (never closes it).
      press('KeyI');
      expect(shown()).toEqual(['weapons']);
      press('KeyM');
      expect(shown()).toEqual(['map']);
      press('KeyT');
      expect(shown()).toEqual(['roster']);
      // Research and Start Horde sit under the window: their keys do nothing.
      press('KeyL');
      press('KeyH');
      expect(shown()).toEqual(['roster']);
      expect(result().hidden).toBe(false);
      escape();
      expect(shown()).toEqual([]);
      press('KeyL');
      expect(shown()).toEqual(['upgrades']);
      // Over Research no camp key acts, G included (it would press the start screen's button).
      for (const code of ['KeyT', 'KeyI', 'KeyM', 'KeyH', 'KeyG']) press(code);
      expect(shown()).toEqual(['upgrades']);
      expect(result().hidden).toBe(false);
      escape();
      press('KeyM');
      expect(shown()).toEqual(['map']);
    });

    it('G over Research leaves the stash alone', () => {
      const mil = rollWeapon(createRng(2), 'c1', 'smg', 'military');
      const { saved } = seeded([mil]);
      press('KeyL');
      press('KeyG');
      expect(saved().armoury).toHaveLength(1);
    });

    it('H starts the horde through Start Horde’s own click', () => {
      const { result, button } = seeded();
      const clicked = vi.fn();
      button().addEventListener('click', clicked);
      press('KeyH');
      expect(clicked).toHaveBeenCalledTimes(1);
      expect(result().hidden).toBe(true);
    });

    it('a disabled Start Horde stays put, and over a confirm no key acts', () => {
      const { result, button } = seeded();
      const clicked = vi.fn();
      button().addEventListener('click', clicked);
      button().disabled = true;
      press('KeyH');
      expect(clicked).not.toHaveBeenCalled();
      button().disabled = false;
      // The guard reads the confirm's scrim on the page.
      const confirm = document.createElement('div');
      confirm.className = 'confirm-scrim';
      document.body.append(confirm);
      for (const code of ['KeyT', 'KeyI', 'KeyL', 'KeyM', 'KeyH']) press(code);
      confirm.remove();
      expect(clicked).not.toHaveBeenCalled();
      expect(shown()).toEqual([]);
      expect(result().hidden).toBe(false);
    });

    it('none acts on a held key’s repeat, with a modifier, while typing, over the menu or in a fight', () => {
      const { root, result, button } = seeded();
      for (const code of ['KeyT', 'KeyI', 'KeyL', 'KeyM', 'KeyH']) {
        press(code, { repeat: true });
        press(code, { ctrlKey: true });
        press(code, { altKey: true });
        press(code, { metaKey: true });
      }
      const field = document.createElement('input');
      document.body.append(field);
      for (const code of ['KeyT', 'KeyI', 'KeyL', 'KeyM', 'KeyH']) press(code, {}, field);
      field.remove();
      expect(shown()).toEqual([]);
      expect(result().hidden).toBe(false);
      root.querySelector<HTMLButtonElement>('.menu-button')!.click();
      for (const code of ['KeyT', 'KeyI', 'KeyL', 'KeyM', 'KeyH']) press(code);
      expect(shown()).toEqual([]);
      expect(result().hidden).toBe(false);
      document.querySelector<HTMLButtonElement>('.menu-scrim .menu-close')!.click();
      expect(document.querySelector<HTMLElement>('.menu-scrim')!.hidden).toBe(true);
      button().click();
      step(16);
      for (const code of ['KeyT', 'KeyI', 'KeyL', 'KeyM', 'KeyH']) press(code);
      expect(shown()).toEqual([]);
    });
  });

  it('mid-fight the Roster holds the fight; guns stay locked and no stat UI shows', () => {
    const { scrim, rosterButton, button, key } = seeded();
    button().click();
    step(16);
    rosterButton.click();
    expect(key('slot').textContent).toContain(GUNS_WAIT);
    expect(key('best').disabled).toBe(true);
    expect(scrim.querySelector(NO_STAT_UI)).toBeNull();
    expect(scrim.textContent).not.toMatch(/Spend points|stat point|Undo/);
    expect(scrim.querySelector('.rv-who-level')!.textContent).toMatch(/^Level 4 · /);
    const ticks = vi.mocked(tick).mock.calls.length;
    step(32);
    step(48);
    expect(vi.mocked(tick).mock.calls.length).toBe(ticks);
  });

  it('a survivor’s level bonus is fought with, and kept after the horde (ID-146)', () => {
    const { button, saved } = seeded();
    button().click();
    step(16);
    const fighter = () =>
      vi.mocked(drawScene).mock.lastCall![2].defenders.find((d) => d.id === 'recruit-1')!;
    const rookie = vi
      .mocked(drawScene)
      .mock.lastCall![2].defenders.find((d) => d.id === 'recruit-2')!;
    // Level 4 against level 1: more max HP, from the level alone.
    expect(fighter().maxHp).toBeGreaterThan(rookie.maxHp);
    expect(fighter().xp).toBe(150);
    endNextTick('lost');
    step(48);
    expect(saved().roster[0]!.xp).toBeGreaterThanOrEqual(150);
  });

  it('on the result screen a name opens the survivor, with no stat UI on the card or in the Roster', () => {
    // Survivor 1 levels up in the win, so the result screen has their card (ID-134).
    const { root, result, button, scrim, saved } = seeded([], 149);
    button().click();
    step(16);
    endNextTick('won');
    step(32);
    const name = [...result().querySelectorAll<HTMLButtonElement>('.squad-card-open')][0]!;
    expect(name.textContent).toBe(recruit(1).name);
    const card = root.querySelector<HTMLElement>(`.squad-card[data-defender="recruit-1"]`)!;
    expect(name.getAttribute('aria-label')).toBe(`${recruit(1).name}, level 4: open survivor card`);
    expect(card.querySelector('.squad-card-bonus')).toBeNull();
    expect(root.querySelector(NO_STAT_UI)).toBeNull();
    name.click();
    expect(scrim.hidden).toBe(false);
    expect(scrim.querySelector('.rv-who-name')!.textContent).toBe(recruit(1).name);
    expect(scrim.querySelector('.rv-who-level')!.textContent).toMatch(/^Level 4 · /);
    expect(scrim.querySelector(NO_STAT_UI)).toBeNull();
    scrim.querySelector<HTMLButtonElement>('.camp-close')!.click();
    expect(document.activeElement).toBe(name);
    // Nothing waits for the button: the win was saved as the fight ended.
    expect(saved().roster[0]!.xp).toBeGreaterThanOrEqual(150);
  });
});

describe('the Roster and the result screen together (app.ts, ID-086, ID-108)', () => {
  /**
   * A won Normal 2. `xp` 149 is one short of level 4: the win levels survivor 1 up, so they
   * have a card (ID-134); at 150 (level 4 already) the win doesn't, so no card.
   */
  /** The clock while `wonWithPoints` fights its horde. */
  const PINNED = 1_700_000_000_000;

  function wonWithPoints(xp = 149) {
    const g = newGame('horde');
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const camp = {
      ...g,
      hordeNumber: 2,
      roster: [{ ...recruit(1), xp }, recruit(2)],
      camp: { ...g.camp, recruits: 2 },
      armoury: [relic],
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    // The clock is the app's only input from outside (the fight's seed, how long things
    // took): pinned while the fight is fought, so every run wins the same fight with the
    // same drops, whatever the machine's time or speed.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(PINNED);
    let booted: ReturnType<typeof boot>;
    try {
      booted = boot();
      step(0);
      booted.button().click();
      step(16);
      endNextTick('won');
      step(32);
      // The newcomer joins (ID-150), so the Roster has all three.
      accept(booted.root);
    } finally {
      clock.mockRestore();
    }
    const scrim = document.querySelector<HTMLElement>('.camp-scrim')!;
    const card = () =>
      booted.root.querySelector<HTMLElement>('.squad-card[data-defender="recruit-1"]')!;
    const open = () => card().querySelector<HTMLButtonElement>('.squad-card-open')!.click();
    const close = () => scrim.querySelector<HTMLButtonElement>('.camp-close')!.click();
    return { ...booted, scrim, card, open, close };
  }

  it('a result card has no level line and no stat block; the keyboard is on the button', () => {
    const { card, button } = wonWithPoints();
    expect(card().querySelector('.squad-card-open')!.getAttribute('aria-label')).toMatch(
      /, level 4: open survivor card$/,
    );
    expect(card().querySelector('.squad-card-bonus')).toBeNull();
    expect(card().querySelector('.squad-plus, .squad-pick, .hud-pick-stat')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('Best gun on the result screen: the new guns are saved', () => {
    const { saved, scrim, open, close } = wonWithPoints();
    open();
    scrim.querySelector<HTMLButtonElement>('.rv-best')!.click();
    // The relic, and the gun the win dropped, both go to survivors holding the pistol (the
    // drop is rolled from the clock and may be the stronger, so either can come first).
    const status = scrim.querySelector('.rv-status')!.textContent!;
    expect(status).toMatch(/^Equipped: .+ → .+ · .+ → .+$/);
    expect(status).toContain(' → Relic Carbine');
    close();
    const after = saved();
    // The relic left the stash for a survivor's hands.
    expect(after.armoury.some((w) => w.uid === 'h1')).toBe(false);
    expect(
      after.roster.some(
        (d) => typeof d.loadout.primary === 'object' && d.loadout.primary.uid === 'h1',
      ),
    ).toBe(true);
  });

  it('a survivor with no card on a win changes guns from the Roster (ID-134)', () => {
    const { root, saved, scrim, close } = wonWithPoints(150);
    expect(root.querySelector('.squad-card[data-defender="recruit-1"]')).toBeNull();
    const rosterButton = root.querySelector<HTMLButtonElement>('.roster-button')!;
    expect(rosterButton.hidden).toBe(false);
    rosterButton.click();
    expect(scrim.hidden).toBe(false);
    expect(scrim.querySelector('.rv-who-level')!.textContent).toMatch(/^Level 4 · /);
    scrim.querySelector<HTMLButtonElement>('.rv-best')!.click();
    close();
    expect(
      saved().roster.some(
        (d) => typeof d.loadout.primary === 'object' && d.loadout.primary.uid === 'h1',
      ),
    ).toBe(true);
  });

  it('Best gun for everyone beside the result screen’s Squad heading: equipped, saved, said', () => {
    const { root, saved } = wonWithPoints();
    const best = root.querySelector<HTMLButtonElement>('.debrief-squad-head .debrief-best-guns')!;
    // The G key hint (ID-321) rides on the button without joining its name.
    expect(best.getAttribute('aria-keyshortcuts')).toBe('G');
    expect(best.title).toBe(`${BEST_GUNS} (G)`);
    // The phone shell's icon (ID-288) with the words in their own span, the button's name.
    expect(best.querySelector('svg.rail-icon')).not.toBeNull();
    expect(best.querySelector('.debrief-action-label')!.textContent).toBe(BEST_GUNS);
    best.click();
    const toast = () => root.querySelector('.hud-toast')!.textContent!;
    expect(toast()).toMatch(/^Equipped: .+ → .+$/);
    expect(toast()).toContain(' → Relic Carbine');
    expect(saved().armoury.some((w) => w.uid === 'h1')).toBe(false);
    expect(
      saved().roster.some(
        (d) => typeof d.loadout.primary === 'object' && d.loadout.primary.uid === 'h1',
      ),
    ).toBe(true);
    // The card has no gun picker: guns change in the Roster (ID-196).
    expect(root.querySelector('.squad-card select')).toBeNull();
    root.querySelector<HTMLButtonElement>('.debrief-best-guns')!.click();
    expect(toast()).toBe(BEST_GUNS_NONE);
  });

  it('Best gun for everyone reaches a survivor with no card on the win (ID-134)', () => {
    const { root, saved } = wonWithPoints(150);
    expect(root.querySelector('.squad-card[data-defender="recruit-1"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('.debrief-squad-head .debrief-best-guns')!.click();
    expect(saved().armoury.some((w) => w.uid === 'h1')).toBe(false);
  });

  it('an id the page was edited to (unknown, __proto__) opens the first survivor, nothing else', () => {
    const { card, scrim, open, close } = wonWithPoints();
    const name = card().querySelector<HTMLButtonElement>('.squad-card-open')!;
    for (const id of ['nobody', '__proto__', 'constructor']) {
      name.dataset.openSurvivor = id;
      open();
      expect(scrim.hidden).toBe(false);
      expect(scrim.querySelectorAll('.rv-tab')).toHaveLength(3);
      close();
    }
  });

  it('on the phone shell a name opens the gun picker, elsewhere the card (ID-274)', () => {
    const slot = (scrim: HTMLElement) => scrim.querySelector('.rv-slot');
    const { scrim, open, close } = wonWithPoints();
    open();
    expect(slot(scrim)!.getAttribute('aria-expanded')).toBe('false');
    close();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === SHORT_TOUCH,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      open();
      expect(scrim.hidden).toBe(false);
      expect(slot(scrim)!.getAttribute('aria-expanded')).toBe('true');
      close();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Best gun with Auto on (app.ts, ID-154)', () => {
  it('re-picks the squad on every press, even when no gun changes', () => {
    const g = newGame('horde');
    // A squad picked by hand: a veteran left on the bench, Auto on. Loading never re-picks.
    const camp: GameState = {
      ...g,
      hordeNumber: 4,
      roster: [1, 2, 3, 4, 5, 6].map((n) => recruit(n)),
      reserve: [{ ...recruit(7), xp: 30000 }],
      camp: { ...g.camp, recruits: 7 },
      autoSquad: true,
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    const { root, saved } = boot();
    step(0);
    expect(saved().reserve.map((d) => d.id)).toEqual(['recruit-7']);
    root.querySelector<HTMLButtonElement>('.roster-button')!.click();
    const scrim = document.querySelector<HTMLElement>('.camp-scrim')!;
    scrim.querySelector<HTMLButtonElement>('[data-key="best"]')!.click();
    // No stash, so no gun moved; Auto still brought the veteran in.
    expect(scrim.querySelector('.rv-status')!.textContent).toBe(
      'Everyone already holds the best gun they can get.',
    );
    expect(saved().roster.map((d) => d.id)).toContain('recruit-7');
  });

  it('the start screen’s Best gun re-picks the squad too; the keyboard stays on the button', () => {
    const g = newGame('horde');
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const camp: GameState = {
      ...g,
      hordeNumber: 4,
      roster: [1, 2, 3, 4, 5, 6].map((n) => recruit(n)),
      reserve: [{ ...recruit(7), xp: 30000 }],
      camp: { ...g.camp, recruits: 7 },
      armoury: [relic],
      autoSquad: true,
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    const { root, saved } = boot();
    step(0);
    const best = () => root.querySelector<HTMLButtonElement>('.debrief-best-guns')!;
    const toast = () => root.querySelector('.hud-toast')!.textContent!;
    best().focus();
    best().click();
    expect(toast()).toMatch(/^Equipped: .+ → Relic Carbine$/);
    expect(saved().armoury).toEqual([]);
    expect(saved().roster.map((d) => d.id)).toContain('recruit-7');
    // The relic is in the squad's hands, not left with someone Auto benched.
    const holder = saved().roster.find(
      (d) => typeof d.loadout.primary === 'object' && d.loadout.primary.uid === 'h1',
    );
    expect(holder).toBeDefined();
    expect(toast()).toBe(`Equipped: ${holder!.name} → Relic Carbine`);
    // The start screen was drawn afresh with the new squad and guns.
    expect(root.querySelector('.squad-card[data-defender="recruit-7"]')).not.toBeNull();
    expect(document.activeElement).toBe(best());
    best().click();
    expect(toast()).toBe(BEST_GUNS_NONE);
  });
});
