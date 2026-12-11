/** Deterministic hash of integer lattice coordinates and a seed, returning a float in [0, 1). */
export function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hash3(ix: number, iy: number, iz: number, seed: number): number {
  return hash2(ix ^ Math.imul(iz | 0, 0x27d4eb2d), iy + Math.imul(iz | 0, 0x165667b1), seed);
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 2D value noise in [0, 1] with quintic interpolation. */
export function valueNoise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

/** 3D value noise in [0, 1]; the third axis is handy for animating 2D noise smoothly. */
export function valueNoise3(x: number, y: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);
  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  const x00 = lerp(c000, c100, fx);
  const x10 = lerp(c010, c110, fx);
  const x01 = lerp(c001, c101, fx);
  const x11 = lerp(c011, c111, fx);
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
}

/** Fractal Brownian motion: sum of octaves of 3D value noise, normalised to [0, 1]. */
export function fbm(x: number, y: number, z: number, octaves: number, seed = 0, lacunarity = 2, gain = 0.5): number {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  const n = Math.max(1, Math.min(8, Math.round(octaves)));
  for (let o = 0; o < n; o++) {
    sum += amp * valueNoise3(x * freq, y * freq, z * freq, seed + o * 101);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

export interface WorleyResult {
  /** Distance to the nearest feature point. */
  f1: number;
  /** Distance to the second nearest feature point. */
  f2: number;
  /** Random value in [0, 1) associated with the nearest cell. */
  id: number;
}

const worleyTmp: WorleyResult = { f1: 0, f2: 0, id: 0 };

/** Worley (cellular) noise: distances to the nearest and second-nearest feature points. */
export function worley(x: number, y: number, seed = 0): WorleyResult {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = Infinity;
  let f2 = Infinity;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const fx = cx + hash2(cx, cy, seed);
      const fy = cy + hash2(cx, cy, seed + 7919);
      const d = Math.hypot(fx - x, fy - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash2(cx, cy, seed + 104729);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  worleyTmp.f1 = f1;
  worleyTmp.f2 = f2;
  worleyTmp.id = id;
  return worleyTmp;
}
