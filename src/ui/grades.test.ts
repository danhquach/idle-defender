// @vitest-environment jsdom
// ID-305: the UI of the Legendary and Mythic gun grades — the pip, the Research node faces and the
// detail's Needs line, the Combine words per grade, the slot and name colours, the Salvage ask,
// the node art, and the CSS tokens and rules that colour them. Text reaches the page only through
// textContent.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { type Rarity, type WeaponId } from '../core/data.ts';
import { type TechId } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import { GRADE_STARS, gradePip } from './gradepip.ts';
import { salvageAsks } from './hudoffers.ts';
import * as invViewModule from './invview.ts';
import * as inventoryModule from './inventory.ts';
import { createInventory } from './inventory.ts';
import { dropAction, inventoryView } from './invview.ts';
import * as invPanelsModule from './invpanels.ts';
import { slotFace } from './invpanels.ts';
import { createResearchCenter, nodeFace, researchOffer } from './researchcenter.ts';
import { ART_URLS, techArt } from './sprites.ts';

const css = readFileSync(resolve(__dirname, '../page.css'), 'utf8');

const gun = (uid: string, base: WeaponId, rarity: Rarity): OwnedWeapon => ({
  uid,
  base,
  rarity,
  affixes: [],
});

describe('gradePip', () => {
  it('is four stars for Legendary and five for Mythic, as text, hidden from screen readers', () => {
    for (const [rarity, stars] of [
      ['legendary', 4],
      ['mythic', 5],
    ] as const) {
      const pip = gradePip(rarity)!;
      expect(pip.className).toBe('grade-pip');
      expect(pip.textContent).toBe('★'.repeat(stars));
      expect(pip.dataset.stars).toBe(String(stars));
      expect(pip.getAttribute('aria-hidden')).toBe('true');
      expect(pip.childElementCount).toBe(0);
    }
    expect(GRADE_STARS).toEqual({ legendary: 4, mythic: 5 });
  });

  it('is none below Legendary', () => {
    for (const r of ['rusty', 'common', 'military', 'prototype', 'relic'] as const)
      expect(gradePip(r), r).toBeNull();
  });
});

/** A camp at `hordeNumber` with `modes`, `tech` and `scrap`. */
const camp = (
  hordeNumber: number,
  scrap: number,
  tech: TechId[] = [],
  modes?: GameState['modes'],
): GameState => {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber,
    ...(modes ? { modes } : {}),
    stock: { ...g.stock, scrap },
    ...(tech.length ? { tech } : {}),
  };
};

describe('a gun grade node’s face (ID-305)', () => {
  it('researched stays researched', () => {
    expect(nodeFace(camp(51, 0, ['grade-legendary']), 'grade-legendary')).toEqual({
      state: 'done',
      text: '✓ Researched',
    });
  });

  it('a locked mode locks the node and says what opens it, before the prerequisite or the Scrap', () => {
    expect(nodeFace(camp(3, 9000), 'grade-legendary')).toEqual({
      state: 'locked',
      text: 'Unlock Nightmare to research',
    });
    // Mythic names Hell even with Legendary missing, and with Scrap to spare.
    expect(nodeFace(camp(3, 99_000), 'grade-mythic')).toEqual({
      state: 'locked',
      text: 'Unlock Hell to research',
    });
    expect(nodeFace(camp(51, 99_000, [], { nightmare: 30 }), 'grade-mythic').text).toBe(
      'Unlock Hell to research',
    );
    expect(researchOffer(camp(3, 9000), 'grade-legendary', true)).toMatchObject({
      text: 'Unlock Nightmare to research',
      disabled: true,
    });
  });

  it('a mode that is open falls to the prerequisite, then the Scrap', () => {
    const hell = { nightmare: 51 };
    expect(nodeFace(camp(51, 99_000, [], hell), 'grade-mythic')).toEqual({
      state: 'locked',
      text: 'Needs Legendary guns',
    });
    expect(nodeFace(camp(51, 8000), 'grade-legendary')).toEqual({
      state: 'open',
      text: '8,000 Scrap',
    });
    expect(nodeFace(camp(51, 100), 'grade-legendary')).toEqual({
      state: 'short',
      text: '100/8,000 Scrap',
    });
    expect(nodeFace(camp(51, 1000, ['grade-legendary'], hell), 'grade-mythic')).toEqual({
      state: 'short',
      text: '1,000/20,000 Scrap',
    });
    expect(nodeFace(camp(51, 20_000, ['grade-legendary'], hell), 'grade-mythic').state).toBe(
      'open',
    );
  });
});

describe('the detail’s Needs line (ID-305)', () => {
  function needs(game: GameState, id: TechId): string {
    document.body.replaceChildren();
    const root = document.createElement('div');
    document.body.append(root);
    const rc = createResearchCenter(root, {
      state: () => ({ game, canBuy: true, resumes: false }),
      onResearch: () => ({ ok: true, text: 'done' }),
      onBlock: () => ({ ok: true }),
    });
    rc.open();
    document.querySelector<HTMLButtonElement>('#camp-tab-grades')!.click();
    document.querySelector<HTMLButtonElement>(`.research-node[data-id="${id}"]`)!.click();
    return document.querySelector('#camp-panel-grades .research-needs')!.textContent!;
  }

  it('names the mode a grade needs, ticked once it is open', () => {
    expect(needs(camp(3, 0), 'grade-legendary')).toBe('Needs: ○ Nightmare unlocked');
    expect(needs(camp(51, 0), 'grade-legendary')).toBe('Needs: ✓ Nightmare unlocked');
    expect(needs(camp(3, 0), 'grade-mythic')).toBe('Needs: ○ Legendary guns + ○ Hell unlocked');
    expect(needs(camp(51, 0, ['grade-legendary'], { nightmare: 51 }), 'grade-mythic')).toBe(
      'Needs: ✓ Legendary guns + ✓ Hell unlocked',
    );
  });

  it('leaves a node with no mode as it was', () => {
    document.body.replaceChildren();
    const root = document.createElement('div');
    document.body.append(root);
    const rc = createResearchCenter(root, {
      state: () => ({ game: camp(3, 0), canBuy: true, resumes: false }),
      onResearch: () => ({ ok: true, text: 'done' }),
      onBlock: () => ({ ok: true }),
    });
    rc.open();
    document.querySelector<HTMLButtonElement>('.research-node[data-id="reinforced-wall"]')!.click();
    expect(document.querySelector('.research-needs')!.textContent).toBe('Needs: nothing');
  });
});

/** A game with a roster of one, the stash `stash`, and the grades researched in `tech`. */
const withStash = (stash: OwnedWeapon[], tech: TechId[] = []): GameState => {
  const g = newGame('horde');
  return {
    ...g,
    roster: [recruit(1)],
    camp: { ...g.camp, recruits: 1 },
    armoury: stash,
    ...(tech.length ? { tech } : {}),
  };
};
const RELIC_WHY = 'Research Legendary guns to combine Relics';
const LEGENDARY_WHY = 'Research Mythic guns to combine Legendaries';
const MYTHIC_WHY = 'A Mythic gun is the best there is: it can’t be combined';
const BOTH: TechId[] = ['grade-legendary', 'grade-mythic'];

function open(game: GameState) {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  createInventory(root, {
    state: () => ({ game, resumes: false, canCombine: true }),
    onCombine: () => ({ ok: false, reason: 'not here' }),
  });
  root.querySelector<HTMLButtonElement>('.inv-button')!.click();
  const dialog = document.querySelector<HTMLElement>('.camp-scrim [role="dialog"]')!;
  const slot = (key: string) =>
    dialog.querySelector<HTMLButtonElement>(`.inv-slot[data-key="${key}"]`)!;
  const details = () => dialog.querySelector<HTMLElement>('.inv-details')!;
  return { dialog, slot, details };
}

describe('Combine words per grade (ID-305)', () => {
  it('a Relic with Legendary unresearched says to research it, with no Combine button shown', () => {
    const { slot, details } = open(withStash([gun('r', 'sniper', 'relic')]));
    slot('stash:r').click();
    expect(details().querySelector('.inv-combine-count')!.textContent).toBe(RELIC_WHY);
    expect(details().textContent).not.toContain('top rarity');
    expect(details().textContent).not.toContain('combines no further');
    expect(details().querySelector('.inv-combine-button')).toBeNull();
    const ghost = details().querySelector<HTMLButtonElement>('.inv-combine-off')!;
    expect(ghost.classList.contains('inv-combine-ghost')).toBe(true);
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.disabled).toBe(true);
  });

  it('a Relic with Legendary researched has a row: "1 more for a Legendary SMG"', () => {
    const stash = [gun('a', 'smg', 'relic'), gun('b', 'smg', 'relic')];
    const game = withStash(stash, ['grade-legendary']);
    const row = inventoryView(game).combine.find((r) => r.rarity === 'relic')!;
    expect(row).toMatchObject({
      name: 'Relic SMG',
      count: '2/3',
      note: '1 more for a Legendary SMG',
    });
    const { slot, details } = open(game);
    slot('stash:a').click();
    expect(details().querySelector('.inv-combine-count')!.textContent).toBe(
      'Relic SMG: 2/3 · 1 more for a Legendary SMG',
    );
    // The gun it makes is in its grade's colour (a rule in the CSS test below), by its rarity.
    const makes = details().querySelector<HTMLElement>('.inv-combine-count .inv-combine-next')!;
    expect(makes.textContent).toBe('Legendary SMG');
    expect(makes.dataset.rarity).toBe('legendary');
  });

  it('a Legendary with Mythic unresearched says to research Mythic', () => {
    const { slot, details } = open(
      withStash([gun('l', 'rifle', 'legendary')], ['grade-legendary']),
    );
    slot('stash:l').click();
    expect(details().querySelector('.inv-combine-count')!.textContent).toBe(LEGENDARY_WHY);
    expect(details().querySelector('.inv-combine-button')).toBeNull();
  });

  it('a Mythic combines no further, with Mythic researched or not', () => {
    for (const tech of [BOTH, []]) {
      const { slot, details } = open(withStash([gun('m', 'rifle', 'mythic')], tech));
      slot('stash:m').click();
      expect(details().querySelector('.inv-combine-count')!.textContent).toBe(MYTHIC_WHY);
      expect(details().querySelector('.inv-combine-button')).toBeNull();
      expect(details().querySelector('.inv-combine-ghost')).not.toBeNull();
    }
  });

  it('a ready Legendary set (Mythic researched) still has its Combine button', () => {
    const stash = ['a', 'b', 'c'].map((u) => gun(u, 'smg', 'legendary'));
    const { slot, details } = open(withStash(stash, BOTH));
    slot('stash:a').click();
    expect(details().querySelector('.inv-combine-button')).not.toBeNull();
    expect(details().querySelector('.inv-combine-ghost')).toBeNull();
    expect(slot('stash:a').dataset.ready).toBe('true');
    const makes = details().querySelector<HTMLElement>('.inv-combine-count .inv-combine-next')!;
    expect([makes.textContent, makes.dataset.rarity]).toEqual(['Mythic SMG', 'mythic']);
  });

  it('a drop on a pair says the same words', () => {
    const relics = withStash([gun('z1', 'sniper', 'relic'), gun('z2', 'sniper', 'relic')]);
    expect(dropAction(inventoryView(relics), 'stash:z1', 'stash:z2')).toEqual({
      kind: 'refused',
      reason: RELIC_WHY,
    });
    const mythics = withStash([gun('m1', 'sniper', 'mythic'), gun('m2', 'sniper', 'mythic')], BOTH);
    expect(dropAction(inventoryView(mythics), 'stash:m1', 'stash:m2')).toEqual({
      kind: 'refused',
      reason: MYTHIC_WHY,
    });
  });

  it('the old "Relic is the top rarity" line is gone', () => {
    for (const m of [inventoryModule, invViewModule, invPanelsModule]) {
      expect('COMBINE_TOP' in m).toBe(false);
    }
  });
});

describe('grade colours and pips on the Weapons slots (ID-305)', () => {
  it('frames the slot and the name in the grade, and marks the slot with its pip', () => {
    const stash = [
      gun('l', 'rifle', 'legendary'),
      gun('m', 'sniper', 'mythic'),
      gun('r', 'smg', 'relic'),
    ];
    const { dialog, slot, details } = open(withStash(stash, BOTH));
    for (const [uid, rarity, stars] of [
      ['l', 'legendary', '★★★★'],
      ['m', 'mythic', '★★★★★'],
    ] as const) {
      expect(slot(`stash:${uid}`).dataset.rarity).toBe(rarity);
      expect(slot(`stash:${uid}`).querySelector('.grade-pip')!.textContent).toBe(stars);
      slot(`stash:${uid}`).click();
      expect(details().querySelector<HTMLElement>('.inv-name')!.dataset.rarity).toBe(rarity);
      expect(details().querySelector<HTMLElement>('.inv-rarity')!.dataset.rarity).toBe(rarity);
    }
    expect(slot('stash:r').querySelector('.grade-pip')).toBeNull();
    expect(dialog.querySelectorAll('.grade-pip')).toHaveLength(2);
  });

  it('slotFace puts the pip before the corner plates', () => {
    const v = inventoryView(withStash([gun('m', 'sniper', 'mythic')]));
    const face = slotFace(v.stash[0]!);
    const at = face.findIndex((n) => n.classList.contains('grade-pip'));
    expect(at).toBeGreaterThan(0);
    const plates = face.findIndex((n) => /inv-slot-(level|badge|step)/.test(n.className));
    expect(at).toBeLessThan(plates);
  });
});

describe('the Salvage ask (ID-305)', () => {
  it('asks first for a Legendary or Mythic, as for a Prototype or Relic', () => {
    expect(
      (['rusty', 'common', 'military', 'prototype', 'relic', 'legendary', 'mythic'] as const).map(
        (r) => salvageAsks(gun('a', 'smg', r)),
      ),
    ).toEqual([false, false, false, true, true, true, true]);
  });
});

describe('the grade nodes’ art (ID-305)', () => {
  it('is two different guns that ship', () => {
    const [a, b] = [techArt('grade-legendary'), techArt('grade-mythic')];
    expect(a).not.toBe(b);
    expect(ART_URLS[a]).toBeTruthy();
    expect(ART_URLS[b]).toBeTruthy();
  });
});

describe('the grade CSS (ID-305)', () => {
  const allRules = css.match(/[^{}]+\{[^{}]*\}/g)!;
  /** The bodies of every rule whose selector list holds `sel`, joined. */
  const bodyOf = (sel: string): string =>
    allRules
      .filter((r) => r.slice(0, r.indexOf('{')).includes(sel))
      .map((r) => r.slice(r.indexOf('{')))
      .join('\n');

  const token = (name: string): string =>
    new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(css)?.[1] ?? '';

  it('pins the two colours and their slot fills', () => {
    expect(token('--rarity-legendary')).toBe('#ff7a1a');
    expect(token('--rarity-mythic')).toBe('#ff4577');
    expect(token('--slot-legendary')).toMatch(/^#[0-9a-f]{6}$/);
    expect(token('--slot-mythic')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('has every relic rarity rule (but the craft list’s) for both grades', () => {
    const rules = allRules;
    const relic = rules.filter((r) => /data-rarity='relic'/.test(r) && !/craft-odd/.test(r));
    expect(relic.length).toBeGreaterThanOrEqual(11);
    for (const grade of ['legendary', 'mythic']) {
      const twin = rules.filter(
        (r) =>
          r.includes(`data-rarity='${grade}'`) && new RegExp(`--(rarity|slot)-${grade}`).test(r),
      );
      expect(twin.length, grade).toBeGreaterThanOrEqual(relic.length);
    }
  });

  it('draws the Mythic second frame inside the border, as a shadow (never an outline)', () => {
    for (const sel of [
      ":is(.inv-slot, .rv-tile, .rv-slot)[data-rarity='mythic']",
      ".tile.gun-chip[data-rarity='mythic']",
    ]) {
      const rule = bodyOf(sel);
      expect(rule, sel).toMatch(/box-shadow:[^;]*inset 0 0 0 2px var\(--rarity-mythic\)/);
      expect(rule, sel).not.toMatch(/outline/);
    }
  });

  it('keeps the grade inside the ready ring: the ring and the frame in one shadow', () => {
    for (const grade of ['legendary', 'mythic']) {
      const sel = `.inv-slot[data-ready='true'][data-rarity='${grade}']`;
      const rule = bodyOf(sel);
      expect(rule, grade).toMatch(/0 0 0 2px var\(--color-ready\)/);
      expect(rule, grade).toMatch(new RegExp(`inset[^;]*var\\(--rarity-${grade}\\)`));
    }
  });

  it('colours the gun a combine makes in its grade', () => {
    expect(bodyOf(".inv-combine-next[data-rarity='legendary']")).toMatch(
      /color: var\(--rarity-legendary\)/,
    );
    expect(bodyOf(".inv-combine-next[data-rarity='mythic']")).toMatch(
      /color: var\(--rarity-mythic\)/,
    );
  });

  it('has the pip, its corners and the node plates', () => {
    expect(css).toMatch(
      /\.grade-pip \{[^}]*position: absolute;[^}]*background: var\(--color-bg\);/,
    );
    expect(css).toMatch(/\.inv-slot > \.grade-pip \{[^}]*bottom: 16px;/);
    expect(css).toMatch(/\.rv-tile > \.grade-pip \{[^}]*top: 16px;/);
    expect(css).toMatch(
      /\.rv-tile:is\(\[data-rarity='legendary'\], \[data-rarity='mythic'\]\) \{[^}]*padding-top: 26px;/,
    );
    expect(css).toMatch(/\.rv-gico > \.grade-pip \{[^}]*bottom: 1px;/);
    expect(css).toMatch(/\.research-art\[data-grade\] \{[^}]*box-sizing: border-box;/);
    expect(css).toMatch(/\.research-art\[data-grade='mythic'\] \{[^}]*--rarity-mythic/);
    expect(css).toMatch(
      /\.research-chart\[data-tab='grades'\] \{[^}]*grid-template-rows: auto 112px;/,
    );
  });
});
