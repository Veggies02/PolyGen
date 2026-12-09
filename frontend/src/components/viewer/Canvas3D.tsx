import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FilmPass } from 'three/examples/jsm/postprocessing/FilmPass.js';
import { RenderPixelatedPass } from 'three/examples/jsm/postprocessing/RenderPixelatedPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { 
  Loader2, 
  AlertCircle, 
  Play, 
  Pause, 
  RotateCcw, 
  Grid, 
  Box, 
  Sliders, 
  MousePointer, 
  Move, 
  RotateCw, 
  Scale, 
  Ruler, 
  ChevronDown, 
  Minimize2, 
  Maximize2,
  Plus,
  Camera,
  Archive,
  UploadCloud,
  Video,
  Layers,
  Scissors,
  MapPin,
  Crosshair,
  Trash2,
  Sun,
  LayoutGrid,
  Bookmark,
  Sparkles,
  Activity,
  Keyboard
} from 'lucide-react';
import { api } from '../../api/client';
import type { ViewerOptions, TransformData, ModelAnnotation, MeasurementData, CameraBookmark, EnvironmentPreset, SubmeshNode, LiveGeometryStats, SnapshotCaptureOptions } from '../../types';
import { ViewportHudOverlays, type WebGLPerfMetrics } from './ViewportHudOverlays';

function createProceduralMatcapTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(96, 80, 8, 128, 128, 128);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.2, '#94a3b8');
    grad.addColorStop(0.55, '#475569');
    grad.addColorStop(0.85, '#0f172a');
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

const patternCache = new Map<string, THREE.CanvasTexture>();

function getProceduralPatternTexture(pattern: string): THREE.CanvasTexture | null {
  if (!pattern || pattern === 'none') return null;
  if (patternCache.has(pattern)) return patternCache.get(pattern)!;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (pattern === 'checker') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillRect(64, 64, 64, 64);
  } else if (pattern === 'hex-armor') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    const r = 18;
    const a = (2 * Math.PI) / 6;
    for (let x = -20; x < 150; x += 32) {
      for (let y = -20; y < 150; y += 28) {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          ctx.lineTo(x + r * Math.cos(a * i), y + r * Math.sin(a * i));
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (pattern === 'carbon-weave') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#27272a';
    for (let x = 0; x < 128; x += 16) {
      for (let y = 0; y < 128; y += 16) {
        if ((x / 16 + y / 16) % 2 === 0) {
          ctx.fillRect(x, y, 16, 16);
        }
      }
    }
  } else if (pattern === 'tech-circuit') {
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, 20); ctx.lineTo(50, 20); ctx.lineTo(70, 40); ctx.lineTo(120, 40);
    ctx.moveTo(20, 100); ctx.lineTo(60, 100); ctx.lineTo(80, 80); ctx.lineTo(120, 80);
    ctx.stroke();
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.arc(10, 20, 3, 0, Math.PI * 2);
    ctx.arc(120, 40, 3, 0, Math.PI * 2);
    ctx.arc(20, 100, 3, 0, Math.PI * 2);
    ctx.arc(120, 80, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  patternCache.set(pattern, tex);
  return tex;
}

const backdropCache = new Map<string, THREE.CanvasTexture>();

function getProceduralBackdropTexture(type?: string): THREE.CanvasTexture | null {
  if (!type || type === 'void') return null;
  if (backdropCache.has(type)) return backdropCache.get(type)!;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(256, 256, 15, 256, 256, 360);
  if (type === 'studio-vignette') {
    grad.addColorStop(0, '#2d3748');
    grad.addColorStop(1, '#0b0f17');
  } else if (type === 'cyber-grid') {
    grad.addColorStop(0, '#0e2433');
    grad.addColorStop(1, '#020617');
  } else if (type === 'warm-sunset') {
    grad.addColorStop(0, '#381e14');
    grad.addColorStop(1, '#0c0a09');
  } else if (type === 'blueprint') {
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(1, '#020617');
  } else {
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(1, '#0c0e14');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (type === 'cyber-grid' || type === 'blueprint') {
    ctx.strokeStyle = type === 'cyber-grid' ? 'rgba(6, 182, 212, 0.18)' : 'rgba(56, 189, 248, 0.15)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i); ctx.lineTo(512, i);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  backdropCache.set(type, tex);
  return tex;
}

function getToneMappingConstant(tm?: string): THREE.ToneMapping {
  switch (tm) {
    case 'agx': return THREE.AgXToneMapping;
    case 'cineon': return THREE.CineonToneMapping;
    case 'neutral': return THREE.NeutralToneMapping;
    case 'reinhard': return THREE.ReinhardToneMapping;
    case 'linear': return THREE.LinearToneMapping;
    case 'aces':
    default:
      return THREE.ACESFilmicToneMapping;
  }
}

interface Canvas3DProps {
  modelUrl?: string | null;
  assetTitle?: string;
  assetId?: string;
  options: ViewerOptions;
  onOptionsChange?: (options: ViewerOptions) => void;
  onStatsCalculated?: (stats: LiveGeometryStats) => void;
  onTransformChange?: (transform: TransformData) => void;
  explodeFactor?: number;
  onExplodeChange?: (factor: number) => void;
  annotations?: ModelAnnotation[];
  onAnnotationsChange?: (annotations: ModelAnnotation[]) => void;
  measurementData?: MeasurementData | null;
  onMeasurementChange?: (measurement: MeasurementData | null) => void;
  onFocusAnnotationRef?: React.MutableRefObject<((ann: ModelAnnotation) => void) | null>;
  captureSnapshotRef?: React.MutableRefObject<((options: SnapshotCaptureOptions) => string) | null>;
  className?: string;
  isZenMode?: boolean;
  onToggleZenMode?: () => void;
}

const envTextureCache = new Map<string, THREE.CanvasTexture>();

function createEquirectangularCanvas(preset: EnvironmentPreset): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const w = canvas.width;
  const h = canvas.height;

  if (preset === 'studio-softbox') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#1e293b');
    bgGrad.addColorStop(0.5, '#0f172a');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 40;
    ctx.fillRect(w * 0.35, h * 0.08, w * 0.3, h * 0.22);

    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 30;
    ctx.fillRect(w * 0.05, h * 0.35, w * 0.12, h * 0.35);

    ctx.fillStyle = '#bae6fd';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 30;
    ctx.fillRect(w * 0.83, h * 0.35, w * 0.12, h * 0.35);
  } else if (preset === 'cyber-neon') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.6, '#180728');
    bgGrad.addColorStop(1, '#030008');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#06b6d4';
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 45;
    ctx.fillRect(w * 0.1, h * 0.2, w * 0.35, h * 0.2);

    ctx.fillStyle = '#ec4899';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 45;
    ctx.fillRect(w * 0.55, h * 0.25, w * 0.35, h * 0.2);
  } else if (preset === 'sunset-radiance') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0369a1');
    bgGrad.addColorStop(0.35, '#ea580c');
    bgGrad.addColorStop(0.55, '#f59e0b');
    bgGrad.addColorStop(0.7, '#451a03');
    bgGrad.addColorStop(1, '#1c1917');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.48, 40, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 60;
    ctx.fill();
  } else if (preset === 'industrial-loft') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#334155');
    bgGrad.addColorStop(0.45, '#1e293b');
    bgGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(w * (0.2 + i * 0.2), h * 0.18, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#fed7aa';
      ctx.shadowColor = '#f97316';
      ctx.shadowBlur = 35;
      ctx.fill();
    }
  } else if (preset === 'deep-cosmos') {
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(w * 0.4, h * 0.4, 20, w * 0.4, h * 0.4, 180);
    grad.addColorStop(0, '#818cf8');
    grad.addColorStop(0.4, '#4338ca');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 60; i++) {
      const sx = (Math.sin(i * 99) * 0.5 + 0.5) * w;
      const sy = (Math.cos(i * 33) * 0.5 + 0.5) * h;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#e2e8f0');
    bgGrad.addColorStop(0.5, '#cbd5e1');
    bgGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 50;
    ctx.fillRect(w * 0.3, h * 0.05, w * 0.4, h * 0.25);
  }

  return canvas;
}

function getProceduralEnvironmentTexture(preset: EnvironmentPreset): THREE.CanvasTexture {
  if (envTextureCache.has(preset)) {
    return envTextureCache.get(preset)!;
  }
  const canvas = createEquirectangularCanvas(preset);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  envTextureCache.set(preset, texture);
  return texture;
}

function createGroundShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
    grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.6)');
    grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.2)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

const defaultBookmarks: CameraBookmark[] = [
  {
    id: 'bm-iso',
    name: 'Hero Isometric',
    position: [3.5, 2.8, 4.5],
    target: [0, 0.8, 0],
    projection: 'perspective',
  },
  {
    id: 'bm-top',
    name: 'Plan / Top View',
    position: [0.001, 5.0, 0.001],
    target: [0, 0.8, 0],
    projection: 'orthographic',
  },
  {
    id: 'bm-front',
    name: 'Front Elevation',
    position: [0, 0.8, 5.0],
    target: [0, 0.8, 0],
    projection: 'orthographic',
  },
];

export const Canvas3D: React.FC<Canvas3DProps> = ({
  modelUrl,
  assetTitle,
  assetId,
  options,
  onOptionsChange,
  onStatsCalculated,
  onTransformChange,
  explodeFactor = 0,
  onExplodeChange,
  annotations,
  onAnnotationsChange,
  measurementData,
  onMeasurementChange,
  onFocusAnnotationRef,
  captureSnapshotRef,
  className = '',
  isZenMode = false,
  onToggleZenMode,
}) => {
  const [showBookmarksPanel, setShowBookmarksPanel] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState('');
  const cameraAnimationRef = useRef<number | null>(null);
  const currentBookmarks = options.cameraBookmarks && options.cameraBookmarks.length > 0 ? options.cameraBookmarks : defaultBookmarks;

  const containerRef = useRef<HTMLDivElement>(null);
  const gizmoCanvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const perspCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const activeCameraRef = useRef<THREE.Camera | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.8));
  const planeHelperRef = useRef<THREE.PlaneHelper | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const transformHelperRef = useRef<THREE.Object3D | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const primitivesGroupRef = useRef<THREE.Group | null>(null);
  const measurementGroupRef = useRef<THREE.Group | null>(null);
  const annotationsGroupRef = useRef<THREE.Group | null>(null);
  const wireframeOverlayGroupRef = useRef<THREE.Group | null>(null);
  const matcapTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const lightsGroupRef = useRef<THREE.Group | null>(null);
  const boxHelperRef = useRef<THREE.BoxHelper | null>(null);
  const pmremGeneratorRef = useRef<THREE.PMREMGenerator | null>(null);
  const currentEnvMapRef = useRef<THREE.Texture | null>(null);
  const groundShadowMeshRef = useRef<THREE.Mesh | null>(null);
  const dimensionsGroupRef = useRef<THREE.Group | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const renderPassRef = useRef<RenderPass | null>(null);
  const pixelPassRef = useRef<RenderPixelatedPass | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const filmPassRef = useRef<FilmPass | null>(null);
  const vignettePassRef = useRef<ShaderPass | null>(null);

  const [dimensionInfo, setDimensionInfo] = useState<{
    size: { x: number; y: number; z: number };
    center: { x: number; y: number; z: number };
  } | null>(null);

  const onTransformChangeRef = useRef(onTransformChange);
  onTransformChangeRef.current = onTransformChange;

  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showProfiler, setShowProfiler] = useState<boolean>(false);
  const showProfilerRef = useRef<boolean>(false);
  showProfilerRef.current = showProfiler;
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [perfStats, setPerfStats] = useState<WebGLPerfMetrics>({
    fps: 60,
    frameTimeMs: 16.7,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    fpsHistory: [60, 60, 60],
  });
  const perfFramesRef = useRef<number>(0);
  const perfLastSampleRef = useRef<number>(performance.now());
  const fpsHistoryRef = useRef<number[]>([60, 60, 60]);

  // Studio tabs and tools
  const [activeTab, setActiveTab] = useState<'modeling' | 'uv' | 'texturing'>('modeling');
  const [activeTool, setActiveTool] = useState<'select' | 'move' | 'rotate' | 'scale' | 'transform' | 'measure' | 'explode' | 'section' | 'annotate'>('select');
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;

  const [objectMode, setObjectMode] = useState<'Object Mode' | 'Edit Mode' | 'Sculpt Mode'>('Object Mode');
  const [coordSystem, setCoordSystem] = useState<'Global' | 'Local'>('Global');
  const [showAddMenu, setShowAddMenu] = useState<boolean>(false);
  const [showModeMenu, setShowModeMenu] = useState<boolean>(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState<boolean>(false);
  const [localExplode, setLocalExplode] = useState<number>(0);
  const effectiveExplode = explodeFactor !== undefined ? explodeFactor : localExplode;

  // Annotations & Precision Caliper State
  const [localAnnotations, setLocalAnnotations] = useState<ModelAnnotation[]>([]);
  const effectiveAnnotations = annotations !== undefined ? annotations : localAnnotations;
  const effectiveAnnotationsRef = useRef(effectiveAnnotations);
  effectiveAnnotationsRef.current = effectiveAnnotations;

  const [localMeasurement, setLocalMeasurement] = useState<MeasurementData | null>(null);
  const effectiveMeasurement = measurementData !== undefined ? measurementData : localMeasurement;

  const [measurePointA, setMeasurePointA] = useState<THREE.Vector3 | null>(null);
  const [measurePointB, setMeasurePointB] = useState<THREE.Vector3 | null>(null);
  const measurePointARef = useRef<THREE.Vector3 | null>(null);
  const measurePointBRef = useRef<THREE.Vector3 | null>(null);

  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [projectedAnnotations, setProjectedAnnotations] = useState<
    Array<{ id: string; x: number; y: number; title: string; index: number; visible: boolean }>
  >([]);
  
  // Animation / Turntable timeline & Motion Engine
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentFrame, setCurrentFrame] = useState<number>(1);
  const [showDimensions, setShowDimensions] = useState<boolean>(false);
  const [liveBounds, setLiveBounds] = useState<{ x: number; y: number; z: number }>({ x: 1, y: 1, z: 1 });

  // Skeletal Animation Mixer & Procedural Motion State
  const clockRef = useRef<THREE.Clock>(new THREE.Clock());
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsRef = useRef<THREE.AnimationClip[]>([]);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);
  const baseModelPosYRef = useRef<number>(0);
  const baseModelScaleRef = useRef<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const frameAccumulatorRef = useRef<number>(0);

  const [availableClips, setAvailableClips] = useState<string[]>([]);
  const [selectedClipIndex, setSelectedClipIndex] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(options.playbackSpeed || 1.0);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;

  // Quad CAD Multi-View Viewports State & Fixed Orthographic Cameras
  const [isQuadView, setIsQuadView] = useState<boolean>(false);
  const isQuadViewRef = useRef<boolean>(false);
  isQuadViewRef.current = isQuadView;

  const topCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const frontCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const rightCameraRef = useRef<THREE.OrthographicCamera | null>(null);

  // Sync external measurementData reset
  useEffect(() => {
    if (measurementData === null) {
      setMeasurePointA(null);
      setMeasurePointB(null);
      measurePointARef.current = null;
      measurePointBRef.current = null;
      setLocalMeasurement(null);
    }
  }, [measurementData]);

  // Local File Import & Video Recording State
  const [importedModelUrl, setImportedModelUrl] = useState<string | null>(null);
  const [importedName, setImportedName] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordProgress, setRecordProgress] = useState<number>(0);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize Three.js Scene
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    const initBackdrop = getProceduralBackdropTexture(options.studioBackdrop);
    scene.background = initBackdrop || new THREE.Color(options.backgroundColor || '#0c0e14');
    sceneRef.current = scene;

    const perspCamera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    perspCamera.position.set(3.5, 2.8, 4.5);
    cameraRef.current = perspCamera;
    perspCameraRef.current = perspCamera;

    const aspect = width / height;
    const frustumSize = 4.5;
    const orthoCamera = new THREE.OrthographicCamera(
      (-frustumSize * aspect) / 2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      -frustumSize / 2,
      0.1,
      1000
    );
    orthoCamera.position.set(3.5, 2.8, 4.5);
    orthoCameraRef.current = orthoCamera;

    const initialCamera = options.cameraProjection === 'orthographic' ? orthoCamera : perspCamera;
    activeCameraRef.current = initialCamera;

    // 3 Fixed Orthographic Cameras for Quad View CAD
    const topCam = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 100);
    topCam.position.set(0, 10, 0);
    topCam.up.set(0, 0, -1);
    topCam.lookAt(0, 0, 0);
    topCameraRef.current = topCam;

    const frontCam = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 100);
    frontCam.position.set(0, 0, 10);
    frontCam.lookAt(0, 0, 0);
    frontCameraRef.current = frontCam;

    const rightCam = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 100);
    rightCam.position.set(10, 0, 0);
    rightCam.lookAt(0, 0, 0);
    rightCameraRef.current = rightCam;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = getToneMappingConstant(options.toneMapping);
    renderer.toneMappingExposure = options.exposure || 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Real-Time WebGL Post-Processing EffectComposer Pipeline
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(width, height);

    const renderPass = new RenderPass(scene, initialCamera);
    const pixelPass = new RenderPixelatedPass(6, scene, initialCamera, {
      normalEdgeStrength: 0.3,
      depthEdgeStrength: 0.4,
    });
    pixelPass.enabled = false;

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.75,
      0.45,
      0.7
    );
    bloomPass.enabled = false;

    const filmPass = new FilmPass(0.35, false);
    filmPass.enabled = false;

    const vignettePass = new ShaderPass(VignetteShader);
    vignettePass.enabled = false;
    vignettePass.uniforms['offset'].value = 1.05;
    vignettePass.uniforms['darkness'].value = 1.3;

    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(pixelPass);
    composer.addPass(bloomPass);
    composer.addPass(filmPass);
    composer.addPass(vignettePass);
    composer.addPass(outputPass);

    composerRef.current = composer;
    renderPassRef.current = renderPass;
    pixelPassRef.current = pixelPass;
    bloomPassRef.current = bloomPass;
    filmPassRef.current = filmPass;
    vignettePassRef.current = vignettePass;

    const controls = new OrbitControls(initialCamera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 + 0.08;
    controls.minDistance = 0.5;
    controls.maxDistance = 30;
    controlsRef.current = controls;

    // Dual-Tier Ground Grid
    const grid = new THREE.GridHelper(16, 32, 0x00f0ff, 0x1f2638);
    grid.position.y = 0;
    scene.add(grid);
    gridHelperRef.current = grid;

    // CAD Cross-Section Plane Helper
    const planeHelper = new THREE.PlaneHelper(clipPlaneRef.current, 5, 0x06b6d4);
    planeHelper.visible = Boolean(options.clipping?.enabled && options.clipping?.showPlane);
    scene.add(planeHelper);
    planeHelperRef.current = planeHelper;

    // Lights
    const lightsGroup = new THREE.Group();
    scene.add(lightsGroup);
    lightsGroupRef.current = lightsGroup;

    // Model Group
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    // Primitives Group (for Add menu shapes)
    const primitivesGroup = new THREE.Group();
    scene.add(primitivesGroup);
    primitivesGroupRef.current = primitivesGroup;

    // Measurement Group (for 3D Caliper lines & locator spheres)
    const measurementGroup = new THREE.Group();
    scene.add(measurementGroup);
    measurementGroupRef.current = measurementGroup;

    // Annotations Group (for surface hotspot pins)
    const annotationsGroup = new THREE.Group();
    scene.add(annotationsGroup);
    annotationsGroupRef.current = annotationsGroup;

    // Wireframe Overlay Group (for superimposed topological wireframe cage)
    const wireframeOverlayGroup = new THREE.Group();
    scene.add(wireframeOverlayGroup);
    wireframeOverlayGroupRef.current = wireframeOverlayGroup;

    // Dimensions Group (for 3D Bounding Calipers & Centroid)
    const dimensionsGroup = new THREE.Group();
    scene.add(dimensionsGroup);
    dimensionsGroupRef.current = dimensionsGroup;

    // Pointer Raycasting for Measure & Annotation clicks
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = Date.now();
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const duration = Date.now() - downTime;
      if (dist > 5 || duration > 600) return;
      handleRaycastClick(e);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Transform Controls for Interactive Viewport Manipulation
    const transformControls = new TransformControls(initialCamera, renderer.domElement);
    transformControls.size = 0.75;
    const transformHelper = transformControls.getHelper();
    scene.add(transformHelper);
    transformControlsRef.current = transformControls;
    transformHelperRef.current = transformHelper;

    transformControls.addEventListener('dragging-changed', (event: any) => {
      if (controlsRef.current) {
        controlsRef.current.enabled = !event.value;
      }
    });

    transformControls.addEventListener('change', () => {
      if (boxHelperRef.current) {
        boxHelperRef.current.update();
      }
      if (modelGroupRef.current) {
        const p = modelGroupRef.current.position;
        const r = modelGroupRef.current.rotation;
        const s = modelGroupRef.current.scale;
        onTransformChangeRef.current?.({
          position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
          rotation: [
            Number(THREE.MathUtils.radToDeg(r.x).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(r.y).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(r.z).toFixed(1)),
          ],
          scale: [Number(s.x.toFixed(2)), Number(s.y.toFixed(2)), Number(s.z.toFixed(2))],
        });
      }
    });

    // Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0 && rendererRef.current) {
          if (perspCameraRef.current) {
            perspCameraRef.current.aspect = w / h;
            perspCameraRef.current.updateProjectionMatrix();
          }
          if (orthoCameraRef.current) {
            const asp = w / h;
            const fSize = 4.5;
            orthoCameraRef.current.left = (-fSize * asp) / 2;
            orthoCameraRef.current.right = (fSize * asp) / 2;
            orthoCameraRef.current.top = fSize / 2;
            orthoCameraRef.current.bottom = -fSize / 2;
            orthoCameraRef.current.updateProjectionMatrix();
          }
          rendererRef.current.setSize(w, h);
          if (composerRef.current) {
            composerRef.current.setSize(w, h);
          }
        }
      }
    });
    resizeObserver.observe(container);

    let animationId: number;
    const animate = () => {
      animationId = requestAnimationFrame(animate);

      const delta = clockRef.current.getDelta();
      const elapsed = clockRef.current.getElapsedTime();

      // Skeletal Animation Mixer & Procedural Presentation Engine
      if (isPlayingRef.current) {
        const speed = playbackSpeedRef.current;
        if (mixerRef.current && clipsRef.current.length > 0) {
          mixerRef.current.update(delta * speed);
        } else if (modelGroupRef.current) {
          const mode = optionsRef.current.motionMode || 'hover-float';
          if (mode === 'hover-float') {
            modelGroupRef.current.position.y = baseModelPosYRef.current + Math.sin(elapsed * 2.2 * speed) * 0.08;
            modelGroupRef.current.rotation.z = Math.sin(elapsed * 1.5 * speed) * 0.03;
          } else if (mode === 'turntable-spin') {
            modelGroupRef.current.rotation.y += delta * 1.2 * speed;
          } else if (mode === 'cinematic-pulse') {
            const pulse = 1.0 + Math.sin(elapsed * 2.5 * speed) * 0.035;
            modelGroupRef.current.scale.set(
              baseModelScaleRef.current.x * pulse,
              baseModelScaleRef.current.y * pulse,
              baseModelScaleRef.current.z * pulse
            );
            modelGroupRef.current.rotation.y += delta * 0.5 * speed;
          }
        }

        frameAccumulatorRef.current += delta * 24 * speed;
        if (frameAccumulatorRef.current >= 1) {
          const step = Math.floor(frameAccumulatorRef.current);
          frameAccumulatorRef.current -= step;
          setCurrentFrame((prev) => ((prev + step - 1) % 250) + 1);
        }
      }

      if (controlsRef.current) {
        controlsRef.current.update();
      }
      if (wireframeOverlayGroupRef.current && modelGroupRef.current) {
        wireframeOverlayGroupRef.current.position.copy(modelGroupRef.current.position);
        wireframeOverlayGroupRef.current.quaternion.copy(modelGroupRef.current.quaternion);
        wireframeOverlayGroupRef.current.scale.copy(modelGroupRef.current.scale);
      }
      const cam = activeCameraRef.current || cameraRef.current;
      if (
        isQuadViewRef.current &&
        containerRef.current &&
        rendererRef.current &&
        sceneRef.current &&
        topCameraRef.current &&
        frontCameraRef.current &&
        rightCameraRef.current &&
        cam
      ) {
        const cw = containerRef.current.clientWidth;
        const ch = containerRef.current.clientHeight;
        const halfW = Math.floor(cw / 2);
        const halfH = Math.floor(ch / 2);

        rendererRef.current.setScissorTest(true);

        // 1. Top-Left: Top View (Orthographic X/Z)
        rendererRef.current.setViewport(0, halfH, halfW, halfH);
        rendererRef.current.setScissor(0, halfH, halfW, halfH);
        rendererRef.current.render(sceneRef.current, topCameraRef.current);

        // 2. Top-Right: 3D Perspective (Orbit)
        rendererRef.current.setViewport(halfW, halfH, halfW, halfH);
        rendererRef.current.setScissor(halfW, halfH, halfW, halfH);
        rendererRef.current.render(sceneRef.current, cam);

        // 3. Bottom-Left: Front View (Orthographic X/Y)
        rendererRef.current.setViewport(0, 0, halfW, halfH);
        rendererRef.current.setScissor(0, 0, halfW, halfH);
        rendererRef.current.render(sceneRef.current, frontCameraRef.current);

        // 4. Bottom-Right: Right View (Orthographic Y/Z)
        rendererRef.current.setViewport(halfW, 0, halfW, halfH);
        rendererRef.current.setScissor(halfW, 0, halfW, halfH);
        rendererRef.current.render(sceneRef.current, rightCameraRef.current);

        rendererRef.current.setScissorTest(false);
      } else if (rendererRef.current && sceneRef.current && cam) {
        rendererRef.current.setViewport(
          0,
          0,
          containerRef.current?.clientWidth || 800,
          containerRef.current?.clientHeight || 600
        );
        const pp = optionsRef.current.postProcessing;
        if (pp?.enabled && composerRef.current && renderPassRef.current && pixelPassRef.current) {
          renderPassRef.current.camera = cam;
          pixelPassRef.current.camera = cam;
          composerRef.current.render();
        } else {
          rendererRef.current.render(sceneRef.current, cam);
        }
      }
      drawOrientationGizmo();

      // Throttled 500ms WebGL GPU Performance Sampling (active only when profiler HUD is open)
      if (showProfilerRef.current && rendererRef.current) {
        perfFramesRef.current += 1;
        const now = performance.now();
        const elapsedMs = now - perfLastSampleRef.current;
        if (elapsedMs >= 500) {
          const fps = Math.max(1, Math.round((perfFramesRef.current * 1000) / elapsedMs));
          const frameTimeMs = elapsedMs / Math.max(1, perfFramesRef.current);
          const info = rendererRef.current.info;
          const nextHistory = [...fpsHistoryRef.current.slice(-23), fps];
          fpsHistoryRef.current = nextHistory;
          setPerfStats({
            fps,
            frameTimeMs,
            drawCalls: info.render.calls,
            triangles: info.render.triangles,
            geometries: info.memory.geometries,
            textures: info.memory.textures,
            programs: info.programs?.length || 0,
            fpsHistory: nextHistory,
          });
          perfFramesRef.current = 0;
          perfLastSampleRef.current = now;
        }
      }

      // Screen space projections for 3D annotations
      if (containerRef.current && effectiveAnnotationsRef.current.length > 0 && cam) {
        const cw = containerRef.current.clientWidth;
        const ch = containerRef.current.clientHeight;
        const projected = effectiveAnnotationsRef.current.map((ann, idx) => {
          const v = new THREE.Vector3(...ann.point).project(cam);
          return {
            id: ann.id,
            x: ((v.x + 1) * cw) / 2,
            y: ((-v.y + 1) * ch) / 2,
            title: ann.title,
            index: idx + 1,
            visible: v.z < 1,
          };
        });
        setProjectedAnnotations(projected);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transformControls.dispose();
      scene.remove(transformHelper);
      scene.remove(planeHelper);
      scene.remove(wireframeOverlayGroup);
      scene.remove(dimensionsGroup);
      if (groundShadowMeshRef.current) scene.remove(groundShadowMeshRef.current);
      pmremGeneratorRef.current?.dispose();
      currentEnvMapRef.current?.dispose();
      composerRef.current?.dispose();
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Draw 3D Orientation Gizmo (X/Y/Z)
  const drawOrientationGizmo = () => {
    const canvas = gizmoCanvasRef.current;
    if (!canvas || !cameraRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const radius = 30;

    const camera = cameraRef.current;
    const rotMat = new THREE.Matrix4().extractRotation(camera.matrixWorldInverse);

    const axes = [
      { dir: new THREE.Vector3(1, 0, 0), color: '#ef4444', label: 'X' },
      { dir: new THREE.Vector3(0, 1, 0), color: '#22c55e', label: 'Y' },
      { dir: new THREE.Vector3(0, 0, 1), color: '#3b82f6', label: 'Z' },
    ];

    axes.forEach((axis) => {
      const v = axis.dir.clone().applyMatrix4(rotMat);
      const px = cx + v.x * radius;
      const py = cy - v.y * radius;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.strokeStyle = axis.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, 6, 0, 2 * Math.PI);
      ctx.fillStyle = axis.color;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(axis.label, px, py);
    });
  };

  // Smooth Animated Camera Transition Engine
  const animateCameraTo = useCallback((targetPos: THREE.Vector3, targetLookAt: THREE.Vector3, durationMs = 600) => {
    const cam = activeCameraRef.current || cameraRef.current;
    const controls = controlsRef.current;
    if (!cam || !controls) return;

    if (cameraAnimationRef.current) {
      cancelAnimationFrame(cameraAnimationRef.current);
      cameraAnimationRef.current = null;
    }

    const startPos = cam.position.clone();
    const startTarget = controls.target.clone();
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1.0);
      // Smooth cubic ease-in-out
      const ease = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;

      cam.position.lerpVectors(startPos, targetPos, ease);
      controls.target.lerpVectors(startTarget, targetLookAt, ease);
      controls.update();

      if (progress < 1.0) {
        cameraAnimationRef.current = requestAnimationFrame(step);
      } else {
        cameraAnimationRef.current = null;
      }
    };

    cameraAnimationRef.current = requestAnimationFrame(step);
  }, []);

  const getModelBoundsInfo = useCallback(() => {
    let center = new THREE.Vector3(0, 0.8, 0);
    let distance = 4.5;
    if (modelGroupRef.current && modelGroupRef.current.children.length > 0) {
      const bbox = new THREE.Box3().setFromObject(modelGroupRef.current);
      if (!bbox.isEmpty()) {
        center = bbox.getCenter(new THREE.Vector3());
        const size = bbox.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.5);
        const cam = cameraRef.current;
        const fov = cam ? cam.fov * (Math.PI / 180) : Math.PI / 4;
        distance = Math.abs(maxDim / Math.sin(fov / 2)) * 0.95;
      }
    }
    return { center, distance };
  }, []);

  // Smooth CAD projection snap
  const handleSnapCamera = useCallback((view: 'x' | 'y' | 'z' | 'iso' | 'front' | 'back' | 'top' | 'bottom' | 'right' | 'left') => {
    const { center, distance } = getModelBoundsInfo();
    const targetPos = new THREE.Vector3();

    if (view === 'x' || view === 'right') {
      targetPos.set(center.x + distance, center.y, center.z);
    } else if (view === 'left') {
      targetPos.set(center.x - distance, center.y, center.z);
    } else if (view === 'y' || view === 'top') {
      targetPos.set(center.x + 0.001, center.y + distance, center.z + 0.001);
    } else if (view === 'bottom') {
      targetPos.set(center.x + 0.001, center.y - distance, center.z + 0.001);
    } else if (view === 'z' || view === 'front') {
      targetPos.set(center.x, center.y, center.z + distance);
    } else if (view === 'back') {
      targetPos.set(center.x, center.y, center.z - distance);
    } else {
      // Isometric 3D angle
      targetPos.set(center.x + distance * 0.75, center.y + distance * 0.65, center.z + distance * 0.75);
    }

    animateCameraTo(targetPos, center);
  }, [getModelBoundsInfo, animateCameraTo]);

  const handleResetCamera = useCallback(() => {
    const { center, distance } = getModelBoundsInfo();
    const targetPos = new THREE.Vector3(center.x + distance * 0.8, center.y + distance * 0.65, center.z + distance * 0.95);
    animateCameraTo(targetPos, center);
  }, [getModelBoundsInfo, animateCameraTo]);

  const handleSaveCurrentCameraBookmark = useCallback((nameInput?: string) => {
    const cam = activeCameraRef.current || cameraRef.current;
    const controls = controlsRef.current;
    if (!cam || !controls) return;

    const currentList = options.cameraBookmarks || defaultBookmarks;
    const newBookmark: CameraBookmark = {
      id: `bm-${Date.now()}`,
      name: nameInput || `View ${currentList.length + 1}`,
      position: [
        Number(cam.position.x.toFixed(2)),
        Number(cam.position.y.toFixed(2)),
        Number(cam.position.z.toFixed(2)),
      ],
      target: [
        Number(controls.target.x.toFixed(2)),
        Number(controls.target.y.toFixed(2)),
        Number(controls.target.z.toFixed(2)),
      ],
      projection: options.cameraProjection || 'perspective',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    onOptionsChange?.({
      ...options,
      cameraBookmarks: [...currentList, newBookmark],
    });
  }, [options, onOptionsChange]);

  const handleFlyToBookmark = useCallback((bm: CameraBookmark) => {
    const pos = new THREE.Vector3(...bm.position);
    const target = new THREE.Vector3(...bm.target);
    if (bm.projection && bm.projection !== options.cameraProjection) {
      onOptionsChange?.({ ...options, cameraProjection: bm.projection });
    }
    animateCameraTo(pos, target);
  }, [options, onOptionsChange, animateCameraTo]);

  const handleDeleteBookmark = useCallback((bmId: string) => {
    const currentList = options.cameraBookmarks || defaultBookmarks;
    onOptionsChange?.({
      ...options,
      cameraBookmarks: currentList.filter(b => b.id !== bmId),
    });
  }, [options, onOptionsChange]);

  // Listener for programmatic view trigger
  useEffect(() => {
    if (!options.triggerView) return;
    const v = options.triggerView.view;
    if (['iso', 'front', 'back', 'top', 'bottom', 'right', 'left', 'x', 'y', 'z'].includes(v)) {
      handleSnapCamera(v as any);
    } else {
      const bms = options.cameraBookmarks || defaultBookmarks;
      const found = bms.find(b => b.id === v);
      if (found) {
        handleFlyToBookmark(found);
      }
    }
  }, [options.triggerView, handleSnapCamera, handleFlyToBookmark, options.cameraBookmarks]);

  // Programmatic Mesh Grounding, Centering, Rotation & Scale Normalization Actions
  useEffect(() => {
    const req = options.triggerTransformAction;
    if (!req || !modelGroupRef.current || modelGroupRef.current.children.length === 0) return;

    const grp = modelGroupRef.current;
    grp.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(grp);

    if (req.action === 'ground-snap' && !bbox.isEmpty()) {
      grp.position.y -= bbox.min.y;
      baseModelPosYRef.current = grp.position.y;
    } else if (req.action === 'center-origin' && !bbox.isEmpty()) {
      const center = bbox.getCenter(new THREE.Vector3());
      grp.position.x -= center.x;
      grp.position.z -= center.z;
      grp.position.y -= bbox.min.y;
      baseModelPosYRef.current = grp.position.y;
    } else if (req.action === 'rotate-90y') {
      grp.rotation.y += Math.PI / 2;
    } else if (req.action === 'scale-half') {
      grp.scale.multiplyScalar(0.5);
      baseModelScaleRef.current.copy(grp.scale);
    } else if (req.action === 'scale-double') {
      grp.scale.multiplyScalar(2);
      baseModelScaleRef.current.copy(grp.scale);
    } else if (req.action === 'reset') {
      grp.position.set(0, 0, 0);
      grp.rotation.set(0, 0, 0);
      grp.scale.set(1, 1, 1);
      baseModelPosYRef.current = 0;
      baseModelScaleRef.current.set(1, 1, 1);
    }

    grp.updateMatrixWorld(true);
    if (boxHelperRef.current) {
      boxHelperRef.current.update();
    }
    if (groundShadowMeshRef.current && groundShadowMeshRef.current.visible) {
      const nextBox = new THREE.Box3().setFromObject(grp);
      if (!nextBox.isEmpty()) {
        const nextCenter = nextBox.getCenter(new THREE.Vector3());
        const nextSize = nextBox.getSize(new THREE.Vector3());
        const footprint = Math.max(nextSize.x, nextSize.z) * 1.8;
        groundShadowMeshRef.current.scale.set(footprint, footprint, 1);
        groundShadowMeshRef.current.position.set(nextCenter.x, nextBox.min.y - 0.005, nextCenter.z);
      }
    }

    const p = grp.position;
    const r = grp.rotation;
    const s = grp.scale;
    onTransformChangeRef.current?.({
      position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      rotation: [
        Number(THREE.MathUtils.radToDeg(r.x).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(r.y).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(r.z).toFixed(1)),
      ],
      scale: [Number(s.x.toFixed(2)), Number(s.y.toFixed(2)), Number(s.z.toFixed(2))],
    });
  }, [options.triggerTransformAction]);

  // Add 3D Primitive Shape into Scene (Cube, Sphere, Cylinder, Torus)
  const handleAddPrimitive = (type: 'cube' | 'sphere' | 'cylinder' | 'torus') => {
    if (!primitivesGroupRef.current) return;
    let geom: THREE.BufferGeometry;
    if (type === 'cube') {
      geom = new THREE.BoxGeometry(0.8, 0.8, 0.8);
    } else if (type === 'sphere') {
      geom = new THREE.SphereGeometry(0.5, 24, 24);
    } else if (type === 'cylinder') {
      geom = new THREE.CylinderGeometry(0.4, 0.4, 1.0, 24);
    } else {
      geom = new THREE.TorusGeometry(0.5, 0.2, 16, 32);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.3,
      metalness: 0.8,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(
      (Math.random() - 0.5) * 2.0,
      0.6,
      (Math.random() - 0.5) * 2.0
    );
    mesh.castShadow = true;
    primitivesGroupRef.current.add(mesh);
    setShowAddMenu(false);
  };

  // Update transform telemetry for parent/inspector
  const updateTransformTelemetry = useCallback(() => {
    if (!modelGroupRef.current) return;
    const p = modelGroupRef.current.position;
    const r = modelGroupRef.current.rotation;
    const s = modelGroupRef.current.scale;
    onTransformChangeRef.current?.({
      position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      rotation: [
        Number(THREE.MathUtils.radToDeg(r.x).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(r.y).toFixed(1)),
        Number(THREE.MathUtils.radToDeg(r.z).toFixed(1)),
      ],
      scale: [Number(s.x.toFixed(2)), Number(s.y.toFixed(2)), Number(s.z.toFixed(2))],
    });
  }, []);

  // Sync TransformControls mode when activeTool or coordSystem changes
  useEffect(() => {
    if (!transformControlsRef.current || !modelGroupRef.current) return;
    const tc = transformControlsRef.current;
    tc.setSpace(coordSystem === 'Global' ? 'world' : 'local');

    if (activeTool === 'move') {
      tc.attach(modelGroupRef.current);
      tc.setMode('translate');
    } else if (activeTool === 'rotate') {
      tc.attach(modelGroupRef.current);
      tc.setMode('rotate');
    } else if (activeTool === 'scale') {
      tc.attach(modelGroupRef.current);
      tc.setMode('scale');
    } else {
      tc.detach();
    }
  }, [activeTool, coordSystem]);

  // Camera Projection Switcher: Perspective (3D depth) vs Orthographic (CAD isometric)
  useEffect(() => {
    const isOrtho = options.cameraProjection === 'orthographic';
    const targetCam = isOrtho ? orthoCameraRef.current : perspCameraRef.current;
    if (!targetCam || !controlsRef.current) return;

    const currentCam = activeCameraRef.current;
    if (currentCam && currentCam !== targetCam) {
      targetCam.position.copy(currentCam.position);
      targetCam.quaternion.copy(currentCam.quaternion);
    }

    activeCameraRef.current = targetCam;
    cameraRef.current = isOrtho ? (targetCam as any) : perspCameraRef.current;
    controlsRef.current.object = targetCam;
    controlsRef.current.update();
  }, [options.cameraProjection]);

  // Optical Camera Lens / Perspective FOV Synchronizer
  useEffect(() => {
    const cam = perspCameraRef.current;
    if (!cam) return;
    const nextFov = Math.max(15, Math.min(95, options.cameraFov ?? 45));
    if (cam.fov !== nextFov) {
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
    }
  }, [options.cameraFov]);

  // CAD Cross-Section Clipping Effect
  useEffect(() => {
    const clip = options.clipping;
    if (!clipPlaneRef.current || !modelGroupRef.current) return;

    if (!clip || !clip.enabled) {
      if (planeHelperRef.current) planeHelperRef.current.visible = false;
      modelGroupRef.current.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => {
              m.clippingPlanes = [];
              m.needsUpdate = true;
            });
          } else if (mesh.material) {
            mesh.material.clippingPlanes = [];
            mesh.material.needsUpdate = true;
          }
        }
      });
      return;
    }

    const normal = new THREE.Vector3();
    if (clip.axis === 'x') normal.set(-1, 0, 0);
    else if (clip.axis === 'y') normal.set(0, -1, 0);
    else normal.set(0, 0, -1);

    if (clip.inverted) normal.negate();

    clipPlaneRef.current.normal.copy(normal);
    clipPlaneRef.current.constant = clip.offset;

    if (planeHelperRef.current) {
      planeHelperRef.current.visible = Boolean(clip.showPlane);
      planeHelperRef.current.updateMatrixWorld();
    }

    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => {
            m.clippingPlanes = [clipPlaneRef.current];
            m.clipShadows = true;
            m.needsUpdate = true;
          });
        } else if (mesh.material) {
          mesh.material.clippingPlanes = [clipPlaneRef.current];
          mesh.material.clipShadows = true;
          mesh.material.needsUpdate = true;
        }
      }
    });
  }, [options.clipping]);

  // Raycast Click Handler for Surface Measurement and 3D Annotation Pins
  const handleRaycastClick = useCallback((e: PointerEvent) => {
    if (!containerRef.current || !modelGroupRef.current) return;
    const cam = activeCameraRef.current || cameraRef.current;
    if (!cam) return;

    if (activeToolRef.current !== 'measure' && activeToolRef.current !== 'annotate') return;

    const rect = containerRef.current.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, cam);
    const intersects = raycaster.intersectObjects(modelGroupRef.current.children, true);

    if (intersects.length === 0) return;
    const hitPoint = intersects[0].point.clone();

    if (activeToolRef.current === 'measure') {
      if (!measurePointARef.current || (measurePointARef.current && measurePointBRef.current)) {
        setMeasurePointA(hitPoint);
        setMeasurePointB(null);
        measurePointARef.current = hitPoint;
        measurePointBRef.current = null;
        const newMeas: MeasurementData = {
          pointA: [Number(hitPoint.x.toFixed(3)), Number(hitPoint.y.toFixed(3)), Number(hitPoint.z.toFixed(3))],
          pointB: null,
          distance: null,
          delta: null,
        };
        setLocalMeasurement(newMeas);
        onMeasurementChange?.(newMeas);
      } else {
        const pA = measurePointARef.current;
        const pB = hitPoint;
        setMeasurePointB(pB);
        measurePointBRef.current = pB;
        const dist = pA.distanceTo(pB);
        const newMeas: MeasurementData = {
          pointA: [Number(pA.x.toFixed(3)), Number(pA.y.toFixed(3)), Number(pA.z.toFixed(3))],
          pointB: [Number(pB.x.toFixed(3)), Number(pB.y.toFixed(3)), Number(pB.z.toFixed(3))],
          distance: Number(dist.toFixed(3)),
          delta: {
            x: Number(Math.abs(pB.x - pA.x).toFixed(3)),
            y: Number(Math.abs(pB.y - pA.y).toFixed(3)),
            z: Number(Math.abs(pB.z - pA.z).toFixed(3)),
          },
        };
        setLocalMeasurement(newMeas);
        onMeasurementChange?.(newMeas);
      }
    } else if (activeToolRef.current === 'annotate') {
      const newAnn: ModelAnnotation = {
        id: `ann-${Date.now()}`,
        point: [Number(hitPoint.x.toFixed(3)), Number(hitPoint.y.toFixed(3)), Number(hitPoint.z.toFixed(3))],
        title: `Point #${effectiveAnnotationsRef.current.length + 1}`,
        comment: 'CAD surface inspection mark',
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      const updated = [...effectiveAnnotationsRef.current, newAnn];
      setLocalAnnotations(updated);
      onAnnotationsChange?.(updated);
      setSelectedAnnotationId(newAnn.id);
    }
  }, [onMeasurementChange, onAnnotationsChange]);

  // Visual Caliper Group Update Effect (Lines & Endpoint Spheres)
  useEffect(() => {
    if (!measurementGroupRef.current) return;
    const group = measurementGroupRef.current;
    group.clear();

    if (measurePointA) {
      const sA = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff })
      );
      sA.position.copy(measurePointA);
      group.add(sA);
    }

    if (measurePointA && measurePointB) {
      const sB = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      sB.position.copy(measurePointB);
      group.add(sB);

      const geom = new THREE.BufferGeometry().setFromPoints([measurePointA, measurePointB]);
      const mat = new THREE.LineBasicMaterial({ color: 0x00f0ff, linewidth: 2 });
      const line = new THREE.Line(geom, mat);
      group.add(line);
    }
  }, [measurePointA, measurePointB]);

  // Visual Annotations Pinpoints Update Effect
  useEffect(() => {
    if (!annotationsGroupRef.current) return;
    const group = annotationsGroupRef.current;
    group.clear();

    effectiveAnnotations.forEach((ann) => {
      const isSel = ann.id === selectedAnnotationId;
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 16, 16),
        new THREE.MeshStandardMaterial({
          color: isSel ? 0xf59e0b : 0x06b6d4,
          emissive: isSel ? 0xf59e0b : 0x06b6d4,
          emissiveIntensity: 0.6,
          roughness: 0.2,
        })
      );
      sphere.position.set(...ann.point);
      group.add(sphere);
    });
  }, [effectiveAnnotations, selectedAnnotationId]);

  // Smooth Camera Fly-to on Annotation Hotspot
  const handleFocusAnnotation = useCallback((ann: ModelAnnotation) => {
    if (!controlsRef.current) return;
    const target = new THREE.Vector3(...ann.point);
    const cam = activeCameraRef.current || cameraRef.current;
    if (!cam) return;

    controlsRef.current.target.copy(target);
    const offset = cam.position.clone().sub(target).normalize().multiplyScalar(2.0);
    cam.position.copy(target.clone().add(offset));
    controlsRef.current.update();
    setSelectedAnnotationId(ann.id);
  }, []);

  useEffect(() => {
    if (onFocusAnnotationRef) {
      onFocusAnnotationRef.current = handleFocusAnnotation;
    }
  }, [handleFocusAnnotation, onFocusAnnotationRef]);

  // High-Resolution Snapshot & Multi-Angle 6-View Turnaround Contact Sheet Engine
  const captureHighResRender = useCallback((opts: SnapshotCaptureOptions): string => {
    if (!rendererRef.current || !sceneRef.current) return '';
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = activeCameraRef.current || cameraRef.current;
    if (!cam) return '';

    const { width, height, transparent, watermark, mode = 'single' } = opts;
    const prevSize = new THREE.Vector2();
    renderer.getSize(prevSize);
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevBg = scene.background;

    const renderActiveFrame = (targetW: number, targetH: number) => {
      const useComposer = Boolean(
        optionsRef.current.postProcessing?.enabled &&
        composerRef.current &&
        !transparent &&
        renderPassRef.current &&
        pixelPassRef.current
      );
      if (useComposer && composerRef.current && renderPassRef.current && pixelPassRef.current) {
        composerRef.current.setSize(targetW, targetH);
        renderPassRef.current.camera = cam;
        pixelPassRef.current.camera = cam;
        composerRef.current.render();
      } else {
        renderer.render(scene, cam);
      }
    };

    if (mode === 'contact-sheet') {
      const perspCam = cam as THREE.PerspectiveCamera;
      const prevPos = cam.position.clone();
      const prevQuat = cam.quaternion.clone();
      const prevTarget = controlsRef.current?.target.clone() || new THREE.Vector3();
      const prevAspect = 'aspect' in perspCam ? perspCam.aspect : 1;

      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = width;
      sheetCanvas.height = height;
      const ctx = sheetCanvas.getContext('2d');
      if (!ctx) return '';

      if (!transparent) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
        bgGrad.addColorStop(0, '#07090f');
        bgGrad.addColorStop(1, '#0d1322');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }

      const headerH = Math.round(height * 0.085);
      const footerH = Math.round(height * 0.06);
      const pad = Math.round(Math.min(width, height) * 0.015);
      const cols = 3;
      const rows = 2;
      const availW = width - pad * (cols + 1);
      const availH = height - headerH - footerH - pad * (rows + 1);
      const tileW = Math.max(120, Math.floor(availW / cols));
      const tileH = Math.max(90, Math.floor(availH / rows));

      const { center, distance } = getModelBoundsInfo();
      const sheetDist = distance * 1.08;
      const views: Array<{ label: string; pos: [number, number, number] }> = [
        { label: 'FRONT (+Z)', pos: [center.x, center.y, center.z + sheetDist] },
        { label: 'RIGHT (+X)', pos: [center.x + sheetDist, center.y, center.z] },
        { label: '3/4 ISOMETRIC', pos: [center.x + sheetDist * 0.72, center.y + sheetDist * 0.58, center.z + sheetDist * 0.72] },
        { label: 'BACK (-Z)', pos: [center.x, center.y, center.z - sheetDist] },
        { label: 'LEFT (-X)', pos: [center.x - sheetDist, center.y, center.z] },
        { label: 'TOP (+Y)', pos: [center.x + 0.001, center.y + sheetDist, center.z + 0.001] },
      ];

      renderer.setSize(tileW, tileH, false);
      if ('aspect' in perspCam && typeof perspCam.updateProjectionMatrix === 'function') {
        perspCam.aspect = tileW / tileH;
        perspCam.updateProjectionMatrix();
      }
      if (transparent) {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
      }

      views.forEach((view, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const dx = pad + col * (tileW + pad);
        const dy = headerH + pad + row * (tileH + pad);

        cam.position.set(view.pos[0], view.pos[1], view.pos[2]);
        cam.lookAt(center);
        cam.updateMatrixWorld();

        renderActiveFrame(tileW, tileH);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(dx, dy, tileW, tileH, 12);
        ctx.clip();
        if (!transparent) {
          ctx.fillStyle = '#0c0e14';
          ctx.fillRect(dx, dy, tileW, tileH);
        }
        ctx.drawImage(renderer.domElement, dx, dy, tileW, tileH);
        ctx.restore();

        ctx.strokeStyle = idx === 2 ? 'rgba(245, 158, 11, 0.55)' : 'rgba(56, 189, 248, 0.3)';
        ctx.lineWidth = Math.max(1.5, width / 1200);
        ctx.beginPath();
        ctx.roundRect(dx, dy, tileW, tileH, 12);
        ctx.stroke();

        const tagW = Math.round(tileW * 0.34);
        const tagH = Math.max(22, Math.round(tileH * 0.085));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.beginPath();
        ctx.roundRect(dx + 10, dy + 10, tagW, tagH, 6);
        ctx.fill();
        ctx.font = `bold ${Math.max(10, Math.round(tagH * 0.48))}px monospace`;
        ctx.fillStyle = idx === 2 ? '#fbbf24' : '#38bdf8';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(view.label, dx + 18, dy + 10 + tagH / 2);
      });

      // Header Banner
      const titleText = opts.assetTitle || assetTitle || importedName || 'PolyGen 3D Model';
      ctx.font = `bold ${Math.max(16, Math.round(headerH * 0.36))}px sans-serif`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(titleText.toUpperCase(), pad, headerH * 0.44);

      ctx.font = `${Math.max(11, Math.round(headerH * 0.22))}px monospace`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('MULTI-ANGLE 6-VIEW CAD TURNAROUND PORTFOLIO SHEET', pad, headerH * 0.78);

      if (opts.stats) {
        const telemetry = `POLYS: ${opts.stats.polyCount.toLocaleString()}  |  VERTS: ${opts.stats.vertexCount.toLocaleString()}  |  SIZE: ${opts.stats.dimensions.x} × ${opts.stats.dimensions.y} × ${opts.stats.dimensions.z}m`;
        ctx.font = `bold ${Math.max(11, Math.round(headerH * 0.22))}px monospace`;
        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'right';
        ctx.fillText(telemetry, width - pad, headerH * 0.56);
      }

      // Footer Branding
      ctx.font = `${Math.max(10, Math.round(footerH * 0.3))}px sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(`Generated ${new Date().toISOString().split('T')[0]} • Shading: ${optionsRef.current.shadingMode.toUpperCase()}`, pad, height - footerH * 0.48);

      if (watermark) {
        ctx.font = `bold ${Math.max(11, Math.round(footerH * 0.34))}px sans-serif`;
        ctx.fillStyle = '#f59e0b';
        ctx.textAlign = 'right';
        ctx.fillText('PolyGen 3D Studio', width - pad, height - footerH * 0.48);
      }

      // Restore Camera & Renderer State
      cam.position.copy(prevPos);
      cam.quaternion.copy(prevQuat);
      if ('aspect' in perspCam && typeof perspCam.updateProjectionMatrix === 'function') {
        perspCam.aspect = prevAspect;
        perspCam.updateProjectionMatrix();
      }
      if (controlsRef.current) {
        controlsRef.current.target.copy(prevTarget);
        controlsRef.current.update();
      }
      renderer.setSize(prevSize.x, prevSize.y, false);
      if (composerRef.current) {
        composerRef.current.setSize(prevSize.x, prevSize.y);
      }
      scene.background = prevBg;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.render(scene, cam);

      return sheetCanvas.toDataURL('image/png');
    }

    renderer.setSize(width, height, false);
    if (transparent) {
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
    }

    renderActiveFrame(width, height);

    let dataUrl = renderer.domElement.toDataURL('image/png');
    if (watermark) {
      const compCanvas = document.createElement('canvas');
      compCanvas.width = width;
      compCanvas.height = height;
      const ctx = compCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(renderer.domElement, 0, 0);
        const badgeW = 220;
        const badgeH = 38;
        const bx = width - badgeW - 20;
        const by = height - badgeH - 20;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, badgeW, badgeH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = 'bold 14px sans-serif';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText('PolyGen', bx + 16, by + 24);
        ctx.font = '11px sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('3D Studio • Core', bx + 84, by + 24);
        dataUrl = compCanvas.toDataURL('image/png');
      }
    }

    renderer.setSize(prevSize.x, prevSize.y, false);
    if (composerRef.current) {
      composerRef.current.setSize(prevSize.x, prevSize.y);
    }
    scene.background = prevBg;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.render(scene, cam);

    return dataUrl;
  }, [getModelBoundsInfo, assetTitle, importedName]);

  useEffect(() => {
    if (captureSnapshotRef) {
      captureSnapshotRef.current = captureHighResRender;
    }
  }, [captureHighResRender, captureSnapshotRef]);

  // Explode effect: Disassembles submeshes along radial vectors
  useEffect(() => {
    if (!modelGroupRef.current) return;
    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.userData.originalPosition && mesh.userData.explodeVector) {
          mesh.position.copy(mesh.userData.originalPosition).addScaledVector(
            mesh.userData.explodeVector,
            effectiveExplode
          );
        }
      }
    });
    if (boxHelperRef.current) {
      boxHelperRef.current.update();
    }
  }, [effectiveExplode]);

  // Wireframe Topology Superimposition Overlay Effect
  useEffect(() => {
    if (!wireframeOverlayGroupRef.current || !modelGroupRef.current) return;
    const group = wireframeOverlayGroupRef.current;
    group.clear();

    if (!options.wireframeOverlay) return;

    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const geom = mesh.geometry;
        if (!geom) return;
        const wireframeGeom = new THREE.WireframeGeometry(geom);
        const wireframeMat = new THREE.LineBasicMaterial({
          color: 0x06b6d4,
          transparent: true,
          opacity: 0.55,
          depthTest: true,
        });
        const line = new THREE.LineSegments(wireframeGeom, wireframeMat);
        line.position.copy(mesh.position);
        line.quaternion.copy(mesh.quaternion);
        line.scale.copy(mesh.scale);
        group.add(line);
      }
    });
  }, [options.wireframeOverlay, effectiveExplode]);

  // Left Tool Action Handlers
  const handleToolClick = (tool: typeof activeTool) => {
    setActiveTool(tool);
    if (!modelGroupRef.current) return;
    const tc = transformControlsRef.current;

    if (tool === 'select') {
      if (tc) tc.detach();
      if (boxHelperRef.current && sceneRef.current) {
        sceneRef.current.remove(boxHelperRef.current);
        boxHelperRef.current = null;
      } else if (sceneRef.current) {
        const box = new THREE.BoxHelper(modelGroupRef.current, 0x84cc16);
        sceneRef.current.add(box);
        boxHelperRef.current = box;
      }
    } else if (tool === 'move') {
      if (tc) {
        tc.attach(modelGroupRef.current);
        tc.setMode('translate');
      }
    } else if (tool === 'rotate') {
      if (tc) {
        tc.attach(modelGroupRef.current);
        tc.setMode('rotate');
      }
    } else if (tool === 'scale') {
      if (tc) {
        tc.attach(modelGroupRef.current);
        tc.setMode('scale');
      }
    } else if (tool === 'transform') {
      if (tc) tc.detach();
      modelGroupRef.current.position.set(0, 0, 0);
      modelGroupRef.current.rotation.set(0, 0, 0);
      modelGroupRef.current.scale.set(1, 1, 1);
      if (boxHelperRef.current) boxHelperRef.current.update();
      updateTransformTelemetry();
    } else if (tool === 'measure') {
      if (tc) tc.detach();
      setShowDimensions(true);
    } else if (tool === 'annotate') {
      if (tc) tc.detach();
    } else if (tool === 'explode') {
      if (tc) tc.detach();
    } else if (tool === 'section') {
      if (tc) tc.detach();
      if (!options.clipping?.enabled) {
        onOptionsChange?.({
          ...options,
          clipping: {
            enabled: true,
            axis: 'y',
            offset: 0.8,
            inverted: false,
            showPlane: true,
            ...(options.clipping || {}),
          },
        });
      }
    }
  };

  // Keyboard Hotkeys: G (Grab/Move), R (Rotate), S (Scale), Q (Select), E (Explode), X (Section), M (Measure), A (Annotate), C (Camera Projection), Space (Turntable)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'g' || e.key === 'G') {
        setActiveTool('move');
      } else if (e.key === 'r' || e.key === 'R') {
        setActiveTool('rotate');
      } else if (e.key === 's' || e.key === 'S') {
        setActiveTool('scale');
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape') {
        if (e.key === 'Escape') {
          setShowShortcuts(false);
        }
        setActiveTool('select');
      } else if (e.key === 'p' || e.key === 'P') {
        setShowProfiler((prev) => !prev);
      } else if (e.key === '?' || e.key === 'h' || e.key === 'H') {
        setShowShortcuts((prev) => !prev);
      } else if (e.key === 'e' || e.key === 'E') {
        setActiveTool((prev) => (prev === 'explode' ? 'select' : 'explode'));
      } else if (e.key === 'x' || e.key === 'X') {
        setActiveTool((prev) => (prev === 'section' ? 'select' : 'section'));
      } else if (e.key === 'm' || e.key === 'M') {
        setActiveTool((prev) => (prev === 'measure' ? 'select' : 'measure'));
      } else if (e.key === 'a' || e.key === 'A') {
        setActiveTool((prev) => (prev === 'annotate' ? 'select' : 'annotate'));
      } else if (e.key === 'c' || e.key === 'C') {
        const next = (options.cameraProjection || 'perspective') === 'perspective' ? 'orthographic' : 'perspective';
        onOptionsChange?.({ ...options, cameraProjection: next });
      } else if (e.key === 'v' || e.key === 'V') {
        setIsQuadView((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key === '1') {
        handleSnapCamera('front');
      } else if (e.key === '2') {
        handleSnapCamera('top');
      } else if (e.key === '3') {
        handleSnapCamera('right');
      } else if (e.key === '4') {
        handleSnapCamera('back');
      } else if (e.key === '5') {
        handleSnapCamera('iso');
      } else if (e.key === '0') {
        handleResetCamera();
      } else if (e.key === 'd' || e.key === 'D') {
        onOptionsChange?.({ ...options, showDimensions: !options.showDimensions });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSnapCamera, handleResetCamera, options, onOptionsChange]);

  // Client-Side 3D Exporters (Exports current live transformed mesh directly from Three.js scene)
  const handleClientExport = (format: 'glb' | 'obj' | 'stl') => {
    if (!modelGroupRef.current) return;
    const target = modelGroupRef.current;
    const baseName = (importedName || assetTitle || 'PolyGen_Model').replace(/\s+/g, '_');

    if (format === 'obj') {
      try {
        const exporter = new OBJExporter();
        const result = exporter.parse(target);
        const blob = new Blob([result], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${baseName}_live.obj`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        console.error('OBJ Export failed:', err);
      }
    } else if (format === 'stl') {
      try {
        const exporter = new STLExporter();
        const result = exporter.parse(target, { binary: true });
        const blob = new Blob([result], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${baseName}_live.stl`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        console.error('STL Export failed:', err);
      }
    } else if (format === 'glb') {
      try {
        const exporter = new GLTFExporter();
        exporter.parse(
          target,
          (gltf) => {
            const blob = new Blob([gltf as ArrayBuffer], { type: 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${baseName}_live.glb`;
            a.click();
            URL.revokeObjectURL(url);
          },
          (error) => {
            console.error('GLB Export error:', error);
          },
          { binary: true }
        );
      } catch (err) {
        console.error('GLB Export failed:', err);
      }
    }
  };

  // Update Lighting Rig & Presets
  useEffect(() => {
    if (!lightsGroupRef.current) return;
    const group = lightsGroupRef.current;
    group.clear();

    const angle = options.lightAngle ?? 45;
    const rad = (angle * Math.PI) / 180;
    const keyX = Math.cos(rad) * 7.0;
    const keyZ = Math.sin(rad) * 7.0;
    const keyY = 6.5;

    const fillX = -keyX * 0.8;
    const fillY = 3.0;
    const fillZ = keyZ * 0.5;

    const rimX = 0;
    const rimY = 5.0;
    const rimZ = -5.0;

    const rig = options.lightingRig;
    const castShadows = rig?.shadows !== false;

    if (rig && (rig.keyColor || rig.fillColor || rig.rimColor || rig.keyIntensity !== undefined)) {
      // Custom 3-Point Light Rig
      const ambient = new THREE.AmbientLight(0xffffff, 0.6);
      group.add(ambient);

      const keyCol = new THREE.Color(rig.keyColor || '#ffffff');
      const keyInt = rig.keyIntensity ?? 2.4;
      const keyLight = new THREE.DirectionalLight(keyCol, keyInt);
      keyLight.position.set(keyX, keyY, keyZ);
      keyLight.castShadow = castShadows;
      group.add(keyLight);

      const fillCol = new THREE.Color(rig.fillColor || '#94a3b8');
      const fillInt = rig.fillIntensity ?? 1.2;
      const fillLight = new THREE.DirectionalLight(fillCol, fillInt);
      fillLight.position.set(fillX, fillY, fillZ);
      group.add(fillLight);

      const rimCol = new THREE.Color(rig.rimColor || '#38bdf8');
      const rimInt = rig.rimIntensity ?? 1.4;
      const rimLight = new THREE.DirectionalLight(rimCol, rimInt);
      rimLight.position.set(rimX, rimY, rimZ);
      group.add(rimLight);

      if (rig.showLightGizmos) {
        const gizmoGeo = new THREE.SphereGeometry(0.18, 12, 12);
        const kGizmo = new THREE.Mesh(gizmoGeo, new THREE.MeshBasicMaterial({ color: keyCol }));
        kGizmo.position.set(keyX, keyY, keyZ);
        group.add(kGizmo);

        const fGizmo = new THREE.Mesh(gizmoGeo, new THREE.MeshBasicMaterial({ color: fillCol }));
        fGizmo.position.set(fillX, fillY, fillZ);
        group.add(fGizmo);

        const rGizmo = new THREE.Mesh(gizmoGeo, new THREE.MeshBasicMaterial({ color: rimCol }));
        rGizmo.position.set(rimX, rimY, rimZ);
        group.add(rGizmo);
      }
    } else if (options.lightingPreset === 'cyberpunk') {
      const ambient = new THREE.AmbientLight(0x0f172a, 0.8);
      group.add(ambient);
      const cyanKey = new THREE.DirectionalLight(0x00f0ff, 2.8);
      cyanKey.position.set(keyX, keyY, keyZ);
      cyanKey.castShadow = castShadows;
      group.add(cyanKey);
      const magentaRim = new THREE.DirectionalLight(0xec4899, 2.5);
      magentaRim.position.set(-keyX, 3, -keyZ);
      group.add(magentaRim);
      const purpleFill = new THREE.PointLight(0x8b5cf6, 1.8, 12);
      purpleFill.position.set(0, -1, 3);
      group.add(purpleFill);
    } else if (options.lightingPreset === 'sunset') {
      const ambient = new THREE.AmbientLight(0x451a03, 0.7);
      group.add(ambient);
      const amberKey = new THREE.DirectionalLight(0xfbbf24, 3.2);
      amberKey.position.set(keyX, keyY, keyZ);
      amberKey.castShadow = castShadows;
      group.add(amberKey);
      const orangeFill = new THREE.DirectionalLight(0xf97316, 1.5);
      orangeFill.position.set(-keyX * 0.7, 2, -keyZ * 0.7);
      group.add(orangeFill);
      const skyRim = new THREE.DirectionalLight(0x38bdf8, 0.8);
      skyRim.position.set(0, 5, -5);
      group.add(skyRim);
    } else if (options.lightingPreset === 'space') {
      const ambient = new THREE.AmbientLight(0x020617, 0.2);
      group.add(ambient);
      const starkDir = new THREE.DirectionalLight(0xf8fafc, 3.8);
      starkDir.position.set(keyX, keyY, keyZ);
      starkDir.castShadow = castShadows;
      group.add(starkDir);
      const blueSpec = new THREE.DirectionalLight(0x38bdf8, 1.0);
      blueSpec.position.set(-keyX * 0.8, 2, -keyZ * 0.8);
      group.add(blueSpec);
    } else {
      // Default Studio 3-Point
      const ambient = new THREE.AmbientLight(0xffffff, 0.6);
      group.add(ambient);
      const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
      keyLight.position.set(keyX, keyY, keyZ);
      keyLight.castShadow = castShadows;
      group.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0x94a3b8, 1.2);
      fillLight.position.set(fillX, fillY, fillZ);
      group.add(fillLight);
      const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.2);
      rimLight.position.set(rimX, rimY, rimZ);
      group.add(rimLight);
    }
  }, [options.lightingPreset, options.lightAngle, options.lightingRig]);

  // Update Background, Studio Backdrop, Tone Mapping & Controls
  useEffect(() => {
    if (sceneRef.current) {
      const backdropTex = getProceduralBackdropTexture(options.studioBackdrop);
      if (backdropTex) {
        sceneRef.current.background = backdropTex;
      } else {
        sceneRef.current.background = new THREE.Color(options.backgroundColor);
      }
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = options.exposure || 1.1;
      rendererRef.current.toneMapping = getToneMappingConstant(options.toneMapping);
    }
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = options.grid;
    }
    if (controlsRef.current) {
      controlsRef.current.autoRotate = options.autoRotate;
      controlsRef.current.autoRotateSpeed = 2.0;
    }
  }, [options.backgroundColor, options.exposure, options.grid, options.autoRotate, options.studioBackdrop, options.toneMapping]);

  // IBL Environment Map, HDRI Reflections & Skybox Effect
  useEffect(() => {
    if (!sceneRef.current || !rendererRef.current) return;
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const envOpts = options.environment;

    if (!pmremGeneratorRef.current) {
      pmremGeneratorRef.current = new THREE.PMREMGenerator(renderer);
      pmremGeneratorRef.current.compileEquirectangularShader();
    }

    const preset = envOpts?.preset || 'studio-softbox';
    const rawTex = getProceduralEnvironmentTexture(preset);
    const envRenderTarget = pmremGeneratorRef.current.fromEquirectangular(rawTex);
    const envMap = envRenderTarget.texture;

    if (currentEnvMapRef.current && currentEnvMapRef.current !== envMap) {
      currentEnvMapRef.current.dispose();
    }
    currentEnvMapRef.current = envMap;

    scene.environment = envMap;
    const intensity = envOpts?.intensity ?? 1.2;
    if ('environmentIntensity' in scene) {
      (scene as any).environmentIntensity = intensity;
    }

    const rotRad = ((envOpts?.rotation ?? 0) * Math.PI) / 180;
    if ('environmentRotation' in scene) {
      (scene as any).environmentRotation = new THREE.Euler(0, rotRad, 0);
    }

    if (envOpts?.showSkybox) {
      scene.background = envMap;
      if ('backgroundRotation' in scene) {
        (scene as any).backgroundRotation = new THREE.Euler(0, rotRad, 0);
      }
    } else {
      const backdropTex = getProceduralBackdropTexture(options.studioBackdrop);
      scene.background = backdropTex || new THREE.Color(options.backgroundColor);
    }
  }, [options.environment, options.studioBackdrop, options.backgroundColor]);

  // Ground Contact Shadow Plane Effect
  useEffect(() => {
    if (!sceneRef.current) return;
    const scene = sceneRef.current;
    const enabled = options.environment?.groundShadow !== false;

    if (!groundShadowMeshRef.current) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        map: createGroundShadowTexture(),
        transparent: true,
        opacity: options.environment?.groundShadowOpacity ?? 0.75,
        depthWrite: false,
      });
      const shadowMesh = new THREE.Mesh(geo, mat);
      shadowMesh.rotation.x = -Math.PI / 2;
      scene.add(shadowMesh);
      groundShadowMeshRef.current = shadowMesh;
    }

    const mesh = groundShadowMeshRef.current;
    mesh.visible = enabled;

    if (enabled && modelGroupRef.current && modelGroupRef.current.children.length > 0) {
      const bbox = new THREE.Box3().setFromObject(modelGroupRef.current);
      if (!bbox.isEmpty()) {
        const center = bbox.getCenter(new THREE.Vector3());
        const size = bbox.getSize(new THREE.Vector3());
        const footprint = Math.max(size.x, size.z) * 1.8;
        mesh.scale.set(footprint, footprint, 1);
        mesh.position.set(center.x, bbox.min.y - 0.005, center.z);
        if (mesh.material && (mesh.material as THREE.MeshBasicMaterial).opacity !== undefined) {
          (mesh.material as THREE.MeshBasicMaterial).opacity = options.environment?.groundShadowOpacity ?? 0.75;
        }
      }
    }
  }, [options.environment?.groundShadow, options.environment?.groundShadowOpacity, modelUrl, importedModelUrl]);

  // 3D Bounding Caliper Dimensions & Centroid Update Effect
  useEffect(() => {
    if (!dimensionsGroupRef.current || !sceneRef.current || !modelGroupRef.current) return;
    const group = dimensionsGroupRef.current;
    group.clear();

    if (!options.showDimensions) {
      setDimensionInfo(null);
      return;
    }

    if (modelGroupRef.current.children.length === 0) return;

    const bbox = new THREE.Box3().setFromObject(modelGroupRef.current);
    if (bbox.isEmpty()) return;

    const center = bbox.getCenter(new THREE.Vector3());
    const size = bbox.getSize(new THREE.Vector3());

    setDimensionInfo({
      size: { x: Number(size.x.toFixed(2)), y: Number(size.y.toFixed(2)), z: Number(size.z.toFixed(2)) },
      center: { x: Number(center.x.toFixed(2)), y: Number(center.y.toFixed(2)), z: Number(center.z.toFixed(2)) },
    });

    // 1. Cyan Bounding Box Wireframe Frame
    const boxHelper = new THREE.Box3Helper(bbox, new THREE.Color(0x06b6d4));
    group.add(boxHelper);

    // 2. Centroid Marker (Pulsing Sphere + Crosshair lines)
    const centroidGeo = new THREE.SphereGeometry(Math.max(Math.min(size.x, size.y, size.z) * 0.04, 0.05), 16, 16);
    const centroidMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const centroidSphere = new THREE.Mesh(centroidGeo, centroidMat);
    centroidSphere.position.copy(center);
    group.add(centroidSphere);

    // Centroid 3D Crosshair
    const armLen = Math.max(size.x, size.y, size.z) * 0.15;
    const xLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(center.x - armLen, center.y, center.z),
        new THREE.Vector3(center.x + armLen, center.y, center.z)
      ]),
      new THREE.LineBasicMaterial({ color: 0xef4444 })
    );
    const yLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(center.x, center.y - armLen, center.z),
        new THREE.Vector3(center.x, center.y + armLen, center.z)
      ]),
      new THREE.LineBasicMaterial({ color: 0x22c55e })
    );
    const zLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(center.x, center.y, center.z - armLen),
        new THREE.Vector3(center.x, center.y, center.z + armLen)
      ]),
      new THREE.LineBasicMaterial({ color: 0x3b82f6 })
    );
    group.add(xLine, yLine, zLine);
  }, [options.showDimensions, modelUrl, importedModelUrl]);

  // Synchronize Post-Processing EffectComposer Passes & Atmospheric Depth Fog
  useEffect(() => {
    const pp = options.postProcessing;
    if (sceneRef.current) {
      if (pp?.fogEnabled) {
        sceneRef.current.fog = new THREE.FogExp2(pp.fogColor || '#0c0e14', pp.fogDensity ?? 0.06);
      } else {
        sceneRef.current.fog = null;
      }
    }

    if (
      !renderPassRef.current ||
      !pixelPassRef.current ||
      !bloomPassRef.current ||
      !filmPassRef.current ||
      !vignettePassRef.current
    ) {
      return;
    }

    const isPixel = Boolean(pp?.enabled && pp?.pixelated);
    renderPassRef.current.enabled = !isPixel;
    pixelPassRef.current.enabled = isPixel;
    if (isPixel) {
      pixelPassRef.current.setPixelSize(Math.max(2, Math.round(pp?.pixelSize ?? 6)));
    }

    bloomPassRef.current.enabled = Boolean(pp?.enabled && pp?.bloomEnabled);
    if (pp) {
      bloomPassRef.current.strength = pp.bloomStrength ?? 0.75;
      bloomPassRef.current.radius = pp.bloomRadius ?? 0.45;
      bloomPassRef.current.threshold = pp.bloomThreshold ?? 0.7;
    }

    filmPassRef.current.enabled = Boolean(pp?.enabled && pp?.filmGrain);
    const filmUniforms = filmPassRef.current.uniforms as Record<string, THREE.IUniform> | undefined;
    if (pp && filmUniforms && filmUniforms['intensity']) {
      filmUniforms['intensity'].value = pp.filmIntensity ?? 0.35;
    }

    vignettePassRef.current.enabled = Boolean(pp?.enabled && pp?.vignette);
    if (pp && vignettePassRef.current.uniforms) {
      vignettePassRef.current.uniforms['offset'].value = 1.05;
      vignettePassRef.current.uniforms['darkness'].value = 0.8 + (pp.vignetteIntensity ?? 0.5) * 1.4;
    }
  }, [options.postProcessing]);

  const handleCaptureSnapshot = () => {
    if (!rendererRef.current || !sceneRef.current) return;
    const cam = activeCameraRef.current || cameraRef.current;
    if (!cam) return;
    if (optionsRef.current.postProcessing?.enabled && composerRef.current && renderPassRef.current && pixelPassRef.current) {
      renderPassRef.current.camera = cam;
      pixelPassRef.current.camera = cam;
      composerRef.current.render();
    } else {
      rendererRef.current.render(sceneRef.current, cam);
    }
    const dataUrl = rendererRef.current.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `PolyGen-Render-${(importedName || assetTitle || 'Asset').replace(/\s+/g, '_')}-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  };

  const handleFileUpload = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'glb' && ext !== 'gltf') {
      alert('Please upload a valid .glb or .gltf 3D file.');
      return;
    }
    const blobUrl = URL.createObjectURL(file);
    setImportedModelUrl(blobUrl);
    setImportedName(file.name.replace(/\.[^/.]+$/, ''));
  };

  const handleRecordVideo = () => {
    if (!rendererRef.current || isRecording) return;
    const canvas = rendererRef.current.domElement;
    
    // Capture 30fps canvas stream
    const stream = canvas.captureStream ? canvas.captureStream(30) : null;
    if (!stream) {
      alert('Canvas captureStream is not supported in this browser.');
      return;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
    } catch {
      try {
        recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      } catch (e) {
        alert('MediaRecorder for WebM is not supported in this browser.');
        return;
      }
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PolyGen-Turntable-${(importedName || assetTitle || 'Asset').replace(/\s+/g, '_')}.webm`;
      a.click();
      setIsRecording(false);
      setRecordProgress(0);
    };

    setIsRecording(true);
    setRecordProgress(0);
    recorder.start();

    // Rotate 360 degrees smoothly over 4 seconds (120 frames at 30 fps)
    let frame = 0;
    const totalFrames = 120;
    const initialRot = modelGroupRef.current ? modelGroupRef.current.rotation.y : 0;
    const interval = setInterval(() => {
      frame++;
      setRecordProgress(Math.round((frame / totalFrames) * 100));
      if (modelGroupRef.current) {
        modelGroupRef.current.rotation.y = initialRot + (frame / totalFrames) * Math.PI * 2;
      }
      if (frame >= totalFrames) {
        clearInterval(interval);
        recorder.stop();
      }
    }, 1000 / 30);
  };

  // Reset imported model if a library model is clicked
  useEffect(() => {
    setImportedModelUrl(null);
    setImportedName(null);
  }, [modelUrl]);

  // Load Model
  useEffect(() => {
    const effectiveUrl = importedModelUrl || modelUrl;
    if (!modelGroupRef.current || !effectiveUrl) return;
    const group = modelGroupRef.current;
    group.clear();

    setLoading(true);
    setLoadError(null);

    const loader = new GLTFLoader();
    loader.load(
      effectiveUrl,
      (gltf) => {
        const object = gltf.scene;

        const bbox = new THREE.Box3().setFromObject(object);
        const center = bbox.getCenter(new THREE.Vector3());
        const size = bbox.getSize(new THREE.Vector3());

        object.position.x = -center.x;
        object.position.z = -center.z;
        object.position.y = -bbox.min.y;

        setLiveBounds({
          x: Number(size.x.toFixed(2)),
          y: Number(size.y.toFixed(2)),
          z: Number(size.z.toFixed(2)),
        });

        let totalVertices = 0;
        let totalPolys = 0;
        let totalSurfaceArea = 0;
        let totalSignedVolume = 0;
        const materialsSet = new Set<string>();
        const submeshesList: SubmeshNode[] = [];
        const submeshColors = [
          '#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#8b5cf6',
          '#ec4899', '#06b6d4', '#eab308', '#a855f7', '#14b8a6',
          '#f97316', '#6366f1', '#84cc16', '#0ea5e9', '#d946ef'
        ];
        let submeshCounter = 0;

        const vA = new THREE.Vector3();
        const vB = new THREE.Vector3();
        const vC = new THREE.Vector3();
        const cb = new THREE.Vector3();
        const ab = new THREE.Vector3();

        object.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            const subColor = submeshColors[submeshCounter % submeshColors.length];
            mesh.userData.submeshColor = subColor;

            const geometry = mesh.geometry;
            let meshPolyCount = 0;
            let meshVertexCount = 0;
            if (geometry) {
              const pos = geometry.attributes.position;
              const idx = geometry.index;
              if (idx) {
                meshPolyCount = Math.round(idx.count / 3);
                totalPolys += idx.count / 3;
              } else if (pos) {
                meshPolyCount = Math.round(pos.count / 3);
                totalPolys += pos.count / 3;
              }
              if (pos) {
                meshVertexCount = pos.count;
                totalVertices += pos.count;
                const triCount = idx ? idx.count / 3 : pos.count / 3;
                for (let i = 0; i < triCount; i++) {
                  const a = idx ? idx.getX(i * 3) : i * 3;
                  const b = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
                  const c = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
                  vA.fromBufferAttribute(pos, a);
                  vB.fromBufferAttribute(pos, b);
                  vC.fromBufferAttribute(pos, c);

                  cb.subVectors(vC, vB);
                  ab.subVectors(vA, vB);
                  cb.cross(ab);
                  totalSurfaceArea += cb.length() * 0.5;
                  totalSignedVolume += vA.dot(vB.cross(vC)) / 6.0;
                }
              }
            }

            const partName = mesh.name && mesh.name.trim() !== '' ? mesh.name : `Part_${submeshCounter + 1}`;
            submeshesList.push({
              id: mesh.uuid,
              name: partName,
              polyCount: meshPolyCount,
              vertexCount: meshVertexCount,
              visible: mesh.visible,
              color: subColor,
            });
            submeshCounter++;

            if (mesh.material) {
              if (Array.isArray(mesh.material)) {
                mesh.material.forEach((m) => materialsSet.add(m.uuid));
              } else {
                materialsSet.add(mesh.material.uuid);
              }
            }

            mesh.userData.originalMaterial = mesh.material;
            mesh.userData.originalPosition = mesh.position.clone();

            // Compute radial vector from bounding center for explode disassembly
            const childBox = new THREE.Box3().setFromObject(mesh);
            const childCenter = childBox.getCenter(new THREE.Vector3());
            const radial = childCenter.clone().sub(center);
            if (radial.lengthSq() < 0.001) {
              radial.set(
                Math.sin(mesh.id * 1.5),
                Math.abs(Math.cos(mesh.id * 2.1)) + 0.5,
                Math.cos(mesh.id * 1.5)
              );
            }
            mesh.userData.explodeVector = radial.normalize().multiplyScalar(1.25);
          }
        });

        group.add(object);

        if (cameraRef.current && controlsRef.current) {
          const maxDim = Math.max(size.x, size.y, size.z, 1.0);
          const fov = cameraRef.current.fov * (Math.PI / 180);
          const distance = Math.abs(maxDim / Math.sin(fov / 2)) * 0.95;
          cameraRef.current.position.set(distance * 0.9, distance * 0.7, distance * 1.1);
          controlsRef.current.target.set(0, size.y / 2, 0);
          controlsRef.current.update();
        }

        // Frame Orthographic Quad Cameras to Model Bounds
        if (topCameraRef.current && frontCameraRef.current && rightCameraRef.current) {
          const maxDim = Math.max(size.x, size.y, size.z, 1.0);
          const halfDim = (maxDim / 2) * 1.35;
          [topCameraRef.current, frontCameraRef.current, rightCameraRef.current].forEach((cam) => {
            cam.left = -halfDim;
            cam.right = halfDim;
            cam.top = halfDim;
            cam.bottom = -halfDim;
            cam.updateProjectionMatrix();
          });
          topCameraRef.current.position.set(0, maxDim * 3, 0);
          topCameraRef.current.lookAt(0, size.y / 2, 0);
          frontCameraRef.current.position.set(0, size.y / 2, maxDim * 3);
          frontCameraRef.current.lookAt(0, size.y / 2, 0);
          rightCameraRef.current.position.set(maxDim * 3, size.y / 2, 0);
          rightCameraRef.current.lookAt(0, size.y / 2, 0);
        }

        // Record baseline transformations for procedural levitation and pulse
        baseModelPosYRef.current = object.position.y;
        baseModelScaleRef.current.copy(object.scale);

        // Rigged animation clips handling
        clipsRef.current = gltf.animations || [];
        let clipNames: string[] = [];
        if (gltf.animations && gltf.animations.length > 0) {
          clipNames = gltf.animations.map((c, i) => c.name || `Clip ${i + 1}`);
          setAvailableClips(clipNames);
          setSelectedClipIndex(0);
          const mixer = new THREE.AnimationMixer(object);
          mixerRef.current = mixer;
          const action = mixer.clipAction(gltf.animations[0]);
          action.play();
          activeActionRef.current = action;
        } else {
          setAvailableClips([]);
          mixerRef.current = null;
          activeActionRef.current = null;
        }

        if (onStatsCalculated) {
          onStatsCalculated({
            polyCount: Math.round(totalPolys),
            vertexCount: Math.round(totalVertices),
            dimensions: {
              x: Number(size.x.toFixed(2)),
              y: Number(size.y.toFixed(2)),
              z: Number(size.z.toFixed(2)),
            },
            materialCount: materialsSet.size,
            surfaceArea: Number(totalSurfaceArea.toFixed(3)),
            volume: Number(Math.abs(totalSignedVolume).toFixed(4)),
            animationClips: clipNames,
            submeshes: submeshesList,
          });
        }

        applyShadingAndWireframe();
        setLoading(false);
      },
      undefined,
      (error) => {
        console.error('Failed to load 3D model:', error);
        setLoadError('Failed to load GLB model. Check network connection or file path.');
        setLoading(false);
      }
    );
  }, [modelUrl, importedModelUrl]);

  // Apply Shading Mode & Tab Mode
  const applyShadingAndWireframe = useCallback(() => {
    if (!modelGroupRef.current) return;

    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const origMat = mesh.userData.originalMaterial;

        // If in UV Editing tab, apply UV grid texture
        if (activeTab === 'uv') {
          // Procedural checkerboard canvas texture
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(0, 0, 128, 128);
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(0, 0, 64, 64);
            ctx.fillRect(64, 64, 64, 64);
          }
          const tex = new THREE.CanvasTexture(canvas);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(4, 4);
          mesh.material = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.5,
            wireframe: options.wireframe,
          });
          return;
        }

        // If non-default diagnostic shading mode is selected, prioritize it over material presets
        if (options.shadingMode === 'clay') {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xc4c9d4,
            roughness: 0.65,
            metalness: 0.1,
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'normals') {
          mesh.material = new THREE.MeshNormalMaterial({
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'face-orientation') {
          // Diagnostic Blender-style Face Orientation: Blue for front-facing, Crimson Red for inverted/back-facing
          mesh.material = new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            wireframe: options.wireframe,
            vertexShader: `
              varying vec3 vNormal;
              varying vec3 vViewPosition;
              void main() {
                vNormal = normalize(normalMatrix * normal);
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                vViewPosition = -mvPosition.xyz;
                gl_Position = projectionMatrix * mvPosition;
              }
            `,
            fragmentShader: `
              varying vec3 vNormal;
              varying vec3 vViewPosition;
              void main() {
                vec3 n = normalize(vNormal);
                float light = clamp(dot(n, normalize(vec3(0.4, 0.7, 0.9))), 0.25, 1.0);
                if (gl_FrontFacing) {
                  // Healthy front face: Studio Cyan/Blue (#0284c7)
                  vec3 blue = vec3(0.008, 0.518, 0.780);
                  gl_FragColor = vec4(blue * (0.6 + 0.4 * light), 1.0);
                } else {
                  // Inverted back face: Warning Crimson Red (#ef4444)
                  vec3 red = vec3(0.937, 0.267, 0.267);
                  gl_FragColor = vec4(red * (0.65 + 0.35 * light), 1.0);
                }
              }
            `,
          });
        } else if (options.shadingMode === 'curvature') {
          // Mean surface curvature heatmap: Slate navy planar -> Cyan fillets -> Amber/Gold ridges
          mesh.material = new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            wireframe: options.wireframe,
            vertexShader: `
              varying vec3 vNormal;
              void main() {
                vNormal = normalize(normalMatrix * normal);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              varying vec3 vNormal;
              void main() {
                vec3 dx = dFdx(vNormal);
                vec3 dy = dFdy(vNormal);
                float curvature = clamp((length(dx) + length(dy)) * 9.0, 0.0, 1.0);
                vec3 cLow = vec3(0.06, 0.09, 0.16);
                vec3 cMid = vec3(0.02, 0.60, 0.85);
                vec3 cHigh = vec3(0.96, 0.62, 0.04);
                vec3 col = curvature < 0.4
                  ? mix(cLow, cMid, curvature / 0.4)
                  : mix(cMid, cHigh, (curvature - 0.4) / 0.6);
                gl_FragColor = vec4(col, 1.0);
              }
            `,
          });
        } else if (options.shadingMode === 'wireframe') {
          mesh.material = new THREE.MeshBasicMaterial({
            color: 0x00f0ff,
            wireframe: true,
          });
        } else if (options.shadingMode === 'albedo') {
          const baseColor = origMat?.color ? origMat.color.clone() : new THREE.Color(0xffffff);
          const map = origMat?.map || null;
          mesh.material = new THREE.MeshBasicMaterial({
            color: baseColor,
            map: map,
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'roughness') {
          const r = origMat?.roughness !== undefined ? origMat.roughness : 0.5;
          mesh.material = new THREE.MeshBasicMaterial({
            color: new THREE.Color(r, r, r),
            map: origMat?.roughnessMap || null,
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'metalness') {
          const m = origMat?.metalness !== undefined ? origMat.metalness : 0.0;
          mesh.material = new THREE.MeshBasicMaterial({
            color: new THREE.Color(m, m, m),
            map: origMat?.metalnessMap || null,
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'matcap') {
          if (!matcapTextureRef.current) {
            matcapTextureRef.current = createProceduralMatcapTexture();
          }
          mesh.material = new THREE.MeshMatcapMaterial({
            matcap: matcapTextureRef.current,
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'depth') {
          mesh.material = new THREE.MeshDepthMaterial({
            wireframe: options.wireframe,
          });
        } else if (options.shadingMode === 'submesh-id') {
          const col = mesh.userData.submeshColor || '#0284c7';
          mesh.material = new THREE.MeshStandardMaterial({
            color: new THREE.Color(col),
            roughness: 0.55,
            metalness: 0.15,
            wireframe: options.wireframe,
          });
        } else if (options.materials && options.materials.preset !== 'default') {
          const mat = options.materials;
          const isGlass = mat.preset === 'frosted-glass' || mat.preset === 'emerald-gem';
          const physicalMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(mat.color),
            metalness: mat.metalness,
            roughness: mat.roughness,
            clearcoat: mat.clearcoat,
            clearcoatRoughness: 0.1,
            transmission: mat.transmission ?? (mat.preset === 'frosted-glass' ? 0.92 : mat.preset === 'emerald-gem' ? 0.85 : 0),
            ior: mat.ior ?? (mat.preset === 'frosted-glass' ? 1.52 : mat.preset === 'emerald-gem' ? 1.6 : 1.5),
            thickness: isGlass || (mat.transmission && mat.transmission > 0) ? 1.2 : 0,
            wireframe: options.wireframe,
          });
          if (mat.emissiveIntensity > 0) {
            physicalMat.emissive = new THREE.Color(mat.emissiveColor || '#000000');
            physicalMat.emissiveIntensity = mat.emissiveIntensity;
          }
          if (mat.proceduralPattern && mat.proceduralPattern !== 'none') {
            const patTex = getProceduralPatternTexture(mat.proceduralPattern);
            if (patTex) {
              physicalMat.map = patTex;
              physicalMat.roughnessMap = patTex;
            }
          }
          mesh.material = physicalMat;
        } else {
          if (origMat) {
            mesh.material = origMat;
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m: any) => {
                if ('wireframe' in m) m.wireframe = options.wireframe;
              });
            } else {
              if ('wireframe' in mesh.material) {
                (mesh.material as any).wireframe = options.wireframe;
              }
            }
          }
        }
      }
    });
  }, [options.shadingMode, options.wireframe, activeTab, options.materials]);

  useEffect(() => {
    applyShadingAndWireframe();
  }, [applyShadingAndWireframe]);

  // Synchronize submesh visibility from Outliner
  useEffect(() => {
    if (!modelGroupRef.current) return;
    const hiddenSet = new Set(options.hiddenSubmeshIds || []);
    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.visible = !hiddenSet.has(child.uuid);
      }
    });
  }, [options.hiddenSubmeshIds]);

  // Focus camera on selected submesh from Outliner
  useEffect(() => {
    if (!options.focusSubmeshId || !modelGroupRef.current || !cameraRef.current || !controlsRef.current) return;
    const targetId = options.focusSubmeshId.id;
    let targetMesh: THREE.Mesh | null = null;
    modelGroupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.uuid === targetId) {
        targetMesh = child as THREE.Mesh;
      }
    });

    if (targetMesh) {
      const box = new THREE.Box3().setFromObject(targetMesh);
      const submeshCenter = box.getCenter(new THREE.Vector3());
      const submeshSize = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(submeshSize.x, submeshSize.y, submeshSize.z, 0.5);
      const fov = cameraRef.current.fov * (Math.PI / 180);
      const dist = Math.abs(maxDim / Math.sin(fov / 2)) * 1.25;

      const offset = new THREE.Vector3(dist * 0.7, dist * 0.5, dist * 0.9);
      const newPos = submeshCenter.clone().add(offset);
      animateCameraTo(newPos, submeshCenter);
    }
  }, [options.focusSubmeshId, animateCameraTo]);

  return (
    <div className={`relative w-full h-full overflow-hidden select-none flex flex-col bg-[#0c0e14] ${className}`}>
      {/* 1. TOP MIXAR STUDIO WORKSPACE HEADER STRIP */}
      <div className="h-10 px-4 bg-slate-950/95 border-b border-slate-800/80 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-1.5 text-xs">
          {/* Zen Mode Button */}
          <button
            onClick={onToggleZenMode}
            className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1 ${
              isZenMode ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle Zen Mode (Fullscreen Viewport)"
          >
            {isZenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>Zen Mode</span>
          </button>

          {/* Modeling tab */}
          <button
            onClick={() => setActiveTab('modeling')}
            className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-all ${
              activeTab === 'modeling'
                ? 'bg-lime-500 text-slate-950 shadow-md shadow-lime-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Modeling
          </button>

          {/* UV Editing tab */}
          <button
            onClick={() => setActiveTab('uv')}
            className={`px-3 py-1 rounded-md transition-colors ${
              activeTab === 'uv' ? 'bg-sky-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            UV Editing
          </button>

          {/* Texturing tab */}
          <button
            onClick={() => setActiveTab('texturing')}
            className={`px-3 py-1 rounded-md transition-colors ${
              activeTab === 'texturing' ? 'bg-indigo-500 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Texturing
          </button>

          {/* Quad CAD Viewport Toggle */}
          <button
            onClick={() => setIsQuadView(!isQuadView)}
            className={`px-3 py-1 rounded-md transition-all flex items-center gap-1.5 ${
              isQuadView
                ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle Quad View CAD Viewports (Top, Perspective, Front, Right) [V]"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Quad CAD</span>
          </button>
        </div>

        {/* Action strip with Object Mode, Add, Global, Options */}
        <div className="flex items-center gap-2 text-xs text-slate-400">
          {(importedName || assetTitle) && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-medium text-slate-200">
              <Box className={`w-3 h-3 ${importedName ? 'text-indigo-400' : 'text-lime-400'}`} />
              <span>{importedName ? `Imported: ${importedName}` : assetTitle}</span>
            </div>
          )}

          {/* Import Local 3D Model Button */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-200 hover:text-indigo-300 hover:border-indigo-500/40 transition-colors"
            title="Import Local 3D Model (.GLB or .GLTF)"
          >
            <UploadCloud className="w-3 h-3 text-indigo-400" />
            <span>Import</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            accept=".glb,.gltf"
            onChange={(e) => {
              if (e.target.files?.[0]) handleFileUpload(e.target.files[0]);
            }}
            className="hidden"
          />

          {/* Object Mode Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowModeMenu(!showModeMenu)}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-200 hover:text-white"
            >
              <Box className="w-3.5 h-3.5 text-lime-400" />
              <span className="font-medium">{objectMode}</span>
              <ChevronDown className="w-3 h-3 text-slate-500" />
            </button>
            {showModeMenu && (
              <div className="absolute left-0 top-full mt-1 w-36 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-1 z-40 flex flex-col gap-0.5 text-xs">
                {(['Object Mode', 'Edit Mode', 'Sculpt Mode'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setObjectMode(m);
                      setShowModeMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left text-xs ${
                      objectMode === m ? 'bg-lime-500/20 text-lime-400 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Add Primitive Mesh Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowAddMenu(!showAddMenu)}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-200 hover:text-white"
            >
              <Plus className="w-3 h-3 text-cyan-400" />
              <span>Add</span>
              <ChevronDown className="w-3 h-3 text-slate-500" />
            </button>

            {showAddMenu && (
              <div className="absolute left-0 top-full mt-1 w-40 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-1.5 z-40 flex flex-col gap-1 text-xs">
                <span className="text-[10px] font-bold uppercase text-slate-500 px-2 py-0.5">3D Primitives</span>
                <button
                  onClick={() => handleAddPrimitive('cube')}
                  className="px-2.5 py-1 rounded-lg text-left hover:bg-slate-800 text-slate-200"
                >
                  Cube
                </button>
                <button
                  onClick={() => handleAddPrimitive('sphere')}
                  className="px-2.5 py-1 rounded-lg text-left hover:bg-slate-800 text-slate-200"
                >
                  Sphere
                </button>
                <button
                  onClick={() => handleAddPrimitive('cylinder')}
                  className="px-2.5 py-1 rounded-lg text-left hover:bg-slate-800 text-slate-200"
                >
                  Cylinder
                </button>
                <button
                  onClick={() => handleAddPrimitive('torus')}
                  className="px-2.5 py-1 rounded-lg text-left hover:bg-slate-800 text-slate-200"
                >
                  Torus
                </button>
              </div>
            )}
          </div>

          <div className="w-px h-4 bg-slate-800 mx-1 hidden sm:block" />

          {/* Global / Local Coordinate Space */}
          <button
            onClick={() => setCoordSystem(coordSystem === 'Global' ? 'Local' : 'Global')}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-200"
            title="Toggle Coordinate Space (Global / Local)"
          >
            <span>{coordSystem}</span>
          </button>

          {/* Options Dropdown for Exports */}
          <div className="relative">
            <button
              onClick={() => setShowDownloadMenu(!showDownloadMenu)}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-200 hover:text-white transition-colors text-[11px]"
            >
              <span>Export</span>
              <ChevronDown className="w-3 h-3 text-slate-500" />
            </button>

            {showDownloadMenu && (
              <div className="absolute right-0 top-full mt-1 w-52 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-2 z-40 flex flex-col gap-1 text-xs text-slate-300">
                {assetId && (
                  <>
                    <span className="text-[10px] uppercase font-bold text-slate-500 px-2 py-1">Stored 3D Asset</span>
                    <a
                      href={api.getDownloadUrl(assetId, 'glb')}
                      download={`${assetId}.glb`}
                      className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-cyan-300"
                    >
                      <span className="font-semibold">GLB</span>
                      <span className="text-[10px] text-slate-500">glTF Binary</span>
                    </a>
                    <a
                      href={api.getDownloadUrl(assetId, 'obj')}
                      download={`${assetId}.obj`}
                      className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-slate-100"
                    >
                      <span className="font-semibold">OBJ</span>
                      <span className="text-[10px] text-slate-500">Wavefront</span>
                    </a>
                    <a
                      href={api.getDownloadUrl(assetId, 'stl')}
                      download={`${assetId}.stl`}
                      className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-slate-100"
                    >
                      <span className="font-semibold">STL</span>
                      <span className="text-[10px] text-slate-500">3D Printing</span>
                    </a>
                    <div className="w-full h-px bg-slate-800 my-0.5" />
                    <a
                      href={api.getBundleUrl(assetId)}
                      download={`PolyGen_${assetId}_bundle.zip`}
                      className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 transition-colors font-medium"
                    >
                      <div className="flex items-center gap-1.5">
                        <Archive className="w-3.5 h-3.5 text-amber-400" />
                        <span>Bundle (.ZIP)</span>
                      </div>
                      <span className="text-[9px] text-amber-400 font-mono">ALL</span>
                    </a>
                    <div className="w-full h-px bg-slate-800 my-0.5" />
                  </>
                )}
                <span className="text-[10px] uppercase font-bold text-cyan-400 px-2 py-1">Export Live Viewport Scene</span>
                <button
                  onClick={() => {
                    handleClientExport('glb');
                    setShowDownloadMenu(false);
                  }}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-cyan-300 text-left cursor-pointer"
                >
                  <span className="font-semibold">Live GLB</span>
                  <span className="text-[9px] text-cyan-400">Client Gen</span>
                </button>
                <button
                  onClick={() => {
                    handleClientExport('obj');
                    setShowDownloadMenu(false);
                  }}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-cyan-300 text-left cursor-pointer"
                >
                  <span className="font-semibold">Live OBJ</span>
                  <span className="text-[9px] text-slate-500">Wavefront</span>
                </button>
                <button
                  onClick={() => {
                    handleClientExport('stl');
                    setShowDownloadMenu(false);
                  }}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 hover:text-cyan-300 text-left cursor-pointer"
                >
                  <span className="font-semibold">Live STL</span>
                  <span className="text-[9px] text-slate-500">3D Print</span>
                </button>
              </div>
            )}
          </div>

          {/* Viewport 4K Snapshot Button */}
          <button
            onClick={handleCaptureSnapshot}
            className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-200 hover:text-amber-300 hover:border-amber-500/40 transition-colors text-[11px]"
            title="Capture Viewport Screenshot (.PNG)"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Render PNG</span>
          </button>

          {/* Record 360 Turntable Video */}
          <button
            onClick={handleRecordVideo}
            disabled={isRecording}
            className={`flex items-center gap-1 px-2.5 py-0.5 rounded border transition-all text-[11px] ${
              isRecording
                ? 'border-rose-500 text-rose-300 bg-rose-950/60 shadow-md shadow-rose-950/50'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:text-rose-400 hover:border-rose-500/40'
            }`}
            title="Record 360° Turntable Video (.WebM)"
          >
            {isRecording ? (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping inline-block" />
            ) : (
              <Video className="w-3.5 h-3.5 text-rose-400" />
            )}
            <span className="hidden sm:inline">
              {isRecording ? `Recording ${recordProgress}%` : '360° Video'}
            </span>
          </button>
        </div>
      </div>

      {/* 2. MAIN 3D VIEWPORT CONTAINER (With Drag & Drop Support) */}
      <div 
        className="flex-1 relative w-full h-full min-h-0 overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.[0]) {
            handleFileUpload(e.dataTransfer.files[0]);
          }
        }}
      >
        <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Quad CAD Viewport HUD Crosshairs & Axis Labels */}
        {isQuadView && (
          <div className="absolute inset-0 pointer-events-none z-10 flex flex-col justify-between">
            {/* Dividing Crosshairs */}
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-500/25 shadow-sm" />
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-500/25 shadow-sm" />

            {/* Top Row Labels */}
            <div className="flex items-center justify-between p-3 text-[10px] font-mono font-bold tracking-wider">
              <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-500/40 text-cyan-300 backdrop-blur-sm">
                TOP (X/Z Ortho)
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-amber-500/40 text-amber-300 backdrop-blur-sm">
                3D PERSPECTIVE (Orbit)
              </span>
            </div>

            {/* Bottom Row Labels */}
            <div className="flex items-center justify-between p-3 text-[10px] font-mono font-bold tracking-wider pb-16">
              <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-500/40 text-cyan-300 backdrop-blur-sm">
                FRONT (X/Y Ortho)
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-500/40 text-cyan-300 backdrop-blur-sm">
                RIGHT (Y/Z Ortho)
              </span>
            </div>
          </div>
        )}

        {/* Drag & Drop Visual Overlay */}
        {isDragOver && (
          <div className="absolute inset-4 z-40 rounded-2xl border-2 border-dashed border-indigo-400 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center gap-3 animate-fadeIn">
            <UploadCloud className="w-12 h-12 text-indigo-400 animate-bounce" />
            <span className="text-base font-bold text-white">Drop your .GLB or .GLTF 3D model here</span>
            <span className="text-xs text-slate-400">Instantly inspects topology, geometry bounds, and applies PBR shaders</span>
          </div>
        )}

        {/* VIEWPORT HOTKEY & MODE HUD */}
        <div className="absolute top-4 left-20 z-20 hidden md:flex items-center gap-2 px-3 py-1 bg-slate-950/85 backdrop-blur-md border border-slate-800/80 rounded-xl text-[10px] text-slate-400 font-mono shadow-xl">
          <span className="text-cyan-400 font-bold uppercase tracking-wider">{activeTool}</span>
          <span className="text-slate-700">|</span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">G</kbd> Move
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">R</kbd> Rotate
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">S</kbd> Scale
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">E</kbd> Explode
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">X</kbd> Slice
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">M</kbd> Measure
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">A</kbd> Pin
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">C</kbd> {options.cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}
          </span>
          <span className="text-slate-300 flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[9px] text-slate-200 border border-slate-700 font-mono">Space</kbd> Spin
          </span>
        </div>

        {/* LEFT FLOATING MIXAR TOOLBAR */}
        <div className="absolute left-4 top-4 z-20 flex flex-col gap-1 p-1 bg-slate-950/85 backdrop-blur-md border border-slate-800/80 rounded-xl shadow-2xl text-slate-400">
          <button
            onClick={() => handleToolClick('select')}
            title="Box Select (Toggle Bounding Box) [Q]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'select'
                ? 'bg-lime-500 text-slate-950 font-bold shadow-md shadow-lime-500/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <MousePointer className="w-4 h-4" />
            <span className="text-[8px]">Select</span>
          </button>

          <button
            onClick={() => handleToolClick('move')}
            title="Translate / Move Object [G]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'move'
                ? 'bg-lime-500 text-slate-950 font-bold shadow-md shadow-lime-500/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Move className="w-4 h-4" />
            <span className="text-[8px]">Move</span>
          </button>

          <button
            onClick={() => handleToolClick('rotate')}
            title="Rotate Object [R]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'rotate'
                ? 'bg-lime-500 text-slate-950 font-bold shadow-md shadow-lime-500/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[8px]">Rotate</span>
          </button>

          <button
            onClick={() => handleToolClick('scale')}
            title="Scale Object [S]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'scale'
                ? 'bg-lime-500 text-slate-950 font-bold shadow-md shadow-lime-500/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span className="text-[8px]">Scale</span>
          </button>

          <button
            onClick={() => handleToolClick('explode')}
            title="Explode / Disassemble Submeshes [E]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'explode'
                ? 'bg-amber-400 text-slate-950 font-bold shadow-md shadow-amber-400/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="text-[8px]">Explode</span>
          </button>

          <button
            onClick={() => handleToolClick('section')}
            title="CAD Cross-Section Slice [X]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'section' || options.clipping?.enabled
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Scissors className="w-4 h-4" />
            <span className="text-[8px]">Section</span>
          </button>

          <button
            onClick={() => handleToolClick('transform')}
            title="Reset Position / Rotation to Origin"
            className="p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] hover:bg-slate-800 hover:text-slate-200"
          >
            <Sliders className="w-4 h-4" />
            <span className="text-[8px]">Reset</span>
          </button>

          <button
            onClick={() => handleToolClick('measure')}
            title="Surface Caliper & Dimensions [M]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              showDimensions || activeTool === 'measure'
                ? 'bg-lime-500 text-slate-950 font-bold'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Ruler className="w-4 h-4" />
            <span className="text-[8px]">Measure</span>
          </button>

          <button
            onClick={() => handleToolClick('annotate')}
            title="Surface 3D Pinpoint Annotations [A]"
            className={`p-2 rounded-lg transition-all flex flex-col items-center gap-0.5 text-[9px] ${
              activeTool === 'annotate'
                ? 'bg-amber-400 text-slate-950 font-bold shadow-md shadow-amber-400/20'
                : 'hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span className="text-[8px]">Pinpoint</span>
          </button>
        </div>

        {/* CROSS-SECTION CAD SLICING OVERLAY */}
        {activeTool === 'section' && (
          <div className="absolute left-20 top-24 z-20 p-3 rounded-2xl bg-slate-950/95 border border-cyan-500/50 text-xs font-mono text-cyan-300 backdrop-blur-md shadow-2xl flex flex-col gap-2.5 w-64 animate-fadeIn">
            <div className="flex items-center justify-between">
              <span className="text-white font-sans font-semibold flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-cyan-400" />
                CAD Cross-Section Slice
              </span>
              <button
                onClick={() =>
                  onOptionsChange?.({
                    ...options,
                    clipping: {
                      enabled: !options.clipping?.enabled,
                      axis: options.clipping?.axis || 'y',
                      offset: options.clipping?.offset ?? 0.8,
                      inverted: Boolean(options.clipping?.inverted),
                      showPlane: options.clipping?.showPlane ?? true,
                    },
                  })
                }
                className={`px-2 py-0.5 rounded text-[10px] font-sans font-semibold uppercase tracking-wider transition-colors ${
                  options.clipping?.enabled
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {options.clipping?.enabled ? 'Active' : 'Off'}
              </button>
            </div>

            {/* Slicing Axis Selector: X / Y / Z */}
            <div className="flex items-center gap-1.5 font-sans">
              <span className="text-[10px] text-slate-400 mr-1">Axis:</span>
              {(['x', 'y', 'z'] as const).map((ax) => (
                <button
                  key={ax}
                  onClick={() =>
                    onOptionsChange?.({
                      ...options,
                      clipping: {
                        enabled: true,
                        axis: ax,
                        offset: options.clipping?.offset ?? 0.8,
                        inverted: Boolean(options.clipping?.inverted),
                        showPlane: options.clipping?.showPlane ?? true,
                      },
                    })
                  }
                  className={`flex-1 py-1 rounded-lg text-xs font-mono uppercase font-bold transition-all ${
                    (options.clipping?.axis || 'y') === ax
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                      : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {ax}
                </button>
              ))}
            </div>

            {/* Offset Slider */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Slice Offset</span>
                <span className="font-mono text-cyan-400 font-bold">
                  {(options.clipping?.offset ?? 0.8).toFixed(2)}m
                </span>
              </div>
              <input
                type="range"
                min={-3}
                max={3}
                step={0.05}
                value={options.clipping?.offset ?? 0.8}
                onChange={(e) =>
                  onOptionsChange?.({
                    ...options,
                    clipping: {
                      enabled: true,
                      axis: options.clipping?.axis || 'y',
                      offset: Number(e.target.value),
                      inverted: Boolean(options.clipping?.inverted),
                      showPlane: options.clipping?.showPlane ?? true,
                    },
                  })
                }
                className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
              />
            </div>

            {/* Invert & Guide Options */}
            <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px] font-sans">
              <button
                onClick={() =>
                  onOptionsChange?.({
                    ...options,
                    clipping: {
                      enabled: true,
                      axis: options.clipping?.axis || 'y',
                      offset: options.clipping?.offset ?? 0.8,
                      inverted: !options.clipping?.inverted,
                      showPlane: options.clipping?.showPlane ?? true,
                    },
                  })
                }
                className="text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1"
              >
                <span>Flip Normal</span>
                <span className="font-mono text-cyan-400">
                  {options.clipping?.inverted ? '[Inverted]' : '[Normal]'}
                </span>
              </button>
              <button
                onClick={() =>
                  onOptionsChange?.({
                    ...options,
                    clipping: {
                      enabled: true,
                      axis: options.clipping?.axis || 'y',
                      offset: options.clipping?.offset ?? 0.8,
                      inverted: Boolean(options.clipping?.inverted),
                      showPlane: !(options.clipping?.showPlane ?? true),
                    },
                  })
                }
                className="text-slate-400 hover:text-white transition-colors"
              >
                {options.clipping?.showPlane ?? true ? 'Hide Plane' : 'Show Plane'}
              </button>
            </div>
          </div>
        )}

        {/* EXPLODE SUBMESH SLIDER OVERLAY */}
        {activeTool === 'explode' && (
          <div className="absolute left-20 top-20 z-20 p-3 rounded-2xl bg-slate-950/95 border border-amber-500/50 text-xs font-mono text-amber-300 backdrop-blur-md shadow-2xl flex flex-col gap-2 w-56">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-sans font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                Explode Assembly
              </span>
              <span className="font-bold text-amber-400">{Math.round(effectiveExplode * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={effectiveExplode}
              onChange={(e) => {
                const val = Number(e.target.value);
                setLocalExplode(val);
                onExplodeChange?.(val);
              }}
              className="w-full accent-amber-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-500 font-sans">
              <span>Packed</span>
              <button
                onClick={() => {
                  setLocalExplode(0);
                  onExplodeChange?.(0);
                }}
                className="text-amber-400/80 hover:text-amber-300 font-medium cursor-pointer"
              >
                Reset (0%)
              </button>
              <span>Disassembled</span>
            </div>
          </div>
        )}

        {/* DIMENSIONS CALLOUT OVERLAY (when Measure tool active) */}
        {showDimensions && (
          <div className="absolute left-20 top-4 z-20 p-2.5 rounded-xl bg-slate-950/90 border border-lime-500/40 text-xs font-mono text-lime-400 backdrop-blur-md shadow-2xl flex flex-col gap-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Mesh Bounding Bounds</span>
            <span>X (Width):  {liveBounds.x} m</span>
            <span>Y (Height): {liveBounds.y} m</span>
            <span>Z (Depth):  {liveBounds.z} m</span>
          </div>
        )}

        {/* CALIPER 3D SURFACE MEASUREMENT OVERLAY */}
        {activeTool === 'measure' && (
          <div className="absolute left-20 top-24 z-20 p-3 rounded-2xl bg-slate-950/95 border border-cyan-500/50 text-xs font-mono text-cyan-300 backdrop-blur-md shadow-2xl flex flex-col gap-2.5 w-72 animate-fadeIn">
            <div className="flex items-center justify-between">
              <span className="text-white font-sans font-semibold flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
                3D Surface Caliper
              </span>
              <button
                onClick={() => {
                  setMeasurePointA(null);
                  setMeasurePointB(null);
                  measurePointARef.current = null;
                  measurePointBRef.current = null;
                  setLocalMeasurement(null);
                  onMeasurementChange?.(null);
                }}
                className="px-2 py-0.5 rounded text-[10px] font-sans font-semibold bg-slate-800 text-slate-300 hover:bg-rose-950 hover:text-rose-300 border border-slate-700 hover:border-rose-500/50 transition-colors"
              >
                Clear
              </button>
            </div>

            <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
              Click two points directly on the 3D model surface to measure Euclidean distance and coordinate deltas.
            </p>

            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-sans">Point A:</span>
                <span className="text-cyan-400 font-mono">
                  {effectiveMeasurement?.pointA
                    ? `[${effectiveMeasurement.pointA.map((v) => v.toFixed(2)).join(', ')}]`
                    : 'Click surface...'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-sans">Point B:</span>
                <span className="text-amber-400 font-mono">
                  {effectiveMeasurement?.pointB
                    ? `[${effectiveMeasurement.pointB.map((v) => v.toFixed(2)).join(', ')}]`
                    : effectiveMeasurement?.pointA
                    ? 'Click 2nd point...'
                    : 'Waiting for Point A'}
                </span>
              </div>

              {effectiveMeasurement?.distance != null && (
                <div className="mt-2 p-2 rounded-xl bg-cyan-950/40 border border-cyan-500/40 flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 font-sans font-medium text-[11px]">Surface Distance:</span>
                    <span className="text-cyan-300 font-bold text-sm">
                      {effectiveMeasurement.distance.toFixed(3)} m
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center justify-between">
                    <span>Millimeters:</span>
                    <span className="font-semibold text-slate-200">
                      {(effectiveMeasurement.distance * 1000).toFixed(1)} mm
                    </span>
                  </div>
                  {effectiveMeasurement.delta && (
                    <div className="text-[10px] text-slate-500 font-mono flex items-center gap-2 pt-1 border-t border-cyan-900/40">
                      <span>ΔX: {effectiveMeasurement.delta.x.toFixed(2)}</span>
                      <span>ΔY: {effectiveMeasurement.delta.y.toFixed(2)}</span>
                      <span>ΔZ: {effectiveMeasurement.delta.z.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3D SURFACE ANNOTATIONS CONTROLLER OVERLAY */}
        {activeTool === 'annotate' && (
          <div className="absolute left-20 top-24 z-20 p-3 rounded-2xl bg-slate-950/95 border border-amber-500/50 text-xs font-mono text-amber-300 backdrop-blur-md shadow-2xl flex flex-col gap-2.5 w-72 animate-fadeIn">
            <div className="flex items-center justify-between">
              <span className="text-white font-sans font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                3D Pinpoint Hotspots
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-sans font-semibold bg-amber-950/60 border border-amber-500/40 text-amber-300">
                {effectiveAnnotations.length} pinned
              </span>
            </div>

            <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
              Click any mesh surface to pin an inspection marker. Click a pin to focus camera.
            </p>

            {effectiveAnnotations.length > 0 && (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {effectiveAnnotations.map((ann, idx) => (
                  <div
                    key={ann.id}
                    onClick={() => handleFocusAnnotation(ann)}
                    className={`p-2 rounded-xl border text-[11px] cursor-pointer transition-all flex items-center justify-between ${
                      selectedAnnotationId === ann.id
                        ? 'bg-amber-950/40 border-amber-500/60 text-amber-200'
                        : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 font-bold text-[10px] flex items-center justify-center font-sans">
                        {idx + 1}
                      </span>
                      <div className="flex flex-col">
                        <span className="font-sans font-semibold">{ann.title}</span>
                        <span className="text-[10px] text-slate-400">{ann.comment}</span>
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = effectiveAnnotations.filter((a) => a.id !== ann.id);
                        setLocalAnnotations(next);
                        onAnnotationsChange?.(next);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-rose-400 transition-colors"
                      title="Delete Pin"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FLOATING 2D SCREEN-SPACE ANNOTATION BADGES */}
        {projectedAnnotations.map((p) => {
          if (!p.visible) return null;
          const isSel = p.id === selectedAnnotationId;
          const ann = effectiveAnnotations.find((a) => a.id === p.id);
          return (
            <div
              key={p.id}
              style={{
                position: 'absolute',
                left: `${p.x}px`,
                top: `${p.y}px`,
                transform: 'translate(-50%, -100%)',
                pointerEvents: 'auto',
              }}
              className="z-20 group cursor-pointer"
              onClick={() => ann && handleFocusAnnotation(ann)}
            >
              <div
                className={`relative flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-sans font-bold shadow-lg transition-all ${
                  isSel
                    ? 'bg-amber-400 text-slate-950 scale-110 shadow-amber-500/50 ring-2 ring-amber-300'
                    : 'bg-slate-950/90 text-cyan-300 border border-cyan-500/50 hover:bg-cyan-500 hover:text-slate-950'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>{p.index}</span>
                {/* Tooltip on Hover */}
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:flex flex-col items-center pointer-events-none whitespace-nowrap z-30">
                  <div className="px-2 py-1 rounded-md bg-slate-950 border border-slate-800 text-[10px] text-slate-200 shadow-xl">
                    <span className="font-semibold text-amber-400">{p.title}</span>
                    {ann?.comment && <span className="block text-slate-400">{ann.comment}</span>}
                  </div>
                  <div className="w-2 h-2 bg-slate-950 rotate-45 border-r border-b border-slate-800 -mt-1" />
                </div>
              </div>
              <div className="w-1.5 h-1.5 bg-amber-400 rounded-full mx-auto mt-0.5 animate-ping opacity-75" />
            </div>
          );
        })}

        {/* TOP-RIGHT 3D ORIENTATION GIZMO (X/Y/Z) & CAMERA BOOKMARKS */}
        <div className="absolute right-4 top-4 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {/* Keyboard Shortcuts Guide Toggle */}
            <button
              onClick={() => setShowShortcuts((prev) => !prev)}
              className={`px-2 py-1.5 rounded-xl border flex items-center gap-1 text-[10px] font-semibold backdrop-blur-md shadow-xl transition-all ${
                showShortcuts
                  ? 'bg-cyan-950/80 border-cyan-500/70 text-cyan-300'
                  : 'bg-slate-950/80 border-slate-800/80 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
              title="3D Viewport Keyboard Shortcuts [?]"
            >
              <Keyboard className="w-3 h-3 text-cyan-400" />
            </button>

            {/* Real-Time WebGL GPU Profiler Toggle */}
            <button
              onClick={() => setShowProfiler((prev) => !prev)}
              className={`px-2 py-1.5 rounded-xl border flex items-center gap-1 text-[10px] font-semibold backdrop-blur-md shadow-xl transition-all ${
                showProfiler
                  ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-300'
                  : 'bg-slate-950/80 border-slate-800/80 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
              title="Toggle WebGL GPU Performance Profiler [P]"
            >
              <Activity className="w-3 h-3 text-emerald-400" />
              <span className="hidden sm:inline">GPU</span>
            </button>

            {/* Camera Bookmarks Flyout Toggle */}
            <button
              onClick={() => setShowBookmarksPanel((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[10px] font-semibold backdrop-blur-md shadow-xl transition-all ${
                showBookmarksPanel
                  ? 'bg-amber-950/80 border-amber-500/70 text-amber-300'
                  : 'bg-slate-950/80 border-slate-800/80 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
              title="Camera Viewpoints & Saved Bookmarks"
            >
              <Bookmark className="w-3 h-3 text-amber-400" />
              <span>Views ({currentBookmarks.length})</span>
            </button>

            <div 
              onClick={() => handleSnapCamera('z')}
              title="Click to snap Front View (Z) [1]"
              className="relative w-16 h-16 bg-slate-950/80 border border-slate-800/80 rounded-2xl backdrop-blur-md p-1 shadow-2xl flex items-center justify-center cursor-pointer hover:border-slate-600 transition-colors"
            >
              <canvas ref={gizmoCanvasRef} width={60} height={60} className="pointer-events-none" />
            </div>
          </div>

          {/* Quick Snap Viewpoint Buttons */}
          <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800/80 rounded-xl p-1 backdrop-blur-md shadow-lg">
            <button
              onClick={() => handleSnapCamera('x')}
              title="Snap Right View (X) [3]"
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-red-400 hover:bg-slate-800 font-bold"
            >
              X
            </button>
            <button
              onClick={() => handleSnapCamera('y')}
              title="Snap Top View (Y) [2]"
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-green-400 hover:bg-slate-800 font-bold"
            >
              Y
            </button>
            <button
              onClick={() => handleSnapCamera('z')}
              title="Snap Front View (Z) [1]"
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-blue-400 hover:bg-slate-800 font-bold"
            >
              Z
            </button>
            <button
              onClick={() => handleSnapCamera('iso')}
              title="Snap Isometric 3D View [5]"
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-amber-400 hover:bg-slate-800 font-bold"
            >
              Iso
            </button>
            <button
              onClick={() => {
                const next = (options.cameraProjection || 'perspective') === 'perspective' ? 'orthographic' : 'perspective';
                onOptionsChange?.({ ...options, cameraProjection: next });
              }}
              title="Toggle Camera Projection: Perspective (3D Depth) vs Orthographic (CAD Technical View) [C]"
              className={`px-1.5 py-0.5 rounded border text-[9px] font-bold transition-all ${
                options.cameraProjection === 'orthographic'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-cyan-400 hover:bg-slate-800'
              }`}
            >
              {options.cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}
            </button>
            <button
              onClick={handleResetCamera}
              title="Auto-Fit Camera to Model Bounds [0]"
              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-slate-300 hover:bg-slate-800 font-bold"
            >
              Fit
            </button>
          </div>

          {/* Bookmarks Popover */}
          {showBookmarksPanel && (
            <div className="w-64 p-3 bg-slate-950/95 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl flex flex-col gap-2.5 z-30 animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                  Camera Viewpoints
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  Hotkeys 1-5, 0
                </span>
              </div>

              {/* Bookmark Save Action */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="Bookmark name..."
                  value={newBookmarkName}
                  onChange={(e) => setNewBookmarkName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSaveCurrentCameraBookmark(newBookmarkName.trim() || undefined);
                      setNewBookmarkName('');
                    }
                  }}
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  onClick={() => {
                    handleSaveCurrentCameraBookmark(newBookmarkName.trim() || undefined);
                    setNewBookmarkName('');
                  }}
                  className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] transition-colors shrink-0"
                  title="Bookmark current camera perspective"
                >
                  Save View
                </button>
              </div>

              {/* Saved Viewpoints List */}
              <div className="flex flex-col gap-1 max-h-48 overflow-y-auto pr-1">
                {currentBookmarks.map((bm, idx) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between p-1.5 rounded-xl bg-slate-900/60 border border-slate-800/80 hover:border-slate-700 transition-all text-[11px]"
                  >
                    <button
                      onClick={() => handleFlyToBookmark(bm)}
                      className="flex items-center gap-2 text-left truncate flex-1 text-slate-200 hover:text-amber-300"
                    >
                      <span className="w-4 h-4 rounded-full bg-slate-800 text-[9px] font-bold text-amber-400 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="truncate">
                        <div className="font-medium truncate">{bm.name}</div>
                        <div className="text-[9px] text-slate-500 font-mono">
                          [{bm.position[0]}, {bm.position[1]}, {bm.position[2]}]
                        </div>
                      </div>
                    </button>
                    {idx >= 3 && (
                      <button
                        onClick={() => handleDeleteBookmark(bm.id)}
                        className="text-slate-500 hover:text-red-400 p-1 ml-1 transition-colors"
                        title="Delete view bookmark"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Optical Lens & Perspective FOV Slider */}
              <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-300">Optical Lens FOV</span>
                  <span className="font-mono text-cyan-300 font-bold">
                    {options.cameraFov ?? 45}° ({Math.round(12 / Math.tan(((options.cameraFov ?? 45) * Math.PI) / 360))}mm)
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={95}
                  step={1}
                  value={options.cameraFov ?? 45}
                  onChange={(e) =>
                    onOptionsChange?.({
                      ...options,
                      cameraProjection: 'perspective',
                      cameraFov: Number(e.target.value),
                    })
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1 bg-slate-800 rounded-lg"
                />
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { label: 'Wide', fov: 72 },
                    { label: 'Std', fov: 45 },
                    { label: '50mm', fov: 32 },
                    { label: 'Tele', fov: 20 },
                  ].map((lens) => (
                    <button
                      key={lens.label}
                      onClick={() =>
                        onOptionsChange?.({
                          ...options,
                          cameraProjection: 'perspective',
                          cameraFov: lens.fov,
                        })
                      }
                      className={`py-0.5 rounded border text-[9px] font-mono transition-colors ${
                        (options.cameraFov ?? 45) === lens.fov
                          ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300 font-bold'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {lens.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3D BOUNDING CALIPER HUD OVERLAY */}
        {options.showDimensions && dimensionInfo && (
          <div className="absolute top-14 left-4 z-20 flex flex-col gap-1.5 p-3 rounded-2xl bg-slate-950/90 border border-slate-800/80 backdrop-blur-md text-xs shadow-2xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 gap-4">
              <span className="font-bold text-white flex items-center gap-1.5 text-[11px]">
                <Ruler className="w-3.5 h-3.5 text-amber-400" />
                3D Caliper Bounding Metric
              </span>
              <span className="text-[9px] text-slate-500 font-mono">[D] Toggle</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px] font-mono">
              <div className="p-1.5 rounded-lg bg-red-950/30 border border-red-500/40 text-red-300">
                <span className="text-slate-400 block text-[9px]">Width (X):</span>
                <span className="font-bold">{dimensionInfo.size.x}m</span>
              </div>
              <div className="p-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40 text-emerald-300">
                <span className="text-slate-400 block text-[9px]">Height (Y):</span>
                <span className="font-bold">{dimensionInfo.size.y}m</span>
              </div>
              <div className="p-1.5 rounded-lg bg-sky-950/30 border border-sky-500/40 text-sky-300">
                <span className="text-slate-400 block text-[9px]">Depth (Z):</span>
                <span className="font-bold">{dimensionInfo.size.z}m</span>
              </div>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800/60 flex items-center justify-between">
              <span>Centroid Pivot:</span>
              <span className="font-mono text-amber-300">
                [{dimensionInfo.center.x}, {dimensionInfo.center.y}, {dimensionInfo.center.z}]
              </span>
            </div>
          </div>
        )}

        {/* FLOATING BOTTOM TRIPO/MIXAR PILL UTILITY BAR */}
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 p-1.5 bg-slate-950/90 border border-slate-800/90 rounded-2xl shadow-2xl backdrop-blur-md text-xs text-slate-300">
          <button
            onClick={() => onOptionsChange?.({ ...options, wireframe: !options.wireframe })}
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.wireframe
                ? 'bg-cyan-950/80 border-cyan-500/60 text-cyan-300'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Wireframe</span>
          </button>

          <button
            onClick={() => onOptionsChange?.({ ...options, wireframeOverlay: !options.wireframeOverlay })}
            title="Toggle Wireframe Edge Overlay on Shaded Geometry"
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.wireframeOverlay
                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300 shadow-sm'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Edges</span>
          </button>

          <button
            onClick={() => onOptionsChange?.({ ...options, grid: !options.grid })}
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.grid
                ? 'bg-cyan-950/80 border-cyan-500/60 text-cyan-300'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Grid</span>
          </button>

          <button
            onClick={() => onOptionsChange?.({ ...options, autoRotate: !options.autoRotate })}
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.autoRotate
                ? 'bg-cyan-950/80 border-cyan-500/60 text-cyan-300'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCw className={`w-3.5 h-3.5 ${options.autoRotate ? 'animate-spin' : ''}`} />
            <span>360° Turntable</span>
          </button>

          <button
            onClick={() => onOptionsChange?.({ ...options, showDimensions: !options.showDimensions })}
            title="Toggle 3D Bounding Dimensions & Centroid Caliper [D]"
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.showDimensions
                ? 'bg-amber-950/80 border-amber-500/60 text-amber-300 shadow-sm'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Dimensions</span>
          </button>

          <button
            onClick={() => {
              const cur = options.postProcessing;
              const nextEnabled = !(cur?.enabled);
              onOptionsChange?.({
                ...options,
                postProcessing: {
                  enabled: nextEnabled,
                  bloomEnabled: cur ? cur.bloomEnabled : true,
                  bloomStrength: cur?.bloomStrength ?? 0.85,
                  bloomRadius: cur?.bloomRadius ?? 0.45,
                  bloomThreshold: cur?.bloomThreshold ?? 0.65,
                  filmGrain: cur?.filmGrain ?? false,
                  filmIntensity: cur?.filmIntensity ?? 0.3,
                  vignette: cur ? cur.vignette : true,
                  vignetteIntensity: cur?.vignetteIntensity ?? 0.45,
                  pixelated: cur?.pixelated ?? false,
                  pixelSize: cur?.pixelSize ?? 6,
                  fogEnabled: cur?.fogEnabled ?? false,
                  fogColor: cur?.fogColor ?? '#0c0e14',
                  fogDensity: cur?.fogDensity ?? 0.06,
                },
              });
            }}
            title="Toggle Real-Time WebGL Post-Processing FX (Bloom & Vignette)"
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${
              options.postProcessing?.enabled
                ? 'bg-fuchsia-950/80 border-fuchsia-500/60 text-fuchsia-300 shadow-sm shadow-fuchsia-900/30'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Post-FX</span>
          </button>

          {/* Key Light Orbit Slider */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-400">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={options.lightAngle ?? 45}
              onChange={(e) => onOptionsChange?.({ ...options, lightAngle: Number(e.target.value) })}
              className="w-16 accent-amber-400 cursor-pointer h-1 bg-slate-800 rounded-lg"
              title={`Sun Orbit Angle: ${options.lightAngle ?? 45}°`}
            />
            <span className="font-mono text-[10px] text-amber-300 w-6">{options.lightAngle ?? 45}°</span>
          </div>

          <select
            value={options.shadingMode}
            onChange={(e) => onOptionsChange?.({ ...options, shadingMode: e.target.value as any })}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="pbr">PBR Shaded</option>
            <option value="clay">Clay Studio</option>
            <option value="normals">Normal Vectors</option>
            <option value="face-orientation">Face Orientation (Normals)</option>
            <option value="curvature">Curvature Ridge Heatmap</option>
            <option value="albedo">Base Color (Albedo)</option>
            <option value="roughness">Roughness Map</option>
            <option value="metalness">Metalness Map</option>
            <option value="matcap">Curvature Matcap</option>
            <option value="submesh-id">Submesh ID (Segmentation)</option>
            <option value="depth">Z-Depth Gradient</option>
            <option value="wireframe">Cyber Mesh</option>
          </select>
        </div>

        {/* Loading Overlay */}
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm z-30">
            <Loader2 className="w-10 h-10 text-lime-400 animate-spin mb-3" />
            <p className="text-xs font-semibold text-slate-200 tracking-wider uppercase">Loading 3D Viewport Geometry...</p>
          </div>
        )}

        {/* Error Banner */}
        {loadError && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-rose-950/80 border border-rose-500/40 text-rose-200 px-4 py-2 rounded-lg text-xs flex items-center gap-2 backdrop-blur-md z-30">
            <AlertCircle className="w-4 h-4 text-rose-400" />
            <span>{loadError}</span>
          </div>
        )}

        {/* WebGL GPU Profiler HUD & Keyboard Shortcuts Cheat-Sheet */}
        <ViewportHudOverlays
          showProfiler={showProfiler}
          onCloseProfiler={() => setShowProfiler(false)}
          perfStats={perfStats}
          postProcessingActive={Boolean(options.postProcessing?.enabled)}
          quadViewActive={isQuadView}
          showShortcuts={showShortcuts}
          onCloseShortcuts={() => setShowShortcuts(false)}
        />
      </div>

      {/* 3. BOTTOM MIXAR TIMELINE & MOTION CONTROL BAR */}
      <div className="h-11 px-4 bg-slate-950 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 z-20 shrink-0 gap-3">
        {/* Playback Controls & Mode Selector */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className={`p-1.5 rounded-lg border transition-all ${
              isPlaying
                ? 'bg-lime-950/60 border-lime-500/60 text-lime-400 shadow-sm'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-800'
            }`}
            title={isPlaying ? 'Pause Motion (Space)' : 'Play Motion (Space)'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-lime-400" />}
          </button>

          <button
            onClick={() => {
              setCurrentFrame(1);
              if (modelGroupRef.current) {
                modelGroupRef.current.position.y = baseModelPosYRef.current;
                modelGroupRef.current.scale.copy(baseModelScaleRef.current);
                modelGroupRef.current.rotation.set(0, 0, 0);
              }
              if (mixerRef.current && activeActionRef.current) {
                activeActionRef.current.reset();
              }
            }}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 transition-colors"
            title="Reset Frame & Pose"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Embedded Skeletal Clip Selector OR Procedural Motion Mode Selector */}
          {availableClips.length > 0 ? (
            <select
              value={selectedClipIndex}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setSelectedClipIndex(idx);
                if (mixerRef.current && clipsRef.current[idx]) {
                  activeActionRef.current?.stop();
                  const act = mixerRef.current.clipAction(clipsRef.current[idx]);
                  act.reset().play();
                  activeActionRef.current = act;
                }
              }}
              className="bg-slate-900 border border-lime-500/40 text-lime-300 font-mono text-[11px] rounded-lg px-2 py-1 focus:outline-none cursor-pointer"
              title="Active Skeletal Animation Track"
            >
              {availableClips.map((name, i) => (
                <option key={i} value={i}>
                  ▶ {name}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={options.motionMode || 'hover-float'}
              onChange={(e) => onOptionsChange?.({ ...options, motionMode: e.target.value as any })}
              className="bg-slate-900 border border-slate-800 text-slate-300 text-[11px] rounded-lg px-2 py-1 focus:outline-none cursor-pointer"
              title="Procedural Presentation Motion"
            >
              <option value="hover-float">Hover Float (Sine)</option>
              <option value="turntable-spin">360° Turntable</option>
              <option value="cinematic-pulse">Cinematic Pulse</option>
              <option value="none">Static Pose</option>
            </select>
          )}
        </div>

        {/* Timeline Scrubber */}
        <div className="flex-1 max-w-xl mx-2 flex items-center gap-3">
          <span className="font-mono text-[11px] text-lime-400 font-bold w-7 text-right">{currentFrame}</span>
          <input
            type="range"
            min={1}
            max={250}
            value={currentFrame}
            onChange={(e) => {
              const val = Number(e.target.value);
              setCurrentFrame(val);
              if (mixerRef.current && activeActionRef.current) {
                const clip = activeActionRef.current.getClip();
                if (clip) {
                  mixerRef.current.setTime((val / 250) * clip.duration);
                }
              } else if (modelGroupRef.current) {
                modelGroupRef.current.rotation.y = (val / 250) * Math.PI * 2;
              }
            }}
            className="w-full accent-lime-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
          />
          <span className="font-mono text-[11px] text-slate-500">250</span>
        </div>

        {/* Speed Multiplier & Studio Backdrop Cycle */}
        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            {[0.5, 1.0, 1.5, 2.0].map((s) => (
              <button
                key={s}
                onClick={() => {
                  setPlaybackSpeed(s);
                  onOptionsChange?.({ ...options, playbackSpeed: s });
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-all ${
                  playbackSpeed === s
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              const backdrops: Array<NonNullable<ViewerOptions['studioBackdrop']>> = [
                'void',
                'studio-vignette',
                'cyber-grid',
                'warm-sunset',
                'blueprint',
              ];
              const curIdx = backdrops.indexOf(options.studioBackdrop || 'void');
              const next = backdrops[(curIdx + 1) % backdrops.length];
              onOptionsChange?.({ ...options, studioBackdrop: next });
            }}
            className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-800 text-[10px] text-cyan-300 font-sans font-medium transition-colors"
            title="Cycle Studio Backdrop Environment"
          >
            {options.studioBackdrop === 'studio-vignette'
              ? 'Studio Cyc'
              : options.studioBackdrop === 'cyber-grid'
              ? 'Cyber Grid'
              : options.studioBackdrop === 'warm-sunset'
              ? 'Warm Dusk'
              : options.studioBackdrop === 'blueprint'
              ? 'CAD Blueprint'
              : 'Deep Void'}
          </button>
        </div>
      </div>
    </div>
  );
};
