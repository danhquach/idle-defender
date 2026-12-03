// The frame-rate readout (ID-328): frames a second and the slowest frame, from the game loop's
// own animation-frame times, written to a small label two times a second. Off unless the player
// turns it on (Menu → Settings → Show FPS).

/** How often the readout changes, in ms. */
export const FPS_EVERY = 500;

/** One reading: whole frames a second, and the slowest frame's ms over the same span. */
export interface FpsReading {
  fps: number;
  worst: number;
}

export interface FpsMeter {
  /** One frame drawn at `now` (ms, the animation frame's time); a reading every `FPS_EVERY` ms, else null. */
  frame(now: number): FpsReading | null;
  /** Starts over: a hidden tab or a pause would count as one very slow frame. */
  reset(): void;
}

export function createFpsMeter(): FpsMeter {
  let from: number | null = null;
  let last: number | null = null;
  let frames = 0;
  let worst = 0;
  return {
    frame(now) {
      if (!Number.isFinite(now)) return null;
      if (from === null || last === null || now < last) {
        from = last = now;
        frames = 0;
        worst = 0;
        return null;
      }
      frames += 1;
      worst = Math.max(worst, now - last);
      last = now;
      const span = now - from;
      if (span < FPS_EVERY) return null;
      const reading = { fps: Math.round((frames * 1000) / span), worst: Math.round(worst) };
      from = now;
      frames = 0;
      worst = 0;
      return reading;
    },
    reset() {
      from = last = null;
    },
  };
}

/** The label's words for a reading. */
export const fpsText = (r: FpsReading): string => `${r.fps} fps · ${r.worst} ms`;

/** The label: shown only with the setting on; never takes a click or a screen reader's turn. */
export function createFpsLabel(root: HTMLElement): HTMLElement {
  const label = document.createElement('p');
  label.className = 'fps-readout';
  label.setAttribute('aria-hidden', 'true');
  label.hidden = true;
  root.append(label);
  return label;
}
