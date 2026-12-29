import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Scene } from '../render/babylon/exports';
import { downloadDataFile } from '@/controllers/assets/mu';
import { loadEffectTexture } from './effectTexture';

vi.mock('@/controllers/assets/mu', () => ({
  downloadDataFile: vi.fn(async () => new Uint8Array(28)),
  hasDataFile: (file: string) => file !== 'missing.ozj',
  loadMuSprite: async () => ({ url: 'borrowed' }),
}));
vi.mock('../assets', () => ({ reportLoadFailure: () => () => {} }));
vi.mock('../render/babylon/exports', async () => {
  const { Observable } = await import('@babylonjs/core/Misc/observable');
  class Texture {
    onDisposeObservable = new Observable();
    constructor(url: string, _scene: Scene, _a: unknown, _b: unknown, _c: unknown,
      ready: () => void, fail: (msg: string) => void) {
      queueMicrotask(() => url === 'bad' ? fail('bad decode') : ready());
    }
    dispose() {
      this.onDisposeObservable.notifyObservers(this);
      this.onDisposeObservable.clear();
    }
  }
  return { Texture };
});

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('owned');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('shares image bytes across scenes but owns a separate texture in each', async () => {
  const a = {} as Scene, b = {} as Scene;
  const first = loadEffectTexture(a, 'a.ozj');
  expect(loadEffectTexture(a, 'a.ozj')).toBe(first);
  const second = loadEffectTexture(b, 'a.ozj');
  expect(await first).not.toBe(await second);
  expect(downloadDataFile).toHaveBeenCalledTimes(1);
  (await first).dispose();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  expect(loadEffectTexture(b, 'a.ozj')).toBe(second);
  expect(await loadEffectTexture(a, 'a.ozj')).not.toBe(await first);
});

it('disposes a failed texture and permits a fresh request', async () => {
  const scene = {} as Scene;
  vi.mocked(URL.createObjectURL).mockReturnValueOnce('bad');
  await expect(loadEffectTexture(scene, 'failed.ozj')).rejects.toThrow('bad decode');
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('bad');
  await expect(loadEffectTexture(scene, 'failed.ozj')).resolves.toBeDefined();
  expect(downloadDataFile).toHaveBeenCalledTimes(2);
});

it.each(['x.ozt', 'missing.ozj'])('leaves borrowed URLs alone for %s', async file => {
  const t = await loadEffectTexture({} as Scene, file);
  t.dispose();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(downloadDataFile).not.toHaveBeenCalled();
});

it('skips texture creation if the scene closes during download', async () => {
  const scene = { isDisposed: false };
  const pending = loadEffectTexture(scene as Scene, 'late.ozj');
  scene.isDisposed = true;
  await expect(pending).rejects.toThrow('Disposed scene');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
