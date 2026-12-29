import { TERRAIN_SCALE, TERRAIN_SIZE, TERRAIN_SIZE_MASK } from './consts';

// Both triangles have a fixed XY footprint. Their cross products have
// positive Z, so neither face can be degenerate.
export function createTerrainNormal(heightBuffer: Float32Array): Float32Array {
  const result = new Float32Array(TERRAIN_SIZE * TERRAIN_SIZE * 3);
  const s = TERRAIN_SCALE;
  const z = s * s;
  for (let y = 0, o = 0; y < TERRAIN_SIZE; y++) {
    const row = y * TERRAIN_SIZE;
    const next = ((y + 1) & TERRAIN_SIZE_MASK) * TERRAIN_SIZE;
    for (let x = 0; x < TERRAIN_SIZE; x++, o += 3) {
      const right = (x + 1) & TERRAIN_SIZE_MASK;
      // Keep the subtraction order of the two original cross products.
      const a = heightBuffer[row + right];
      const b = heightBuffer[next + right];
      const c = heightBuffer[next + x];
      const d = heightBuffer[row + x];
      const x1 = s * (c - a) - s * (b - a);
      const y1 = -s * (b - a);
      const x2 = -s * (a - c) + s * (d - c);
      const y2 = s * (d - c);
      const length1 = Math.sqrt(x1 * x1 + y1 * y1 + z * z);
      const length2 = Math.sqrt(x2 * x2 + y2 * y2 + z * z);
      // Start at zero as in the original accumulator to preserve signed zero.
      result[o] = 0 + x1 / length1 + x2 / length2;
      result[o + 1] = 0 + y1 / length1 + y2 / length2;
      result[o + 2] = z / length1 + z / length2;
    }
  }
  return result;
}
