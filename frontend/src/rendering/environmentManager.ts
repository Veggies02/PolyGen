import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { EnvironmentConfig, EnvironmentPresetId } from './renderTypes';

export interface EnvironmentBuildResult {
  envMap: THREE.Texture;
  dispose: () => void;
  usedFallback: boolean;
  error?: string;
}

function buildProceduralEquirectDataTexture(presetId: EnvironmentPresetId): THREE.DataTexture {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height * 4);

  const palette: Record<
    Exclude<EnvironmentPresetId, 'custom_hdr'>,
    { top: [number, number, number]; horizon: [number, number, number]; bottom: [number, number, number]; hot: [number, number, number] }
  > = {
    studio_soft: {
      top: [235, 242, 255],
      horizon: [155, 168, 188],
      bottom: [42, 48, 60],
      hot: [255, 250, 240],
    },
    warehouse: {
      top: [195, 205, 220],
      horizon: [120, 128, 140],
      bottom: [35, 38, 44],
      hot: [255, 245, 220],
    },
    outdoor_sky: {
      top: [90, 165, 245],
      horizon: [205, 232, 255],
      bottom: [88, 78, 65],
      hot: [255, 248, 210],
    },
    sunset_warm: {
      top: [55, 65, 115],
      horizon: [248, 148, 88],
      bottom: [32, 24, 34],
      hot: [255, 195, 120],
    },
    dark_rim: {
      top: [65, 78, 108],
      horizon: [28, 32, 44],
      bottom: [10, 12, 18],
      hot: [255, 236, 195],
    },
  };

  const pal = palette[presetId === 'custom_hdr' ? 'studio_soft' : presetId];

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 bottom .. 1 top (DataTexture flipY=false -> row 0 bottom)
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      let r = 0;
      let g = 0;
      let b = 0;
      if (v >= 0.5) {
        const t = (v - 0.5) * 2;
        r = pal.horizon[0] * (1 - t) + pal.top[0] * t;
        g = pal.horizon[1] * (1 - t) + pal.top[1] * t;
        b = pal.horizon[2] * (1 - t) + pal.top[2] * t;
      } else {
        const t = v * 2;
        r = pal.bottom[0] * (1 - t) + pal.horizon[0] * t;
        g = pal.bottom[1] * (1 - t) + pal.horizon[1] * t;
        b = pal.bottom[2] * (1 - t) + pal.horizon[2] * t;
      }

      // Soft studio/sun highlight lobe
      const dx = Math.abs(u - 0.35);
      const dy = Math.abs(v - 0.72);
      const lobe = Math.exp(-(dx * dx * 28 + dy * dy * 28));
      r = Math.min(255, r + pal.hot[0] * lobe * 0.65);
      g = Math.min(255, g + pal.hot[1] * lobe * 0.65);
      b = Math.min(255, b + pal.hot[2] * lobe * 0.65);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export async function buildEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  config: EnvironmentConfig
): Promise<EnvironmentBuildResult> {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  if (config.presetId === 'custom_hdr' && config.customHdrDataUrl) {
    try {
      const loader = new RGBELoader();
      const hdrTex = await new Promise<THREE.DataTexture>((resolve, reject) => {
        loader.load(config.customHdrDataUrl!, resolve, undefined, reject);
      });
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const rt = pmrem.fromEquirectangular(hdrTex);
      hdrTex.dispose();
      pmrem.dispose();
      return {
        envMap: rt.texture,
        usedFallback: false,
        dispose: () => {
          rt.dispose();
        },
      };
    } catch (err: any) {
      // Graceful fallback to RoomEnvironment when HDR fails
      const room = new RoomEnvironment();
      const rt = pmrem.fromScene(room, 0.04);
      room.dispose();
      pmrem.dispose();
      return {
        envMap: rt.texture,
        usedFallback: true,
        error: err?.message || 'Custom HDR load failed; using RoomEnvironment fallback.',
        dispose: () => {
          rt.dispose();
        },
      };
    }
  }

  if (config.presetId === 'studio_soft') {
    const room = new RoomEnvironment();
    const rt = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    return {
      envMap: rt.texture,
      usedFallback: false,
      dispose: () => {
        rt.dispose();
      },
    };
  }

  const equirect = buildProceduralEquirectDataTexture(config.presetId);
  const rt = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return {
    envMap: rt.texture,
    usedFallback: false,
    dispose: () => {
      rt.dispose();
    },
  };
}
