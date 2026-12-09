// A skill's Auto pill (ID-140, ID-232, ID-291): a small "Auto" pill on the skill button's top-right corner
// (a button can't hold another, so it is the button's sibling in a wrapper), usable any time in a fight,
// during picks too. Holding the button for HOLD_MS turns Auto on or off too: a ring fills round it, and the
// click that follows a fired hold is swallowed. A tap still acts by the button's own click, so Enter and
// Space work. One per skill that has an Auto (the Airstrike, Gunship Run).
import { createHold, type Hold } from './hold.ts';
import { el, HOLD_MS } from './hudbase.ts';

export interface AutoPill {
  /** The wrapper that takes the button's place in the bar. */
  readonly wrap: HTMLElement;
  /** The pill (hidden with its skill). */
  readonly pill: HTMLButtonElement;
  /** The pill's "Hold Q" hint. */
  readonly hint: HTMLElement;
  /** The press-and-hold of the button, whose outcome the button's click asks. */
  readonly hold: Hold;
  /** Where the toggle goes (the app sets it once). */
  onToggle(handler: () => void): void;
  /** The pill shown on or off (its tooltip names what Auto does). */
  show(on: boolean): void;
  /** The hold ring round the button while a key hold runs. */
  holding(on: boolean): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Wraps `button` with an Auto pill and a hold ring. `autoKey` is the key that also toggles it; `does` is what
 * Auto does, for the tooltip ("fire the Airstrike by itself on the biggest group"); `holdWhat` is the button's
 * name in it ("the Airstrike").
 */
export function createAutoPill(
  button: HTMLButtonElement,
  opts: { autoKey: string; does: string; holdWhat: string },
): AutoPill {
  const wrap = el('span', 'hud-strike');
  const pill = el('button', 'hud-auto-pill');
  pill.type = 'button';
  pill.setAttribute('aria-keyshortcuts', opts.autoKey);
  // Its name is "Auto" and `aria-pressed` says on or off; the tick and the hints are for the
  // eyes only, so a reader never hears them as well.
  pill.setAttribute('aria-label', 'Auto');
  const tick = el('span', 'hud-auto-tick', '✓');
  const word = el('span', 'hud-auto-word', 'Auto');
  // The hint names the hold (PM, ID-232): "Hold Q" with the skill's key (the horde-only build; `update`
  // sets it from the button's slot), "Hold" in the full game, which has no skill keys; on touch, which has
  // no keys, "Press & Hold" (the CSS picks one). The Auto key still toggles; the tooltip and
  // `aria-keyshortcuts` say so.
  const hint = el('kbd', 'menu-key hud-auto-key hud-auto-desk', 'Hold');
  const touch = el('kbd', 'menu-key hud-auto-key hud-auto-touch', 'Press & Hold');
  for (const part of [tick, word, hint, touch]) {
    part.setAttribute('aria-hidden', 'true');
    pill.append(part);
  }
  // The hold ring: drawn round the button, filling while a hold runs; no input of its own.
  const ring = document.createElementNS(SVG_NS, 'svg');
  ring.setAttribute('class', 'hud-hold-ring');
  ring.setAttribute('viewBox', '0 0 100 100');
  ring.setAttribute('preserveAspectRatio', 'none');
  ring.setAttribute('aria-hidden', 'true');
  const ringPath = document.createElementNS(SVG_NS, 'rect');
  for (const [k, v] of Object.entries({
    x: '1',
    y: '1',
    width: '98',
    height: '98',
    rx: '10',
    pathLength: '100',
  })) {
    ringPath.setAttribute(k, v);
  }
  // The fill takes as long as the hold (the CSS's own 0.5 s is only the fallback).
  ringPath.style.animationDuration = `${HOLD_MS}ms`;
  ring.append(ringPath);
  button.before(wrap);
  wrap.append(button, pill, ring);
  let handler: (() => void) | null = null;
  pill.addEventListener('click', () => handler?.());
  const show = (on: boolean): void => {
    pill.setAttribute('aria-pressed', String(on));
    wrap.dataset.auto = on ? 'on' : 'off';
    pill.title = on
      ? `${opts.does} (hold ${opts.holdWhat} or press ${opts.autoKey} to turn off)`
      : `Turn on to ${opts.does} (hold ${opts.holdWhat} or press ${opts.autoKey})`;
  };
  show(false);
  const hold = createHold(HOLD_MS, () => {
    wrap.classList.remove('hud-strike-holding');
    handler?.();
  });
  // Only the primary button or finger of the button itself starts a hold; the pill is its own button,
  // and a locked skill (no pill) has no Auto to change. No setPointerCapture here: Chrome would retarget
  // the click to the wrapper and the button's own click (the tap) would never fire.
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || pill.hidden || pill.contains(e.target as Node)) return;
    hold.down();
    wrap.classList.add('hud-strike-holding');
  });
  const end = (e: PointerEvent, how: 'up' | 'cancel'): void => {
    if (!e.isPrimary) return;
    if (how === 'up') hold.up();
    else hold.cancel();
    wrap.classList.remove('hud-strike-holding');
  };
  wrap.addEventListener('pointerup', (e) => end(e, 'up'));
  wrap.addEventListener('pointercancel', (e) => end(e, 'cancel'));
  wrap.addEventListener('pointerleave', (e) => end(e, 'cancel'));
  // A long press never opens the browser's menu (the CSS stops the callout and selection).
  wrap.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    wrap,
    pill,
    hint,
    hold,
    onToggle(h) {
      handler = h;
    },
    show,
    holding(on) {
      wrap.classList.toggle('hud-strike-holding', on);
    },
  };
}
