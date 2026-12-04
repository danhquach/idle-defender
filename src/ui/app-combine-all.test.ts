// @vitest-environment jsdom
// ID-316: Combine all (Auto Combine) through the real wiring (app.ts, horde-only). Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollWeapon, type OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { joiners } from '../core/hordeonly.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { answerConfirm, confirmPanel, confirmQuestion, flush, skipIntro } from './testing.ts';
import { COMBINE_WAIT } from './invview.ts';
import { planCombineAll } from '../core/combineall.ts';
import { ASK_CHANGED } from './confirm.ts';
import { drawScene } from './render.ts';
import type { Art } from './sprites.ts';

vi.mock('../core/horde.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/horde.ts')>();
  return { ...real, tick: vi.fn(real.tick) };
});
vi.mock('../core/combineall.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/combineall.ts')>();
  return { ...real, planCombineAll: vi.fn(real.planCombineAll) };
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

describe('Combine all through the app (ID-316)', () => {
  const HELD: OwnedWeapon = { uid: 'h1', base: 'smg', rarity: 'common', affixes: [], level: 3 };
  /** A gun the save accepts: its rarity's affixes rolled. */
  const gunOf = (uid: string, rarity: OwnedWeapon['rarity'] = 'common'): OwnedWeapon =>
    rollWeapon(createRng(7), uid, 'smg', rarity);
  const stashOf = (n: number, rarity: OwnedWeapon['rarity'] = 'common'): OwnedWeapon[] =>
    Array.from({ length: n }, (_, i) => gunOf(`h${i + 2}`, rarity));

  /** Normal 20 (a stash uid h<n> names a horde already won), one survivor holding Lv 3 `h1`, `stash` in the stash, 500 Scrap; Auto Combine researched unless `tech` says. */
  function comboCamp(stash: OwnedWeapon[], tech: GameState['tech'] = ['auto-combine']) {
    const g = newGame('horde');
    const who = recruit(1);
    const camp: GameState = {
      ...g,
      hordeNumber: 20,
      roster: [{ ...who, loadout: { ...who.loadout, primary: HELD } }],
      camp: { ...g.camp, recruits: 1 },
      armoury: stash,
      stock: { ...g.stock, scrap: 500 },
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
    const all = () => scrim().querySelector<HTMLButtonElement>('.inv-combine-all');
    const status = () => scrim().querySelector('.inv-status')!.textContent;
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
    };
    return { ...booted, frame, open, scrim, all, status, fight };
  }

  const NONE = 'Nothing to combine (sets of 3 at +0)';

  it('is not drawn until Auto Combine is researched', () => {
    const m = comboCamp(stashOf(9), []);
    m.open();
    expect(m.all()).toBeNull();
    expect(m.scrim().querySelector('.inv-buy')).not.toBeNull();
  });

  it('sits in the stash heading beside the buy button, once researched', () => {
    const m = comboCamp(stashOf(9));
    m.open();
    const head = m.scrim().querySelector('.inv-stash-head')!;
    expect(
      [...head.children].map((c) =>
        c.className.split(' ').find((n) => /^inv-(stash-heading|combine-all|buy)$/.test(n)),
      ),
    ).toEqual(['inv-stash-heading', 'inv-combine-all', 'inv-buy']);
    expect(m.all()!.textContent).toBe('Combine all');
    expect(m.all()!.disabled).toBe(false);
  });

  it('asks what the stash is left with; Keep changes nothing, Combine saves the cascade and says so', async () => {
    const m = comboCamp(stashOf(9));
    m.open();
    m.all()!.click();
    await flush();
    expect(confirmQuestion()).toBe(
      'Combine 9 guns into 1 (4 combines)? Makes: Lv 1 Prototype SMG. The 9 guns are gone for good.',
    );
    const buttons = [...confirmPanel()!.querySelectorAll('button')].map((b) => b.textContent);
    expect(buttons).toEqual(['Combine', 'Keep']);
    await answerConfirm(false);
    expect(m.saved().armoury).toHaveLength(9);
    m.all()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.saved().armoury.map((w) => w.rarity)).toEqual(['prototype']);
    expect(m.status()).toBe('Combined 9 guns into 1.');
    // Nothing is left to combine: the button is greyed with the words.
    expect(m.all()!.disabled).toBe(true);
    expect(m.all()!.title).toBe(NONE);
    // The held gun stayed in its hands.
    expect(m.saved().roster[0]!.loadout.primary).toMatchObject({ uid: 'h1' });
  });

  it('plans again after the answer: a plan that changed commits nothing', async () => {
    const real = (
      await vi.importActual<typeof import('../core/combineall.ts')>('../core/combineall.ts')
    ).planCombineAll;
    const m = comboCamp(stashOf(9));
    m.open();
    const g = m.saved();
    // The second plan (after the answer) is for a stash with 3 guns fewer.
    vi.mocked(planCombineAll)
      .mockImplementationOnce(real)
      .mockImplementationOnce((game) => real({ ...game, armoury: game.armoury.slice(3) }));
    m.all()!.click();
    await flush();
    await answerConfirm(true);
    expect(m.saved().armoury).toHaveLength(g.armoury.length);
    expect(m.status()).toBe(ASK_CHANGED);
  });

  it('a fight that starts behind the confirm: answering Combine commits nothing and says the wait note', async () => {
    const m = comboCamp(stashOf(9));
    m.open();
    m.all()!.click();
    await flush();
    expect(confirmQuestion()).toMatch(/^Combine 9 guns/);
    m.fight();
    await answerConfirm(true);
    expect(m.saved().armoury).toHaveLength(9);
    expect(m.status()).toBe(COMBINE_WAIT);
  });

  it('is greyed with nothing to combine, and a click does nothing', async () => {
    const m = comboCamp(stashOf(2));
    m.open();
    expect(m.all()!.disabled).toBe(true);
    expect(m.all()!.title).toBe(NONE);
    expect(m.all()!.getAttribute('aria-label')).toBe(`Combine all: ${NONE}`);
    m.all()!.click();
    await flush();
    expect(confirmPanel()).toBeNull();
  });

  it("in a fight it is greyed with Combine's own wait note; the result screen counts as between hordes", async () => {
    const m = comboCamp(stashOf(9));
    m.fight();
    m.open();
    expect(m.all()!.disabled).toBe(true);
    expect(m.all()!.title).toBe(COMBINE_WAIT);
    m.all()!.click();
    await flush();
    expect(confirmPanel()).toBeNull();
    expect(m.saved().armoury).toHaveLength(9);
  });

  it('after a win, on the result screen, it combines', async () => {
    const m = comboCamp(stashOf(9));
    m.fight();
    endNextTick('won');
    m.frame();
    m.open();
    expect(m.all()!.disabled).toBe(false);
    m.all()!.click();
    await flush();
    expect(confirmQuestion()).toMatch(/^Combine \d+ guns into \d+ \(\d+ combines?\)\? Makes: /);
    await answerConfirm(true);
    expect(m.saved().armoury.length).toBeLessThan(9 + 2);
    expect(m.status()).toMatch(/^Combined \d+ guns into \d+\.$/);
  });
});
