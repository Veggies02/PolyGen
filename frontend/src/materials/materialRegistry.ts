import type { NodeCategory, NodeTypeDef, SocketType } from './materialTypes';

export const MATERIAL_NODE_DEFINITIONS: NodeTypeDef[] = [
  // ==================== INPUT NODES ====================
  {
    type: 'input_value',
    label: 'Constant Value',
    category: 'input',
    description: 'Outputs a constant scalar float value.',
    inputs: [],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      { key: 'value', label: 'Value', type: 'number', defaultValue: 0.5, min: -100, max: 100, step: 0.01 },
    ],
  },
  {
    type: 'input_color',
    label: 'Color',
    category: 'input',
    description: 'Outputs a constant RGB color.',
    inputs: [],
    outputs: [{ id: 'color', label: 'Color', type: 'color' }],
    params: [{ key: 'color', label: 'Color', type: 'color', defaultValue: '#9aa0a8' }],
  },
  {
    type: 'input_vector',
    label: 'Vector',
    category: 'input',
    description: 'Outputs a 3D XYZ vector.',
    inputs: [],
    outputs: [{ id: 'vector', label: 'Vector', type: 'vector' }],
    params: [
      { key: 'x', label: 'X', type: 'number', defaultValue: 0, min: -100, max: 100, step: 0.05 },
      { key: 'y', label: 'Y', type: 'number', defaultValue: 0, min: -100, max: 100, step: 0.05 },
      { key: 'z', label: 'Z', type: 'number', defaultValue: 0, min: -100, max: 100, step: 0.05 },
    ],
  },
  {
    type: 'input_tex_coord',
    label: 'Texture Coordinate',
    category: 'input',
    description: 'Provides UV, Generated, Object, and Normal texture coordinates.',
    inputs: [],
    outputs: [
      { id: 'uv', label: 'UV', type: 'vector' },
      { id: 'generated', label: 'Generated', type: 'vector' },
      { id: 'object', label: 'Object', type: 'vector' },
      { id: 'normal', label: 'Normal', type: 'vector' },
    ],
    params: [],
  },
  {
    type: 'input_uv',
    label: 'UV Coordinate',
    category: 'input',
    description: 'Outputs primary mesh UV coordinates.',
    inputs: [],
    outputs: [{ id: 'uv', label: 'UV', type: 'vector' }],
    params: [{ key: 'channel', label: 'UV Map', type: 'text', defaultValue: 'UVMap' }],
  },
  {
    type: 'input_geometry_pos',
    label: 'Geometry Position',
    category: 'input',
    description: 'Outputs world/local surface position and normal vectors.',
    inputs: [],
    outputs: [
      { id: 'position', label: 'Position', type: 'vector' },
      { id: 'normal', label: 'Normal', type: 'vector' },
    ],
    params: [],
  },
  {
    type: 'input_object_info',
    label: 'Object Information',
    category: 'input',
    description: 'Outputs object location, scale factor, and deterministic random seed.',
    inputs: [],
    outputs: [
      { id: 'location', label: 'Location', type: 'vector' },
      { id: 'random', label: 'Random', type: 'float' },
    ],
    params: [{ key: 'seed', label: 'Object Seed', type: 'number', defaultValue: 0.42, min: 0, max: 1, step: 0.01 }],
  },

  // ==================== TEXTURE NODES ====================
  {
    type: 'tex_image',
    label: 'Image Texture',
    category: 'texture',
    description: 'Samples an uploaded or embedded image texture.',
    inputs: [{ id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'color', label: 'Color', type: 'color' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
    ],
    params: [
      { key: 'imageDataUrl', label: 'Image Data URL', type: 'text', defaultValue: '' },
      { key: 'fallbackColor', label: 'Fallback Color', type: 'color', defaultValue: '#808080' },
    ],
  },
  {
    type: 'tex_checker',
    label: 'Checker Texture',
    category: 'texture',
    description: 'Procedural 2D checkerboard pattern.',
    inputs: [
      { id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'color1', label: 'Color 1', type: 'color', defaultValue: '#e2e8f0' },
      { id: 'color2', label: 'Color 2', type: 'color', defaultValue: '#1e293b' },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 6, min: 0.1, max: 64, step: 0.5 },
    ],
    outputs: [
      { id: 'color', label: 'Color', type: 'color' },
      { id: 'fac', label: 'Fac', type: 'float' },
    ],
    params: [],
  },
  {
    type: 'tex_noise',
    label: 'Noise Texture',
    category: 'texture',
    description: 'Seeded fractal Brownian motion (fBm) noise texture.',
    inputs: [
      { id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 5, min: 0.1, max: 64, step: 0.1 },
      { id: 'detail', label: 'Detail', type: 'float', defaultValue: 3, min: 1, max: 8, step: 1 },
      { id: 'roughness', label: 'Roughness', type: 'float', defaultValue: 0.5, min: 0, max: 1, step: 0.05 },
      { id: 'distortion', label: 'Distortion', type: 'float', defaultValue: 0, min: 0, max: 4, step: 0.05 },
    ],
    outputs: [
      { id: 'fac', label: 'Fac', type: 'float' },
      { id: 'color', label: 'Color', type: 'color' },
    ],
    params: [
      { key: 'seed', label: 'Seed', type: 'number', defaultValue: 42, min: 0, max: 9999, step: 1 },
    ],
  },
  {
    type: 'tex_voronoi',
    label: 'Voronoi Texture',
    category: 'texture',
    description: 'Procedural Worley/Voronoi cellular texture.',
    inputs: [
      { id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 6, min: 0.1, max: 64, step: 0.1 },
      { id: 'randomness', label: 'Randomness', type: 'float', defaultValue: 1.0, min: 0, max: 1, step: 0.05 },
    ],
    outputs: [
      { id: 'distance', label: 'Distance', type: 'float' },
      { id: 'color', label: 'Color', type: 'color' },
    ],
    params: [
      {
        key: 'feature',
        label: 'Feature',
        type: 'select',
        defaultValue: 'F1',
        options: [
          { value: 'F1', label: 'F1 (Closest)' },
          { value: 'F2', label: 'F2 (Second Closest)' },
          { value: 'EDGE', label: 'Distance to Edge' },
        ],
      },
      { key: 'seed', label: 'Seed', type: 'number', defaultValue: 17, min: 0, max: 9999, step: 1 },
    ],
  },
  {
    type: 'tex_gradient',
    label: 'Gradient Texture',
    category: 'texture',
    description: 'Smooth directional or radial procedural gradient.',
    inputs: [{ id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'color', label: 'Color', type: 'color' },
      { id: 'fac', label: 'Fac', type: 'float' },
    ],
    params: [
      {
        key: 'gradientType',
        label: 'Gradient Type',
        type: 'select',
        defaultValue: 'LINEAR',
        options: [
          { value: 'LINEAR', label: 'Linear' },
          { value: 'QUADRATIC', label: 'Quadratic' },
          { value: 'SPHERICAL', label: 'Spherical' },
          { value: 'RADIAL', label: 'Radial' },
          { value: 'DIAGONAL', label: 'Diagonal' },
        ],
      },
    ],
  },
  {
    type: 'tex_wave',
    label: 'Wave Texture',
    category: 'texture',
    description: 'Procedural bands or rings wave pattern with distortion.',
    inputs: [
      { id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 5, min: 0.1, max: 64, step: 0.1 },
      { id: 'distortion', label: 'Distortion', type: 'float', defaultValue: 1.5, min: 0, max: 10, step: 0.1 },
      { id: 'detail', label: 'Detail', type: 'float', defaultValue: 2, min: 1, max: 6, step: 1 },
    ],
    outputs: [
      { id: 'color', label: 'Color', type: 'color' },
      { id: 'fac', label: 'Fac', type: 'float' },
    ],
    params: [
      {
        key: 'waveType',
        label: 'Wave Type',
        type: 'select',
        defaultValue: 'BANDS',
        options: [
          { value: 'BANDS', label: 'Bands' },
          { value: 'RINGS', label: 'Rings' },
        ],
      },
      {
        key: 'profile',
        label: 'Profile',
        type: 'select',
        defaultValue: 'SIN',
        options: [
          { value: 'SIN', label: 'Sine' },
          { value: 'SAW', label: 'Sawtooth' },
          { value: 'TRI', label: 'Triangle' },
        ],
      },
      { key: 'seed', label: 'Seed', type: 'number', defaultValue: 9, min: 0, max: 9999, step: 1 },
    ],
  },

  // ==================== PROCEDURAL OPERATIONS ====================
  {
    type: 'op_math',
    label: 'Math',
    category: 'procedural',
    description: 'Performs scalar math operations on A and B.',
    inputs: [
      { id: 'a', label: 'Value A', type: 'float', defaultValue: 0.5, step: 0.01 },
      { id: 'b', label: 'Value B', type: 'float', defaultValue: 0.5, step: 0.01 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      {
        key: 'operation',
        label: 'Operation',
        type: 'select',
        defaultValue: 'ADD',
        options: [
          { value: 'ADD', label: 'Add' },
          { value: 'SUBTRACT', label: 'Subtract' },
          { value: 'MULTIPLY', label: 'Multiply' },
          { value: 'DIVIDE', label: 'Divide' },
          { value: 'POWER', label: 'Power' },
          { value: 'MIN', label: 'Minimum' },
          { value: 'MAX', label: 'Maximum' },
          { value: 'ABS', label: 'Absolute' },
          { value: 'SIN', label: 'Sine' },
          { value: 'COS', label: 'Cosine' },
        ],
      },
      { key: 'clamp', label: 'Clamp 0..1', type: 'boolean', defaultValue: false },
    ],
  },
  {
    type: 'op_color_mix',
    label: 'Color Mix',
    category: 'procedural',
    description: 'Blends two colors using Factor and blend mode.',
    inputs: [
      { id: 'fac', label: 'Fac', type: 'float', defaultValue: 0.5, min: 0, max: 1, step: 0.01 },
      { id: 'a', label: 'Color A', type: 'color', defaultValue: '#334155' },
      { id: 'b', label: 'Color B', type: 'color', defaultValue: '#cbd5e1' },
    ],
    outputs: [{ id: 'color', label: 'Color', type: 'color' }],
    params: [
      {
        key: 'blendType',
        label: 'Blend Mode',
        type: 'select',
        defaultValue: 'MIX',
        options: [
          { value: 'MIX', label: 'Mix' },
          { value: 'MULTIPLY', label: 'Multiply' },
          { value: 'ADD', label: 'Add' },
          { value: 'SCREEN', label: 'Screen' },
          { value: 'OVERLAY', label: 'Overlay' },
        ],
      },
    ],
  },
  {
    type: 'op_color_ramp',
    label: 'Color Ramp',
    category: 'procedural',
    description: 'Maps a scalar or texture factor through color stops.',
    inputs: [{ id: 'fac', label: 'Fac', type: 'float', defaultValue: 0.5, min: 0, max: 1, step: 0.01 }],
    outputs: [
      { id: 'color', label: 'Color', type: 'color' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
    ],
    params: [
      {
        key: 'stops',
        label: 'Color Stops',
        type: 'colorRamp',
        defaultValue: [
          { position: 0, color: '#0f172a' },
          { position: 1, color: '#e2e8f0' },
        ],
      },
    ],
  },
  {
    type: 'op_vector_math',
    label: 'Vector Math',
    category: 'procedural',
    description: 'Performs 3D vector arithmetic.',
    inputs: [
      { id: 'a', label: 'Vector A', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'b', label: 'Vector B', type: 'vector', defaultValue: [1, 1, 1] },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 1, step: 0.05 },
    ],
    outputs: [
      { id: 'vector', label: 'Vector', type: 'vector' },
      { id: 'value', label: 'Value', type: 'float' },
    ],
    params: [
      {
        key: 'operation',
        label: 'Operation',
        type: 'select',
        defaultValue: 'ADD',
        options: [
          { value: 'ADD', label: 'Add' },
          { value: 'SUBTRACT', label: 'Subtract' },
          { value: 'MULTIPLY', label: 'Multiply' },
          { value: 'SCALE', label: 'Scale' },
          { value: 'DOT', label: 'Dot Product' },
          { value: 'CROSS', label: 'Cross Product' },
          { value: 'NORMALIZE', label: 'Normalize' },
          { value: 'LENGTH', label: 'Length' },
        ],
      },
    ],
  },
  {
    type: 'op_mapping',
    label: 'Mapping',
    category: 'procedural',
    description: 'Transforms texture coordinates by location, rotation, and scale.',
    inputs: [
      { id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'location', label: 'Location', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'rotation', label: 'Rotation (deg)', type: 'vector', defaultValue: [0, 0, 0] },
      { id: 'scale', label: 'Scale', type: 'vector', defaultValue: [1, 1, 1] },
    ],
    outputs: [{ id: 'vector', label: 'Vector', type: 'vector' }],
    params: [],
  },
  {
    type: 'op_clamp',
    label: 'Clamp',
    category: 'procedural',
    description: 'Clamps a value between Min and Max.',
    inputs: [
      { id: 'value', label: 'Value', type: 'float', defaultValue: 0.5, step: 0.01 },
      { id: 'min', label: 'Min', type: 'float', defaultValue: 0, step: 0.01 },
      { id: 'max', label: 'Max', type: 'float', defaultValue: 1, step: 0.01 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'float' }],
    params: [],
  },
  {
    type: 'op_separate_xyz',
    label: 'Separate XYZ',
    category: 'procedural',
    description: 'Splits a 3D vector into X, Y, Z scalar components.',
    inputs: [{ id: 'vector', label: 'Vector', type: 'vector', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'x', label: 'X', type: 'float' },
      { id: 'y', label: 'Y', type: 'float' },
      { id: 'z', label: 'Z', type: 'float' },
    ],
    params: [],
  },
  {
    type: 'op_combine_xyz',
    label: 'Combine XYZ',
    category: 'procedural',
    description: 'Combines X, Y, Z scalar components into a 3D vector.',
    inputs: [
      { id: 'x', label: 'X', type: 'float', defaultValue: 0, step: 0.05 },
      { id: 'y', label: 'Y', type: 'float', defaultValue: 0, step: 0.05 },
      { id: 'z', label: 'Z', type: 'float', defaultValue: 0, step: 0.05 },
    ],
    outputs: [{ id: 'vector', label: 'Vector', type: 'vector' }],
    params: [],
  },

  // ==================== SHADER / MATERIAL NODES ====================
  {
    type: 'shader_principled_bsdf',
    label: 'Principled BSDF',
    category: 'shader',
    description: 'Physically-based metallic-roughness shader compatible with Three.js & glTF.',
    inputs: [
      { id: 'baseColor', label: 'Base Color', type: 'color', defaultValue: '#9aa0a8' },
      { id: 'metallic', label: 'Metallic', type: 'float', defaultValue: 0.0, min: 0, max: 1, step: 0.01 },
      { id: 'roughness', label: 'Roughness', type: 'float', defaultValue: 0.5, min: 0, max: 1, step: 0.01 },
      { id: 'ior', label: 'IOR', type: 'float', defaultValue: 1.45, min: 1.0, max: 2.5, step: 0.01 },
      { id: 'alpha', label: 'Alpha', type: 'float', defaultValue: 1.0, min: 0, max: 1, step: 0.01 },
      { id: 'ao', label: 'Ambient Occlusion', type: 'float', defaultValue: 1.0, min: 0, max: 1, step: 0.01 },
      { id: 'normal', label: 'Normal', type: 'vector', defaultValue: [0, 0, 1] },
      { id: 'emission', label: 'Emission Color', type: 'color', defaultValue: '#000000' },
      { id: 'emissionStrength', label: 'Emission Strength', type: 'float', defaultValue: 0.0, min: 0, max: 10, step: 0.1 },
    ],
    outputs: [{ id: 'bsdf', label: 'BSDF', type: 'shader' }],
    params: [
      {
        key: 'alphaMode',
        label: 'Alpha Mode',
        type: 'select',
        defaultValue: 'OPAQUE',
        options: [
          { value: 'OPAQUE', label: 'Opaque' },
          { value: 'MASK', label: 'Alpha Clip (Mask)' },
          { value: 'BLEND', label: 'Alpha Blend' },
        ],
      },
      { key: 'alphaCutoff', label: 'Alpha Cutoff', type: 'number', defaultValue: 0.5, min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'shader_diffuse_bsdf',
    label: 'Diffuse BSDF',
    category: 'shader',
    description: 'Matte Lambertian-style diffuse shader (metallic = 0).',
    inputs: [
      { id: 'color', label: 'Color', type: 'color', defaultValue: '#9aa0a8' },
      { id: 'roughness', label: 'Roughness', type: 'float', defaultValue: 0.85, min: 0, max: 1, step: 0.01 },
      { id: 'normal', label: 'Normal', type: 'vector', defaultValue: [0, 0, 1] },
    ],
    outputs: [{ id: 'bsdf', label: 'BSDF', type: 'shader' }],
    params: [],
  },
  {
    type: 'shader_emission',
    label: 'Emission',
    category: 'shader',
    description: 'Emissive light-emitting shader.',
    inputs: [
      { id: 'color', label: 'Color', type: 'color', defaultValue: '#38bdf8' },
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 1.5, min: 0, max: 10, step: 0.1 },
    ],
    outputs: [{ id: 'emission', label: 'Emission', type: 'shader' }],
    params: [],
  },
  {
    type: 'shader_normal_map',
    label: 'Normal Map',
    category: 'shader',
    description: 'Converts a tangent-space color map into perturbed surface normals.',
    inputs: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 1.0, min: 0, max: 3, step: 0.05 },
      { id: 'color', label: 'Color', type: 'color', defaultValue: '#8080ff' },
    ],
    outputs: [{ id: 'normal', label: 'Normal', type: 'vector' }],
    params: [],
  },
  {
    type: 'shader_bump',
    label: 'Bump',
    category: 'shader',
    description: 'Derives a tangent-space normal map from a scalar height texture.',
    inputs: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 0.4, min: 0, max: 2, step: 0.05 },
      { id: 'distance', label: 'Distance', type: 'float', defaultValue: 0.1, min: 0, max: 1, step: 0.01 },
      { id: 'height', label: 'Height', type: 'float', defaultValue: 0.5, min: 0, max: 1, step: 0.01 },
    ],
    outputs: [{ id: 'normal', label: 'Normal', type: 'vector' }],
    params: [{ key: 'invert', label: 'Invert', type: 'boolean', defaultValue: false }],
  },
  {
    type: 'shader_material_output',
    label: 'Material Output',
    category: 'shader',
    description: 'Final material sink connected to the Three.js PBR renderer.',
    inputs: [
      { id: 'surface', label: 'Surface', type: 'shader' },
      { id: 'displacement', label: 'Displacement', type: 'float', defaultValue: 0.0, min: 0, max: 1, step: 0.01 },
    ],
    outputs: [],
    params: [],
  },
];

export const NODE_DEF_BY_TYPE: Record<string, NodeTypeDef> = Object.fromEntries(
  MATERIAL_NODE_DEFINITIONS.map((def) => [def.type, def])
);

export function getNodeDef(type: string): NodeTypeDef | undefined {
  return NODE_DEF_BY_TYPE[type];
}

export function getNodeSocketColor(type: SocketType): string {
  switch (type) {
    case 'float':
      return '#94a3b8';
    case 'color':
      return '#facc15';
    case 'vector':
      return '#818cf8';
    case 'shader':
      return '#34d399';
    case 'string':
      return '#f472b6';
    default:
      return '#94a3b8';
  }
}

export function getCategoryLabel(cat: NodeCategory): string {
  switch (cat) {
    case 'input':
      return 'Input';
    case 'texture':
      return 'Texture';
    case 'procedural':
      return 'Procedural';
    case 'shader':
      return 'Shader';
  }
}
