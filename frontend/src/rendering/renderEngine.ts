import * as THREE from 'three';
import { createPostProcessingPipeline } from './postProcessingManager';
import type { RenderProgressState, SceneRenderConfig } from './renderTypes';

export const MAX_RENDER_WIDTH = 3840;
export const MAX_RENDER_HEIGHT = 2160;

export async function renderHighQualityImage(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  config: SceneRenderConfig,
  onProgress?: (state: RenderProgressState) => void,
  signal?: AbortSignal
): Promise<RenderProgressState> {
  const startMs = performance.now();
  const width = Math.max(64, Math.min(MAX_RENDER_WIDTH, Math.round(config.output.width)));
  const height = Math.max(64, Math.min(MAX_RENDER_HEIGHT, Math.round(config.output.height)));
  const transparent = config.output.format === 'png' && config.output.transparent;
  const samples = Math.max(1, Math.min(16, Math.round(config.output.samples || 1)));

  const report = (state: RenderProgressState) => {
    onProgress?.(state);
    return state;
  };

  if (signal?.aborted) {
    return report({ status: 'cancelled', progress: 0, message: 'Render cancelled before start.' });
  }

  report({ status: 'preparing', progress: 10, message: `Preparing ${width}×${height} render target...` });
  await new Promise((r) => setTimeout(r, 0));

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevPixelRatio = renderer.getPixelRatio();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();
  const prevBg = scene.background;
  const prevAspect = (camera as THREE.PerspectiveCamera).aspect;

  const pipeline = createPostProcessingPipeline(
    renderer,
    scene,
    camera,
    width,
    height,
    config.postProcessing,
    config.camera,
    config.shadowsAO,
    transparent
  );

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = camera as THREE.PerspectiveCamera;
      pCam.aspect = width / height;
      pCam.updateProjectionMatrix();
    }

    if (transparent) {
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
    }

    // Progressive multi-sample accumulation canvas for high-quality AA
    const accumCanvas = document.createElement('canvas');
    accumCanvas.width = width;
    accumCanvas.height = height;
    const ctx = accumCanvas.getContext('2d');
    const accumBuffer = new Float32Array(width * height * 4);
    const readCanvas = document.createElement('canvas');
    readCanvas.width = width;
    readCanvas.height = height;
    const readCtx = readCanvas.getContext('2d');

    for (let s = 0; s < samples; s++) {
      if (signal?.aborted) {
        return report({
          status: 'cancelled',
          progress: Math.round(((s + 1) / samples) * 100),
          message: 'Render cancelled by user.',
        });
      }

      // Sub-pixel jitter for multi-sample anti-aliasing
      if (samples > 1 && (camera as THREE.PerspectiveCamera).setViewOffset) {
        const jx = ((s % 4) / 4 - 0.375) * 0.85;
        const jy = (Math.floor(s / 4) / 4 - 0.375) * 0.85;
        (camera as THREE.PerspectiveCamera).setViewOffset(width, height, jx, jy, width, height);
      }

      if (config.postProcessing.enabled && !transparent) {
        pipeline.render();
      } else {
        renderer.render(scene, camera);
      }

      if (readCtx) {
        readCtx.clearRect(0, 0, width, height);
        readCtx.drawImage(renderer.domElement, 0, 0, width, height);
        const px = readCtx.getImageData(0, 0, width, height).data;
        for (let i = 0; i < px.length; i++) {
          accumBuffer[i] += px[i];
        }
      }

      const pct = 15 + Math.round(((s + 1) / samples) * 75);
      report({
        status: 'rendering',
        progress: pct,
        message: `Rendering sample ${s + 1} of ${samples} (${width}×${height})...`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }

    if ((camera as THREE.PerspectiveCamera).clearViewOffset) {
      (camera as THREE.PerspectiveCamera).clearViewOffset();
    }

    report({ status: 'compositing', progress: 94, message: 'Encoding final image...' });

    const mime = config.output.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const quality = config.output.format === 'jpeg' ? 0.94 : undefined;
    let imageDataUrl: string;

    if (ctx) {
      const outImg = ctx.createImageData(width, height);
      for (let i = 0; i < accumBuffer.length; i++) {
        outImg.data[i] = Math.min(255, Math.round(accumBuffer[i] / samples));
      }
      ctx.putImageData(outImg, 0, 0);
      imageDataUrl = accumCanvas.toDataURL(mime, quality);
    } else {
      imageDataUrl = renderer.domElement.toDataURL(mime, quality);
    }

    const renderTimeMs = Math.round(performance.now() - startMs);
    return report({
      status: 'done',
      progress: 100,
      message: `Rendered ${width}×${height} ${config.output.format.toUpperCase()} in ${renderTimeMs} ms`,
      imageDataUrl,
      renderTimeMs,
    });
  } catch (err: any) {
    return report({
      status: 'error',
      progress: 0,
      message: 'Render failed.',
      error: err?.message || 'Unknown rendering error',
    });
  } finally {
    if ((camera as THREE.PerspectiveCamera).clearViewOffset) {
      (camera as THREE.PerspectiveCamera).clearViewOffset();
    }
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera && prevAspect) {
      (camera as THREE.PerspectiveCamera).aspect = prevAspect;
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    }
    pipeline.dispose();
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    scene.background = prevBg;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.render(scene, camera);
  }
}
