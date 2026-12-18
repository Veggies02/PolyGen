export type LightType = 'directional' | 'point' | 'spot' | 'hemisphere' | 'ambient';

export interface LightConfig {
  id: string;
  name: string;
  type: LightType;
  enabled: boolean;
  color: string;
  groundColor?: string;
  intensity: number;
  position: [number, number, number];
  rotation: [number, number, number]; // Euler degrees
  castShadow: boolean;
  shadowBias: number;
  angleDeg?: number; // Spotlight cone angle
  penumbra?: number; // Spotlight penumbra
  distance?: number; // Point/Spot decay distance
  lightSize?: number; // Softness / radius hint
}

export type EnvironmentPresetId =
  | 'studio_soft'
  | 'warehouse'
  | 'outdoor_sky'
  | 'sunset_warm'
  | 'dark_rim'
  | 'custom_hdr';

export interface EnvironmentConfig {
  presetId: EnvironmentPresetId;
  intensity: number;
  rotationDeg: number;
  showBackground: boolean;
  customHdrName?: string | null;
  customHdrDataUrl?: string | null;
}

export type ShadowQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface ShadowAOConfig {
  enabled: boolean;
  quality: ShadowQuality;
  softShadows: boolean;
  contactShadows: boolean;
  contactShadowOpacity: number;
  aoEnabled: boolean;
  aoIntensity: number;
  aoRadius: number;
}

export type CameraViewPreset = 'free' | 'front' | 'rear' | 'top' | 'side' | 'isometric';

export interface CameraConfig {
  projection: 'perspective' | 'orthographic';
  fov: number;
  focalLengthMm: number;
  position: [number, number, number];
  target: [number, number, number];
  dofEnabled: boolean;
  focusDistance: number;
  aperture: number;
  turntableEnabled: boolean;
  turntableSpeed: number;
  activeView: CameraViewPreset;
}

export interface BackgroundGroundConfig {
  backgroundMode: 'solid' | 'gradient' | 'transparent';
  solidColor: string;
  gradientTop: string;
  gradientBottom: string;
  groundEnabled: boolean;
  groundMaterial: 'matte' | 'glossy' | 'reflective' | 'shadow_catcher';
  groundColor: string;
  groundRoughness: number;
  groundMetalness: number;
  groundShadows: boolean;
  gridVisible: boolean;
  floorReflections: boolean;
}

export type ToneMappingMode = 'aces' | 'neutral' | 'reinhard' | 'none';
export type AntialiasingMode = 'none' | 'fxaa' | 'smaa';

export interface PostProcessingConfig {
  enabled: boolean;
  toneMapping: ToneMappingMode;
  exposure: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  vignetteEnabled: boolean;
  vignetteDarkness: number;
  colorGradingEnabled: boolean;
  saturation: number;
  contrast: number;
  temperature: number; // -1 cool .. +1 warm
  antialiasing: AntialiasingMode;
}

export type RenderQualityPreset = 'draft' | 'standard' | 'high' | 'ultra';
export type AspectRatioPreset = '1:1' | '4:3' | '16:9' | 'custom';

export interface RenderOutputConfig {
  format: 'png' | 'jpeg';
  aspectRatio: AspectRatioPreset;
  width: number;
  height: number;
  transparent: boolean;
  qualityPreset: RenderQualityPreset;
  samples: number;
  filename: string;
}

export type RenderPresetId =
  | 'studio_product'
  | 'luxury_product'
  | 'outdoor'
  | 'cinematic'
  | 'technical_cad'
  | 'custom';

export interface SceneRenderConfig {
  activePresetId: RenderPresetId;
  lights: LightConfig[];
  environment: EnvironmentConfig;
  shadowsAO: ShadowAOConfig;
  camera: CameraConfig;
  backgroundGround: BackgroundGroundConfig;
  postProcessing: PostProcessingConfig;
  output: RenderOutputConfig;
}

export type RenderJobStatus =
  | 'idle'
  | 'preparing'
  | 'rendering'
  | 'compositing'
  | 'done'
  | 'cancelled'
  | 'error';

export interface RenderProgressState {
  status: RenderJobStatus;
  progress: number; // 0..100
  message: string;
  imageDataUrl?: string;
  error?: string;
  renderTimeMs?: number;
}
