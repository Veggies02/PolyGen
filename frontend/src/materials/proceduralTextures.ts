import type { ColorRampStop, ProceduralTextureDescriptor } from './materialTypes';

export interface ProceduralPixelBuffer {
  cacheKey: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const MAX_TEXTURE_CACHE = 48;
const textureBufferCache = new Map<string, ProceduralPixelBuffer>();

export function clearProceduralTextureCache(): void {
  textureBufferCache.clear();
}

export function getProceduralTextureCacheSize(): number {
  return textureBufferCache.size;
}

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = (hex || '#808080').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [Number.isFinite(r) ? r : 0.5, Number.isFinite(g) ? g : 0.5, Number.isFinite(b) ? b : 0.5];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [Number.isFinite(r) ? r : 0.5, Number.isFinite(g) ? g : 0.5, Number.isFinite(b) ? b : 0.5];
  }
  return [0.5, 0.5, 0.5];
}

export function rgb01ToHex(rgb: [number, number, number]): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(rgb[0])}${toByte(rgb[1])}${toByte(rgb[2])}`;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + Math.floor(seed) * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2D(ix, iy, seed);
  const v10 = hash2D(ix + 1, iy, seed);
  const v01 = hash2D(ix, iy + 1, seed);
  const v11 = hash2D(ix + 1, iy + 1, seed);
  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
}

export function fbmNoise2D(
  x: number,
  y: number,
  detail = 3,
  roughness = 0.5,
  seed = 42
): number {
  const octaves = Math.max(1, Math.min(8, Math.round(detail)));
  let amp = 0.5;
  let freq = 1.0;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 31);
    norm += amp;
    freq *= 2.02;
    amp *= Math.max(0.05, Math.min(0.95, roughness));
  }
  return norm > 0 ? sum / norm : 0.5;
}

export function voronoi2D(
  x: number,
  y: number,
  randomness = 1.0,
  feature: 'F1' | 'F2' | 'EDGE' = 'F1',
  seed = 17
): { dist: number; color: [number, number, number] } {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 999;
  let d2 = 999;
  let cellIdX = ix;
  let cellIdY = iy;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const ox = 0.5 + (hash2D(cx, cy, seed) - 0.5) * randomness;
      const oy = 0.5 + (hash2D(cx, cy, seed + 101) - 0.5) * randomness;
      const px = cx + ox - x;
      const py = cy + oy - y;
      const dist = Math.sqrt(px * px + py * py);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        cellIdX = cx;
        cellIdY = cy;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }

  let outDist = d1;
  if (feature === 'F2') outDist = d2;
  else if (feature === 'EDGE') outDist = Math.max(0, Math.min(1, d2 - d1));
  else outDist = Math.max(0, Math.min(1, d1));

  const r = hash2D(cellIdX, cellIdY, seed + 11);
  const g = hash2D(cellIdX, cellIdY, seed + 23);
  const b = hash2D(cellIdX, cellIdY, seed + 37);
  return { dist: outDist, color: [r, g, b] };
}

export function evaluateColorRamp(fac: number, stops: ColorRampStop[]): [number, number, number] {
  if (!stops || stops.length === 0) return [fac, fac, fac];
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  const t = Math.max(0, Math.min(1, fac));
  if (t <= sorted[0].position) return hexToRgb01(sorted[0].color);
  if (t >= sorted[sorted.length - 1].position) return hexToRgb01(sorted[sorted.length - 1].color);

  for (let i = 0; i < sorted.length - 1; i++) {
    const left = sorted[i];
    const right = sorted[i + 1];
    if (t >= left.position && t <= right.position) {
      const span = Math.max(1e-5, right.position - left.position);
      const localT = (t - left.position) / span;
      const c0 = hexToRgb01(left.color);
      const c1 = hexToRgb01(right.color);
      return [
        lerp(c0[0], c1[0], localT),
        lerp(c0[1], c1[1], localT),
        lerp(c0[2], c1[2], localT),
      ];
    }
  }
  return hexToRgb01(sorted[sorted.length - 1].color);
}

export function applyMapping2D(
  u: number,
  v: number,
  mapping?: ProceduralTextureDescriptor['mapping']
): [number, number] {
  if (!mapping) return [u, v];
  const sx = mapping.scale[0] ?? 1;
  const sy = mapping.scale[1] ?? 1;
  const rotRad = ((mapping.rotation[2] ?? 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const cx = u - 0.5;
  const cy = v - 0.5;
  const rx = cx * cosR - cy * sinR + 0.5;
  const ry = cx * sinR + cy * cosR + 0.5;
  return [
    rx * sx + (mapping.location[0] ?? 0),
    ry * sy + (mapping.location[1] ?? 0),
  ];
}

export function sampleProceduralDescriptorAtUV(
  desc: ProceduralTextureDescriptor,
  u: number,
  v: number
): { rgb: [number, number, number]; fac: number } {
  const [mu, mv] = applyMapping2D(u, v, desc.mapping);
  const p = desc.params || {};
  let fac = 0.5;
  let rgb: [number, number, number] = [0.5, 0.5, 0.5];

  if (desc.kind === 'checker') {
    const scale = Math.max(0.1, Number(p.scale ?? 6));
    const ix = Math.floor(mu * scale);
    const iy = Math.floor(mv * scale);
    const isAlt = (ix + iy) & 1;
    fac = isAlt ? 1 : 0;
    const c1 = hexToRgb01(String(p.color1 ?? '#e2e8f0'));
    const c2 = hexToRgb01(String(p.color2 ?? '#1e293b'));
    rgb = isAlt ? c2 : c1;
  } else if (desc.kind === 'noise') {
    const scale = Math.max(0.1, Number(p.scale ?? 5));
    const detail = Number(p.detail ?? 3);
    const roughness = Number(p.roughness ?? 0.5);
    const distortion = Number(p.distortion ?? 0);
    const seed = Number(p.seed ?? 42);
    let sx = mu * scale;
    let sy = mv * scale;
    if (distortion > 0) {
      sx += (fbmNoise2D(sx + 13.7, sy + 5.1, 2, 0.5, seed) - 0.5) * distortion;
      sy += (fbmNoise2D(sx + 2.3, sy + 19.4, 2, 0.5, seed + 7) - 0.5) * distortion;
    }
    fac = fbmNoise2D(sx, sy, detail, roughness, seed);
    rgb = [fac, fac, fac];
  } else if (desc.kind === 'voronoi') {
    const scale = Math.max(0.1, Number(p.scale ?? 6));
    const randomness = Math.max(0, Math.min(1, Number(p.randomness ?? 1)));
    const feature = (p.feature ?? 'F1') as 'F1' | 'F2' | 'EDGE';
    const seed = Number(p.seed ?? 17);
    const res = voronoi2D(mu * scale, mv * scale, randomness, feature, seed);
    fac = res.dist;
    rgb = res.color;
  } else if (desc.kind === 'gradient') {
    const gType = String(p.gradientType ?? 'LINEAR');
    if (gType === 'LINEAR') {
      fac = Math.max(0, Math.min(1, mu));
    } else if (gType === 'QUADRATIC') {
      const clamped = Math.max(0, Math.min(1, mu));
      fac = clamped * clamped;
    } else if (gType === 'SPHERICAL') {
      const dx = (mu - 0.5) * 2;
      const dy = (mv - 0.5) * 2;
      fac = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    } else if (gType === 'RADIAL') {
      fac = (Math.atan2(mv - 0.5, mu - 0.5) + Math.PI) / (Math.PI * 2);
    } else {
      fac = Math.max(0, Math.min(1, (mu + mv) * 0.5));
    }
    rgb = [fac, fac, fac];
  } else if (desc.kind === 'wave') {
    const scale = Math.max(0.1, Number(p.scale ?? 5));
    const distortion = Number(p.distortion ?? 1.5);
    const detail = Number(p.detail ?? 2);
    const seed = Number(p.seed ?? 9);
    const waveType = String(p.waveType ?? 'BANDS');
    const profile = String(p.profile ?? 'SIN');
    let coord =
      waveType === 'RINGS'
        ? Math.sqrt((mu - 0.5) ** 2 + (mv - 0.5) ** 2) * scale * 2
        : (mu + mv) * scale;
    if (distortion > 0) {
      coord += (fbmNoise2D(mu * scale, mv * scale, detail, 0.5, seed) - 0.5) * distortion;
    }
    if (profile === 'SAW') {
      fac = coord - Math.floor(coord);
    } else if (profile === 'TRI') {
      const f = coord - Math.floor(coord);
      fac = 1 - Math.abs(f * 2 - 1);
    } else {
      fac = 0.5 + 0.5 * Math.sin(coord * Math.PI * 2);
    }
    rgb = [fac, fac, fac];
  } else if (desc.kind === 'image') {
    rgb = hexToRgb01(String(p.fallbackColor ?? '#808080'));
    fac = (rgb[0] + rgb[1] + rgb[2]) / 3;
  }

  if (desc.colorRamp && desc.colorRamp.length > 0) {
    rgb = evaluateColorRamp(fac, desc.colorRamp);
  }
  return { rgb, fac };
}

export function generateProceduralPixelBuffer(
  desc: ProceduralTextureDescriptor
): { buffer: ProceduralPixelBuffer; cacheHit: boolean } {
  const existing = textureBufferCache.get(desc.cacheKey);
  if (existing) {
    // LRU touch
    textureBufferCache.delete(desc.cacheKey);
    textureBufferCache.set(desc.cacheKey, existing);
    return { buffer: existing, cacheHit: true };
  }

  const width = Math.max(16, Math.min(1024, Math.round(desc.width || 128)));
  const height = Math.max(16, Math.min(1024, Math.round(desc.height || 128)));
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const v = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / Math.max(1, width - 1);
      const { rgb } = sampleProceduralDescriptorAtUV(desc, u, v);
      const idx = (y * width + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
      data[idx + 3] = 255;
    }
  }

  const buffer: ProceduralPixelBuffer = { cacheKey: desc.cacheKey, width, height, data };
  if (textureBufferCache.size >= MAX_TEXTURE_CACHE) {
    const oldestKey = textureBufferCache.keys().next().value;
    if (oldestKey) textureBufferCache.delete(oldestKey);
  }
  textureBufferCache.set(desc.cacheKey, buffer);
  return { buffer, cacheHit: false };
}

export function deriveNormalBufferFromHeight(
  heightBuffer: ProceduralPixelBuffer,
  strength = 1.0,
  invert = false
): ProceduralPixelBuffer {
  const key = `${heightBuffer.cacheKey}_normal_${strength.toFixed(2)}_${invert ? 1 : 0}`;
  const existing = textureBufferCache.get(key);
  if (existing) return existing;

  const { width, height, data } = heightBuffer;
  const out = new Uint8ClampedArray(width * height * 4);
  const sign = invert ? -1 : 1;

  const sampleH = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(width - 1, x));
    const cy = Math.max(0, Math.min(height - 1, y));
    return data[(cy * width + cx) * 4] / 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * strength * 4 * sign;
      const dy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * strength * 4 * sign;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const idx = (y * width + x) * 4;
      out[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const buf: ProceduralPixelBuffer = { cacheKey: key, width, height, data: out };
  if (textureBufferCache.size >= MAX_TEXTURE_CACHE) {
    const oldestKey = textureBufferCache.keys().next().value;
    if (oldestKey) textureBufferCache.delete(oldestKey);
  }
  textureBufferCache.set(key, buf);
  return buf;
}
