/// <reference types="node" />
// ID-317: the Upgrade squad button (Bulk Upgrade) in the Weapons window's squad heading. Its layout
// goal: beside the "Squad" heading and the key's ⓘ, never overlapping either, nothing cut off, in
// the squad zone; on a phone (coarse pointer) the button at least 44 px tall and 8 px from the ⓘ;
// its confirm whole on screen with Upgrade and Keep as big and as far apart. Greyed with its reason
// when every squad gun is at +5. Tested at desktop 16:10, 16:9, 21:9, iPad (landscape and portrait)
// and phone sizes. Real Chromium measures the built game, muted, from a seeded save. Rect checks
// only (Linux fonts differ from macOS, see ID-285).
import { expect, test, type Page } from '@playwright/test';
import type { OwnedWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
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
const gun = (uid: string, level: number, step = 0): OwnedWeapon => ({
  uid,
  base: 'smg',
  rarity: 'common',
  affixes: [],
  level,
  ...(step ? { step } : {}),
});

/**
 * A camp between hordes with a squad of three guns (Lv 3, 5 and 9, so a step costs 30, 50 and 90),
 * a bench survivor (the Bench tab shares the stash side) and 2,000 Scrap. `top`: every squad gun at +5.
 */
function camp(top: boolean, tech: TechId[] = ['bulk-upgrade']): GameState {
  const g = newGame('horde');
  const arm = (no: number, w: OwnedWeapon) => {
    const who = recruit(no);
    return { ...who, loadout: { ...who.loadout, primary: w } };
  };
  const step = top ? 5 : 0;
  return {
    ...g,
    hordeNumber: 30,
    stock: { ...g.stock, scrap: 2000 },
    roster: [arm(1, gun('h2', 3, step)), arm(2, gun('h3', 5, step)), arm(3, gun('h4', 9, step))],
    reserve: [arm(4, gun('h5', 4))],
    camp: { ...g.camp, recruits: 4 },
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
  await expect(page.locator('.camp-scrim .inv-squad-head')).toBeVisible();
}

const box = async (page: Page, selector: string): Promise<Box> => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

const HEAD = '.camp-scrim .inv-squad-head';

/** The heading, Upgrade squad and the ⓘ: all whole, in the squad zone, clear of each other. */
async function checkHead(page: Page, phone: boolean): Promise<void> {
  const zone = await box(page, '.camp-scrim .inv-squad-zone');
  const parts = {
    heading: await box(page, `${HEAD} .menu-heading`),
    up: await box(page, `${HEAD} .inv-upgrade-squad`),
    key: await box(page, `${HEAD} .inv-key-toggle`),
  };
  for (const [name, b] of Object.entries(parts)) {
    expect(inside(b, zone), `${name} ${fmt(b)} in the squad zone ${fmt(zone)}`).toBe(true);
  }
  for (const [a, b] of [
    ['heading', 'up'],
    ['up', 'key'],
    ['heading', 'key'],
  ] as const) {
    const i = intersect(parts[a], parts[b]);
    expect(i.w * i.h, `${a} and ${b} do not overlap`).toBe(0);
  }
  // Nothing is cut off: the button's words and the heading's fit their boxes.
  const clipped = await page.evaluate(
    (sels) =>
      sels.map((s) => {
        const e = document.querySelector<HTMLElement>(s)!;
        return e.scrollWidth - e.clientWidth;
      }),
    [`${HEAD} .inv-upgrade-squad`, `${HEAD} .menu-heading`, `${HEAD} .inv-key-toggle`],
  );
  for (const c of clipped)
    expect(c, 'no part of the heading row is cut off').toBeLessThanOrEqual(1);
  // The phone shell (at most 540 px tall) wraps the button onto its own row; a touch iPad keeps one row.
  const shell = page.viewportSize()!.height <= 540;
  if (!shell) {
    // Desktop and iPad: one row, the button and the ⓘ centred on one line.
    const mid = (b: Box): number => b.y + b.h / 2;
    expect(
      Math.abs(mid(parts.up) - mid(parts.key)),
      'button and ⓘ centred together',
    ).toBeLessThanOrEqual(1);
  }
  if (shell) {
    // The button is on a row of its own, 8 px under the heading row (the heading and the ⓘ).
    const above = Math.max(parts.heading.y + parts.heading.h, parts.key.y + parts.key.h);
    expect(
      parts.up.y - above,
      'Upgrade squad sits on its own row at least 8 px under the heading row',
    ).toBeGreaterThanOrEqual(8 - 0.5);
  }
  if (phone) {
    expect(
      parts.up.h,
      `Upgrade squad is ${fmt(parts.up)}: at least 44 px tall`,
    ).toBeGreaterThanOrEqual(44 - 0.5);
    expect(
      gap(parts.up, parts.key),
      'Upgrade squad and the ⓘ are 8 px apart',
    ).toBeGreaterThanOrEqual(8 - 0.5);
  }
}

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  await openWeapons(page, camp(false), width, height);
  const up = page.locator('.camp-scrim .inv-upgrade-squad');
  await expect(up).toHaveText('Upgrade squad');
  await expect(up).toBeEnabled();
  await checkHead(page, phone);
  // The confirm: the count and the price in words, whole on screen, its buttons as big as a phone needs.
  await up.click();
  const dialog = page.locator('.confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('.confirm-question')).toHaveText(
    'Upgrade 3 squad guns by +1 for 170 Scrap? You have 2,000.',
  );
  const view = { x: 0, y: 0, w: width, h: height };
  const d = await box(page, '.confirm-dialog');
  expect(inside(d, view), `the confirm ${fmt(d)} on screen ${fmt(view)}`).toBe(true);
  const yes = await box(page, '.confirm-yes');
  const keep = await box(page, '.confirm-no');
  await expect(page.locator('.confirm-yes')).toHaveText('Upgrade');
  await expect(page.locator('.confirm-no')).toHaveText('Keep');
  expect(inside(yes, d) && inside(keep, d), 'both buttons inside the confirm').toBe(true);
  const i = intersect(yes, keep);
  expect(i.w * i.h, 'Upgrade and Keep do not overlap').toBe(0);
  if (phone) {
    expect(yes.h).toBeGreaterThanOrEqual(44 - 0.5);
    expect(keep.h).toBeGreaterThanOrEqual(44 - 0.5);
    expect(gap(yes, keep), 'Upgrade and Keep are 8 px apart').toBeGreaterThanOrEqual(8 - 0.5);
  }
  // Keep changes nothing; Upgrade does it and says so.
  await page.locator('.confirm-no').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Weapons' }).getByRole('status')).toHaveText('');
  await up.click();
  await page.locator('.confirm-yes').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Weapons' }).getByRole('status')).toHaveText(
    'Upgraded 3 squad guns · 170 Scrap spent, 1,830 left.',
  );
  await expect(up).toBeEnabled();
  await checkHead(page, phone);
}

for (const [name, width, height] of SHAPES) {
  test(`Upgrade squad in the squad heading, ${name} ${width}x${height}`, async ({ page }) => {
    await check(page, width, height, false);
  });
}

test.describe('on a touch iPad (coarse pointer)', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of SHAPES.filter(([n]) => n.startsWith('iPad'))) {
    test(`Upgrade squad in the squad heading, touch ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await check(page, width, height, true);
    });
  }
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Upgrade squad in the squad heading, ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});

test('Upgrade squad is not drawn until Bulk Upgrade is researched', async ({ page }) => {
  await openWeapons(page, camp(false, []), 1440, 900);
  await expect(page.locator('.camp-scrim .inv-upgrade-squad')).toHaveCount(0);
  await expect(page.locator(`${HEAD} .inv-key-toggle`)).toBeVisible();
});

/** The greyed reason line (.inv-bulk-why): whole, inside its zone, under the heading row, clear of every neighbour. */
async function checkWhy(page: Page): Promise<void> {
  const why = '.camp-scrim .inv-squad-zone .inv-bulk-why';
  await expect(page.locator(why)).toBeVisible();
  const w = await box(page, why);
  const zone = await box(page, '.camp-scrim .inv-squad-zone');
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
  for (const s of ['.camp-scrim .inv-squad-head']) {
    for (const loc of await page.locator(s).all()) {
      if (!(await loc.isVisible())) continue;
      const b = (await loc.boundingBox())!;
      expect(w.y, `the reason sits under ${s}`).toBeGreaterThanOrEqual(b.y + b.height - 0.5);
    }
  }
  // No overlap with the button, the neighbours and the first grid row.
  for (const s of [
    '.camp-scrim .inv-squad-head .inv-upgrade-squad',
    '.camp-scrim .inv-squad-head .inv-key-toggle',
    '.camp-scrim .inv-squad-zone .inv-power-line',
    '.camp-scrim .inv-squad-zone .inv-squad .inv-slot',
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
  await openWeapons(page, camp(true), width, height);
  const up = page.locator('.camp-scrim .inv-upgrade-squad');
  await expect(up).toBeDisabled();
  await expect(up).toHaveAttribute('title', 'Every squad gun is at +5');
  await expect(page.locator('.camp-scrim .inv-squad-zone .inv-bulk-why')).toHaveText(
    'Every squad gun is at +5',
  );
  await checkHead(page, phone);
  await checkWhy(page);
}

for (const [name, width, height] of SHAPES) {
  test(`Upgrade squad greyed shows its reason, ${name} ${width}x${height}`, async ({ page }) => {
    await checkGreyed(page, width, height, false);
  });
}

test.describe('greyed on a touch iPad (coarse pointer)', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of SHAPES.filter(([n]) => n.startsWith('iPad'))) {
    test(`Upgrade squad greyed shows its reason, touch ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await checkGreyed(page, width, height, true);
    });
  }
});

test.describe('greyed on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Upgrade squad greyed shows its reason, ${name} ${width}x${height}`, async ({ page }) => {
      await checkGreyed(page, width, height, true);
    });
  }
});

test('Upgrade squad has no reason line while it can upgrade', async ({ page }) => {
  await openWeapons(page, camp(false), 1440, 900);
  await expect(page.locator('.camp-scrim .inv-bulk-why')).toHaveCount(0);
});
