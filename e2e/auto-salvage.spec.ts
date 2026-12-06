/// <reference types="node" />
// ID-318: the Auto Salvage setting (Auto Salvage) in the Weapons window's stash heading. Its layout
// goal: a labelled select under the "Stash n/cap" heading and its buttons, the note under it, then the
// stash's sort and filter row; nothing cut off, nothing overlapping, all in the stash zone; on a
// phone (coarse pointer) the select at least 44 px tall and 8 px from the heading's buttons; the
// choice saved and kept over a reload. Not drawn until the node is researched. Tested at desktop
// 16:10, 16:9, 21:9, iPad (landscape and portrait) and phone sizes, with all three tools researched
// (the stash heading's worst case). Real Chromium measures the built game, muted, from a seeded
// save. Rect checks only (Linux fonts differ from macOS, see ID-285).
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

const ALL: TechId[] = ['auto-combine', 'bulk-upgrade', 'auto-salvage'];

/** A camp between hordes with a bench (the tabs share the stash heading), a stash of six guns and 200 Scrap (the buy button shows). */
function camp(tech: TechId[] = ALL): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 30,
    stock: { ...g.stock, scrap: 200 },
    roster: [recruit(1), recruit(2)],
    reserve: [recruit(3)],
    camp: { ...g.camp, recruits: 3 },
    armoury: [
      gun('h2', 'smg', 'common', 3),
      gun('h3', 'rifle', 'rusty'),
      gun('h4', 'shotgun', 'military', 7),
      gun('h5', 'smg', 'common', 4),
      gun('h6', 'rifle', 'rusty'),
      gun('h7', 'shotgun', 'common', 5),
    ],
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
  await expect(page.locator('.camp-scrim .inv-stash-zone')).toBeVisible();
}

const box = async (page: Page, selector: string): Promise<Box> => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

const ZONE = '.camp-scrim .inv-stash-zone';
const SELECT = `${ZONE} .inv-auto-salvage-select`;

/** The label, select and note: whole, in the stash zone, in order under the heading and clear of every neighbour. */
async function checkRow(page: Page, phone: boolean): Promise<void> {
  const zone = await box(page, ZONE);
  const parts = {
    label: await box(page, `${ZONE} .inv-auto-salvage-label`),
    select: await box(page, SELECT),
    note: await box(page, `${ZONE} .inv-auto-salvage-note`),
  };
  for (const [name, b] of Object.entries(parts)) {
    expect(inside(b, zone), `${name} ${fmt(b)} in the stash zone ${fmt(zone)}`).toBe(true);
    expect(b.w, `${name} has width`).toBeGreaterThan(20);
  }
  // Nothing is cut off: each box holds its text.
  const clipped = await page.evaluate(
    (sels) =>
      sels.map((s) => {
        const e = document.querySelector<HTMLElement>(s)!;
        return [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight];
      }),
    [
      `${ZONE} .inv-auto-salvage-label`,
      SELECT,
      `${ZONE} .inv-auto-salvage-note`,
      `${ZONE} .inv-stash-head .inv-stash-heading`,
    ],
  );
  for (const [x, y] of clipped) {
    expect(x, 'no part of the row is cut off sideways').toBeLessThanOrEqual(1);
    expect(y, 'no part of the row is cut off below').toBeLessThanOrEqual(1);
  }
  // The label beside the select on one line; the note under both.
  expect(
    Math.abs(parts.label.y + parts.label.h / 2 - (parts.select.y + parts.select.h / 2)),
  ).toBeLessThanOrEqual(parts.select.h / 2);
  expect(parts.note.y, 'the note is under the select').toBeGreaterThanOrEqual(
    parts.select.y + parts.select.h - 0.5,
  );
  // Under the heading row, above the sort and filter row, and clear of every control in the zone.
  const head = await box(page, `${ZONE} .inv-stash-head`);
  expect(parts.select.y, 'the select is under the stash heading').toBeGreaterThanOrEqual(
    head.y + head.h - 0.5,
  );
  const tools = await box(page, `${ZONE} .inv-stash-tools`);
  expect(tools.y, 'the sort and filter row is under the note').toBeGreaterThanOrEqual(
    parts.note.y + parts.note.h - 0.5,
  );
  for (const s of [
    `${ZONE} .inv-stash-head .inv-combine-all`,
    `${ZONE} .inv-stash-head .inv-buy`,
    `${ZONE} .inv-stash-head .inv-stash-heading`,
    `${ZONE} .inv-stash-tools .inv-pick`,
    `${ZONE} .inv-stash .inv-slot`,
  ]) {
    for (const loc of await page.locator(s).all()) {
      if (!(await loc.isVisible())) continue;
      const b = (await loc.boundingBox())!;
      const other = { x: b.x, y: b.y, w: b.width, h: b.height };
      for (const [name, mine] of Object.entries(parts)) {
        const i = intersect(mine, other);
        expect(i.w * i.h, `${name} does not overlap ${s}`).toBe(0);
      }
    }
  }
  if (phone) {
    expect(
      parts.select.h,
      `the select ${fmt(parts.select)} is at least 44 px tall`,
    ).toBeGreaterThanOrEqual(44 - 0.5);
    for (const s of [
      `${ZONE} .inv-stash-head .inv-combine-all`,
      `${ZONE} .inv-stash-head .inv-buy`,
    ]) {
      const b = await box(page, s);
      expect(gap(b, parts.select), `the select is 8 px from ${s}`).toBeGreaterThanOrEqual(8 - 0.5);
    }
    // The first sort or filter select is at least 8 px under the select too.
    expect(
      tools.y - (parts.select.y + parts.select.h),
      'the filter row is 8 px under the select',
    ).toBeGreaterThanOrEqual(8 - 0.5);
  }
}

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  await openWeapons(page, camp(), width, height);
  const sel = page.locator(SELECT);
  await expect(page.locator(`${ZONE} .inv-auto-salvage-label`)).toHaveText('Auto Salvage');
  await expect(page.locator(`${ZONE} .inv-auto-salvage-note`)).toHaveText(
    'Salvaged guns can’t be combined. Keeps upgrades for the squad only.',
  );
  await expect(sel).toHaveValue('off');
  await expect(sel.locator('option')).toHaveText([
    'Off',
    'Rusty',
    'Common and lower',
    'Military and lower',
  ]);
  await checkRow(page, phone);
  // The longest word shows in the select whole, and the row still fits.
  await sel.selectOption('military');
  await expect(sel).toHaveValue('military');
  await expect(page.getByRole('dialog', { name: 'Weapons' }).getByRole('status')).toHaveText(
    'Auto Salvage: Military and lower.',
  );
  await checkRow(page, phone);
  // Saved at once, exactly the setting's word.
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('idle-defender.save')!).game.autoSalvage,
    ),
  ).toBe('military');
  // Kept over a reload.
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('.inv-button').click();
  await expect(page.locator(SELECT)).toHaveValue('military');
  // Off writes no field.
  await page.locator(SELECT).selectOption('off');
  expect(
    await page.evaluate(
      () => 'autoSalvage' in JSON.parse(localStorage.getItem('idle-defender.save')!).game,
    ),
  ).toBe(false);
}

for (const [name, width, height] of SHAPES) {
  test(`Auto Salvage under the stash heading, ${name} ${width}x${height}`, async ({ page }) => {
    await check(page, width, height, false);
  });
}

test.describe('on a touch iPad (coarse pointer)', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of SHAPES.filter(([n]) => n.startsWith('iPad'))) {
    test(`Auto Salvage under the stash heading, touch ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await check(page, width, height, true);
    });
  }
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Auto Salvage under the stash heading, ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});

test('Auto Salvage is not drawn until the node is researched', async ({ page }) => {
  await openWeapons(page, camp(['auto-combine']), 1440, 900);
  await expect(page.locator(SELECT)).toHaveCount(0);
  await expect(page.locator(`${ZONE} .inv-auto-salvage-note`)).toHaveCount(0);
  await expect(page.locator(`${ZONE} .inv-stash-tools`)).toBeVisible();
});
