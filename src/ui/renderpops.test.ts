// Damage numbers and speech bubbles over the fight (renderpops.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recruit } from '../core/camp.ts';
import { newGame } from '../core/game.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import type { Defender } from '../core/hordetypes.ts';
import { DAMAGE_POP, SEGMENT_HEIGHT } from '../core/data.ts';
import type { Pop } from '../core/hordetypes.ts';
import { CHAT, CHAT_LINES, type Bubble } from './chatter.ts';
import { SPEEDS } from '../storage/settings.ts';
import { Animator } from './anim.ts';
import {
  FIGHT_FRAME,
  frameCamera,
  postFloor,
  project,
  unproject,
  type Camera,
  type View,
} from './projection.ts';
import {
  BUBBLE,
  bubbleLayout,
  bubbleLines,
  bubbleLook,
  bubbleSide,
  bubbleTag,
  POP,
  popLook,
  shownPops,
} from './renderpops.ts';
import { COLOR, PLATE_H, type Scene } from './renderbase.ts';
import { drawScene } from './render.ts';
import { recorder, stubCanvas } from './rendertesting.ts';
import { fieldHorde } from '../core/testing.ts';

describe('damage numbers (ID-082)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());

  const pop = (p: Partial<Pop> = {}): Pop => ({
    x: 600,
    y: 360,
    amount: 6,
    crit: false,
    on: 'shambler',
    key: 'e1',
    at: 1,
    ...p,
  });

  it('a near-ceiling crit is orange with its "!" and crit size; a trait colour still wins (ID-262)', () => {
    const crit = popLook(pop({ amount: 12, crit: true }), 1, 1, false)!;
    const top = popLook(pop({ amount: 12, crit: true, top: true }), 1, 1, false)!;
    expect(top).toMatchObject({ text: '12!', colour: COLOR.popTopCrit, px: crit.px });
    expect(COLOR.popTopCrit).toBe('#ff8c1a');
    expect(new Set([COLOR.popTopCrit, COLOR.popCrit, COLOR.popWall, COLOR.popHit]).size).toBe(4);
    expect(popLook(pop({ crit: true, top: true, fit: 'weak' }), 1, 1, false)!.colour).toBe(
      COLOR.popWeak,
    );
    expect(popLook(pop({ crit: true, top: true, fit: 'resist' }), 1, 1, false)!.colour).toBe(
      COLOR.popResist,
    );
  });

  it('shows a hit rounded (at least 1), a crit bigger, gold and with "!", a blow on the wall as a loss', () => {
    const plain = popLook(pop({ amount: 6.2 }), 1, 1, false)!;
    expect(plain).toMatchObject({ text: '6', colour: '#f4f1ea', alpha: 1, rise: 0 });
    expect(popLook(pop({ amount: 0.2 }), 1, 1, false)!.px).toBe(POP.size);
    expect(popLook(pop({ amount: 0.2 }), 1, 1, false)!.text).toBe('1');
    const crit = popLook(pop({ amount: 12, crit: true }), 1, 1, false)!;
    expect(crit.text).toBe('12!');
    expect(crit.colour).toBe('#ffd23f');
    expect(crit.px).toBeGreaterThan(popLook(pop({ amount: 12 }), 1, 1, false)!.px);
    const wall = popLook(pop({ amount: 5, on: 'wall', key: 'w0:5' }), 1, 1, false)!;
    expect(wall).toMatchObject({ text: '−5', colour: '#ff8a7a' });
  });

  it('a bigger hit is a bigger number, up to POP.big at POP.bigAt', () => {
    const px = (amount: number) => popLook(pop({ amount }), 1, 1, false)!.px;
    expect(px(4)).toBeLessThanOrEqual(px(20));
    expect(px(20)).toBeLessThan(px(POP.bigAt));
    expect(px(POP.bigAt)).toBe(POP.big);
    expect(px(10 * POP.bigAt)).toBe(POP.big);
  });

  it('rises and fades over POP.life real seconds at any game speed, then is gone', () => {
    const at = (age: number, pace = 1) => popLook(pop({ at: 0 }), age, pace, false);
    expect(at(-0.01)).toBeNull();
    expect(at(POP.life / 4)!).toMatchObject({ alpha: 1, rise: POP.rise / 4 });
    expect(at(POP.life * 0.75)!.alpha).toBeCloseTo(0.5, 9);
    expect(at(POP.life)).toBeNull();
    // At 3× the same look comes three times the fight time later.
    expect(at((3 * POP.life) / 4, 3)).toEqual(at(POP.life / 4));
    expect(at(3 * POP.life, 3)).toBeNull();
  });

  it('is kept by the sim at least as long as it shows at the top speed', () => {
    expect(POP.life * Math.max(...SPEEDS)).toBeLessThanOrEqual(DAMAGE_POP.keep);
  });

  it('a crit is POP.crit times bigger, and lands bigger still, settling over POP.punch.time', () => {
    const px = (crit: boolean, age: number, still = false) =>
      popLook(pop({ amount: 12, crit, at: 0 }), age, 1, still)!.px;
    const settled = px(true, POP.punch.time);
    // Sizes are whole px, so each is within 1 of the exact scale.
    expect(Math.abs(settled - px(false, POP.punch.time) * POP.crit)).toBeLessThanOrEqual(1);
    expect(settled).toBeGreaterThanOrEqual(px(false, 0) * 1.5);
    expect(Math.abs(px(true, 0) - settled * (1 + POP.punch.extra))).toBeLessThanOrEqual(1);
    expect(px(true, POP.punch.time / 2)).toBeLessThan(px(true, 0));
    expect(px(true, POP.punch.time / 2)).toBeGreaterThan(settled);
    expect(px(true, POP.life / 2)).toBe(settled);
    // Reduce motion: no punch, just the bigger size.
    expect(px(true, 0, true)).toBe(settled);
  });

  it("a wall's loss grows to POP.big by POP.wallBigAt and never staggers", () => {
    const wall = (amount: number, at = 1) =>
      popLook(pop({ amount, on: 'wall', key: 'w0:1', at }), at, 1, false)!;
    expect(wall(POP.wallBigAt).px).toBe(POP.big);
    expect(wall(5).px).toBeLessThan(wall(POP.wallBigAt).px);
    for (let k = 0; k < 3; k++) expect(wall(5, k * DAMAGE_POP.merge).dx).toBe(0);
  });

  it('numbers from one spot in the next merge windows sit apart: left, centre, right', () => {
    const dx = (at: number) => popLook(pop({ at }), at, 1, false)!.dx;
    const w = DAMAGE_POP.merge;
    const xs = [0, 1, 2, 3].map((k) => dx(k * w));
    expect(new Set(xs.slice(0, 3))).toEqual(new Set([-POP.stagger, 0, POP.stagger]));
    expect(xs[3]).toBe(xs[0]);
    // Anywhere in one window, the same place.
    expect(dx(w * 1.01)).toBe(dx(w * 1.99));
    // A crit, being bigger, sits further out.
    const critDx = (at: number) => popLook(pop({ at, crit: true }), at, 1, false)!.dx;
    expect(new Set([0, 1, 2].map((k) => critDx(k * w)))).toEqual(
      new Set([-POP.critStagger, 0, POP.critStagger]),
    );
    expect(POP.critStagger).toBeGreaterThan(POP.stagger);
  });

  it('reduce motion: fades in place instead of rising', () => {
    const look = popLook(pop({ at: 0 }), POP.life * 0.75, 1, true)!;
    expect(look.rise).toBe(0);
    expect(look.alpha).toBeCloseTo(0.5, 9);
  });

  it('shows at most POP.cap, the newest, and none gone', () => {
    const many = Array.from({ length: POP.cap + 6 }, (_, i) => pop({ key: `e${i}`, at: 1 }));
    const gone = pop({ key: 'old', at: 0 });
    const shown = shownPops([gone, ...many], 0.5 + POP.life, 1);
    expect(shown).toEqual(many.slice(6));
  });

  /** Every text drawn (filled or edged) with its y, in order, and the fill colour then set. */
  const texts = (scene: Scene, anim: Animator | null = null) => {
    const r = recorder();
    type Drawn = { text: string; x: number; y: number; fill: string; how: string; align: string };
    const drawn: Drawn[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string; textAlign: string };
    Object.assign(r.ctx, {
      fillText: (text: string, x: number, y: number) =>
        drawn.push({ text, x, y, fill: ctx.fillStyle, how: 'fill', align: ctx.textAlign }),
      strokeText: (text: string, x: number, y: number) =>
        drawn.push({ text, x, y, fill: ctx.fillStyle, how: 'stroke', align: ctx.textAlign }),
      measureText: (t: string) => ({ width: t.length * 6 }),
    });
    const cam = frameCamera({ w: 1280, h: 720 });
    drawScene(r.ctx, r.art, scene, cam, { w: 1280, h: 720 }, null, null, anim);
    return drawn;
  };
  const squad = (): Scene => {
    const g = newGame('horde');
    const roster = [{ ...recruit(1), xp: 0 }];
    return startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 1 } }, 7, 0);
  };

  it('draws each number on a dark edge, under every name tag so none is hidden', () => {
    const base = squad();
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 7, at: base.time }),
        pop({ amount: 9, on: 'wall', key: 'w0:3', at: base.time }),
      ],
    };
    const drawn = texts(scene);
    const name = base.defenders[0]!.name;
    const order = drawn.map((d) => `${d.how}:${d.text}`);
    expect(order).toEqual(['stroke:7', 'fill:7', 'stroke:−9', 'fill:−9', `fill:${name}`]);
    expect(drawn[1]!.fill).toBe('#f4f1ea');
    expect(drawn[3]!.fill).toBe('#ff8a7a');
  });

  it('draws every crit after the plain hits, so a newer plain number never paints over one', () => {
    const base = squad();
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 6, key: 'e1', at: base.time - 0.3 }),
        pop({ amount: 12, crit: true, key: 'e1', at: base.time - 0.2 }),
        pop({ amount: 7, key: 'e1', at: base.time }),
      ],
    };
    const fills = texts(scene).filter((d) => d.how === 'fill' && /^\d/.test(d.text));
    expect(fills.map((d) => d.text)).toEqual(['6', '7', '12!']);
  });

  it("puts a wall's loss right-aligned just on the camp side of the wall, an enemy's centred", () => {
    const base = squad();
    const layer = base.layers[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const y = 3.5 * SEGMENT_HEIGHT;
    const scene: Scene = {
      ...base,
      pops: [
        pop({ amount: 9, on: 'wall', key: 'w0:3', x: layer.x, y, at: base.time }),
        pop({ amount: 7, x: 600, y: 360, at: base.time }),
      ],
    };
    const drawn = texts(scene).filter((d) => d.how === 'fill');
    const wall = drawn.find((d) => d.text === '−9')!;
    expect(wall.align).toBe('right');
    const face = project({ x: layer.x, y, z: 0 }, cam).sx;
    expect(wall.x).toBeCloseTo(face - POP.gap, 6);
    expect(drawn.find((d) => d.text === '7')!.align).toBe('center');
  });

  it('none with no numbers', () => {
    expect(texts(squad()).filter((d) => d.how === 'stroke')).toEqual([]);
  });

  it('floats up as it ages, but stays put with reduce motion on', () => {
    const base = squad();
    const yAt = (age: number, reduced: boolean) => {
      const anim = new Animator();
      anim.reduced = reduced;
      const scene: Scene = { ...base, time: base.time + age, pops: [pop({ at: base.time })] };
      return texts(scene, anim).find((d) => d.text === '6')!.y;
    };
    expect(yAt(POP.life / 2, false)).toBeCloseTo(yAt(0, false) - POP.rise / 2, 6);
    expect(yAt(POP.life / 2, true)).toBeCloseTo(yAt(0, true), 6);
  });
});

describe('speech bubbles (ID-085)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.unstubAllGlobals());
  const squad = (): Scene => {
    const g = newGame('horde');
    const roster = [{ ...recruit(1), xp: 0 }];
    return startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 1 } }, 7, 0);
  };
  const bubble = (d: Defender, over: Partial<Bubble> = {}): Bubble => ({
    by: d.id,
    event: 'reload',
    line: 'Reloading!',
    at: 0,
    x: d.x,
    y: d.y,
    postId: d.walking ? null : d.postId,
    plain: d.plain === true,
    ...over,
  });

  it('grows in, holds, then fades over its last moment, gone after 1.5 s', () => {
    const b = { at: 1 } as Bubble;
    expect(bubbleLook(b, 0.99, false)).toBeNull();
    expect(bubbleLook(b, 1, false)).toEqual({ scale: BUBBLE.from, alpha: 1 });
    expect(bubbleLook(b, 1 + BUBBLE.grow / 2, false)!.scale).toBeCloseTo((1 + BUBBLE.from) / 2, 9);
    expect(bubbleLook(b, 1.7, false)).toEqual({ scale: 1, alpha: 1 });
    expect(bubbleLook(b, 1 + CHAT.life - BUBBLE.fade / 2, false)!.alpha).toBeCloseTo(0.5, 9);
    expect(bubbleLook(b, 1 + CHAT.life, false)).toBeNull();
  });

  it('with reduce motion it just shows for its life and goes', () => {
    const b = { at: 1 } as Bubble;
    for (const t of [1, 1.01, 2, 1 + CHAT.life - 0.01]) {
      expect(bubbleLook(b, t, true)).toEqual({ scale: 1, alpha: 1 });
    }
    expect(bubbleLook(b, 1 + CHAT.life, true)).toBeNull();
  });

  /** Every text drawn and every name plate rect, in draw order. */
  const draw = (scene: Scene, cam: Camera, view: View = { w: 1280, h: 720 }) => {
    const r = recorder();
    const order: string[] = [];
    const ys: Record<string, number> = {};
    const at: Record<string, { x: number; y: number }> = {};
    const plates: { y: number; h: number }[] = [];
    const ctx = r.ctx as unknown as { fillStyle: string };
    // A bubble draws about its tail's point: the last translate before its text.
    let moved = { x: 0, y: 0 };
    Object.assign(r.ctx, {
      translate: (x: number, y: number) => (moved = { x, y }),
      fillText: (text: string, _x: number, y: number) => {
        order.push(text);
        ys[text] = y;
        at[text] = moved;
      },
      fillRect: (_x: number, y: number, _w: number, h: number) => {
        if (ctx.fillStyle === 'rgba(21, 23, 26, 0.6)' && h === PLATE_H) plates.push({ y, h });
      },
      measureText: (t: string) => ({ width: t.length * 6 }),
    });
    drawScene(r.ctx, r.art, scene, cam, view);
    return { order, ys, at, plates };
  };

  it('on a wide view, a survivor at the wall still shows the whole line (ID-094)', () => {
    const base = squad();
    const d = base.defenders[0]!;
    // Wider than the frame: nothing left of the frame's edge shows.
    const view = { w: 2000, h: 600 };
    const cam = frameCamera(view);
    const edge = project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx;
    expect(edge).toBeGreaterThan(100);
    for (const line of Object.values(CHAT_LINES).flatMap((p) => Object.values(p).flat())) {
      const scene: Scene = { ...base, chat: { bubbles: [bubble(d, { line })], clock: 0.5 } };
      const { order, at } = draw(scene, cam, view);
      // Every word of the line is drawn, on one line or two.
      const lines = bubbleLines(line, (t) => t.length * 6);
      expect(order.slice(0, lines.length).join(' ')).toBe(line);
      const x = at[lines[0]!]!.x;
      const half = Math.max(...lines.map((t) => t.length * 6)) / 2 + BUBBLE.padX;
      expect(x - half).toBeGreaterThanOrEqual(Math.round(edge) + BUBBLE.margin);
      expect(x + half).toBeLessThanOrEqual(view.w - BUBBLE.margin);
    }
  });

  it('a line wider than the wrap width goes onto two even lines in a taller card (ID-094)', () => {
    const width = (t: string) => t.length * 6;
    expect(bubbleLines('Reloading!', width)).toEqual(['Reloading!']);
    // 23 chars, 138 px: split where the wider half is narrowest.
    expect(bubbleLines('Right between the eyes!', width)).toEqual(['Right between', 'the eyes!']);
    expect(bubbleLines("I can't take much more!", width)).toEqual(["I can't take", 'much more!']);
    // One long word has nowhere to split.
    expect(bubbleLines('Aaaaaaaaaaaaaaaaaaaaaaaaa!', width)).toEqual([
      'Aaaaaaaaaaaaaaaaaaaaaaaaa!',
    ]);
    // At the wrap width exactly it stays on one line.
    const fits = 'x'.repeat(BUBBLE.wrap / 6);
    expect(bubbleLines(fits, width)).toEqual([fits]);
    // Drawn: two lines one line-height apart about the card's centre.
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const line = 'Right between the eyes!';
    const scene: Scene = { ...base, chat: { bubbles: [bubble(d, { line })], clock: 0.5 } };
    const { order, ys } = draw(scene, cam);
    expect(order.slice(0, 2)).toEqual(['Right between', 'the eyes!']);
    expect(ys['Right between']).toBe(-BUBBLE.lineH / 2);
    expect(ys['the eyes!']).toBe(BUBBLE.lineH / 2);
    // A two-line card stacks by its own height: the one under it rises past all of it.
    const tall = BUBBLE.h + BUBBLE.lineH;
    const [low, high] = bubbleLayout([
      { x0: 400, y0: 300 - BUBBLE.h, w: 80, h: BUBBLE.h, rank: 1 },
      { x0: 400, y0: 300 - tall, w: 80, h: tall, rank: 9 },
    ]);
    expect(high!.lift).toBe(0);
    expect(low!.lift).toBe(tall + BUBBLE.gap);
  });

  it("sits beside its speaker's name tag, level with it, its tail pointing back at the name (ID-094)", () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const scene: Scene = {
      ...base,
      chat: { bubbles: [bubble(d)], clock: 0.5 },
      pops: [
        {
          x: d.x + 100,
          y: d.y,
          amount: 7,
          crit: false,
          on: 'shambler',
          key: 'e1',
          at: base.time,
        },
      ],
    };
    const { order, ys, at, plates } = draw(scene, cam);
    // Under the damage numbers and the names.
    expect(order).toEqual(['Reloading!', '7', d.name]);
    // The tag it reads is the plate drawn for the name.
    const tag = bubbleTag(bubble(d), base.layers, base.posts, cam, d.name.length * 6);
    expect(plates.map((p) => p.y)).toContain(tag.y0);
    expect(tag.y1 - tag.y0).toBe(PLATE_H);
    // Card right of the plate, a gap and a tail's length off it, its middle on the plate's.
    const w = 'Reloading!'.length * 6 + 2 * BUBBLE.padX;
    expect(at['Reloading!']).toEqual({
      x: tag.x1 + BUBBLE.gap + BUBBLE.tail + w / 2,
      y: (tag.y0 + tag.y1) / 2,
    });
    expect(ys['Reloading!']).toBe(0);
  });

  it('goes left of the tag when the right has no room, unless that leaves the frame (ID-094)', () => {
    const tag = { x0: 500, x1: 540, y0: 300, y1: 314 };
    const { gap, tail } = BUBBLE;
    // Room on the right: right of it, level with it.
    expect(bubbleSide(tag, 80, BUBBLE.h, 1280)).toEqual({
      x0: 540 + gap + tail,
      y0: 307 - BUBBLE.h / 2,
      tipX: 540 + gap,
      tipY: 307,
    });
    // At the view's right edge: left of it.
    const flipped = bubbleSide(tag, 80, BUBBLE.h, 600);
    expect(flipped.tipX).toBe(500 - gap);
    expect(flipped.x0 + 80).toBe(500 - gap - tail);
    // No room left either (the frame starts at 450): slides inside the frame, still aiming
    // at the plate.
    const squeezed = bubbleSide(tag, 80, BUBBLE.h, 600, 450);
    expect(squeezed.x0).toBe(600 - BUBBLE.margin - 80);
    expect(squeezed.x0).toBeGreaterThanOrEqual(450 + BUBBLE.margin);
    expect(squeezed.tipX).toBe(540 + gap);
    // Narrower than the card: never left of the frame.
    expect(bubbleSide(tag, 200, BUBBLE.h, 600, 450).x0).toBe(450 + BUBBLE.margin);
  });

  it("near the view's right edge goes left of the tag, but never left of the fight's frame (ID-094)", () => {
    const base = squad();
    const d = base.defenders[0]!;
    const view = { w: 1280, h: 720 };
    const cam = frameCamera(view);
    // Said near the right edge of the view: no room on the right.
    const said = bubble(d, { x: unproject({ sx: 1260, sy: 0 }, cam).x });
    const tag = bubbleTag(said, base.layers, base.posts, cam, d.name.length * 6);
    expect(tag.x1).toBeGreaterThan(1200);
    const half = 'Reloading!'.length * 3 + BUBBLE.padX;
    const scene: Scene = { ...base, chat: { bubbles: [said], clock: 0.5 } };
    const flipped = draw(scene, cam, view).at['Reloading!']!.x;
    expect(flipped + half).toBe(tag.x0 - BUBBLE.gap - BUBBLE.tail);
    // A frame that starts past where that card would go (the camera panned right): it
    // slides inside the frame instead of being cut.
    const clip = Math.round(flipped);
    const panned = { ...cam, x: FIGHT_FRAME.left - clip / cam.zoom };
    const again = bubble(d, { x: unproject({ sx: 1260, sy: 0 }, panned).x });
    const next: Scene = { ...base, chat: { bubbles: [again], clock: 0.5 } };
    const clipped = draw(next, panned, view).at['Reloading!']!.x;
    expect(clipped - half).toBeGreaterThanOrEqual(clip + BUBBLE.margin);
    expect(clipped + half).toBeLessThanOrEqual(view.w - BUBBLE.margin);
  });

  it('still draws a line whose speaker has left the fight', () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const gone = bubble(d, { by: 'nobody' });
    const { order } = draw({ ...base, chat: { bubbles: [gone], clock: 0.5 } }, cam);
    expect(order).toContain('Reloading!');
  });

  it('in a crowded squad on a phone, every bubble stays on its own speaker (ID-094)', () => {
    const g = newGame('horde');
    const roster = [1, 2, 3].map((n) => ({ ...recruit(n), xp: 0 }));
    const base = startSquadHorde({ ...g, roster, camp: { ...g.camp, recruits: 3 } }, 7, 0);
    expect(base.defenders.length).toBe(3);
    const view = { w: 375, h: 812 };
    const cam = frameCamera(view);
    // The three longest lines at once (the chat's cap), each on two lines.
    const lines = ['Right between the eyes!', "I can't take much more!", 'Keep going without me!'];
    const bubbles = base.defenders.map((d, i) => bubble(d, { line: lines[i]! }));
    const { at } = draw({ ...base, chat: { bubbles, clock: 0.5 } }, cam, view);
    base.defenders.forEach((d, i) => {
      const first = bubbleLines(lines[i]!, (t) => t.length * 6)[0]!;
      const tag = bubbleTag(bubbles[i]!, base.layers, base.posts, cam, d.name.length * 6);
      // Level with its own speaker's name: nobody was pushed onto another's row.
      expect(at[first]!.y).toBe((tag.y0 + tag.y1) / 2);
      expect(at[first]!.x).toBeGreaterThan(tag.x1);
    });
  });

  it('stacks bubbles that would overlap: the higher rank keeps its spot, the other rises clear', () => {
    const spot = (x0: number, y0: number, rank: number) => ({ x0, y0, w: 80, h: BUBBLE.h, rank });
    // Two cards one over the other, 20 px apart.
    const [low, high] = bubbleLayout([spot(400, 300, 1), spot(410, 280, 9)]);
    expect(high).toEqual({ lift: 0, hidden: false });
    // The lower one's card ends a gap over the higher one's card top.
    expect(300 + BUBBLE.h - low!.lift).toBe(280 - BUBBLE.gap);
    // Far apart: neither moves; a third pushed past both stacks over both.
    expect(bubbleLayout([spot(100, 300, 1), spot(600, 300, 1)]).map((l) => l.lift)).toEqual([0, 0]);
    const three = bubbleLayout([spot(400, 300, 5), spot(400, 300, 5), spot(400, 300, 5)]);
    const step = BUBBLE.h + BUBBLE.gap;
    expect(three.map((l) => l.lift)).toEqual([0, step, 2 * step]);
  });

  it("a bubble keeps off other survivors' name tags; one pushed past the top hides", () => {
    const spot = (x0: number, y0: number, rank: number) => ({ x0, y0, w: 80, h: BUBBLE.h, rank });
    // A name tag over the card's lower half: the card rises clear of it.
    const tag = { x0: 380, x1: 440, y0: 310, y1: 330 };
    const [one] = bubbleLayout([spot(400, 300, 1)], [tag]);
    expect(300 + BUBBLE.h - one!.lift).toBe(tag.y0 - BUBBLE.gap);
    expect(one!.hidden).toBe(false);
    // Its own tag, beside it: no lift.
    const own = { x0: 340, x1: 400 - BUBBLE.gap, y0: 302, y1: 316 };
    expect(bubbleLayout([spot(400, 300, 1)], [own])[0]!.lift).toBe(0);
    // Near the top, a second card has nowhere to go: hidden, and the first keeps its spot.
    const top = bubbleLayout([spot(400, 10, 9), spot(400, 10, 1)]);
    expect(top.map((l) => l.hidden)).toEqual([false, true]);
  });

  it('a bubble on a raised post sits higher than one on the ground', () => {
    const game = newGame();
    const base = fieldHorde(game, 1);
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const raised = base.posts.find((p) => postFloor(base.layers, p) > 0);
    expect(raised).toBeDefined();
    const onPost = bubbleTag(bubble(d, { postId: raised!.id }), base.layers, base.posts, cam, 30);
    const walking = bubbleTag(bubble(d, { postId: null }), base.layers, base.posts, cam, 30);
    expect(walking.y0 - onPost.y0).toBeCloseTo(
      project({ x: 0, y: 0, z: 0 }, cam).sy -
        project({ x: 0, y: 0, z: postFloor(base.layers, raised!) }, cam).sy,
      9,
    );
  });

  it('draws nothing for a bubble past its life, or with no chat', () => {
    const base = squad();
    const d = base.defenders[0]!;
    const cam = frameCamera({ w: 1280, h: 720 });
    const old = draw({ ...base, chat: { bubbles: [bubble(d)], clock: CHAT.life } }, cam);
    expect(old.order).toEqual([d.name]);
    expect(draw({ ...base }, cam).order).toEqual([d.name]);
  });
});
