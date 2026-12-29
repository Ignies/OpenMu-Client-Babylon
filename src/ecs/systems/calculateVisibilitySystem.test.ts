import { describe, expect, it, vi } from 'vitest';
import { World as Entities } from 'miniplex';
import type { Entity, World } from '../world';
import { CalculateVisibilitySystem, MAX_DRAWN_DROPS, capDrawnDrops } from './calculateVisibilitySystem';

type Drop = Required<Pick<Entity, 'transform' | 'visibility'>>;

/** A visible drop `x` tiles east of the hero. */
const drop = (x: number): Drop => ({
  transform: { pos: { x, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, scale: 1 },
  visibility: { state: 'visible', lastChecked: 1 },
});

describe('the ground item draw cap', () => {
  it('leaves a normal pile alone', () => {
    const drops = Array.from({ length: MAX_DRAWN_DROPS }, (_, i) => drop(i));
    capDrawnDrops(drops, { x: 0, y: 0, z: 0 });
    expect(drops.every(d => d.visibility.state === 'visible')).toBe(true);
  });

  it('hides the farthest past the cap and looks at them again soon', () => {
    const drops = Array.from({ length: MAX_DRAWN_DROPS + 20 }, (_, i) => drop(MAX_DRAWN_DROPS + 20 - i));
    capDrawnDrops(drops, { x: 0, y: 0, z: 0 });
    const shown = drops.filter(d => d.visibility.state === 'visible');
    expect(shown).toHaveLength(MAX_DRAWN_DROPS);
    expect(Math.max(...shown.map(d => d.transform.pos.x))).toBe(MAX_DRAWN_DROPS);
    const hidden = drops.filter(d => d.visibility.state === 'hidden');
    expect(hidden.every(d => d.visibility.lastChecked <= 0.25)).toBe(true);
  });
});

vi.mock('@/controllers/settings', () => ({ GameOptions: { renderDistance: 0, dropDrawCap: true } }));

it('preserves inclusive ranges, recheck timers and the no-hero sweep', () => {
  const world = Object.assign(new Entities<Entity>(), { terrain: {} }) as unknown as World;
  const update = CalculateVisibilitySystem(world).update;
  if (!update) throw new Error('Missing visibility update');
  const items = [32, 40, 41, 52].map(drop);
  for (const item of items) world.add(item);
  items[2].visibility.state = 'hidden';
  update(0);
  expect(items[2].visibility).toMatchObject({ state: 'visible', swept: true });
  expect(items[3].visibility.swept).toBeUndefined();
  Object.assign(world, { playerEntity: drop(0) });
  items[3].visibility.lastChecked = 2;
  update(1);
  expect(items.map(d => [d.visibility.state, d.visibility.lastChecked])).toEqual([
    ['visible', 0.2], ['nearby', 0.3], ['hidden', 1], ['visible', 1],
  ]);
});

it('still caps the nearest drops after a visibility sweep', () => {
  const world = Object.assign(new Entities<Entity>(), { terrain: {}, playerEntity: drop(0) }) as unknown as World;
  const update = CalculateVisibilitySystem(world).update;
  const items = Array.from({ length: MAX_DRAWN_DROPS + 1 }, (_, i) => drop(i / 10));
  for (const item of items) world.add({ ...item, droppedItem: {} } as Entity);
  update?.(1);
  expect(items.filter(d => d.visibility.state === 'visible')).toHaveLength(MAX_DRAWN_DROPS);
  expect(items[MAX_DRAWN_DROPS].visibility.state).toBe('hidden');
});
