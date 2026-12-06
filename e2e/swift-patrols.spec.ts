/// <reference types="node" />
// ID-315: Swift Patrols on the World map cards. The trip text in a card's tag ("Dangerous · 108 min")
// is one line with an ellipsis (.map-danger) on desktop and iPad; on a phone it wraps to two lines
// ("Dangerous" over "108 min", the separator dropped, the name lifted over it). It must fit whole at
// every size, also under wider (Linux, CI) fonts, which the second pass of each test forces (Verdana
// and 0.03em letter-spacing, set as a constructable stylesheet because the CSP blocks an injected
// style tag). Each card's tag and name must not overlap and must sit inside the art, with and without
// a patrol out on the Dangerous area. Real Chromium, muted, seeded.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { sendMapPatrol, withMap } from '../src/core/scout.ts';
import { encodeSave } from '../src/storage/save.ts';
import { openIntro } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 915', 915, 412],
  ['phone landscape 667', 667, 375],
  ['phone landscape 640', 640, 360],
  ['phone landscape 568', 568, 320],
];
const NOW = 1_800_000_000_000;
const WORDS = {
  I: ['swift-patrols-1'],
  III: ['swift-patrols-1', 'swift-patrols-2', 'swift-patrols-3'],
} as const;
const MINUTES = { I: '108 min', III: '84 min' } as const;

/** A camp whose map has a Dangerous area (the first map seed that draws one). */
function camp(tech: readonly TechId[], out = false): GameState {
  const base = newGame('horde');
  const g: GameState = {
    ...base,
    hordeNumber: 9,
    roster: [recruit(1)],
    reserve: [2, 3, 4, 5].map((n) => recruit(n)),
    camp: { ...base.camp, recruits: 5 },
    stock: { ...base.stock, scrap: 500 },
    tech: [...tech],
  };
  for (let seed = 1; seed < 500; seed++) {
    const m = withMap(g, seed);
    const area = m.map!.areas.find((a) => a.danger === 'dangerous');
    if (!area) continue;
    if (!out) return m;
    const sent = sendMapPatrol(m, area.kind, [m.reserve[0]!.id], 1, NOW);
    if (!sent.ok) throw new Error('patrol not sent');
    return sent.game;
  }
  throw new Error('no map seed with a Dangerous area');
}

async function stress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  const applied = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.map-danger')!);
    return [s.fontFamily, s.letterSpacing];
  });
  expect(applied[0], 'the forced font applied').toContain('Verdana');
  expect(applied[1], 'the forced spacing applied').not.toBe('normal');
}

async function check(
  page: Page,
  width: number,
  height: number,
  tier: 'I' | 'III',
  forced: boolean,
  out = false,
): Promise<void> {
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(camp(WORDS[tier], out), NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.map-button').click();
  await expect(page.locator('.map-area').first()).toBeVisible();
  if (forced) await stress(page);
  const tags = await page
    .locator('.map-area .map-danger')
    .evaluateAll((els) =>
      els.map((e) => ({ text: e.textContent!, scroll: e.scrollWidth, client: e.clientWidth })),
    );
  expect(tags.length).toBe(4);
  for (const t of tags) {
    expect(t.scroll, `"${t.text}" fits its tag (${t.scroll} > ${t.client})`).toBeLessThanOrEqual(
      t.client + 1,
    );
  }
  const boxes = await page.locator('.map-area').evaluateAll((cards) =>
    cards.map((c) => {
      const r = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom };
      };
      return {
        art: r(c.querySelector('.map-art')!),
        tag: r(c.querySelector('.map-danger')!),
        name: r(c.querySelector('.map-area-name')!),
        text: c.querySelector('.map-danger')!.textContent!,
      };
    }),
  );
  for (const c of boxes) {
    const apart =
      c.tag.b <= c.name.t + 0.5 ||
      c.name.b <= c.tag.t + 0.5 ||
      c.tag.r <= c.name.l ||
      c.name.r <= c.tag.l;
    expect(apart, `"${c.text}" tag and the area name do not overlap`).toBe(true);
    for (const k of ['tag', 'name'] as const) {
      const b = c[k];
      const inArt =
        b.l >= c.art.l - 0.5 &&
        b.r <= c.art.r + 0.5 &&
        b.t >= c.art.t - 0.5 &&
        b.b <= c.art.b + 0.5;
      expect(inArt, `"${c.text}" ${k} sits inside the art`).toBe(true);
    }
  }
  const dangerous = tags.find((t) => t.text.startsWith('Dangerous'))!;
  if (!out) expect(dangerous.text).toContain(MINUTES[tier]);
}

for (const forced of [false, true]) {
  for (const out of [false, true]) {
    for (const tier of ['I', 'III'] as const) {
      for (const [name, width, height] of SHAPES) {
        test(`Swift Patrols ${tier} trip text fits, ${name} ${width}x${height}${out ? ', patrol out' : ''}${forced ? ', wide fonts' : ''}`, async ({
          page,
        }) => {
          await check(page, width, height, tier, forced, out);
        });
      }
    }
  }
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const forced of [false, true]) {
    for (const out of [false, true]) {
      for (const tier of ['I', 'III'] as const) {
        for (const [name, width, height] of PHONES) {
          test(`Swift Patrols ${tier} trip text fits, ${name} ${width}x${height}${out ? ', patrol out' : ''}${forced ? ', wide fonts' : ''}`, async ({
            page,
          }) => {
            await check(page, width, height, tier, forced, out);
          });
        }
      }
    }
  }
});
