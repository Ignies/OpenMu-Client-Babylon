import { Observable } from '@babylonjs/core/Misc/observable';
import { expect, it, vi } from 'vitest';
import { EventBus } from '../core/eventBus';
import { PathfindingSystem } from './systems/pathfindingSystem';
import type { World } from './world';
import { inputListeners, onWorldEvent } from './worldEvents';

it('detaches bus and input listeners only for the disposed world', () => {
  const target = new EventTarget();
  const listen = () => {
    const dispose = new Observable<void>();
    const world = { scene: { onDisposeObservable: dispose } } as unknown as World;
    const key = vi.fn();
    const blur = vi.fn();
    onWorldEvent(world, 'keyPressed', key);
    target.addEventListener('blur', blur, inputListeners(world));
    return { key, blur, stop: () => dispose.notifyObservers(undefined) };
  };
  const fire = () => {
    EventBus.emit('keyPressed', 'KeyA');
    target.dispatchEvent(new Event('blur'));
  };
  const first = listen();
  const next = listen();
  fire();
  first.stop();
  fire();
  next.stop();
  fire();
  expect(first.key).toHaveBeenCalledTimes(1);
  expect(first.blur).toHaveBeenCalledTimes(1);
  expect(next.key).toHaveBeenCalledTimes(2);
  expect(next.blur).toHaveBeenCalledTimes(2);
});

it('stops resetting a disposed pathfinder on later warps', () => {
  const dispose = new Observable<void>();
  const clear = vi.fn();
  const world = {
    scene: { onDisposeObservable: dispose }, terrain: {}, with: () => [],
    isWalkable: () => true, pathfinder: { clear, applyClosedPatch: vi.fn() },
  } as unknown as World;
  const { update } = PathfindingSystem(world);
  update?.(0);
  EventBus.emit('warpCompleted', { map: 0 });
  update?.(0);
  expect(clear).toHaveBeenCalledTimes(2);
  dispose.notifyObservers(undefined);
  EventBus.emit('warpCompleted', { map: 0 });
  update?.(0);
  expect(clear).toHaveBeenCalledTimes(2);
});
