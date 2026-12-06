/// <reference types="node" />
// ID-350: ammo and throwable add-ons. While a slot holds a card, an offer shows the slot's other cards as
// add-ons ("Add-on: Shock for your Incendiary"), and a held card's chip shows its add-on as a small second
// icon. Both must be whole, inside their panels, clear of each other and not cut off at every size. Measured
// in real Chromium on the built game, muted, from a seeded save (the starting pick holds both slots), at
// desktop 16:10, 16:9, 21:9, iPad (landscape and portrait) and the phone sizes, the clock paused.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { STEP } from '../src/core/data.ts';
import { type TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { tick } from '../src/core/horde.ts';
import type { Card } from '../src/core/hordetypes.ts';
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

/** The one-word names an add-on offer uses for the held card, as card ids. */
const HELD_ID: Record<string, string> = {
  Incendiary: 'incendiary-rounds',
  Shock: 'shock-rounds',
  Toxin: 'toxin-rounds',
  Frag: 'frag-grenades',
  Flashbang: 'flashbang',
  Molotov: 'molotov',
  Canister: 'toxin-canister',
};

const NOW = 1_800_000_000_000;
const TECH: TechId[] = [
  'incendiary-rounds',
  'shock-rounds',
  'toxin-rounds',
  'frag-grenades',
  'flashbang',
  'molotov',
  'toxin-canister',
];
/** Horde 3 with the starting pick holding Incendiary Rounds and Frag Grenades, so both slots offer add-ons. */
const CAMP: GameState = (() => {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    stock: { ...g.stock, scrap: 20_000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    tech: TECH,
    kit: { ammo: 'incendiary-rounds', throwable: 'frag-grenades' },
  };
})();

/** The first level-up offer of the fight the browser starts when the clock is fixed at `seed`, played in the core. */
function firstOffer(game: GameState, seed: number): Card[] {
  let s = startSquadHorde(game, seed, seed, game.hordeNumber);
  for (let i = 0; i < Math.round(240 / STEP) && s.offer === null; i++) s = tick(s, STEP);
  return s.offer ?? [];
}
/** The first fixed time from NOW whose first offer holds an add-on (the core is deterministic). */
function addOnSeed(): number {
  const loaded = decodeSave(encodeSave(CAMP, NOW))!.game;
  for (let seed = NOW; seed < NOW + 200; seed++) {
    if (firstOffer(loaded, seed).some((c) => c.kind === 'upgrade' && c.addOn)) return seed;
  }
  throw new Error('no seed in 200 offers an add-on');
}
const SEED = addOnSeed();

test('the seeded camp is a valid save that holds both slots from the start', () => {
  const loaded = decodeSave(encodeSave(CAMP, NOW))!.game;
  expect(loaded.kit).toEqual(CAMP.kit);
  const s = startSquadHorde(loaded, SEED, SEED, loaded.hordeNumber);
  expect(s.taken).toEqual(['incendiary-rounds', 'frag-grenades']);
  expect(firstOffer(loaded, SEED).some((c) => c.kind === 'upgrade' && c.addOn)).toBe(true);
});

const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  );
const area = (a: Box, b: Box): number => intersect(a, b).w * intersect(a, b).h;

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  test.setTimeout(180_000);
  await pauseClock(page, SEED);
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(CAMP, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Start Normal 3$/ }).click();
  // 5x (key D), muted already: the first level-up comes quickly.
  await page.keyboard.press('d');
  const add = page.locator('.hud-cards .hud-card-addon');
  await playUntil(page, () => add.first().isVisible(), 'an add-on offer');

  // The offer: on screen, every card inside it and one size, the add-on's parts inside the card.
  const panel = await rectOf(page, '.hud-cards');
  expect(inside(panel, { x: 0, y: 0, w: width, h: height }), `offer ${fmt(panel)} on screen`).toBe(
    true,
  );
  if (phone) expect(panel.h, 'the offer stays 200 px tall or less').toBeLessThanOrEqual(200);
  const cards = await boxes(page, '.hud-cards .hud-card');
  expect(cards).toHaveLength(3);
  for (const c of cards) {
    expect(inside(c, panel), `card ${fmt(c)} in the offer ${fmt(panel)}`).toBe(true);
    expect(Math.abs(c.w - cards[0]!.w), 'same width').toBeLessThanOrEqual(1);
    expect(Math.abs(c.h - cards[0]!.h), 'same height').toBeLessThanOrEqual(1);
  }
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      expect(area(cards[i]!, cards[j]!), `cards ${i} and ${j} overlap`).toBeLessThan(1);
  const parts = await add.first().evaluate((card) => {
    const r = card.getBoundingClientRect();
    const clips = (k: Element): boolean => getComputedStyle(k).overflow !== 'visible';
    const bad = [...card.querySelectorAll<HTMLElement>('*')]
      .filter((k) => {
        const kr = k.getBoundingClientRect();
        return (
          kr.width > 0 &&
          ((clips(k) &&
            (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)) ||
            kr.right > r.right + 1 ||
            kr.bottom > r.bottom + 1 ||
            kr.left < r.left - 1 ||
            kr.top < r.top - 1)
        );
      })
      .map((k) => k.className);
    return {
      title: card.querySelector('.hud-card-title')!.textContent,
      kind: card.querySelector('.hud-card-kind')!.textContent,
      tag: card.querySelector('.hud-card-tag')!.textContent,
      body: card.querySelector('.hud-card-body')!.textContent,
      warning: card.querySelector('.hud-card-warning') !== null,
      bad,
    };
  });
  expect(parts.title).toMatch(/^\w+ add-on$/);
  expect(parts.kind).toMatch(/^For your \w+$/);
  expect(parts.tag).toBe('Add-on');
  expect(parts.body!.length).toBeGreaterThan(0);
  expect(parts.warning, 'an add-on has no swap warning').toBe(false);
  expect(parts.bad, 'no part of the add-on card cut off or spilling').toEqual([]);

  // Pick the add-on: its held card's chip shows a small second icon, whole and inside the chip.
  const name = parts.kind!.replace(/^For your /, '');
  await add.first().click();
  const icon = page.locator('.hud-held-card .hud-held-addon');
  await playUntil(page, () => icon.first().isVisible(), 'the chip’s add-on icon');
  const strip = await rectOf(page, '.hud-held');
  const chip = page.locator('.hud-held-card', { has: page.locator('.hud-held-addon') }).first();
  const chipBox = (await boxes(page, '.hud-held-card:has(.hud-held-addon)'))[0]!;
  const iconBox = (await boxes(page, '.hud-held-addon'))[0]!;
  expect(inside(chipBox, strip), `chip ${fmt(chipBox)} in the strip ${fmt(strip)}`).toBe(true);
  expect(inside(iconBox, chipBox), `add-on icon ${fmt(iconBox)} in the chip ${fmt(chipBox)}`).toBe(
    true,
  );
  expect(iconBox.w, 'the add-on icon is visible').toBeGreaterThanOrEqual(8);
  const badge = await boxes(page, '.hud-held-card:has(.hud-held-addon) .hud-held-badge');
  for (const b of badge)
    expect(area(iconBox, b), 'the icon clear of the level badge').toBeLessThan(1);
  const main = (await boxes(page, '.hud-held-card:has(.hud-held-addon) .hud-held-icon'))[0]!;
  expect(inside(main, chipBox), 'the card icon still inside its chip').toBe(true);
  // The chip that carries the add-on icon is the held card the offer said it was for.
  expect(HELD_ID[name], `"For your ${name}" names a card`).toBeDefined();
  await expect(chip).toHaveAttribute('data-card', HELD_ID[name]!);
  await chip.click();
  const tip = await rectOf(page, '.hud-held-tip');
  expect(inside(tip, { x: 0, y: 0, w: width, h: height }), `tip ${fmt(tip)} on screen`).toBe(true);
  await expect(page.locator('.hud-held-tip-addon')).toContainText('Add-on:');
}

for (const [name, width, height] of SHAPES) {
  test(`Add-on offer and held chip: ${name} (${width}x${height})`, async ({ page }) => {
    await check(page, width, height, false);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Add-on offer and held chip: ${name} (${width}x${height})`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});
