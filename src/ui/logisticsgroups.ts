// The Logistics tab's collapsible groups (ID-345): which rows the chart draws and where. Each group's
// rows (a row per branch) sit in the grid under a group button; a collapsed group is one short row (its
// name, its count and a chevron) and draws none of its nodes or lines. Pure: no DOM, no storage.
import {
  TECH,
  TECH_GROUPS,
  TECH_IDS,
  type TechBranch,
  type TechGroup,
  type TechId,
} from '../core/techdata.ts';
import type { LogisticsFolds } from '../storage/settings.ts';

/** One group in the grid: its first grid row and how many rows it takes. */
export interface GroupRows {
  id: TechGroup;
  branches: readonly TechBranch[];
  folded: boolean;
  /** The first grid row (1-based). */
  row: number;
  /** The rows taken: a row per branch, or one head row when folded. */
  span: number;
}

/** The groups' places for `folds`, top to bottom, and the kind of every grid row in order ('head' is a folded group's). */
export function groupRows(folds: LogisticsFolds): {
  groups: GroupRows[];
  tracks: ('row' | 'head')[];
} {
  const groups: GroupRows[] = [];
  const tracks: ('row' | 'head')[] = [];
  for (const g of TECH_GROUPS) {
    const folded = folds[g.id];
    const span = folded ? 1 : g.branches.length;
    groups.push({ id: g.id, branches: g.branches, folded, row: tracks.length + 1, span });
    for (let i = 0; i < span; i++) tracks.push(folded ? 'head' : 'row');
  }
  return { groups, tracks };
}

/** The nodes of a group, in table order. */
export const groupNodes = (id: TechGroup): TechId[] => {
  const branches = TECH_GROUPS.find((g) => g.id === id)!.branches;
  return TECH_IDS.filter((t) => branches.includes(TECH[t].branch));
};

/** How many of a group's nodes `have` holds and how many it has: the "4/8" of "Card pick · 4/8". */
export const groupCount = (
  id: TechGroup,
  have: readonly TechId[],
): { done: number; total: number } => {
  const nodes = groupNodes(id);
  return { done: nodes.filter((t) => have.includes(t)).length, total: nodes.length };
};

/** The group a node is in. */
export const groupOf = (id: TechId): TechGroup =>
  TECH_GROUPS.find((g) => g.branches.includes(TECH[id].branch))!.id;
