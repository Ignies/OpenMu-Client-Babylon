import { expect, it, vi } from 'vitest';
import { packLayers } from './tilePack';

function tile(width: number, height = width, seed = 1) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  return { data, width, height };
}

it('packs the same nearest pixels from aligned and unaligned inputs', () => {
  const input = tile(5, 3);
  const data = new Uint8ClampedArray(input.data.length + 1).subarray(1);
  data.set(input.data);
  const first = packLayers([input], 11, false);
  expect(packLayers([{ ...input, data }], 11, false)).toEqual(first);
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const from = (Math.floor(y * 3 / 11) * 5 + Math.floor(x * 5 / 11)) * 4;
      const to = (11 * y + x) * 4;
      expect(Array.from(first.slice(to, to + 4))).toEqual(Array.from(data.slice(from, from + 4)));
    }
  }
});

it('wraps a pair of columns around both edges and rounds ties upward', () => {
  const data = new Uint8ClampedArray([0, 32, 64, 255, 254, 160, 96, 255]);
  const out = packLayers([{ data, width: 2, height: 1 }], 4, true);
  const left = [64, 64, 72, 255];
  const right = [191, 128, 88, 255];
  expect(Array.from(out.slice(0, 16))).toEqual([...left, ...left, ...right, ...right]);
});
it.each([false, true])('copies a full-sized layer without filtering it (linear=%s)', linear => {
  const input = tile(8);
  const copy = vi.spyOn(Uint8Array.prototype, 'set');
  try {
    const out = packLayers([tile(3, 5), input], 8, linear);
    expect(copy).toHaveBeenCalledWith(input.data, input.data.length);
    expect(Array.from(out.subarray(input.data.length))).toEqual(Array.from(input.data));
  } finally {
    copy.mockRestore();
  }
});
