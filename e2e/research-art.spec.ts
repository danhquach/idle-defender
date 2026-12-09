/// <reference types="node" />
// ID-298: the Research Center's node art, on both tabs. Real Chromium measures the built game,
// muted, from seeded saves, at desktop 16:10, 16:9, 21:9, iPad and phone sizes. Every node shows
// its picture inside its box and clear of its words; the picture dims with the state while the
// words stay; the detail panel shows it bigger; the connector lines still land on every node.
// No scrollHeight checks (Linux fonts differ from macOS, see ID-285): boxes and Range rects only.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { TECH, TECH_GROUPS, TECH_IDS, TECH_TABS, type TechId } from '../src/core/techdata.ts';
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
  ['phone landscape 568', 568, 320],
];
/** The two screens the Research body must fit without scrolling the page. */
const NO_SCROLL: readonly [number, number][] = [
  [1280, 800],
  [1024, 768],
];

type Tab = 'upgrades' | 'kit' | 'skills' | 'grades' | 'logistics';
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
/**
 * Gun grades (ID-305): two seeds whose mode progress matches the nodes (the save reader drops a
 * grade node whose mode is not open), so the four states show across them. A: Normal 51 beaten,
 * so Nightmare is open and Legendary affordable (open), Hell still locked (Mythic locked). B: Nightmare 51
 * beaten, so Hell is open; Legendary bought (done), Mythic short of Scrap.
 */
const gradeCamp = (modes: GameState['modes'], tech: TechId[], scrap: number): GameState => ({
  ...camp(tech, scrap),
  hordeNumber: 51,
  ...(modes ? { modes } : {}),
});
const GRADES_A = gradeCamp(undefined, [], 8000);
const GRADES_B = gradeCamp({ nightmare: 51 }, ['grade-legendary'], 1000);
/**
 * Logistics (ID-312 to ID-315, ID-345): Extra Reroll I, Scrap Find I, Recruiter I, Field Training I and
 * Card Block I bought (done), Extra Ban I, Gun Runner I, Draftsman I and Swift Patrols I affordable (open), Extra Reroll II,
 * Scrap Haul I, Recruiter II and Bargain Crafting I short, Extra Reroll III locked.
 */
const LOGISTICS = camp(
  ['extra-reroll-1', 'scrap-find-1', 'recruiter-1', 'field-training-1', 'card-block-1'],
  500,
);
/** Skills (ID-291): Gunship Run bought (done), its tier I paths affordable (800, open) or short (1000), tier II locked. */
const SKILLS_SEED = camp(['gunship'], 900);
const SEEDS: Record<Tab, GameState[]> = {
  upgrades: [UPGRADES],
  kit: [KIT],
  skills: [SKILLS_SEED],
  grades: [GRADES_A, GRADES_B],
  logistics: [LOGISTICS],
};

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
async function open(page: Page, tab: Tab, width: number, height: number, seed = 0): Promise<void> {
  // Seeded once: the page saves over it on unload, so a reload must not seed it again.
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(SEEDS[tab][seed]!, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.research-button').click();
  if (tab !== 'upgrades') await page.locator(`#camp-tab-${tab}`).click();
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
      // A line the element clips (overflow hidden, an ellipsis) is judged where it is drawn.
      const clip =
        getComputedStyle(text).overflow === 'hidden' ? rect(text.getBoundingClientRect()) : null;
      for (const r0 of lines) {
        const r = clip
          ? { ...r0, w: Math.max(0, Math.min(r0.x + r0.w, clip.x + clip.w) - r0.x) }
          : r0;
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
  // One lines layer a tab, and (ID-345) a layer a Logistics group that is expanded (the rows of a chart with a
  // group folded differ in height, so each layer keeps to rows of one height).
  const svgs = [...pane.querySelectorAll<SVGSVGElement>('.research-lines')];
  const toScreen = (svg: SVGSVGElement, p: DOMPoint): { x: number; y: number } => {
    const q = p.matrixTransform(svg.getScreenCTM()!);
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
  let lineCount = 0;
  for (const svg of svgs) {
    for (const l of svg.querySelectorAll<SVGGeometryElement>('line, path')) {
      lineCount++;
      const from = (l as unknown as SVGElement).dataset.from!;
      const to = (l as unknown as SVGElement).dataset.to!;
      const start = l.getPointAtLength(0);
      const end = l.getPointAtLength(l.getTotalLength());
      land(`${from} -> ${to} start`, toScreen(svg, start), from);
      land(`${from} -> ${to} end`, toScreen(svg, end), to);
    }
  }
  // The detail panel: its picture is inside it, big enough and clear of the words; the
  // Research button is inside it (scrolled to first: the phone's panel scrolls).
  const detail = pane.querySelector<HTMLElement>('.research-detail')!;
  const go = detail.querySelector<HTMLElement>('.research-go');
  go?.scrollIntoView({ block: 'nearest' });
  const panel = rect(detail.getBoundingClientRect());
  // No node picked (its group is folded, ID-345): the panel holds one line and no picture.
  const dArtEl = detail.querySelector('.research-art');
  const dArt = dArtEl ? rect(dArtEl.getBoundingClientRect()) : null;
  if (dArt) {
    if (!inside(dArt, panel)) issues.push('detail art outside its panel');
    const min = phone ? 40 : 56;
    if (dArt.w < min || dArt.h < min) issues.push(`detail art ${dArt.w}x${dArt.h} under ${min} px`);
    for (const e of detail.querySelectorAll('h3, p, button'))
      for (const r of lineRects(e))
        if (overlap(r, dArt) > 0.25) issues.push(`detail ${e.tagName} text over the art`);
  } else {
    for (const r of lineRects(detail))
      if (!inside(r, panel)) issues.push('the empty panel’s words outside it');
  }
  if (go) {
    const g = rect(go.getBoundingClientRect());
    if (!inside(g, panel)) issues.push('the Research button is outside its panel');
    if (!inside(g, rect(dialog.getBoundingClientRect())))
      issues.push('the Research button is outside the dialog');
    if (!inside(g, rect(pane.getBoundingClientRect())))
      issues.push('the Research button is outside the scrolled body');
  }
  return { issues, nodes: nodes.length, lines: lineCount, looks, detailArt: dArt?.w ?? 0 };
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
    expect(l.face, 'the face says its state').toMatch(/Researched|Scrap|Needs|Unlock|blocked|Free/);
  // A researched Card Block tier (ID-334, ID-345) shows its list's count in place of the tick.
  expect(by('done').every((l) => /Researched|Free|^\d+\/\d+ blocked$/.test(l.face))).toBe(true);
  expect(by('locked').every((l) => /Needs|Unlock/.test(l.face))).toBe(true);
  // A gun grade's locked face names the mode that opens it.
  if (tab === 'grades')
    expect(by('locked').every((l) => /^Unlock \w+ to research$/.test(l.face))).toBe(true);
}

/** The page for the seed `i` of a test: the first is the test's own, the others a fresh context each (own storage), the caller closes. */
const pageFor = async (page: Page, i: number, phone: boolean): Promise<Page> => {
  if (i === 0) return page;
  const ctx = await page.context().browser()!.newContext({
    viewport: page.viewportSize()!,
    hasTouch: phone,
    isMobile: phone,
    reducedMotion: 'reduce',
    baseURL: test.info().project.use.baseURL,
  });
  return ctx.newPage();
};

/** An element's box on screen, in the page. */
const boxIn = (page: Page, selector: string): Promise<Box> =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });

/**
 * The gun grades' plates (ID-305): the grade's border, a plate the size of an Upgrades node's
 * picture (chart and panel), the sprite inside it, dim and grey while locked.
 */
async function checkPlates(page: Page): Promise<void> {
  const plates = await page.evaluate(() => {
    const colour = (token: string): string => {
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    const pane = document.querySelector('#camp-panel-grades')!;
    return [...pane.querySelectorAll<HTMLElement>('.research-art[data-grade]')].map((p) => {
      const cs = getComputedStyle(p);
      const r = p.getBoundingClientRect();
      const img = p.querySelector('img')!.getBoundingClientRect();
      const grade = p.dataset.grade!;
      return {
        grade,
        state: p.dataset.state!,
        inPanel: !!p.closest('.research-detail'),
        border: cs.borderTopColor,
        token: colour(`--rarity-${grade}`),
        fill: cs.backgroundColor,
        slot: colour(`--slot-${grade}`),
        filter: cs.filter,
        w: r.width,
        h: r.height,
        imgInside:
          img.x >= r.x - 0.5 &&
          img.y >= r.y - 0.5 &&
          img.right <= r.right + 0.5 &&
          img.bottom <= r.bottom + 0.5,
      };
    });
  });
  expect(plates.length, 'a plate for each node and the panel').toBeGreaterThanOrEqual(3);
  const grades = new Set(plates.map((p) => p.grade));
  expect([...grades].sort()).toEqual(['legendary', 'mythic']);
  for (const p of plates) {
    expect(p.border, `${p.grade} plate border is its token`).toBe(p.token);
    expect(p.fill, `${p.grade} plate fill is its slot colour`).toBe(p.slot);
    expect(p.imgInside, `${p.grade} sprite is inside its plate`).toBe(true);
    expect(p.w).toBe(p.h);
    if (p.state === 'locked') expect(p.filter, 'a locked plate is grey').toContain('grayscale');
    else expect(p.filter, 'an unlocked plate is not filtered').toBe('none');
  }
  // The same box as an Upgrades node's picture, in the chart and in the panel.
  const chartPlate = await boxIn(page, '#camp-panel-grades .research-chart .research-art');
  const panelPlate = await boxIn(page, '#camp-panel-grades .research-detail .research-art');
  await page.locator('#camp-tab-upgrades').click();
  await picturesLoaded(page);
  const chartArt = await boxIn(page, '#camp-panel-upgrades .research-chart .research-art');
  const panelArt = await boxIn(page, '#camp-panel-upgrades .research-detail .research-art');
  expect([chartPlate.w, chartPlate.h], 'plate = an Upgrades node picture').toEqual([
    chartArt.w,
    chartArt.h,
  ]);
  expect([panelPlate.w, panelPlate.h], 'panel plate = the Upgrades panel picture').toEqual([
    panelArt.w,
    panelArt.h,
  ]);
  await page.locator('#camp-tab-grades').click();
  await picturesLoaded(page);
}

/** The tabs of the Research window sit inside its dialog, apart, their words inside them. */
async function checkTabs(page: Page, tab: Tab, phone: boolean): Promise<void> {
  const tabs = await page.evaluate((id) => {
    const own = document
      .querySelector<HTMLElement>(`#camp-tab-${id}`)!
      .closest<HTMLElement>('.camp-dialog')!;
    const dialog = own.getBoundingClientRect();
    return [...own.querySelectorAll<HTMLElement>('.camp-tab:not([hidden])')].map((t) => {
      const r = t.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(t);
      const words = [...range.getClientRects()];
      return {
        label: t.textContent!,
        x: r.x,
        right: r.right,
        inDialog:
          r.x >= dialog.x - 0.5 &&
          r.right <= dialog.right + 0.5 &&
          r.y >= dialog.y - 0.5 &&
          r.bottom <= dialog.bottom + 0.5,
        wordsInside: words.every(
          (w) =>
            w.x >= r.x - 0.5 &&
            w.right <= r.right + 0.5 &&
            w.y >= r.y - 0.5 &&
            w.bottom <= r.bottom + 0.5,
        ),
        h: r.height,
      };
    });
  }, tab);
  // The four Research tabs (Logistics since ID-312), each with its count.
  expect(tabs.map((t) => t.label.split(' · ')[0])).toEqual([
    'Upgrades',
    'Ammo & throwables',
    'Skills',
    'Gun grades',
    'Logistics',
  ]);
  expect(tabs.map((t) => t.label.split(' · ')[1]!.split('/')[1])).toEqual([
    '14',
    '23',
    '9',
    '2',
    '35',
  ]);
  // On the phone the tabs are pills: 44 px tall, 8 px apart.
  if (phone)
    for (const t of tabs) expect(t.h, `${t.label} is 44 px tall`).toBeGreaterThanOrEqual(44);
  for (const t of tabs) {
    expect(t.inDialog, `${t.label} is inside the dialog`).toBe(true);
    expect(t.wordsInside, `${t.label}'s words are inside it`).toBe(true);
  }
  for (let i = 1; i < tabs.length; i++)
    expect(tabs[i]!.x - tabs[i - 1]!.right, 'tabs do not overlap').toBeGreaterThanOrEqual(
      phone ? 8 - 0.5 : -0.5,
    );
}

/**
 * The Logistics tab's own layout (ID-312, ID-313, ID-314): each group name sits over its rows (Card
 * pick over Reroll and Ban, Scrap over Find and Haul, Finds over Recruiter, Gun Runner and Draftsman,
 * Growth over Training, Patrols and Crafting; ID-315, Tools over its one row; ID-316),
 * in a column of its own, clear of the branch names and the nodes; no column headings; a node a tier
 * in its row; the rows are one under the other, 8 px apart on the phone.
 */
async function checkLogistics(page: Page, phone: boolean): Promise<void> {
  const r = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>('#camp-panel-logistics')!;
    const box = (e: Element) => {
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const group = pane.querySelector('.research-group')!;
    const groupBox = box(group);
    const groupBoxes = [...pane.querySelectorAll('.research-group')].map(box);
    const words = [...pane.querySelectorAll('.research-group')].flatMap((g) => {
      const range = document.createRange();
      range.selectNodeContents(g);
      return [...range.getClientRects()].map((w) => ({
        x: w.x,
        right: w.right,
        y: w.y,
        bottom: w.bottom,
      }));
    });
    const byId = (id: string) => box(pane.querySelector(`[data-id="${id}"]`)!);
    return {
      heads: pane.querySelectorAll('.research-tier').length,
      groups: [...pane.querySelectorAll('.research-group')].map((g) => g.textContent),
      groupBox,
      groupBoxes,
      words,
      branches: [...pane.querySelectorAll('.research-branch')].map((b) => ({
        t: b.textContent,
        ...box(b),
      })),
      r1: byId('extra-reroll-1'),
      r2: byId('extra-reroll-2'),
      r3: byId('extra-reroll-3'),
      b1: byId('extra-ban-1'),
      b2: byId('extra-ban-2'),
      f1: byId('scrap-find-1'),
      f2: byId('scrap-find-2'),
      f3: byId('scrap-find-3'),
      h1: byId('scrap-haul-1'),
      h2: byId('scrap-haul-2'),
      h3: byId('scrap-haul-3'),
      c1: byId('recruiter-1'),
      c2: byId('recruiter-2'),
      c3: byId('recruiter-3'),
      g1: byId('gun-runner-1'),
      g2: byId('gun-runner-2'),
      g3: byId('gun-runner-3'),
      d1: byId('draftsman-1'),
      d2: byId('draftsman-2'),
      d3: byId('draftsman-3'),
      t1: byId('field-training-1'),
      t2: byId('field-training-2'),
      t3: byId('field-training-3'),
      s1: byId('swift-patrols-1'),
      s2: byId('swift-patrols-2'),
      s3: byId('swift-patrols-3'),
      k1: byId('bargain-crafting-1'),
      k2: byId('bargain-crafting-2'),
      a: byId('auto-combine'),
      u: byId('bulk-upgrade'),
      n: byId('auto-salvage'),
      b: byId('auto-best-gun'),
      cb: byId('card-block'),
      cb1: byId('card-block-1'),
      cb2: byId('card-block-2'),
    };
  });
  expect(r.heads, 'no column headings').toBe(0);
  expect(r.groups).toEqual(['Card pick', 'Scrap', 'Finds', 'Growth', 'Tools']);
  expect(r.branches.map((b) => b.t)).toEqual([
    'Reroll',
    'Ban',
    'Block',
    'Find',
    'Haul',
    'Recruiter',
    'Gun Runner',
    'Draftsman',
    'Training',
    'Patrols',
    'Crafting',
    'Tools',
  ]);
  // The groups' words stay inside their cells, which span two or three rows each.
  for (const w of r.words) {
    expect(w.x).toBeGreaterThanOrEqual(r.groupBox.x - 0.5);
    expect(w.right).toBeLessThanOrEqual(r.groupBox.x + r.groupBox.w + 0.5);
  }
  // Each centred on the rows it covers (Card pick: Reroll, Ban and, since ID-345, Block).
  const middle = (r.r1.y + r.cb1.y + r.cb1.h) / 2;
  expect(
    Math.abs(r.groupBox.y + r.groupBox.h / 2 - middle),
    'the group is centred on its three rows',
  ).toBeLessThanOrEqual(2);
  const scrapMiddle = (r.f1.y + r.h1.y + r.h1.h) / 2;
  expect(
    Math.abs(r.groupBoxes[1]!.y + r.groupBoxes[1]!.h / 2 - scrapMiddle),
    'the Scrap group is centred on its two rows',
  ).toBeLessThanOrEqual(2);
  const findsMiddle = (r.c1.y + r.d1.y + r.d1.h) / 2;
  expect(
    Math.abs(r.groupBoxes[2]!.y + r.groupBoxes[2]!.h / 2 - findsMiddle),
    'the Finds group is centred on its three rows',
  ).toBeLessThanOrEqual(2);
  // The Finds rows: a tier a column, the same columns as the rows above, one under the other.
  for (const [a, b, c] of [
    [r.c1, r.c2, r.c3],
    [r.g1, r.g2, r.g3],
    [r.d1, r.d2, r.d3],
  ] as const) {
    expect(a.x).toBeCloseTo(r.r1.x, 0);
    expect(b.x).toBeCloseTo(r.r2.x, 0);
    expect(c.x).toBeCloseTo(r.r3.x, 0);
    expect(b.x).toBeGreaterThan(a.x + a.w - 1);
    expect(c.x).toBeGreaterThan(b.x + b.w - 1);
  }
  expect(r.c1.y).toBeGreaterThan(r.h1.y + r.h1.h - 1);
  expect(r.g1.y).toBeGreaterThan(r.c1.y + r.c1.h - 1);
  expect(r.d1.y).toBeGreaterThan(r.g1.y + r.g1.h - 1);
  const growthMiddle = (r.t1.y + r.k1.y + r.k1.h) / 2;
  expect(
    Math.abs(r.groupBoxes[3]!.y + r.groupBoxes[3]!.h / 2 - growthMiddle),
    'the Growth group is centred on its three rows',
  ).toBeLessThanOrEqual(2);
  // The Tools row: Auto Combine in its slot (3), the third column, under the Growth rows, in a group of its own.
  // Bulk Upgrade (slot 2) is beside it in the second column, on the same row, never touching it.
  expect(r.u.x).toBeCloseTo(r.r2.x, 0);
  expect(r.u.y).toBeCloseTo(r.a.y, 0);
  expect(r.a.x - (r.u.x + r.u.w), 'the two tools do not touch').toBeGreaterThanOrEqual(0);
  // Auto Salvage (slot 4) is beside Auto Combine in the fourth column, on the same row, never touching it.
  expect(r.n.y).toBeCloseTo(r.a.y, 0);
  expect(
    r.n.x - (r.a.x + r.a.w),
    'Auto Combine and Auto Salvage do not touch',
  ).toBeGreaterThanOrEqual(0);
  expect(r.n.x, 'slot 4 is right of slot 3').toBeGreaterThan(r.a.x);
  // Auto Best Gun (slot 1) is the first column, left of Bulk Upgrade, on the same row, never touching it.
  expect(r.b.x).toBeCloseTo(r.r1.x, 0);
  expect(r.b.y).toBeCloseTo(r.a.y, 0);
  expect(
    r.u.x - (r.b.x + r.b.w),
    'Auto Best Gun and Bulk Upgrade do not touch',
  ).toBeGreaterThanOrEqual(0);
  expect(r.b.x, 'slot 1 is left of slot 2').toBeLessThan(r.u.x);
  // Card Block (ID-345): three tiers on the Block row under Ban, a tier a column as the rows above, one under the other.
  expect(r.cb1.x).toBeCloseTo(r.r1.x, 0);
  expect(r.cb2.x).toBeCloseTo(r.r2.x, 0);
  expect(r.cb.x).toBeCloseTo(r.r3.x, 0);
  expect(r.cb2.x).toBeGreaterThan(r.cb1.x + r.cb1.w - 1);
  expect(r.cb.x).toBeGreaterThan(r.cb2.x + r.cb2.w - 1);
  expect(r.cb2.y).toBeCloseTo(r.cb1.y, 0);
  expect(r.cb.y).toBeCloseTo(r.cb1.y, 0);
  expect(r.cb1.y, 'the Block row is under the Ban row').toBeGreaterThan(r.b1.y + r.b1.h - 1);
  expect(r.cb.y + r.cb.h, 'Card Block stays on the Block row').toBeLessThanOrEqual(r.f1.y + 0.5);
  expect(r.a.x).toBeCloseTo(r.r3.x, 0);
  expect(r.a.y).toBeGreaterThan(r.k1.y + r.k1.h - 1);
  expect(
    r.groupBoxes[4]!.y + r.groupBoxes[4]!.h / 2,
    'the Tools group is centred on its row',
  ).toBeCloseTo(r.a.y + r.a.h / 2, -1);
  // The Growth rows: a tier a column, the same columns as above (Bargain Crafting has two), one under the other.
  for (const [a, b, c] of [
    [r.t1, r.t2, r.t3],
    [r.s1, r.s2, r.s3],
    [r.k1, r.k2, null],
  ] as const) {
    expect(a.x).toBeCloseTo(r.r1.x, 0);
    expect(b.x).toBeCloseTo(r.r2.x, 0);
    expect(b.x).toBeGreaterThan(a.x + a.w - 1);
    if (c) {
      expect(c.x).toBeCloseTo(r.r3.x, 0);
      expect(c.x).toBeGreaterThan(b.x + b.w - 1);
    }
  }
  expect(r.t1.y).toBeGreaterThan(r.d1.y + r.d1.h - 1);
  expect(r.s1.y).toBeGreaterThan(r.t1.y + r.t1.h - 1);
  expect(r.k1.y).toBeGreaterThan(r.s1.y + r.s1.h - 1);
  // The Scrap rows: a tier a column as above, and the rows one under the other.
  expect(r.f2.x).toBeGreaterThan(r.f1.x + r.f1.w - 1);
  expect(r.f3.x).toBeGreaterThan(r.f2.x + r.f2.w - 1);
  expect(r.h1.x).toBeCloseTo(r.r1.x, 0);
  expect(r.h2.x).toBeCloseTo(r.r2.x, 0);
  expect(r.h3.x).toBeCloseTo(r.r3.x, 0);
  expect(r.f1.y).toBeGreaterThan(r.cb1.y + r.cb1.h - 1);
  expect(r.h1.y).toBeGreaterThan(r.f1.y + r.f1.h - 1);
  // Left to right: group, branch names, nodes; none overlapping the next column.
  for (const b of r.branches) {
    expect(b.x).toBeGreaterThanOrEqual(r.groupBox.x + r.groupBox.w - 0.5);
    expect(b.x + b.w).toBeLessThanOrEqual(r.r1.x + 0.5);
  }
  // A tier a column, a branch a row.
  expect(r.r2.x).toBeGreaterThan(r.r1.x + r.r1.w - 1);
  expect(r.r3.x).toBeGreaterThan(r.r2.x + r.r2.w - 1);
  expect(r.b2.x).toBeCloseTo(r.r2.x, 0);
  expect(r.b1.x).toBeCloseTo(r.r1.x, 0);
  expect(r.b1.y).toBeGreaterThan(r.r1.y + r.r1.h - 1);
  // Phone touch spacing: nodes at least 8 px apart, a row's node 36 px or more across.
  if (phone) {
    expect(r.b1.y - (r.r1.y + r.r1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.cb1.y - (r.b1.y + r.b1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.f1.y - (r.cb1.y + r.cb1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.h1.y - (r.f1.y + r.f1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.c1.y - (r.h1.y + r.h1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.g1.y - (r.c1.y + r.c1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.d1.y - (r.g1.y + r.g1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.t1.y - (r.d1.y + r.d1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.s1.y - (r.t1.y + r.t1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.k1.y - (r.s1.y + r.s1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.a.y - (r.k1.y + r.k1.h)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.r2.x - (r.r1.x + r.r1.w)).toBeGreaterThanOrEqual(8 - 0.5);
    expect(r.r1.w, 'a node is 36 px or more across').toBeGreaterThanOrEqual(36);
  }
  // The detail panel (iPad landscape 1024x768 among them) is on screen whole and inside the dialog,
  // for the Gun Runner (the plated picture) and the last Finds node; on a phone the chart scrolls.
  if (!phone) {
    const view = page.viewportSize()!;
    for (const id of [
      'gun-runner-1',
      'draftsman-3',
      'swift-patrols-3',
      'bargain-crafting-2',
      'auto-combine',
      'bulk-upgrade',
      'auto-salvage',
      'auto-best-gun',
      'card-block',
    ]) {
      await page.locator(`#camp-panel-logistics [data-id="${id}"]`).click();
      const p = await page.evaluate(() => {
        const d = document
          .querySelector('#camp-panel-logistics .research-detail')!
          .getBoundingClientRect();
        const w = document
          .querySelector('#camp-panel-logistics')!
          .closest('.camp-dialog')!
          .getBoundingClientRect();
        return {
          d: [d.left, d.top, d.right, d.bottom] as number[],
          w: [w.left, w.top, w.right, w.bottom] as number[],
        };
      });
      expect(p.d[0]!, id).toBeGreaterThanOrEqual(Math.max(0, p.w[0]!) - 0.5);
      expect(p.d[1]!, id).toBeGreaterThanOrEqual(0);
      expect(p.d[2]!, id).toBeLessThanOrEqual(Math.min(view.width, p.w[2]!) + 0.5);
      expect(p.d[3]!, id).toBeLessThanOrEqual(Math.min(view.height, p.w[3]!) + 0.5);
    }
  }
}

/**
 * The status line after a purchase (the four phone pills leave it no room beside them on a narrow
 * sheet, so it drops under them): the whole sentence is on show, not clipped to an ellipsis, inside
 * the dialog and clear of the pills.
 */
async function checkStatus(page: Page): Promise<void> {
  await page.locator('#camp-panel-logistics [data-id="extra-ban-1"]').click();
  await page.locator('#camp-panel-logistics .research-go').click();
  await page.locator('.confirm-yes').click();
  const status = page.locator('.camp-dialog .research-status:visible');
  await expect(status).toContainText('Researched Extra Ban I');
  const r = await status.evaluate((e) => {
    const box = e.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(e);
    const words = [...range.getClientRects()].filter((w) => w.width > 0);
    const dialog = e.closest('.camp-dialog')!.getBoundingClientRect();
    const pills = [...e.closest('.camp-dialog')!.querySelectorAll('.camp-tab:not([hidden])')].map(
      (t) => t.getBoundingClientRect(),
    );
    const clear = (a: DOMRect, b: DOMRect): boolean =>
      a.right <= b.left + 0.5 ||
      a.left >= b.right - 0.5 ||
      a.bottom <= b.top + 0.5 ||
      a.top >= b.bottom - 0.5;
    return {
      clipped: e.scrollWidth > e.clientWidth + 1,
      inDialog:
        box.left >= dialog.left - 0.5 &&
        box.right <= dialog.right + 0.5 &&
        box.bottom <= dialog.bottom + 0.5,
      wordsInBox: words.every((w) => w.left >= box.left - 0.5 && w.right <= box.right + 0.5),
      overPills: words.some((w) => pills.some((p) => !clear(w as DOMRect, p))),
      text: e.textContent,
    };
  });
  expect(r.clipped, `"${r.text}" is not clipped`).toBe(false);
  expect(r.inDialog, 'the status is inside the dialog').toBe(true);
  expect(r.wordsInBox, 'its words are inside its box').toBe(true);
  expect(r.overPills, 'its words are clear of the pills').toBe(false);
}

/** Forces wider fonts, as on the Linux CI runners (Verdana, 0.03em letter-spacing). */
async function stress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** The Logistics group ids, top to bottom. */
const GROUPS: readonly string[] = TECH_GROUPS.map((g) => g.id);

/** Sets which Logistics groups are folded by pressing the group buttons (the real control), as a player does. */
async function setFolds(page: Page, folded: readonly string[]): Promise<void> {
  for (const id of GROUPS) {
    const button = page.locator(`#camp-panel-logistics .research-group[data-group="${id}"]`);
    const open = (await button.getAttribute('aria-expanded')) === 'true';
    if (open === folded.includes(id)) await button.click();
  }
  for (const id of GROUPS)
    await expect(
      page.locator(`#camp-panel-logistics .research-group[data-group="${id}"]`),
    ).toHaveAttribute('aria-expanded', String(!folded.includes(id)));
}

/**
 * The group buttons of the Logistics chart (ID-345), measured in the page: each inside the chart and its words
 * inside it; a folded group one short row (name, count and chevron on one line, across the chart); none over
 * another button, a branch name or a node; on a touch screen 44 px tall and 8 px or more from the next button.
 */
function measureGroups(arg: { phone: boolean; nodesOf: Record<string, string[]> }): {
  issues: string[];
  folded: number;
  texts: string[];
} {
  const { phone, nodesOf } = arg;
  const issues: string[] = [];
  const pane = document.querySelector<HTMLElement>('#camp-panel-logistics')!;
  type R = { x: number; y: number; w: number; h: number };
  const rect = (r: DOMRect): R => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const inside = (a: R, b: R): boolean =>
    a.x >= b.x - 0.5 &&
    a.y >= b.y - 0.5 &&
    a.x + a.w <= b.x + b.w + 0.5 &&
    a.y + a.h <= b.y + b.h + 0.5;
  const overlap = (a: R, b: R): number =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const gapOf = (a: R, b: R): number =>
    Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
  const chart = rect(pane.querySelector('.research-chart')!.getBoundingClientRect());
  const groups = [...pane.querySelectorAll<HTMLButtonElement>('.research-group')];
  const boxes = groups.map((g) => rect(g.getBoundingClientRect()));
  const others = [...pane.querySelectorAll<HTMLElement>('.research-node, .research-branch')].map(
    (e) => ({ what: e.dataset.id ?? e.textContent, box: rect(e.getBoundingClientRect()) }),
  );
  const nodeBoxes = others.filter(
    (o) => o.what && Object.values(nodesOf).some((l) => l.includes(o.what!)),
  );
  let folded = 0;
  groups.forEach((g, i) => {
    const id = g.dataset.group!;
    const box = boxes[i]!;
    const open = g.getAttribute('aria-expanded') === 'true';
    if (!open) folded++;
    if (g.tagName !== 'BUTTON') issues.push(`${id}: not a button`);
    if (box.w <= 0 || box.h <= 0) issues.push(`${id}: no size`);
    if (!inside(box, chart)) issues.push(`${id}: outside the chart`);
    const range = document.createRange();
    range.selectNodeContents(g);
    for (const w of [...range.getClientRects()].filter((w) => w.width > 0))
      if (!inside(rect(w), box)) issues.push(`${id}: words outside the button`);
    const text = g.querySelectorAll<HTMLElement>('.research-group-name, .research-group-count');
    const lineYs = [...text].flatMap((t) => {
      const r = document.createRange();
      r.selectNodeContents(t);
      return [...r.getClientRects()].filter((w) => w.width > 0).map((w) => w.y + w.height / 2);
    });
    const chevron = rect(g.querySelector('.research-group-chevron')!.getBoundingClientRect());
    if (!inside(chevron, box)) issues.push(`${id}: chevron outside the button`);
    if (!open) {
      // One short row: the words on a single line, the count in them, the chevron in the row, the row across the chart.
      if (Math.max(...lineYs) - Math.min(...lineYs) > 4)
        issues.push(`${id}: folded words on two lines`);
      if (!/ · \d+\/\d+$/.test(g.textContent ?? '')) issues.push(`${id}: no count`);
      if (box.w < chart.w - 12) issues.push(`${id}: the folded row is not across the chart`);
      if (box.h > 60) issues.push(`${id}: the folded row is ${box.h} px tall`);
    }
    if (g.getAttribute('aria-label') === null) issues.push(`${id}: no accessible name`);
    if (phone && box.h < 43.5) issues.push(`${id}: ${box.h} px tall under 44 on touch`);
    for (const o of others) if (overlap(box, o.box) > 0.25) issues.push(`${id} overlaps ${o.what}`);
    // ID-347: an open group's button is clear of the branch names beside it (8 px, 6 px in the phone shell),
    // measured to the words, not the label's box.
    if (open)
      for (const b of pane.querySelectorAll<HTMLElement>('.research-branch')) {
        const r = document.createRange();
        r.selectNodeContents(b);
        for (const w of [...r.getClientRects()].filter((w) => w.width > 0)) {
          if (w.y + w.height <= box.y || w.y >= box.y + box.h) continue;
          const clear = w.x - (box.x + box.w);
          if (clear < (phone ? 5.5 : 7.5))
            issues.push(`${id}: ${b.textContent} is ${clear.toFixed(1)} px from the button`);
        }
      }
    // A folded group has none of its nodes.
    const shown = nodeBoxes.filter((n) => nodesOf[id]!.includes(n.what!)).length;
    if (!open && shown > 0) issues.push(`${id}: folded but ${shown} nodes show`);
  });
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      if (overlap(boxes[i]!, boxes[j]!) > 0.25)
        issues.push(`${groups[i]!.dataset.group} overlaps ${groups[j]!.dataset.group}`);
      if (phone && gapOf(boxes[i]!, boxes[j]!) < 7.5)
        issues.push(
          `${groups[i]!.dataset.group} and ${groups[j]!.dataset.group} are under 8 px apart`,
        );
    }
  // On touch, a group button is 8 px or more from any node it sits near.
  if (phone)
    for (let i = 0; i < boxes.length; i++)
      for (const n of nodeBoxes)
        if (gapOf(boxes[i]!, n.box) < 7.5)
          issues.push(`${groups[i]!.dataset.group} and ${n.what} are under 8 px apart`);
  const ys = boxes.map((b) => b.y);
  if (ys.some((y, i) => i > 0 && y < ys[i - 1]!)) issues.push('the groups are out of order');
  return { issues, folded, texts: groups.map((g) => g.textContent ?? '') };
}

/** The nodes of each Logistics group, for the page-side measure. */
const NODES_OF: Record<string, string[]> = Object.fromEntries(
  TECH_GROUPS.map((g) => [
    g.id,
    tabNodes('logistics').filter((id) => g.branches.includes(TECH[id].branch)),
  ]),
);

/** The folds a test walks through: some, all, the first group alone, and Tools (the one-row group) alone. */
const FOLD_CASES: readonly (readonly string[])[] = [
  ['card-pick', 'finds'],
  GROUPS,
  ['card-pick'],
  ['tools'],
];

/**
 * ID-345: the Logistics groups collapse. For some folded, all folded and one folded, with the real fonts
 * and the forced wide ones: the chart is as clean as expanded (nothing cut off or overlapping, every
 * line on its node, the node count the expanded groups'), the group buttons are whole and 44 px and 8 px
 * apart on touch, and the panel is empty only when its node's group is folded. Then the keyboard (Enter and
 * Space, focus stays) and the remembered state across a reload.
 */
async function foldPass(page: Page, phone: boolean, wide: boolean): Promise<void> {
  {
    for (const folded of FOLD_CASES) {
      const what = `folded ${folded.join('+')}${wide ? ' (wide fonts)' : ''}`;
      await setFolds(page, folded);
      // A node of the first expanded group is on show to pick, so its panel is measured; none when all are folded.
      const openGroup = TECH_GROUPS.find((g) => !folded.includes(g.id));
      const expected = tabNodes('logistics').filter((id) =>
        TECH_GROUPS.some((g) => !folded.includes(g.id) && g.branches.includes(TECH[id].branch)),
      );
      if (openGroup) {
        const first = expected.find((id) => openGroup.branches.includes(TECH[id].branch))!;
        await page.locator(`#camp-panel-logistics [data-id="${first}"]`).click();
      }
      // (With every group folded there is no picture on show to wait for.)
      if (openGroup) await picturesLoaded(page);
      const report = await page.evaluate(measureChart, phone);
      expect(report.issues, what).toEqual([]);
      expect(report.nodes, `${what}: a node for each of the expanded groups`).toBe(expected.length);
      const edges = expected.reduce((n, id) => n + TECH[id].needs.length, 0);
      expect(report.lines, `${what}: a line for every prerequisite of an expanded group`).toBe(
        edges,
      );
      const groups = await page.evaluate(measureGroups, { phone, nodesOf: NODES_OF });
      expect(groups.issues, what).toEqual([]);
      expect(groups.folded, what).toBe(folded.length);
      // Every folded group says its count: the words the design gives ("Card pick · 4/8" for four of eight).
      for (const g of folded) expect(groups.texts[GROUPS.indexOf(g)], what).toMatch(/ · \d+\/\d+$/);
      // The panel: a node shows its panel; with every group folded it holds only the empty line.
      await expect(page.locator('#camp-panel-logistics .research-name')).toHaveCount(
        openGroup ? 1 : 0,
      );
    }
  }
  await setFolds(page, []);
}

/** The keyboard, a folding node's panel and the remembered state (ID-345). */
async function checkFolds(page: Page): Promise<void> {
  // The keyboard: Enter and Space toggle the focused group, and focus stays on its button.
  await setFolds(page, []);
  const tools = page.locator('#camp-panel-logistics .research-group[data-group="tools"]');
  await tools.focus();
  await page.keyboard.press('Enter');
  await expect(tools).toHaveAttribute('aria-expanded', 'false');
  await expect(tools).toBeFocused();
  await page.keyboard.press('Space');
  await expect(tools).toHaveAttribute('aria-expanded', 'true');
  await expect(tools).toBeFocused();
  // A selected node's group folding empties the panel; another group folding leaves it.
  await page.locator('#camp-panel-logistics [data-id="scrap-find-1"]').click();
  await expect(page.locator('#camp-panel-logistics .research-name')).toHaveText('Scrap Find I');
  await page.locator('#camp-panel-logistics .research-group[data-group="finds"]').click();
  await expect(page.locator('#camp-panel-logistics .research-name')).toHaveText('Scrap Find I');
  await page.locator('#camp-panel-logistics .research-group[data-group="scrap"]').click();
  await expect(page.locator('#camp-panel-logistics .research-name')).toHaveCount(0);
  await expect(page.locator('#camp-panel-logistics .research-none')).toBeVisible();
  // Remembered on this device across a reload; the game's save has no part in it.
  await setFolds(page, ['card-pick', 'growth']);
  const stored = await page.evaluate(() =>
    localStorage.getItem('idle-defender.logistics-collapsed'),
  );
  expect(JSON.parse(stored!)).toEqual({
    'card-pick': true,
    scrap: false,
    finds: false,
    growth: true,
    tools: false,
  });
  expect(await page.evaluate(() => localStorage.getItem('idle-defender.save'))).not.toContain(
    'logistics-collapsed',
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-logistics').click();
  for (const id of GROUPS)
    await expect(
      page.locator(`#camp-panel-logistics .research-group[data-group="${id}"]`),
    ).toHaveAttribute('aria-expanded', String(!['card-pick', 'growth'].includes(id)));
  // The first show leaves out a folded group's nodes: the panel is not a Card pick or a Growth node.
  await expect(
    page.locator('#camp-panel-logistics .research-node[aria-pressed="true"]'),
  ).toHaveCount(1);
  for (const folded of ['card-pick', 'growth'])
    for (const id of NODES_OF[folded]!)
      await expect(page.locator(`#camp-panel-logistics [data-id="${id}"]`)).toHaveCount(0);
  // Every group folded: the panel is the empty text.
  await page.evaluate(() =>
    localStorage.setItem(
      'idle-defender.logistics-collapsed',
      '{"card-pick":true,"scrap":true,"finds":true,"growth":true,"tools":true}',
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-logistics').click();
  await expect(page.locator('#camp-panel-logistics .research-none')).toHaveText(
    'Pick a node to see what it does.',
  );
  await expect(page.locator('#camp-panel-logistics .research-name')).toHaveCount(0);
  // A hostile stored value reads as every group expanded.
  await page.evaluate(() =>
    localStorage.setItem('idle-defender.logistics-collapsed', '{"scrap":"yes","bogus":true}'),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-logistics').click();
  for (const id of GROUPS)
    await expect(
      page.locator(`#camp-panel-logistics .research-group[data-group="${id}"]`),
    ).toHaveAttribute('aria-expanded', 'true');
}

async function check(
  page: Page,
  tab: Tab,
  width: number,
  height: number,
  phone: boolean,
): Promise<void> {
  const looks: Look[] = [];
  const extra: Page[] = [];
  try {
    for (let seed = 0; seed < SEEDS[tab].length; seed++) {
      const p = await pageFor(page, seed, phone);
      extra.push(p);
      await open(p, tab, width, height, seed);
      const report = await p.evaluate(measureChart, phone);
      expect(report.issues, `seed ${seed}`).toEqual([]);
      // The Skills chart adds the free Airstrike's tile and a line from it to each of its tier I nodes.
      const fixed = tab === 'skills' ? 1 : 0;
      expect(report.nodes, 'a picture and a box for every node of the tab').toBe(
        tabNodes(tab).length + fixed,
      );
      const edges = tabNodes(tab).reduce((n, id) => n + TECH[id].needs.length, 0);
      expect(report.lines, 'a line for every prerequisite').toBe(edges + fixed * 2);
      looks.push(...report.looks);
      // Every node has exactly one picture, with an empty alt (the words are the name).
      const alts = await p
        .locator(`#camp-panel-${tab} .research-node .research-art-img`)
        .evaluateAll((imgs) => imgs.map((i) => i.getAttribute('alt')));
      expect(alts).toEqual(
        [...tabNodes(tab), ...(tab === 'skills' ? ['airstrike'] : [])].map(() => ''),
      );
      if (tab === 'skills') await checkTabs(p, tab, phone);
      if (tab === 'grades') {
        await checkPlates(p);
        await checkTabs(p, tab, phone);
      }
      if (tab === 'logistics') {
        await checkTabs(p, tab, phone);
        await checkLogistics(p, phone);
        await foldPass(p, phone, false);
      }
      // Picking another node moves the panel's picture to it, in that node's state.
      const last = p.locator(`#camp-panel-${tab} .research-node`).last();
      await last.click();
      const state = await last.getAttribute('data-state');
      await expect(p.locator(`#camp-panel-${tab} .research-detail .research-art`)).toHaveAttribute(
        'data-state',
        state!,
      );
      // The panel was drawn again: its picture has to load before it is measured.
      await picturesLoaded(p);
      const again = await p.evaluate(measureChart, phone);
      expect(again.issues, 'after picking the last node').toEqual([]);
      // Wider (Linux, CI) fonts: the full names still fit their two lines, nothing outside a node.
      if (tab === 'logistics') {
        await stress(p);
        const wide = await p.evaluate(measureChart, phone);
        expect(wide.issues, 'with wider fonts').toEqual([]);
        // The group buttons, expanded (ID-345), then the folded states.
        const groups = await p.evaluate(measureGroups, { phone, nodesOf: NODES_OF });
        expect(groups.issues, 'the group buttons, expanded').toEqual([]);
        await foldPass(p, phone, true);
      }
    }
    checkStates(looks, tab);
    if (tab === 'logistics') {
      await checkStatus(page);
      await checkFolds(page);
    }
  } finally {
    for (const p of extra) if (p !== page) await p.context().close();
  }
}

for (const [name, width, height] of SHAPES) {
  for (const tab of ['upgrades', 'kit', 'skills', 'grades', 'logistics'] as const) {
    test(`Research node art, ${tab} tab, ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, tab, width, height, false);
    });
  }
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    for (const tab of ['upgrades', 'kit', 'skills', 'grades', 'logistics'] as const) {
      test(`Research node art, ${tab} tab, ${name} ${width}x${height}`, async ({ page }) => {
        await check(page, tab, width, height, true);
      });
    }
  }
});

test.describe('the Research window fits without a scroll', () => {
  for (const [width, height] of NO_SCROLL) {
    for (const tab of ['upgrades', 'kit', 'skills', 'grades', 'logistics'] as const) {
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
        // The body does not hide a row behind its edge: the last node is inside the body's box, in the
        // normal and the wider (Linux) fonts (ID-345, boxes only).
        for (const wide of [false, true]) {
          if (wide)
            await page.evaluate(() => {
              const sheet = new CSSStyleSheet();
              sheet.replaceSync(
                '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
              );
              document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            });
          const body = await box(`.research-body:not([hidden])`);
          const node = await box(`#camp-panel-${tab} .research-node >> nth=-1`);
          expect(
            inside(node, body),
            `${wide ? 'wide fonts: ' : ''}the last node ${fmt(node)} is inside the body ${fmt(body)}`,
          ).toBe(true);
        }
      });
    }
  }
});

// ID-345: with only the Tools group folded the chart is eleven rows and one head row, and must not scroll the
// body or push the panel off the dialog (the 54 px folded rule once out-weighed the 50 px short-window rule).
test.describe('the Research window fits with only Tools folded', () => {
  const SHAPES: readonly [string, number, number, boolean][] = [
    ['desktop 1280x800', 1280, 800, false],
    ['desktop 1024x768', 1024, 768, false],
    ['iPad landscape 1024x768', 1024, 768, true],
    ['iPad portrait 768x1024', 768, 1024, true],
  ];
  for (const [name, width, height, touch] of SHAPES) {
    test.describe(name, () => {
      test.use({ hasTouch: touch, isMobile: touch });
      test(`Tools folded fits ${name}`, async ({ page }) => {
        await open(page, 'logistics', width, height);
        await page.locator('#camp-panel-logistics .research-group[data-group="tools"]').click();
        const box = async (selector: string): Promise<Box> => {
          const b = (await page.locator(selector).boundingBox())!;
          return { x: b.x, y: b.y, w: b.width, h: b.height };
        };
        for (const wide of [false, true]) {
          if (wide)
            await page.evaluate(() => {
              const sheet = new CSSStyleSheet();
              sheet.replaceSync(
                '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
              );
              document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            });
          const what = wide ? 'wide fonts: ' : '';
          const view = { x: 0, y: 0, w: width, h: height };
          const dialog = await box('.camp-dialog:visible');
          const body = await box('.research-body:not([hidden])');
          const last = await box('#camp-panel-logistics .research-node >> nth=-1');
          const tools = await box('#camp-panel-logistics .research-group[data-group="tools"]');
          const detail = await box('#camp-panel-logistics .research-detail');
          expect(inside(dialog, view), `${what}the dialog ${fmt(dialog)} is on screen`).toBe(true);
          expect(
            inside(last, body),
            `${what}the last node ${fmt(last)} is in the body ${fmt(body)}`,
          ).toBe(true);
          expect(
            inside(tools, body),
            `${what}the Tools row ${fmt(tools)} is in the body ${fmt(body)}`,
          ).toBe(true);
          expect(
            inside(detail, dialog),
            `${what}the panel ${fmt(detail)} is in the dialog ${fmt(dialog)}`,
          ).toBe(true);
        }
      });
    });
  }
});
