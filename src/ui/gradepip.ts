// The grade pip (ID-305): a few stars in a tile's corner for a Legendary (4) or Mythic (5) gun, so
// the grade reads by count and not by colour alone, and still shows where the grade word is cut
// short (a phone's tile). Text through `textContent`; decoration only, as the gun's name says its grade.
import type { Rarity } from '../core/data.ts';

/** Stars per grade; a gun below Legendary has none. */
export const GRADE_STARS: Readonly<Partial<Record<Rarity, number>>> = { legendary: 4, mythic: 5 };

/** The pip for `rarity`, or null below Legendary. */
export function gradePip(rarity: Rarity): HTMLElement | null {
  const n = GRADE_STARS[rarity];
  if (n === undefined) return null;
  const pip = document.createElement('span');
  pip.className = 'grade-pip';
  pip.dataset.stars = String(n);
  pip.setAttribute('aria-hidden', 'true');
  pip.textContent = '★'.repeat(n);
  return pip;
}
