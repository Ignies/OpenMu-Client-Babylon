import { EventBus } from '../core/eventBus';
import type { Events } from '../core/eventBus/events';
import type { World } from './world';

// The bus, window and canvas can outlive the world that registered these listeners.
export function onWorldEvent<K extends keyof Events>(
  world: World, event: K, handle: (payload: Events[K]) => void
): void {
  EventBus.on(event, handle);
  world.scene.onDisposeObservable.addOnce(() => EventBus.off(event, handle));
}

export function inputListeners(world: World): AddEventListenerOptions {
  const controller = new AbortController();
  world.scene.onDisposeObservable.addOnce(() => controller.abort());
  return { signal: controller.signal };
}
