// @vitest-environment jsdom
// ID-317: Upgrade squad (Bulk Upgrade) through the real wiring (app.ts, horde-only). Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gunStep, type OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { joiners } from '../core/hordeonly.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { answerConfirm, confirmPanel, confirmQuestion, flush, skipIntro } from './testing.ts';
import { UPGRADE_WAIT } from './invview.ts';
import { planUpgradeSquad } from '../core/bulkupgrade.ts';
import { ASK_CHANGED } from './confirm.ts';
import { drawScene } from './render.ts';
import type { Art } from './sprites.ts';

vi.mock('../core/horde.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/horde.ts')>();
  return { ...real, tick: vi.fn(real.tick) };
});
vi.mock('../core/bulkupgrade.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/bulkupgrade.ts')>();
  return { ...real, planUpgradeSquad: vi.fn(real.planUpgradeSquad) };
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

describe('Upgrade squad through the app (ID-317)', () => {
  /** A gun the save accepts (a Common has no affixes). */
  const gunOf = (uid: string, level: number, step = 0): OwnedWeapon => ({
    uid,
    base: 'smg',
    rarity: 'common',
    affixes: [],
    level,
    ...(step ? { step } : {}),
  });

  /** Normal 20, one survivor a gun in `levels` (Lv 3, Lv 5 by default), `scrap` Scrap; Bulk Upgrade researched unless `tech` says. */
  function upCamp(levels: number[], scrap: number, tech: GameState['tech'] = ['bulk-upgrade']) {
    const g = newGame('horde');
    const roster = levels.map((lv, i) => {
      const who = recruit(i + 1);
      return { ...who, loadout: { ...who.loadout, primary: gunOf(`h${i + 1}`, lv) } };
    });
    const camp: GameState = {
      ...g,
      hordeNumber: 20,
      roster,
      camp: { ...g.camp, recruits: roster.length },
      stock: { ...g.stock, scrap },
      ...(tech ? { tech } : {}),
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    let seed = 1;
    while (joiners(camp, seed, true).length > 0) seed++;
    vi.spyOn(Date, 'now').mockReturnValue(seed);
    const booted = boot();
    step(0);
    let t = 0;
    const frame = () => step((t += 16));
    const open = () => booted.root.querySelector<HTMLButtonElement>('.inv-button')!.click();
    const scrim = () => document.querySelector<HTMLElement>('.camp-scrim')!;
    const up = () => scrim().querySelector<HTMLButtonElement>('.inv-upgrade-squad');
    const status = () => scrim().querySelector('.inv-status')!.textContent;
    const steps = () => booted.saved().roster.map((d) => gunStep(d.loadout.primary as OwnedWeapon));
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
    };
    return { ...booted, frame, open, scrim, up, status, steps, fight };
  }

  it('is not drawn until Bulk Upgrade is researched', () => {
    const m = upCamp([3, 5], 500, []);
    m.open();
    expect(m.up()).toBeNull();
    expect(m.scrim().querySelector('.inv-squad-head, .menu-heading')).not.toBeNull();
  });

  it('sits in the squad heading once researched', () => {
    const m = upCamp([3, 5], 500);
    m.open();
    const head = m.scrim().querySelector('.inv-squad-head')!;
    expect(head.contains(m.up())).toBe(true);
    expect(m.up()!.textContent).toBe('Upgrade squad');
    expect(m.up()!.disabled).toBe(false);
  });

  it('asks the count and the price; Keep changes nothing, Upgrade saves each step and says so', async () => {
    const m = upCamp([3, 5], 500);
    m.open();
    m.up()!.click();
    await flush();
    expect(confirmQuestion()).toBe('Upgrade 2 squad guns by +1 for 80 Scrap? You have 500.');
    expect([...confirmPanel()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Upgrade',
      'Keep',
    ]);
    await answerConfirm(false);
    expect(m.steps()).toEqual([0, 0]);
    expect(m.saved().stock.scrap).toBe(500);
    m.up()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.steps()).toEqual([1, 1]);
    expect(m.saved().stock.scrap).toBe(420);
    expect(m.status()).toBe('Upgraded 2 squad guns · 80 Scrap spent, 420 left.');
  });

  it('short of Scrap upgrades the cheapest and says what does not fit', async () => {
    const m = upCamp([12, 3, 7], 100);
    m.open();
    m.up()!.click();
    await flush();
    expect(confirmQuestion()).toBe(
      'Upgrade 2 of 3 squad guns by +1 for 100 Scrap? You have 100. The cheapest go first; 1 doesn’t fit.',
    );
    await answerConfirm(true);
    expect(m.steps()).toEqual([0, 1, 1]);
    expect(m.saved().stock.scrap).toBe(0);
  });

  it('plans again after the answer: a plan that changed commits nothing', async () => {
    const real = (
      await vi.importActual<typeof import('../core/bulkupgrade.ts')>('../core/bulkupgrade.ts')
    ).planUpgradeSquad;
    const m = upCamp([3, 5], 500);
    m.open();
    // The second plan (after the answer) is for a squad of one.
    vi.mocked(planUpgradeSquad)
      .mockImplementationOnce(real)
      .mockImplementationOnce((game) => real({ ...game, roster: game.roster.slice(1) }));
    m.up()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.steps()).toEqual([0, 0]);
    expect(m.saved().stock.scrap).toBe(500);
    expect(m.status()).toBe(ASK_CHANGED);
  });

  it('Scrap that moved between the ask and the answer commits nothing', async () => {
    const real = (
      await vi.importActual<typeof import('../core/bulkupgrade.ts')>('../core/bulkupgrade.ts')
    ).planUpgradeSquad;
    const m = upCamp([3, 5], 500);
    m.open();
    // The second plan (after the answer) sees 40 Scrap: it would raise one gun, not two.
    vi.mocked(planUpgradeSquad)
      .mockImplementationOnce(real)
      .mockImplementationOnce((game) => real({ ...game, stock: { ...game.stock, scrap: 40 } }));
    m.up()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.steps()).toEqual([0, 0]);
    expect(m.saved().stock.scrap).toBe(500);
    expect(m.status()).toBe(ASK_CHANGED);
  });

  it('plans again after the answer: other guns at the same prices are a changed plan too', async () => {
    const real = (
      await vi.importActual<typeof import('../core/bulkupgrade.ts')>('../core/bulkupgrade.ts')
    ).planUpgradeSquad;
    const m = upCamp([3, 5], 500);
    m.open();
    vi.mocked(planUpgradeSquad)
      .mockImplementationOnce(real)
      .mockImplementationOnce((game) =>
        real({
          ...game,
          roster: game.roster.map((d, i) => ({
            ...d,
            loadout: {
              ...d.loadout,
              primary: { ...(d.loadout.primary as OwnedWeapon), uid: `z${i}` },
            },
          })),
        }),
      );
    m.up()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.steps()).toEqual([0, 0]);
    expect(m.status()).toBe(ASK_CHANGED);
  });

  it('a fight that starts behind the confirm: answering Upgrade commits nothing and says the wait note', async () => {
    const m = upCamp([3, 5], 500);
    m.open();
    m.up()!.click();
    await flush();
    expect(confirmQuestion()).toMatch(/^Upgrade 2 squad guns/);
    m.fight();
    await answerConfirm(true);
    expect(m.steps()).toEqual([0, 0]);
    expect(m.status()).toBe(UPGRADE_WAIT);
  });

  it("is greyed with the planner's words, and a click does nothing", async () => {
    const m = upCamp([12], 100);
    m.open();
    expect(m.up()!.disabled).toBe(true);
    expect(m.up()!.title).toBe('Scrap short: the cheapest step is 120');
    expect(m.up()!.getAttribute('aria-label')).toBe(
      'Upgrade squad: Scrap short: the cheapest step is 120',
    );
    m.up()!.click();
    await flush();
    expect(confirmPanel()).toBeNull();
  });

  it('in a fight it is greyed with its own wait note; the result screen counts as between hordes', async () => {
    const m = upCamp([3, 5], 500);
    m.fight();
    m.open();
    expect(m.up()!.disabled).toBe(true);
    expect(m.up()!.title).toBe(UPGRADE_WAIT);
    m.up()!.click();
    await flush();
    expect(confirmPanel()).toBeNull();
    expect(m.steps()).toEqual([0, 0]);
  });

  it('after a win, on the result screen, it upgrades', async () => {
    const m = upCamp([3, 5], 500);
    m.fight();
    endNextTick('won');
    m.frame();
    m.open();
    expect(m.up()!.disabled).toBe(false);
    m.up()!.click();
    await flush();
    expect(confirmQuestion()).toMatch(
      /^Upgrade \d+ squad guns? by \+1 for [\d,]+ Scrap\? You have [\d,]+\./,
    );
    await answerConfirm(true);
    expect(m.steps().every((s) => s === 1)).toBe(true);
    expect(m.status()).toMatch(/^Upgraded \d+ squad guns? · [\d,]+ Scrap spent, [\d,]+ left\.$/);
  });
});
