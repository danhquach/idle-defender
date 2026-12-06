/// <reference types="node" />
// ID-316: the Combine all button (Auto Combine) in the Weapons window's stash heading. Its layout
// goal: beside the "Stash n/cap" heading and the buy button, never overlapping either, nothing cut
// off, in the window; on a phone (coarse pointer) each button at least 44 px tall and 8 px apart;
// its confirm whole on screen with Combine and Keep as big and as far apart. Greyed with its
// reason before a fight's end, and with nothing to combine. Tested at desktop 16:10, 16:9, 21:9,
// iPad (landscape and portrait) and phone sizes. Real Chromium measures the built game, muted, from
// a seeded save. Rect checks only (Linux fonts differ from macOS, see ID-285).
import { expect, test, type Page } from '@playwright/test';
import { rollWeapon, type OwnedWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import type { Rarity, WeaponId } from '../src/core/data.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { encodeSave } from '../src/storage/save.ts';
import { fmt, gap, inside, intersect, openIntro, type Box } from './helpers.ts';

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

const NOW = 1_800_000_000_000;
const gun = (uid: string, base: WeaponId, rarity: Rarity, level?: number): OwnedWeapon =>
  rollWeapon(createRng(5), uid, base, rarity, level);

/**
 * A camp between hordes with a bench (the worst case for the stash heading: the tabs share it), a
 * stash of sets to combine (9 Common SMGs cascade, 4 Rusty Rifles, a +1 gun) and 200 Scrap, so the
 * buy button shows too. `sets` false: singles only, nothing to combine.
 */
function camp(sets: boolean, tech: TechId[] = ['auto-combine']): GameState {
  const g = newGame('horde');
  const stash: OwnedWeapon[] = sets
    ? [
        ...Array.from({ length: 9 }, (_, i) => gun(`h${i + 2}`, 'smg', 'common', 3 + i)),
        ...Array.from({ length: 4 }, (_, i) => gun(`h${i + 12}`, 'rifle', 'rusty')),
        { ...gun('h20', 'shotgun', 'military', 7), step: 1 },
      ]
    : [gun('h2', 'smg', 'common'), gun('h3', 'rifle', 'rusty'), gun('h4', 'shotgun', 'military')];
  return {
    ...g,
    hordeNumber: 30,
    stock: { ...g.stock, scrap: 200 },
    roster: [recruit(1), recruit(2)],
    reserve: [recruit(3)],
    camp: { ...g.camp, recruits: 3 },
    armoury: stash,
    tech,
  };
}

async function openWeapons(
  page: Page,
  game: GameState,
  width: number,
  height: number,
): Promise<void> {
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
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.inv-button').click();
  await expect(page.locator('.camp-scrim .inv-stash-head')).toBeVisible();
}

const box = async (page: Page, selector: string): Promise<Box> => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

/** The heading, Combine all and the buy button: all whole, in the stash zone, clear of each other. */
async function checkHead(page: Page, phone: boolean): Promise<void> {
  const zone = await box(page, '.camp-scrim .inv-stash-zone');
  const parts = {
    heading: await box(page, '.camp-scrim .inv-stash-head .inv-stash-heading'),
    all: await box(page, '.camp-scrim .inv-stash-head .inv-combine-all'),
    buy: await box(page, '.camp-scrim .inv-stash-head .inv-buy'),
  };
  for (const [name, b] of Object.entries(parts)) {
    expect(inside(b, zone), `${name} ${fmt(b)} in the stash zone ${fmt(zone)}`).toBe(true);
  }
  for (const [a, b] of [
    ['heading', 'all'],
    ['all', 'buy'],
    ['heading', 'buy'],
  ] as const) {
    const i = intersect(parts[a], parts[b]);
    expect(i.w * i.h, `${a} and ${b} do not overlap`).toBe(0);
  }
  // Nothing is cut off: the button's words and the heading's fit their boxes.
  const clipped = await page.evaluate(() =>
    [
      '.camp-scrim .inv-stash-head .inv-combine-all',
      '.camp-scrim .inv-stash-head .inv-stash-heading',
      '.camp-scrim .inv-stash-head .inv-buy',
    ].map((s) => {
      const e = document.querySelector<HTMLElement>(s)!;
      return e.scrollWidth - e.clientWidth;
    }),
  );
  for (const c of clipped)
    expect(c, 'no part of the heading row is cut off').toBeLessThanOrEqual(1);
  if (phone) {
    expect(
      parts.all.h,
      `Combine all is ${fmt(parts.all)}: at least 44 px tall`,
    ).toBeGreaterThanOrEqual(44 - 0.5);
    expect(parts.buy.h).toBeGreaterThanOrEqual(44 - 0.5);
    expect(
      gap(parts.all, parts.buy),
      'Combine all and the buy button are 8 px apart',
    ).toBeGreaterThanOrEqual(8);
  }
}

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  await openWeapons(page, camp(true), width, height);
  const all = page.locator('.camp-scrim .inv-combine-all');
  await expect(all).toHaveText('Combine all');
  await expect(all).toBeEnabled();
  await checkHead(page, phone);
  const before = await page.locator('.camp-scrim .inv-stash-heading').textContent();
  expect(before).toContain('14/40');
  // The confirm: the whole stash result in words, whole on screen, its buttons as big as a phone needs.
  await all.click();
  const dialog = page.locator('.confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('.confirm-question')).toHaveText(
    /^Combine 12 guns into 2 \(5 combines\)\? Makes: .+\. The 12 guns are gone for good\.$/,
  );
  const view = { x: 0, y: 0, w: width, h: height };
  const d = await box(page, '.confirm-dialog');
  expect(inside(d, view), `the confirm ${fmt(d)} on screen ${fmt(view)}`).toBe(true);
  const yes = await box(page, '.confirm-yes');
  const keep = await box(page, '.confirm-no');
  await expect(page.locator('.confirm-yes')).toHaveText('Combine');
  await expect(page.locator('.confirm-no')).toHaveText('Keep');
  expect(inside(yes, d) && inside(keep, d), 'both buttons inside the confirm').toBe(true);
  const i = intersect(yes, keep);
  expect(i.w * i.h, 'Combine and Keep do not overlap').toBe(0);
  if (phone) {
    expect(yes.h).toBeGreaterThanOrEqual(44 - 0.5);
    expect(keep.h).toBeGreaterThanOrEqual(44 - 0.5);
    expect(gap(yes, keep), 'Combine and Keep are 8 px apart').toBeGreaterThanOrEqual(8);
  }
  // Keep changes nothing; Combine does it, and the button is then greyed with nothing to combine.
  await page.locator('.confirm-no').click();
  await expect(dialog).toHaveCount(0);
  expect(await page.locator('.camp-scrim .inv-stash-heading').textContent()).toBe(before);
  await all.click();
  await page.locator('.confirm-yes').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.camp-scrim .inv-stash-heading')).toContainText('4/40');
  await expect(all).toBeDisabled();
  await expect(all).toHaveAttribute('title', 'Nothing to combine (sets of 3 at +0)');
  await checkHead(page, phone);
}

for (const [name, width, height] of SHAPES) {
  test(`Combine all in the stash heading, ${name} ${width}x${height}`, async ({ page }) => {
    await check(page, width, height, false);
  });
}

test.describe('on a touch iPad (coarse pointer)', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of SHAPES.filter(([n]) => n.startsWith('iPad'))) {
    test(`Combine all in the stash heading, touch ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Combine all in the stash heading, ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});

test('Combine all is not drawn until Auto Combine is researched', async ({ page }) => {
  await openWeapons(page, camp(true, []), 1440, 900);
  await expect(page.locator('.camp-scrim .inv-combine-all')).toHaveCount(0);
  await expect(page.locator('.camp-scrim .inv-buy')).toBeVisible();
});

/** The greyed reason line (.inv-bulk-why): whole, inside its zone, under the heading row, clear of every neighbour. */
async function checkWhy(page: Page): Promise<void> {
  const why = '.camp-scrim .inv-stash-zone .inv-bulk-why';
  await expect(page.locator(why)).toBeVisible();
  const w = await box(page, why);
  const zone = await box(page, '.camp-scrim .inv-stash-zone');
  expect(inside(w, zone), `the reason ${fmt(w)} in its zone ${fmt(zone)}`).toBe(true);
  expect(w.w, 'the reason has width').toBeGreaterThan(20);
  // Nothing cut off sideways or at the bottom: the box holds its text.
  const clip = await page.evaluate((s) => {
    const e = document.querySelector<HTMLElement>(s)!;
    return [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight];
  }, why);
  expect(clip[0], 'the reason is not cut off sideways').toBeLessThanOrEqual(1);
  expect(clip[1], 'the reason is not cut off below').toBeLessThanOrEqual(1);
  // Under the heading row.
  for (const s of ['.camp-scrim .inv-stash-head', '.camp-scrim .inv-tabs .inv-tab']) {
    for (const loc of await page.locator(s).all()) {
      if (!(await loc.isVisible())) continue;
      const b = (await loc.boundingBox())!;
      expect(w.y, `the reason sits under ${s}`).toBeGreaterThanOrEqual(b.y + b.height - 0.5);
    }
  }
  // No overlap with the button, the neighbours and the first grid row.
  for (const s of [
    '.camp-scrim .inv-stash-head .inv-combine-all',
    '.camp-scrim .inv-stash-head .inv-buy',
    '.camp-scrim .inv-stash-head .inv-stash-heading',
    '.camp-scrim .inv-tabs .inv-tab',
    '.camp-scrim .inv-stash-zone .inv-stash-tools',
    '.camp-scrim .inv-stash-zone .inv-stash .inv-cell',
  ]) {
    for (const loc of await page.locator(s).all()) {
      if (!(await loc.isVisible())) continue;
      const b = (await loc.boundingBox())!;
      const i = intersect(w, { x: b.x, y: b.y, w: b.width, h: b.height });
      expect(i.w * i.h, `the reason does not overlap ${s}`).toBe(0);
    }
  }
}

async function checkGreyed(
  page: Page,
  width: number,
  height: number,
  phone: boolean,
): Promise<void> {
  await openWeapons(page, camp(false), width, height);
  const all = page.locator('.camp-scrim .inv-combine-all');
  await expect(all).toBeDisabled();
  await expect(all).toHaveAttribute('title', 'Nothing to combine (sets of 3 at +0)');
  await expect(page.locator('.camp-scrim .inv-stash-zone .inv-bulk-why')).toHaveText(
    'Nothing to combine (sets of 3 at +0)',
  );
  await checkHead(page, phone);
  await checkWhy(page);
}

for (const [name, width, height] of SHAPES) {
  test(`Combine all greyed shows its reason, ${name} ${width}x${height}`, async ({ page }) => {
    await checkGreyed(page, width, height, false);
  });
}

test.describe('greyed on a touch iPad (coarse pointer)', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of SHAPES.filter(([n]) => n.startsWith('iPad'))) {
    test(`Combine all greyed shows its reason, touch ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await checkGreyed(page, width, height, true);
    });
  }
});

test.describe('greyed on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Combine all greyed shows its reason, ${name} ${width}x${height}`, async ({ page }) => {
      await checkGreyed(page, width, height, true);
    });
  }
});
