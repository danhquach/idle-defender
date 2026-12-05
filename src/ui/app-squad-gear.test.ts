// @vitest-environment jsdom
// Gear through the real wiring (app.ts, horde-only): Inventory, Combine, Upgrade, Craft and Salvage. Canvas and art are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STASH_CAP } from '../core/data.ts';
import { rollWeapon, statsOf, type OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { joiners } from '../core/hordeonly.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { squadPower } from '../core/squadpower.ts';
import { tick } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { decodeSave, encodeSave, SAVE_KEY } from '../storage/save.ts';
import { NOW } from '../storage/testing.ts';
import { start } from './app.ts';
import { answerConfirm, confirmPanel, confirmQuestion, flush, skipIntro } from './testing.ts';
import { BEST_GUNS, BEST_GUNS_NONE, blueprintLine } from './hudsquad.ts';
import { BLUEPRINT_GUNS, rollBlueprint } from '../core/craft.ts';
import { GUNS_WAIT } from './invview.ts';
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

describe('the Inventory in the game (app.ts, ID-079)', () => {
  function seeded() {
    const g = newGame('horde');
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const camp = {
      ...g,
      hordeNumber: 2,
      roster: [recruit(1)],
      camp: { ...g.camp, recruits: 1 },
      armoury: [relic],
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    const booted = boot();
    step(0);
    const invButton = booted.root.querySelector<HTMLButtonElement>('.inv-button')!;
    const invScrim = document.querySelector<HTMLElement>('.camp-scrim')!;
    const menuScrim = document.querySelector<HTMLElement>('.menu-scrim')!;
    return { ...booted, invButton, invScrim, menuScrim };
  }
  const press = (k: string) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  it('while open, Esc and the speed keys on the page reach neither the Menu nor the fight', () => {
    const { root, button, invButton, invScrim, menuScrim } = seeded();
    button().click();
    step(16);
    const pressed = () => root.querySelector('.hud-speed-button[aria-pressed="true"]')!.textContent;
    const before = pressed();
    invButton.click();
    press('Escape');
    expect(menuScrim.hidden).toBe(true);
    expect(invScrim.hidden).toBe(false);
    press('d');
    press(' ');
    expect(pressed()).toBe(before);
    expect(root.querySelector<HTMLElement>('.hud-speed .menu-chip')!.hidden).toBe(true);
  });

  it('follows the camp while open: a gun equipped moves from the stash to the squad', () => {
    const { invButton, invScrim } = seeded();
    invButton.click();
    const heading = () => invScrim.querySelector('.inv-stash-heading')!.textContent;
    // The first survivor's slot is named for the gun they hold.
    const squadGun = () =>
      invScrim
        .querySelector('[aria-label="Squad"] .inv-slot')!
        .getAttribute('aria-label')!
        .split(',')[0];
    expect(heading()).toBe(`Stash 1/${STASH_CAP}`);
    expect(squadGun()).toBe('Pistol');
    // Equip from the dialog itself: the squad's slot and the stash count follow it.
    invScrim.querySelector<HTMLButtonElement>('.inv-slot[data-key="stash:h1"]')!.click();
    invScrim.querySelector<HTMLButtonElement>('.inv-equip-on')!.click();
    expect(heading()).toBe(`Stash 0/${STASH_CAP}`);
    expect(squadGun()).toBe('Relic Carbine');
  });

  it('Best gun for everyone in the Inventory hands out the stash, saved; greyed in a fight', () => {
    const { button, invButton, invScrim, saved } = seeded();
    invButton.click();
    const best = invScrim.querySelector<HTMLButtonElement>('.inv-best')!;
    const status = () => invScrim.querySelector('.inv-status')!.textContent;
    // The button's name is its label; the G key hint (ID-321) is not part of it.
    expect(best.getAttribute('aria-label')).toBe(BEST_GUNS);
    expect(best.getAttribute('aria-keyshortcuts')).toBe('G');
    expect(best.disabled).toBe(false);
    best.click();
    expect(status()).toBe(`Equipped: ${recruit(1).name} → Relic Carbine`);
    expect(saved().armoury).toEqual([]);
    expect(saved().roster[0]!.loadout.primary).toMatchObject({ uid: 'h1' });
    best.click();
    expect(status()).toBe(BEST_GUNS_NONE);
    invScrim.querySelector<HTMLButtonElement>('.menu-close')!.click();
    button().click();
    step(16);
    invButton.click();
    expect(best.disabled).toBe(true);
    expect(best.title).toBe(GUNS_WAIT);
  });

  it('equips from the Inventory (ID-095): saved at once, and unequip puts it back', () => {
    const { invButton, invScrim, saved } = seeded();
    invButton.click();
    invScrim.querySelector<HTMLButtonElement>('.inv-slot[data-key="stash:h1"]')!.click();
    invScrim.querySelector<HTMLButtonElement>('.inv-equip-on')!.click();
    expect(saved().roster[0]!.loadout.primary).toMatchObject({ uid: 'h1' });
    expect(saved().armoury).toHaveLength(0);
    expect(invScrim.querySelector('.inv-status')!.textContent).toMatch(/now holds Relic Carbine$/);
    // And back: Unequip puts it in the stash.
    invScrim.querySelector<HTMLButtonElement>('.inv-unequip')!.click();
    expect(saved().roster[0]!.loadout.primary).toBe('pistol');
  });

  it('mid-fight the Inventory moves no guns and says when they change (ID-095)', () => {
    const { button, invButton, invScrim } = seeded();
    button().click();
    step(16);
    invButton.click();
    expect(invScrim.textContent).toContain(GUNS_WAIT);
    expect(invScrim.querySelectorAll('.inv-equip-on, .inv-unequip, [data-drag]')).toHaveLength(0);
  });
});

describe('Combine in the game (app.ts, ID-091)', () => {
  function seeded() {
    const g = newGame('horde');
    const rusty = (uid: string) => ({
      uid,
      base: 'smg' as const,
      rarity: 'rusty' as const,
      affixes: [],
    });
    const camp = {
      ...g,
      hordeNumber: 4,
      roster: [recruit(1)],
      camp: { ...g.camp, recruits: 1 },
      armoury: [rusty('h1'), rusty('h2'), rusty('h3')],
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    const booted = boot();
    step(0);
    const invButton = booted.root.querySelector<HTMLButtonElement>('.inv-button')!;
    const invScrim = document.querySelector<HTMLElement>('.camp-scrim')!;
    const combineButtons = () => invScrim.querySelectorAll('.inv-combine-button');
    const close = () => invScrim.querySelector<HTMLButtonElement>('.camp-done')!.click();
    return { ...booted, invButton, invScrim, combineButtons, close };
  }

  it('on the start screen combines and saves the new gun', () => {
    const { invButton, invScrim, saved } = seeded();
    invButton.click();
    invScrim.querySelector<HTMLButtonElement>('.inv-combine-button')!.click();
    invScrim.querySelector<HTMLButtonElement>('.inv-combine-yes')!.click();
    expect(saved().armoury.map((w) => [w.uid, w.rarity, w.base])).toEqual([
      ['h1', 'common', 'smg'],
    ]);
    expect(invScrim.querySelector('.inv-combine-result')!.textContent).toMatch(
      /^Made: Lv 1 Common SMG/,
    );
  });

  it('mid-fight shows no Combine button; on the result screen it is back', () => {
    const { button, invButton, invScrim, combineButtons, close, title } = seeded();
    button().click();
    step(16);
    invButton.click();
    expect(combineButtons()).toHaveLength(0);
    close();
    endNextTick('won');
    step(32);
    expect(title()).toMatch(/Normal 4/);
    invButton.click();
    // The win's drop may be the strongest gun, selected first: pick an SMG of the set.
    invScrim.querySelector<HTMLButtonElement>('.inv-slot[data-key="stash:h1"]')!.click();
    expect(combineButtons()).toHaveLength(1);
  });
});

describe('Upgrade through the app (ID-208)', () => {
  const HELD: OwnedWeapon = {
    uid: 'h1',
    base: 'smg',
    rarity: 'common',
    affixes: [],
    level: 3,
  };
  const STASHED: OwnedWeapon = { ...HELD, uid: 'h2', level: 2 };

  /** Normal 6, one survivor holding Lv 3 `h1`, Lv 2 `h2` in the stash, `scrap` Scrap. */
  function upgradeCamp(scrap: number, horde = 6) {
    const g = newGame('horde');
    const who = recruit(1);
    const camp: GameState = {
      ...g,
      hordeNumber: horde,
      roster: [{ ...who, loadout: { ...who.loadout, primary: HELD } }],
      camp: { ...g.camp, recruits: 1 },
      armoury: [STASHED],
      stock: { ...g.stock, scrap },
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
    const chip = () => document.querySelector('.scrap-chip')!.textContent;
    const pickGun = (key: string) =>
      scrim().querySelector<HTMLButtonElement>(`.inv-slot[data-key="${key}"]`)!.click();
    const upgrade = () => scrim().querySelector<HTMLButtonElement>('.inv-upgrade-button')!;
    const status = () => scrim().querySelector('.inv-status')!.textContent;
    return { ...booted, frame, open, scrim, chip, pickGun, upgrade, status, camp };
  }

  it('between hordes: a held gun is upgraded, saved, and the Scrap chip and status follow', () => {
    const m = upgradeCamp(500);
    expect(m.chip()).toBe('Scrap 500');
    m.open();
    m.pickGun(`squad:${recruit(1).id}`);
    expect(m.upgrade().textContent).toBe('Upgrade +1 · 30\u00a0Scrap');
    m.upgrade().click();
    expect(m.saved().stock.scrap).toBe(470);
    expect(m.saved().roster[0]!.loadout.primary).toMatchObject({ uid: 'h1', step: 1 });
    expect(m.chip()).toBe('Scrap 470');
    expect(m.status()).toBe('Upgraded Lv 3 Common SMG +1 · 30 Scrap spent, 470 left.');
  });

  it('between hordes: a stash gun is upgraded too', () => {
    const m = upgradeCamp(500);
    m.open();
    m.pickGun('stash:h2');
    m.upgrade().click();
    expect(m.saved().armoury[0]).toMatchObject({ uid: 'h2', step: 1 });
    expect(m.saved().stock.scrap).toBe(480);
  });

  it('in a fight: the live defender fights with the upgraded gun, and the power chip follows', () => {
    const m = upgradeCamp(500);
    m.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
    m.frame();
    m.frame();
    const label = () => m.root.querySelector('.hud-power-label')!.textContent;
    const before = label();
    m.open();
    m.pickGun(`squad:${recruit(1).id}`);
    m.upgrade().click();
    expect(label()).not.toBe(before);
    const power = squadPower({
      roster: [
        {
          ...m.camp.roster[0]!,
          loadout: { ...m.camp.roster[0]!.loadout, primary: { ...HELD, step: 1 } },
        },
      ],
    });
    expect(label()).toContain(`Power ${power.toLocaleString('en-US')}`);
    expect(m.saved().stock.scrap).toBe(470);
    expect(m.chip()).toBe('Scrap 470');
    // Closed again, the fight resumes with the new gun in the defender's hands.
    document.querySelector<HTMLButtonElement>('.camp-done')!.click();
    vi.mocked(tick).mockClear();
    m.frame();
    m.frame();
    const live = vi.mocked(tick).mock.calls.at(-1)![0];
    expect(live.defenders[0]!.loadout.primary).toMatchObject({ uid: 'h1', step: 1 });
    // The upgraded gun hits harder than the one it was.
    expect(statsOf(live.defenders[0]!.loadout.primary).damage).toBeCloseTo(
      statsOf(HELD).damage * 1.04,
      9,
    );
  });

  it('on the result screen: the Scrap it shows follows an upgrade', () => {
    const m = upgradeCamp(500);
    m.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
    m.frame();
    m.frame();
    endNextTick('won');
    m.frame();
    // The balance after the win is in the chip's tooltip and the details' line.
    const text = () =>
      [...m.result().querySelectorAll<HTMLElement>('[title]')].map((e) => e.title).join(' | ');
    // 16 + 8 × 6 = 64 Scrap for the win: 564 now.
    expect(text()).toContain('now 564');
    expect(m.chip()).toBe('Scrap 564');
    m.open();
    m.pickGun('stash:h2');
    m.upgrade().click();
    expect(m.chip()).toBe('Scrap 544');
    expect(text()).toContain('now 544');
    expect(text()).not.toContain('now 564');
    // The start button and picker still stand.
    expect(m.button().textContent).toMatch(/^Start Normal 7/);
  });

  /** A won result screen over the upgrade camp, the Weapons tab not yet open. */
  function won(scrap = 500, horde = 6) {
    const m = upgradeCamp(scrap, horde);
    m.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
    m.frame();
    m.frame();
    endNextTick('won');
    m.frame();
    const picked = () =>
      [...m.result().querySelectorAll<HTMLButtonElement>('.hud-skill-option')]
        .filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.dataset.skill);
    const upgradeStash = () => {
      m.open();
      m.pickGun('stash:h2');
      m.upgrade().click();
      document.querySelector<HTMLButtonElement>('.camp-done')!.click();
    };
    return { ...m, picked, upgradeStash };
  }

  it('on the result screen: a skill toggled there is still shown as picked after an upgrade', () => {
    const m = won();
    expect(m.picked()).toEqual(['airstrike']);
    m.result()
      .querySelector<HTMLButtonElement>('.hud-skill-option[data-skill="airstrike"]')!
      .click();
    expect(m.saved().skillPick).toEqual([]);
    expect(m.picked()).toEqual([]);
    m.upgradeStash();
    // The screen was not rebuilt from the camp before the win: the pick is the saved one.
    expect(m.picked()).toEqual([]);
    expect(m.saved().skillPick).toEqual([]);
    m.result()
      .querySelector<HTMLButtonElement>('.hud-skill-option[data-skill="airstrike"]')!
      .click();
    m.upgradeStash();
    expect(m.picked()).toEqual(['airstrike']);
    expect(m.saved().skillPick).toEqual(['airstrike']);
  });

  it('on the result screen: open details stay open through an upgrade, and so does the scroll', () => {
    // A boss horde's first clear has a note, so the screen has its details.
    const m = won(500, 10);
    const toggle = () => m.result().querySelector<HTMLElement>('[data-details-toggle]')!;
    toggle().click();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(m.result().dataset.details).toBeDefined();
    m.upgradeStash();
    expect(m.result().dataset.details).toBeDefined();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const body = m.result().querySelector<HTMLElement>('.hud-result-scroll')!;
    body.scrollTop = 40;
    m.upgradeStash();
    expect(m.result().dataset.details).toBeDefined();
    expect(body.scrollTop).toBe(40);
  });

  it('on the result screen: a slot purchase refreshes the Scrap figure too', async () => {
    const m = won(2000);
    expect(
      [...m.result().querySelectorAll<HTMLElement>('[title]')].some((e) =>
        e.title.includes('now 2,064'),
      ),
    ).toBe(true);
    m.open();
    m.scrim().querySelector<HTMLButtonElement>('.inv-buy')!.click();
    await answerConfirm(true);
    expect(m.chip()).toBe('Scrap 1,914');
    const titles = [...m.result().querySelectorAll<HTMLElement>('[title]')].map((e) => e.title);
    expect(titles.some((t) => t.includes('now 1,914'))).toBe(true);
    expect(titles.some((t) => t.includes('now 2,064'))).toBe(false);
  });
});

describe('Craft through the app (ID-209)', () => {
  const GUN = BLUEPRINT_GUNS[0]!;

  /** Normal 6, one survivor, `scrap` Scrap and (optionally) a blueprint of `GUN`. */
  function craftCamp(scrap: number, bp = 1, seedWith: 'drop' | 'none' = 'none') {
    const g = newGame('horde');
    const camp: GameState = {
      ...g,
      hordeNumber: 6,
      roster: [recruit(1)],
      camp: { ...g.camp, recruits: 1 },
      stock: { ...g.stock, scrap },
      ...(bp > 0 ? { craft: { blueprints: { [GUN]: bp }, made: 0 } } : {}),
    };
    localStorage.setItem(SAVE_KEY, encodeSave(camp, NOW));
    let seed = 1;
    while (
      joiners(camp, seed, true).length > 0 ||
      (rollBlueprint(seed) !== null) !== (seedWith === 'drop')
    )
      seed++;
    vi.spyOn(Date, 'now').mockReturnValue(seed);
    const booted = boot();
    step(0);
    let t = 0;
    const frame = () => step((t += 16));
    const open = () => booted.root.querySelector<HTMLButtonElement>('.inv-button')!.click();
    const scrim = () => document.querySelector<HTMLElement>('.camp-scrim')!;
    const tabs = () => [...scrim().querySelectorAll('.camp-tab')].map((x) => x.textContent);
    const craftTab = () => scrim().querySelector<HTMLButtonElement>('#camp-tab-craft')!;
    const go = () => scrim().querySelector<HTMLButtonElement>('.craft-go')!;
    const chip = () => document.querySelector('.scrap-chip')!.textContent;
    const fight = () => {
      booted.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      frame();
      frame();
    };
    return { ...booted, frame, open, scrim, tabs, craftTab, go, chip, fight, seed };
  }

  it('has the Craft tab after Weapons (and the Roster before them)', () => {
    const m = craftCamp(100);
    m.open();
    expect(m.tabs()).toEqual(['Roster', 'Weapons', 'Craft · 1', 'World map']);
  });

  it('opens the World map from the globe in the top bar, not the start screen', () => {
    const m = craftCamp(100);
    const globe = m.root.querySelector<HTMLButtonElement>('.map-button')!;
    expect(globe.getAttribute('aria-label')).toBe('World map');
    expect(globe.querySelector('svg.map-globe')).not.toBeNull();
    expect(m.root.querySelector('[data-open-map]')).toBeNull();
    globe.focus();
    globe.click();
    expect(m.scrim().hidden).toBe(false);
    expect(m.scrim().querySelector('#camp-tab-map')!.getAttribute('aria-selected')).toBe('true');
    m.scrim().querySelector<HTMLButtonElement>('.camp-close')!.click();
    expect(m.scrim().hidden).toBe(true);
    expect(document.activeElement).toBe(globe);
    // Tab walks the top bar left to right, as it shows.
    const bar = [
      ...m.root.querySelectorAll(
        ':scope > .map-button, :scope > .roster-button, :scope > .inv-button, :scope > .menu-button',
      ),
    ];
    expect(bar.map((b) => b.className)).toEqual([
      'map-button',
      'roster-button',
      'inv-button',
      'menu-button',
    ]);
  });

  it('crafts between hordes: saved, in the stash, Scrap spent, the chip follows', () => {
    const m = craftCamp(500);
    m.open();
    m.craftTab().click();
    expect(m.go().textContent).toBe('Craft · 20 Scrap');
    m.go().click();
    expect(m.saved().stock.scrap).toBe(480);
    expect(m.saved().armoury).toHaveLength(1);
    expect(m.saved().armoury[0]).toMatchObject({ uid: 'f1', base: GUN, level: 5 });
    expect(m.saved().craft).toEqual({ blueprints: {}, made: 1 });
    expect(m.chip()).toBe('Scrap 480');
    expect(m.scrim().querySelector('.craft-result-line')!.textContent).toMatch(/^Crafted: Lv 5 /);
  });

  it('salvages a blueprint for 5 Scrap after the confirm, saved', async () => {
    const m = craftCamp(500, 2);
    m.open();
    m.craftTab().click();
    m.scrim().querySelector<HTMLButtonElement>('.craft-salvage')!.click();
    expect(confirmQuestion()).toMatch(/^Salvage 1 .+ blueprint for 5 Scrap\?$/);
    await answerConfirm(true);
    expect(m.saved().stock.scrap).toBe(505);
    expect(m.saved().craft!.blueprints[GUN]).toBe(1);
    expect(m.chip()).toBe('Scrap 505');
  });

  it('on the result screen a craft refreshes the drop tile’s stash count in place', () => {
    const m = craftCamp(500, 1);
    m.fight();
    endNextTick('won');
    m.frame();
    const chip = m.result().querySelector<HTMLButtonElement>('.gun-chip')!;
    chip.click();
    const before = m.result().querySelector('.tile-stash')!.textContent!;
    const n = Number(/^Stash (\d+)/.exec(before)![1]);
    m.open();
    m.craftTab().click();
    m.go().click();
    expect(m.result().querySelector('.tile-stash')!.textContent).toBe(
      before.replace(/^Stash \d+/, `Stash ${n + 1}`),
    );
  });

  it('in a fight the Craft button is greyed and nothing is made', () => {
    const m = craftCamp(500);
    m.fight();
    m.open();
    m.craftTab().click();
    expect(m.go().disabled).toBe(true);
    m.go().click();
    expect(m.saved().armoury).toHaveLength(0);
    expect(m.saved().craft!.blueprints[GUN]).toBe(1);
  });

  it('a won horde that drops a blueprint saves it and the result panel shows it with the loot', () => {
    const m = craftCamp(0, 0, 'drop');
    const base = rollBlueprint(m.seed)!;
    m.fight();
    endNextTick('won');
    m.frame();
    expect(m.saved().craft).toEqual({ blueprints: { [base]: 1 }, made: 0 });
    expect(m.result().querySelector('.gun-blueprint')!.textContent).toBe(blueprintLine(base));
  });

  it('a won horde with no blueprint drop leaves the save with no craft', () => {
    const m = craftCamp(0, 0, 'none');
    m.fight();
    endNextTick('won');
    m.frame();
    expect(m.saved().craft).toBeUndefined();
    expect(m.result().querySelector('.gun-blueprint')).toBeNull();
  });

  it('crafts on the result screen too, after a win', () => {
    const m = craftCamp(500, 1);
    m.fight();
    endNextTick('won');
    m.frame();
    m.open();
    m.craftTab().click();
    expect(m.go().disabled).toBe(false);
    m.go().click();
    expect(m.saved().armoury.some((w) => w.uid === 'f1')).toBe(true);
  });
});

describe('Salvage through the app (ID-207)', () => {
  const HELD: OwnedWeapon = { uid: 'h1', base: 'smg', rarity: 'common', affixes: [], level: 3 };
  /** A gun the save accepts: its rarity's affixes rolled, the level and step as given. */
  const gunOf = (
    uid: string,
    extra: { rarity?: OwnedWeapon['rarity']; level?: number; step?: number } = {},
  ): OwnedWeapon => {
    const { step, ...rest } = extra;
    const w = rollWeapon(createRng(7), uid, 'smg', rest.rarity ?? 'common', rest.level);
    return step ? { ...w, step } : w;
  };

  /** Normal 6, one survivor holding Lv 3 `h1`, `stash` in the stash, 500 Scrap. */
  function salvageCamp(stash: OwnedWeapon[]) {
    const g = newGame('horde');
    const who = recruit(1);
    const camp: GameState = {
      ...g,
      hordeNumber: 6,
      roster: [{ ...who, loadout: { ...who.loadout, primary: HELD } }],
      camp: { ...g.camp, recruits: 1 },
      armoury: stash,
      stock: { ...g.stock, scrap: 500 },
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
    const chip = () => document.querySelector('.scrap-chip')!.textContent;
    const pickGun = (key: string) =>
      scrim().querySelector<HTMLButtonElement>(`.inv-slot[data-key="${key}"]`)!.click();
    const salvage = () => scrim().querySelector<HTMLButtonElement>('.inv-salvage-button')!;
    const status = () => scrim().querySelector('.inv-status')!.textContent;
    return { ...booted, frame, open, scrim, chip, pickGun, salvage, status };
  }

  it('between hordes: a lower rarity goes in one tap; saved, chip and status follow', async () => {
    const m = salvageCamp([gunOf('h2', { rarity: 'military', level: 2, step: 2 }), gunOf('h3')]);
    m.open();
    m.pickGun('stash:h2');
    expect(m.salvage().textContent).toBe('Salvage · +55\u00a0Scrap');
    m.salvage().click();
    await flush();
    expect(confirmPanel()).toBeNull();
    expect(m.saved().armoury.map((w) => w.uid)).toEqual(['h3']);
    expect(m.saved().stock.scrap).toBe(555);
    expect(m.chip()).toBe('Scrap 555');
    expect(m.status()).toBe('Salvaged Lv 2 Military SMG +2 · +55 Scrap, 555 now.');
  });

  it('a Prototype asks first: a no keeps the gun, a yes salvages it', async () => {
    const m = salvageCamp([gunOf('h2', { rarity: 'prototype', level: 3, step: 1 })]);
    m.open();
    m.pickGun('stash:h2');
    m.salvage().click();
    await flush();
    expect(confirmQuestion()).toBe(
      'Salvage Lv 3 Prototype SMG +1 for 65 Scrap? The gun is gone for good.',
    );
    await answerConfirm(false);
    expect(m.saved().armoury).toHaveLength(1);
    expect(m.saved().stock.scrap).toBe(500);
    // The press is locked for a moment (the clock is the test's own), so move it on.
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    m.salvage().click();
    await flush();
    await answerConfirm(true);
    expect(m.saved().armoury).toHaveLength(0);
    expect(m.saved().stock.scrap).toBe(565);
    expect(m.chip()).toBe('Scrap 565');
  });

  it('a Relic asks first too', async () => {
    const m = salvageCamp([gunOf('h2', { rarity: 'relic' })]);
    m.open();
    m.pickGun('stash:h2');
    m.salvage().click();
    await flush();
    expect(confirmQuestion()).toMatch(/^Salvage Lv 1 Relic SMG for 100 Scrap\?/);
    await answerConfirm(true);
    expect(m.saved().stock.scrap).toBe(600);
  });

  it('a held gun is greyed, saying to put it back in the stash first', () => {
    const m = salvageCamp([gunOf('h2')]);
    m.open();
    m.pickGun(`squad:${recruit(1).id}`);
    expect(m.salvage().disabled).toBe(true);
    expect(m.salvage().textContent).toBe('Put it back in the stash first');
    m.salvage().click();
    expect(m.saved().stock.scrap).toBe(500);
  });

  it('in a fight: a stash gun is salvaged and the fight carries on', async () => {
    const m = salvageCamp([gunOf('h2')]);
    m.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
    m.frame();
    m.frame();
    m.open();
    m.pickGun('stash:h2');
    expect(m.salvage().disabled).toBe(false);
    m.salvage().click();
    await flush();
    expect(m.saved().armoury).toHaveLength(0);
    expect(m.saved().stock.scrap).toBe(510);
    expect(m.chip()).toBe('Scrap 510');
  });

  describe('several at once (ID-215)', () => {
    const selectOn = (m: ReturnType<typeof salvageCamp>) =>
      m.scrim().querySelector<HTMLButtonElement>('.inv-select')!.click();
    const quick = (m: ReturnType<typeof salvageCamp>, rarity: string) =>
      m
        .scrim()
        .querySelector<HTMLButtonElement>(`.inv-select-pick[data-rarity="${rarity}"]`)!
        .click();
    const bulk = (m: ReturnType<typeof salvageCamp>) =>
      m.scrim().querySelector<HTMLButtonElement>('.inv-select-salvage')!;

    it('lower rarities go in one tap: saved once, chip and status follow', async () => {
      const m = salvageCamp([
        gunOf('h2'),
        gunOf('h3'),
        gunOf('h4', { rarity: 'military' }),
        gunOf('h5', { rarity: 'rusty' }),
      ]);
      m.open();
      selectOn(m);
      quick(m, 'common');
      m.pickGun('stash:h4');
      expect(bulk(m).textContent).toBe('Salvage 3 · +45 Scrap');
      bulk(m).click();
      await flush();
      expect(confirmPanel()).toBeNull();
      expect(m.saved().armoury.map((w) => w.uid)).toEqual(['h5']);
      expect(m.saved().stock.scrap).toBe(545);
      expect(m.chip()).toBe('Scrap 545');
      expect(m.status()).toBe('Salvaged 3 guns · +45 Scrap, 545 now.');
    });

    it('a Prototype in the selection asks first: a no keeps every gun, a yes salvages them all', async () => {
      const m = salvageCamp([gunOf('h2', { rarity: 'prototype' }), gunOf('h3')]);
      m.open();
      selectOn(m);
      quick(m, 'prototype');
      quick(m, 'common');
      bulk(m).click();
      await flush();
      expect(confirmQuestion()).toBe(
        'Salvage 2 guns (1 Prototype) for 60 Scrap? The guns are gone for good.',
      );
      await answerConfirm(false);
      expect(m.saved().armoury).toHaveLength(2);
      expect(m.saved().stock.scrap).toBe(500);
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
      bulk(m).click();
      await flush();
      await answerConfirm(true);
      expect(m.saved().armoury).toHaveLength(0);
      expect(m.saved().stock.scrap).toBe(560);
      expect(m.chip()).toBe('Scrap 560');
    });

    it('works in a fight', async () => {
      const m = salvageCamp([gunOf('h2'), gunOf('h3', { rarity: 'rusty' })]);
      m.root.querySelector<HTMLButtonElement>('.hud-start-row > .hud-button')!.click();
      m.frame();
      m.frame();
      m.open();
      selectOn(m);
      quick(m, 'common');
      quick(m, 'rusty');
      bulk(m).click();
      await flush();
      expect(m.saved().armoury).toHaveLength(0);
      expect(m.saved().stock.scrap).toBe(515);
    });
  });
});
