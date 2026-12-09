// @vitest-environment jsdom
// ID-263: the Research Center window (a chart and a detail panel), its top-bar button and dot, and
// the texts of a purchase. The buying rules are in core/techtree.test.ts; the app's confirm and
// fight rules in app-research.test.ts. Text reaches the page only through textContent.
import { describe, expect, it } from 'vitest';
import { TECH, TECH_IDS, TECH_TABS, type TechId } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import {
  createResearchCenter,
  KIT_NOTE,
  NONE_PICKED,
  nodeFace,
  RESEARCH_WAIT,
  researchOffer,
  researchQuestion,
  researchText,
  tabLabel,
  tabNodes,
  upgradesLabel,
  type ResearchOptions,
  type ResearchState,
} from './researchcenter.ts';
import { flush } from './testing.ts';
import { TECH_EFFECT } from './text/index.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { CARD_BLOCK } from '../core/techdata.ts';
import { BLOCK_POOL } from '../core/hordeonly.ts';
import {
  BLOCK_FIGHT_NOTE,
  BLOCK_NOT_NEXT,
  BLOCK_REPEAT_WARN,
  BLOCK_RULE,
  BLOCK_START_NOTE,
} from './cardblockpicker.ts';

const game = (scrap: number, tech: TechId[] = []): GameState => {
  const g = newGame('horde');
  return { ...g, stock: { ...g.stock, scrap }, ...(tech.length > 0 ? { tech } : {}) };
};

function mount(initial: GameState, canBuy = true, onResearch?: ResearchOptions['onResearch']) {
  document.body.replaceChildren();
  const root = document.createElement('div');
  document.body.append(root);
  const st: ResearchState = { game: initial, canBuy, resumes: false };
  const calls: TechId[] = [];
  const blocks: string[] = [];
  const rc = createResearchCenter(root, {
    state: () => st,
    onResearch:
      onResearch ??
      ((id) => {
        calls.push(id);
        return { ok: true, text: 'done' };
      }),
    onBlock: (card) => {
      blocks.push(card);
      return { ok: true };
    },
  });
  const q = <T extends Element = HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;
  return { rc, st, calls, blocks, q, root };
}
const node = (id: TechId) =>
  document.querySelector<HTMLButtonElement>(`.research-node[data-id="${id}"]`)!;

describe('texts', () => {
  it('the tab says what is done', () => {
    expect(upgradesLabel(3, 14)).toBe('Upgrades · 3/14');
    const { rc, st, q } = mount(game(0));
    rc.open();
    expect(document.querySelector('.camp-tab')!.textContent).toBe('Upgrades · 0/14');
    st.game = game(0, ['razor-wire', 'thick-coils', 'reinforced-wall']);
    rc.refresh();
    expect(q('.camp-tab').textContent).toBe('Upgrades · 3/14');
  });

  it('a node’s face: price, progress when short, tick when done, the prerequisite when locked', () => {
    expect(nodeFace(game(600), 'steel-plating')).toEqual({
      state: 'locked',
      text: 'Needs Reinforced Wall',
    });
    expect(nodeFace(game(600, ['reinforced-wall']), 'steel-plating')).toEqual({
      state: 'open',
      text: '600 Scrap',
    });
    expect(nodeFace(game(599, ['reinforced-wall']), 'steel-plating')).toEqual({
      state: 'short',
      text: '599/600 Scrap',
    });
    expect(nodeFace(game(0, ['reinforced-wall']), 'reinforced-wall')).toEqual({
      state: 'done',
      text: '✓ Researched',
    });
    expect(nodeFace(game(1800), 'spiked-wall').state).toBe('locked');
    expect(nodeFace(game(1200), 'razor-wire').text).toBe('200 Scrap');
    expect(nodeFace(game(1200, ['razor-wire', 'thick-coils']), 'electric-wire').text).toBe(
      '1,200/1,500 Scrap',
    );
  });

  it('the confirm: Tier 1 and 2 ask the price, Tier 3 and 4 repeat the effect (and every Ammo & throwables node and Hand-loads, ID-284)', () => {
    expect(researchQuestion('reinforced-wall', 200, 2340)).toBe(
      'Research Reinforced Wall for 200 Scrap? You have 2,340.',
    );
    expect(researchQuestion('steel-plating', 600, 2340)).toBe(
      'Research Steel Plating for 600 Scrap? You have 2,340.',
    );
    expect(researchQuestion('spiked-wall', 1500, 3100)).toBe(
      "Research Spiked Wall for 1,500 Scrap? Crawlers climbing the wall lose 20% of a Shambler's HP a second. You have 3,100.",
    );
    for (const id of TECH_IDS) {
      const asks = researchQuestion(id, TECH[id].cost, 9999);
      const repeats =
        TECH[id].tier >= 3 ||
        id === 'hand-loads' ||
        tabNodes('kit').includes(id) ||
        tabNodes('skills').includes(id) ||
        tabNodes('logistics').includes(id);
      expect(asks.includes(TECH_EFFECT[id]), id).toBe(repeats);
    }
  });

  it('the status line after a purchase', () => {
    expect(researchText('steel-plating', 600, 1740)).toBe(
      'Researched Steel Plating · 600 Scrap spent, 1,740 left.',
    );
  });
});

describe('the Research button for a node', () => {
  it('affordable, short (progress), locked, done, and in a fight', () => {
    const open = game(600, ['reinforced-wall']);
    expect(researchOffer(open, 'steel-plating', true)).toMatchObject({
      text: 'Research · 600 Scrap',
      disabled: false,
      title: '',
      wait: '',
      hidden: false,
    });
    expect(researchOffer(game(100, ['reinforced-wall']), 'steel-plating', true)).toMatchObject({
      text: 'Research · 100/600 Scrap',
      disabled: true,
      title: 'Needs 600 Scrap',
    });
    expect(researchOffer(game(9999), 'steel-plating', true)).toMatchObject({
      text: 'Needs Reinforced Wall',
      disabled: true,
    });
    expect(researchOffer(game(0, ['razor-wire']), 'razor-wire', true).hidden).toBe(true);
    expect(researchOffer(open, 'steel-plating', false)).toMatchObject({
      disabled: true,
      title: RESEARCH_WAIT,
      wait: 'Research between hordes',
    });
    expect(RESEARCH_WAIT).toBe('Research between hordes');
  });
});

describe('Tier 4 combos (ID-264)', () => {
  const PARENTS: TechId[] = ['reinforced-wall', 'steel-plating', 'spiked-wall'];
  it('a combo node has a purple edge (data-combo), a fourth column and "Needs X + Y" while locked', () => {
    const { rc } = mount(game(99999));
    rc.open();
    for (const id of ['wall-machine-gun', 'shock-net', 'tar-moat'] as const) {
      expect(node(id).dataset.combo, id).toBe('true');
      expect(node(id).style.gridColumn).toBe('5');
    }
    expect(node('spiked-wall').dataset.combo).toBeUndefined();
    expect(node('wall-machine-gun').textContent).toContain('Needs Armour + Spiked');
    expect(node('shock-net').textContent).toContain('Needs Electric + Steel');
    expect(node('tar-moat').textContent).toContain('Needs Napalm + Spiked');
    expect(node('tar-moat').dataset.state).toBe('locked');
  });

  it('the detail shows a tick or a circle for each parent, and the combo opens with both', () => {
    const { rc, q, st } = mount(game(99999, PARENTS));
    rc.open();
    node('wall-machine-gun').click();
    expect(q('.research-needs').textContent).toBe('Needs: ○ Armour-piercing + ✓ Spiked Wall');
    expect(node('wall-machine-gun').dataset.state).toBe('locked');
    st.game = game(99999, [...PARENTS, 'hand-loads', 'armour-piercing']);
    rc.refresh();
    expect(q('.research-needs').textContent).toBe('Needs: ✓ Armour-piercing + ✓ Spiked Wall');
    expect(node('wall-machine-gun').dataset.state).toBe('open');
    expect(q('.research-meta').textContent).toBe('Tier 4 · Ammo');
    expect(q('.research-unlocks').textContent).toBe('Unlocks: nothing yet');
    expect(node('shock-net').dataset.state).toBe('locked');
  });

  it('combo lines run at right angles through the gutters, faint until their node is selected, hovered or a parent', () => {
    const { rc, q } = mount(game(99999, PARENTS));
    rc.open();
    const path = (from: string, to: string) =>
      document.querySelector<SVGElement>(`.research-lines [data-from="${from}"][data-to="${to}"]`)!;
    for (const l of document.querySelectorAll<SVGElement>('.research-lines [data-combo]')) {
      expect(l.tagName.toLowerCase()).toBe('path');
      // Only moves along an axis: M, H and V, never a slanted L.
      expect(l.getAttribute('d')).toMatch(/^M [\d. ]+( [HV] [\d. ]+)+$/);
    }
    // Armour-piercing runs straight along the Ammo row to the gun; the others bend.
    expect(path('armour-piercing', 'wall-machine-gun').getAttribute('d')).not.toMatch(/V/);
    expect(path('spiked-wall', 'wall-machine-gun').getAttribute('d')).toMatch(/V/);
    // Each bent line has its own trunk in the gutter before Tier 4 (x about 3), none shared.
    const trunks = [
      'spiked-wall>wall-machine-gun',
      'spiked-wall>tar-moat',
      'steel-plating>shock-net',
    ].map((e) => {
      const [f, t] = e.split('>');
      return /H ([\d.]+) V [\d.]+ H [\d.]+$/.exec(path(f!, t!).getAttribute('d')!)![1];
    });
    expect(new Set(trunks).size).toBe(3);
    for (const x of trunks) expect(Math.abs(Number(x) - 3)).toBeLessThanOrEqual(0.06);
    // The selected node's lines are active, the others faint.
    node('wall-machine-gun').click();
    const active = (l: SVGElement) => l.dataset.active;
    expect(active(path('armour-piercing', 'wall-machine-gun'))).toBe('true');
    expect(active(path('spiked-wall', 'wall-machine-gun'))).toBe('true');
    expect(active(path('spiked-wall', 'tar-moat'))).toBe('false');
    node('tar-moat').dispatchEvent(new Event('pointerenter'));
    expect(active(path('spiked-wall', 'tar-moat'))).toBe('true');
    node('tar-moat').dispatchEvent(new Event('pointerleave'));
    expect(active(path('spiked-wall', 'tar-moat'))).toBe('false');
    // Parent lines are active too: Spiked Wall lights both its combos.
    node('spiked-wall').click();
    expect(active(path('spiked-wall', 'tar-moat'))).toBe('true');
    expect(q('.research-chart')).not.toBeNull();
  });

  it('the parent still missing is bold in the detail, a researched one is not', () => {
    const { rc, q } = mount(game(99999, PARENTS));
    rc.open();
    node('wall-machine-gun').click();
    const bold = [...q('.research-needs').querySelectorAll('strong')].map((s) => s.textContent);
    expect(bold).toEqual(['○ Armour-piercing']);
  });

  it('the confirm repeats the card’s effect, and the tab counts n/14', () => {
    const asks = researchQuestion('shock-net', 5500, 6000);
    expect(asks).toBe(
      `Research Shock Net for 5,500 Scrap? ${TECH_EFFECT['shock-net']} You have 6,000.`,
    );
    expect(upgradesLabel(14, 14)).toBe('Upgrades · 14/14');
  });
});

describe('the window', () => {
  it('draws 14 nodes in 4 branches (3, 4, 3, 4), each with its state in words', () => {
    const { rc, q } = mount(game(300, ['reinforced-wall']));
    rc.open();
    expect(document.querySelectorAll('.research-node').length).toBe(14);
    const rows = new Map<string, number>();
    for (const n of document.querySelectorAll<HTMLElement>('.research-node')) {
      rows.set(n.style.gridRow, (rows.get(n.style.gridRow) ?? 0) + 1);
    }
    expect([...rows.values()]).toEqual([3, 4, 3, 4]);
    expect(node('reinforced-wall').dataset.state).toBe('done');
    expect(node('reinforced-wall').textContent).toContain('✓ Researched');
    expect(node('quick-mortars').dataset.state).toBe('open');
    expect(node('quick-mortars').textContent).toContain('300 Scrap');
    expect(node('steel-plating').dataset.state).toBe('short');
    expect(node('steel-plating').textContent).toContain('300/600 Scrap');
    expect(node('thick-coils').dataset.state).toBe('locked');
    expect(node('thick-coils').textContent).toContain('Needs Razor Wire');
    expect(q('.research-chart').textContent).toContain('Tier 4');
    // The phone shell leaves "Needs " and " Scrap" out by their own spans; the words stay whole.
    const face = (id: Parameters<typeof node>[0]) => node(id).querySelector('.research-node-face')!;
    expect(face('thick-coils').querySelector('.research-face-lead')!.textContent).toBe('Needs ');
    expect(face('quick-mortars').querySelector('.research-face-unit')!.textContent).toBe(' Scrap');
    expect(face('reinforced-wall').children).toHaveLength(0);
  });

  it('draws one connector line per prerequisite, green once its source is researched', () => {
    const edges = tabNodes('upgrades').flatMap((id) => TECH[id].needs.map((from) => [from, id]));
    const { rc } = mount(game(0, ['razor-wire']));
    rc.open();
    const lines = [...document.querySelectorAll<SVGElement>('.research-lines [data-from]')];
    expect(lines.length).toBe(edges.length);
    expect(lines.length).toBe(13);
    // A combo has a line from each of its two parents, marked as a combo's.
    const combo = lines
      .filter((l) => l.dataset.combo === 'true')
      .map((l) => `${l.dataset.from}>${l.dataset.to}`);
    expect(combo.sort()).toEqual(
      [
        'armour-piercing>wall-machine-gun',
        'spiked-wall>wall-machine-gun',
        'electric-wire>shock-net',
        'steel-plating>shock-net',
        'napalm-mortar>tar-moat',
        'spiked-wall>tar-moat',
      ].sort(),
    );
    for (const l of lines) {
      expect(l.dataset.done, `${l.dataset.from} → ${l.dataset.to}`).toBe(
        String(l.dataset.from === 'razor-wire'),
      );
    }
    expect(document.querySelector('.research-lines')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('the first open selects the first node that can be bought, and the panel shows its fields', () => {
    const { rc, q } = mount(game(1000, ['reinforced-wall']));
    rc.open();
    // The first open node in chart order (an open one, however much Scrap it needs).
    expect(node('steel-plating').getAttribute('aria-pressed')).toBe('true');
    expect(node('reinforced-wall').getAttribute('aria-pressed')).toBe('false');
    expect(q('.research-name').textContent).toBe('Steel Plating');
    node('razor-wire').click();
    expect(q('.research-name').textContent).toBe('Razor Wire');
    expect(q('.research-meta').textContent).toBe('Tier 1 · Barbed Wire');
    expect(q('.research-effect').textContent).toBe("Barbed Wire's bleed +25%.");
    expect(q('.research-needs').textContent).toBe('Needs: nothing');
    expect(q('.research-unlocks').textContent).toBe('Unlocks: Thick Coils');
    node('steel-plating').click();
    expect(q('.research-needs').textContent).toBe('Needs: ✓ Reinforced Wall');
    expect(q('.research-unlocks').textContent).toBe('Unlocks: Spiked Wall, Shock Net');
    node('thick-coils').click();
    expect(q('.research-needs').textContent).toBe('Needs: ○ Razor Wire');
    node('spiked-wall').click();
    expect(q('.research-unlocks').textContent).toBe('Unlocks: Wall Machine Gun, Tar Moat');
    expect(q('.research-go').textContent).toBe('Needs Steel Plating');
    expect((q('.research-go') as HTMLButtonElement).disabled).toBe(true);
    // The panel is announced as it changes.
    expect(q('.research-detail').getAttribute('aria-live')).toBe('polite');
  });

  it('a bought node shows "✓ Researched" in place of the button', () => {
    const { rc, q } = mount(game(0, ['hand-loads']));
    rc.open();
    node('hand-loads').click();
    expect(document.querySelector('.research-go')).toBeNull();
    expect(q('.research-done').textContent).toBe('✓ Researched');
  });

  it('in a fight the button is greyed with its reason in words under it', () => {
    const { rc, q } = mount(game(5000), false);
    rc.open();
    node('reinforced-wall').click();
    expect((q('.research-go') as HTMLButtonElement).disabled).toBe(true);
    expect(q('.research-wait').textContent).toBe('Research between hordes');
  });

  it('Hand-loads says what it does now, and Armour-piercing names the five cards (ID-284)', () => {
    const { rc, q } = mount(game(500));
    rc.open();
    node('hand-loads').click();
    expect(q('.research-effect').textContent).toContain('first round');
    expect(q('.research-effect').textContent).toContain('×3.25');
    expect(q('.research-effect').textContent).not.toContain('Heavy Rounds');
    node('armour-piercing').click();
    for (const card of [
      'Heavy Rounds',
      'Incendiary Rounds',
      'Shock Rounds',
      'Piercing Rounds',
      'Scavenged Ammo',
    ]) {
      expect(q('.research-effect').textContent).toContain(card);
    }
  });

  it('a purchase: yes shows the answer on the status line and redraws; no changes nothing; a refusal is flagged', async () => {
    let answer: ReturnType<ResearchOptions['onResearch']> = { ok: true, text: 'Researched X' };
    const { rc, st, q } = mount(game(1000), true, () => answer);
    rc.open();
    q<HTMLButtonElement>('.research-go').click();
    await flush();
    expect(q('.research-status').textContent).toBe('Researched X');
    expect(q('.research-status').dataset.tone).toBeUndefined();
    st.game = game(800, ['reinforced-wall']);
    answer = null;
    node('razor-wire').click();
    q<HTMLButtonElement>('.research-go').click();
    await flush();
    expect(q('.research-status').textContent).toBe('Researched X');
    answer = { ok: false, reason: 'Needs 200 Scrap' };
    q<HTMLButtonElement>('.research-go').click();
    await flush();
    expect(q('.research-status').textContent).toBe('Needs 200 Scrap');
    expect(q('.research-status').dataset.tone).toBe('refused');
  });

  it('follows the camp while open: a changed game or a fight redraws the chart', () => {
    const { rc, st, q } = mount(game(0, ['reinforced-wall']));
    rc.open();
    expect(node('steel-plating').dataset.state).toBe('short');
    st.game = game(700, ['reinforced-wall']);
    rc.refresh();
    expect(node('steel-plating').dataset.state).toBe('open');
    node('steel-plating').click();
    expect((q('.research-go') as HTMLButtonElement).disabled).toBe(false);
    st.canBuy = false;
    rc.refresh();
    expect((q('.research-go') as HTMLButtonElement).disabled).toBe(true);
    st.resumes = true;
    rc.refresh();
    expect(q('.camp-done').textContent).toBe('Resume');
  });

  it("gives every node one picture, and the panel the picked node's, in the node's state (ID-298)", () => {
    expect(tabNodes('upgrades')).toHaveLength(14);
    expect(tabNodes('kit')).toHaveLength(23);
    const { rc } = mount(game(300, ['reinforced-wall']));
    rc.open();
    for (const n of document.querySelectorAll<HTMLElement>('#camp-panel-upgrades .research-node')) {
      const imgs = n.querySelectorAll<HTMLImageElement>('.research-art-img');
      expect(imgs, n.dataset.id).toHaveLength(1);
      expect(imgs[0]!.getAttribute('alt')).toBe('');
      expect(imgs[0]!.getAttribute('src'), n.dataset.id).toBeTruthy();
      expect(n.querySelector<HTMLElement>('.research-art')!.dataset.state).toBe(n.dataset.state);
    }
    // The words are unchanged by the picture.
    expect(node('steel-plating').textContent).toBe('Steel Plating300/600 Scrap');
    const panel = document.querySelector<HTMLElement>('#camp-panel-upgrades .research-detail')!;
    expect(panel.firstElementChild!.className).toBe('research-art');
    expect(panel.querySelector<HTMLElement>('.research-art')!.dataset.state).toBe('short');
    node('quick-mortars').click();
    expect(panel.querySelector<HTMLElement>('.research-art')!.dataset.state).toBe('open');
  });
});

describe('the chart on a narrow window', () => {
  it('fades its inline end while more is out of sight, and not once at the end', () => {
    const { rc } = mount(game(0));
    rc.open();
    const scroll = document.querySelector<HTMLElement>('.research-scroll')!;
    const size = (client: number, full: number, left: number): void => {
      Object.defineProperty(scroll, 'clientWidth', { value: client, configurable: true });
      Object.defineProperty(scroll, 'scrollWidth', { value: full, configurable: true });
      scroll.scrollLeft = left;
      scroll.dispatchEvent(new Event('scroll'));
    };
    size(300, 444, 0);
    expect(scroll.dataset.more).toBe('true');
    size(300, 444, 144);
    expect(scroll.dataset.more).toBe('false');
    size(500, 444, 0);
    expect(scroll.dataset.more).toBe('false');
  });
});

describe('the top-bar button and its dot', () => {
  const dotOn = (): boolean => !document.querySelector<HTMLElement>('.research-dot')!.hidden;

  it('is labelled Research, opens the window, and the dot follows what is affordable', () => {
    const { rc, st, q } = mount(game(0));
    rc.refresh();
    expect(q('.research-button').getAttribute('aria-label')).toBe('Research');
    expect(q('.research-label').textContent).toBe('Research');
    expect(q('.research-button').getAttribute('aria-haspopup')).toBe('dialog');
    expect(dotOn()).toBe(false);
    st.game = game(200);
    rc.refresh();
    expect(dotOn()).toBe(true);
    expect(q('.research-button').getAttribute('aria-label')).toBe(
      'Research, an upgrade is affordable',
    );
    // Off in a fight, whatever the Scrap.
    st.canBuy = false;
    rc.refresh();
    expect(dotOn()).toBe(false);
    // Off with everything researched, on again once Scrap rises past an open node's price.
    st.canBuy = true;
    st.game = game(1e6, [...TECH_IDS]);
    rc.refresh();
    expect(dotOn()).toBe(false);
    // The Logistics first nodes (300, 500) and Auto Best Gun (300) light the dot too, so they are bought here.
    const tier1 = [
      'reinforced-wall',
      'razor-wire',
      'hand-loads',
      'quick-mortars',
      'extra-reroll-1',
      'extra-ban-1',
      'scrap-find-1',
      'scrap-haul-1',
      'recruiter-1',
      'gun-runner-1',
      'draftsman-1',
      'auto-best-gun',
    ] as const;
    st.game = game(199, [...tier1]);
    rc.refresh();
    expect(dotOn()).toBe(false);
    st.game = game(300, [...tier1]);
    rc.refresh();
    expect(dotOn()).toBe(false);
    st.game = game(600, [...tier1]);
    rc.refresh();
    expect(dotOn()).toBe(true);
    q('.research-button').click();
    expect(rc.isOpen()).toBe(true);
  });
});

describe('the Ammo & throwables tab (ID-284)', () => {
  const kitTab = (): HTMLButtonElement =>
    document.querySelector<HTMLButtonElement>('#camp-tab-kit')!;
  const openKit = (initial: GameState) => {
    const m = mount(initial);
    m.rc.open();
    kitTab().click();
    return m;
  };

  it('is a second tab with its own count; the Upgrades tab still counts its 14', () => {
    expect(tabLabel('kit', 2, 23)).toBe('Ammo & throwables · 2/23');
    expect(tabNodes('upgrades')).toHaveLength(14);
    expect(tabNodes('kit')).toHaveLength(23);
    const { rc, st } = mount(game(0));
    rc.open();
    const tabs = [...document.querySelectorAll('.camp-tab')].map((t) => t.textContent);
    expect(tabs).toEqual([
      'Upgrades · 0/14',
      'Ammo & throwables · 0/23',
      'Skills · 0/9',
      'Gun grades · 0/2',
      'Logistics · 0/35',
    ]);
    st.game = game(0, ['razor-wire', 'incendiary-rounds', 'incendiary-rounds-mk2', 'molotov']);
    rc.refresh();
    expect([...document.querySelectorAll('.camp-tab')].map((t) => t.textContent)).toEqual([
      'Upgrades · 1/14',
      'Ammo & throwables · 3/23',
      'Skills · 0/9',
      'Gun grades · 0/2',
      'Logistics · 0/35',
    ]);
  });

  it('draws 23 nodes in 8 rows (the cards) and 3 columns headed Unlock, Mk II, Mk III', () => {
    openKit(game(900));
    const nodes = [...document.querySelectorAll<HTMLElement>('#camp-panel-kit .research-node')];
    expect(nodes.map((n) => n.dataset.id)).toHaveLength(23);
    const rows = new Map<string, string[]>();
    for (const n of nodes) {
      rows.set(n.style.gridRow, [...(rows.get(n.style.gridRow) ?? []), n.style.gridColumn]);
    }
    expect([...rows.keys()]).toEqual(['2', '3', '4', '5', '6', '7', '8', '9']);
    // Piercing Rounds (row 5) is no slot card: its Unlock cell is empty.
    for (const [row, cols] of rows)
      expect(cols).toEqual(row === '5' ? ['3', '4'] : ['2', '3', '4']);
    const heads = [...document.querySelectorAll('#camp-panel-kit .research-tier')].map(
      (h) => h.textContent,
    );
    expect(heads).toEqual(['Unlock', 'Mk II', 'Mk III']);
    const rowNames = [...document.querySelectorAll('#camp-panel-kit .research-branch')].map(
      (h) => h.textContent,
    );
    expect(rowNames).toEqual([
      'Incendiary',
      'Shock',
      'Toxin',
      'Piercing',
      'Frag',
      'Flashbang',
      'Molotov',
      'Canister',
    ]);
    expect(
      document.querySelector('#camp-panel-kit [data-id="toxin-canister"] .research-node-name')!
        .textContent,
    ).toBe('Toxin Canister');
    expect(
      document.querySelector('#camp-panel-kit [data-id="toxin-rounds"] .research-node-name')!
        .textContent,
    ).toBe('Toxin Rounds');
    // The unlock is the card's name, the chain's others its Mk.
    expect(
      document.querySelector('#camp-panel-kit [data-id="frag-grenades"] .research-node-name')!
        .textContent,
    ).toBe('Frag Grenades');
    expect(
      document.querySelector('#camp-panel-kit [data-id="flashbang-mk3"] .research-node-name')!
        .textContent,
    ).toBe('Flashbang Mk III');
    // No Tier 4 anywhere on it.
    expect(document.querySelector('#camp-panel-kit .research-chart')!.textContent).not.toContain(
      'Tier',
    );
    expect(document.querySelector('#camp-panel-kit .research-meta')!.textContent).toMatch(
      /^(Unlock|Mk II|Mk III) · /,
    );
  });

  it('draws one line per prerequisite of its own nodes, in a 3 by 8 box', () => {
    openKit(game(900, ['incendiary-rounds']));
    const svg = document.querySelector('#camp-panel-kit .research-lines')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 3 8');
    const lines = [...svg.querySelectorAll<SVGElement>('[data-from]')];
    expect(lines).toHaveLength(15);
    for (const l of lines) {
      expect(l.tagName).toBe('line');
      expect(l.dataset.done, `${l.dataset.from}`).toBe(
        String(l.dataset.from === 'incendiary-rounds'),
      );
    }
    // The Upgrades tab keeps its 4 by 4 box.
    document.querySelector<HTMLButtonElement>('#camp-tab-upgrades')!.click();
    expect(
      document.querySelector('#camp-panel-upgrades .research-lines')!.getAttribute('viewBox'),
    ).toBe('0 0 4 4');
  });

  it('Piercing Rounds: Mk II is open from the start with no line into it, Mk III follows it (ID-296)', () => {
    const { q } = openKit(game(5000));
    const svg = document.querySelector('#camp-panel-kit .research-lines')!;
    expect(svg.querySelector('[data-to="piercing-rounds-mk2"]')).toBeNull();
    expect(
      svg.querySelector('[data-from="piercing-rounds-mk2"][data-to="piercing-rounds-mk3"]'),
    ).not.toBeNull();
    const mk2 = document.querySelector<HTMLElement>(
      '#camp-panel-kit [data-id="piercing-rounds-mk2"]',
    )!;
    expect(mk2.dataset.state).toBe('open');
    // The empty Unlock cell is a muted dash: not a node, not focusable, hidden from a reader.
    const dash = document.querySelector<HTMLElement>('#camp-panel-kit .research-empty')!;
    expect(document.querySelectorAll('#camp-panel-kit .research-empty')).toHaveLength(1);
    expect(dash.textContent).toBe('—');
    expect(dash.getAttribute('aria-hidden')).toBe('true');
    expect(dash.tagName).toBe('SPAN');
    expect(dash.style.gridRow).toBe(mk2.style.gridRow);
    expect(dash.style.gridColumn).toBe('2');
    expect(dash.tabIndex).toBe(-1);
    expect(mk2.style.gridColumn).toBe('3');
    expect(
      document.querySelector<HTMLElement>('#camp-panel-kit [data-id="piercing-rounds-mk3"]')!
        .dataset.state,
    ).toBe('locked');
    mk2.click();
    expect(q('#camp-panel-kit .research-needs').textContent).toBe('Open from the start');
    expect(q('#camp-panel-kit .research-meta').textContent).toBe('Mk II · Piercing');
    expect(q('#camp-panel-kit .research-effect').textContent).toBe(
      'Pierce chance ×1.1 (27.5 / 55 / 82.5%).',
    );
    document.querySelector<HTMLElement>('#camp-panel-kit [data-id="piercing-rounds-mk3"]')!.click();
    expect(q('#camp-panel-kit .research-effect').textContent).toBe(
      'Pierce chance ×1.2 (30 / 60 / 90%), in place of the ×1.1. Bleed: every hit an enemy survives, each one a bullet pierces too, adds a stack of 0.5% of a Shambler’s HP a second for 4 s, up to 5 stacks, each with its own timer.',
    );
  });

  it('says over the chart where an unlock is used', () => {
    openKit(game(0));
    expect(KIT_NOTE).toBe('Pick your starting ammo and throwable on the squad screen.');
    expect(document.querySelector('#camp-panel-kit .research-kit-note')!.textContent).toBe(
      KIT_NOTE,
    );
    expect(document.querySelector('#camp-panel-upgrades .research-kit-note')).toBeNull();
  });

  it('every node on it states its effect in the detail panel and repeats it in the confirm', () => {
    const { q } = openKit(game(99999));
    for (const id of tabNodes('kit')) {
      document.querySelector<HTMLElement>(`#camp-panel-kit [data-id="${id}"]`)!.click();
      expect(q('#camp-panel-kit .research-effect').textContent, id).toBe(TECH_EFFECT[id]);
      expect(researchQuestion(id, TECH[id].cost, 99999), id).toContain(TECH_EFFECT[id]);
      expect(TECH_EFFECT[id], id).not.toBe('');
    }
    expect(TECH_TABS.kit).toHaveLength(8);
  });

  it('an unlock reads the same in the confirm, Mk II and Mk III with their numbers', () => {
    expect(researchQuestion('incendiary-rounds', 500, 2000)).toBe(
      'Research Incendiary Rounds for 500 Scrap? Can be the squad’s starting ammo card. You have 2,000.',
    );
    expect(researchQuestion('frag-grenades-mk3', 3500, 4000)).toContain('32.5%');
    expect(researchQuestion('frag-grenades-mk3', 3500, 4000)).toContain('77 px');
    expect(researchQuestion('flashbang-mk3', 2500, 4000)).toContain('110 px');
    expect(researchQuestion('molotov-mk3', 2500, 4000)).toContain('5 / 7 / 9 s');
    expect(researchQuestion('shock-rounds-mk2', 1000, 4000)).toContain('0.23 / 0.345 / 0.46 s');
    expect(researchQuestion('shock-rounds-mk3', 2500, 4000)).toContain(
      'Chain lightning: hits arc to the nearest other enemy within 80 px, up to 2 jumps, each for 50% of the hit’s damage and a shock.',
    );
    expect(researchQuestion('shock-rounds-mk2', 1000, 4000)).not.toContain('hain lightning');
    expect(researchQuestion('incendiary-rounds-mk3', 2500, 4000)).toContain(
      'Ignite and explode: each hit has a 10% chance to burst for 20% of a Shambler’s HP on every enemy within 40 px and set them on fire.',
    );
    expect(researchQuestion('incendiary-rounds-mk2', 1000, 4000)).not.toContain('xplode');
    expect(researchQuestion('toxin-rounds', 500, 2000)).toBe(
      'Research Toxin Rounds for 500 Scrap? Can be the squad’s starting ammo card. You have 2,000.',
    );
    expect(researchQuestion('toxin-rounds-mk2', 1000, 4000)).toContain(
      '2.3 / 3.45 / 4.6% of a Shambler’s HP a second) and burst +15% (17.25%)',
    );
    expect(researchQuestion('toxin-rounds-mk3', 2500, 4000)).toContain(
      '2.6 / 3.9 / 5.2%) and burst +30% (19.5%), in place of the +15%',
    );
    expect(researchQuestion('toxin-canister', 500, 2000)).toBe(
      'Research Toxin Canister for 500 Scrap? Can be the squad’s starting throwable. You have 2,000.',
    );
    expect(researchQuestion('toxin-canister-mk2', 1000, 4000)).toContain(
      'Cloud +15% (4.6% of a Shambler’s HP a second) and explosion +15% (34.5 / 37.95 / 41.4%)',
    );
    expect(researchQuestion('toxin-canister-mk3', 2500, 4000)).toContain(
      '+2 s cloud time (10 / 12 / 14 s), in place of the +15%',
    );
    expect(researchQuestion('incendiary-rounds-mk2', 1000, 4000)).toContain('3.45 / 6.9 / 10.35%');
  });

  it('buying from it goes through the same confirm, and redraws the tab', async () => {
    const { rc, st, calls, q } = mount(game(600));
    rc.open();
    kitTab().click();
    document.querySelector<HTMLElement>('#camp-panel-kit [data-id="shock-rounds"]')!.click();
    expect(q('#camp-panel-kit .research-go').textContent).toBe(
      'Research · 600/500 Scrap'.replace('600/', ''),
    );
    q('#camp-panel-kit .research-go').click();
    await flush();
    expect(calls).toEqual(['shock-rounds']);
    expect(st.game).toBeDefined();
  });

  it('the window stays open across a tab switch, and closing resets nothing it needs', () => {
    const { rc } = openKit(game(0));
    expect(rc.isOpen()).toBe(true);
    document.querySelector<HTMLButtonElement>('#camp-tab-upgrades')!.click();
    expect(rc.isOpen()).toBe(true);
    rc.close();
    expect(rc.isOpen()).toBe(false);
  });
});

describe('the Skills tab (ID-291)', () => {
  const open = (initial: GameState) => {
    const m = mount(initial);
    m.rc.open();
    document.querySelector<HTMLButtonElement>('#camp-tab-skills')!.click();
    return m;
  };

  it('is the third tab, counting its own 9 nodes', () => {
    expect(tabLabel('skills', 0, 9)).toBe('Skills · 0/9');
    expect(tabNodes('skills')).toHaveLength(9);
  });

  it('draws a fixed Airstrike tile (no button, not counted) and Gunship Run as the root of two rows', () => {
    open(game(0));
    const fixed = document.querySelector<HTMLElement>('#camp-panel-skills .research-fixed')!;
    expect(fixed.dataset.fixed).toBe('airstrike');
    expect(fixed.tagName).not.toBe('BUTTON');
    expect(fixed.textContent).toContain('Airstrike');
    expect(fixed.getAttribute('aria-label')).toBe('Airstrike, free, researched');
    expect(document.querySelectorAll('#camp-panel-skills .research-node')).toHaveLength(10);
    expect(node('gunship').style.gridRow).toMatch(/ \/ span 2$/);
    const heads = [...document.querySelectorAll('#camp-panel-skills .research-tier')].map(
      (h) => h.textContent,
    );
    expect(heads).toEqual(['Skill', 'I', 'II']);
    const rows = [...document.querySelectorAll('#camp-panel-skills .research-branch')].map(
      (h) => h.textContent,
    );
    expect(rows).toEqual(['Readiness', 'Firepower', 'Readiness', 'Firepower']);
  });

  it('a line from the Airstrike to each of its tier I nodes, one from Gunship Run to each of its own', () => {
    open(game(0));
    const lines = [...document.querySelectorAll<SVGElement>('#camp-panel-skills [data-from]')];
    const from = (f: string) => lines.filter((l) => l.dataset.from === f).map((l) => l.dataset.to);
    expect(from('airstrike').sort()).toEqual(['airstrike-fire-1', 'airstrike-ready-1']);
    expect(from('gunship').sort()).toEqual(['gunship-fire-1', 'gunship-ready-1']);
    expect(from('airstrike-ready-1')).toEqual(['airstrike-ready-2']);
  });

  it('Gunship Run is researched from the chart, and its paths wait for it', () => {
    const { st } = open(game(5000));
    expect(node('gunship').disabled).toBe(false);
    expect(node('gunship-ready-1').dataset.state).toBe('locked');
    st.game = game(5000, ['gunship']);
    expect(st.game.tech).toContain('gunship');
  });
});

describe('the Logistics tab (ID-312)', () => {
  const logiTab = (): HTMLButtonElement =>
    document.querySelector<HTMLButtonElement>('#camp-tab-logistics')!;
  const openLogi = (initial: GameState) => {
    const m = mount(initial);
    m.rc.open();
    logiTab().click();
    return m;
  };

  it('is the fourth tab, counting its own 35 nodes', () => {
    expect(tabLabel('logistics', 2, 35)).toBe('Logistics · 2/35');
    expect(tabNodes('logistics')).toEqual([
      'extra-reroll-1',
      'extra-reroll-2',
      'extra-reroll-3',
      'extra-ban-1',
      'extra-ban-2',
      'scrap-find-1',
      'scrap-find-2',
      'scrap-find-3',
      'scrap-haul-1',
      'scrap-haul-2',
      'scrap-haul-3',
      'recruiter-1',
      'recruiter-2',
      'recruiter-3',
      'gun-runner-1',
      'gun-runner-2',
      'gun-runner-3',
      'draftsman-1',
      'draftsman-2',
      'draftsman-3',
      'field-training-1',
      'field-training-2',
      'field-training-3',
      'swift-patrols-1',
      'swift-patrols-2',
      'swift-patrols-3',
      'bargain-crafting-1',
      'bargain-crafting-2',
      'auto-combine',
      'bulk-upgrade',
      'auto-salvage',
      'auto-best-gun',
      'card-block',
      'card-block-1',
      'card-block-2',
    ]);
    const { rc, st } = mount(game(0));
    rc.open();
    expect(logiTab().textContent).toBe('Logistics · 0/35');
    expect(Object.keys(TECH_TABS)).toEqual(['upgrades', 'kit', 'skills', 'grades', 'logistics']);
    st.game = game(0, ['extra-reroll-1', 'extra-reroll-2', 'extra-ban-1']);
    rc.refresh();
    expect(logiTab().textContent).toBe('Logistics · 3/35');
    // The other tabs count what they did.
    expect(document.querySelector('#camp-tab-upgrades')!.textContent).toBe('Upgrades · 0/14');
  });

  it('draws twelve rows in five groups (Card pick: Reroll, Ban, Block; Scrap: Find, Haul; Finds: Recruiter, Gun Runner, Draftsman; Growth: Training, Patrols, Crafting; Tools), no column headings, a node a tier', () => {
    openLogi(game(900));
    const pane = '#camp-panel-logistics';
    expect(document.querySelectorAll(`${pane} .research-tier`)).toHaveLength(0);
    expect(
      [...document.querySelectorAll(`${pane} .research-group`)].map((g) => [
        g.textContent,
        (g as HTMLElement).style.gridRow,
      ]),
    ).toEqual([
      ['Card pick', '1 / span 3'],
      ['Scrap', '4 / span 2'],
      ['Finds', '6 / span 3'],
      ['Growth', '9 / span 3'],
      ['Tools', '12 / span 1'],
    ]);
    expect(
      [...document.querySelectorAll(`${pane} .research-branch`)].map((b) => [
        b.textContent,
        (b as HTMLElement).style.gridRow,
      ]),
    ).toEqual([
      ['Reroll', '1'],
      ['Ban', '2'],
      ['Block', '3'],
      ['Find', '4'],
      ['Haul', '5'],
      ['Recruiter', '6'],
      ['Gun Runner', '7'],
      ['Draftsman', '8'],
      ['Training', '9'],
      ['Patrols', '10'],
      ['Crafting', '11'],
      ['Tools', '12'],
    ]);
    // A node sits in its branch's row, in the column of its tier (after the group and name columns).
    const at = [...document.querySelectorAll<HTMLElement>(`${pane} .research-node`)].map((n) => [
      n.dataset.id,
      n.style.gridRow,
      n.style.gridColumn,
    ]);
    expect(at).toEqual([
      ['extra-reroll-1', '1', '3'],
      ['extra-reroll-2', '1', '4'],
      ['extra-reroll-3', '1', '5'],
      ['extra-ban-1', '2', '3'],
      ['extra-ban-2', '2', '4'],
      // Card Block (ID-345): three tiers on the Block row, III listed first (it keeps its first ticket's id).
      ['card-block', '3', '5'],
      ['card-block-1', '3', '3'],
      ['card-block-2', '3', '4'],
      ['scrap-find-1', '4', '3'],
      ['scrap-find-2', '4', '4'],
      ['scrap-find-3', '4', '5'],
      ['scrap-haul-1', '5', '3'],
      ['scrap-haul-2', '5', '4'],
      ['scrap-haul-3', '5', '5'],
      ['recruiter-1', '6', '3'],
      ['recruiter-2', '6', '4'],
      ['recruiter-3', '6', '5'],
      ['gun-runner-1', '7', '3'],
      ['gun-runner-2', '7', '4'],
      ['gun-runner-3', '7', '5'],
      ['draftsman-1', '8', '3'],
      ['draftsman-2', '8', '4'],
      ['draftsman-3', '8', '5'],
      ['field-training-1', '9', '3'],
      ['field-training-2', '9', '4'],
      ['field-training-3', '9', '5'],
      ['swift-patrols-1', '10', '3'],
      ['swift-patrols-2', '10', '4'],
      ['swift-patrols-3', '10', '5'],
      ['bargain-crafting-1', '11', '3'],
      ['bargain-crafting-2', '11', '4'],
      // A tool's column is its chart slot (Auto Combine: slot 3), no lines.
      ['auto-combine', '12', '5'],
      ['bulk-upgrade', '12', '4'],
      ['auto-salvage', '12', '6'],
      ['auto-best-gun', '12', '3'],
    ]);
    expect(document.querySelector(`${pane} .research-chart`)!.getAttribute('aria-label')).toBe(
      'Logistics chart',
    );
    // A lines layer a group (ID-345: the rows' heights differ once a group is folded), over the four tier
    // columns (Auto Salvage's slot 4 makes the fourth) and the group's rows; one line per prerequisite
    // (20 in all: Card Block's two are the new ones).
    const layers = [...document.querySelectorAll<SVGElement>(`${pane} .research-lines`)];
    expect(layers.map((l) => [l.style.gridArea, l.getAttribute('viewBox')])).toEqual([
      ['1 / 3 / 4 / 7', '0 0 4 3'],
      ['4 / 3 / 6 / 7', '0 0 4 2'],
      ['6 / 3 / 9 / 7', '0 0 4 3'],
      ['9 / 3 / 12 / 7', '0 0 4 3'],
      ['12 / 3 / 13 / 7', '0 0 4 1'],
    ]);
    expect(layers.map((l) => l.querySelectorAll('line, path').length)).toEqual([5, 4, 6, 5, 0]);
    expect(
      [...document.querySelectorAll(`${pane} .research-lines [data-to^="card-block"]`)].map(
        (l) => (l as SVGElement).dataset.from + '>' + (l as SVGElement).dataset.to,
      ),
    ).toEqual(['card-block-2>card-block', 'card-block-1>card-block-2']);
  });

  it('shows each node in its state, with a picture, and its effect in the panel', () => {
    openLogi(game(500, ['extra-reroll-1']));
    expect(node('extra-reroll-1').dataset.state).toBe('done');
    expect(node('extra-reroll-2').dataset.state).toBe('short');
    expect(node('extra-reroll-3').dataset.state).toBe('locked');
    expect(node('extra-ban-1').dataset.state).toBe('open');
    expect(node('extra-ban-1').querySelector('.research-art')!.getAttribute('data-art')).toBe(
      'icon-ban',
    );
    expect(node('extra-reroll-2').querySelector('.research-art')!.getAttribute('data-art')).toBe(
      'icon-reroll',
    );
    node('extra-ban-1').click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Extra Ban I');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(
      '2 Bans a horde, in place of 1.',
    );
    expect(detail.querySelector('.research-needs')!.textContent).toBe('Needs: nothing');
  });

  it('shows the Growth nodes with a picture each, and says their numbers from the table (ID-315)', () => {
    openLogi(game(2000, ['field-training-1']));
    const art = (id: TechId) => node(id).querySelector('.research-art')!.getAttribute('data-art');
    expect(
      (
        [
          'field-training-1',
          'field-training-3',
          'swift-patrols-2',
          'bargain-crafting-1',
        ] as TechId[]
      ).map(art),
    ).toEqual(['icon-xp', 'icon-xp', 'icon-patrol-clock', 'icon-price-tag']);
    expect(node('field-training-1').dataset.state).toBe('done');
    expect(node('field-training-2').dataset.state).toBe('open');
    expect(node('field-training-3').dataset.state).toBe('locked');
    expect(node('swift-patrols-1').dataset.state).toBe('open');
    expect(node('bargain-crafting-2').dataset.state).toBe('locked');
    expect(TECH_EFFECT['field-training-1']).toBe('Survivor XP from a horde +10%.');
    expect(TECH_EFFECT['field-training-2']).toBe(
      'Survivor XP from a horde +20%, in place of the +10%.',
    );
    expect(TECH_EFFECT['field-training-3']).toBe(
      'Survivor XP from a horde +30%, in place of the +20%.',
    );
    expect(TECH_EFFECT['swift-patrols-1']).toBe(
      "World map trips 10% shorter (27 / 54 / 108 min); the map Reroll costs 45% of a win's Scrap (50% today).",
    );
    expect(TECH_EFFECT['swift-patrols-2']).toBe(
      '20% shorter (24 / 48 / 96 min), in place of 10%; Reroll 40%, in place of 45%.',
    );
    expect(TECH_EFFECT['swift-patrols-3']).toBe(
      '30% shorter (21 / 42 / 84 min), in place of 20%; Reroll 35%, in place of 40%.',
    );
    expect(TECH_EFFECT['bargain-crafting-1']).toBe(
      'A craft costs 15% less Scrap (20 to 220 becomes 17 to 187); a salvaged blueprint pays 7 Scrap (5 today).',
    );
    expect(TECH_EFFECT['bargain-crafting-2']).toBe(
      '30% less (14 to 154), in place of 15%; a salvaged blueprint pays 10, in place of 7.',
    );
    node('swift-patrols-1').click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Swift Patrols I');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(
      TECH_EFFECT['swift-patrols-1'],
    );
  });

  it('shows a Growth node short on the chart and whole to a screen reader and in the panel (ID-315)', () => {
    openLogi(game(500, ['field-training-1']));
    expect(node('field-training-2').querySelector('.research-node-name')!.textContent).toBe(
      'Training II',
    );
    expect(node('swift-patrols-3').querySelector('.research-node-name')!.textContent).toBe(
      'Patrols III',
    );
    expect(node('bargain-crafting-1').querySelector('.research-node-name')!.textContent).toBe(
      'Crafting I',
    );
    expect(node('bargain-crafting-2').querySelector('.research-node-face')!.textContent).toBe(
      'Needs Crafting I',
    );
    expect(node('bargain-crafting-2').getAttribute('aria-label')).toBe(
      'Bargain Crafting II, Needs Crafting I',
    );
    expect(node('field-training-1').getAttribute('aria-label')).toBe(
      'Field Training I, ✓ Researched',
    );
    // Other rows keep their whole names and no label of their own; a face the node may clip (ID-318)
    // is whole in the tooltip.
    expect(node('extra-ban-1').querySelector('.research-node-name')!.textContent).toBe(
      'Extra Ban I',
    );
    expect(node('extra-ban-1').hasAttribute('aria-label')).toBe(false);
    expect(node('extra-ban-2').title).toBe('Extra Ban II, Needs Extra Ban I');
    node('bargain-crafting-2').click();
    expect(
      document.querySelector('#camp-panel-logistics .research-detail .research-name')!.textContent,
    ).toBe('Bargain Crafting II');
    expect(
      document.querySelector('#camp-panel-logistics .research-detail .research-needs')!.textContent,
    ).toBe('Needs: ○ Bargain Crafting I');
  });

  it('shows the Tools row: Auto Combine in its slot (3), with the shotgun picture, open from the start and no line (ID-316)', () => {
    openLogi(game(600));
    const n = node('auto-combine');
    expect(n.querySelector('.research-art')!.getAttribute('data-art')).toBe('weapon-shotgun');
    expect(n.querySelector('.research-node-name')!.textContent).toBe('Auto Combine');
    expect(n.dataset.state).toBe('open');
    expect(
      [...document.querySelectorAll('#camp-panel-logistics .research-branch')].at(-1)!.textContent,
    ).toBe('Tools');
    n.click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Auto Combine');
    expect(detail.querySelector('.research-needs')!.textContent).toBe('Open from the start');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(TECH_EFFECT['auto-combine']);
    expect(TECH_EFFECT['auto-combine']).toContain('“Combine all”');
    // Short of Scrap it shows the Scrap it needs, as every open node does.
    openLogi(game(599));
    expect(node('auto-combine').dataset.state).toBe('short');
  });

  it('shows Bulk Upgrade in its slot (2), with the rank chevrons, open from the start and no line (ID-317)', () => {
    openLogi(game(400));
    const n = node('bulk-upgrade');
    expect(n.querySelector('.research-art')!.getAttribute('data-art')).toBe('icon-xp');
    expect(n.querySelector('.research-node-name')!.textContent).toBe('Bulk Upgrade');
    expect(n.dataset.state).toBe('open');
    n.click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Bulk Upgrade');
    expect(detail.querySelector('.research-needs')!.textContent).toBe('Open from the start');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(TECH_EFFECT['bulk-upgrade']);
    expect(TECH_EFFECT['bulk-upgrade']).toContain('“Upgrade squad”');
    // The two tools sit side by side in one row, slots 2 and 3.
    expect(n.style.gridRow).toBe(node('auto-combine').style.gridRow);
    expect(n.style.gridColumnStart).not.toBe(node('auto-combine').style.gridColumnStart);
    openLogi(game(399));
    expect(node('bulk-upgrade').dataset.state).toBe('short');
  });

  it('shows Auto Salvage in its slot (4), with the pistol picture, open from the start and no line (ID-318)', () => {
    openLogi(game(800));
    const n = node('auto-salvage');
    expect(n.querySelector('.research-art')!.getAttribute('data-art')).toBe('weapon-pistol');
    expect(n.querySelector('.research-node-name')!.textContent).toBe('Auto Salvage');
    expect(n.dataset.state).toBe('open');
    n.click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Auto Salvage');
    expect(detail.querySelector('.research-needs')!.textContent).toBe('Open from the start');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(TECH_EFFECT['auto-salvage']);
    expect(TECH_EFFECT['auto-salvage']).toContain('“Auto Salvage” setting');
    // The four tools sit side by side in one row, slots 1 (Auto Best Gun) to 4.
    expect(n.style.gridRow).toBe(node('auto-combine').style.gridRow);
    expect(n.style.gridRow).toBe(node('auto-best-gun').style.gridRow);
    expect(n.style.gridColumnStart).toBe('6');
    // Slot 4 is a column, not a Tier 4 combo: no purple edge, no line.
    expect(n.dataset.combo).toBeUndefined();
    openLogi(game(799));
    expect(node('auto-salvage').dataset.state).toBe('short');
  });

  it('shows Auto Best Gun in its slot (1), with the rifle picture, open from the start and no line (ID-319)', () => {
    openLogi(game(300));
    const n = node('auto-best-gun');
    expect(n.querySelector('.research-art')!.getAttribute('data-art')).toBe('weapon-rifle');
    expect(n.querySelector('.research-node-name')!.textContent).toBe('Auto Best Gun');
    expect(n.dataset.state).toBe('open');
    n.click();
    const detail = document.querySelector('#camp-panel-logistics .research-detail')!;
    expect(detail.querySelector('.research-name')!.textContent).toBe('Auto Best Gun');
    expect(detail.querySelector('.research-needs')!.textContent).toBe('Open from the start');
    expect(detail.querySelector('.research-effect')!.textContent).toBe(
      TECH_EFFECT['auto-best-gun'],
    );
    expect(TECH_EFFECT['auto-best-gun']).toContain('“Auto” switch beside “Best gun for everyone”');
    // Slot 1 is the first tier column, left of Bulk Upgrade (slot 2), on the same row, no purple edge.
    expect(Number(n.style.gridColumnStart)).toBe(
      Number(node('bulk-upgrade').style.gridColumnStart) - 1,
    );
    expect(n.style.gridRow).toBe(node('bulk-upgrade').style.gridRow);
    expect(n.dataset.combo).toBeUndefined();
    openLogi(game(299));
    expect(node('auto-best-gun').dataset.state).toBe('short');
  });

  it('says the new counts, from the table', () => {
    expect(TECH_EFFECT['extra-reroll-1']).toBe('4 Rerolls a horde, in place of 3.');
    expect(TECH_EFFECT['extra-reroll-2']).toBe('5 Rerolls a horde, in place of the 4.');
    expect(TECH_EFFECT['extra-reroll-3']).toBe('6 Rerolls a horde, in place of the 5.');
    expect(TECH_EFFECT['extra-ban-1']).toBe('2 Bans a horde, in place of 1.');
    expect(TECH_EFFECT['extra-ban-2']).toBe('3 Bans a horde, in place of the 2.');
  });

  it('shows the Scrap nodes with a picture each, and says their numbers from the table (ID-313)', () => {
    openLogi(game(900, ['scrap-find-1']));
    const art = (id: TechId) => node(id).querySelector('.research-art')!.getAttribute('data-art');
    expect((['scrap-find-1', 'scrap-find-2', 'scrap-find-3'] as TechId[]).map(art)).toEqual([
      'icon-cash',
      'icon-cash',
      'icon-cash',
    ]);
    expect((['scrap-haul-1', 'scrap-haul-2', 'scrap-haul-3'] as TechId[]).map(art)).toEqual([
      'icon-scrap',
      'icon-scrap',
      'icon-scrap',
    ]);
    expect(node('scrap-find-1').dataset.state).toBe('done');
    expect(node('scrap-find-2').dataset.state).toBe('open');
    expect(node('scrap-haul-1').dataset.state).toBe('open');
    expect(node('scrap-haul-2').dataset.state).toBe('locked');
    expect(TECH_EFFECT['scrap-find-1']).toBe('Each win has a 10% chance to pay +50% of its Scrap.');
    expect(TECH_EFFECT['scrap-find-2']).toBe('20% chance, in place of the 10%.');
    expect(TECH_EFFECT['scrap-find-3']).toBe('30% chance, in place of the 20%.');
    expect(TECH_EFFECT['scrap-haul-1']).toBe('Win Scrap +10%.');
    expect(TECH_EFFECT['scrap-haul-2']).toBe('Win Scrap +20%, in place of the +10%.');
    expect(TECH_EFFECT['scrap-haul-3']).toBe('Win Scrap +30%, in place of the +20%.');
    expect(researchQuestion('scrap-haul-1', 600, 1000)).toBe(
      'Research Scrap Haul I for 600 Scrap? Win Scrap +10%. You have 1,000.',
    );
  });

  it('shows the Finds nodes with a picture each, and says their numbers from the table (ID-314)', () => {
    openLogi(game(900, ['recruiter-1']));
    const art = (id: TechId) => node(id).querySelector('.research-art')!.getAttribute('data-art');
    expect((['recruiter-1', 'recruiter-2', 'recruiter-3'] as TechId[]).map(art)).toEqual([
      'gunner-pistol-idle',
      'gunner-pistol-idle',
      'gunner-pistol-idle',
    ]);
    expect((['gun-runner-1', 'gun-runner-2', 'gun-runner-3'] as TechId[]).map(art)).toEqual([
      'weapon-smg',
      'weapon-smg',
      'weapon-smg',
    ]);
    expect((['draftsman-1', 'draftsman-2', 'draftsman-3'] as TechId[]).map(art)).toEqual([
      'icon-fix',
      'icon-fix',
      'icon-fix',
    ]);
    expect(node('recruiter-1').dataset.state).toBe('done');
    expect(node('recruiter-2').dataset.state).toBe('short');
    expect(node('gun-runner-1').dataset.state).toBe('open');
    expect(node('gun-runner-2').dataset.state).toBe('locked');
    expect(TECH_EFFECT['recruiter-1']).toBe(
      'A survivor joins a first clear at 20% (with 6 survivors or more) and a replay win at 6%, in place of 15% and 5%.',
    );
    expect(TECH_EFFECT['recruiter-3']).toBe(
      'A survivor joins a first clear at 30% (with 6 survivors or more) and a replay win at 8%, in place of 25% and 7%.',
    );
    expect(TECH_EFFECT['gun-runner-1']).toBe(
      "Each of a win's 2 bonus-gun rolls hits at 55%, in place of 50%.",
    );
    expect(TECH_EFFECT['gun-runner-3']).toBe(
      "Each of a win's 2 bonus-gun rolls hits at 65%, in place of 60%.",
    );
    expect(TECH_EFFECT['draftsman-1']).toBe('A win drops a blueprint at 20%, in place of 15%.');
    expect(TECH_EFFECT['draftsman-2']).toBe('A win drops a blueprint at 25%, in place of 20%.');
    expect(researchQuestion('draftsman-1', 400, 1000)).toBe(
      'Research Draftsman I for 400 Scrap? A win drops a blueprint at 20%, in place of 15%. You have 1,000.',
    );
  });

  it('asks with the effect repeated on every node, even Tier 1', () => {
    expect(researchQuestion('extra-reroll-1', 300, 1000)).toBe(
      'Research Extra Reroll I for 300 Scrap? 4 Rerolls a horde, in place of 3. You have 1,000.',
    );
    expect(researchQuestion('extra-ban-2', 1500, 2000)).toBe(
      'Research Extra Ban II for 1,500 Scrap? 3 Bans a horde, in place of the 2. You have 2,000.',
    );
  });

  it('buys through the same confirm and redraws the tab', async () => {
    const { calls, q } = openLogi(game(300));
    node('extra-reroll-1').click();
    expect(q('#camp-panel-logistics .research-go').textContent).toBe('Research · 300 Scrap');
    q('#camp-panel-logistics .research-go').click();
    await flush();
    expect(calls).toEqual(['extra-reroll-1']);
  });

  it('lights the top-bar dot from the start: Extra Reroll I (300 Scrap) is open', () => {
    // Every other node bought (the Upgrades' 200 would light it at 299 too).
    const others = TECH_IDS.filter((id) => !tabNodes('logistics').includes(id));
    const { rc, st } = mount(game(300, others));
    rc.refresh();
    expect(document.querySelector<HTMLElement>('.research-dot')!.hidden).toBe(false);
    st.game = game(299, others);
    rc.refresh();
    expect(document.querySelector<HTMLElement>('.research-dot')!.hidden).toBe(true);
  });
});

describe('slot nodes: the panel names the group, not a tier (ID-316, ID-334)', () => {
  const meta = (id: TechId): string => {
    document.body.replaceChildren();
    const root = document.createElement('div');
    document.body.append(root);
    const rc = createResearchCenter(root, {
      state: () => ({ game: game(0), canBuy: true, resumes: false }),
      onResearch: () => ({ ok: true, text: 'done' }),
      onBlock: () => ({ ok: true }),
    });
    rc.open();
    document.querySelector<HTMLButtonElement>('#camp-tab-logistics')!.click();
    node(id).click();
    return document.querySelector('#camp-panel-logistics .research-meta')!.textContent!;
  };

  it('reads "Tools" for all four tools, "Tier n · Branch" for the rest (Card Block included)', () => {
    for (const id of ['auto-best-gun', 'bulk-upgrade', 'auto-combine', 'auto-salvage'] as const)
      expect(meta(id), id).toBe('Tools');
    // Card Block (ID-345) is three tiers of a row now, no slot node.
    expect(meta('card-block')).toBe('Tier 3 · Block');
    expect(meta('card-block-1')).toBe('Tier 1 · Block');
    expect(meta('extra-ban-2')).toBe('Tier 2 · Ban');
    expect(meta('extra-reroll-1')).toBe('Tier 1 · Reroll');
  });

  it('Card Block I needs nothing, II and III need the tier before, all with the struck-out ring and a line from the tier before (ID-345)', () => {
    meta('card-block-1');
    expect(document.querySelector('#camp-panel-logistics .research-needs')!.textContent).toBe(
      'Needs: nothing',
    );
    meta('card-block');
    expect(document.querySelector('#camp-panel-logistics .research-needs')!.textContent).toBe(
      'Needs: ○ Card Block II',
    );
    for (const id of ['card-block-1', 'card-block-2', 'card-block'] as const) {
      const n = node(id);
      expect(n.dataset.combo).toBeUndefined();
      expect(n.querySelector('.research-art')!.getAttribute('data-art')).toBe('icon-ban');
    }
    const into = (id: string) =>
      document.querySelectorAll(`#camp-panel-logistics .research-lines [data-to="${id}"]`);
    expect(into('card-block-1')).toHaveLength(0);
    expect(into('card-block-2')).toHaveLength(1);
    expect(into('card-block')).toHaveLength(1);
  });
});

describe('Card Block (ID-334)', () => {
  const six: UpgradeId[] = [
    'ricochet',
    'sharpshooter',
    'rapid-fire',
    'long-sight',
    'speed-loaders',
    'repair-crew',
  ];
  function open(
    blocks: UpgradeId[] = [],
    opts: { canBuy?: boolean; tech?: TechId[]; kit?: GameState['kit'] } = {},
    onBlock: ResearchOptions['onBlock'] = () => ({ ok: true }),
  ) {
    document.body.replaceChildren();
    const root = document.createElement('div');
    document.body.append(root);
    const base = game(0, opts.tech ?? ['card-block-1', 'card-block-2', 'card-block']);
    const st: ResearchState = {
      game: {
        ...base,
        ...(blocks.length > 0 ? { cardBlock: blocks } : {}),
        ...(opts.kit ? { kit: opts.kit } : {}),
      },
      canBuy: opts.canBuy ?? true,
      resumes: false,
    };
    const toggled: UpgradeId[] = [];
    const rc = createResearchCenter(root, {
      state: () => st,
      onResearch: () => ({ ok: true, text: 'done' }),
      onBlock: (id) => {
        toggled.push(id);
        return onBlock(id);
      },
    });
    rc.open();
    document.querySelector<HTMLButtonElement>('#camp-tab-logistics')!.click();
    node(opts.tech?.length === 0 ? 'card-block-1' : 'card-block').click();
    const q = <T extends Element = HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;
    const choose = () => q<HTMLButtonElement>('#camp-panel-logistics .research-choose');
    const chip = (id: string) => q<HTMLButtonElement>(`.research-block-chip[data-card="${id}"]`);
    const status = () =>
      [...document.querySelectorAll('.research-status')].map((e) => e.textContent).join('');
    return { rc, st, toggled, q, choose, chip, status };
  }

  it('shows "n/6 blocked" on its face once researched, and a Choose cards button in its panel', () => {
    const m = open(['ricochet', 'sharpshooter']);
    expect(node('card-block').querySelector('.research-node-face')!.textContent).toBe(
      '2/6 blocked',
    );
    expect(node('card-block').dataset.state).toBe('done');
    expect(m.q('#camp-panel-logistics .research-done').textContent).toBe('✓ Researched');
    expect(m.choose().textContent).toBe('Choose cards');
    expect(open().q('.research-node[data-id="card-block"] .research-node-face').textContent).toBe(
      '0/6 blocked',
    );
  });

  it('shows no button before it is researched, and the face is its price', () => {
    const m = open([], { tech: [] });
    expect(document.querySelector('#camp-panel-logistics .research-choose')).toBeNull();
    expect(node('card-block-1').querySelector('.research-node-face')!.textContent).toBe(
      '0/500 Scrap',
    );
    expect(m.q('#camp-panel-logistics .research-go').textContent).toBe('Research · 0/500 Scrap');
  });

  it('a list saved without the node is read as none by blocksOf: the face shows the price', () => {
    open(six, { tech: [] });
    expect(node('card-block-1').dataset.state).toBe('short');
  });

  it('opens a picker in place of the chart and panel: heading, rule line, one chip a card, Done', () => {
    const m = open(['ricochet']);
    m.choose().click();
    expect(m.q('.research-block-head').textContent).toBe('Blocked cards · 1/6');
    expect(m.q('.research-block-rules').textContent).toBe(BLOCK_RULE);
    expect(m.q<HTMLElement>('#camp-panel-logistics .research-scroll').hidden).toBe(true);
    expect(m.q<HTMLElement>('#camp-panel-logistics .research-detail').hidden).toBe(true);
    expect(m.q<HTMLElement>('.research-block-pane').hidden).toBe(false);
    expect(m.q('#camp-panel-logistics').dataset.picker).toBe('true');
    const chips = [...document.querySelectorAll<HTMLElement>('.research-block-chip')];
    // The next fight's pool on Normal at Horde 1: the squad cards less the boss cards not yet unlocked.
    expect(chips.length).toBe(23);
    expect(new Set(chips.map((c) => c.dataset.card)).size).toBe(chips.length);
    for (const c of chips) expect(BLOCK_POOL).toContain(c.dataset.card);
    expect(m.chip('ricochet').getAttribute('aria-pressed')).toBe('true');
    expect(m.chip('sharpshooter').getAttribute('aria-pressed')).toBe('false');
    expect(m.chip('ricochet').textContent).toBe('Ricochet');
    expect(m.q('.research-block-done').textContent).toBe('Done');
    // Every chip has its picture, decoratively.
    expect(m.chip('ricochet').querySelector('img')!.alt).toBe('');
    // A chip is a real button: Tab reaches it, Enter and Space press it.
    expect(m.chip('ricochet').tagName).toBe('BUTTON');
  });

  it('a chip press asks the app, redraws, and keeps the order and the focus', () => {
    const m = open();
    m.choose().click();
    const order = () =>
      [...document.querySelectorAll<HTMLElement>('.research-block-chip')].map(
        (c) => c.dataset.card,
      );
    const before = order();
    m.st.game = { ...m.st.game, cardBlock: ['sharpshooter'] };
    m.chip('sharpshooter').click();
    expect(m.toggled).toEqual(['sharpshooter']);
    expect(order()).toEqual(before);
    expect(m.chip('sharpshooter').getAttribute('aria-pressed')).toBe('true');
    expect(m.q('.research-block-head').textContent).toBe('Blocked cards · 1/6');
    expect(document.activeElement).toBe(m.chip('sharpshooter'));
    expect(m.status()).toBe('');
  });

  it('a refusal (the seventh block) is on the status line, flagged, and the chip stays tappable', () => {
    const m = open(six, {}, () => ({
      ok: false,
      code: 'block-full',
      max: CARD_BLOCK.tiers[0].cap,
      next: null,
    }));
    m.choose().click();
    const other = [...document.querySelectorAll<HTMLButtonElement>('.research-block-chip')].find(
      (c) => c.getAttribute('aria-pressed') === 'false',
    )!;
    other.click();
    expect(m.status()).toBe('6 cards blocked. Unblock one first.');
    expect(document.querySelector('.research-status[data-tone="refused"]')).not.toBeNull();
    expect(other.hasAttribute('aria-disabled')).toBe(false);
  });

  it('the repeatable warning shows for any blocked repeatable card, not before', () => {
    const rule = (blocks: UpgradeId[]) => {
      const m = open(blocks);
      m.choose().click();
      expect(m.q('.research-block-rules').textContent).toBe(BLOCK_RULE);
      return document.querySelector('.research-block-warn')?.textContent ?? null;
    };
    expect(rule(['ricochet'])).toBeNull();
    // Each of the four repeatable cards trips it, one at a time.
    for (const id of ['sharpshooter', 'rapid-fire', 'long-sight', 'repair-crew'] as const)
      expect(rule([id]), id).toBe(BLOCK_REPEAT_WARN);
    expect(BLOCK_REPEAT_WARN).toBe('With repeatable cards blocked, late picks can come up empty.');
  });

  it('a blocked starting card says it stays at Lv 1', () => {
    const m = open(['incendiary-rounds'], {
      tech: ['card-block-1', 'card-block-2', 'card-block', 'incendiary-rounds'],
      kit: { ammo: 'incendiary-rounds' },
    });
    m.choose().click();
    expect(m.q('.research-block-rules').textContent).toBe(BLOCK_RULE);
    expect(m.q('.research-block-warn').textContent).toBe(BLOCK_START_NOTE);
    // A start pick that is not blocked says nothing about it.
    const n = open(['ricochet'], {
      tech: ['card-block-1', 'card-block-2', 'card-block', 'incendiary-rounds'],
      kit: { ammo: 'incendiary-rounds' },
    });
    n.choose().click();
    expect(n.q('.research-block-rules').textContent).toBe(BLOCK_RULE);
    expect(document.querySelector('.research-block-warn')).toBeNull();
  });

  it('in a fight every chip is aria-disabled and the note replaces the rule line', () => {
    const m = open(['ricochet'], { canBuy: false }, () => ({
      ok: false,
      reason: BLOCK_FIGHT_NOTE,
    }));
    m.choose().click();
    expect(m.q('.research-block-rules').textContent).toBe(BLOCK_FIGHT_NOTE);
    for (const c of document.querySelectorAll('.research-block-chip'))
      expect(c.getAttribute('aria-disabled')).toBe('true');
    m.chip('sharpshooter').click();
    expect(m.status()).toBe(BLOCK_FIGHT_NOTE);
  });

  it('lists a blocked card the next pool lacks (a Hell card on Normal) as "not in the next fight", after the pool', () => {
    // The six mode cards follow the squad cards in the pool: none is in a Normal fight's pool.
    const mode = BLOCK_POOL.slice(-9, -3)[0]!;
    const m = open([mode]);
    m.choose().click();
    const chips = [...document.querySelectorAll<HTMLElement>('.research-block-chip')];
    const last = chips.at(-1)!;
    expect(last.dataset.card).toBe(mode);
    expect(last.querySelector('.research-block-note')!.textContent).toBe(BLOCK_NOT_NEXT);
    expect(BLOCK_NOT_NEXT).toBe('not in the next fight');
    expect(last.getAttribute('aria-pressed')).toBe('true');
    expect(chips.slice(0, -1).some((c) => c.querySelector('.research-block-note'))).toBe(false);
  });

  it('Done and Esc go back to the chart with the panel and the focus on Choose cards', () => {
    const m = open();
    m.choose().click();
    m.q<HTMLButtonElement>('.research-block-done').click();
    expect(m.q<HTMLElement>('.research-block-pane').hidden).toBe(true);
    expect(m.q<HTMLElement>('#camp-panel-logistics .research-detail').hidden).toBe(false);
    expect(document.activeElement).toBe(m.choose());
    m.choose().click();
    m.q('#camp-panel-logistics')
      .closest('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(m.q<HTMLElement>('.research-block-pane').hidden).toBe(true);
    // The window is still open: Esc stepped back a layer.
    expect(m.rc.isOpen()).toBe(true);
  });

  it('names a locked boss card and an unresearched Tier 4 card the same way: not in the next fight', () => {
    const m = open(['hollow-points', BLOCK_POOL.at(-1)!]);
    m.choose().click();
    const notes = [...document.querySelectorAll<HTMLElement>('.research-block-chip')]
      .filter((c) => c.querySelector('.research-block-note'))
      .map((c) => [c.dataset.card, c.querySelector('.research-block-note')!.textContent]);
    expect(notes).toEqual([
      ['hollow-points', BLOCK_NOT_NEXT],
      [BLOCK_POOL.at(-1), BLOCK_NOT_NEXT],
    ]);
  });
});

describe('collapsible Logistics groups (ID-345)', () => {
  const KEY = 'idle-defender.logistics-collapsed';
  const mem = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };
  function open(initial: Record<string, string> = {}, tech: TechId[] = []) {
    document.body.replaceChildren();
    const root = document.createElement('div');
    document.body.append(root);
    const storage = mem(initial);
    const st: ResearchState = { game: game(0, tech), canBuy: true, resumes: false };
    const rc = createResearchCenter(root, {
      state: () => st,
      onResearch: () => ({ ok: true, text: 'done' }),
      onBlock: () => ({ ok: true }),
      storage,
    });
    rc.open();
    document.querySelector<HTMLButtonElement>('#camp-tab-logistics')!.click();
    return { rc, st, storage };
  }
  const pane = '#camp-panel-logistics';
  const group = (id: string) =>
    document.querySelector<HTMLButtonElement>(`${pane} .research-group[data-group="${id}"]`)!;
  const nodeIds = () =>
    [...document.querySelectorAll<HTMLElement>(`${pane} .research-node`)].map((n) => n.dataset.id);

  it('the first show picks a node of a group on show, not a folded one (stored folds)', () => {
    open({ [KEY]: '{"card-pick":true}' });
    expect(nodeIds().some((id) => id!.startsWith('extra-') || id!.startsWith('card-block'))).toBe(
      false,
    );
    const picked = document.querySelector<HTMLElement>(
      `${pane} .research-node[aria-pressed="true"]`,
    )!;
    expect(picked.dataset.id).toMatch(/^scrap-/);
    expect(document.querySelector(`${pane} .research-none`)).toBeNull();
  });

  it('with every group stored folded the panel is the empty text', () => {
    open({
      [KEY]: '{"card-pick":true,"scrap":true,"finds":true,"growth":true,"tools":true}',
    });
    expect(nodeIds()).toEqual([]);
    expect(document.querySelector(`${pane} .research-none`)!.textContent).toBe(
      'Pick a node to see what it does.',
    );
  });

  it('each group label is a real button with aria-expanded; all start expanded', () => {
    open();
    const groups = [...document.querySelectorAll<HTMLButtonElement>(`${pane} .research-group`)];
    expect(groups.map((g) => g.tagName)).toEqual([
      'BUTTON',
      'BUTTON',
      'BUTTON',
      'BUTTON',
      'BUTTON',
    ]);
    expect(groups.map((g) => g.type)).toEqual(Array(5).fill('button'));
    expect(groups.map((g) => g.getAttribute('aria-expanded'))).toEqual(Array(5).fill('true'));
    expect(groups.map((g) => g.textContent)).toEqual([
      'Card pick',
      'Scrap',
      'Finds',
      'Growth',
      'Tools',
    ]);
    expect(nodeIds()).toHaveLength(35);
    expect(document.querySelector<HTMLElement>(`${pane} .research-chart`)!.dataset.folded).toBe(
      'false',
    );
  });

  it('a click collapses a group to one short row: its name, its count and a chevron; its nodes and lines are gone', () => {
    const { storage } = open({}, [
      'extra-reroll-1',
      'extra-reroll-2',
      'card-block-1',
      'card-block-2',
    ]);
    group('card-pick').click();
    const g = group('card-pick');
    expect(g.getAttribute('aria-expanded')).toBe('false');
    expect(g.textContent).toBe('Card pick · 4/8');
    expect(g.querySelector('.research-group-chevron')!.getAttribute('aria-hidden')).toBe('true');
    expect(g.style.gridRow).toBe('1 / span 1');
    expect(g.style.gridColumn).toBe('1 / span 6');
    expect(nodeIds()).toHaveLength(35 - 8);
    expect(nodeIds().some((id) => id!.startsWith('extra-') || id!.startsWith('card-block'))).toBe(
      false,
    );
    // One lines layer fewer, and the rows under it moved up.
    expect(document.querySelectorAll(`${pane} .research-lines`)).toHaveLength(4);
    expect(group('scrap').style.gridRow).toBe('2 / span 2');
    expect(node('scrap-find-1').style.gridRow).toBe('2');
    expect(
      document.querySelector<HTMLElement>(`${pane} .research-chart`)!.style.gridTemplateRows,
    ).toBe(
      'var(--logi-head) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row) var(--logi-row)',
    );
    expect(document.querySelector<HTMLElement>(`${pane} .research-chart`)!.dataset.folded).toBe(
      'true',
    );
    // It is remembered, not part of the save.
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({
      'card-pick': true,
      scrap: false,
      finds: false,
      growth: false,
      tools: false,
    });
    // A second click expands it again.
    group('card-pick').click();
    expect(group('card-pick').getAttribute('aria-expanded')).toBe('true');
    expect(nodeIds()).toHaveLength(35);
  });

  it('Enter and Space press the button (a real button), and focus stays on the label', () => {
    open();
    const before = group('tools');
    before.focus();
    // A real button turns Enter and Space into a click (jsdom: the click itself).
    before.click();
    expect(document.activeElement).toBe(group('tools'));
    expect(group('tools').getAttribute('aria-expanded')).toBe('false');
    group('tools').click();
    expect(document.activeElement).toBe(group('tools'));
    expect(group('tools').getAttribute('aria-expanded')).toBe('true');
  });

  it('every group collapsed is five short rows; counts add up to the tab’s 35', () => {
    open({}, ['auto-combine']);
    for (const id of ['card-pick', 'scrap', 'finds', 'growth', 'tools']) group(id).click();
    expect(nodeIds()).toHaveLength(0);
    expect(document.querySelectorAll(`${pane} .research-lines`)).toHaveLength(0);
    expect(
      [...document.querySelectorAll(`${pane} .research-group`)].map((g) => g.textContent),
    ).toEqual(['Card pick · 0/8', 'Scrap · 0/6', 'Finds · 0/9', 'Growth · 0/8', 'Tools · 1/4']);
  });

  it('the panel goes back to its empty state when the selected node’s group collapses, and stays for another group', () => {
    open();
    node('scrap-find-1').click();
    expect(document.querySelector(`${pane} .research-name`)!.textContent).toBe('Scrap Find I');
    group('card-pick').click();
    expect(document.querySelector(`${pane} .research-name`)!.textContent).toBe('Scrap Find I');
    group('scrap').click();
    expect(document.querySelector(`${pane} .research-name`)).toBeNull();
    expect(document.querySelector(`${pane} .research-none`)!.textContent).toBe(NONE_PICKED);
    expect(document.querySelector(`${pane} .research-go`)).toBeNull();
    // Expanding it again selects nothing by itself.
    group('scrap').click();
    expect(document.querySelector(`${pane} .research-name`)).toBeNull();
    node('scrap-find-1').click();
    expect(document.querySelector(`${pane} .research-name`)!.textContent).toBe('Scrap Find I');
  });

  it('a stored collapse is read on the next open; all groups expand when the stored value is hostile', () => {
    open({ [KEY]: '{"scrap":true,"tools":true}' });
    expect(group('scrap').getAttribute('aria-expanded')).toBe('false');
    expect(group('tools').getAttribute('aria-expanded')).toBe('false');
    expect(group('finds').getAttribute('aria-expanded')).toBe('true');
    for (const raw of [
      '{"scrap":"yes"}',
      '{"bogus":true}',
      '[]',
      'x'.repeat(5000),
      '{"__proto__":{}}',
    ]) {
      open({ [KEY]: raw });
      expect(
        [...document.querySelectorAll(`${pane} .research-group`)].map((g) =>
          g.getAttribute('aria-expanded'),
        ),
        raw.slice(0, 20),
      ).toEqual(Array(5).fill('true'));
    }
  });

  it('Card Block’s Choose cards survives a collapse and a re-expand of its group', () => {
    open({}, ['card-block-1']);
    node('card-block-1').click();
    expect(document.querySelector(`${pane} .research-choose`)).not.toBeNull();
    group('card-pick').click();
    group('card-pick').click();
    node('card-block-1').click();
    expect(document.querySelector(`${pane} .research-choose`)).not.toBeNull();
  });

  it('the other tabs are unchanged: no group buttons, their chart as before', () => {
    open();
    document.querySelector<HTMLButtonElement>('#camp-tab-upgrades')!.click();
    expect(document.querySelectorAll('#camp-panel-upgrades .research-group')).toHaveLength(0);
    expect(document.querySelectorAll('#camp-panel-upgrades .research-lines')).toHaveLength(1);
    expect(document.querySelectorAll('#camp-panel-upgrades .research-tier')).toHaveLength(4);
  });
});
