// ---------------------------------------------------------------
// Infinite terrain field: pure functions of world coordinates, so
// every chunk that samples them agrees perfectly at the seams
// ---------------------------------------------------------------
import { fbm } from './noise.js';

export const SCALE = 420;            // horizontal noise scale
export const WATER = -7.5;           // lakes flood every basin below this
export const CHUNK = 140;            // streamed world tiles are CHUNK x CHUNK

export function terrainHeight(x, z) {
  const nx = x / SCALE, nz = z / SCALE;
  let h = fbm(nx * 4 + 13.7, nz * 4 + 71.3, 5) * 26.0;      // rolling hills
  h += fbm(nx * 14 + 5.1, nz * 14 + 9.9, 4) * 4.0;          // mid detail
  h += fbm(nx * 42 + 2.2, nz * 42 + 3.3, 3) * 0.9;          // fine texture
  // low-frequency valley bands wander across the whole world
  const v = fbm(nx * 1.3 + 311.1, nz * 1.3 + 97.7, 3);
  h -= Math.exp(-Math.pow((v - 0.5) * 6, 2)) * 7.0;
  return h - 14;
}

export function terrainSlope(x, z) {
  const e = 1.2;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function forestDensity(x, z) {
  return fbm(x / SCALE * 6 + 91.7, z / SCALE * 6 + 43.1, 4);
}

// Winding dirt paths: a ridged noise field: values near zero trace a
// wandering network of thin lines across the whole world
export function pathAmount(x, z) {
  const nx = x / SCALE, nz = z / SCALE;
  const n = fbm(nx * 3 + 511.3, nz * 3 + 271.9, 3);
  const ridge = 1 - Math.abs(n - 0.5) * 2;
  return Math.max(0, (ridge - 0.86) / 0.14);
}
