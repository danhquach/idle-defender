// @vitest-environment jsdom
// ID-339: the fight HUD, squad screen, result and defeat screens on the clock: its texts (design
// "Timed hordes" parts 1 and 6). The full game's wave texts are pinned by hud.test.
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { RADIO_HORDES } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import { newHorde } from '../core/horde.ts';
import { enemy, setup } from '../core/testing.ts';
import { createHud } from './hud.ts';
import { clockLine, gotInAt, heldChip, heldLine, mmss, picksDone } from './hudclock.ts';
import { swarmCue, swarmEdge, swarmMarker } from './hudcues.ts';
import { squadScreen, squadStart } from './hudsquad.ts';
import { hordePicker } from './hudpickers.ts';
import { xpBar } from './hudstatus.ts';

const NOW = 1_700_000_000_000;
const noop = (): void => {};

function game(horde: number): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: horde,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
  };
}
/** A timed fight of Horde `n`, at clock `t` (fight time, nothing on the field). */
function timedFight(n: number, t = 0): HordeState {
  const s = startSquadHorde(game(n), 1, NOW, n);
  s.enemies = [];
  s.time = t;
  return s;
}
function hud() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const h = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
  const line = (): HTMLElement => root.querySelector<HTMLElement>('.hud-corner-wave')!;
  const bar = (): HTMLElement => root.querySelector<HTMLElement>('.hud-corner-clock')!;
  return { root, h, line, bar };
}

describe('the clock as text (ID-339)', () => {
  it('writes seconds as m:ss', () => {
    expect([0, 5, 42, 60, 62, 90].map(mmss)).toEqual([
      '0:00',
      '0:05',
      '0:42',
      '1:00',
      '1:02',
      '1:30',
    ]);
  });
});

describe('the corner on the clock path', () => {
  it('reads the countdown and the enemies on the field, with a clock bar filling', () => {
    const s = timedFight(2, 18);
    enemy(s, {});
    enemy(s, {});
    enemy(s, { hp: 0 });
    const { h, line, bar } = hud();
    h.update(s);
    expect(line().textContent).toBe('2:12 · 2 on the field');
    expect(bar().hidden).toBe(false);
    expect(bar().querySelector<HTMLElement>('.hud-corner-clock-fill')!.style.width).toBe('12%');
    expect(bar().getAttribute('aria-label')).toBe('Clock: 2:12 left');
    expect(line().classList.contains('hud-corner-wave-overtime')).toBe(false);
  });

  it('rounds the seconds up, so 0:00 shows only once the clock is out', () => {
    expect(clockLine(timedFight(2, 149.2), false)).toMatch(/^0:01 /);
    expect(clockLine(timedFight(2, 150), false)).toMatch(/^Clear the field/);
  });

  it('at 0:00 says "Clear the field · N left" in the warning colour, the bar full', () => {
    const s = timedFight(2, 153);
    enemy(s, {});
    enemy(s, {});
    enemy(s, {});
    const { h, line, bar } = hud();
    h.update(s);
    expect(line().textContent).toBe('Clear the field · 3 left');
    expect(line().classList.contains('hud-corner-wave-overtime')).toBe(true);
    expect(bar().querySelector<HTMLElement>('.hud-corner-clock-fill')!.style.width).toBe('100%');
    expect(bar().classList.contains('hud-corner-clock-out')).toBe(true);
    expect(bar().getAttribute('aria-label')).toBe('Clock out: clear the field');
  });

  it('the phone shell reads a shorter line, which keeps the clock and the count', () => {
    const s = timedFight(5, 132);
    enemy(s, {});
    expect(clockLine(s, false, true)).toBe('0:18 · 1 left');
    s.swarm = true;
    expect(clockLine(s, true, true)).toBe('Swarm · 0:18');
    expect(clockLine(timedFight(5, 151), false, true)).toBe('0:00 · 0 left');
  });

  it('counts a thousand with a comma, and leads with a theme', () => {
    const s = timedFight(2, 100);
    for (let i = 0; i < 1234; i++) enemy(s, {});
    expect(clockLine(s, false)).toBe('0:50 · 1,234 on the field');
  });

  it('reads "Swarm · 0:18" in red while a surge stands, and drops it once they are down', () => {
    const s = timedFight(5, 132);
    s.swarm = true;
    const { h, line } = hud();
    h.update(s);
    expect(line().textContent).toBe('Swarm · 0:18 · 0 on the field');
    expect(line().classList.contains('hud-corner-wave-swarm')).toBe(true);
    // The surge is over, one of its enemies still stands: the marker stays.
    const e = enemy(s, { surge: true });
    s.swarm = false;
    h.update(s);
    expect(line().textContent).toBe('Swarm · 0:18 · 1 on the field');
    e.hp = 0;
    h.update(s);
    expect(line().textContent).toBe('0:18 · 0 on the field');
    expect(line().classList.contains('hud-corner-wave-swarm')).toBe(false);
  });
});

describe('the swarm marker on the clock', () => {
  it("ignores the wave path's swarm test: a plain enemy with a stage never marks a swarm", () => {
    // Timed Horde 11 at t=105 (between its surges, which end at 75 and 150): the enemy's `wave` is its stage (3), and shipping fights are harder.
    const s = timedFight(11, 105);
    expect(s.harder).toBe(true);
    enemy(s, { wave: 3 });
    expect(swarmMarker(s)).toBe(false);
    expect(clockLine(s, swarmMarker(s))).toBe('0:45 · 1 on the field');
  });
});

describe('the XP bar at the pick cap', () => {
  it('shows no bar once a timed fight has had every pick, and a plain bar before', () => {
    const s = timedFight(2);
    const before = xpBar({ ...s, level: s.timed!.picks, xp: 3 });
    expect(before.done).toBeUndefined();
    expect(before.text).toMatch(/^Lv \d+ · 3\//);
    const capped = { ...s, level: s.timed!.picks + 1, xp: 999 };
    expect(picksDone(capped)).toBe(true);
    expect(xpBar(capped)).toMatchObject({
      done: true,
      value: 0,
      text: `Lv ${capped.level} · picks done`,
    });
    const { h, root } = hud();
    h.update(capped);
    expect(root.querySelector<HTMLElement>('.hud-xp-meter')!.hidden).toBe(true);
    expect(root.querySelector('.hud-xp-label')!.textContent).toBe(
      `Lv ${capped.level} · picks done`,
    );
    h.update({ ...s, level: 2, xp: 1 });
    expect(root.querySelector<HTMLElement>('.hud-xp-meter')!.hidden).toBe(false);
  });

  it('the full game never caps', () => {
    const s = newHorde(1, setup());
    expect(picksDone({ ...s, level: 99 })).toBe(false);
    expect(xpBar({ ...s, level: 99, xp: 5 }).done).toBeUndefined();
  });
});

describe('the surge warning on the clock', () => {
  it('counts 3, 2, 1 before the surge, then Swarm! for its first 3 s, then nothing', () => {
    // Horde 5's one surge is the clock's last 6 s: 144 to 150 s (ID-366).
    const at = (t: number) => swarmCue(timedFight(5, t));
    expect(at(130)).toBeNull();
    expect(at(141)).toEqual({ phase: 'incoming', title: 'Swarm incoming', count: '3' });
    expect(at(142.5)).toEqual({ phase: 'incoming', title: 'Swarm incoming', count: '2' });
    expect(at(143.5)).toEqual({ phase: 'incoming', title: 'Swarm incoming', count: '1' });
    expect(at(144)).toEqual({ phase: 'hit', title: 'Swarm!', count: '' });
    expect(at(146.9)?.phase).toBe('hit');
    expect(at(147)).toBeNull();
    expect(at(151)).toBeNull();
  });

  it('every surge of a Horde 30 boss horde is warned (4 of 210 s)', () => {
    // Surge i ends at 210 i / 4 and lasts 6 s: they start at 46.5, 99, 151.5 and 204 s (ID-366).
    const warned = [45, 97.5, 150, 202.5].map((t) => swarmCue(timedFight(30, t))?.phase);
    expect(warned).toEqual(['incoming', 'incoming', 'incoming', 'incoming']);
  });

  it('is off in a won fight, and the edge glow lasts as long as the surge', () => {
    const s = timedFight(5, 55);
    s.swarm = true;
    expect(swarmEdge(s)).toBe(true);
    s.swarm = false;
    expect(swarmEdge(s)).toBe(false);
    expect(swarmCue({ ...timedFight(5, 55), outcome: 'won' })).toBeNull();
  });

  it('the marker follows the surge enemies, not the clock', () => {
    const s = timedFight(5, 70);
    expect(swarmMarker(s)).toBe(false);
    const e = enemy(s, { surge: true });
    expect(swarmMarker(s)).toBe(true);
    e.hp = 0;
    expect(swarmMarker(s)).toBe(false);
  });
});

describe('the squad screen and picker', () => {
  it('says how long to hold, and the boss horde that every boss must die', () => {
    const plain = squadStart(game(3));
    expect(plain.lines.some((l) => l.startsWith('Hold for 2:30.'))).toBe(true);
    const boss = squadStart(game(RADIO_HORDES[0]!));
    expect(boss.lines.some((l) => l.startsWith('Hold for 3:30 and kill every boss.'))).toBe(true);
    expect([...plain.lines, ...boss.lines].join(' ')).not.toMatch(/waves/);
    expect(
      hordePicker(game(3), 3, null, true).options[0]!.start.chips.map((c) => c.text),
    ).toContain('2:30 clock');
    expect(
      hordePicker(game(RADIO_HORDES[0]!), RADIO_HORDES[0]!, null, true).options[0]!.start.chips.map(
        (c) => c.text,
      ),
    ).toContain('3:30 clock');
  });
});

describe('the result and defeat screens on the clock', () => {
  it('a win says Held 2:30 in its first line and chip, and how long overtime ran', () => {
    const g = game(3);
    const s = { ...timedFight(3), outcome: 'won' as const, time: 150 };
    const screen = squadScreen(g, s);
    expect(screen.lines[0]).toBe('Held 2:30');
    expect(screen.debrief!.chips.map((c) => c.text)).toContain('Held 2:30');
    expect(screen.debrief!.chips.map((c) => c.text).join(' ')).not.toMatch(/waves/);
    const long = squadScreen(g, { ...s, time: 164 });
    expect(long.lines[0]).toBe('Held 2:30 · cleared in 0:14 more');
    expect(heldLine({ ...s, time: 164 })).toBe('Held 2:30 · cleared in 0:14 more');
  });

  it('a loss says how long it held, where they got in, and no XP when no stage was held', () => {
    const g = game(3);
    const lost = (t: number) => ({
      ...timedFight(3),
      outcome: 'lost' as const,
      time: t,
      breaches: [{ column: 0, row: 0, wave: 1, time: t, through: 'gap' as const }],
    });
    const early = squadScreen(g, lost(0.5));
    expect(early.debrief!.chips.map((c) => c.text)).toContain('Held 0:00 of 2:30');
    expect(early.debrief!.chips.map((c) => c.text)).toContain('No XP: no stage held');
    expect(
      early.lines.some((l) => l.startsWith('They got in at 0:00 · nobody left standing')),
    ).toBe(true);
    const late = squadScreen(g, lost(42.4));
    expect(late.debrief!.chips.map((c) => c.text)).toContain('Held 0:42 of 2:30');
    expect(late.lines.some((l) => l.startsWith('They got in at 0:42'))).toBe(true);
    expect(late.debrief!.chips.map((c) => c.text).join(' ')).not.toMatch(/No XP: no/);
    expect(late.debrief!.callout!.head).toBe('They got in at 0:42 · nobody left standing');
  });

  it('a loss in overtime held the whole clock and got in "during overtime"', () => {
    const s = {
      ...timedFight(3),
      outcome: 'lost' as const,
      time: 160,
      breaches: [{ column: 0, row: 0, wave: 1, time: 160, through: 'gap' as const }],
    };
    expect(heldChip(s)).toBe('Held 2:30 · fell in overtime');
    expect(heldChip({ ...s, time: 42 })).toBe('Held 0:42 of 2:30');
    expect(gotInAt(s, s.breaches[0]!)).toBe('during overtime');
    expect(squadScreen(game(3), s).lines[0]).toBe(
      'They got in during overtime · nobody left standing',
    );
  });
});
