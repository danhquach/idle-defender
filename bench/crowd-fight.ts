// The crowd benchmarks' fight (ID-328, ID-329): a full squad on a late horde with every
// research node and the effect cards, and a crowd held at N enemies. Shared by the drawn bench
// (`bench/crowd.ts`) and the step bench (`bench/step.ts`). Never part of the game's build.
import { CARD, FIELD, SQUAD_CAP_MAX, SQUAD_SPAWN_X } from '../src/core/data.ts';
import { TECH_IDS } from '../src/core/techdata.ts';
import { reachHorde, setSquadSize, grantCard } from '../src/core/debug.ts';
import { chooseCard } from '../src/core/cards.ts';
import { newGame } from '../src/core/game.ts';
import { tick } from '../src/core/horde.ts';
import type { Enemy, HordeState, UpgradeId } from '../src/core/hordetypes.ts';
import { startSquadHorde } from '../src/core/hordeonly.ts';
import type { Rng } from '../src/core/rng.ts';

/** The horde the bench fights: a late one, so the crowd has every kind in it. */
const HORDE = 40;
/** The squad's cards: piercing (bleed, with its Mk III), throwables and more bullets. */
const CARDS: readonly UpgradeId[] = [
  'piercing-rounds',
  'molotov',
  'frag-grenades',
  'ricochet',
  'rapid-fire',
  'oil-bomb',
];
/** Each new enemy carries one of these looks in turn; plain ones too. */
export const LOOKS = ['burn', 'toxin', 'bleed'] as const;
export type Look = (typeof LOOKS)[number];

/** A fight with a full squad on a late horde, its cards held and every tech researched. */
export function fight(seed: number, opts: { squad?: number; cards?: boolean } = {}): HordeState {
  let game = newGame('horde', seed);
  const reached = reachHorde(game, HORDE);
  if (!reached.ok) throw new Error(reached.reason);
  const squad = setSquadSize(reached.game, opts.squad ?? SQUAD_CAP_MAX, seed);
  if (!squad.ok) throw new Error(squad.reason);
  game = { ...squad.game, tech: [...TECH_IDS] };
  let s = startSquadHorde(game, seed, 0, HORDE);
  for (const id of opts.cards === false ? [] : CARDS) {
    const r = grantCard(s, id);
    if (r.ok) s = r.state;
  }
  return s;
}

/** Keeps the fight running: the squad and the wall whole, offers picked, the crowd at `n`. */
export function keep(
  s: HordeState,
  n: number,
  templates: Enemy[],
  rng: Rng,
  looks: readonly Look[] = LOOKS,
): void {
  while (s.offer) Object.assign(s, chooseCard(s, 0));
  s.replace = null;
  for (const d of s.defenders) d.hp = d.maxHp;
  for (const layer of s.layers) for (const seg of layer.segments) seg.hp = seg.maxHp;
  if (templates.length === 0) return;
  // The crowd is the bench's own from here: the horde's waves send nobody more.
  s.nextSpawnAt = s.time + 3600;
  // A spread of the crowd from the wall's edge to the spawn edge, as a late horde fills it.
  const minX = (s.layers[0]?.x ?? 400) + 60;
  let k = s.enemies.length;
  while (s.enemies.length < n) {
    const t = templates[k % templates.length]!;
    const e: Enemy = structuredClone(t);
    e.id = s.nextEnemyId++;
    e.x = minX + rng() * (SQUAD_SPAWN_X - minX);
    e.y = 10 + rng() * (FIELD.height - 20);
    e.hp = e.maxHp;
    // One in four stays plain.
    const turn = k % (looks.length + 1);
    const look = turn < looks.length ? looks[turn] : undefined;
    if (look === 'burn') {
      e.burnUntil = s.time + 30;
      e.burnDps = 1;
    } else if (look === 'toxin') {
      e.toxUntil = s.time + 30;
      e.toxDps = 1;
    } else if (look === 'bleed') {
      e.bleeds = Array.from({ length: CARD.pierceBleed.stacks }, () => s.time + 30);
    }
    s.enemies.push(e);
    k += 1;
  }
}

/**
 * Plays `s` (as `fight` made it) until the horde has sent one of each kind it sends (at most
 * six, no boss or elite), and returns them as the crowd's patterns, with `s` as it then stands.
 */
export function crowdTemplates(s: HordeState, rng: Rng): { s: HordeState; templates: Enemy[] } {
  const templates: Enemy[] = [];
  for (let i = 0; i < 1200 && templates.length < 6; i++) {
    s = tick(s, 1 / 20);
    keep(s, 0, [], rng);
    for (const e of s.enemies) {
      if (!templates.some((t) => t.kind === e.kind) && !e.horror && !e.elite)
        templates.push(structuredClone(e));
    }
  }
  if (templates.length === 0) throw new Error('crowd bench: the horde sent nobody');
  return { s, templates };
}
