/// <reference types="node" />
// ID-305: the Legendary (orange) and Mythic (red) gun grades on every surface that shows a gun, in
// real Chromium on the built game, muted, from seeded saves, at desktop 16:10, 16:9, 21:9, iPad and
// phone sizes: Weapons slots, names and the combine counter, the Roster's plate, slot and picker, the
// result screen's gun chip and the World map's found gun. Per surface: the computed colour is the
// token, the grade is at least 25 CIE76 units from Relic's and Rusty's, the pip shows 4 or 5 stars
// inside its tile, the frame is inside its parent, and the grade word is not clipped.
//
// Real state where the game can make it: the result chips come from a real win (the debug panel's
// Win on a horde seed found by scanning the game's own squadDrop for a Legendary / a Mythic).
// The World map cannot: a patrol finds only base-rarity guns (core/scout.ts rolls through
// rollSquadGun with the base weights), so no save can hold a graded found gun. That test takes a
// real seeded report and adds the two list items (same markup as ui/mapview.ts) to its Found list.
//
// New drop seeds: the seeds below hold only while the drop tables, the horde seed stream and the
// RNG order of gun() in base() stay as they are. When "the real win drops a ... gun" fails, scan
// again: in a throwaway vitest file under src/core, decode this save (decodeSave(encodeSave(base())))
// and for each seed s call startSquadHorde(game, s, now, horde), set outcome 'won', and take
// squadDrop(game, thatHorde); keep the first seed whose weapon or bonus is 'legendary' (horde 51)
// or 'mythic' (a boss horde: 50). Delete the file after.
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { rollWeapon, type OwnedWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import type { Rarity, WeaponId } from '../src/core/data.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { sendMapPatrol, withMap } from '../src/core/scout.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, inside, type Box } from './helpers.ts';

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
  ['phone landscape 667', 667, 375],
];

const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);

/** Every context a test opened, closed after it whether it passed or not. */
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  for (const c of opened.splice(0)) await c.close().catch(() => undefined);
});
let n = 0;
const gun = (uid: string, base: WeaponId, rarity: Rarity): OwnedWeapon =>
  rollWeapon(createRng(++n), uid, base, rarity);
const held = (i: number, g: OwnedWeapon) => ({
  ...recruit(i),
  loadout: { primary: g, secondary: null, item: null },
});
const BOTH: TechId[] = ['grade-legendary', 'grade-mythic'];

/** Normal 51 and Nightmare 51 beaten, both grades researched: every grade gun can be held and stashed. */
function base(): GameState {
  // The same guns on every call (ID-326: CI runs these tests in any order, sharded).
  n = 0;
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 51,
    modes: { nightmare: 51 },
    tech: BOTH,
    stock: { ...g.stock, scrap: 3000 },
    roster: [
      held(1, gun('h1', 'rifle', 'legendary')),
      held(2, gun('h2', 'sniper', 'mythic')),
      held(3, gun('h3', 'smg', 'relic')),
    ],
    camp: { ...g.camp, recruits: 3 },
    armoury: [
      gun('h10', 'assault', 'mythic'),
      gun('h11', 'smg', 'legendary'),
      gun('h12', 'smg', 'legendary'),
      gun('h13', 'smg', 'legendary'),
      gun('h14', 'rifle', 'legendary'),
      gun('h15', 'lmg', 'relic'),
      gun('h16', 'lmg', 'relic'),
      gun('h17', 'sniper', 'prototype'),
      gun('h18', 'smg', 'rusty'),
      gun('h19', 'rifle', 'military'),
      gun('h20', 'rifle', 'common'),
      gun('h21', 'sniper', 'mythic'),
    ],
  };
}
function save(g: GameState): string {
  const raw = encodeSave(g, T0);
  const back = decodeSave(raw);
  if (!back) throw new Error('save rejected');
  // A grade gun the reader dropped would make a test pass on nothing.
  expect(back.game.armoury.map((w) => w.rarity)).toEqual(g.armoury.map((w) => w.rarity));
  return raw;
}
const GUNS = save(base());

/** Horde seeds found by scanning the game's own squadDrop on this save (see the header). */
const LEGENDARY_DROP = { horde: 51, seed: 455 };
const MYTHIC_DROP = { horde: 50, seed: 400 };

async function open(
  browser: Browser,
  raw: string,
  width: number,
  height: number,
  touch: boolean,
  how: { debug?: boolean; clock?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
    // The config's port (playwright.config.ts): E2E_PORT, else 4399.
    baseURL: `http://localhost:${Number(process.env.E2E_PORT) || 4399}`,
  });
  opened.push(ctx);
  const page = await ctx.newPage();
  if (how.clock) await page.clock.install({ time: T0 });
  await page.addInitScript((r) => {
    localStorage.setItem('idle-defender.mute', '1');
    localStorage.setItem('idle-defender.how-to-seen', '1');
    localStorage.setItem('idle-defender.airstrike-hint-seen', '1');
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      location.search.includes('debug') ? 'idle-defender.debug.save' : 'idle-defender.save',
      r,
    );
  }, raw);
  await page.goto(how.debug ? '/?debug=1' : '/');
  await expect(page.locator('.intro-title-page')).toBeVisible();
  await page.waitForFunction(() => {
    const a = document.querySelector<HTMLImageElement>('.intro-art.intro-art-on');
    return !!a && a.complete && a.naturalWidth > 0;
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('.research-button').waitFor();
  return page;
}

/** Every <img> under `selector` has loaded, so a tile's size is final. */
const imagesLoaded = (page: Page, selector: string) =>
  page.waitForFunction(
    (s) => {
      const l = [...document.querySelectorAll<HTMLImageElement>(s)];
      return l.length > 0 && l.every((i) => i.complete && i.naturalWidth > 0);
    },
    selector,
    { timeout: 10_000 },
  );

// --- colour -----------------------------------------------------------------------------------

const rgbOf = (css: string): [number, number, number] => {
  const m = css.match(/[\d.]+/g)!.map(Number);
  return [m[0]!, m[1]!, m[2]!];
};
/** CIE76 colour distance between two CSS colours (D65, sRGB). */
function deltaE(a: string, b: string): number {
  const lab = (css: string): [number, number, number] => {
    const [r, g, bl] = rgbOf(css).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    const x = (0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    const z = (0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883;
    const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** A token's computed colour, as rgb(). */
const token = (page: Page, name: string): Promise<string> =>
  page.evaluate((t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);

interface Colours {
  legendary: string;
  mythic: string;
  relic: string;
  rusty: string;
  slotLegendary: string;
  slotMythic: string;
  ready: string;
}
const colours = async (page: Page): Promise<Colours> => ({
  legendary: await token(page, '--rarity-legendary'),
  mythic: await token(page, '--rarity-mythic'),
  relic: await token(page, '--rarity-relic'),
  rusty: await token(page, '--rarity-rusty'),
  slotLegendary: await token(page, '--slot-legendary'),
  slotMythic: await token(page, '--slot-mythic'),
  ready: await token(page, '--color-ready'),
});

/** The grades read apart from Relic and Rusty (the tokens, and the frame and fill as drawn). */
function distinct(c: Colours): void {
  for (const [grade, hue] of [
    ['legendary', c.legendary],
    ['mythic', c.mythic],
  ] as const) {
    expect(deltaE(hue, c.relic), `${grade} from Relic`).toBeGreaterThanOrEqual(25);
    expect(deltaE(hue, c.rusty), `${grade} from Rusty`).toBeGreaterThanOrEqual(25);
  }
  expect(deltaE(c.legendary, c.mythic), 'Legendary from Mythic').toBeGreaterThanOrEqual(25);
}

// --- what one gun's tile shows ----------------------------------------------------------------

interface Facts {
  found: boolean;
  rarity: string | null;
  border: string;
  borderLeft: string;
  fill: string;
  colour: string;
  shadow: string;
  outline: string;
  box: Box;
  parent: Box;
  /** The element's text lines, each inside the element's own box. */
  textInside: boolean;
  pip: null | {
    text: string;
    stars: string | null;
    hidden: string | null;
    box: Box;
    visible: boolean;
  };
}

/** Everything measured on the first element at `selector`, scrolled into view first. */
function factsOf(page: Page, selector: string, parentSelector: string): Promise<Facts> {
  return page.evaluate(
    ([sel, parentSel]) => {
      const el = document.querySelector<HTMLElement>(sel!);
      const none = {
        found: false,
        rarity: null,
        border: '',
        borderLeft: '',
        fill: '',
        colour: '',
        shadow: '',
        outline: '',
        box: { x: 0, y: 0, w: 0, h: 0 },
        parent: { x: 0, y: 0, w: 0, h: 0 },
        textInside: false,
        pip: null,
      };
      if (!el) return none;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const box = (r: DOMRect) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
      const cs = getComputedStyle(el);
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = el.getBoundingClientRect();
      const lines = [...range.getClientRects()].filter((q) => q.width > 0 && q.height > 0);
      const p = el.querySelector<HTMLElement>('.grade-pip');
      const parent = (parentSel ? el.closest(parentSel) : el.parentElement) ?? document.body;
      let pip = null;
      if (p) {
        const pc = getComputedStyle(p);
        const pr = p.getBoundingClientRect();
        pip = {
          text: p.textContent ?? '',
          stars: p.dataset.stars ?? null,
          hidden: p.getAttribute('aria-hidden'),
          box: box(pr),
          visible:
            pr.width > 0 &&
            pr.height > 0 &&
            pc.visibility === 'visible' &&
            pc.display !== 'none' &&
            Number(pc.opacity) === 1,
        };
      }
      return {
        found: true,
        rarity: el.dataset.rarity ?? null,
        border: cs.borderTopColor,
        borderLeft: cs.borderLeftColor,
        fill: cs.backgroundColor,
        colour: cs.color,
        shadow: cs.boxShadow,
        outline: cs.outlineStyle,
        box: box(r),
        parent: box(parent.getBoundingClientRect()),
        // A box that does not clip (overflow visible) may have glyphs taller than its line box
        // with CI's Linux fonts (line-height 1.15) without hiding anything: its text is then held
        // to the parent instead. A clipping box holds its text to itself.
        textInside: lines.every((q) => {
          const b = cs.overflow === 'visible' ? parent.getBoundingClientRect() : r;
          return (
            q.x >= b.x - 0.5 &&
            q.right <= b.right + 0.5 &&
            q.y >= b.y - 0.5 &&
            q.bottom <= b.bottom + 0.5
          );
        }),
        pip,
      };
    },
    [selector, parentSelector],
  );
}

/** The pip: 4 or 5 stars as text, hidden from screen readers, shown, near or inside its tile and on screen. */
function checkPip(f: Facts, stars: number, label: string, slack = 0): void {
  expect(f.pip, `${label} has a pip`).not.toBeNull();
  const pip = f.pip!;
  expect(pip.text, `${label} pip text`).toBe('★'.repeat(stars));
  expect(pip.stars).toBe(String(stars));
  expect(pip.hidden).toBe('true');
  expect(pip.visible, `${label} pip is shown`).toBe(true);
  const room = {
    x: f.box.x - slack,
    y: f.box.y - slack,
    w: f.box.w + 2 * slack,
    h: f.box.h + 2 * slack,
  };
  expect(inside(pip.box, room), `${label} pip ${fmt(pip.box)} is in its tile ${fmt(f.box)}`).toBe(
    true,
  );
}

const BOXES = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// --- the tests --------------------------------------------------------------------------------

async function weapons(page: Page): Promise<void> {
  await page.locator('.inv-button').first().click();
  await imagesLoaded(page, '.inv-slot img');
  const c = await colours(page);
  distinct(c);
  const dialog = '.camp-dialog:not([hidden])';
  for (const [grade, stars, hue, fill] of [
    ['legendary', 4, c.legendary, c.slotLegendary],
    ['mythic', 5, c.mythic, c.slotMythic],
  ] as const) {
    const sel = `.inv-slot[data-rarity="${grade}"][data-key^="stash:"]`;
    const f = await factsOf(page, sel, dialog);
    expect(f.found, `a ${grade} stash slot`).toBe(true);
    expect(f.border, `${grade} frame is its token`).toBe(hue);
    expect(f.fill, `${grade} fill is its slot colour`).toBe(fill);
    checkPip(f, stars, `${grade} slot`);
    expect(inside(f.box, f.parent), `${grade} slot is inside the Weapons dialog`).toBe(true);
    // A shadow second cue: the glow, and for Mythic the second frame (two inset rings).
    expect(f.shadow).toContain(hue);
    if (grade === 'mythic') expect(f.shadow.match(/inset/g)!.length).toBeGreaterThanOrEqual(3);
    // The pip clears the corner plates (dmg/s and class).
    const plates = await page.evaluate((s) => {
      const slot = document.querySelector(s)!;
      return ['.inv-slot-badge', '.class-badge', '.inv-slot-level'].flatMap((q) => {
        const e = slot.querySelector(q);
        if (!e) return [];
        const r = e.getBoundingClientRect();
        return [{ q, x: r.x, y: r.y, w: r.width, h: r.height }];
      });
    }, sel);
    for (const p of plates)
      expect(BOXES(f.pip!.box, p), `pip over ${p.q}`).toBeLessThanOrEqual(0.5);
  }
  // Relic and Rusty frames are not the grades'.
  const relic = await factsOf(page, '.inv-slot[data-rarity="relic"]', dialog);
  const rusty = await factsOf(page, '.inv-slot[data-rarity="rusty"]', dialog);
  const leg = await factsOf(page, '.inv-slot[data-rarity="legendary"]', dialog);
  const myth = await factsOf(page, '.inv-slot[data-rarity="mythic"]', dialog);
  for (const g of [leg, myth])
    for (const other of [relic, rusty]) {
      expect(deltaE(g.border, other.border), 'frame from Relic or Rusty').toBeGreaterThanOrEqual(
        25,
      );
      expect(deltaE(g.fill, other.fill), 'fill from Relic or Rusty').toBeGreaterThanOrEqual(12);
    }
  expect(relic.pip, 'no pip below Legendary').toBeNull();

  // The name and rarity line of a selected gun, and the combine counter.
  for (const [grade, word, hue] of [
    ['legendary', 'Legendary', c.legendary],
    ['mythic', 'Mythic', c.mythic],
  ] as const) {
    await page.locator(`.inv-slot[data-rarity="${grade}"][data-key^="stash:"]`).first().click();
    for (const q of ['.inv-name', '.inv-rarity']) {
      const f = await factsOf(page, `.inv-details ${q}[data-rarity="${grade}"]`, '.inv-details');
      expect(f.found, `${grade} ${q}`).toBe(true);
      expect(f.colour, `${grade} ${q} colour is its token`).toBe(hue);
      expect(f.textInside, `${grade} ${q} text is not clipped`).toBe(true);
      expect(inside(f.box, f.parent), `${grade} ${q} is inside the details`).toBe(true);
    }
    const name = await page
      .locator(`.inv-details .inv-name[data-rarity="${grade}"]`)
      .first()
      .innerText();
    expect(name, 'the grade is named in words').toContain(word);
    const count = await factsOf(page, '.inv-details .inv-combine-count', '.inv-details');
    expect(count.found).toBe(true);
    expect(count.textInside, 'the combine counter is not clipped').toBe(true);
    expect(inside(count.box, count.parent), 'the counter is inside the details').toBe(true);
  }
  // A Relic set short of three: the Legendary it makes is named in orange.
  await page.locator('.inv-slot[data-rarity="relic"][data-key^="stash:"]').first().click();
  const legMakes = await factsOf(
    page,
    '.inv-details .inv-combine-count .inv-combine-next',
    '.inv-details',
  );
  expect(legMakes.found, 'the counter names the gun it makes').toBe(true);
  expect(legMakes.rarity).toBe('legendary');
  expect(legMakes.colour, 'the made Legendary is orange').toBe(c.legendary);
  expect(legMakes.textInside).toBe(true);
  // A ready Legendary set: its counter names the Mythic it makes, and its ring keeps the glow.
  await page.locator('.inv-slot[data-ready="true"]').first().click();
  const counter = await page.locator('.inv-details .inv-combine-count').first().innerText();
  expect(counter).toMatch(/Legendary SMG: 3 in stash · 3 make a Mythic SMG/);
  const mythMakes = await factsOf(
    page,
    '.inv-details .inv-combine-count .inv-combine-next',
    '.inv-details',
  );
  expect(mythMakes.rarity).toBe('mythic');
  expect(mythMakes.colour, 'the made Mythic is red').toBe(c.mythic);
  const ready = await factsOf(page, '.inv-slot[data-ready="true"]', '.camp-dialog');
  expect(ready.shadow, 'the ready ring').toContain(c.ready);
  expect(ready.shadow, 'the Legendary glow stays under the ring').toContain(c.legendary);
  expect(ready.pip?.text).toBe('★★★★');

  // Mythic selected: its selection outline is outside, its second frame still inside.
  await page.locator('.inv-slot[data-rarity="mythic"][data-key^="stash:"]').first().click();
  const sel = await factsOf(
    page,
    '.inv-slot[aria-pressed="true"][data-rarity="mythic"]',
    '.camp-dialog',
  );
  expect(sel.found, 'the Mythic slot is selected').toBe(true);
  expect(sel.outline, 'selected: an outline').not.toBe('none');
  expect(
    sel.shadow.match(/inset/g)!.length,
    'selected: the Mythic frame stays',
  ).toBeGreaterThanOrEqual(3);
  expect(sel.shadow).toContain(c.mythic);
  expect(sel.border).toBe(c.mythic);
  // Ready ring and the Mythic frame together (no Mythic set combines, so the state is forced): the ring does not replace the frame.
  const forced = await page.evaluate(() => {
    const e = document.querySelector<HTMLElement>(
      '.inv-slot[data-rarity="mythic"][data-key^="stash:"]',
    )!;
    e.dataset.ready = 'true';
    const s = getComputedStyle(e).boxShadow;
    delete e.dataset.ready;
    return s;
  });
  expect(forced, 'ring and Mythic frame together').toContain(c.ready);
  expect(forced).toContain(c.mythic);
  expect(forced.match(/inset/g)!.length).toBeGreaterThanOrEqual(3);
  // Mythic: no Combine button, only the words.
  await expect(page.locator('.inv-details .inv-combine-button')).toHaveCount(0);
  await expect(page.locator('.inv-details .inv-combine-count')).toHaveText(
    'A Mythic gun is the best there is: it can’t be combined',
  );
  await expect(page.locator('.inv-details .inv-combine-ghost')).toBeHidden();
  // The Squad row: the held Legendary and Mythic carry the grade too.
  for (const grade of ['legendary', 'mythic']) {
    const f = await factsOf(
      page,
      `[aria-label="Squad"] .inv-slot[data-rarity="${grade}"]`,
      '.camp-dialog',
    );
    expect(f.found, `a held ${grade} slot`).toBe(true);
    expect(f.border).toBe(grade === 'legendary' ? c.legendary : c.mythic);
    expect(f.pip).not.toBeNull();
  }
}

async function roster(page: Page, touch: boolean): Promise<void> {
  await page.locator('.roster-button').first().click();
  await imagesLoaded(page, '.rv-tab-gun img');
  const c = await colours(page);
  const dialog = '.camp-dialog:not([hidden])';
  // The squad cards' gun plates: the grade's fill, the pip inside the plate.
  for (const [grade, stars, fill] of [
    ['legendary', 4, c.slotLegendary],
    ['mythic', 5, c.slotMythic],
  ] as const) {
    const f = await factsOf(page, `.rv-tab .rv-gico[data-rarity="${grade}"]`, '.rv-tab');
    expect(f.found, `a ${grade} card plate`).toBe(true);
    expect(f.fill, `${grade} plate is its slot colour`).toBe(fill);
    checkPip(f, stars, `${grade} card plate`);
    expect(inside(f.box, f.parent), `${grade} plate is inside its card`).toBe(true);
    // Every star shows: each one inside the plate, none under the class badge or the card's DPS.
    const stars5 = await page.evaluate((g) => {
      const plate = document.querySelector(`.rv-tab .rv-gico[data-rarity="${g}"]`)!;
      const tab = plate.closest('.rv-tab')!;
      const pip = plate.querySelector('.grade-pip')!;
      const text = pip.firstChild as Text;
      const pr = plate.getBoundingClientRect();
      const others = [...tab.querySelectorAll('.class-badge, .rv-tab-dps, .rv-tab-pw')].map((e) =>
        e.getBoundingClientRect(),
      );
      return [...text.data].map((_, i) => {
        const range = document.createRange();
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getBoundingClientRect();
        const inPlate =
          r.left >= pr.left - 0.5 &&
          r.right <= pr.right + 0.5 &&
          r.top >= pr.top - 0.5 &&
          r.bottom <= pr.bottom + 0.5;
        const covered = others.some(
          (o) =>
            Math.min(r.right, o.right) - Math.max(r.left, o.left) > 0.5 &&
            Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 0.5,
        );
        return { inPlate, covered };
      });
    }, grade);
    expect(stars5.length, `${grade} card shows ${stars} stars`).toBe(stars);
    expect(
      stars5.every((x) => x.inPlate),
      `${grade} stars are inside the plate`,
    ).toBe(true);
    expect(
      stars5.some((x) => x.covered),
      `${grade} stars are not under the class badge`,
    ).toBe(false);
  }
  // Open Ivan's card (a tap on a phone) for the held-gun slot.
  if (touch) await page.locator('.rv-tab').first().click();
  const slot = await factsOf(page, '.rv-slot[data-rarity="legendary"]', dialog);
  expect(slot.found, 'the held Legendary slot').toBe(true);
  expect(slot.borderLeft, 'slot edge is the slot colour').toBe(c.slotLegendary);
  expect(slot.shadow, 'slot glow').toContain(c.legendary);
  const icon = await factsOf(page, '.rv-slot[data-rarity="legendary"] .rv-gico', '.rv-slot');
  checkPip(icon, 4, 'slot plate');
  const name = await factsOf(page, '.rv-slot-name[data-rarity="legendary"]', '.rv-slot');
  expect(name.colour, 'slot name is its token').toBe(c.legendary);
  expect(name.textInside, 'the Legendary word is not clipped').toBe(true);
  expect(
    name.found && (await page.locator('.rv-slot-name[data-rarity="legendary"]').innerText()),
  ).toContain('Legendary');
  // The picker: Mythic and Legendary tiles.
  await page.locator('.rv-slot').first().click();
  await page.locator('.rv-grid').waitFor();
  for (const [grade, stars, hue, fill] of [
    ['mythic', 5, c.mythic, c.slotMythic],
    ['legendary', 4, c.legendary, c.slotLegendary],
  ] as const) {
    const t = await factsOf(page, `.rv-tile[data-rarity="${grade}"]`, '.rv-grid');
    expect(t.found, `a ${grade} tile`).toBe(true);
    expect(t.border, `${grade} tile edge is its slot colour`).toBe(fill);
    expect(t.shadow).toContain(hue);
    // The pip sits under the Power change, in the room above the tile's words.
    checkPip(t, stars, `${grade} tile`);
    const ty = await factsOf(page, `.rv-tile[data-rarity="${grade}"] .rv-ty`, '.rv-tile');
    expect(ty.colour, `${grade} tile's name is its token`).toBe(hue);
    expect(
      inside(t.box, t.parent) || BOXES(t.box, t.parent) > 0,
      `${grade} tile is in the grid`,
    ).toBe(true);
    // The pip leaves the tile's own words alone (a few px of the row above is the most).
    const over = await page.evaluate((s) => {
      const tile = document.querySelector(s)!;
      const pip = tile.querySelector('.grade-pip')!.getBoundingClientRect();
      let worst = 0;
      for (const e of tile.querySelectorAll('.rv-d, .rv-ty, .rv-pw, .rv-dps')) {
        const range = document.createRange();
        range.selectNodeContents(e);
        for (const r of range.getClientRects())
          worst = Math.max(
            worst,
            Math.max(0, Math.min(r.right, pip.right) - Math.max(r.left, pip.left)) *
              Math.max(0, Math.min(r.bottom, pip.bottom) - Math.max(r.top, pip.top)),
          );
      }
      return worst;
    }, `.rv-tile[data-rarity="${grade}"]`);
    expect(over, `${grade} pip over the tile's words`).toBeLessThanOrEqual(0.5);
  }
  const relicTile = await factsOf(page, '.rv-tile[data-rarity="relic"]', '.rv-grid');
  expect(relicTile.pip).toBeNull();
  expect(
    deltaE(
      (await factsOf(page, '.rv-tile[data-rarity="mythic"]', '.rv-grid')).border,
      relicTile.border,
    ),
  ).toBeGreaterThanOrEqual(12);
}

async function result(
  browser: Browser,
  w: number,
  h: number,
  touch: boolean,
  drop: { horde: number; seed: number },
  grade: 'legendary' | 'mythic',
): Promise<void> {
  const page = await open(browser, GUNS, w, h, touch, { debug: true });
  await page.locator('.debug-badge').click();
  await page.getByLabel('Horde', { exact: true }).fill(String(drop.horde));
  await page.getByLabel('Seed', { exact: true }).fill(String(drop.seed));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // Win works only in a fight: wait for the panel to say so, not for a time.
  const win = page.getByRole('button', { name: 'Win', exact: true });
  await expect(win).toBeEnabled();
  await win.click();
  const sel = `.tile.gun-chip[data-rarity="${grade}"]`;
  await expect(
    page.locator(sel),
    `the real win drops a ${grade} gun (horde ${drop.horde}, seed ${drop.seed})`,
  ).toHaveCount(1, { timeout: 15_000 });
  await imagesLoaded(page, '.gun-chip img');
  await page
    .locator('.debug-panel')
    .evaluate((e) => ((e as HTMLElement).hidden = true))
    .catch(() => 0);
  const c = await colours(page);
  distinct(c);
  const hue = grade === 'legendary' ? c.legendary : c.mythic;
  const f = await factsOf(page, sel, '.gun-row');
  expect(f.border, `${grade} chip frame is its token`).toBe(hue);
  expect(f.shadow, 'chip glow').toContain(hue);
  if (grade === 'mythic') expect(f.shadow.match(/inset/g)!.length).toBeGreaterThanOrEqual(3);
  checkPip(f, grade === 'legendary' ? 4 : 5, `${grade} chip`);
  expect(
    inside(f.box, f.parent),
    `${grade} chip ${fmt(f.box)} is inside its row ${fmt(f.parent)}`,
  ).toBe(true);
  const icon = await factsOf(page, `${sel} .tile-icon`, sel);
  expect(icon.border, 'chip plate border').toBe(hue);
  expect(icon.fill, 'chip plate fill').toBe(grade === 'legendary' ? c.slotLegendary : c.slotMythic);
  // The grade word is in the chip's name or its details; the name is not clipped or the pip shows.
  const text = await factsOf(page, `${sel} .gun-chip-text`, sel);
  expect(text.textInside || f.pip!.visible, 'the name is not clipped, or the pip shows').toBe(true);
  expect(f.pip!.visible).toBe(true);
  await page.locator(sel).click();
  const word = grade === 'legendary' ? 'Legendary' : 'Mythic';
  // The details name the grade in words (the chip itself shows the gun and level, the pip and frame).
  await expect(page.locator('.gun-details')).toContainText(word);
  const details = await factsOf(page, '.gun-details-name', '.gun-details');
  expect(details.textInside).toBe(true);
  // A chip beside it that is no grade has no pip.
  const others = await page
    .locator('.tile.gun-chip:not([data-rarity="legendary"]):not([data-rarity="mythic"]) .grade-pip')
    .count();
  expect(others).toBe(0);
  await page.context().close();
}

async function mapFound(browser: Browser, w: number, h: number, touch: boolean): Promise<void> {
  const b = base();
  const g0 = withMap(
    { ...b, reserve: [recruit(4), recruit(5)], camp: { ...b.camp, recruits: 5 } },
    5,
  );
  const sent = sendMapPatrol(g0, g0.map!.areas[0]!.kind, [g0.reserve[0]!.id], 3, T0);
  if (!sent.ok) throw new Error(sent.code);
  const page = await open(browser, save(sent.game), w, h, touch, { clock: true });
  await page.clock.fastForward('48:00:00');
  // The report opens by itself on a desktop; on a phone the rail's Map button opens it.
  if (
    !(await page
      .locator('.map-report')
      .isVisible()
      .catch(() => false))
  ) {
    await page
      .locator('.map-button')
      .first()
      .evaluate((b) => (b as HTMLButtonElement).click());
  }
  await expect(page.locator('.map-report')).toBeVisible();
  // The real report finds no graded gun (see the header): its Found list takes the two items.
  await page.evaluate(() => {
    const found = document.querySelector('.map-found')!;
    found.replaceChildren();
    for (const [grade, name] of [
      ['legendary', 'Lv 40 Legendary SMG'],
      ['mythic', 'Lv 40 Mythic Sniper rifle'],
    ] as const) {
      const li = document.createElement('li');
      li.className = 'map-found-item map-found-gun';
      li.dataset.rarity = grade;
      li.textContent = name;
      found.append(li);
    }
  });
  const c = await colours(page);
  distinct(c);
  for (const [grade, hue] of [
    ['legendary', c.legendary],
    ['mythic', c.mythic],
  ] as const) {
    const f = await factsOf(page, `.map-found-gun[data-rarity="${grade}"]`, '.map-found');
    expect(f.colour, `found ${grade} gun is its token`).toBe(hue);
    expect(f.textInside, 'its words are not clipped').toBe(true);
    expect(inside(f.box, f.parent), 'the line is inside the Found list').toBe(true);
    expect(f.pip, 'the found list is words only, the grade is named').toBeNull();
    expect(await page.locator(`.map-found-gun[data-rarity="${grade}"]`).innerText()).toContain(
      grade === 'legendary' ? 'Legendary' : 'Mythic',
    );
  }
  const [lg, my] = await Promise.all([
    factsOf(page, '.map-found-gun[data-rarity="legendary"]', '.map-found'),
    factsOf(page, '.map-found-gun[data-rarity="mythic"]', '.map-found'),
  ]);
  expect(deltaE(lg.colour, my.colour)).toBeGreaterThanOrEqual(25);
  await page.context().close();
}

for (const [name, width, height] of SHAPES) {
  test(`Weapons grade frames, ${name} ${width}x${height}`, async ({ browser }) => {
    const page = await open(browser, GUNS, width, height, false);
    await weapons(page);
    await page.context().close();
  });
  test(`Roster grade frames, ${name} ${width}x${height}`, async ({ browser }) => {
    const page = await open(browser, GUNS, width, height, false);
    await roster(page, false);
    await page.context().close();
  });
  test(`Result grade chips (real drops), ${name} ${width}x${height}`, async ({ browser }) => {
    test.setTimeout(60_000);
    await result(browser, width, height, false, LEGENDARY_DROP, 'legendary');
    await result(browser, width, height, false, MYTHIC_DROP, 'mythic');
  });
  test(`Map found grade guns, ${name} ${width}x${height}`, async ({ browser }) => {
    await mapFound(browser, width, height, false);
  });
}

for (const [name, width, height] of PHONES) {
  test(`Weapons grade frames, ${name} ${width}x${height}`, async ({ browser }) => {
    const page = await open(browser, GUNS, width, height, true);
    await page.locator('.inv-button, .rail-button').first().waitFor({ state: 'attached' });
    await weapons(page);
    await page.context().close();
  });
  test(`Roster grade frames, ${name} ${width}x${height}`, async ({ browser }) => {
    const page = await open(browser, GUNS, width, height, true);
    await roster(page, true);
    await page.context().close();
  });
  test(`Result grade chips (real drops), ${name} ${width}x${height}`, async ({ browser }) => {
    test.setTimeout(60_000);
    await result(browser, width, height, true, LEGENDARY_DROP, 'legendary');
    await result(browser, width, height, true, MYTHIC_DROP, 'mythic');
  });
  test(`Map found grade guns, ${name} ${width}x${height}`, async ({ browser }) => {
    await mapFound(browser, width, height, true);
  });
}
