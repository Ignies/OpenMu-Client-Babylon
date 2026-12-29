/**
 * Resampling a map's tiles into the layers of one `sampler2DArray`, with no
 * Babylon import so the terrain worker can run it.
 */

/** Decoded RGBA of one tile, top row first. */
export type TilePixels = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

/** Nearest-neighbour resample of RGBA into a `size × size` block of `out`. */
function blitNearest(
  tile: TilePixels,
  out: Uint8Array,
  layer: number,
  size: number
): void {
  const base = layer * size * size * 4;

  const { data, width, height } = tile;
  // Treat RGBA as opaque 32-bit words when the decoder gave aligned rows.
  const words = data.byteOffset % 4 === 0 && data.byteLength === width * height * 4
    ? new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4) : null;
  const target = words && new Uint32Array(out.buffer);
  let previous = -1;
  for (let y = 0; y < size; y++) {
    const sy = Math.floor(y * height / size);
    const start = base + y * size * 4;
    if (y > 0 && sy === previous) {
      out.copyWithin(start, start - size * 4, start);
    } else if (target && words) {
      for (let x = 0; x < size; x++) {
        target[start / 4 + x] = words[sy * width + Math.floor(x * width / size)];
      }
    } else {
      for (let x = 0; x < size; x++) {
        const offset = (sy * width + Math.floor(x * width / size)) * 4;
        for (let c = 0; c < 4; c++) out[start + x * 4 + c] = data[offset + c];
      }
    }
    previous = sy;
  }
}

/**
 * Bilinear resample of RGBA into a `size × size` block of `out`, sampling at
 * texel centres and wrapping at the edges (the tiles repeat). A tile already
 * at `size` copies through unchanged.
 */
function blitLinear(
  tile: TilePixels,
  out: Uint8Array,
  layer: number,
  size: number
): void {
  const base = layer * size * size * 4;
  const { width, height, data } = tile;

  // Column offsets and weights repeat on every target row. Retain double
  // precision until Math.round, including wrapped seam samples.
  const taps = new Float64Array(size * 3);
  for (let x = 0; x < size; x++) {
    const sx = ((x + 0.5) * width) / size - 0.5;
    const x0 = Math.floor(sx);
    taps[x * 3] = (((x0 % width) + width) % width) * 4;
    taps[x * 3 + 1] = ((((x0 + 1) % width) + width) % width) * 4;
    taps[x * 3 + 2] = sx - x0;
  }

  for (let y = 0; y < size; y++) {
    const sy = ((y + 0.5) * height) / size - 0.5;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    const row0 = (((y0 % height) + height) % height) * width * 4;
    const row1 = ((((y0 + 1) % height) + height) % height) * width * 4;
    const targetRow = base + y * size * 4;

    for (let x = 0; x < size; x++) {
      const c0 = taps[x * 3], c1 = taps[x * 3 + 1], fx = taps[x * 3 + 2];
      const t = targetRow + x * 4;

      for (let c = 0; c < 4; c++) {
        const top = data[row0 + c0 + c] * (1 - fx) + data[row0 + c1 + c] * fx;
        const bottom =
          data[row1 + c0 + c] * (1 - fx) + data[row1 + c1 + c] * fx;
        out[t + c] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
}

/** Every tile resampled to `size × size`, one layer each, in the tiles' order. */
export function packLayers(
  tiles: readonly TilePixels[],
  size: number,
  linear: boolean
): Uint8Array {
  const data = new Uint8Array(size * size * 4 * tiles.length);
  const blit = linear ? blitLinear : blitNearest;

  for (let layer = 0; layer < tiles.length; layer++) {
    const tile = tiles[layer];
    if (tile.width === size && tile.height === size && tile.data.length === size * size * 4) {
      data.set(tile.data, layer * size * size * 4);
    } else {
      blit(tile, data, layer, size);
    }
  }

  return data;
}
