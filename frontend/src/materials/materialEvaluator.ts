import { getNodeDef } from './materialRegistry';
import type {
  AlphaMode,
  ColorRampStop,
  EvaluatedMaterialResult,
  MaterialConnection,
  MaterialGraph,
  MaterialNodeInstance,
  PBRMaterialValues,
  ProceduralTextureDescriptor,
} from './materialTypes';
import { validateMaterialGraph } from './materialValidation';
import {
  evaluateColorRamp,
  hexToRgb01,
  rgb01ToHex,
  sampleProceduralDescriptorAtUV,
} from './proceduralTextures';

interface EvalValue {
  kind: 'float' | 'color' | 'vector' | 'shader' | 'texture';
  floatVal?: number;
  vecVal?: [number, number, number];
  colorVal?: [number, number, number];
  textureDesc?: ProceduralTextureDescriptor;
  shaderVal?: {
    pbr: PBRMaterialValues;
    maps: EvaluatedMaterialResult['maps'];
  };
}

function toFloat(v: any, fallback = 0): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'string' && v.startsWith('#')) {
    const [r, g, b] = hexToRgb01(v);
    return (r + g + b) / 3;
  }
  if (Array.isArray(v)) {
    return (Number(v[0] || 0) + Number(v[1] || 0) + Number(v[2] || 0)) / 3;
  }
  if (typeof v === 'object' && 'kind' in v) {
    const ev = v as EvalValue;
    if (ev.floatVal !== undefined) return ev.floatVal;
    if (ev.colorVal) return (ev.colorVal[0] + ev.colorVal[1] + ev.colorVal[2]) / 3;
    if (ev.vecVal) return (ev.vecVal[0] + ev.vecVal[1] + ev.vecVal[2]) / 3;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toVec3(v: any, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'number') return [v, v, v];
  if (typeof v === 'string' && v.startsWith('#')) return hexToRgb01(v);
  if (Array.isArray(v)) {
    return [Number(v[0] ?? fallback[0]), Number(v[1] ?? fallback[1]), Number(v[2] ?? fallback[2])];
  }
  if (typeof v === 'object' && 'kind' in v) {
    const ev = v as EvalValue;
    if (ev.vecVal) return ev.vecVal;
    if (ev.colorVal) return ev.colorVal;
    if (ev.floatVal !== undefined) return [ev.floatVal, ev.floatVal, ev.floatVal];
  }
  return fallback;
}

function toColorRgb(v: any, fallbackHex = '#9aa0a8'): [number, number, number] {
  if (v === undefined || v === null) return hexToRgb01(fallbackHex);
  if (typeof v === 'string') return hexToRgb01(v);
  if (typeof v === 'number') return [v, v, v];
  if (Array.isArray(v)) return [Number(v[0] ?? 0), Number(v[1] ?? 0), Number(v[2] ?? 0)];
  if (typeof v === 'object' && 'kind' in v) {
    const ev = v as EvalValue;
    if (ev.colorVal) return ev.colorVal;
    if (ev.vecVal) return ev.vecVal;
    if (ev.floatVal !== undefined) return [ev.floatVal, ev.floatVal, ev.floatVal];
  }
  return hexToRgb01(fallbackHex);
}

function extractTextureDesc(v: any): ProceduralTextureDescriptor | undefined {
  if (v && typeof v === 'object' && 'textureDesc' in v) {
    return (v as EvalValue).textureDesc;
  }
  return undefined;
}

function hashSignature(obj: any): string {
  return JSON.stringify(obj);
}

export class MaterialGraphEvaluator {
  private nodeCache = new Map<string, { signature: string; outputs: Record<string, EvalValue> }>();

  clearCache(): void {
    this.nodeCache.clear();
  }

  invalidateNodes(nodeIds: Iterable<string>): void {
    for (const id of nodeIds) {
      this.nodeCache.delete(id);
    }
  }

  evaluate(graph: MaterialGraph, textureResolution = 256): EvaluatedMaterialResult {
    const validation = validateMaterialGraph(graph);
    const defaultPbr: PBRMaterialValues = {
      baseColorHex: '#9aa0a8',
      baseColorRgb: hexToRgb01('#9aa0a8'),
      metallic: 0.1,
      roughness: 0.5,
      opacity: 1.0,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      emissiveHex: '#000000',
      emissiveIntensity: 0.0,
      aoStrength: 1.0,
      normalStrength: 1.0,
      bumpStrength: 0.0,
      displacementScale: 0.0,
      ior: 1.45,
    };

    if (!validation.valid) {
      return {
        materialId: graph.id,
        valid: false,
        pbr: defaultPbr,
        maps: {},
        unsupportedFeatures: validation.issues.filter((i) => i.severity === 'error').map((i) => i.message),
        nodeOutputs: {},
        evaluatedOrder: [],
        cacheHits: 0,
      };
    }

    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const incomingByTarget = new Map<string, MaterialConnection>();
    for (const conn of graph.connections) {
      incomingByTarget.set(`${conn.toNodeId}:${conn.toSocketId}`, conn);
    }

    const nodeOutputs: Record<string, Record<string, EvalValue>> = {};
    const unsupportedFeatures: string[] = [];
    let cacheHits = 0;

    for (const nodeId of validation.topologicalOrder) {
      const node = nodeById.get(nodeId);
      if (!node) continue;

      const resolvedInputs: Record<string, any> = {};
      const def = getNodeDef(node.type);
      if (def) {
        for (const sock of def.inputs) {
          const conn = incomingByTarget.get(`${node.id}:${sock.id}`);
          if (conn && nodeOutputs[conn.fromNodeId]) {
            resolvedInputs[sock.id] = nodeOutputs[conn.fromNodeId][conn.fromSocketId];
          } else if (node.inputs[sock.id] !== undefined) {
            resolvedInputs[sock.id] = node.inputs[sock.id];
          } else {
            resolvedInputs[sock.id] = sock.defaultValue;
          }
        }
      }

      const sig = hashSignature({
        type: node.type,
        params: node.params,
        inputs: resolvedInputs,
        res: textureResolution,
      });

      const cached = this.nodeCache.get(node.id);
      if (cached && cached.signature === sig) {
        nodeOutputs[node.id] = cached.outputs;
        cacheHits += 1;
        continue;
      }

      const outputs = this.evaluateSingleNode(
        node,
        resolvedInputs,
        textureResolution,
        unsupportedFeatures
      );
      this.nodeCache.set(node.id, { signature: sig, outputs });
      nodeOutputs[node.id] = outputs;
    }

    const outNode = graph.nodes.find((n) => n.type === 'shader_material_output');
    let finalPbr = defaultPbr;
    let finalMaps: EvaluatedMaterialResult['maps'] = {};

    if (outNode && nodeOutputs[outNode.id]?.surface?.shaderVal) {
      const sv = nodeOutputs[outNode.id].surface.shaderVal!;
      finalPbr = { ...sv.pbr };
      finalMaps = { ...sv.maps };
      const dispInput = incomingByTarget.get(`${outNode.id}:displacement`);
      if (dispInput && nodeOutputs[dispInput.fromNodeId]) {
        const dispVal = nodeOutputs[dispInput.fromNodeId][dispInput.fromSocketId];
        finalPbr.displacementScale = Math.max(0, Math.min(1, toFloat(dispVal, 0)));
        const dispTex = extractTextureDesc(dispVal);
        if (dispTex) finalMaps.displacement = dispTex;
      }
    }

    return {
      materialId: graph.id,
      valid: true,
      pbr: finalPbr,
      maps: finalMaps,
      unsupportedFeatures: Array.from(new Set(unsupportedFeatures)),
      nodeOutputs,
      evaluatedOrder: validation.topologicalOrder,
      cacheHits,
    };
  }

  private evaluateSingleNode(
    node: MaterialNodeInstance,
    inputs: Record<string, any>,
    res: number,
    unsupported: string[]
  ): Record<string, EvalValue> {
    const p = node.params || {};

    switch (node.type) {
      // ==================== INPUTS ====================
      case 'input_value': {
        const v = Number(p.value ?? 0.5);
        return { value: { kind: 'float', floatVal: v } };
      }
      case 'input_color': {
        const rgb = hexToRgb01(String(p.color ?? '#9aa0a8'));
        return { color: { kind: 'color', colorVal: rgb } };
      }
      case 'input_vector': {
        const vec: [number, number, number] = [Number(p.x ?? 0), Number(p.y ?? 0), Number(p.z ?? 0)];
        return { vector: { kind: 'vector', vecVal: vec } };
      }
      case 'input_tex_coord':
        return {
          uv: { kind: 'vector', vecVal: [0.5, 0.5, 0] },
          generated: { kind: 'vector', vecVal: [0.5, 0.5, 0.5] },
          object: { kind: 'vector', vecVal: [0, 0, 0] },
          normal: { kind: 'vector', vecVal: [0, 0, 1] },
        };
      case 'input_uv':
        return { uv: { kind: 'vector', vecVal: [0.5, 0.5, 0] } };
      case 'input_geometry_pos':
        return {
          position: { kind: 'vector', vecVal: [0, 0, 0] },
          normal: { kind: 'vector', vecVal: [0, 0, 1] },
        };
      case 'input_object_info':
        return {
          location: { kind: 'vector', vecVal: [0, 0, 0] },
          random: { kind: 'float', floatVal: Number(p.seed ?? 0.42) },
        };

      // ==================== TEXTURES ====================
      case 'tex_image': {
        const imageDataUrl = String(p.imageDataUrl ?? '');
        const fallbackColor = String(p.fallbackColor ?? '#808080');
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `image_${node.id}_${imageDataUrl.slice(0, 48)}_${fallbackColor}`,
          kind: 'image',
          width: res,
          height: res,
          params: { fallbackColor },
          imageDataUrl: imageDataUrl || undefined,
          mapping: extractMapping(inputs.vector),
        };
        const rgb = hexToRgb01(fallbackColor);
        return {
          color: { kind: 'color', colorVal: rgb, textureDesc: desc },
          alpha: { kind: 'float', floatVal: 1.0 },
        };
      }

      case 'tex_checker': {
        const c1 = rgb01ToHex(toColorRgb(inputs.color1, '#e2e8f0'));
        const c2 = rgb01ToHex(toColorRgb(inputs.color2, '#1e293b'));
        const scale = Math.max(0.1, toFloat(inputs.scale, 6));
        const mapping = extractMapping(inputs.vector);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `checker_${c1}_${c2}_${scale}_${res}_${JSON.stringify(mapping || {})}`,
          kind: 'checker',
          width: res,
          height: res,
          params: { color1: c1, color2: c2, scale },
          mapping,
        };
        const sample = sampleProceduralDescriptorAtUV(desc, 0.25, 0.25);
        return {
          color: { kind: 'color', colorVal: sample.rgb, textureDesc: desc },
          fac: { kind: 'float', floatVal: sample.fac, textureDesc: desc },
        };
      }

      case 'tex_noise': {
        const scale = Math.max(0.1, toFloat(inputs.scale, 5));
        const detail = Math.max(1, toFloat(inputs.detail, 3));
        const roughness = Math.max(0, Math.min(1, toFloat(inputs.roughness, 0.5)));
        const distortion = Math.max(0, toFloat(inputs.distortion, 0));
        const seed = Number(p.seed ?? 42);
        const mapping = extractMapping(inputs.vector);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `noise_${scale}_${detail}_${roughness}_${distortion}_${seed}_${res}_${JSON.stringify(mapping || {})}`,
          kind: 'noise',
          width: res,
          height: res,
          params: { scale, detail, roughness, distortion, seed },
          mapping,
        };
        const sample = sampleProceduralDescriptorAtUV(desc, 0.5, 0.5);
        return {
          fac: { kind: 'float', floatVal: sample.fac, textureDesc: desc },
          color: { kind: 'color', colorVal: sample.rgb, textureDesc: desc },
        };
      }

      case 'tex_voronoi': {
        const scale = Math.max(0.1, toFloat(inputs.scale, 6));
        const randomness = Math.max(0, Math.min(1, toFloat(inputs.randomness, 1)));
        const feature = String(p.feature ?? 'F1');
        const seed = Number(p.seed ?? 17);
        const mapping = extractMapping(inputs.vector);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `voronoi_${scale}_${randomness}_${feature}_${seed}_${res}_${JSON.stringify(mapping || {})}`,
          kind: 'voronoi',
          width: res,
          height: res,
          params: { scale, randomness, feature, seed },
          mapping,
        };
        const sample = sampleProceduralDescriptorAtUV(desc, 0.5, 0.5);
        return {
          distance: { kind: 'float', floatVal: sample.fac, textureDesc: desc },
          color: { kind: 'color', colorVal: sample.rgb, textureDesc: desc },
        };
      }

      case 'tex_gradient': {
        const gradientType = String(p.gradientType ?? 'LINEAR');
        const mapping = extractMapping(inputs.vector);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `gradient_${gradientType}_${res}_${JSON.stringify(mapping || {})}`,
          kind: 'gradient',
          width: res,
          height: res,
          params: { gradientType },
          mapping,
        };
        const sample = sampleProceduralDescriptorAtUV(desc, 0.5, 0.5);
        return {
          color: { kind: 'color', colorVal: sample.rgb, textureDesc: desc },
          fac: { kind: 'float', floatVal: sample.fac, textureDesc: desc },
        };
      }

      case 'tex_wave': {
        const scale = Math.max(0.1, toFloat(inputs.scale, 5));
        const distortion = Math.max(0, toFloat(inputs.distortion, 1.5));
        const detail = Math.max(1, toFloat(inputs.detail, 2));
        const waveType = String(p.waveType ?? 'BANDS');
        const profile = String(p.profile ?? 'SIN');
        const seed = Number(p.seed ?? 9);
        const mapping = extractMapping(inputs.vector);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `wave_${scale}_${distortion}_${detail}_${waveType}_${profile}_${seed}_${res}_${JSON.stringify(mapping || {})}`,
          kind: 'wave',
          width: res,
          height: res,
          params: { scale, distortion, detail, waveType, profile, seed },
          mapping,
        };
        const sample = sampleProceduralDescriptorAtUV(desc, 0.5, 0.5);
        return {
          color: { kind: 'color', colorVal: sample.rgb, textureDesc: desc },
          fac: { kind: 'float', floatVal: sample.fac, textureDesc: desc },
        };
      }

      // ==================== PROCEDURAL OPS ====================
      case 'op_math': {
        const a = toFloat(inputs.a, 0.5);
        const b = toFloat(inputs.b, 0.5);
        const op = String(p.operation ?? 'ADD');
        let val = a + b;
        if (op === 'SUBTRACT') val = a - b;
        else if (op === 'MULTIPLY') val = a * b;
        else if (op === 'DIVIDE') val = Math.abs(b) < 1e-6 ? 0 : a / b;
        else if (op === 'POWER') val = Math.pow(Math.max(0, a), b);
        else if (op === 'MIN') val = Math.min(a, b);
        else if (op === 'MAX') val = Math.max(a, b);
        else if (op === 'ABS') val = Math.abs(a);
        else if (op === 'SIN') val = Math.sin(a);
        else if (op === 'COS') val = Math.cos(a);
        if (p.clamp) val = Math.max(0, Math.min(1, val));
        const tex = extractTextureDesc(inputs.a) || extractTextureDesc(inputs.b);
        return { value: { kind: 'float', floatVal: val, textureDesc: tex } };
      }

      case 'op_color_mix': {
        const fac = Math.max(0, Math.min(1, toFloat(inputs.fac, 0.5)));
        const ca = toColorRgb(inputs.a, '#334155');
        const cb = toColorRgb(inputs.b, '#cbd5e1');
        const mode = String(p.blendType ?? 'MIX');
        const out: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          let blended = cb[i];
          if (mode === 'MULTIPLY') blended = ca[i] * cb[i];
          else if (mode === 'ADD') blended = Math.min(1, ca[i] + cb[i]);
          else if (mode === 'SCREEN') blended = 1 - (1 - ca[i]) * (1 - cb[i]);
          else if (mode === 'OVERLAY') {
            blended = ca[i] < 0.5 ? 2 * ca[i] * cb[i] : 1 - 2 * (1 - ca[i]) * (1 - cb[i]);
          }
          out[i] = ca[i] * (1 - fac) + blended * fac;
        }
        const tex = extractTextureDesc(inputs.a) || extractTextureDesc(inputs.b) || extractTextureDesc(inputs.fac);
        return { color: { kind: 'color', colorVal: out, textureDesc: tex } };
      }

      case 'op_color_ramp': {
        const stops = (p.stops as ColorRampStop[]) || [
          { position: 0, color: '#0f172a' },
          { position: 1, color: '#e2e8f0' },
        ];
        const fac = toFloat(inputs.fac, 0.5);
        const rgb = evaluateColorRamp(fac, stops);
        const baseTex = extractTextureDesc(inputs.fac);
        const rampedDesc: ProceduralTextureDescriptor | undefined = baseTex
          ? {
              ...baseTex,
              cacheKey: `${baseTex.cacheKey}_ramp_${JSON.stringify(stops)}`,
              colorRamp: stops,
            }
          : undefined;
        return {
          color: { kind: 'color', colorVal: rgb, textureDesc: rampedDesc },
          alpha: { kind: 'float', floatVal: 1.0 },
        };
      }

      case 'op_vector_math': {
        const a = toVec3(inputs.a);
        const b = toVec3(inputs.b, [1, 1, 1]);
        const s = toFloat(inputs.scale, 1);
        const op = String(p.operation ?? 'ADD');
        let vec: [number, number, number] = [0, 0, 0];
        let val = 0;
        if (op === 'ADD') vec = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
        else if (op === 'SUBTRACT') vec = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        else if (op === 'MULTIPLY') vec = [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
        else if (op === 'SCALE') vec = [a[0] * s, a[1] * s, a[2] * s];
        else if (op === 'DOT') val = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        else if (op === 'CROSS') {
          vec = [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
          ];
        } else if (op === 'NORMALIZE') {
          const len = Math.hypot(a[0], a[1], a[2]) || 1;
          vec = [a[0] / len, a[1] / len, a[2] / len];
        } else if (op === 'LENGTH') {
          val = Math.hypot(a[0], a[1], a[2]);
        }
        return {
          vector: { kind: 'vector', vecVal: vec },
          value: { kind: 'float', floatVal: val },
        };
      }

      case 'op_mapping': {
        const loc = toVec3(inputs.location, [0, 0, 0]);
        const rot = toVec3(inputs.rotation, [0, 0, 0]);
        const scale = toVec3(inputs.scale, [1, 1, 1]);
        const desc: ProceduralTextureDescriptor = {
          cacheKey: `mapping_${JSON.stringify({ loc, rot, scale })}`,
          kind: 'gradient',
          width: res,
          height: res,
          params: {},
          mapping: { location: loc, rotation: rot, scale },
        };
        return {
          vector: {
            kind: 'vector',
            vecVal: [loc[0] + scale[0] * 0.5, loc[1] + scale[1] * 0.5, loc[2]],
            textureDesc: desc,
          },
        };
      }

      case 'op_clamp': {
        const val = toFloat(inputs.value, 0.5);
        const minV = toFloat(inputs.min, 0);
        const maxV = toFloat(inputs.max, 1);
        const lo = Math.min(minV, maxV);
        const hi = Math.max(minV, maxV);
        return {
          result: {
            kind: 'float',
            floatVal: Math.max(lo, Math.min(hi, val)),
            textureDesc: extractTextureDesc(inputs.value),
          },
        };
      }

      case 'op_separate_xyz': {
        const v = toVec3(inputs.vector);
        return {
          x: { kind: 'float', floatVal: v[0] },
          y: { kind: 'float', floatVal: v[1] },
          z: { kind: 'float', floatVal: v[2] },
        };
      }

      case 'op_combine_xyz': {
        return {
          vector: {
            kind: 'vector',
            vecVal: [toFloat(inputs.x, 0), toFloat(inputs.y, 0), toFloat(inputs.z, 0)],
          },
        };
      }

      // ==================== SHADERS ====================
      case 'shader_normal_map': {
        const strength = Math.max(0, Math.min(3, toFloat(inputs.strength, 1)));
        const tex = extractTextureDesc(inputs.color);
        return {
          normal: {
            kind: 'vector',
            vecVal: [0, 0, strength],
            textureDesc: tex ? { ...tex, params: { ...tex.params, _normalStrength: strength } } : undefined,
          },
        };
      }

      case 'shader_bump': {
        const strength = Math.max(0, Math.min(2, toFloat(inputs.strength, 0.4)));
        const invert = Boolean(p.invert);
        const tex = extractTextureDesc(inputs.height);
        return {
          normal: {
            kind: 'vector',
            vecVal: [0, 0, strength],
            textureDesc: tex
              ? {
                  ...tex,
                  cacheKey: `${tex.cacheKey}_bump_${strength}_${invert ? 1 : 0}`,
                  params: { ...tex.params, _isBump: true, _bumpStrength: strength, _bumpInvert: invert },
                }
              : undefined,
          },
        };
      }

      case 'shader_principled_bsdf': {
        const baseColorRgb = toColorRgb(inputs.baseColor, '#9aa0a8');
        const metallic = Math.max(0, Math.min(1, toFloat(inputs.metallic, 0)));
        const roughness = Math.max(0.04, Math.min(1, toFloat(inputs.roughness, 0.5)));
        const ior = Math.max(1, Math.min(2.5, toFloat(inputs.ior, 1.45)));
        const opacity = Math.max(0, Math.min(1, toFloat(inputs.alpha, 1)));
        const aoStrength = Math.max(0, Math.min(1, toFloat(inputs.ao, 1)));
        const emissiveRgb = toColorRgb(inputs.emission, '#000000');
        const emissiveIntensity = Math.max(0, toFloat(inputs.emissionStrength, 0));
        const alphaMode = (String(p.alphaMode ?? (opacity < 0.99 ? 'BLEND' : 'OPAQUE')) as AlphaMode);
        const alphaCutoff = Math.max(0, Math.min(1, Number(p.alphaCutoff ?? 0.5)));

        const normalInput = inputs.normal;
        const normalTex = extractTextureDesc(normalInput);
        const isBump = Boolean(normalTex?.params?._isBump);

        if (ior !== 1.45 && alphaMode === 'OPAQUE') {
          // IOR is noted; Three.js MeshStandardMaterial uses fixed dielectric F0=0.04 unless MeshPhysicalMaterial
          unsupported.push('Custom IOR refraction requires MeshPhysicalMaterial; approximated with opacity/roughness in MeshStandardMaterial.');
        }

        const pbr: PBRMaterialValues = {
          baseColorHex: rgb01ToHex(baseColorRgb),
          baseColorRgb,
          metallic,
          roughness,
          opacity,
          alphaMode,
          alphaCutoff,
          emissiveHex: rgb01ToHex(emissiveRgb),
          emissiveIntensity,
          aoStrength,
          normalStrength: Number(normalTex?.params?._normalStrength ?? 1.0),
          bumpStrength: isBump ? Number(normalTex?.params?._bumpStrength ?? 0.4) : 0,
          displacementScale: 0,
          ior,
        };

        const maps: EvaluatedMaterialResult['maps'] = {
          baseColor: extractTextureDesc(inputs.baseColor),
          roughness: extractTextureDesc(inputs.roughness),
          metallic: extractTextureDesc(inputs.metallic),
          ao: extractTextureDesc(inputs.ao),
          emissive: extractTextureDesc(inputs.emission),
          normal: !isBump ? normalTex : undefined,
          bump: isBump ? normalTex : undefined,
        };

        return { bsdf: { kind: 'shader', shaderVal: { pbr, maps } } };
      }

      case 'shader_diffuse_bsdf': {
        const colorRgb = toColorRgb(inputs.color, '#9aa0a8');
        const roughness = Math.max(0.04, Math.min(1, toFloat(inputs.roughness, 0.85)));
        const normalTex = extractTextureDesc(inputs.normal);
        const isBump = Boolean(normalTex?.params?._isBump);
        const pbr: PBRMaterialValues = {
          baseColorHex: rgb01ToHex(colorRgb),
          baseColorRgb: colorRgb,
          metallic: 0,
          roughness,
          opacity: 1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          aoStrength: 1,
          normalStrength: 1,
          bumpStrength: isBump ? Number(normalTex?.params?._bumpStrength ?? 0.4) : 0,
          displacementScale: 0,
          ior: 1.45,
        };
        return {
          bsdf: {
            kind: 'shader',
            shaderVal: {
              pbr,
              maps: {
                baseColor: extractTextureDesc(inputs.color),
                roughness: extractTextureDesc(inputs.roughness),
                normal: !isBump ? normalTex : undefined,
                bump: isBump ? normalTex : undefined,
              },
            },
          },
        };
      }

      case 'shader_emission': {
        const colorRgb = toColorRgb(inputs.color, '#38bdf8');
        const strength = Math.max(0, toFloat(inputs.strength, 1.5));
        const hex = rgb01ToHex(colorRgb);
        const pbr: PBRMaterialValues = {
          baseColorHex: hex,
          baseColorRgb: colorRgb,
          metallic: 0,
          roughness: 0.5,
          opacity: 1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          emissiveHex: hex,
          emissiveIntensity: strength,
          aoStrength: 1,
          normalStrength: 1,
          bumpStrength: 0,
          displacementScale: 0,
          ior: 1.45,
        };
        return {
          emission: {
            kind: 'shader',
            shaderVal: {
              pbr,
              maps: {
                emissive: extractTextureDesc(inputs.color),
              },
            },
          },
        };
      }

      case 'shader_material_output': {
        return {
          surface: inputs.surface || { kind: 'shader' },
        };
      }

      default:
        unsupported.push(`Unsupported node type '${node.type}'.`);
        return {};
    }
  }
}

function extractMapping(v: any): ProceduralTextureDescriptor['mapping'] | undefined {
  if (v && typeof v === 'object' && 'textureDesc' in v && v.textureDesc?.mapping) {
    return v.textureDesc.mapping;
  }
  return undefined;
}
