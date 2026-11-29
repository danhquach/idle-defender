/// <reference types="node" />
// ID-298: the Research Center's node art, on both tabs. Real Chromium measures the built game,
// muted, from seeded saves, at desktop 16:10, 16:9, 21:9, iPad and phone sizes. Every node shows
// its picture inside its box and clear of its words; the picture dims with the state while the
// words stay; the detail panel shows it bigger; the connector lines still land on every node.
// No scrollHeight checks (Linux fonts differ from macOS, see ID-285): boxes and Range rects only.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { TECH, TECH_IDS, TECH_TABS, type TechId } from '../src/core/data.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { encodeSave } from '../src/storage/save.ts';
import { fmt, inside, openIntro, type Box } from './helpers.ts';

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
  ['phone landscape 640', 640, 360],
];
/** The two screens the Research body must fit without scrolling the page. */
const NO_SCROLL: readonly [number, number][] = [
  [1280, 800],
  [1024, 768],
];

type Tab = 'upgrades' | 'kit';
/** The nodes a tab shows (the game's own table, as the chart counts them). */
const tabNodes = (tab: Tab): TechId[] =>
  TECH_IDS.filter((id) => (TECH_TABS[tab] as readonly string[]).includes(TECH[id].branch));

const NOW = 1_800_000_000_000;
function camp(tech: TechId[], scrap: number): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    stock: { ...g.stock, scrap },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(tech.length > 0 ? { tech } : {}),
  };
}
/** Upgrades: Reinforced Wall bought (done), Razor Wire affordable (open), Steel Plating short, Spiked Wall locked. */
const UPGRADES = camp(['reinforced-wall'], 250);
/** Ammo & throwables: Incendiary bought (done), Flashbang affordable (open), its Mk II short, its Mk III locked. */
const KIT = camp(['incendiary-rounds', 'shock-rounds', 'toxin-rounds', 'frag-grenades'], 600);
const SEEDS: Record<Tab, GameState> = { upgrades: UPGRADES, kit: KIT };

/** A picture that has not loaded has no size to measure: wait for every one on show. */
async function picturesLoaded(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const imgs = [
            ...document.querySelectorAll<HTMLImageElement>('.research-body:not([hidden]) img'),
          ];
          return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
        }),
      { message: 'every picture loaded' },
    )
    .toBe(true);
}

/** Opens the Research Center on a tab, muted, from a seeded camp, with every picture loaded. */
async function open(page: Page, tab: Tab, width: number, height: number): Promise<void> {
  // Seeded once: the page saves over it on unload, so a reload must not seed it again.
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(SEEDS[tab], NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal 3$/ })).toBeVisible();
  await page.locator('.research-button').click();
  if (tab === 'kit') await page.locator('#camp-tab-kit').click();
  await expect(page.locator(`#camp-panel-${tab}`)).toBeVisible();
  await picturesLoaded(page);
}

interface Look {
  state: string;
  opacity: number;
  filter: string;
  face: string;
}

interface Report {
  issues: string[];
  nodes: number;
  lines: number;
  looks: Look[];
  detailArt: number;
}

/**
 * Everything measured in the page, in one pass (rects are screen rects, so the phone's scroll
 * does not matter: each check compares a node's parts with the node itself). Returns the faults
 * in words.
 */
function measureChart(phone: boolean): Report {
  const issues: string[] = [];
  const pane = document.querySelector<HTMLElement>('.research-body:not([hidden])')!;
  const dialog = pane.closest<HTMLElement>('.camp-dialog')!;
  type R = { x: number; y: number; w: number; h: number };
  const rect = (r: DOMRect): R => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  // Half a pixel of rounding allowed (the inside() of e2e/helpers.ts, run in the page).
  const inside = (a: R, b: R): boolean =>
    a.x >= b.x - 0.5 &&
    a.y >= b.y - 0.5 &&
    a.x + a.w <= b.x + b.w + 0.5 &&
    a.y + a.h <= b.y + b.h + 0.5;
  const overlap = (a: R, b: R): number =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  /** The line boxes of an element's text. */
  const lineRects = (e: Element): R[] => {
    const range = document.createRange();
    range.selectNodeContents(e);
    return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map(rect);
  };
  const nodes = [...pane.querySelectorAll<HTMLElement>('.research-node')];
  const boxes = nodes.map((n) => rect(n.getBoundingClientRect()));
  const looks: Look[] = [];
  nodes.forEach((n, i) => {
    const id = n.dataset.id!;
    const box = boxes[i]!;
    const art = rect(n.querySelector('.research-art')!.getBoundingClientRect());
    const img = n.querySelector<HTMLImageElement>('.research-art-img')!;
    if (art.w < 16 || art.h < 16) issues.push(`${id}: art ${art.w}x${art.h} under 16 px`);
    if (!inside(art, box)) issues.push(`${id}: art outside its node`);
    if (!(img.complete && img.naturalWidth > 0)) issues.push(`${id}: picture not loaded`);
    let bottom = art.y + art.h;
    for (const sel of ['.research-node-name', '.research-node-face']) {
      const text = n.querySelector(sel)!;
      const lines = lineRects(text);
      for (const r of lines) {
        if (!inside(r, box)) issues.push(`${id}: ${sel} text outside its node`);
        if (overlap(r, art) > 0.25) issues.push(`${id}: ${sel} text over the art`);
        bottom = Math.max(bottom, r.y + r.h);
      }
      if (phone) {
        const size = parseFloat(getComputedStyle(text).fontSize);
        if (size < 11) issues.push(`${id}: ${sel} font ${size}px under 11`);
        if (sel === '.research-node-name') {
          const rows = new Set(lines.map((r) => Math.round(r.y))).size;
          if (rows > 2) issues.push(`${id}: name on ${rows} lines`);
        }
      }
    }
    // Room under the content (the designer's rule): a node's last line or picture is not on its edge.
    const slack = box.y + box.h - bottom;
    if (slack < 2) issues.push(`${id}: bottom slack ${slack.toFixed(1)} px under 2`);
    const wrapper = getComputedStyle(n.querySelector('.research-art')!);
    looks.push({
      state: n.dataset.state!,
      opacity: Number(wrapper.opacity),
      filter: wrapper.filter,
      face: n.querySelector('.research-node-face')!.textContent!,
    });
  });
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (overlap(boxes[i]!, boxes[j]!) > 0.25)
        issues.push(`${nodes[i]!.dataset.id} overlaps ${nodes[j]!.dataset.id}`);
  // Branch names stay inside their cell (the Kit tab's column was too narrow once).
  for (const b of pane.querySelectorAll<HTMLElement>('.research-branch')) {
    const cell = rect(b.getBoundingClientRect());
    for (const r of lineRects(b))
      if (!inside(r, cell)) issues.push(`branch "${b.textContent}" is wider than its cell`);
  }
  // Connector lines. A line's ends are cell units in a stretched SVG, so they are mapped to the
  // screen by the SVG's own matrix. An end lands on its node's centre row (1 px), and in or
  // just beside its box (3 px): a Tier 4 line stops at 7% of a column from the edge of its
  // cell, which is a pixel or two outside a 10 px margin and inside a 4 px one (the phone).
  const svg = pane.querySelector<SVGSVGElement>('.research-lines')!;
  const ctm = svg.getScreenCTM()!;
  const toScreen = (p: DOMPoint): { x: number; y: number } => {
    const q = p.matrixTransform(ctm);
    return { x: q.x, y: q.y };
  };
  const land = (label: string, p: { x: number; y: number }, id: string): void => {
    const n = nodes.findIndex((e) => e.dataset.id === id);
    const b = boxes[n]!;
    if (Math.abs(p.y - (b.y + b.h / 2)) > 1)
      issues.push(
        `${label}: end y ${p.y.toFixed(1)} is not on ${id}'s centre ${(b.y + b.h / 2).toFixed(1)}`,
      );
    if (p.x < b.x - 3 || p.x > b.x + b.w + 3)
      issues.push(
        `${label}: end x ${p.x.toFixed(1)} is not on ${id} [${b.x.toFixed(1)}..${(b.x + b.w).toFixed(1)}]`,
      );
  };
  const lines = [...svg.querySelectorAll<SVGGeometryElement>('line, path')];
  for (const l of lines) {
    const from = (l as unknown as SVGElement).dataset.from!;
    const to = (l as unknown as SVGElement).dataset.to!;
    const start = l.getPointAtLength(0);
    const end = l.getPointAtLength(l.getTotalLength());
    land(`${from} -> ${to} start`, toScreen(start), from);
    land(`${from} -> ${to} end`, toScreen(end), to);
  }
  // The detail panel: its picture is inside it, big enough and clear of the words; the
  // Research button is inside it (scrolled to first: the phone's panel scrolls).
  const detail = pane.querySelector<HTMLElement>('.research-detail')!;
  const go = detail.querySelector<HTMLElement>('.research-go');
  go?.scrollIntoView({ block: 'nearest' });
  const panel = rect(detail.getBoundingClientRect());
  const dArt = rect(detail.querySelector('.research-art')!.getBoundingClientRect());
  if (!inside(dArt, panel)) issues.push('detail art outside its panel');
  const min = phone ? 40 : 56;
  if (dArt.w < min || dArt.h < min) issues.push(`detail art ${dArt.w}x${dArt.h} under ${min} px`);
  for (const e of detail.querySelectorAll('h3, p, button'))
    for (const r of lineRects(e))
      if (overlap(r, dArt) > 0.25) issues.push(`detail ${e.tagName} text over the art`);
  if (go) {
    const g = rect(go.getBoundingClientRect());
    if (!inside(g, panel)) issues.push('the Research button is outside its panel');
    if (!inside(g, rect(dialog.getBoundingClientRect())))
      issues.push('the Research button is outside the dialog');
    if (!inside(g, rect(pane.getBoundingClientRect())))
      issues.push('the Research button is outside the scrolled body');
  }
  return { issues, nodes: nodes.length, lines: lines.length, looks, detailArt: dArt.w };
}

/** Looks by state: locked is dimmer and filtered against done, short dimmer than open; words stay. */
function checkStates(looks: Look[], tab: Tab): void {
  const by = (s: string): Look[] => looks.filter((l) => l.state === s);
  for (const s of ['done', 'open', 'short', 'locked'])
    expect(by(s).length, `${tab} seed shows a ${s} node`).toBeGreaterThan(0);
  const [done, open, short, locked] = [
    by('done')[0]!,
    by('open')[0]!,
    by('short')[0]!,
    by('locked')[0]!,
  ];
  expect(locked.opacity, 'locked is dimmer than done').toBeLessThan(done.opacity);
  expect(locked.filter, 'locked is filtered, done is not').not.toBe(done.filter);
  expect(locked.filter).toContain('grayscale');
  expect(short.opacity, 'short is dimmer than open').toBeLessThan(open.opacity);
  expect(open.opacity).toBe(done.opacity);
  expect(locked.opacity).toBeLessThan(short.opacity);
  // The state words stay (never colour alone).
  for (const l of looks)
    expect(l.face, 'the face says its state').toMatch(/Researched|Scrap|Needs/);
  expect(by('done').every((l) => l.face.includes('Researched'))).toBe(true);
  expect(by('locked').every((l) => l.face.includes('Needs'))).toBe(true);
}

async function check(
  page: Page,
  tab: Tab,
  width: number,
  height: number,
  phone: boolean,
): Promise<void> {
  await open(page, tab, width, height);
  const report = await page.evaluate(measureChart, phone);
  expect(report.issues).toEqual([]);
  expect(report.nodes, 'a picture and a box for every node of the tab').toBe(tabNodes(tab).length);
  const edges = tabNodes(tab).reduce((n, id) => n + TECH[id].needs.length, 0);
  expect(report.lines, 'a line for every prerequisite').toBe(edges);
  checkStates(report.looks, tab);
  // Every node has exactly one picture, with an empty alt (the words are the name).
  const alts = await page
    .locator(`#camp-panel-${tab} .research-node .research-art-img`)
    .evaluateAll((imgs) => imgs.map((i) => i.getAttribute('alt')));
  expect(alts).toEqual(tabNodes(tab).map(() => ''));
  // Picking another node moves the panel's picture to it, in that node's state.
  const last = page.locator(`#camp-panel-${tab} .research-node`).last();
  await last.click();
  const state = await last.getAttribute('data-state');
  await expect(page.locator(`#camp-panel-${tab} .research-detail .research-art`)).toHaveAttribute(
    'data-state',
    state!,
  );
  // The panel was drawn again: its picture has to load before it is measured.
  await picturesLoaded(page);
  const again = await page.evaluate(measureChart, phone);
  expect(again.issues, 'after picking the last node').toEqual([]);
}

for (const [name, width, height] of SHAPES) {
  for (const tab of ['upgrades', 'kit'] as const) {
    test(`Research node art, ${tab} tab, ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, tab, width, height, false);
    });
  }
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    for (const tab of ['upgrades', 'kit'] as const) {
      test(`Research node art, ${tab} tab, ${name} ${width}x${height}`, async ({ page }) => {
        await check(page, tab, width, height, true);
      });
    }
  }
});

test.describe('the Research window fits without a scroll', () => {
  for (const [width, height] of NO_SCROLL) {
    for (const tab of ['upgrades', 'kit'] as const) {
      test(`Research ${tab} tab fits ${width}x${height}`, async ({ page }) => {
        await open(page, tab, width, height);
        // Nothing needs a scroll: the last node, the panel's button and the dialog's foot are all on screen.
        const view = { x: 0, y: 0, w: width, h: height };
        const box = async (selector: string): Promise<Box> => {
          const b = (await page.locator(selector).boundingBox())!;
          return { x: b.x, y: b.y, w: b.width, h: b.height };
        };
        const dialog = await box('.camp-dialog:visible');
        expect(inside(dialog, view), `the dialog ${fmt(dialog)} is on screen`).toBe(true);
        const last = await box(`#camp-panel-${tab} .research-node >> nth=-1`);
        expect(inside(last, view), `the last node ${fmt(last)} is on screen`).toBe(true);
        expect(inside(last, dialog), 'the last node is inside the dialog').toBe(true);
        const go = await box(`#camp-panel-${tab} .research-go`);
        expect(inside(go, view), `the Research button ${fmt(go)} is on screen`).toBe(true);
        expect(inside(go, dialog), 'the Research button is inside the dialog').toBe(true);
      });
    }
  }
});
