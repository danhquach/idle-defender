// @vitest-environment jsdom
// ID-334: Card Block through the real wiring (app.ts, horde-only): the Logistics node's picker blocks and
// unblocks upgrade cards, saved at once and kept over a reload; refused in a fight with the reason on the
// status line, allowed on a result screen and counted from the next horde. Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { BLOCK_FIGHT_NOTE } from './cardblockpicker.ts';
import { answerConfirm, confirmPanel, skipIntro } from './testing.ts';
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

describe('Card Block through the app (ID-334)', () => {
  /** Normal 5, four survivors; the node researched unless `tech` says, `blocks` already blocked. */
  function cbCamp(
    tech: GameState['tech'] = ['card-block', 'card-block-1', 'card-block-2'],
    blocks: GameState['cardBlock'] = [],
    /** Rewrites the saved JSON before it loads (a v32 save, say). */
    poke: (save: { v: number; game: { tech?: unknown } }) => void = () => {},
  ) {
    const g = newGame('horde');
    const roster = [1, 2, 3, 4].map((no) => recruit(no));
    const camp: GameState = {
      ...g,
      hordeNumber: 5,
      roster,
      camp: { ...g.camp, recruits: roster.length },
      ...(tech ? { tech } : {}),
      ...(blocks && blocks.length > 0 ? { cardBlock: blocks } : {}),
    };
    const json = JSON.parse(encodeSave(camp, NOW));
    poke(json);
    localStorage.setItem(SAVE_KEY, JSON.stringify(json));
    vi.spyOn(Date, 'now').mockReturnValue(1);
    const booted = boot();
    step(0);
    let t = 0;
    const frame = () => step((t += 16));
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
      frame();
    };
    /** Opens Research on Logistics with Card Block selected. */
    const openNode = (id = 'card-block') => {
      booted.root.querySelector<HTMLButtonElement>('.research-button')!.click();
      document.querySelector<HTMLButtonElement>('#camp-tab-logistics')!.click();
      document.querySelector<HTMLButtonElement>(`.research-node[data-id="${id}"]`)!.click();
    };
    const closeWindow = () => {
      for (const b of document.querySelectorAll<HTMLButtonElement>('.camp-close')) b.click();
    };
    const choose = () => document.querySelector<HTMLButtonElement>('.research-choose');
    const chip = (card: string) =>
      document.querySelector<HTMLButtonElement>(`.research-block-chip[data-card="${card}"]`)!;
    /** The status line of the tab on show (each tab has its own in the window's foot). */
    const status = () =>
      [...document.querySelectorAll('.research-status')].map((e) => e.textContent).join('');
    return { ...booted, frame, fight, openNode, closeWindow, choose, chip, status };
  }
  /** The card pool of the fight the last tick ran on. */
  const poolNow = () => vi.mocked(tick).mock.calls.at(-1)![0].cardPool!;

  it('is not drawn until Card Block is researched: no Choose cards button on the node', () => {
    const m = cbCamp([]);
    m.openNode();
    expect(m.choose()).toBeNull();
    expect(document.querySelector('.research-block')).toBeNull();
  });

  it('the node reads "0/6 blocked" once researched and opens the picker with every card of the pool', () => {
    const m = cbCamp();
    m.openNode();
    expect(
      document.querySelector('.research-node[data-id="card-block"] .research-node-face')!
        .textContent,
    ).toBe('0/6 blocked');
    expect(document.querySelector('#camp-panel-logistics .research-meta')!.textContent).toBe(
      'Tier 3 · Block',
    );
    m.choose()!.click();
    expect(document.querySelector('.research-block-head')!.textContent).toBe('Blocked cards · 0/6');
    expect(document.querySelectorAll('.research-block-chip').length).toBeGreaterThan(20);
    expect(
      document.querySelector<HTMLElement>('#camp-panel-logistics .research-detail')!.hidden,
    ).toBe(true);
  });

  it('a tap blocks at once and is saved, a second tap undoes it; Done goes back to the chart', () => {
    const m = cbCamp();
    m.openNode();
    m.choose()!.click();
    m.chip('ricochet').click();
    expect(m.saved().cardBlock).toEqual(['ricochet']);
    expect(m.chip('ricochet').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.research-block-head')!.textContent).toBe('Blocked cards · 1/6');
    m.chip('ricochet').click();
    expect('cardBlock' in m.saved()).toBe(false);
    expect(m.chip('ricochet').getAttribute('aria-pressed')).toBe('false');
    m.chip('ricochet').click();
    document.querySelector<HTMLButtonElement>('.research-block-done')!.click();
    expect(document.querySelector<HTMLElement>('.research-block-pane')!.hidden).toBe(true);
    expect(
      document.querySelector('.research-node[data-id="card-block"] .research-node-face')!
        .textContent,
    ).toBe('1/6 blocked');
  });

  it('a reload keeps the list, and the next fight leaves the blocked card out of its pool', () => {
    const m = cbCamp(undefined, ['ricochet', 'sharpshooter']);
    m.openNode();
    m.choose()!.click();
    expect(m.chip('ricochet').getAttribute('aria-pressed')).toBe('true');
    expect(m.chip('sharpshooter').getAttribute('aria-pressed')).toBe('true');
    document.querySelector<HTMLButtonElement>('.research-block-done')!.click();
    m.closeWindow();
    m.fight();
    expect(poolNow()).not.toContain('ricochet');
    expect(poolNow()).not.toContain('sharpshooter');
    expect(poolNow()).toContain('rapid-fire');
  });

  it('the seventh block is refused on the status line and the chip stays tappable', () => {
    const six = [
      'ricochet',
      'sharpshooter',
      'rapid-fire',
      'long-sight',
      'bulwark',
      'repair-crew',
    ] as const;
    const m = cbCamp(undefined, [...six]);
    m.openNode();
    m.choose()!.click();
    const other = [...document.querySelectorAll<HTMLButtonElement>('.research-block-chip')].find(
      (c) => c.getAttribute('aria-pressed') === 'false',
    )!;
    other.click();
    expect(m.status()).toBe('6 cards blocked. Unblock one first.');
    expect([...m.saved().cardBlock!].sort()).toEqual([...six].sort());
    expect(other.hasAttribute('aria-disabled')).toBe(false);
  });

  it('in a fight every chip is aria-disabled, the note replaces the rule line, and a tap saves nothing', () => {
    const m = cbCamp();
    m.fight();
    m.openNode();
    m.choose()!.click();
    expect(document.querySelector('.research-block-rules')!.textContent).toBe(BLOCK_FIGHT_NOTE);
    expect(m.chip('ricochet').getAttribute('aria-disabled')).toBe('true');
    m.chip('ricochet').click();
    expect('cardBlock' in m.saved()).toBe(false);
    expect(m.status()).toBe(BLOCK_FIGHT_NOTE);
  });

  it('on a result screen it is allowed and counts from the next horde, not the one just played', async () => {
    const m = cbCamp();
    m.fight();
    const fightPool = poolNow();
    expect(fightPool).toContain('ricochet');
    endNextTick('won');
    m.frame();
    m.openNode();
    m.choose()!.click();
    m.chip('ricochet').click();
    expect(m.saved().cardBlock).toEqual(['ricochet']);
    // The horde in hand keeps its own pool.
    expect(fightPool).toContain('ricochet');
    document.querySelector<HTMLButtonElement>('.research-block-done')!.click();
    m.closeWindow();
    m.button().click();
    // Someone may be asking to join the squad: going on without answering is the confirm's yes.
    if (confirmPanel()) await answerConfirm(true);
    m.frame();
    m.frame();
    m.frame();
    expect(vi.mocked(tick).mock.calls.at(-1)![0].outcome).toBe('fighting');
    expect(poolNow()).not.toContain('ricochet');
  });

  it('Card Block I allows 2 blocks: the heading reads n/2, a third is refused naming Card Block II (ID-345)', () => {
    const m = cbCamp(['card-block-1']);
    m.openNode('card-block-1');
    m.choose()!.click();
    expect(document.querySelector('.research-block-head')!.textContent).toBe('Blocked cards · 0/2');
    m.chip('ricochet').click();
    m.chip('sharpshooter').click();
    expect([...m.saved().cardBlock!].sort()).toEqual(['ricochet', 'sharpshooter']);
    m.chip('rapid-fire').click();
    expect(m.status()).toBe('2 cards blocked. Research Card Block II to block more.');
    expect([...m.saved().cardBlock!].sort()).toEqual(['ricochet', 'sharpshooter']);
    expect(document.querySelector('.research-block-head')!.textContent).toBe('Blocked cards · 2/2');
  });

  it('Card Block II allows 4, and its refusal names Card Block III (ID-345)', () => {
    const four = ['ricochet', 'sharpshooter', 'rapid-fire', 'long-sight'] as const;
    const m = cbCamp(['card-block-1', 'card-block-2'], [...four]);
    m.openNode('card-block-2');
    m.choose()!.click();
    expect(document.querySelector('.research-block-head')!.textContent).toBe('Blocked cards · 4/4');
    m.chip('bulwark').click();
    expect(m.status()).toBe('4 cards blocked. Research Card Block III to block more.');
    expect([...m.saved().cardBlock!].sort()).toEqual([...four].sort());
  });

  it('Choose cards is on every owned tier’s panel (ID-345)', () => {
    const m = cbCamp(['card-block', 'card-block-1', 'card-block-2']);
    for (const id of ['card-block-1', 'card-block-2', 'card-block']) {
      m.openNode(id);
      expect(m.choose(), id).not.toBeNull();
    }
  });

  it('a v32 save owning card-block loads with I, II and III and its 6 blocks, and is not charged again (ID-345)', () => {
    const six = [
      'ricochet',
      'sharpshooter',
      'rapid-fire',
      'long-sight',
      'bulwark',
      'repair-crew',
    ] as const;
    const m = cbCamp(undefined, [...six], (j) => {
      j.v = 32;
      j.game.tech = ['card-block'];
    });
    m.openNode('card-block');
    for (const id of ['card-block-1', 'card-block-2', 'card-block'])
      expect(
        document.querySelector<HTMLElement>(`.research-node[data-id="${id}"]`)!.dataset.state,
        id,
      ).toBe('done');
    expect(
      document.querySelector('.research-node[data-id="card-block"] .research-node-face')!
        .textContent,
    ).toBe('6/6 blocked');
    expect([...m.saved().cardBlock!].sort()).toEqual([...six].sort());
  });
});
