import * as THREE from 'three';
import type { LightConfig, LightType, ShadowAOConfig, ShadowQuality } from './renderTypes';

export function getShadowMapResolution(quality: ShadowQuality): number {
  switch (quality) {
    case 'low':
      return 512;
    case 'medium':
      return 1024;
    case 'high':
      return 2048;
    case 'ultra':
      return 4096;
  }
}

export function createLightConfig(type: LightType, index = 1): LightConfig {
  const id = `light_${Date.now().toString(36)}_${index}`;
  const label = type.charAt(0).toUpperCase() + type.slice(1);
  return {
    id,
    name: `${label} Light ${index}`,
    type,
    enabled: true,
    color: '#ffffff',
    groundColor: type === 'hemisphere' ? '#1e293b' : undefined,
    intensity: type === 'spot' || type === 'point' ? 18 : type === 'ambient' ? 0.45 : 2.0,
    position: type === 'ambient' ? [0, 0, 0] : [3.5, 5.0, 3.5],
    rotation: [0, 0, 0],
    castShadow: type === 'directional' || type === 'spot' || type === 'point',
    shadowBias: -0.0004,
    angleDeg: type === 'spot' ? 42 : undefined,
    penumbra: type === 'spot' ? 0.6 : undefined,
    distance: type === 'spot' || type === 'point' ? 25 : undefined,
    lightSize: 2.0,
  };
}

export function duplicateLightConfig(src: LightConfig): LightConfig {
  return {
    ...src,
    id: `light_${Date.now().toString(36)}_dup`,
    name: `${src.name} Copy`,
    position: [src.position[0] + 0.8, src.position[1], src.position[2] + 0.8],
    rotation: [...src.rotation],
  };
}

export function disposeLightObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const light = child as any;
    if (light.shadow && light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
    if (typeof light.dispose === 'function') {
      light.dispose();
    }
  });
}

export function syncLightsToGroup(
  group: THREE.Group,
  lights: LightConfig[],
  shadowsAO: ShadowAOConfig
): void {
  // Dispose previous lights cleanly
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    disposeLightObject(child);
  }

  const shadowRes = getShadowMapResolution(shadowsAO.quality);
  const shadowRadius = shadowsAO.softShadows ? 3.0 : 1.0;

  for (const cfg of lights) {
    if (!cfg.enabled) continue;

    let light: THREE.Light;
    if (cfg.type === 'directional') {
      const dl = new THREE.DirectionalLight(cfg.color, cfg.intensity);
      dl.position.set(cfg.position[0], cfg.position[1], cfg.position[2]);
      dl.rotation.set(
        THREE.MathUtils.degToRad(cfg.rotation[0]),
        THREE.MathUtils.degToRad(cfg.rotation[1]),
        THREE.MathUtils.degToRad(cfg.rotation[2])
      );
      dl.castShadow = shadowsAO.enabled && cfg.castShadow;
      if (dl.castShadow) {
        dl.shadow.mapSize.set(shadowRes, shadowRes);
        dl.shadow.camera.near = 0.2;
        dl.shadow.camera.far = 40;
        dl.shadow.camera.left = -6;
        dl.shadow.camera.right = 6;
        dl.shadow.camera.top = 6;
        dl.shadow.camera.bottom = -6;
        dl.shadow.bias = cfg.shadowBias;
        dl.shadow.radius = shadowRadius * Math.max(0.5, (cfg.lightSize ?? 2.0) * 0.5);
      }
      light = dl;
    } else if (cfg.type === 'point') {
      const pl = new THREE.PointLight(cfg.color, cfg.intensity, cfg.distance ?? 25, 2);
      pl.position.set(cfg.position[0], cfg.position[1], cfg.position[2]);
      pl.castShadow = shadowsAO.enabled && cfg.castShadow;
      if (pl.castShadow) {
        pl.shadow.mapSize.set(Math.min(1024, shadowRes), Math.min(1024, shadowRes));
        pl.shadow.bias = cfg.shadowBias;
        pl.shadow.radius = shadowRadius;
      }
      light = pl;
    } else if (cfg.type === 'spot') {
      const sl = new THREE.SpotLight(
        cfg.color,
        cfg.intensity,
        cfg.distance ?? 25,
        THREE.MathUtils.degToRad(cfg.angleDeg ?? 42),
        cfg.penumbra ?? 0.6,
        2
      );
      sl.position.set(cfg.position[0], cfg.position[1], cfg.position[2]);
      sl.castShadow = shadowsAO.enabled && cfg.castShadow;
      if (sl.castShadow) {
        sl.shadow.mapSize.set(shadowRes, shadowRes);
        sl.shadow.bias = cfg.shadowBias;
        sl.shadow.radius = shadowRadius;
      }
      light = sl;
    } else if (cfg.type === 'hemisphere') {
      const hl = new THREE.HemisphereLight(cfg.color, cfg.groundColor || '#1e293b', cfg.intensity);
      hl.position.set(cfg.position[0], cfg.position[1], cfg.position[2]);
      light = hl;
    } else {
      light = new THREE.AmbientLight(cfg.color, cfg.intensity);
    }

    light.name = cfg.name;
    light.userData.__gem13LightId = cfg.id;
    group.add(light);
  }
}
