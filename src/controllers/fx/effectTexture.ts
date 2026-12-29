import { Texture, type Scene } from '../render/babylon/exports';
import { downloadDataFile, hasDataFile, loadMuSprite } from '@/controllers/assets/mu';
import { reportLoadFailure } from '../assets';
import { imageMimeOf } from '@/core/imageBytes';

const OZJ_HEADER_SIZE = 24;

// Scenes may share a download while each creates its own texture.
const downloads = new Map<string, Promise<Blob>>();
function effectImage(file: string): Promise<Blob> {
  let pending = downloads.get(file);
  if (!pending) {
    pending = downloadDataFile(file)
      .then(bytes => {
        const image = bytes.slice(OZJ_HEADER_SIZE);
        return new Blob([image], { type: imageMimeOf(image) });
      })
      .finally(() => downloads.delete(file));
    downloads.set(file, pending);
  }
  return pending;
}

// Babylon textures belong to a scene. A shared file never implies a shared GPU handle.
const textures = new WeakMap<Scene, Map<string, Promise<Texture>>>();

export function loadEffectTexture(scene: Scene, file: string): Promise<Texture> {
  let cache = textures.get(scene);
  if (!cache) {
    cache = new Map();
    textures.set(scene, cache);
  }
  const existing = cache.get(file);
  if (existing) return existing;

  const evict = () => {
    if (cache.get(file) === pending) cache.delete(file);
  };
  const pending = load(scene, file, evict);
  cache.set(file, pending);
  void pending.catch(error => {
    evict();
    reportLoadFailure(file)(error);
  });
  return pending;
}

async function load(scene: Scene, file: string, evict: () => void): Promise<Texture> {
  // OZT and the transparent fallback belong to the sprite cache, including their URLs.
  const own = !/\.ozt$/i.test(file) && hasDataFile(file);
  const source = own ? await effectImage(file) : (await loadMuSprite(file)).url;
  if (scene.isDisposed) throw new Error('Disposed scene loading ' + file);

  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  return new Promise<Texture>((resolve, reject) => {
    let loading = true;
    try {
      const texture = new Texture(
        url, scene, undefined, undefined, undefined,
        () => {
          loading = false;
          resolve(texture);
        },
        (message, error) => {
          loading = false;
          reject(error ?? new Error(message ?? file));
          texture.dispose();
        }
      );
      texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
      texture.onDisposeObservable.addOnce(() => {
        if (own) URL.revokeObjectURL(url);
        evict();
        if (loading) reject(new Error('Disposed texture loading ' + file));
      });
    } catch (error) {
      if (own) URL.revokeObjectURL(url);
      reject(error);
    }
  });
}
