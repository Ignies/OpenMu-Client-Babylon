import { it, expect, vi } from 'vitest';
import { Observable } from '@babylonjs/core/Misc/observable';
import type { Scene, RenderTargetTexture } from '../babylon/exports';
import { driveRenderList } from './renderList';

it('releases the last render driver and leaves a replacement alive on a late release', () => {
  const before = new Observable<Scene>(), after = new Observable<Scene>();
  const dispose = new Observable<RenderTargetTexture>();
  const scene = {
    onBeforeRenderTargetsRenderObservable: before,
    onAfterActiveMeshesEvaluationObservable: after,
    getActiveMeshes: () => ({ data: [{}], length: 1 }),
  } as unknown as Scene;
  const rt = { onDisposeObservable: dispose } as unknown as RenderTargetTexture;
  const old = driveRenderList(scene, rt, () => false);
  expect(driveRenderList(scene, rt, () => true)).toBe(old);
  const predicate = vi.fn(() => true);
  const stop = driveRenderList(scene, rt, predicate, 'active');
  old();
  after.notifyObservers(scene);
  expect(predicate).toHaveBeenCalledOnce();
  expect(rt.renderList).toHaveLength(1);
  dispose.notifyObservers(rt);
  stop();
  expect(rt.renderList).toBeNull();
  expect([after, before, dispose].some(x => x.hasObservers())).toBe(false);
});

it('skips the active mesh sweep while the target is disabled', () => {
  const after = new Observable<Scene>();
  const scene = {
    onBeforeRenderTargetsRenderObservable: new Observable<Scene>(),
    onAfterActiveMeshesEvaluationObservable: after,
    getActiveMeshes: () => ({ data: [{}], length: 1 }),
  } as unknown as Scene;
  const rt = { onDisposeObservable: new Observable<RenderTargetTexture>() } as unknown as RenderTargetTexture;
  let enabled = true;
  const predicate = vi.fn(() => true);
  const stop = driveRenderList(scene, rt, predicate, 'active', () => enabled);
  after.notifyObservers(scene);
  enabled = false;
  after.notifyObservers(scene);
  expect(rt.renderList).toHaveLength(0);
  expect(predicate).toHaveBeenCalledTimes(1);
  enabled = true;
  after.notifyObservers(scene);
  expect(rt.renderList).toHaveLength(1);
  expect(predicate).toHaveBeenCalledTimes(2);
  stop();
});
