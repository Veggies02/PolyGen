import * as THREE from 'three';
import type {
  BakedTextureMaps,
  EvaluatedMaterialResult,
  ProceduralTextureDescriptor,
} from './materialTypes';
import {
  deriveNormalBufferFromHeight,
  generateProceduralPixelBuffer,
  type ProceduralPixelBuffer,
} from './proceduralTextures';

const threeTextureCache = new Map<string, THREE.DataTexture>();

function bufferToThreeDataTexture(
  buf: ProceduralPixelBuffer,
  colorSpace: THREE.ColorSpace
): THREE.DataTexture {
  const key = `${buf.cacheKey}_${colorSpace}`;
  const cached = threeTextureCache.get(key);
  if (cached) return cached;

  const tex = new THREE.DataTexture(buf.data, buf.width, buf.height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;

  if (threeTextureCache.size > 64) {
    const firstKey = threeTextureCache.keys().next().value;
    if (firstKey) {
      threeTextureCache.get(firstKey)?.dispose();
      threeTextureCache.delete(firstKey);
    }
  }
  threeTextureCache.set(key, tex);
  return tex;
}

function descriptorToTexture(
  desc: ProceduralTextureDescriptor | undefined,
  colorSpace: THREE.ColorSpace
): THREE.Texture | null {
  if (!desc) return null;
  if (desc.kind === 'image' && desc.imageDataUrl && typeof Image !== 'undefined') {
    const tex = new THREE.TextureLoader().load(desc.imageDataUrl);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = colorSpace;
    return tex;
  }
  const { buffer } = generateProceduralPixelBuffer(desc);
  return bufferToThreeDataTexture(buffer, colorSpace);
}

export function compileToThreeMaterial(
  evaluated: EvaluatedMaterialResult,
  existing?: THREE.MeshStandardMaterial
): THREE.MeshStandardMaterial {
  const mat = existing || new THREE.MeshStandardMaterial();
  const { pbr, maps } = evaluated;

  mat.name = evaluated.materialId;
  mat.color.set(maps.baseColor ? '#ffffff' : pbr.baseColorHex);
  mat.metalness = pbr.metallic;
  mat.roughness = pbr.roughness;
  mat.opacity = pbr.opacity;

  if (pbr.alphaMode === 'MASK') {
    mat.transparent = false;
    mat.alphaTest = pbr.alphaCutoff;
  } else if (pbr.alphaMode === 'BLEND' || pbr.opacity < 0.99) {
    mat.transparent = true;
    mat.alphaTest = 0;
  } else {
    mat.transparent = false;
    mat.alphaTest = 0;
  }

  mat.emissive.set(pbr.emissiveHex);
  mat.emissiveIntensity = pbr.emissiveIntensity;
  mat.aoMapIntensity = pbr.aoStrength;

  mat.map = descriptorToTexture(maps.baseColor, THREE.SRGBColorSpace);
  mat.roughnessMap = descriptorToTexture(maps.roughness, THREE.NoColorSpace);
  mat.metalnessMap = descriptorToTexture(maps.metallic, THREE.NoColorSpace);
  mat.aoMap = descriptorToTexture(maps.ao, THREE.NoColorSpace);
  mat.emissiveMap = descriptorToTexture(maps.emissive, THREE.SRGBColorSpace);

  if (maps.normal) {
    mat.normalMap = descriptorToTexture(maps.normal, THREE.NoColorSpace);
    mat.normalScale.set(pbr.normalStrength, pbr.normalStrength);
  } else if (maps.bump) {
    const { buffer } = generateProceduralPixelBuffer(maps.bump);
    const normBuf = deriveNormalBufferFromHeight(
      buffer,
      pbr.bumpStrength || 0.4,
      Boolean(maps.bump.params?._bumpInvert)
    );
    mat.normalMap = bufferToThreeDataTexture(normBuf, THREE.NoColorSpace);
    mat.normalScale.set(1, 1);
  } else {
    mat.normalMap = null;
  }

  if (maps.displacement) {
    mat.displacementMap = descriptorToTexture(maps.displacement, THREE.NoColorSpace);
    mat.displacementScale = pbr.displacementScale;
  } else {
    mat.displacementMap = null;
    mat.displacementScale = 0;
  }

  mat.userData.__polygenMaterialId = evaluated.materialId;
  mat.needsUpdate = true;
  return mat;
}

function pixelBufferToPngDataUrl(buf: ProceduralPixelBuffer): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const imgData = new ImageData(new Uint8ClampedArray(buf.data), buf.width, buf.height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export const MAX_BAKE_RESOLUTION = 2048;

export function bakeProceduralMaterialMaps(
  evaluated: EvaluatedMaterialResult,
  requestedResolution = 512
): BakedTextureMaps {
  const warnings = [...evaluated.unsupportedFeatures];
  const resolution = Math.max(64, Math.min(MAX_BAKE_RESOLUTION, Math.round(requestedResolution)));
  if (requestedResolution > MAX_BAKE_RESOLUTION) {
    warnings.push(`Requested bake resolution clamped to ${MAX_BAKE_RESOLUTION}px.`);
  }

  const bakeDesc = (desc?: ProceduralTextureDescriptor) => {
    if (!desc) return undefined;
    const resized: ProceduralTextureDescriptor = {
      ...desc,
      width: resolution,
      height: resolution,
      cacheKey: `${desc.cacheKey}_bake_${resolution}`,
    };
    return generateProceduralPixelBuffer(resized).buffer;
  };

  let baseColorDataUrl: string | undefined;
  const baseBuf = bakeDesc(evaluated.maps.baseColor);
  if (baseBuf) {
    baseColorDataUrl = pixelBufferToPngDataUrl(baseBuf);
  }

  // Packed glTF Metallic-Roughness: G = Roughness, B = Metallic
  let metallicRoughnessDataUrl: string | undefined;
  if (evaluated.maps.roughness || evaluated.maps.metallic) {
    const rBuf = bakeDesc(evaluated.maps.roughness);
    const mBuf = bakeDesc(evaluated.maps.metallic);
    const packed = new Uint8ClampedArray(resolution * resolution * 4);
    const defR = Math.round(evaluated.pbr.roughness * 255);
    const defM = Math.round(evaluated.pbr.metallic * 255);
    for (let i = 0; i < resolution * resolution; i++) {
      const idx = i * 4;
      packed[idx] = 255;
      packed[idx + 1] = rBuf ? rBuf.data[idx] : defR;
      packed[idx + 2] = mBuf ? mBuf.data[idx] : defM;
      packed[idx + 3] = 255;
    }
    metallicRoughnessDataUrl = pixelBufferToPngDataUrl({
      cacheKey: `bake_mr_${evaluated.materialId}_${resolution}`,
      width: resolution,
      height: resolution,
      data: packed,
    });
  }

  let normalDataUrl: string | undefined;
  if (evaluated.maps.normal) {
    const nBuf = bakeDesc(evaluated.maps.normal);
    if (nBuf) normalDataUrl = pixelBufferToPngDataUrl(nBuf);
  } else if (evaluated.maps.bump) {
    const hBuf = bakeDesc(evaluated.maps.bump);
    if (hBuf) {
      const nBuf = deriveNormalBufferFromHeight(
        hBuf,
        evaluated.pbr.bumpStrength || 0.4,
        Boolean(evaluated.maps.bump.params?._bumpInvert)
      );
      normalDataUrl = pixelBufferToPngDataUrl(nBuf);
    }
  }

  let aoDataUrl: string | undefined;
  if (evaluated.maps.ao) {
    const aBuf = bakeDesc(evaluated.maps.ao);
    if (aBuf) aoDataUrl = pixelBufferToPngDataUrl(aBuf);
  }

  let emissiveDataUrl: string | undefined;
  if (evaluated.maps.emissive) {
    const eBuf = bakeDesc(evaluated.maps.emissive);
    if (eBuf) emissiveDataUrl = pixelBufferToPngDataUrl(eBuf);
  }

  return {
    materialId: evaluated.materialId,
    resolution,
    baseColorDataUrl,
    metallicRoughnessDataUrl,
    normalDataUrl,
    aoDataUrl,
    emissiveDataUrl,
    warnings,
  };
}
