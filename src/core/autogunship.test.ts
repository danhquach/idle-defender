// Design §4, ID-291: Gunship Run's Auto. `autoGunship` calls the helicopter the moment it is ready when a
// boss, Horror or elite is on the field or at least `AUTO_AIM.min` live enemies are past the outer wall,
// through the same `useSkill` a tap uses; both Autos can run at once.
import { describe, expect, it } from 'vitest';
import { AUTO_AIM, FIELD, SKILL_IDS } from './data.ts';
import { newHorde } from './horde.ts';
import { autoGunship, gunshipDue } from './hordegunship.ts';
import type { HordeState } from './hordetypes.ts';
import { autoStrike, skillLock } from './skills.ts';
import { enemy, setup } from './testing.ts';

function fight(skills: HordeState['skills'] = [...SKILL_IDS]): HordeState {
  const s = newHorde(1, { ...setup(), skills: [...skills] });
  s.toSpawn = 0;
  s.cash = 100;
  return s;
}

const crowd = (s: HordeState, n: number, x = 1000): void => {
  for (let i = 0; i < n; i++) enemy(s, { x: x + i * 90, y: 100 + i * 60 });
};

describe('Gunship Run Auto (ID-291)', () => {
  it('waits under 4 enemies on the field, fires at 4 (they need not be grouped)', () => {
    expect(AUTO_AIM.min).toBe(4);
    const s = fight();
    crowd(s, 3);
    expect(gunshipDue(s)).toBe(false);
    expect(autoGunship(s)).toBe(s);
    enemy(s, { x: 1500, y: 700 });
    expect(gunshipDue(s)).toBe(true);
    const out = autoGunship(s);
    expect(out).not.toBe(s);
    expect(out.gunship).toBeDefined();
    expect(out.cooldowns.gunship).toBeGreaterThan(0);
  });

  it('fires at once for a boss, a Horror or an elite on the field, even alone', () => {
    for (const more of [
      { kind: 'horror' as const, horror: {} as never },
      { kind: 'horror' as const },
      { elite: true as const },
    ]) {
      const s = fight();
      enemy(s, { x: 1200, y: 300, ...more });
      expect(autoGunship(s).gunship, JSON.stringify(Object.keys(more))).toBeDefined();
    }
  });

  it('waits when the enemies are in the camp, dead, behind the outer wall or off the field', () => {
    const s = fight();
    for (let i = 0; i < 6; i++) enemy(s, { x: 1000, y: 100 + i * 10, inCamp: true });
    for (let i = 0; i < 6; i++) enemy(s, { x: 1000, y: 300 + i * 10, hp: 0 });
    for (let i = 0; i < 6; i++) enemy(s, { x: 10, y: 400 + i * 10 });
    for (let i = 0; i < 6; i++) enemy(s, { x: FIELD.right + 20, y: 500 + i * 10 });
    expect(gunshipDue(s)).toBe(false);
    expect(autoGunship(s)).toBe(s);
  });

  it('never fires, or throws, when Gunship Run is not picked', () => {
    const s = fight(['airstrike']);
    crowd(s, 6);
    expect(() => autoGunship(s)).not.toThrow();
    expect(autoGunship(s)).toBe(s);
  });

  it('does not call a second one while it is out or cooling down', () => {
    const s = fight();
    crowd(s, 6);
    const first = autoGunship(s);
    expect(first.gunship).toBeDefined();
    expect(autoGunship(first)).toBe(first);
    first.time = 59;
    expect(autoGunship(first)).toBe(first);
    first.time = 61;
    delete first.gunship;
    expect(autoGunship(first)).not.toBe(first);
  });

  it('waits while a pick is open', () => {
    const s = fight();
    crowd(s, 6);
    s.offer = { options: [] } as never;
    expect(skillLock(s, 'gunship')).toEqual({ ok: false, code: 'pick-first' });
    expect(autoGunship(s)).toBe(s);
  });

  it('both Autos fire in one frame and are independent', () => {
    const s = fight();
    crowd(s, 6, 900);
    const both = autoGunship(autoStrike(s));
    expect(both.incoming.length).toBeGreaterThan(0);
    expect(both.gunship).toBeDefined();
    // A tap by hand (useSkill) starts the cooldown Auto waits on: Auto finds it not ready.
    expect(autoGunship(both)).toBe(both);
    // The Airstrike's Auto being off does not stop Gunship Run's: they are separate calls.
    expect(autoGunship(s).incoming).toEqual([]);
  });
});
