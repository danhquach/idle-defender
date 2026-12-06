// The Research Center's buying rules (ID-263): which nodes are open, what a purchase does,
// and the allow-list the save reader uses. Pure: no RNG, no clock, no DOM. There is no refund.
import { TECH, TECH_IDS, type TechId } from './techdata.ts';
import type { GameState } from './game.ts';
import { modeUnlocked, type ModeProgress } from './modes.ts';
import type { Refusal } from './refusal.ts';

/** A node as the chart shows it: bought, ready to buy, or waiting on its prerequisite. */
export type TechState = 'done' | 'open' | 'locked';

/** The nodes researched, in `TECH_IDS` order; none for a game without the key. */
export const techOf = (g: Pick<GameState, 'tech'>): readonly TechId[] => g.tech ?? [];

const isTech = (x: unknown): x is TechId =>
  typeof x === 'string' && (TECH_IDS as readonly string[]).includes(x);

export function techState(g: Pick<GameState, 'tech'>, id: TechId): TechState {
  const have = techOf(g);
  if (have.includes(id)) return 'done';
  return TECH[id].needs.every((n) => have.includes(n)) ? 'open' : 'locked';
}

/** Nodes that list `id` among their prerequisites, in table order (the detail panel and the chart's lines). */
export const unlocksOf = (id: TechId): TechId[] =>
  TECH_IDS.filter((t) => TECH[t].needs.includes(id));

/** Whether node `id`'s mode (a gun grade's, ID-304) is open; true for a node with none. */
export const modeOpen = (g: ModeProgress, id: TechId): boolean => {
  const mode = TECH[id].mode;
  return mode === undefined || modeUnlocked(g, mode);
};

/**
 * Why `id` can't be bought now, or null. Order: already researched, mode locked (ID-304),
 * prerequisite (the first missing one), Scrap.
 */
export function techRefusal(
  g: Pick<GameState, 'tech' | 'stock'> & ModeProgress,
  id: TechId,
): Refusal | null {
  if (!isTech(id)) return { ok: false, code: 'unknown-tech' };
  if (techOf(g).includes(id)) return { ok: false, code: 'researched' };
  const node = TECH[id];
  if (node.mode !== undefined && !modeUnlocked(g, node.mode)) {
    return { ok: false, code: 'tech-mode', mode: node.mode };
  }
  const missing = node.needs.find((n) => !techOf(g).includes(n));
  if (missing !== undefined) return { ok: false, code: 'needs-tech', node: missing };
  if (g.stock.scrap < node.cost) return { ok: false, code: 'tech-scrap', need: node.cost };
  return null;
}

/** What a purchase gives: the game after it and the Scrap it took, or why not. */
export type TechBuy = { ok: true; game: GameState; cost: number } | Refusal;

/** Buys node `id` (between hordes: the app checks that). Returns a new game; `g` is untouched. */
export function researchTech(g: GameState, id: TechId): TechBuy {
  const why = techRefusal(g, id);
  if (why !== null) return why;
  const cost = TECH[id].cost;
  return {
    ok: true,
    cost,
    game: {
      ...g,
      stock: { ...g.stock, scrap: g.stock.scrap - cost },
      tech: cleanTech([...techOf(g), id], g),
    },
  };
}

/** Whether some node is open and affordable (the top bar's dot); a mode-locked node never lights it. */
export const techReady = (g: Pick<GameState, 'tech' | 'stock'> & ModeProgress): boolean =>
  TECH_IDS.some(
    (id) => techState(g, id) === 'open' && modeOpen(g, id) && g.stock.scrap >= TECH[id].cost,
  );

/**
 * The known nodes of `list`, each once, in `TECH_IDS` order, with every node with
 * a prerequisite missing dropped (a Tier 1 gone takes its Tier 2 and 3, and the Tier 4 above them), and
 * any node whose mode `progress` has not unlocked dropped too (ID-304: a gun grade's; the one place
 * that does). Exact string compare, never an index by unchecked text; the result holds the table's own strings.
 */
export function cleanTech(list: readonly unknown[], progress: ModeProgress): TechId[] {
  const kept = new Set<string>();
  for (const x of list) if (isTech(x)) kept.add(x);
  // Prerequisites are read to a fixed point, not in table order: Card Block III (ID-345) keeps its first
  // ticket's id, so its prerequisites come after it in `TECH_IDS`.
  const ok = new Set<TechId>();
  for (let grew = true; grew;) {
    grew = false;
    for (const id of TECH_IDS) {
      if (
        !ok.has(id) &&
        kept.has(id) &&
        modeOpen(progress, id) &&
        TECH[id].needs.every((n) => ok.has(n))
      ) {
        ok.add(id);
        grew = true;
      }
    }
  }
  return TECH_IDS.filter((id) => ok.has(id));
}
