import { RawTexture, type Scene, type Texture } from './exports';

const textures = new WeakMap<Scene, Texture>();

export function getEmptyTexture(scene: Scene): Texture {
  const existing = textures.get(scene);
  if (existing) return existing;

  const r = 209;
  const g = 209;
  const b = 209;
  const tempTexture = RawTexture.CreateRGBATexture(
    new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]),
    2,
    2,
    scene,
    true,
    false
  );
  tempTexture.name = '_emptyTexture';
  tempTexture.hasAlpha = true;
  tempTexture.isBlocking = false;
  tempTexture.anisotropicFilteringLevel = 1;
  tempTexture.coordinatesIndex = 0;
  textures.set(scene, tempTexture);
  tempTexture.onDisposeObservable.addOnce(() => textures.delete(scene));
  return tempTexture;
}
