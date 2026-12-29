import { expect, it } from 'vitest';
import { decodeTGA } from './tga';

function image(depth: number, topDown: boolean) {
  const stride = depth / 8;
  // A nonzero view offset and image ID put the first pixel off a word boundary.
  const bytes = new Uint8Array(1 + 18 + 2 + 6 * stride).subarray(1);
  bytes[0] = 2;
  bytes[2] = 2;
  bytes[12] = 3;
  bytes[14] = 2;
  bytes[16] = depth;
  bytes[17] = topDown ? 0x20 : 0;
  for (let i = 0; i < 6; i++) {
    bytes.set([200 + i, 80 + i, i, 51 * i].slice(0, stride), 20 + i * stride);
  }
  return bytes;
}

it.each([24, 32])('decodes %i-bit rows with both origins and an image ID', depth => {
  for (const topDown of [true, false]) {
    const decoded = decodeTGA('sprite', image(depth, topDown));
    const order = topDown ? [0, 1, 2, 3, 4, 5] : [3, 4, 5, 0, 1, 2];
    expect([decoded.width, decoded.height]).toEqual([3, 2]);
    expect(Array.from(decoded.pixels)).toEqual(
      order.flatMap(i => [i, 80 + i, 200 + i, depth === 32 ? 51 * i : 255])
    );
  }
});

it('rejects a partial final pixel even if the backing buffer is long enough', () => {
  const truncated = image(32, false).subarray(0, -1);
  expect(() => decodeTGA('sprite', truncated)).toThrow('sprite is truncated');
});
