import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ArcRotateCamera, Mesh, Scene, Vector3 } from './babylon/exports';
import { applySceneLook, requestGlowProbe, updateSceneLook } from './sceneLook';

const { options, packs, syncMaterialQuality, syncTexturePack } = vi.hoisted(() => ({
  options: new Set<() => void>(),
  packs: new Set<() => void>(),
  syncMaterialQuality: vi.fn(),
  syncTexturePack: vi.fn(),
}));
vi.mock('@/controllers/settings', () => ({
  GameOptions: { postProcessing: true, glow: 5, materialQuality: 0, materialDetail: 5 },
  onGameOptionsChanged: (fn: () => void) => {
    options.add(fn);
    return () => options.delete(fn);
  },
}));
vi.mock('../assets/texturePacks', () => ({
  onTexturePackChanged: (fn: () => void) => {
    packs.add(fn);
    return () => packs.delete(fn);
  },
}));
vi.mock('../assets/modelLoader', () => ({ syncMaterialQuality, syncTexturePack }));
vi.mock('../item_fx/itemMaterial', () => ({ syncPbrDetail: () => {} }));
vi.mock('./pbrMaps', () => ({}));
vi.mock('../item_fx/itemEffectMode', () => ({ improvedItemEffectsOn: () => true }));
vi.mock('../lighting/director', () => ({}));
vi.mock('./materialQuality', () => ({ pbrMaterialsOn: () => false }));
vi.mock('../item_fx/itemVisualTier', () => ({}));
vi.mock('@/i18n', () => ({}));
vi.mock('../terrain/tileTextureArray', () => ({}));

let engine: NullEngine;
let a: Scene;
let b: Scene;
beforeEach(() => {
  engine = new NullEngine();
  a = new Scene(engine);
  b = new Scene(engine);
});
afterEach(() => {
  engine.dispose();
  vi.clearAllMocks();
});

const lookFor = (scene: Scene) =>
  applySceneLook(scene, new ArcRotateCamera('cam', 0, 0, 10, Vector3.Zero(), scene));

it('probes each scene independently and removes only its own hooks on disposal', () => {
  const host = globalThis as Record<string, unknown>;
  const first = lookFor(a);
  const second = lookFor(b);
  const debug = host.muMat;
  expect(typeof debug).toBe('function');
  new Mesh('halo', a).metadata = { glowOwnMaterial: true };
  updateSceneLook(a, first);
  updateSceneLook(b, second);
  expect(first.glow.isEnabled).toBe(true);
  expect(second.glow.isEnabled).toBe(false);
  new Mesh('halo', b).metadata = { glowOwnMaterial: true };
  requestGlowProbe();
  updateSceneLook(a, first);
  updateSceneLook(b, second);
  expect(second.glow.isEnabled).toBe(true);
  a.dispose();
  for (const fn of options) fn();
  for (const fn of packs) fn();
  expect(syncMaterialQuality.mock.calls.map(([scene]) => scene === b)).toEqual([true]);
  expect(syncTexturePack).toHaveBeenCalledTimes(1);
  expect(host.muMat).toBe(debug);
  b.dispose();
  expect(host.muMat).toBeUndefined();
  expect(options.size).toBe(0);
  expect(packs.size).toBe(0);
});

it('rechecks sources immediately after a disabled interval, even without a probe request', () => {
  const look = lookFor(a);
  updateSceneLook(a, look);
  expect(look.glow.isEnabled).toBe(false);
  const intensity = look.glow.intensity;
  look.glow.intensity = 0;
  new Mesh('halo', a).metadata = { glowOwnMaterial: true };
  updateSceneLook(a, look);
  expect(look.glow.isEnabled).toBe(false);
  look.glow.intensity = intensity;
  updateSceneLook(a, look);
  expect(look.glow.isEnabled).toBe(true);
});
