import { liftBorderVignette } from './borderVignette';
import { createTerrainNormal } from './createTerrainNormal';

/** Direction the bake is lit from. The original's non-Battle-Castle value. */
const LIGHT_X = 0.5;
const LIGHT_Y = -0.5;
const LIGHT_Z = 0.5;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * The baked terrain light, packed as 3 floats per texel.
 *
 * Pure: no Babylon, no DOM, typed arrays in and out - so it runs in the
 * terrain worker (todo C8) and the result transfers instead of cloning.
 * `lightBuffer` is the decoded TerrainLight.OZJ, 3 floats per texel
 * (`controllers/terrain/terrainJpeg.ts`).
 *
 * `liftBorder` undoes the bake's border vignette first (`borderVignette.ts`).
 * Off on Classic, which keeps the original's fade.
 */
export function parseTerrainLightPacked(
  lightBuffer: Float32Array,
  heightData: Float32Array,
  liftBorder = false
): Float32Array {
  if (liftBorder) liftBorderVignette(lightBuffer);

  // Each RGB triple consumes exactly one normal. Reuse this private buffer
  // after reading the whole triple, keeping the bake separate from the result.
  const result = createTerrainNormal(heightData);
  for (let o = 0; o < result.length; o += 3) {
    const luminosity = clamp01(
      result[o] * LIGHT_X + result[o + 1] * LIGHT_Y + result[o + 2] * LIGHT_Z + 0.5
    );
    result[o] = clamp01(lightBuffer[o]) * luminosity;
    result[o + 1] = clamp01(lightBuffer[o + 1]) * luminosity;
    result[o + 2] = clamp01(lightBuffer[o + 2]) * luminosity;
  }
  return result;
}
