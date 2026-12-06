// ID-345: the Logistics tab's collapsible groups, the layout (pure: no DOM, no storage).
import { describe, expect, it } from 'vitest';
import { TECH_GROUPS, TECH_TABS, type TechGroup, type TechId } from '../core/techdata.ts';
import type { LogisticsFolds } from '../storage/settings.ts';
import { groupCount, groupNodes, groupOf, groupRows } from './logisticsgroups.ts';

const open = (): LogisticsFolds => ({
  'card-pick': false,
  scrap: false,
  finds: false,
  growth: false,
  tools: false,
});
const folded = (...ids: TechGroup[]): LogisticsFolds => ({
  ...open(),
  ...Object.fromEntries(ids.map((id) => [id, true])),
});

describe('groupRows', () => {
  it('lays every group out in a row a branch: twelve rows with all expanded', () => {
    const { groups, tracks } = groupRows(open());
    expect(tracks).toHaveLength(12);
    expect(tracks.every((t) => t === 'row')).toBe(true);
    expect(groups.map((g) => [g.id, g.row, g.span])).toEqual([
      ['card-pick', 1, 3],
      ['scrap', 4, 2],
      ['finds', 6, 3],
      ['growth', 9, 3],
      ['tools', 12, 1],
    ]);
    expect(tracks).toHaveLength(TECH_TABS.logistics.length);
  });

  it('a collapsed group is one head row, and the groups under it move up', () => {
    const { groups, tracks } = groupRows(folded('card-pick', 'finds'));
    expect(groups.map((g) => [g.id, g.row, g.span, g.folded])).toEqual([
      ['card-pick', 1, 1, true],
      ['scrap', 2, 2, false],
      ['finds', 4, 1, true],
      ['growth', 5, 3, false],
      ['tools', 8, 1, false],
    ]);
    expect(tracks).toEqual(['head', 'row', 'row', 'head', 'row', 'row', 'row', 'row']);
  });

  it('every group collapsed is five head rows', () => {
    const { tracks } = groupRows(folded('card-pick', 'scrap', 'finds', 'growth', 'tools'));
    expect(tracks).toEqual(['head', 'head', 'head', 'head', 'head']);
  });
});

describe('group counts', () => {
  it('count the nodes of a group, Card pick 8 (Reroll 3, Ban 2, Block 3)', () => {
    expect(groupNodes('card-pick')).toHaveLength(8);
    expect(groupCount('card-pick', [])).toEqual({ done: 0, total: 8 });
    const have: TechId[] = ['extra-reroll-1', 'extra-reroll-2', 'card-block-1', 'card-block-2'];
    expect(groupCount('card-pick', have)).toEqual({ done: 4, total: 8 });
    expect(groupCount('scrap', have)).toEqual({ done: 0, total: 6 });
    expect(TECH_GROUPS.reduce((n, g) => n + groupNodes(g.id).length, 0)).toBe(35);
  });

  it('say which group a node is in', () => {
    expect(groupOf('card-block')).toBe('card-pick');
    expect(groupOf('card-block-1')).toBe('card-pick');
    expect(groupOf('auto-salvage')).toBe('tools');
    expect(groupOf('scrap-haul-2')).toBe('scrap');
  });
});
