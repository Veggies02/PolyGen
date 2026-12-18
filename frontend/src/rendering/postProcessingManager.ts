import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type {
  CameraConfig,
  PostProcessingConfig,
  ShadowAOConfig,
  ToneMappingMode,
} from './renderTypes';

export const ColorGradeVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.0 },
    uContrast: { value: 1.0 },
    uTemperature: { value: 0.0 },
    uVignetteEnabled: { value: 0.0 },
    uVignetteDarkness: { value: 0.35 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uTemperature;
    uniform float uVignetteEnabled;
    uniform float uVignetteDarkness;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Temperature shift (-1 cool .. +1 warm)
      col.r += uTemperature * 0.08;
      col.b -= uTemperature * 0.08;

      // Contrast
      col = (col - 0.5) * uContrast + 0.5;

      // Saturation
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Vignette
      if (uVignetteEnabled > 0.5) {
        vec2 uv = (vUv - 0.5) * 2.0;
        float dist = dot(uv, uv);
        float vig = smoothstep(1.6, 0.2, dist * (0.4 + uVignetteDarkness));
        col *= mix(1.0, vig, uVignetteDarkness);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 4.0), tex.a);
    }
  `,
};

export function mapToneMappingMode(mode: ToneMappingMode): THREE.ToneMapping {
  switch (mode) {
    case 'aces':
      return THREE.ACESFilmicToneMapping;
    case 'neutral':
      return THREE.NeutralToneMapping;
    case 'reinhard':
      return THREE.ReinhardToneMapping;
    case 'none':
      return THREE.NoToneMapping;
  }
}

export interface ManagedPostPipeline {
  composer: EffectComposer;
  setSize: (w: number, h: number) => void;
  render: () => void;
  dispose: () => void;
}

export function createPostProcessingPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  post: PostProcessingConfig,
  cameraCfg: CameraConfig,
  shadowsAO: ShadowAOConfig,
  transparentBg = false
): ManagedPostPipeline {
  const safeW = Math.max(16, Math.round(width));
  const safeH = Math.max(16, Math.round(height));

  renderer.toneMapping = mapToneMappingMode(post.toneMapping);
  renderer.toneMappingExposure = post.exposure;

  const rt = new THREE.WebGLRenderTarget(safeW, safeH, {
    type: THREE.HalfFloatType,
    samples: post.antialiasing === 'none' ? 0 : 4,
  });

  const composer = new EffectComposer(renderer, rt);
  composer.setSize(safeW, safeH);

  const renderPass = new RenderPass(scene, camera);
  if (transparentBg) {
    renderPass.clearAlpha = 0;
  }
  composer.addPass(renderPass);

  let ssaoPass: SSAOPass | null = null;
  if (shadowsAO.aoEnabled && !transparentBg) {
    ssaoPass = new SSAOPass(scene, camera, safeW, safeH);
    ssaoPass.kernelRadius = Math.max(0.05, shadowsAO.aoRadius * 32);
    ssaoPass.minDistance = 0.002;
    ssaoPass.maxDistance = 0.18;
    composer.addPass(ssaoPass);
  }

  if (post.bloomEnabled && !transparentBg) {
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW, safeH),
      post.bloomStrength,
      post.bloomRadius,
      post.bloomThreshold
    );
    composer.addPass(bloomPass);
  }

  if (cameraCfg.dofEnabled && !transparentBg) {
    const bokehPass = new BokehPass(scene, camera, {
      focus: cameraCfg.focusDistance,
      aperture: Math.max(0.0001, (1 / Math.max(1.2, cameraCfg.aperture)) * 0.002),
      maxblur: 0.01,
    });
    composer.addPass(bokehPass);
  }

  if (post.colorGradingEnabled || post.vignetteEnabled) {
    const gradePass = new ShaderPass(ColorGradeVignetteShader);
    gradePass.uniforms.uSaturation.value = post.colorGradingEnabled ? post.saturation : 1.0;
    gradePass.uniforms.uContrast.value = post.colorGradingEnabled ? post.contrast : 1.0;
    gradePass.uniforms.uTemperature.value = post.colorGradingEnabled ? post.temperature : 0.0;
    gradePass.uniforms.uVignetteEnabled.value = post.vignetteEnabled ? 1.0 : 0.0;
    gradePass.uniforms.uVignetteDarkness.value = post.vignetteDarkness;
    composer.addPass(gradePass);
  }

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  if (post.antialiasing === 'fxaa') {
    const fxaa = new FXAAPass();
    composer.addPass(fxaa);
  } else if (post.antialiasing === 'smaa') {
    const smaa = new SMAAPass();
    composer.addPass(smaa);
  }

  return {
    composer,
    setSize: (w: number, h: number) => {
      composer.setSize(Math.max(16, w), Math.max(16, h));
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      composer.dispose();
      rt.dispose();
    },
  };
}
