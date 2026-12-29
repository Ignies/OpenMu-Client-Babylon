import { expect, it, vi } from 'vitest';
import { TERRAIN_SIZE as size } from './consts';
import * as normals from './createTerrainNormal';
import { parseTerrainLightPacked } from './parseTerrainLight';

const cells = size * size;

it('wraps the last quad onto the first row and column and sums both unit normals', () => {
  const heights = new Float32Array(cells);
  heights[0] = 1;
  const result = normals.createTerrainNormal(heights);
  const slope = 1 / Math.sqrt(3);
  const expected = new Float32Array([-slope, -slope, 1 + slope]);
  expect(result.slice(-3)).toEqual(expected);
  expect(result.slice(0, 3)).toEqual(new Float32Array([slope, slope, 1 + slope]));
  expect(result.slice(3, 6)).toEqual(new Float32Array([0, 0, 2]));
});

it('reuses the private normals for the light result and leaves the original bake intact', () => {
  const light = new Float32Array(cells * 3);
  light.set([-1, 0.25, 2]);
  const spy = vi.spyOn(normals, 'createTerrainNormal');
  try {
    const result = parseTerrainLightPacked(light, new Float32Array(cells));
    expect(result.slice(0, 3)).toEqual(new Float32Array([0, 0.25, 1]));
    expect(light.slice(0, 3)).toEqual(new Float32Array([-1, 0.25, 2]));
    expect(result === spy.mock.results[0].value).toBe(true);
  } finally {
    spy.mockRestore();
  }
});

it('lifts each outer edge once and leaves dark interior rings alone', () => {
  const light = new Float32Array(cells * 3).fill(0.75);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ring = Math.min(x, y, size - 1 - x, size - 1 - y);
      const offset = (y * size + x) * 3;
      if (ring === 0 || ring === 3) light.fill(0.125, offset, offset + 3);
    }
  }
  const result = parseTerrainLightPacked(light, new Float32Array(cells), true);
  for (const i of [0, size - 1, size * 4, 5 * size - 1, cells - size, cells - 1]) {
    expect(result[i * 3]).toBe(0.375);
  }
  expect(result[(size + 1) * 3]).toBe(0.75);
  expect(result[(3 * size + 3) * 3]).toBe(0.125);
});
