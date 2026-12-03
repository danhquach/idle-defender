import { describe, expect, it } from 'vitest';
import {
  buildPost,
  buildSegment,
  buildTurret,
  newBase,
  spotField,
  spotOf,
  type Base,
} from '../core/base.ts';
import {
  CAMP,
  ENEMY_RADIUS,
  COLUMNS,
  FIELD,
  HORDE_ONLY,
  POST_OFFSET,
  SQUAD_SPAWN_X,
  SEGMENT_HEIGHT,
  START_STOCK,
  WALL,
} from '../core/data.ts';
import { layoutOf, newHorde, standing } from '../core/horde.ts';
import { radiusOf } from '../core/hordefield.ts';
import { newGame } from '../core/game.ts';
import { SQUAD_SLOTS, startSquadHorde } from '../core/hordeonly.ts';
import { enemy, setup } from '../core/testing.ts';
import {
  depthSort,
  ENEMY_BODY,
  enemyHitAt,
  FIGHT_FRAME,
  fightHitAt,
  FRAME,
  HEIGHT_SCALE,
  frameCamera,
  HUD_SPACE,
  HUD_SPACE_SHORT,
  MARGIN_Y,
  MIN_ZOOM,
  mountDepth,
  PIECE,
  project,
  slotAt,
  SQUAD_FRAME,
  TILT,
  unproject,
  WALL_HIT,
  wallHeight,
  wallHitFade,
  wallStage,
  wallTier,
  wireTier,
  type Camera,
} from './projection.ts';

describe('projection', () => {
  it('projects with tilt and height', () => {
    const cam = { x: 100, y: 0, zoom: 2 };
    expect(project({ x: 150, y: 80 }, cam)).toEqual({ sx: 100, sy: 96, scale: 2 });
    expect(project({ x: 150, y: 80, z: 10 }, cam).sy).toBe(80);
  });

  it('unprojects a click to the ground', () => {
    const cam = { x: 100, y: 0, zoom: 2 };
    expect(unproject({ sx: 100, sy: 96 }, cam)).toEqual({ x: 150, y: 80 });
    const round = { x: 37, y: -20, zoom: 0.75 };
    const p = unproject(project({ x: 913.5, y: 271.25 }, round), round);
    expect(p.x).toBeCloseTo(913.5);
    expect(p.y).toBeCloseTo(271.25);
  });

  describe('fixed frame (ID-064), the full game’s', () => {
    /** Where the frame lands on screen under `cam`. */
    const box = (cam: Camera) => ({
      left: project({ x: FRAME.left, y: 0 }, cam).sx,
      right: project({ x: FRAME.right, y: 0 }, cam).sx,
      top: project({ x: 0, y: FRAME.top }, cam).sy,
      bottom: project({ x: 0, y: FRAME.bottom }, cam).sy,
    });

    it('runs from behind column 0’s ground posts to the spawn edge, every row and the strip above', () => {
      // 500 − 160 − 16 − 24.
      expect(FRAME.left).toBe(300);
      expect(FRAME.left).toBe(COLUMNS[0]! + POST_OFFSET.ground - PIECE.ground.halfWidth - 24);
      expect(FRAME.right).toBe(FIELD.right);
      expect(FRAME.top).toBe(-MARGIN_Y);
      expect(FRAME.bottom).toBe(FIELD.height);
      // The camp's yard and huts are left of it.
      expect(CAMP.x).toBeLessThan(FRAME.left);
    });

    it.each([
      { w: 1440, h: 900, zoom: 1.11 },
      { w: 1280, h: 720, zoom: 0.98 },
    ])('fits the width at $w×$h (about $zoom×), all of it between the HUD bands', (v) => {
      const view = { w: v.w, h: v.h };
      const cam = frameCamera(view, { frame: FRAME });
      expect(cam.zoom).toBeCloseTo(v.w / (FRAME.right - FRAME.left), 9);
      expect(cam.zoom).toBeCloseTo(v.zoom, 2);
      const b = box(cam);
      expect(b.left).toBeCloseTo(0, 9);
      expect(b.right).toBeCloseTo(view.w, 9);
      expect(b.top).toBeGreaterThanOrEqual(HUD_SPACE.top);
      expect(b.bottom).toBeLessThanOrEqual(view.h - HUD_SPACE.bottom);
      // Centred in the band between the top bar and the bottom HUD.
      expect(b.top - HUD_SPACE.top).toBeCloseTo(view.h - HUD_SPACE.bottom - b.bottom, 9);
    });

    it('keeps a taller bottom HUD (a wrapped shop bar) clear too, never less than its band', () => {
      const view = { w: 1100, h: 600 };
      const wrapped = 120;
      const b = box(frameCamera(view, { bottom: wrapped, frame: FRAME }));
      expect(b.bottom).toBeLessThanOrEqual(view.h - wrapped + 1e-9);
      expect(b.top).toBeGreaterThanOrEqual(HUD_SPACE.top - 1e-9);
      // A bar shorter than the band, or none measured, keeps the band.
      expect(frameCamera(view, { bottom: 10, frame: FRAME })).toEqual(
        frameCamera(view, { frame: FRAME }),
      );
      expect(frameCamera(view, { frame: FRAME })).toEqual(
        frameCamera(view, { bottom: HUD_SPACE.bottom, frame: FRAME }),
      );
    });

    it('fits the height on a wide, short window, centring the frame across it', () => {
      const view = { w: 3440, h: 600 };
      const cam = frameCamera(view, { frame: FRAME });
      const band = view.h - HUD_SPACE.top - HUD_SPACE.bottom;
      expect(cam.zoom).toBeCloseTo(band / ((FRAME.bottom - FRAME.top) * TILT), 9);
      const b = box(cam);
      expect(b.top).toBeCloseTo(HUD_SPACE.top, 9);
      expect(b.bottom).toBeCloseTo(view.h - HUD_SPACE.bottom, 9);
      expect(b.left).toBeGreaterThan(0);
      expect(b.left).toBeCloseTo(view.w - b.right, 9);
    });

    it('never zooms under 0.5×: a narrow window keeps the wall-side edge and the top', () => {
      for (const view of [
        { w: 375, h: 812 },
        { w: 400, h: 200 },
        { w: 0, h: 0 },
      ]) {
        const cam = frameCamera(view, { frame: FRAME });
        expect(cam.zoom).toBe(MIN_ZOOM);
        expect(box(cam).left).toBeCloseTo(0, 9);
        expect(Object.values(cam).every(Number.isFinite)).toBe(true);
      }
      // Too short for the frame even at 0.5×: its top stays just under the top bar.
      expect(box(frameCamera({ w: 400, h: 200 }, { frame: FRAME })).top).toBeCloseTo(
        HUD_SPACE.top,
        9,
      );
      // Tall and narrow: the frame is centred in the band's spare height.
      const tall = box(frameCamera({ w: 375, h: 812 }, { frame: FRAME }));
      expect(tall.top - HUD_SPACE.top).toBeCloseTo(812 - HUD_SPACE.bottom - tall.bottom, 9);
    });

    it('a click on the frame lands where it is drawn', () => {
      const cam = frameCamera({ w: 1280, h: 720 }, { frame: FRAME });
      for (const p of [
        { x: FRAME.left, y: 0 },
        { x: FRAME.right, y: FIELD.height },
        { x: 913.5, y: 271.25 },
      ]) {
        const back = unproject(project(p, cam), cam);
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
      }
    });
  });

  describe('the squad frame, zoomed in on the wall (ID-068)', () => {
    const box = (cam: Camera) => ({
      left: project({ x: SQUAD_FRAME.left, y: 0 }, cam).sx,
      right: project({ x: SQUAD_FRAME.right, y: 0 }, cam).sx,
      top: project({ x: 0, y: SQUAD_FRAME.top }, cam).sy,
      bottom: project({ x: 0, y: SQUAD_FRAME.bottom }, cam).sy,
    });

    it('is the horde-only build’s fight frame: from just behind the firing line to the spawn edge, the whole wall', () => {
      expect(HORDE_ONLY).toBe(true);
      expect(FIGHT_FRAME).toBe(SQUAD_FRAME);
      expect(frameCamera({ w: 1280, h: 720 })).toEqual(
        frameCamera({ w: 1280, h: 720 }, { frame: SQUAD_FRAME }),
      );
      // 500 − 30 − 7 − 70: a survivor's half width and the ground behind the line, where a
      // mid-fight swap runs in and limps off (ID-148, `MID_SWAP.from`).
      expect(SQUAD_FRAME.left).toBe(393);
      for (const p of SQUAD_SLOTS)
        expect(p.x - PIECE.defender.halfWidth).toBeGreaterThan(SQUAD_FRAME.left);
      expect(SQUAD_FRAME.right).toBe(SQUAD_SPAWN_X);
      // Every row and the strip above, where the back row's tops show.
      expect(SQUAD_FRAME.top).toBe(-MARGIN_Y);
      expect(SQUAD_FRAME.bottom).toBe(FIELD.height);
      // Tighter than the full game's: no ground posts or towers left of the wall.
      expect(SQUAD_FRAME.left).toBeGreaterThan(FRAME.left);
      expect(SQUAD_FRAME.right - SQUAD_FRAME.left).toBeLessThan(FRAME.right - FRAME.left);
    });

    it.each([
      // ID-148 showed 46 px more ground behind the line: about 3–4% further out than before.
      { w: 1280, h: 720, zoom: 1.12 },
      { w: 1440, h: 900, zoom: 1.26 },
      { w: 1600, h: 900, zoom: 1.39 },
      { w: 1920, h: 1080, zoom: 1.67 },
      { w: 2560, h: 1440, zoom: 2.23 },
      { w: 1280, h: 1024, zoom: 1.12 },
      { w: 3440, h: 1440, zoom: 2.52 },
    ])(
      'frames the whole wall and the spawn edge at $w×$h (about $zoom×), zoomed in over ID-064',
      (v) => {
        const view = { w: v.w, h: v.h };
        const cam = frameCamera(view);
        expect(cam.zoom).toBeCloseTo(v.zoom, 2);
        // Never further out than ID-064's; a window too wide for the wall's height was already height-bound.
        expect(cam.zoom).toBeGreaterThanOrEqual(frameCamera(view, { frame: FRAME }).zoom - 1e-9);
        const b = box(cam);
        const eps = 1e-9;
        expect(b.left).toBeGreaterThanOrEqual(-eps);
        expect(b.right).toBeLessThanOrEqual(view.w + eps);
        expect(b.top).toBeGreaterThanOrEqual(HUD_SPACE.top - eps);
        expect(b.bottom).toBeLessThanOrEqual(view.h - HUD_SPACE.bottom + eps);
        // Filled edge to edge one way, centred the other.
        const fullWidth = Math.abs(b.right - b.left - view.w) < 1e-6;
        const fullHeight =
          Math.abs(b.bottom - b.top - (view.h - HUD_SPACE.top - HUD_SPACE.bottom)) < 1e-6;
        expect(fullWidth || fullHeight).toBe(true);
        expect(b.left).toBeCloseTo(view.w - b.right, 9);
        // The wall, from its top row to its bottom row, and the spawn edge are on screen.
        const wallTop = project({ x: COLUMNS[0]!, y: 0, z: PIECE.wall.height }, cam);
        const wallBottom = project({ x: COLUMNS[0]! + WALL.depth, y: FIELD.height }, cam);
        expect(wallTop.sx).toBeGreaterThan(0);
        expect(wallTop.sy).toBeGreaterThanOrEqual(HUD_SPACE.top - eps);
        expect(wallBottom.sy).toBeLessThanOrEqual(view.h - HUD_SPACE.bottom + eps);
        expect(project({ x: SQUAD_SPAWN_X, y: 0 }, cam).sx).toBeLessThanOrEqual(view.w + eps);
      },
    );

    it('zooms in about 13% over ID-064 at 1280×720 and 1440×900 (0.98× → 1.12×, 1.11× → 1.26×)', () => {
      for (const view of [
        { w: 1280, h: 720 },
        { w: 1440, h: 900 },
      ]) {
        expect(frameCamera(view).zoom / frameCamera(view, { frame: FRAME }).zoom).toBeGreaterThan(
          1.12,
        );
      }
    });

    it('a click on an empty firing-line slot lands on bare ground: the slot is fixed and undrawn', () => {
      const s = startSquadHorde({ ...newGame('horde') }, 7, 0);
      const free = s.posts.find((p) => p.defenderId === null)!;
      expect(fightHitAt(free.x, free.y, s)).toBeNull();
      // The survivor in a slot is still clicked.
      const d = s.defenders[0]!;
      expect(fightHitAt(d.x, d.y - 1, s)).toEqual({ defenderId: d.id });
    });

    describe('the phone shell (ID-273)', () => {
      const SHORT = { space: HUD_SPACE_SHORT };
      const edges = (view: { w: number; h: number }, cam: Camera) => ({
        wall: project({ x: FIGHT_FRAME.left, y: 0 }, cam).sx,
        spawn: project({ x: FIGHT_FRAME.right, y: 0 }, cam).sx,
        top: project({ x: 0, y: FIGHT_FRAME.top }, cam).sy,
        bottom: project({ x: 0, y: FIGHT_FRAME.bottom }, cam).sy,
        view,
      });

      it.each([
        { w: 862, h: 303 },
        { w: 667, h: 320 },
      ])('fits $w×$h between the strip and both rails, the whole wall on screen', (view) => {
        const e = edges(view, frameCamera(view, SHORT));
        expect(e.wall).toBeGreaterThanOrEqual(44 - 1e-9);
        expect(e.spawn).toBeLessThanOrEqual(view.w - 44 + 1e-9);
        expect(e.top).toBeGreaterThanOrEqual(22 - 1e-9);
        expect(e.bottom).toBeLessThanOrEqual(view.h + 1e-9);
      });

      it('fills about 281 of 303 px at 862×303: a field band of at least 270 px', () => {
        const view = { w: 862, h: 303 };
        const e = edges(view, frameCamera(view, SHORT));
        expect(e.bottom - e.top).toBeGreaterThanOrEqual(270);
        expect(e.bottom - e.top).toBeCloseTo(281, 0);
      });

      it('at 640×320 floors at MIN_ZOOM with the wall side at the left rail (spawn edge runs under the right one)', () => {
        const view = { w: 640, h: 320 };
        const cam = frameCamera(view, SHORT);
        expect(cam.zoom).toBe(MIN_ZOOM);
        expect(edges(view, cam).wall).toBeCloseTo(44, 9);
      });

      it('leaves desktop and iPad views as they were: no side reserve, same bands', () => {
        expect(HUD_SPACE.left).toBe(0);
        expect(HUD_SPACE.right).toBe(0);
        for (const view of [
          { w: 1440, h: 900 },
          { w: 1280, h: 720 },
          { w: 1024, h: 768 },
          { w: 1180, h: 820 },
          { w: 768, h: 1024 },
        ]) {
          const f = FIGHT_FRAME;
          const w = f.right - f.left;
          const h = (f.bottom - f.top) * TILT;
          const band = view.h - HUD_SPACE.top - HUD_SPACE.bottom;
          const zoom = Math.max(MIN_ZOOM, Math.min(view.w / w, band / h));
          const spareX = Math.max(0, view.w - w * zoom) / 2;
          const spareY = Math.max(0, band - h * zoom) / 2;
          expect(frameCamera(view)).toEqual({
            x: f.left - spareX / zoom,
            y: f.top - (HUD_SPACE.top + spareY) / (zoom * TILT),
            zoom,
          });
          expect(frameCamera(view, { space: HUD_SPACE })).toEqual(frameCamera(view));
        }
      });
    });

    it('is worked out again for each size: a resize changes the camera', () => {
      const a = frameCamera({ w: 1280, h: 720 });
      const b = frameCamera({ w: 1440, h: 900 });
      expect(b).not.toEqual(a);
      expect(frameCamera({ w: 1280, h: 720 })).toEqual(a);
    });
  });

  it('sorts back to front', () => {
    const items = [
      { y: 160, x: 10 },
      { y: 0, x: 5 },
      { y: 0, x: 50 },
    ];
    expect(depthSort(items)).toEqual([
      { y: 0, x: 50 },
      { y: 0, x: 5 },
      { y: 160, x: 10 },
    ]);
    expect(items[0]).toEqual({ y: 160, x: 10 });
  });
});

describe('two spots on one wall segment (ID-048)', () => {
  const rich = { ...START_STOCK, wood: 500, scrap: 500 };
  let base = newBase();
  for (const spot of [1, 0] as const) {
    const r = buildPost(base, rich, { kind: 'wall-walk', column: 0, row: 3, ...spotField(spot) });
    if (!r.ok) throw new Error(r.code);
    base = r.base;
  }
  const r = buildTurret(base, rich, true, 'wall-walk', 0, 2, 0);
  if (!r.ok) throw new Error(r.code);
  const { posts, turrets } = layoutOf(r.base);
  const [top, bottom] = posts.filter((p) => p.kind === 'wall-walk');

  it('stand side by side without their platforms or defenders overlapping', () => {
    expect(spotOf(top!)).toBe(0);
    expect(spotOf(bottom!)).toBe(1);
    expect(top!.x).toBe(bottom!.x);
    for (const half of [PIECE.walk.halfDepth, PIECE.defender.halfDepth]) {
      expect(top!.y + half).toBeLessThan(bottom!.y - half);
      // Each stays on its own segment.
      expect(top!.y - half).toBeGreaterThanOrEqual(3 * SEGMENT_HEIGHT);
      expect(bottom!.y + half).toBeLessThanOrEqual(4 * SEGMENT_HEIGHT);
    }
  });

  it('draw on top of their segment, back spot first; other pieces keep their y', () => {
    const segment = (row: number) => ({
      name: `wall ${row}`,
      y: (row + 0.5) * SEGMENT_HEIGHT,
      x: 500 + WALL.depth + 0.5,
    });
    const sprites = [
      { name: 'spot 2', y: mountDepth(bottom!.kind, bottom!.y, bottom!.row), x: bottom!.x },
      { name: 'spot 1', y: mountDepth(top!.kind, top!.y, top!.row), x: top!.x },
      {
        name: 'turret',
        y: mountDepth(turrets[0]!.mount, turrets[0]!.y, turrets[0]!.row),
        x: turrets[0]!.x,
      },
      segment(3),
      segment(2),
    ];
    expect(depthSort(sprites).map((x) => x.name)).toEqual([
      'wall 2',
      'turret',
      'wall 3',
      'spot 1',
      'spot 2',
    ]);
    expect(mountDepth('tower', 123, 1)).toBe(123);
    expect(mountDepth('ground', 5, 0)).toBe(5);
  });
});

describe('slotAt', () => {
  // The starting base: column 0 built (wall x 500), towers at column 0 rows 4 and 6
  // (x 420); columns 1 (x 760) and 2 (x 1020) empty.
  const base = newBase();

  it('hits a trap cell on the outer layer’s strip, by row', () => {
    expect(slotAt(1100, 0, base)).toEqual({ column: 2, row: 0, what: 'trap' });
    expect(slotAt(1160, 250, base)).toEqual({ column: 2, row: 3, what: 'trap' });
    expect(slotAt(1220, 799, base)).toEqual({ column: 2, row: 9, what: 'trap' });
    expect(slotAt(1099, 200, base)).toBeNull();
    expect(slotAt(1221, 200, base)).toBeNull();
    expect(slotAt(1160, 800, base)).toBeNull();
    expect(slotAt(1160, -1, base)).toBeNull();
  });

  it('hits each kind of empty slot on its footprint', () => {
    expect(slotAt(770, 40, base)).toEqual({ column: 1, row: 0, what: 'segment' });
    expect(slotAt(680, 200, base)).toEqual({ column: 1, row: 2, what: 'tower' });
    expect(slotAt(600, 360, base)).toEqual({ column: 1, row: 4, what: 'ground' });
    expect(slotAt(1030, 799, base)).toEqual({ column: 2, row: 9, what: 'segment' });
    expect(slotAt(340, 100, base)).toEqual({ column: 0, row: 1, what: 'ground' });
  });

  it('hits a built piece on its top face, the front one where they overlap', () => {
    // Tower row 4 (centre y 360): a 50-high box shows 50 × 0.8 / 0.6 ≈ 66.7 behind its footprint.
    expect(slotAt(420, 300, base)).toEqual({ column: 0, row: 4, what: 'tower' });
    // The built tower at row 6 covers y 429…544; the empty row-5 slot only 416…464.
    expect(slotAt(420, 440, base)).toEqual({ column: 0, row: 6, what: 'tower' });
    expect(slotAt(420, 420, base)).toEqual({ column: 0, row: 5, what: 'tower' });
    expect(slotAt(420, 400, base)).toBeNull();
    // A full wall's top face (40 high, ≈ 53.3) at row 1 is in front of row 0's front face.
    expect(slotAt(510, 75, base)).toEqual({ column: 0, row: 1, what: 'segment' });
    expect(slotAt(510, 20, base)).toEqual({ column: 0, row: 0, what: 'segment' });
  });

  it('misses between slots and off the grid', () => {
    expect(slotAt(460, 120, base)).toBeNull(); // between a tower and the wall
    expect(slotAt(340, 80, base)).toBeNull(); // between two empty ground slots
    expect(slotAt(600, 145, base)).toBeNull(); // just past an empty ground slot's depth
    expect(slotAt(510, 800, base)).toBeNull();
    expect(slotAt(510, -60, base)).toBeNull();
    expect(slotAt(1500, 200, base)).toBeNull();
    expect(slotAt(NaN, 200, base)).toBeNull();
    expect(slotAt(510, Infinity, base)).toBeNull();
  });

  it('follows a damaged wall, a wall-walk post and built posts in outer columns', () => {
    const rich = { ...START_STOCK, wood: 500, scrap: 500 };
    const ok = (r: ReturnType<typeof buildPost>): Base => {
      if (!r.ok) throw new Error(r.code);
      return r.base;
    };
    let b = ok(buildSegment(base, rich, ['wood'], 1, 2, 'wall', 'wood'));
    b = ok(buildPost(b, rich, { kind: 'ground', column: 1, row: 2 }));
    b = ok(buildPost(b, rich, { kind: 'wall-walk', column: 0, row: 1 }));
    // Built ground post (12 high, lift 16) at x 600, centre y 200: covers 160…224.
    expect(slotAt(600, 162, b)).toEqual({ column: 1, row: 2, what: 'ground' });
    expect(slotAt(600, 158, b)).toBeNull();
    // Column 1's new wall at row 2 (x 760).
    expect(slotAt(765, 150, b)).toEqual({ column: 1, row: 2, what: 'segment' });
    // Row 1 with a wall-walk post: 40 + 6 high → lift 61.3, from y 18.7.
    expect(slotAt(510, 20, b)).toEqual({ column: 0, row: 1, what: 'segment' });
    // At half HP row 1 is 30 high (lift 40): y 20 is row 0 again, y 45 still row 1.
    b.layers[0]!.slots[1]!.hp = 100;
    b.posts = b.posts.filter((p) => p.kind !== 'wall-walk');
    expect(slotAt(510, 20, b)).toEqual({ column: 0, row: 0, what: 'segment' });
    expect(slotAt(510, 45, b)).toEqual({ column: 0, row: 1, what: 'segment' });
  });

  it("selects a turret's spot by its head, on a tower or a wall mount", () => {
    const rich = { ...START_STOCK, wood: 500, scrap: 500 };
    let r = buildTurret(base, rich, true, 'tower', 0, 5);
    if (!r.ok) throw new Error(r.code);
    r = buildTurret(r.base, r.stock, true, 'wall-walk', 0, 1);
    if (!r.ok) throw new Error(r.code);
    // Tower turret at row 5 (centre y 440): 50 + 12 high → lift 82.7, from y 333.3; it is
    // in front of the row-4 tower, which wins there without the turret.
    expect(slotAt(420, 340, base)).toEqual({ column: 0, row: 4, what: 'tower' });
    expect(slotAt(420, 340, r.base)).toEqual({ column: 0, row: 5, what: 'tower' });
    // Wall turret on row 1 (y0 80): 40 + 6 + 12 high → lift 77.3, from y 2.7.
    expect(slotAt(510, 10, base)).toEqual({ column: 0, row: 0, what: 'segment' });
    expect(slotAt(510, 10, r.base)).toEqual({ column: 0, row: 1, what: 'segment' });
  });
});

describe('fightHitAt', () => {
  // The starting base plus wall-walk posts on column 0 rows 0 and 1; a stands on the
  // row-4 tower (420, 360), b walks at (460, 440).
  function fight() {
    const rich = { ...START_STOCK, wood: 500, scrap: 500 };
    let base = newBase();
    for (const [row, spot] of [
      [0, 0],
      [0, 1],
      [1, 0],
    ] as const) {
      const r = buildPost(base, rich, { kind: 'wall-walk', column: 0, row, ...spotField(spot) });
      if (!r.ok) throw new Error(r.code);
      base = r.base;
    }
    const s = newHorde(1, { ...setup(), base, startPostId: 0 });
    const post = s.posts[1]!;
    s.defenders.push({ ...standing(s.bench[0]!, post, 0), x: 460, y: 440, walking: true });
    post.defenderId = 'b';
    return s;
  }

  it('hits a defender before the post it stands on', () => {
    const s = fight();
    // a on the 50-high tower: its body (z 50…80) shows over y ≈ 243…303.
    expect(fightHitAt(420, 270, s)).toEqual({ defenderId: 'a' });
    expect(fightHitAt(420, 340, s)).toEqual({ postId: 0 });
    // b walks on the ground (z 0…30): y 390…450.
    expect(fightHitAt(460, 400, s)).toEqual({ defenderId: 'b' });
    expect(fightHitAt(460, 452, s)).toBeNull();
  });

  it('a wall-walk post covers its spot of the segment, up to its top; the front one wins', () => {
    const s = fight();
    const ww = (row: number, spot: number) =>
      s.posts.findIndex((p) => p.kind === 'wall-walk' && p.row === row && spotOf(p) === spot);
    // Each spot is 40 deep; its 46-high post lifts its top 61 up the screen.
    expect(fightHitAt(510, -40, s)).toEqual({ postId: ww(0, 0) });
    expect(fightHitAt(510, 0, s)).toEqual({ postId: ww(0, 1) });
    expect(fightHitAt(510, 70, s)).toEqual({ postId: ww(1, 0) });
    // Row 1's spot 2 is unbuilt.
    expect(fightHitAt(515, 150, s)).toBeNull();
  });

  it('misses open ground and bad points', () => {
    const s = fight();
    expect(fightHitAt(460, 300, s)).toBeNull();
    expect(fightHitAt(800, 200, s)).toBeNull();
    expect(fightHitAt(NaN, 30, s)).toBeNull();
    expect(fightHitAt(420, Infinity, s)).toBeNull();
  });
});

describe('wallHeight', () => {
  it('drops with damage to a stub when broken', () => {
    expect(wallHeight(200, 200)).toBe(40);
    expect(wallHeight(100, 200)).toBe(30);
    expect(wallHeight(1, 200)).toBeCloseTo(20.1);
    expect(wallHeight(0, 200)).toBe(12);
  });
});

describe('wallStage (ID-072)', () => {
  it('steps from whole through cracked, chipped and breaking to broken', () => {
    expect(wallStage(300, 300)).toBe(0);
    expect(wallStage(299, 300)).toBe(1);
    expect(wallStage(200, 300)).toBe(1);
    expect(wallStage(199, 300)).toBe(2);
    expect(wallStage(100, 300)).toBe(2);
    expect(wallStage(99, 300)).toBe(3);
    expect(wallStage(0.1, 300)).toBe(3);
    expect(wallStage(0, 300)).toBe(4);
  });

  it('reads odd values safely: over max is whole, NaN or negative is broken', () => {
    expect(wallStage(400, 300)).toBe(0);
    expect(wallStage(-5, 300)).toBe(4);
    expect(wallStage(NaN, 300)).toBe(4);
  });
});

describe('wallHitFade (ID-072)', () => {
  it('is full as the hit lands and fades to nothing over the hit time', () => {
    expect(wallHitFade(5, 5)).toBe(1);
    expect(wallHitFade(5 + WALL_HIT.time / 2, 5)).toBeCloseTo(0.5);
    expect(wallHitFade(5 + WALL_HIT.time, 5)).toBe(0);
    expect(wallHitFade(9, 5)).toBe(0);
  });

  it('shows nothing for a segment never hit, a hit in the future or a NaN time', () => {
    expect(wallHitFade(5, undefined)).toBe(0);
    expect(wallHitFade(4, 5)).toBe(0);
    expect(wallHitFade(NaN, 5)).toBe(0);
  });
});

describe('enemyHitAt: a click on a zombie as drawn (ID-160)', () => {
  /** The ground point a click `z` up a body at `(x, y)` reads as. */
  const up = (x: number, y: number, z: number) => ({ x, y: y - (z * HEIGHT_SCALE) / TILT });
  const quiet = () => {
    const s = newHorde(1, setup());
    s.toSpawn = 0;
    return s;
  };

  it('hits a chest or head click, which reads as ground behind its feet', () => {
    const s = quiet();
    const e = enemy(s, { x: 700, y: 300 });
    const reach = radiusOf(e) + ENEMY_RADIUS;
    const chest = up(e.x, e.y, ENEMY_BODY.height / 2);
    const head = up(e.x, e.y, ENEMY_BODY.height - 1);
    // Both lie past a feet-only reach: the old hit test missed them.
    expect(e.y - chest.y).toBeGreaterThan(reach / 2);
    expect(e.y - head.y).toBeGreaterThan(reach);
    expect(enemyHitAt(chest.x, chest.y, s)).toBe(e.id);
    expect(enemyHitAt(head.x, head.y, s)).toBe(e.id);
    expect(enemyHitAt(e.x, e.y, s)).toBe(e.id);
    // Above its head, beside it or below its footprint: nothing.
    const over = up(e.x, e.y - reach, ENEMY_BODY.height + 1);
    expect(enemyHitAt(over.x, over.y, s)).toBeNull();
    expect(enemyHitAt(e.x + reach + 1, e.y, s)).toBeNull();
    expect(enemyHitAt(e.x, e.y + reach + 1, s)).toBeNull();
  });

  it('reaches as far sideways as its footprint plus a shambler, by kind', () => {
    const s = quiet();
    const brute = enemy(s, { kind: 'brute', x: 800, y: 200 });
    const crawler = enemy(s, { kind: 'crawler', x: 800, y: 600 });
    const reach = (e: typeof brute) => radiusOf(e) + ENEMY_RADIUS;
    expect(enemyHitAt(800 + reach(brute), 200, s)).toBe(brute.id);
    expect(enemyHitAt(800 + reach(brute) + 1, 200, s)).toBeNull();
    expect(enemyHitAt(800 + reach(crawler), 600, s)).toBe(crawler.id);
    expect(enemyHitAt(800 + reach(crawler) + 1, 600, s)).toBeNull();
  });

  it('an elite is taller to click', () => {
    const s = quiet();
    const e = enemy(s, { kind: 'brute', x: 700, y: 300, elite: true });
    const plain = enemy(s, { kind: 'brute', x: 400, y: 300 });
    const tall = (ENEMY_BODY.height * radiusOf(e)) / ENEMY_RADIUS;
    // Just inside the elite's top edge (its footprint's far side, then its height).
    const edge = radiusOf(e) + ENEMY_RADIUS;
    const top = up(e.x, e.y - edge, tall - 1);
    expect(enemyHitAt(top.x, top.y, s)).toBe(e.id);
    // The same spot over a plain brute is above its head.
    const plainTop = up(plain.x, plain.y - edge, tall - 1);
    expect(enemyHitAt(plainTop.x, plainTop.y, s)).toBeNull();
  });

  it('where bodies overlap, the one whose middle is nearest wins; a tie, the lowest id', () => {
    const s = quiet();
    const back = enemy(s, { x: 700, y: 290 });
    const front = enemy(s, { x: 700, y: 310 });
    const frontChest = up(front.x, front.y, ENEMY_BODY.height / 2);
    expect(enemyHitAt(frontChest.x, frontChest.y, s)).toBe(front.id);
    const backChest = up(back.x, back.y, ENEMY_BODY.height / 2);
    expect(enemyHitAt(backChest.x, backChest.y, s)).toBe(back.id);
    const t = quiet();
    const a = enemy(t, { x: 690, y: 300 }).id;
    enemy(t, { x: 710, y: 300 });
    const mid = up(700, 300, ENEMY_BODY.height / 2);
    expect(enemyHitAt(mid.x, mid.y, t)).toBe(a);
  });

  it('skips the dead, and a non-finite point is no hit', () => {
    const s = quiet();
    const e = enemy(s, { x: 700, y: 300 });
    e.hp = 0;
    expect(enemyHitAt(700, 300, s)).toBeNull();
    e.hp = 5;
    for (const [x, y] of [
      [NaN, 300],
      [700, NaN],
      [Infinity, 300],
      [700, -Infinity],
    ] as const) {
      expect(enemyHitAt(x, y, s)).toBeNull();
    }
  });
});

describe('research tiers on the field (ID-270)', () => {
  it('the highest researched node of each branch counts; none is tier 0', () => {
    expect(wallTier(undefined)).toBe(0);
    expect(wallTier([])).toBe(0);
    expect(wallTier(['hand-loads', 'razor-wire'])).toBe(0);
    expect(wallTier(['reinforced-wall'])).toBe(1);
    expect(wallTier(['reinforced-wall', 'steel-plating'])).toBe(2);
    expect(wallTier(['spiked-wall', 'steel-plating', 'reinforced-wall'])).toBe(3);
    expect(wireTier(['reinforced-wall', 'steel-plating'])).toBe(0);
    expect(wireTier(['razor-wire'])).toBe(1);
    expect(wireTier(['razor-wire', 'thick-coils'])).toBe(2);
    expect(wireTier(['razor-wire', 'thick-coils', 'electric-wire', 'shock-net'])).toBe(3);
  });
});
