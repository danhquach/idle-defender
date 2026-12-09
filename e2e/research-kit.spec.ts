/// <reference types="node" />
// ID-284, ID-285: the Research Center's Ammo & throwables tab and the squad screen's starting pick.
// The tab is an 8 x 3 chart (the eight cards by Unlock, Mk II, Mk III; Piercing's Unlock cell is empty, ID-296) with no sideways scroll, nothing
// overlapping or cut off (ID-286: the phone's scrolls up and down, its tier row held, the Canister's row
// reached by scrolling, as is the eighth row now); the picker has three states (nothing unlocked: hidden; one slot; both),
// its list (a sheet on the phone) stays inside the window, phone buttons are at least 44 px tall and
// 8 px apart, and the start row is not pushed under the skill picker. Measured in real Chromium on
// the built game, muted, from a seeded save, at desktop 16:10, 16:9, 21:9, iPad and phone sizes.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { STEP } from '../src/core/data.ts';
import { type TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { tick } from '../src/core/horde.ts';
import type { UpgradeId } from '../src/core/hordetypes.ts';
import { startSquadHorde } from '../src/core/hordeonly.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import {
  fmt,
  inside,
  intersect,
  openIntro,
  pauseClock,
  playUntil,
  rectOf,
  type Box,
} from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
/** Phones in landscape run the phone shell (coarse pointer, at most 540 px tall). */
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 915', 915, 412],
  ['phone landscape 667', 667, 375],
];

const NOW = 1_800_000_000_000;
/** A camp at Horde 3 with plenty of Scrap, some nodes researched and a pick made. */
function camp(tech: TechId[], kit?: GameState['kit']): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    stock: { ...g.stock, scrap: 20_000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(tech.length > 0 ? { tech } : {}),
    ...(kit ? { kit } : {}),
  };
}

const NONE = camp([]);
/** Mk II researched, Mk III not: its node can be bought, so the Research button shows (ID-294). */
const SHOCK2 = camp(['shock-rounds', 'shock-rounds-mk2']);
const SHOCK3 = camp(['shock-rounds', 'shock-rounds-mk2', 'shock-rounds-mk3']);
/** The same for Incendiary Rounds (ID-295). */
const FIRE2 = camp(['incendiary-rounds', 'incendiary-rounds-mk2']);
const FIRE3 = camp(['incendiary-rounds', 'incendiary-rounds-mk2', 'incendiary-rounds-mk3']);
/** The same for Piercing Rounds (ID-296): Mk II and Mk III have no unlock before them. */
const PIERCE3 = camp(['piercing-rounds-mk2', 'piercing-rounds-mk3']);
const THROW_ONLY = camp(
  ['frag-grenades', 'flashbang', 'molotov', 'molotov-mk2', 'toxin-canister'],
  {
    throwable: 'molotov',
  },
);
const BOTH = camp(
  [
    'incendiary-rounds',
    'incendiary-rounds-mk2',
    'shock-rounds',
    'frag-grenades',
    'flashbang',
    'toxin-rounds',
    'toxin-canister',
  ],
  { ammo: 'incendiary-rounds', throwable: 'flashbang' },
);

/** Opens the game on the seeded camp's squad screen, muted. */
async function open(page: Page, game: GameState, width: number, height: number): Promise<void> {
  // Seeded once: the page saves over it on unload, so a reload must not seed it again.
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(game, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal 3$/ })).toBeVisible();
}

const boxOf = async (l: Locator): Promise<Box> => {
  const b = (await l.boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  );
const area = (a: Box, b: Box): number => intersect(a, b).w * intersect(a, b).h;

test('the seeded camps are valid saves', () => {
  for (const g of [NONE, THROW_ONLY, BOTH]) {
    const loaded = decodeSave(encodeSave(g, NOW))!;
    expect(loaded.game.tech).toEqual(g.tech);
    expect(loaded.game.kit).toEqual(g.kit);
  }
});

/** The kit chart's node ids, in chart order. */
const kitNodeIds = (page: Page): Promise<string[]> =>
  page
    .locator('#camp-panel-kit .research-node')
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id!));

/** Whether node `id` of the kit chart is what sits at its centre (nothing, a sticky header too, covers it). */
const onTop = (page: Page, id: string): Promise<boolean> =>
  page.locator(`#camp-panel-kit [data-id="${id}"]`).evaluate((e) => {
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!top && (e === top || e.contains(top));
  });

/**
 * The phone's chart scrolls (ID-286): the tier row stays put and in view while the body scrolls, on the
 * shortest screen the sixth row is cut off by the foot (the cue), and scrolled to the foot the Canister's
 * row is whole, under the tier row, on top, and its three nodes can be tapped.
 */
async function phoneChartScrolls(page: Page, width: number, height: number): Promise<void> {
  const body = page.locator('#camp-panel-kit');
  const tier = () => boxOf(page.locator('#camp-panel-kit .research-tier').first());
  const before = await tier();
  if (height <= 303) {
    expect(
      await body.evaluate((e) => e.scrollHeight > e.clientHeight),
      'the chart scrolls on the 303 px screen',
    ).toBe(true);
    // The cue: the sixth row is cut by the screen's foot, the seventh is below it.
    const sixth = await boxOf(page.locator('#camp-panel-kit [data-id="flashbang"]'));
    expect(sixth.y, 'the sixth row starts on screen').toBeLessThan(height);
    expect(sixth.y + sixth.h, 'the sixth row is cut off by the foot').toBeGreaterThan(height);
    const seventh = await boxOf(page.locator('#camp-panel-kit [data-id="molotov"]'));
    expect(seventh.y, 'the seventh row is below the foot').toBeGreaterThanOrEqual(height);
  }
  // Piercing's row (ID-296, the fourth) shows at the top: whole, on top and tappable, with no Unlock.
  for (const id of ['piercing-rounds-mk2', 'piercing-rounds-mk3']) {
    const node = page.locator(`#camp-panel-kit [data-id="${id}"]`);
    const box = await boxOf(node);
    expect(inside(box, { x: 0, y: 0, w: width, h: height }), `${id} ${fmt(box)} on screen`).toBe(
      true,
    );
    expect(await onTop(page, id), `${id} is on top`).toBe(true);
    await node.tap();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
  }
  // To the chart's foot (not the body's: the detail panel below the chart is longer than the screen's rest).
  await body.evaluate((e) => {
    const chart = e.querySelector('.research-chart')!.getBoundingClientRect();
    e.scrollTop += chart.bottom - e.getBoundingClientRect().bottom + 4;
  });
  const after = await tier();
  expect(Math.abs(after.y - (before.y - 4)), 'the tier row is held at the top').toBeLessThanOrEqual(
    4.5,
  );
  expect(after.y + after.h, 'the tier row stays on screen').toBeGreaterThan(0);
  for (const id of ['toxin-canister', 'toxin-canister-mk2', 'toxin-canister-mk3']) {
    const node = page.locator(`#camp-panel-kit [data-id="${id}"]`);
    const box = await boxOf(node);
    expect(box.y, `${id} under the tier row`).toBeGreaterThanOrEqual(after.y + after.h - 0.5);
    expect(
      inside(box, { x: 0, y: 0, w: width, h: height }),
      `${id} ${fmt(box)} whole on screen`,
    ).toBe(true);
    expect(await onTop(page, id), `${id} is on top`).toBe(true);
    await node.tap();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
  }
  await body.evaluate((e) => {
    e.scrollTop = 0;
  });
}

/**
 * The new tab's chart: 8 rows by 3 columns, whole, with no sideways scroll or overlap. On desktop and
 * iPad it shows in full with its note and the dialog does not scroll; on the phone shell (ID-286) the
 * note is hidden, the rows are 42 px and the chart scrolls up and down with its tier row held at the
 * top (a taller phone fits more of them).
 */
async function chartLaidOut(
  page: Page,
  width: number,
  height: number,
  phone = false,
): Promise<void> {
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-kit').click();
  await expect(page.locator('#camp-panel-kit')).toBeVisible();
  // One tab on show: the Upgrades chart is not drawn under it.
  await expect(page.locator('#camp-panel-upgrades')).toBeHidden();
  await expect(page.locator('#camp-panel-upgrades .research-node').first()).toBeHidden();
  expect(await boxes(page, '#camp-panel-upgrades .research-node')).toEqual([]);
  const nodes = await boxes(page, '#camp-panel-kit .research-node');
  expect(nodes, 'twenty-three nodes').toHaveLength(23);
  const rows = new Set(nodes.map((n) => Math.round(n.y)));
  const cols = new Set(nodes.map((n) => Math.round(n.x)));
  expect([rows.size, cols.size], 'eight rows, three columns').toEqual([8, 3]);
  expect(await page.locator('#camp-panel-kit .research-branch').allTextContents()).toEqual([
    'Incendiary',
    'Shock',
    'Toxin',
    'Piercing',
    'Frag',
    'Flashbang',
    'Molotov',
    'Canister',
  ]);
  // The headings, and the note over the chart.
  const heads = await page.locator('#camp-panel-kit .research-tier').allTextContents();
  expect(heads).toEqual(['Unlock', 'Mk II', 'Mk III']);
  const note = page.locator('#camp-panel-kit .research-kit-note');
  if (phone) {
    await expect(note, 'the note is hidden on the phone shell').toBeHidden();
    // 42 px rows: five and half of the sixth show on the 303 px screen, so the chart scrolls.
    const ys = [...rows].sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeCloseTo(42, 0);
    // Touch spacing: two nodes of a column stay at least 8 px apart.
    const col = nodes
      .filter((n) => Math.round(n.x) === Math.min(...cols))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < col.length; i++) {
      expect(
        col[i]!.y - (col[i - 1]!.y + col[i - 1]!.h),
        'gap between nodes',
      ).toBeGreaterThanOrEqual(7.5);
    }
    await phoneChartScrolls(page, width, height);
  } else {
    await expect(note).toHaveText('Pick your starting ammo and throwable on the squad screen.');
    // All eight rows show at once: the dialog does not scroll, every node is whole and on top.
    const dlg = await page
      .locator('.camp-dialog[data-tab="kit"]')
      .evaluate((e) => e.scrollHeight - e.clientHeight);
    expect(dlg, 'the dialog does not scroll').toBeLessThanOrEqual(1);
    if (width >= 1024) {
      const body = await page
        .locator('#camp-panel-kit')
        .evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(body, 'the Research body does not scroll beside the panel').toBeLessThanOrEqual(1);
    }
    for (const id of await kitNodeIds(page)) {
      const box = await boxOf(page.locator(`#camp-panel-kit [data-id="${id}"]`));
      expect(inside(box, { x: 0, y: 0, w: width, h: height }), `${id} ${fmt(box)} on screen`).toBe(
        true,
      );
      expect(await onTop(page, id), `${id} is on top`).toBe(true);
    }
  }
  // No sideways scroll: the chart fits its scroller.
  const [sw, cw] = await page
    .locator('#camp-panel-kit .research-scroll')
    .evaluate((e) => [e.scrollWidth, e.clientWidth]);
  expect(sw, 'no sideways scroll').toBeLessThanOrEqual(cw + 1);
  // Inside the window, inside the screen, no node on another, no word cut off.
  const dialog = await rectOf(page, '.camp-dialog');
  expect(inside(dialog, { x: 0, y: 0, w: width, h: height }), `dialog ${fmt(dialog)}`).toBe(true);
  const scroller = await boxOf(page.locator('#camp-panel-kit .research-scroll'));
  for (const n of nodes) {
    expect(inside(n, scroller), `node ${fmt(n)} in the chart ${fmt(scroller)}`).toBe(true);
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      expect(area(nodes[i]!, nodes[j]!), `${fmt(nodes[i]!)} x ${fmt(nodes[j]!)}`).toBe(0);
    }
  }
  const cut = await page.locator('#camp-panel-kit .research-node').evaluateAll((els) =>
    els
      .filter((e) => {
        const kids = [...e.children] as HTMLElement[];
        return (
          e.scrollHeight > e.clientHeight + 1 || kids.some((k) => k.scrollWidth > k.clientWidth + 1)
        );
      })
      .map((e) => (e as HTMLElement).dataset.id),
  );
  expect(cut, 'nodes whose words are cut off').toEqual([]);
  // The connector lines stay inside the chart.
  const lines = await rectOf(page, '#camp-panel-kit .research-lines');
  expect(inside(lines, await rectOf(page, '#camp-panel-kit .research-chart'))).toBe(true);
  // Reading a node: its effect shows in the detail panel.
  await page.locator('#camp-panel-kit [data-id="flashbang-mk3"]').click();
  await expect(page.locator('#camp-panel-kit .research-effect')).toContainText('110 px');
  // What the hidden note says stays reachable: the unlock's detail names the starting pick.
  await page.locator('#camp-panel-kit [data-id="toxin-rounds"]').click();
  await expect(page.locator('#camp-panel-kit .research-effect')).toContainText(
    'Can be the squad’s starting ammo card.',
  );
  // Piercing Rounds (ID-296): no unlock, Mk II open from the start, and Mk III's bleed whole in the detail.
  await expect(page.locator('#camp-panel-kit [data-id="piercing-rounds"]')).toHaveCount(0);
  // Its empty Unlock cell is a muted dash: no node, no button, hidden from a screen reader.
  const dash = page.locator('#camp-panel-kit .research-empty');
  await expect(dash).toHaveCount(1);
  await expect(dash).toHaveText('—');
  await expect(dash).toHaveAttribute('aria-hidden', 'true');
  expect(await page.locator('#camp-panel-kit .research-node').count()).toBe(23);
  await page.locator('#camp-panel-kit [data-id="piercing-rounds-mk2"]').click();
  await expect(page.locator('#camp-panel-kit .research-needs')).toHaveText('Open from the start');
  await page.locator('#camp-panel-kit [data-id="piercing-rounds-mk3"]').click();
  await expect(page.locator('#camp-panel-kit .research-effect')).toContainText(
    'Bleed: every hit an enemy survives, each one a bullet pierces too, adds a stack of 0.5% of a Shambler’s HP a second for 4 s, up to 5 stacks, each with its own timer.',
  );
  // The detail panel and its Research button are reachable (the body scrolls), as on the Upgrades tab.
  for (const tab of ['kit', 'upgrades']) {
    await page.locator(`#camp-tab-${tab}`).click();
    const go = page.locator(`#camp-panel-${tab} .research-go`);
    await go.scrollIntoViewIfNeeded();
    const gb = await boxOf(go);
    expect(
      inside(gb, { x: 0, y: 0, w: width, h: height }),
      `${tab} Research button ${fmt(gb)}`,
    ).toBe(true);
    const covered = await go.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !(top && (e === top || e.contains(top)));
    });
    expect(covered, `${tab} Research button is on top`).toBe(false);
  }
  await page.locator('#camp-tab-kit').click();
  // The first tab still counts its 14, and the two are tabs side by side.
  await expect(page.locator('#camp-tab-upgrades')).toHaveText('Upgrades · 0/14');
  await expect(page.locator('#camp-tab-kit')).toHaveText('Ammo & throwables · 0/23');
}

for (const [name, width, height] of SHAPES) {
  test(`Research: the Ammo & throwables chart is 8 x 3 and whole: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await open(page, NONE, width, height);
    await chartLaidOut(page, width, height);
  });
}

const THROWS = ['frag-grenades', 'flashbang', 'molotov', 'toxin-canister'];
const AMMO = ['incendiary-rounds', 'shock-rounds', 'toxin-rounds'];

/** The picker's buttons, the start row and the list on one squad screen. */
async function pickerLaidOut(
  page: Page,
  game: GameState,
  slots: string[],
  phone: boolean,
): Promise<void> {
  const group = page.locator('.hud-debrief .hud-kit-pick');
  if (slots.length === 0) {
    await expect(group, 'nothing unlocked: no group').toBeHidden();
    await expect(page.locator('.hud-kit-button')).toHaveCount(0);
    return;
  }
  await expect(group).toBeVisible();
  const buttons = page.locator('.hud-debrief .hud-kit-button');
  await expect(buttons).toHaveCount(slots.length);
  expect(
    await buttons.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.slot)),
  ).toEqual(slots);
  const panel = await rectOf(page, '.hud-debrief');
  const bs = await boxes(page, '.hud-debrief .hud-kit-button');
  const skill = await rectOf(page, '.hud-debrief .hud-skill-option');
  const start = await rectOf(page, '.hud-debrief .hud-start-row > .hud-button');
  const viewport = page.viewportSize()!;
  for (const b of bs) {
    expect(b.h, `${fmt(b)} tall enough to press`).toBeGreaterThanOrEqual(44);
    expect(inside(b, panel), `${fmt(b)} in the panel ${fmt(panel)}`).toBe(true);
    expect(area(b, skill), 'clear of the skill').toBe(0);
    expect(area(b, start), 'clear of Start').toBe(0);
    expect(b.y + b.h, 'not cut off by the window').toBeLessThanOrEqual(viewport.height + 0.5);
  }
  // The start row is not pushed under the skill picker: Start is on screen and under the skills.
  expect(start.y + start.h, 'Start on screen').toBeLessThanOrEqual(viewport.height + 0.5);
  expect(start.y, 'Start below the skills').toBeGreaterThanOrEqual(skill.y);
  if (bs.length === 2) {
    const apart = Math.max(bs[1]!.x - (bs[0]!.x + bs[0]!.w), bs[1]!.y - (bs[0]!.y + bs[0]!.h));
    expect(apart, 'the two buttons are apart').toBeGreaterThanOrEqual(phone ? 8 : 4);
  }
  if (phone) {
    for (const b of bs) expect(b.w, `${fmt(b)} wide enough to press`).toBeGreaterThanOrEqual(44);
    // The icon, not the words, shows; the label stays for a screen reader.
    await expect(page.locator('.hud-kit-button .hud-kit-icon').first()).toBeVisible();
    // Empty and set look different: dashed and dim with none, a tick on a pick.
    for (const b of await buttons.all()) {
      const state = await b.getAttribute('data-state');
      const look = await b.evaluate((e) => ({
        border: getComputedStyle(e).borderStyle,
        tick: getComputedStyle(e, '::after').content,
        icon: getComputedStyle(e.querySelector('.hud-kit-icon')!).opacity,
      }));
      if (state === 'none') {
        expect(look.border, 'none: dashed').toBe('dashed');
        expect(look.tick, 'none: no tick').toMatch(/^(none|normal)$/);
        expect(Number(look.icon)).toBeLessThan(1);
      } else {
        expect(state).toBe('set');
        expect(look.border, 'set: solid').toBe('solid');
        expect(look.tick, 'set: a tick').toContain('✓');
      }
    }
    for (const b of await buttons.all()) {
      expect(await b.getAttribute('aria-label')).toMatch(/^Start with: (Ammo|Throwable): /);
    }
    const label = await buttons
      .first()
      .evaluate((e) => e.querySelector('.hud-kit-label')!.getBoundingClientRect().width);
    expect(label, 'the words are for a screen reader only').toBeLessThanOrEqual(2);
  } else {
    await expect(page.locator('.hud-kit-button .hud-kit-label').first()).toBeVisible();
    const cutLabel = await page
      .locator('.hud-kit-button .hud-kit-label')
      .evaluateAll((els) => els.some((k) => k.scrollWidth > k.clientWidth + 1));
    expect(cutLabel, 'the label is not cut off').toBe(false);
  }
  // The list: inside the window (on the phone a sheet), the rule, None and the cards.
  await buttons.first().click();
  const list = page.locator('.hud-kit-list');
  await expect(list).toBeVisible();
  const lb = await boxOf(list);
  const screen = { x: 0, y: 0, w: viewport.width, h: viewport.height };
  expect(inside(lb, screen), `list ${fmt(lb)}`).toBe(true);
  await expect(list.locator('.hud-kit-rule')).toHaveText(
    'Picking another card of this slot in a fight replaces this one. Its levels are lost.',
  );
  const unlocked = (game.tech ?? []).filter((t) =>
    (slots[0] === 'ammo' ? AMMO : THROWS).includes(t),
  );
  await expect(list.locator('.hud-kit-option')).toHaveCount(unlocked.length + 1);
  for (const o of await boxes(page, '.hud-kit-option')) {
    expect(o.h).toBeGreaterThanOrEqual(44);
    expect(inside(o, lb), `option ${fmt(o)} in the list ${fmt(lb)}`).toBe(true);
  }
  const cutWords = await list.evaluate((e) =>
    [...e.querySelectorAll<HTMLElement>('*')]
      .filter((k) => k.scrollWidth > k.clientWidth + 1)
      .map((k) => k.className),
  );
  expect(cutWords, 'words in the list cut off').toEqual([]);
  // The Toxin Canister's option (ID-286), its long words whole: no box that clips holds more than it
  // shows, and no part spills past its option (Linux fonts: only clipping boxes count, not line boxes).
  if (slots[0] === 'throwable' && (game.tech ?? []).includes('toxin-canister')) {
    const opt = list.locator('.hud-kit-option').filter({ hasText: 'Toxin Canister' });
    await expect(opt).toHaveCount(1);
    await expect(opt).toContainText('fire pops it; guns −10% in it');
    expect(
      await opt.evaluate((card) => {
        const r = card.getBoundingClientRect();
        const clips = (k: Element): boolean => getComputedStyle(k).overflow !== 'visible';
        return [card, ...card.querySelectorAll<HTMLElement>('*')]
          .filter((k) => {
            const kr = k.getBoundingClientRect();
            return (
              kr.width > 0 &&
              ((clips(k) &&
                (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)) ||
                kr.right > r.right + 1 ||
                kr.bottom > r.bottom + 1)
            );
          })
          .map((k) => k.className);
      }),
      'parts of the Toxin Canister option cut off or spilling out',
    ).toEqual([]);
  }
  // Choosing saves at once and shows on the button.
  await list.locator('.hud-kit-option').nth(1).click();
  await expect(list).toBeHidden();
  const kit = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('idle-defender.save')!).game.kit);
  expect((await kit())?.[slots[0]!]).toBeTruthy();
  // None clears the slot.
  await buttons.first().click();
  await list.locator('.hud-kit-option').first().click();
  expect((await kit())?.[slots[0]!]).toBeUndefined();
}

const STATES: readonly [string, GameState, string[]][] = [
  ['nothing unlocked', NONE, []],
  ['one slot (throwables)', THROW_ONLY, ['throwable']],
  ['both slots', BOTH, ['ammo', 'throwable']],
];

for (const [name, width, height] of SHAPES) {
  for (const [state, game, slots] of STATES) {
    test(`Squad screen: the starting pick, ${state}: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await open(page, game, width, height);
      await pickerLaidOut(page, game, slots, false);
    });
  }
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Research: the Ammo & throwables chart is 8 x 3 and whole: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await open(page, NONE, width, height);
      await chartLaidOut(page, width, height, true);
      // The five Research tabs (Gun grades since ID-305, Logistics since ID-312, Skills since ID-291) are pills on the sheet: 44 px tall, 8 px apart.
      const pills = await boxes(page, '.camp-head .camp-tab');
      expect(pills).toHaveLength(5);
      for (const p of pills) expect(p.h).toBeGreaterThanOrEqual(44);
      for (let i = 1; i < pills.length; i++)
        expect(pills[i]!.x - (pills[i - 1]!.x + pills[i - 1]!.w)).toBeGreaterThanOrEqual(8);
    });
    for (const [state, game, slots] of STATES) {
      test(`Squad screen: the starting pick, ${state}: ${name} (${width}x${height})`, async ({
        page,
      }) => {
        await open(page, game, width, height);
        await pickerLaidOut(page, game, slots, true);
      });
    }
  }
});

/**
 * The first level-up offer of the fight the browser will start when the clock is fixed at `seed`
 * (the app seeds a fight from Date.now), played in the core with nobody touching the game.
 */
function firstOffer(game: GameState, seed: number): UpgradeId[] {
  let s = startSquadHorde(game, seed, seed, game.hordeNumber);
  for (let i = 0; i < Math.round(240 / STEP) && s.offer === null; i++) s = tick(s, STEP);
  return (s.offer ?? []).flatMap((c) => (c.kind === 'upgrade' ? [c.id] : []));
}
const seeds = new Map<GameState, number>();
/** The first fixed time from NOW whose first offer holds Toxin Rounds (the core is deterministic); found once per camp. */
function toxinSeed(game: GameState): number {
  const known = seeds.get(game);
  if (known !== undefined) return known;
  const loaded = decodeSave(encodeSave(game, NOW))!.game;
  for (let seed = NOW; seed < NOW + 500; seed++) {
    if (firstOffer(loaded, seed).includes('toxin-rounds')) {
      seeds.set(game, seed);
      return seed;
    }
  }
  throw new Error('no seed in 500 offers Toxin Rounds');
}

/** What an offer-card check looks for: the camp, the fixed clock, the card, its title and a word on it. */
interface OfferSpec {
  game: GameState;
  seed: number;
  card: UpgradeId;
  title: string;
  word: string;
}
const TOXIN_OFFER = (): OfferSpec => ({
  game: NONE,
  seed: toxinSeed(NONE),
  card: 'toxin-rounds',
  title: 'Toxin Rounds',
  word: 'Poison',
});
/** ID-294: pinned (the core is deterministic); the test below asserts it still offers Shock Rounds first. */
const SHOCK_SEED = NOW + 17; // ID-366: re-pinned for the 150 s clock (was NOW + 5; ID-343 NOW + 21)
const SHOCK_OFFER: OfferSpec = {
  game: SHOCK3,
  seed: SHOCK_SEED,
  card: 'shock-rounds',
  title: 'Shock Rounds',
  word: 'chain lightning',
};

test('the pinned seed still puts Shock Rounds in the first offer of the Mk III camp', () => {
  const loaded = decodeSave(encodeSave(SHOCK3, NOW))!.game;
  expect(firstOffer(loaded, SHOCK_SEED)).toContain('shock-rounds');
});

/** ID-295: pinned (the core is deterministic); the test below asserts it still offers Incendiary Rounds. */
const FIRE_SEED = NOW + 5; // ID-366: re-pinned for the 150 s clock (was NOW + 11; ID-343 NOW + 10)
const FIRE_OFFER: OfferSpec = {
  game: FIRE3,
  seed: FIRE_SEED,
  card: 'incendiary-rounds',
  title: 'Incendiary Rounds',
  word: 'ignite and explode',
};

test('the pinned seed still puts Incendiary Rounds in the first offer of the Mk III camp', () => {
  const loaded = decodeSave(encodeSave(FIRE3, NOW))!.game;
  expect(firstOffer(loaded, FIRE_SEED)).toContain('incendiary-rounds');
});

/** ID-296: pinned (the core is deterministic); the test below asserts it still offers Piercing Rounds. */
const PIERCE_SEED = NOW + 5; // ID-366: re-pinned for the 150 s clock (was NOW + 9; ID-343 NOW + 10)
const PIERCE_OFFER: OfferSpec = {
  game: PIERCE3,
  seed: PIERCE_SEED,
  card: 'piercing-rounds',
  title: 'Piercing Rounds',
  word: 'bleed',
};

test('the pinned seed still puts Piercing Rounds in the first offer of the Mk III camp', () => {
  const loaded = decodeSave(encodeSave(PIERCE3, NOW))!.game;
  expect(firstOffer(loaded, PIERCE_SEED)).toContain('piercing-rounds');
});

/** A card shown as a level-up offer card: whole, inside the window and the screen, clear of its neighbours. */
async function offerLaidOut(
  page: Page,
  width: number,
  height: number,
  phone: boolean,
  spec: OfferSpec = TOXIN_OFFER(),
): Promise<void> {
  await pauseClock(page, spec.seed);
  await open(page, spec.game, width, height);
  await page.getByRole('button', { name: /^Start Normal 3$/ }).click();
  // 5x (key D), muted already: the first level-up comes quickly.
  await page.keyboard.press('d');
  const icon = page.locator(`.hud-cards img.hud-card-icon[data-card="${spec.card}"]`);
  await playUntil(page, () => icon.isVisible(), `the ${spec.title} offer`);
  const panel = await rectOf(page, '.hud-cards');
  const screen = { x: 0, y: 0, w: width, h: height };
  expect(inside(panel, screen), `offer ${fmt(panel)} on screen`).toBe(true);
  if (phone) expect(panel.h, 'the offer stays 200 px tall or less').toBeLessThanOrEqual(200);
  const cards = await boxes(page, '.hud-cards .hud-card');
  expect(cards.length).toBeGreaterThanOrEqual(2);
  for (const c of cards)
    expect(inside(c, panel), `card ${fmt(c)} in the offer ${fmt(panel)}`).toBe(true);
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      expect(area(cards[i]!, cards[j]!), `card ${i} x card ${j}`).toBe(0);
    }
  }
  // The Toxin card: its icon loaded, its name and effect in words, nothing cut off or spilling out.
  const toxin = page.locator('.hud-cards .hud-card').filter({
    has: page.locator(`img.hud-card-icon[data-card="${spec.card}"]`),
  });
  expect(
    await icon.evaluate((e) => (e as HTMLImageElement).naturalWidth),
    'icon loaded',
  ).toBeGreaterThan(0);
  await expect(toxin.locator('.hud-card-title')).toHaveText(spec.title);
  await expect(toxin).toContainText(spec.word);
  const spill = await toxin.evaluate((card) => {
    const r = card.getBoundingClientRect();
    // Cut off: a box that clips (overflow not visible) holding more than it shows. A glyph taller
    // than an unclipped line box (the key's line-height 1 on Linux fonts) shows whole, so it is not.
    const clips = (k: Element): boolean => getComputedStyle(k).overflow !== 'visible';
    return [card, ...card.querySelectorAll<HTMLElement>('*')]
      .filter((k) => {
        const kr = k.getBoundingClientRect();
        return (
          kr.width > 0 &&
          ((clips(k) &&
            (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)) ||
            kr.right > r.right + 1 ||
            kr.bottom > r.bottom + 1)
        );
      })
      .map((k) => k.className);
  });
  expect(spill, `parts of the ${spec.title} card cut off or spilling out`).toEqual([]);
  // Every card is one size (ID-195): the Toxin card is as tall and wide as its neighbours.
  const mine = await boxOf(toxin);
  for (const c of cards) {
    expect(Math.abs(c.w - mine.w), 'same width').toBeLessThanOrEqual(1);
    expect(Math.abs(c.h - mine.h), 'same height').toBeLessThanOrEqual(1);
  }
}

/**
 * ID-294: the Shock Mk III node's detail (it names chain lightning) in the Research window: the words
 * inside the dialog and the screen, no box clipping them or spilling out, the Research button reachable
 * and on top.
 */
interface NodeSpec {
  game: GameState;
  node: string;
  words: string[];
}
const SHOCK_NODE: NodeSpec = {
  game: SHOCK2,
  node: 'shock-rounds-mk3',
  words: ['Chain lightning', 'within 80 px', '2 jumps'],
};
/** ID-295: Incendiary Mk III's node names ignite and explode (the node's text is the same at every size). */
const FIRE_NODE: NodeSpec = {
  game: FIRE2,
  node: 'incendiary-rounds-mk3',
  words: ['Ignite and explode', '10% chance', 'within 40 px'],
};
async function mk3Detail(
  page: Page,
  width: number,
  height: number,
  spec: NodeSpec = SHOCK_NODE,
): Promise<void> {
  await open(page, spec.game, width, height);
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-kit').click();
  await page.locator(`#camp-panel-kit [data-id="${spec.node}"]`).click();
  const effect = page.locator('#camp-panel-kit .research-effect');
  for (const w of spec.words) await expect(effect).toContainText(w);
  await effect.scrollIntoViewIfNeeded();
  const box = await boxOf(effect);
  const dialog = await rectOf(page, '.camp-dialog');
  expect(inside(box, dialog), `effect ${fmt(box)} in the dialog ${fmt(dialog)}`).toBe(true);
  expect(inside(box, { x: 0, y: 0, w: width, h: height }), `effect ${fmt(box)} on screen`).toBe(
    true,
  );
  const spill = await effect.evaluate((root) => {
    const r = root.getBoundingClientRect();
    // Count scroll overflow only where the box really clips (overflow not visible), as the offer check does.
    const clips = (k: Element): boolean => getComputedStyle(k).overflow !== 'visible';
    return [root, ...root.querySelectorAll<HTMLElement>('*')]
      .filter((k) => {
        const kr = k.getBoundingClientRect();
        return (
          kr.width > 0 &&
          ((clips(k) &&
            (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)) ||
            kr.right > r.right + 1)
        );
      })
      .map((k) => k.className);
  });
  expect(spill, 'parts of the Mk III words cut off or spilling out').toEqual([]);
  const go = page.locator('#camp-panel-kit .research-go');
  await go.scrollIntoViewIfNeeded();
  const gb = await boxOf(go);
  expect(inside(gb, { x: 0, y: 0, w: width, h: height }), `Research button ${fmt(gb)}`).toBe(true);
  const covered = await go.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !(top && (e === top || e.contains(top)));
  });
  expect(covered, 'Research button is on top').toBe(false);
}

for (const [name, width, height] of SHAPES) {
  test(`Research: Shock Mk III names chain lightning: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await mk3Detail(page, width, height);
  });
}

for (const [name, width, height] of SHAPES) {
  test(`Level-up offer: Toxin Rounds is a whole card: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await offerLaidOut(page, width, height, false);
  });
}

for (const [name, width, height] of SHAPES) {
  test(`Level-up offer: Shock Rounds (Mk III) names chain lightning: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await offerLaidOut(page, width, height, false, SHOCK_OFFER);
  });
}

for (const [name, width, height] of SHAPES) {
  test(`Research: Incendiary Mk III names ignite and explode: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await mk3Detail(page, width, height, FIRE_NODE);
  });
  test(`Level-up offer: Incendiary Rounds (Mk III) names ignite and explode: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await offerLaidOut(page, width, height, false, FIRE_OFFER);
  });
}

test.describe('phone shell: Incendiary Mk III', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Research: Incendiary Mk III names ignite and explode: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await mk3Detail(page, width, height, FIRE_NODE);
    });
    test(`Level-up offer: Incendiary Rounds (Mk III) names ignite and explode: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await offerLaidOut(page, width, height, true, FIRE_OFFER);
    });
  }
});

for (const [name, width, height] of SHAPES) {
  test(`Level-up offer: Piercing Rounds (Mk III) names bleed: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await offerLaidOut(page, width, height, false, PIERCE_OFFER);
  });
}

test.describe('phone shell: Piercing Mk III', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Level-up offer: Piercing Rounds (Mk III) names bleed: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await offerLaidOut(page, width, height, true, PIERCE_OFFER);
    });
  }
});

test.describe('phone shell: Shock Mk III', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Research: Shock Mk III names chain lightning: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await mk3Detail(page, width, height);
    });
    test(`Level-up offer: Shock Rounds (Mk III) names chain lightning: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await offerLaidOut(page, width, height, true, SHOCK_OFFER);
    });
  }
});

test.describe('phone shell: the level-up offer', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Level-up offer: Toxin Rounds is a whole card: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await offerLaidOut(page, width, height, true);
    });
  }
});
