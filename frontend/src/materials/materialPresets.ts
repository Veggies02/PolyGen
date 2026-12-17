import { createMaterialNode, generateStableId } from './materialNode';
import type { MaterialGraph } from './materialTypes';

export interface MaterialPresetMeta {
  id: string;
  name: string;
  category: 'Metal' | 'Dielectric' | 'Organic' | 'Architectural';
  swatchHex: string;
  description: string;
  buildGraph: (customId?: string) => MaterialGraph;
}

function connect(
  fromNodeId: string,
  fromSocketId: string,
  toNodeId: string,
  toSocketId: string
) {
  return {
    id: generateStableId('conn'),
    fromNodeId,
    fromSocketId,
    toNodeId,
    toSocketId,
  };
}

export const MATERIAL_PRESETS: MaterialPresetMeta[] = [
  {
    id: 'preset_brushed_metal',
    name: 'Brushed Metal',
    category: 'Metal',
    swatchHex: '#b4bcc6',
    description: 'Anisotropic-style directional brushed aluminum with fine roughness variation.',
    buildGraph: (customId) => {
      const mapping = createMaterialNode('op_mapping', { x: 40, y: 120 }, {
        inputs: { scale: [18, 1.5, 1] },
      });
      const noise = createMaterialNode('tex_noise', { x: 260, y: 120 }, {
        inputs: { scale: 8, detail: 5, roughness: 0.65, distortion: 0.2 },
        params: { seed: 101 },
      });
      const ramp = createMaterialNode('op_color_ramp', { x: 480, y: 120 }, {
        params: {
          stops: [
            { position: 0, color: '#9aa2ac' },
            { position: 0.5, color: '#cbd5e1' },
            { position: 1, color: '#8f98a3' },
          ],
        },
      });
      const bump = createMaterialNode('shader_bump', { x: 480, y: 310 }, {
        inputs: { strength: 0.18, distance: 0.05 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 740, y: 150 }, {
        inputs: { baseColor: '#b4bcc6', metallic: 0.94, roughness: 0.28 },
      });
      const out = createMaterialNode('shader_material_output', { x: 1020, y: 170 });

      return {
        id: customId || generateStableId('mat'),
        name: 'Brushed Metal',
        nodes: [mapping, noise, ramp, bump, bsdf, out],
        connections: [
          connect(mapping.id, 'vector', noise.id, 'vector'),
          connect(noise.id, 'fac', ramp.id, 'fac'),
          connect(ramp.id, 'color', bsdf.id, 'baseColor'),
          connect(noise.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_polished_metal',
    name: 'Polished Metal',
    category: 'Metal',
    swatchHex: '#e2e8f0',
    description: 'Mirror-like chrome/steel with ultra-low roughness.',
    buildGraph: (customId) => {
      const color = createMaterialNode('input_color', { x: 80, y: 120 }, {
        params: { color: '#e2e8f0' },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 340, y: 120 }, {
        inputs: { baseColor: '#e2e8f0', metallic: 1.0, roughness: 0.08 },
      });
      const out = createMaterialNode('shader_material_output', { x: 640, y: 150 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Polished Metal',
        nodes: [color, bsdf, out],
        connections: [
          connect(color.id, 'color', bsdf.id, 'baseColor'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_plastic',
    name: 'Plastic',
    category: 'Dielectric',
    swatchHex: '#3b82f6',
    description: 'Smooth molded ABS/polycarbonate dielectric with subtle micro-grain.',
    buildGraph: (customId) => {
      const noise = createMaterialNode('tex_noise', { x: 80, y: 240 }, {
        inputs: { scale: 18, detail: 3, roughness: 0.5 },
        params: { seed: 22 },
      });
      const bump = createMaterialNode('shader_bump', { x: 320, y: 240 }, {
        inputs: { strength: 0.06, distance: 0.02 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 580, y: 140 }, {
        inputs: { baseColor: '#3b82f6', metallic: 0.0, roughness: 0.24, ior: 1.49 },
      });
      const out = createMaterialNode('shader_material_output', { x: 860, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Plastic',
        nodes: [noise, bump, bsdf, out],
        connections: [
          connect(noise.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_rubber',
    name: 'Rubber',
    category: 'Dielectric',
    swatchHex: '#1f2937',
    description: 'High-roughness matte elastomer with fine Voronoi stipple.',
    buildGraph: (customId) => {
      const vor = createMaterialNode('tex_voronoi', { x: 80, y: 220 }, {
        inputs: { scale: 26, randomness: 0.9 },
        params: { feature: 'F1', seed: 77 },
      });
      const bump = createMaterialNode('shader_bump', { x: 320, y: 220 }, {
        inputs: { strength: 0.25, distance: 0.04 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 580, y: 140 }, {
        inputs: { baseColor: '#1f2937', metallic: 0.0, roughness: 0.88 },
      });
      const out = createMaterialNode('shader_material_output', { x: 860, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Rubber',
        nodes: [vor, bump, bsdf, out],
        connections: [
          connect(vor.id, 'distance', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_glass',
    name: 'Glass',
    category: 'Dielectric',
    swatchHex: '#bae6fd',
    description: 'Translucent architectural glass with alpha blend and low roughness.',
    buildGraph: (customId) => {
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 240, y: 140 }, {
        inputs: { baseColor: '#e0f2fe', metallic: 0.0, roughness: 0.06, ior: 1.52, alpha: 0.28 },
        params: { alphaMode: 'BLEND', alphaCutoff: 0.5 },
      });
      const out = createMaterialNode('shader_material_output', { x: 540, y: 160 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Glass',
        nodes: [bsdf, out],
        connections: [connect(bsdf.id, 'bsdf', out.id, 'surface')],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_wood',
    name: 'Wood',
    category: 'Organic',
    swatchHex: '#92400e',
    description: 'Procedural wood grain using distorted wave bands and warm color ramp.',
    buildGraph: (customId) => {
      const mapping = createMaterialNode('op_mapping', { x: 40, y: 120 }, {
        inputs: { scale: [2.2, 8.0, 1] },
      });
      const wave = createMaterialNode('tex_wave', { x: 260, y: 120 }, {
        inputs: { scale: 4.5, distortion: 3.2, detail: 4 },
        params: { waveType: 'BANDS', profile: 'SIN', seed: 14 },
      });
      const ramp = createMaterialNode('op_color_ramp', { x: 480, y: 120 }, {
        params: {
          stops: [
            { position: 0, color: '#451a03' },
            { position: 0.45, color: '#92400e' },
            { position: 1, color: '#d97706' },
          ],
        },
      });
      const bump = createMaterialNode('shader_bump', { x: 480, y: 310 }, {
        inputs: { strength: 0.22, distance: 0.05 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 740, y: 140 }, {
        inputs: { metallic: 0.0, roughness: 0.58 },
      });
      const out = createMaterialNode('shader_material_output', { x: 1020, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Wood',
        nodes: [mapping, wave, ramp, bump, bsdf, out],
        connections: [
          connect(mapping.id, 'vector', wave.id, 'vector'),
          connect(wave.id, 'fac', ramp.id, 'fac'),
          connect(ramp.id, 'color', bsdf.id, 'baseColor'),
          connect(wave.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_concrete',
    name: 'Concrete',
    category: 'Architectural',
    swatchHex: '#78716c',
    description: 'Rough architectural concrete with fBm mineral speckles and bump relief.',
    buildGraph: (customId) => {
      const noise = createMaterialNode('tex_noise', { x: 80, y: 140 }, {
        inputs: { scale: 12, detail: 6, roughness: 0.72, distortion: 0.4 },
        params: { seed: 303 },
      });
      const ramp = createMaterialNode('op_color_ramp', { x: 320, y: 120 }, {
        params: {
          stops: [
            { position: 0, color: '#57534e' },
            { position: 0.6, color: '#78716c' },
            { position: 1, color: '#a8a29e' },
          ],
        },
      });
      const bump = createMaterialNode('shader_bump', { x: 320, y: 310 }, {
        inputs: { strength: 0.45, distance: 0.08 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 600, y: 140 }, {
        inputs: { metallic: 0.0, roughness: 0.9 },
      });
      const out = createMaterialNode('shader_material_output', { x: 880, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Concrete',
        nodes: [noise, ramp, bump, bsdf, out],
        connections: [
          connect(noise.id, 'fac', ramp.id, 'fac'),
          connect(ramp.id, 'color', bsdf.id, 'baseColor'),
          connect(noise.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_ceramic',
    name: 'Ceramic',
    category: 'Architectural',
    swatchHex: '#f8fafc',
    description: 'Glazed porcelain ceramic with crisp specular highlights.',
    buildGraph: (customId) => {
      const color = createMaterialNode('input_color', { x: 80, y: 140 }, {
        params: { color: '#f8fafc' },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 340, y: 140 }, {
        inputs: { baseColor: '#f8fafc', metallic: 0.0, roughness: 0.12, ior: 1.54 },
      });
      const out = createMaterialNode('shader_material_output', { x: 620, y: 160 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Ceramic',
        nodes: [color, bsdf, out],
        connections: [
          connect(color.id, 'color', bsdf.id, 'baseColor'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_fabric',
    name: 'Fabric',
    category: 'Organic',
    swatchHex: '#475569',
    description: 'Woven textile using checkerboard weave bump and matte roughness.',
    buildGraph: (customId) => {
      const checker = createMaterialNode('tex_checker', { x: 80, y: 160 }, {
        inputs: { color1: '#334155', color2: '#64748b', scale: 28 },
      });
      const bump = createMaterialNode('shader_bump', { x: 320, y: 290 }, {
        inputs: { strength: 0.35, distance: 0.04 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 580, y: 140 }, {
        inputs: { metallic: 0.0, roughness: 0.92 },
      });
      const out = createMaterialNode('shader_material_output', { x: 860, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Fabric',
        nodes: [checker, bump, bsdf, out],
        connections: [
          connect(checker.id, 'color', bsdf.id, 'baseColor'),
          connect(checker.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
  {
    id: 'preset_painted_metal',
    name: 'Painted Metal',
    category: 'Metal',
    swatchHex: '#ef4444',
    description: 'Industrial powder-coated / automotive painted metal with subtle orange-peel noise.',
    buildGraph: (customId) => {
      const noise = createMaterialNode('tex_noise', { x: 80, y: 240 }, {
        inputs: { scale: 22, detail: 3, roughness: 0.45 },
        params: { seed: 55 },
      });
      const bump = createMaterialNode('shader_bump', { x: 320, y: 240 }, {
        inputs: { strength: 0.08, distance: 0.02 },
      });
      const bsdf = createMaterialNode('shader_principled_bsdf', { x: 580, y: 140 }, {
        inputs: { baseColor: '#ef4444', metallic: 0.35, roughness: 0.22 },
      });
      const out = createMaterialNode('shader_material_output', { x: 860, y: 170 });
      return {
        id: customId || generateStableId('mat'),
        name: 'Painted Metal',
        nodes: [noise, bump, bsdf, out],
        connections: [
          connect(noise.id, 'fac', bump.id, 'height'),
          connect(bump.id, 'normal', bsdf.id, 'normal'),
          connect(bsdf.id, 'bsdf', out.id, 'surface'),
        ],
        groups: [],
        previewSettings: { shape: 'sphere', resolution: 256 },
        updatedAt: new Date().toISOString(),
      };
    },
  },
];
