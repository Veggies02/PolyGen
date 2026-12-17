import React, { useState } from 'react';
import type {
  Asset,
  ViewerOptions,
  TransformData,
  ModelAnnotation,
  MeasurementData,
  SceneHierarchyNode,
  MaterialEditProps,
  SubassemblyCatalogItem,
} from '../../types';
import type {
  BooleanOpType,
  MeasurementUnit,
  SelectionMode,
  SliceKeepMode,
  SnapConfig,
  SubElementSelection,
} from '../../modeling/modelingTypes';
import { convertMetersToUnit } from '../../modeling/meshSelection';
import type {
  ModifierType,
  ParametricComponentState,
  ParametricPrimitiveType,
} from '../../modeling/modifiers/modifierTypes';
import { PRIMITIVE_CONSTRAINTS } from '../../modeling/modifiers/modifierValidation';
import { MODIFIER_REGISTRY } from '../../modeling/modifiers/modifierRegistry';
import type { SketchDocument, SketchPlane } from '../../modeling/sketches/sketchTypes';
import type { FeatureRecord } from '../../modeling/features/featureTypes';
import { api } from '../../api/client';
import { formatFileSizeKB } from '../../utils/format';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { 
  Download, 
  Box, 
  Layers, 
  Maximize2, 
  Tag, 
  Info, 
  Cpu, 
  Palette, 
  Archive, 
  Camera, 
  Trash2, 
  Sliders, 
  RotateCcw, 
  Move,
  RotateCw,
  Scale,
  Scissors,
  MapPin,
  Crosshair,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronDown,
  FolderTree,
  Undo2,
  Redo2,
  Plus,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  Sparkles,
  Play,
  PanelRightClose
} from 'lucide-react';
import { MaterialShaderStudio } from '../studio/MaterialShaderStudio';

interface ModelInspectorProps {
  asset?: Asset | null;
  liveStats?: {
    polyCount: number;
    vertexCount: number;
    dimensions: { x: number; y: number; z: number };
    materialCount: number;
    surfaceArea?: number;
    volume?: number;
    animationClips?: string[];
  };
  options?: ViewerOptions;
  onOptionsChange?: (options: ViewerOptions) => void;
  onCaptureSnapshot?: () => void;
  onDeleteAsset?: (assetId: string) => void;
  transformData?: TransformData;
  explodeFactor?: number;
  onExplodeChange?: (factor: number) => void;
  onResetTransform?: () => void;
  annotations?: ModelAnnotation[];
  onAnnotationsChange?: (annotations: ModelAnnotation[]) => void;
  onFocusAnnotation?: (annotation: ModelAnnotation) => void;
  measurementData?: MeasurementData | null;
  onResetMeasurement?: () => void;
  onCollapse?: () => void;
  hierarchyTree?: SceneHierarchyNode | null;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string | null) => void;
  hiddenNodeIds?: Record<string, boolean>;
  onToggleNodeVisibility?: (nodeId: string) => void;
  onUpdateNodeTransform?: (nodeId: string, next: TransformData) => void;
  onUpdateNodeMaterial?: (nodeId: string, next: MaterialEditProps, applyToSubtree?: boolean) => void;
  onAddSubassembly?: (payload: {
    builder_name: string;
    parentId: string | null;
    position: [number, number, number];
  }) => Promise<void>;
  onRemoveNode?: (nodeId: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  subSelection?: SubElementSelection;
  onSubSelectionChange?: (next: SubElementSelection) => void;
  snapConfig?: SnapConfig;
  onSnapConfigChange?: (next: SnapConfig) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onMirrorNode?: (nodeId: string, axis: 'x' | 'y' | 'z', space: 'local' | 'world') => void;
  onBooleanOp?: (nodeAId: string, nodeBId: string, op: BooleanOpType) => Promise<void>;
  onSliceNode?: (nodeId: string, axis: 'x' | 'y' | 'z', keep: SliceKeepMode, cap: boolean) => Promise<void>;
  onExtrudeFaces?: (nodeId: string, faceIndices: number[], distance: number) => Promise<void>;
  onInsetFaces?: (nodeId: string, faceIndices: number[], distance: number) => Promise<void>;
  onBevelEdges?: (nodeId: string, width: number, segments: number) => Promise<void>;
  parametricState?: ParametricComponentState | null;
  evalStatus?: 'idle' | 'evaluating' | 'cached' | 'error';
  evalError?: string | null;
  onInitParametric?: (nodeId: string, primitive: ParametricPrimitiveType) => void;
  onUpdateParametricParam?: (nodeId: string, key: string, value: number) => void;
  onResetParametricParams?: (nodeId: string) => void;
  onAddModifier?: (nodeId: string, type: ModifierType) => void;
  onRemoveModifier?: (nodeId: string, modId: string) => void;
  onToggleModifier?: (nodeId: string, modId: string) => void;
  onReorderModifier?: (nodeId: string, modId: string, dir: 'up' | 'down') => void;
  onUpdateModifierParams?: (nodeId: string, modId: string, params: Record<string, any>) => void;
  onApplyModifiersPermanently?: (nodeId: string) => Promise<void>;
  sketches?: SketchDocument[];
  featureHistory?: FeatureRecord[];
  onCreateSketch?: (plane: SketchPlane) => void;
  onOpenSketch?: (sketchId: string) => void;
  onToggleSketchVisibility?: (sketchId: string) => void;
  onSketchExtrude?: (sketchId: string, depth: number) => Promise<void>;
  onSketchRevolve?: (sketchId: string, axis: 'x' | 'y', angleDeg: number) => Promise<void>;
  onSketchSweep?: (sketchId: string) => Promise<void>;
  onToggleFeatureSuppression?: (featureId: string) => void;
  onOpenMaterialEditor?: (nodeId?: string) => void;
  proceduralMaterials?: Array<{ id: string; name: string }>;
  assignedMaterialMap?: Record<string, string>;
  onAssignProceduralMaterial?: (nodeId: string, materialId: string, applyToSubtree: boolean) => void;
}

export const ModelInspector: React.FC<ModelInspectorProps> = ({ 
  asset, 
  liveStats,
  options,
  onOptionsChange,
  onCaptureSnapshot,
  onDeleteAsset,
  transformData = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  explodeFactor = 0,
  onExplodeChange,
  onResetTransform,
  annotations = [],
  onAnnotationsChange,
  onFocusAnnotation,
  measurementData,
  onResetMeasurement,
  onCollapse,
  hierarchyTree = null,
  selectedNodeId = null,
  onSelectNode,
  hiddenNodeIds = {},
  onToggleNodeVisibility,
  onUpdateNodeTransform,
  onUpdateNodeMaterial,
  onAddSubassembly,
  onRemoveNode,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  subSelection,
  onSubSelectionChange,
  snapConfig,
  onSnapConfigChange,
  onDuplicateNode,
  onMirrorNode,
  onBooleanOp,
  onSliceNode,
  onExtrudeFaces,
  onInsetFaces,
  onBevelEdges,
  parametricState = null,
  evalStatus = 'idle',
  evalError = null,
  onInitParametric,
  onUpdateParametricParam,
  onResetParametricParams,
  onAddModifier,
  onRemoveModifier,
  onToggleModifier,
  onReorderModifier,
  onUpdateModifierParams,
  onApplyModifiersPermanently,
  sketches = [],
  featureHistory = [],
  onCreateSketch,
  onOpenSketch,
  onToggleSketchVisibility,
  onSketchExtrude,
  onSketchRevolve,
  onSketchSweep,
  onToggleFeatureSuppression,
  onOpenMaterialEditor,
  proceduralMaterials,
  assignedMaterialMap,
  onAssignProceduralMaterial,
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'shaders' | 'transforms' | 'annotations'>('info');
  const [collapsedTreeNodes, setCollapsedTreeNodes] = useState<Record<string, boolean>>({});
  const [subCatalog, setSubCatalog] = useState<SubassemblyCatalogItem[]>([]);
  const [selectedBuilder, setSelectedBuilder] = useState<string>('battery_pack');
  const [addPos, setAddPos] = useState<[number, number, number]>([0, 0.5, 0]);
  const [isAddingSub, setIsAddingSub] = useState<boolean>(false);
  const [subAddError, setSubAddError] = useState<string | null>(null);
  const [boolTargetId, setBoolTargetId] = useState<string>('');
  const [extrudeDist, setExtrudeDist] = useState<number>(0.15);
  const [insetDist, setInsetDist] = useState<number>(0.05);
  const [sliceAxis, setSliceAxis] = useState<'x' | 'y' | 'z'>('y');
  const [sliceKeep, setSliceKeep] = useState<SliceKeepMode>('positive');
  const [sliceCap, setSliceCap] = useState<boolean>(true);
  const [bevelWidth, setBevelWidth] = useState<number>(0.03);
  const [bevelSegments, setBevelSegments] = useState<number>(2);
  const [mirrorSpace, setMirrorSpace] = useState<'local' | 'world'>('local');
  const [measureUnit, setMeasureUnit] = useState<MeasurementUnit>('cm');
  const [modelingBusy, setModelingBusy] = useState<boolean>(false);
  const [modelingMsg, setModelingMsg] = useState<string | null>(null);
  const [selectedModType, setSelectedModType] = useState<ModifierType>('bevel');
  const [sketchPlane, setSketchPlane] = useState<SketchPlane>('XY');
  const [sketchDepth, setSketchDepth] = useState<number>(0.25);
  const [revolveAngle, setRevolveAngle] = useState<number>(360);
  const [revolveAxis, setRevolveAxis] = useState<'x' | 'y'>('y');

  const collectMeshNodes = (node: SceneHierarchyNode | null): SceneHierarchyNode[] => {
    if (!node) return [];
    const list: SceneHierarchyNode[] = [];
    if (node.nodeType === 'component') list.push(node);
    node.children.forEach((c) => list.push(...collectMeshNodes(c)));
    return list;
  };
  const allMeshNodes = collectMeshNodes(hierarchyTree);

  React.useEffect(() => {
    api.getSubassemblies().then((items) => {
      if (items.length > 0) {
        setSubCatalog(items);
        setSelectedBuilder(items[0].builder);
      }
    }).catch(() => {});
  }, []);

  const findHierarchyNode = (node: SceneHierarchyNode | null, id: string | null): SceneHierarchyNode | null => {
    if (!node || !id) return null;
    if (node.id === id) return node;
    for (const child of node.children) {
      const found = findHierarchyNode(child, id);
      if (found) return found;
    }
    return null;
  };
  const selectedHierarchyNode = findHierarchyNode(hierarchyTree, selectedNodeId);
  const selectedParentNode = selectedHierarchyNode?.parentId
    ? findHierarchyNode(hierarchyTree, selectedHierarchyNode.parentId)
    : null;

  if (!asset) {
    return (
      <div className="flex flex-col h-full text-xs text-slate-400">
        <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <Info className="w-4 h-4 text-cyan-400" />
            <span>Model Inspector</span>
          </div>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Collapse inspector"
              title="Collapse Inspector"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="p-4">
          <p className="text-slate-500 leading-relaxed">
            Select or generate an asset to inspect topology, materials, transforms, and export options.
          </p>
        </div>
      </div>
    );
  }

  const polyCount = liveStats?.polyCount || asset.poly_count;
  const vertexCount = liveStats?.vertexCount || asset.vertex_count;

  return (
    <div className="flex flex-col h-full text-xs text-slate-300">
      {/* Inspector Header */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="font-semibold text-white truncate">Model Inspector</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo edit"
              title="Undo (Cmd/Ctrl+Z)"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo edit"
              title="Redo (Cmd/Ctrl+Shift+Z)"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Collapse inspector"
              title="Collapse Inspector"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Aligned 4-Tab Switcher */}
      <div className="px-4 pt-3 shrink-0">
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'info'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-cyan-400" />
            <span>Geometry</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shaders')}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'shaders'
                ? 'bg-slate-800 text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="w-3.5 h-3.5 text-amber-400" />
            <span>Materials</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transforms')}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'transforms'
                ? 'bg-slate-800 text-lime-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-lime-400" />
            <span>Transform</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('annotations')}
            className={`relative py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'annotations'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-cyan-400" />
            <span>Inspect</span>
            {annotations.length > 0 && (
              <span className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-cyan-500 text-slate-950 text-[9px] font-bold flex items-center justify-center">
                {annotations.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Scrollable Tab Content */}
      <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">

      {activeTab === 'shaders' && options && onOptionsChange && (
        <MaterialShaderStudio
          options={options}
          onOptionsChange={onOptionsChange}
          onCaptureSnapshot={onCaptureSnapshot || (() => {})}
          assetTitle={asset.title}
        />
      )}

      {activeTab === 'transforms' && (
        <div className="flex flex-col gap-4">
          {/* Explode Assembly Section */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                Explode Assembly
              </span>
              <span className="font-mono font-bold text-amber-400">
                {Math.round(explodeFactor * 100)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Disassembles submeshes along their radial bounding vectors for internal topological inspection.
            </p>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={explodeFactor}
              onChange={(e) => onExplodeChange?.(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg mt-1"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
              <span>0% (Packed)</span>
              <button
                onClick={() => onExplodeChange?.(0)}
                className="text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
              >
                Reset Assembly
              </button>
              <span>100% (Exploded)</span>
            </div>
          </div>

          {/* CAD Cross-Section Slicing Section */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-cyan-400" />
                CAD Cross-Section Slicing
              </span>
              <button
                onClick={() =>
                  options &&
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
                className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                  options?.clipping?.enabled
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {options?.clipping?.enabled ? 'Active' : 'Off'}
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Dynamically slices geometry to inspect internal cavities, wall thicknesses, and hollow chambers.
            </p>

            {options && (
              <>
                {/* Axis Selector */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">Axis:</span>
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
                      className={`flex-1 py-1 rounded-lg text-xs font-mono uppercase font-bold transition-all cursor-pointer ${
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
                    <span>Slice Plane Offset</span>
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
              </>
            )}
          </div>

          {/* Real-time Transform Coordinates Readout */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Move className="w-3.5 h-3.5 text-lime-400" />
                Transform Coordinates
              </span>
              {onResetTransform && (
                <button
                  onClick={onResetTransform}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 transition-colors"
                  title="Reset coordinates to origin"
                >
                  <RotateCcw className="w-3 h-3 text-slate-400" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 font-mono text-[11px]">
              {/* Translation */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 flex items-center gap-1">
                  <Move className="w-3 h-3 text-cyan-400" />
                  Position
                </span>
                <span className="text-slate-200">
                  X: {transformData.position[0]} | Y: {transformData.position[1]} | Z: {transformData.position[2]}
                </span>
              </div>

              {/* Rotation */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 flex items-center gap-1">
                  <RotateCw className="w-3 h-3 text-green-400" />
                  Rotation (deg)
                </span>
                <span className="text-slate-200">
                  {transformData.rotation[0]}° | {transformData.rotation[1]}° | {transformData.rotation[2]}°
                </span>
              </div>

              {/* Scale */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-amber-400" />
                  Scale
                </span>
                <span className="text-slate-200">
                  {transformData.scale[0]}x | {transformData.scale[1]}x | {transformData.scale[2]}x
                </span>
              </div>
            </div>

            <div className="text-[10px] text-slate-500 leading-normal">
              Use viewport gizmo handles or hotkeys (<kbd className="text-slate-300">G</kbd> Move, <kbd className="text-slate-300">R</kbd> Rotate, <kbd className="text-slate-300">S</kbd> Scale) to adjust coordinates interactively.
            </div>
          </div>
        </div>
      )}

      {activeTab === 'annotations' && (
        <div className="flex flex-col gap-4">
          {/* 3D Surface Caliper Card */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
                Surface Caliper Measurement
              </span>
              {measurementData && (
                <button
                  onClick={onResetMeasurement}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-rose-400 transition-colors"
                  title="Clear measurement points"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {measurementData?.pointA ? (
              <div className="flex flex-col gap-2 font-mono text-[11px]">
                <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400">Point A</span>
                  <span className="text-cyan-300">
                    [{measurementData.pointA.map((v) => v.toFixed(3)).join(', ')}]
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400">Point B</span>
                  <span className="text-amber-300">
                    {measurementData.pointB
                      ? `[${measurementData.pointB.map((v) => v.toFixed(3)).join(', ')}]`
                      : 'Click 2nd point on surface...'}
                  </span>
                </div>

                {measurementData.distance != null && (
                  <div className="p-2.5 rounded-xl bg-cyan-950/40 border border-cyan-500/40 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-sans font-medium text-xs">Direct Distance:</span>
                      <span className="text-cyan-300 font-bold text-sm">
                        {measurementData.distance.toFixed(3)} m
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-sans">
                      <span>Engineering Units:</span>
                      <span className="font-semibold text-slate-200">
                        {(measurementData.distance * 1000).toFixed(1)} mm
                      </span>
                    </div>
                    {measurementData.delta && (
                      <div className="grid grid-cols-3 gap-1 pt-1 border-t border-cyan-900/40 text-[10px] text-slate-400 text-center font-mono">
                        <div>ΔX: {measurementData.delta.x.toFixed(3)}</div>
                        <div>ΔY: {measurementData.delta.y.toFixed(3)}</div>
                        <div>ΔZ: {measurementData.delta.z.toFixed(3)}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-[11px] text-slate-400 font-sans leading-relaxed">
                Press <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200 border border-slate-700 font-mono">M</kbd> or click <span className="text-lime-400 font-semibold">Measure</span> on the viewport toolbar, then click two points on the 3D surface to measure Euclidean distance.
              </div>
            )}
          </div>

          {/* 3D Pinpoints (Hotspots) Card */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                Surface Hotspots & Notes
              </span>
              {annotations.length > 0 && (
                <button
                  onClick={() => onAnnotationsChange?.([])}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-rose-400 transition-colors"
                  title="Clear all pinned annotations"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              )}
            </div>

            {annotations.length === 0 ? (
              <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-[11px] text-slate-400 font-sans leading-relaxed">
                Press <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200 border border-slate-700 font-mono">A</kbd> or click <span className="text-amber-400 font-semibold">Pinpoint</span> on the left toolbar, then click any mesh surface to pin an interactive 3D inspection mark.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {annotations.map((ann, idx) => (
                  <div
                    key={ann.id}
                    className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 flex flex-col gap-1.5 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 font-bold text-[10px] flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-slate-200">{ann.title}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {onFocusAnnotation && (
                          <button
                            onClick={() => onFocusAnnotation(ann)}
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-400 transition-colors"
                            title="Focus Camera on this Pin"
                          >
                            <Eye className="w-3 h-3" />
                          </button>
                        )}
                        {onAnnotationsChange && (
                          <button
                            onClick={() => {
                              const next = annotations.filter((a) => a.id !== ann.id);
                              onAnnotationsChange(next);
                            }}
                            className="p-1 rounded bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 transition-colors"
                            title="Delete Pin"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-500 font-mono">
                      Pos: [{ann.point.map((v) => v.toFixed(2)).join(', ')}] • {ann.createdAt}
                    </div>

                    {/* Editable comment */}
                    <input
                      type="text"
                      value={ann.comment || ''}
                      placeholder="Add CAD inspection note..."
                      onChange={(e) => {
                        if (!onAnnotationsChange) return;
                        const next = annotations.map((a) =>
                          a.id === ann.id ? { ...a, comment: e.target.value } : a
                        );
                        onAnnotationsChange(next);
                      }}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300 placeholder-slate-600 focus:outline-none focus:border-amber-500/50"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'info' && (
        <>
          {/* Header Info */}
          <div className="border-b border-slate-800/80 pb-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="font-semibold text-sm text-white truncate" title={asset.title}>
                {asset.title}
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wider ${
                  asset.is_demo
                    ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300'
                    : 'bg-indigo-950/70 border border-indigo-500/40 text-indigo-300'
                }`}
              >
                {asset.is_demo ? 'Demo Core' : asset.provider}
              </span>
            </div>
            <p className="text-slate-400 text-[11px] line-clamp-2 leading-relaxed" title={asset.prompt}>
              "{asset.prompt}"
            </p>
          </div>

          {/* Primary Geometry & Dimensions (Frequently Relevant) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Box className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[10px] uppercase tracking-wider">Polygons</span>
              </div>
              <span className="text-sm font-semibold text-white">{polyCount.toLocaleString()}</span>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[10px] uppercase tracking-wider">Vertices</span>
              </div>
              <span className="text-sm font-semibold text-white">{vertexCount.toLocaleString()}</span>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[10px] uppercase tracking-wider">Size (Units)</span>
              </div>
              <span className="text-xs font-mono text-slate-200">
                {liveStats ? `${liveStats.dimensions.x} × ${liveStats.dimensions.y} × ${liveStats.dimensions.z}` : '—'}
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[10px] uppercase tracking-wider">File Size</span>
              </div>
              <span className="text-xs font-mono text-slate-200">
                {formatFileSizeKB(asset.file_size_bytes)}
              </span>
            </div>
          </div>

          {/* Collapsible Advanced Telemetry Sections */}
          <div className="flex flex-col gap-2">
            {/* Hierarchical Assembly Tree (GEM-06) */}
            {hierarchyTree && (
              <CollapsibleSection
                title="Assembly Hierarchy"
                icon={<FolderTree className="w-3.5 h-3.5 text-cyan-400" />}
                defaultOpen={hierarchyTree.children.length > 0}
                badge={
                  <span className="text-[10px] font-mono text-slate-400">
                    {hierarchyTree.children.length} {hierarchyTree.children.length === 1 ? 'part' : 'parts'}
                  </span>
                }
              >
                <div className="flex flex-col gap-1 max-h-56 overflow-y-auto pr-1">
                  {(() => {
                    const renderNode = (node: SceneHierarchyNode, depth: number): React.ReactNode => {
                      const hasChildren = node.children.length > 0;
                      const isCollapsed = Boolean(collapsedTreeNodes[node.id]);
                      const isSelected = selectedNodeId === node.id;
                      const isHidden = Boolean(hiddenNodeIds[node.id]);
                      return (
                        <div key={node.id} className="flex flex-col">
                          <div
                            style={{ paddingLeft: `${depth * 12 + 4}px` }}
                            className={`flex items-center justify-between py-1 pr-1.5 rounded text-[11px] transition-colors ${
                              isSelected
                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                                : 'hover:bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-1 min-w-0 flex-1">
                              {hasChildren ? (
                                <button
                                  type="button"
                                  aria-label={`Toggle ${node.name}`}
                                  onClick={() =>
                                    setCollapsedTreeNodes((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                                  }
                                  className="p-0.5 text-slate-400 hover:text-white shrink-0"
                                >
                                  {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                </button>
                              ) : (
                                <span className="w-4 shrink-0" />
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectNode?.(isSelected ? null : node.id)}
                                className="flex items-center gap-1.5 min-w-0 flex-1 text-left truncate"
                                title={node.name}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${node.nodeType === 'assembly' ? 'bg-amber-400' : 'bg-cyan-400'}`} />
                                <span className={`truncate ${isHidden ? 'opacity-45 line-through' : ''}`}>{node.name}</span>
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={isHidden ? `Show ${node.name}` : `Hide ${node.name}`}
                              onClick={() => onToggleNodeVisibility?.(node.id)}
                              className="p-0.5 text-slate-400 hover:text-white shrink-0"
                              title={isHidden ? 'Show' : 'Hide'}
                            >
                              {isHidden ? <EyeOff className="w-3 h-3 text-slate-500" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </div>
                          {hasChildren && !isCollapsed && node.children.map((c) => renderNode(c, depth + 1))}
                        </div>
                      );
                    };
                    return renderNode(hierarchyTree, 0);
                  })()}
                </div>
                {selectedHierarchyNode && (
                  <div className="mt-2 p-2 rounded bg-slate-900/90 border border-slate-800 text-[11px] space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Selected:</span>
                      <span className="text-cyan-300 font-medium truncate">{selectedHierarchyNode.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">ID:</span>
                      <span className="font-mono text-[10px] text-slate-300 truncate">{selectedHierarchyNode.id}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Parent:</span>
                      <span className="text-slate-200 truncate">{selectedParentNode?.name || 'Scene Root'}</span>
                    </div>
                    {selectedHierarchyNode.dimensions && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Size (m):</span>
                        <span className="font-mono text-slate-200">
                          {selectedHierarchyNode.dimensions.join(' × ')}
                        </span>
                      </div>
                    )}
                    {selectedHierarchyNode.materialName && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Material:</span>
                        <span className="text-slate-200 truncate">{selectedHierarchyNode.materialName}</span>
                      </div>
                    )}
                  </div>
                )}
              </CollapsibleSection>
            )}

            {/* GEM-07: Selected Node Transform, Dimensions & Material Editor */}
            {selectedHierarchyNode && onUpdateNodeTransform && (
              <CollapsibleSection
                title="Edit Selected Node"
                icon={<Sliders className="w-3.5 h-3.5 text-amber-400" />}
                defaultOpen={true}
                badge={
                  <span className="text-[10px] uppercase font-mono text-amber-300">
                    {selectedHierarchyNode.nodeType}
                  </span>
                }
              >
                <div className="space-y-3 text-[11px]">
                  {/* Position / Rotation / Scale numeric inputs */}
                  {(['position', 'rotation', 'scale'] as const).map((field) => {
                    const curVec = selectedHierarchyNode[field] || (field === 'scale' ? [1, 1, 1] : [0, 0, 0]);
                    const step = field === 'rotation' ? 5 : 0.05;
                    return (
                      <div key={field} className="space-y-1">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          {field === 'rotation' ? 'Rotation (deg)' : field}
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                            <label key={axis} className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded px-1.5 py-1">
                              <span className="text-[10px] text-slate-500">{axis}</span>
                              <input
                                type="number"
                                step={step}
                                value={Number(curVec[idx].toFixed(2))}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  const nextVec: [number, number, number] = [curVec[0], curVec[1], curVec[2]];
                                  nextVec[idx] = field === 'scale' ? Math.max(0.05, val) : val;
                                  onUpdateNodeTransform(selectedHierarchyNode.id, {
                                    position: selectedHierarchyNode.position || [0, 0, 0],
                                    rotation: selectedHierarchyNode.rotation || [0, 0, 0],
                                    scale: selectedHierarchyNode.scale || [1, 1, 1],
                                    [field]: nextVec,
                                  });
                                }}
                                className="w-full bg-transparent text-slate-100 font-mono text-[11px] focus:outline-none"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {/* Geometry Dimensions (Width / Height / Depth) */}
                  {selectedHierarchyNode.dimensions && (
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        Dimensions (m)
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['W', 'H', 'D'] as const).map((lbl, idx) => {
                          const curDim = selectedHierarchyNode.dimensions![idx];
                          const curScale = (selectedHierarchyNode.scale || [1, 1, 1])[idx];
                          return (
                            <label key={lbl} className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded px-1.5 py-1">
                              <span className="text-[10px] text-slate-500">{lbl}</span>
                              <input
                                type="number"
                                min={0.01}
                                step={0.05}
                                value={Number(curDim.toFixed(2))}
                                onChange={(e) => {
                                  const nextDim = parseFloat(e.target.value);
                                  if (!Number.isFinite(nextDim) || nextDim <= 0.005 || curDim <= 0.001) return;
                                  const ratio = nextDim / curDim;
                                  const s = selectedHierarchyNode.scale || [1, 1, 1];
                                  const nextScale: [number, number, number] = [s[0], s[1], s[2]];
                                  nextScale[idx] = Number(Math.max(0.05, curScale * ratio).toFixed(3));
                                  onUpdateNodeTransform(selectedHierarchyNode.id, {
                                    position: selectedHierarchyNode.position || [0, 0, 0],
                                    rotation: selectedHierarchyNode.rotation || [0, 0, 0],
                                    scale: nextScale,
                                  });
                                }}
                                className="w-full bg-transparent text-slate-100 font-mono text-[11px] focus:outline-none"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Material Editor */}
                  {onUpdateNodeMaterial && (
                    <div className="space-y-2 pt-1 border-t border-slate-800/80">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          Material {selectedHierarchyNode.nodeType === 'assembly' ? '(Subtree)' : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {onOpenMaterialEditor && (
                            <button
                              type="button"
                              onClick={() => onOpenMaterialEditor(selectedHierarchyNode.id)}
                              className="px-2 py-0.5 rounded bg-indigo-600/80 hover:bg-indigo-500 text-white text-[10px] font-medium cursor-pointer"
                            >
                              Node Graph
                            </button>
                          )}
                          <input
                            type="color"
                          aria-label="Material base color"
                          value={selectedHierarchyNode.materialProps?.colorHex || '#9aa0a8'}
                          onChange={(e) => {
                            const base = selectedHierarchyNode.materialProps || {
                              colorHex: '#9aa0a8',
                              metallic: 0.2,
                              roughness: 0.6,
                              opacity: 1,
                              transparent: false,
                            };
                            onUpdateNodeMaterial(
                              selectedHierarchyNode.id,
                              { ...base, colorHex: e.target.value },
                              selectedHierarchyNode.nodeType === 'assembly'
                            );
                          }}
                          className="w-7 h-5 rounded bg-transparent border border-slate-700 cursor-pointer"
                        />
                        </div>
                      </div>
                      {proceduralMaterials && proceduralMaterials.length > 0 && onAssignProceduralMaterial && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400">Assigned Graph</span>
                          <select
                            aria-label="Assigned procedural material"
                            value={assignedMaterialMap?.[selectedHierarchyNode.id] || ''}
                            onChange={(e) => {
                              if (!e.target.value) return;
                              onAssignProceduralMaterial(
                                selectedHierarchyNode.id,
                                e.target.value,
                                selectedHierarchyNode.nodeType === 'assembly'
                              );
                            }}
                            className="max-w-[140px] px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                          >
                            <option value="">-- Default --</option>
                            {proceduralMaterials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {([
                        ['Metallic', 'metallic'],
                        ['Roughness', 'roughness'],
                        ['Opacity', 'opacity'],
                      ] as const).map(([label, key]) => {
                        const base = selectedHierarchyNode.materialProps || {
                          colorHex: '#9aa0a8',
                          metallic: 0.2,
                          roughness: 0.6,
                          opacity: 1,
                          transparent: false,
                        };
                        return (
                          <label key={key} className="flex items-center justify-between gap-2">
                            <span className="text-slate-400 w-16">{label}</span>
                            <input
                              type="range"
                              min={key === 'opacity' ? 0.05 : 0}
                              max={1}
                              step={0.05}
                              value={base[key]}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                onUpdateNodeMaterial(
                                  selectedHierarchyNode.id,
                                  {
                                    ...base,
                                    [key]: val,
                                    transparent: key === 'opacity' ? val < 0.99 : base.transparent,
                                  },
                                  selectedHierarchyNode.nodeType === 'assembly'
                                );
                              }}
                              className="flex-1 accent-cyan-400"
                            />
                            <span className="font-mono text-[10px] w-7 text-right text-slate-300">
                              {base[key].toFixed(2)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {/* Remove Component / Subassembly */}
                  {onRemoveNode && selectedHierarchyNode.parentId !== null && (
                    <button
                      type="button"
                      onClick={() => onRemoveNode(selectedHierarchyNode.id)}
                      className="w-full py-1.5 px-2 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-800/60 text-red-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove {selectedHierarchyNode.nodeType === 'assembly' ? 'Subassembly' : 'Component'}</span>
                    </button>
                  )}
                </div>
              </CollapsibleSection>
            )}

            {/* GEM-07: Add Reusable Subassembly */}
            {onAddSubassembly && subCatalog.length > 0 && (
              <CollapsibleSection
                title="Add Subassembly"
                icon={<Plus className="w-3.5 h-3.5 text-emerald-400" />}
                defaultOpen={false}
              >
                <div className="space-y-2 text-[11px]">
                  <label className="block space-y-1">
                    <span className="text-[10px] text-slate-400">Subassembly Template</span>
                    <select
                      value={selectedBuilder}
                      onChange={(e) => setSelectedBuilder(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-slate-200 text-[11px]"
                    >
                      {subCatalog.map((item) => (
                        <option key={item.builder} value={item.builder}>
                          [{item.category}] {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={axis} className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded px-1.5 py-1">
                        <span className="text-[10px] text-slate-500">{axis}</span>
                        <input
                          type="number"
                          step={0.1}
                          value={addPos[idx]}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!Number.isFinite(val)) return;
                            const next: [number, number, number] = [addPos[0], addPos[1], addPos[2]];
                            next[idx] = val;
                            setAddPos(next);
                          }}
                          className="w-full bg-transparent text-slate-100 font-mono text-[11px] focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                  {subAddError && <p className="text-red-400 text-[10px]">{subAddError}</p>}
                  <button
                    type="button"
                    disabled={isAddingSub}
                    onClick={async () => {
                      setIsAddingSub(true);
                      setSubAddError(null);
                      try {
                        const parentId =
                          selectedHierarchyNode?.nodeType === 'assembly'
                            ? selectedHierarchyNode.id
                            : selectedHierarchyNode?.parentId || hierarchyTree?.id || null;
                        await onAddSubassembly({
                          builder_name: selectedBuilder,
                          parentId,
                          position: addPos,
                        });
                      } catch (err: any) {
                        setSubAddError(err?.message || 'Failed to add subassembly');
                      } finally {
                        setIsAddingSub(false);
                      }
                    }}
                    className="w-full py-1.5 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAddingSub ? 'Building...' : 'Add to Assembly'}</span>
                  </button>
                </div>
              </CollapsibleSection>
            )}

            {/* GEM-11: CAD Sketches & Feature History */}
            {onCreateSketch && (
              <CollapsibleSection
                title="CAD Sketches & Features"
                icon={<Crosshair className="w-3.5 h-3.5 text-emerald-400" />}
                defaultOpen={sketches.length > 0 || featureHistory.length > 0}
                badge={
                  <span className="text-[10px] font-mono text-slate-400">
                    {sketches.length}sk / {featureHistory.length}f
                  </span>
                }
              >
                <div className="space-y-3 text-[11px]">
                  {/* Create Sketch */}
                  <div className="flex items-center gap-1">
                    <select
                      value={sketchPlane}
                      onChange={(e) => setSketchPlane(e.target.value as SketchPlane)}
                      className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[10px]"
                    >
                      <option value="XY">XY Plane</option>
                      <option value="XZ">XZ Plane</option>
                      <option value="YZ">YZ Plane</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onCreateSketch(sketchPlane)}
                      className="flex-1 py-1 px-2 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold cursor-pointer"
                    >
                      + New 2D Sketch
                    </button>
                  </div>

                  {/* Sketches List & 3D Feature Ops */}
                  {sketches.map((sk) => (
                    <div key={sk.id} className="p-2 rounded bg-slate-900/90 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenSketch?.(sk.id)}
                          className="text-left font-semibold text-cyan-300 hover:underline truncate cursor-pointer"
                        >
                          {sk.name} ({sk.plane})
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[9px] font-mono text-slate-400">
                            {sk.entities.length}ent · {sk.dof}dof
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleSketchVisibility?.(sk.id)}
                            className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                          >
                            {sk.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 text-[10px]">
                        <input
                          type="number"
                          step={0.05}
                          value={sketchDepth}
                          onChange={(e) => setSketchDepth(parseFloat(e.target.value) || 0.2)}
                          className="w-14 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                          title="Extrude Depth (m)"
                        />
                        <button
                          type="button"
                          onClick={() => onSketchExtrude?.(sk.id, sketchDepth)}
                          className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-700/50 text-cyan-200 cursor-pointer"
                        >
                          Extrude
                        </button>
                        <select
                          value={revolveAxis}
                          onChange={(e) => setRevolveAxis(e.target.value as 'x' | 'y')}
                          className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5"
                        >
                          <option value="y">Y</option>
                          <option value="x">X</option>
                        </select>
                        <input
                          type="number"
                          min={10}
                          max={360}
                          value={revolveAngle}
                          onChange={(e) => setRevolveAngle(parseFloat(e.target.value) || 360)}
                          className="w-12 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                          title="Revolve Angle (deg)"
                        />
                        <button
                          type="button"
                          onClick={() => onSketchRevolve?.(sk.id, revolveAxis, revolveAngle)}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 cursor-pointer"
                        >
                          Rev
                        </button>
                        <button
                          type="button"
                          onClick={() => onSketchSweep?.(sk.id)}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 cursor-pointer"
                        >
                          Swp
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Feature History */}
                  {featureHistory.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-800">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold">Feature History</span>
                      {featureHistory.map((feat) => (
                        <div key={feat.id} className="flex items-center justify-between text-[10px] bg-slate-900/70 px-2 py-1 rounded">
                          <span className={`truncate ${feat.suppressed ? 'line-through text-slate-500' : 'text-slate-200'}`}>
                            {feat.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`font-mono ${
                              feat.status === 'valid' ? 'text-emerald-400' :
                              feat.status === 'broken_ref' ? 'text-red-400' : 'text-amber-400'
                            }`}>
                              {feat.status}
                            </span>
                            {onToggleFeatureSuppression && (
                              <button
                                type="button"
                                onClick={() => onToggleFeatureSuppression(feat.id)}
                                className="text-slate-400 hover:text-white cursor-pointer"
                                title={feat.suppressed ? 'Unsuppress' : 'Suppress'}
                              >
                                {feat.suppressed ? 'Restore' : 'Suppress'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CollapsibleSection>
            )}

            {/* GEM-10: Parametric Properties & Non-Destructive Modifier Stack */}
            {selectedHierarchyNode?.nodeType === 'component' && onInitParametric && (
              <CollapsibleSection
                title="Parametric & Modifiers"
                icon={<Layers className="w-3.5 h-3.5 text-cyan-400" />}
                defaultOpen={Boolean(parametricState)}
                badge={
                  <span className={`text-[10px] font-mono ${
                    evalStatus === 'evaluating' ? 'text-amber-300' :
                    evalStatus === 'error' ? 'text-red-400' :
                    evalStatus === 'cached' ? 'text-emerald-300' : 'text-slate-400'
                  }`}>
                    {evalStatus}
                  </span>
                }
              >
                <div className="space-y-3 text-[11px]">
                  {!parametricState ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] text-slate-400">
                        Convert or attach a parametric primitive & modifier stack to this component:
                      </p>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onInitParametric(selectedHierarchyNode.id, 'custom_mesh')}
                          className="py-1.5 px-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold cursor-pointer"
                        >
                          Attach Modifier Stack
                        </button>
                        <button
                          type="button"
                          onClick={() => onInitParametric(selectedHierarchyNode.id, 'rounded_box')}
                          className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] cursor-pointer"
                        >
                          Make Parametric Box
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Parameter Controls */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase text-slate-400 font-semibold">
                            Parameters ({parametricState.primitive})
                          </span>
                          {onResetParametricParams && (
                            <button
                              type="button"
                              onClick={() => onResetParametricParams(selectedHierarchyNode.id)}
                              className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        {Object.entries(PRIMITIVE_CONSTRAINTS[parametricState.primitive] || {}).map(([key, rule]) => (
                          <label key={key} className="flex items-center justify-between gap-2">
                            <span className="text-slate-400 w-24 truncate">{rule.label}</span>
                            <input
                              type="number"
                              min={rule.min}
                              max={rule.max}
                              step={rule.step}
                              value={parametricState.parameters[key] ?? 1}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (Number.isFinite(val)) {
                                  onUpdateParametricParam?.(selectedHierarchyNode.id, key, val);
                                }
                              }}
                              className="w-20 bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-100"
                            />
                          </label>
                        ))}
                      </div>

                      {/* Modifier Stack */}
                      <div className="space-y-2 pt-2 border-t border-slate-800/80">
                        <div className="flex items-center gap-1">
                          <select
                            value={selectedModType}
                            onChange={(e) => setSelectedModType(e.target.value as ModifierType)}
                            className="flex-1 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[10px]"
                          >
                            {Object.values(MODIFIER_REGISTRY).map((def) => (
                              <option key={def.type} value={def.type}>{def.label}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onAddModifier?.(selectedHierarchyNode.id, selectedModType)}
                            className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>

                        {parametricState.modifiers.map((mod, idx) => (
                          <div key={mod.id} className="p-2 rounded bg-slate-900/90 border border-slate-800 space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className={`font-semibold text-[11px] ${mod.enabled ? 'text-white' : 'text-slate-500 line-through'}`}>
                                {mod.name}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => onReorderModifier?.(selectedHierarchyNode.id, mod.id, 'up')}
                                  className="px-1 text-[10px] text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                  title="Move Up"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === parametricState.modifiers.length - 1}
                                  onClick={() => onReorderModifier?.(selectedHierarchyNode.id, mod.id, 'down')}
                                  className="px-1 text-[10px] text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                  title="Move Down"
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleModifier?.(selectedHierarchyNode.id, mod.id)}
                                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                                  title={mod.enabled ? 'Disable' : 'Enable'}
                                >
                                  {mod.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveModifier?.(selectedHierarchyNode.id, mod.id)}
                                  className="p-0.5 text-slate-400 hover:text-red-400 cursor-pointer"
                                  title="Remove Modifier"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {/* Modifier-specific parameters */}
                            {mod.type === 'bevel' && (
                              <div className="grid grid-cols-2 gap-1 text-[10px]">
                                <label className="flex items-center gap-1">
                                  <span className="text-slate-400">W</span>
                                  <input
                                    type="number"
                                    step={0.01}
                                    min={0.005}
                                    value={mod.params.width}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { width: parseFloat(e.target.value) || 0.02 })}
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                                  />
                                </label>
                                <label className="flex items-center gap-1">
                                  <span className="text-slate-400">Seg</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={6}
                                    value={mod.params.segments}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { segments: parseInt(e.target.value, 10) || 1 })}
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                                  />
                                </label>
                              </div>
                            )}

                            {mod.type === 'mirror' && (
                              <div className="flex items-center gap-2 text-[10px]">
                                <select
                                  value={mod.params.axis}
                                  onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { axis: e.target.value })}
                                  className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5"
                                >
                                  <option value="x">X Axis</option>
                                  <option value="y">Y Axis</option>
                                  <option value="z">Z Axis</option>
                                </select>
                                <label className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(mod.params.merge)}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { merge: e.target.checked })}
                                  />
                                  Merge
                                </label>
                                <label className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(mod.params.clipping)}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { clipping: e.target.checked })}
                                  />
                                  Clip
                                </label>
                              </div>
                            )}

                            {mod.type === 'array' && (
                              <div className="grid grid-cols-3 gap-1 text-[10px]">
                                <label className="flex items-center gap-1">
                                  <span className="text-slate-400">N</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={32}
                                    value={mod.params.count}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { count: parseInt(e.target.value, 10) || 2 })}
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                                  />
                                </label>
                                <select
                                  value={mod.params.axis}
                                  onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { axis: e.target.value })}
                                  className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5"
                                >
                                  <option value="x">X</option>
                                  <option value="y">Y</option>
                                  <option value="z">Z</option>
                                </select>
                                <label className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(mod.params.circular)}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { circular: e.target.checked })}
                                  />
                                  Circ
                                </label>
                              </div>
                            )}

                            {mod.type === 'subdivision' && (
                              <div className="flex items-center gap-2 text-[10px]">
                                <label className="flex items-center gap-1">
                                  <span className="text-slate-400">Level</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={3}
                                    value={mod.params.level}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { level: parseInt(e.target.value, 10) || 1 })}
                                    className="w-12 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono"
                                  />
                                </label>
                                <label className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(mod.params.smoothShading)}
                                    onChange={(e) => onUpdateModifierParams?.(selectedHierarchyNode.id, mod.id, { smoothShading: e.target.checked })}
                                  />
                                  Smooth
                                </label>
                              </div>
                            )}

                            {mod.validationError && (
                              <p className="text-[10px] text-red-400">{mod.validationError}</p>
                            )}
                          </div>
                        ))}

                        {parametricState.modifiers.length > 0 && onApplyModifiersPermanently && (
                          <button
                            type="button"
                            onClick={() => onApplyModifiersPermanently(selectedHierarchyNode.id)}
                            className="w-full py-1 px-2 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-semibold cursor-pointer"
                          >
                            Apply Modifiers Permanently
                          </button>
                        )}
                      </div>

                      {evalError && (
                        <p className="text-[10px] text-red-400 bg-red-950/40 border border-red-900/50 rounded p-1.5">
                          {evalError}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </CollapsibleSection>
            )}

            {/* GEM-08: Advanced 3D Modeling Tools */}
            {onSubSelectionChange && (
              <CollapsibleSection
                title="Modeling Tools"
                icon={<Scissors className="w-3.5 h-3.5 text-cyan-400" />}
                defaultOpen={false}
              >
                <div className="space-y-3 text-[11px]">
                  {/* Selection Mode */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold">Selection Mode</span>
                      {subSelection && subSelection.mode !== 'object' && (
                        <button
                          type="button"
                          onClick={() =>
                            onSubSelectionChange({
                              ...subSelection,
                              faceIndices: [],
                              edgePairs: [],
                              vertexIndices: [],
                            })
                          }
                          className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['object', 'face', 'edge', 'vertex'] as SelectionMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            onSubSelectionChange({
                              mode: m,
                              nodeId: selectedNodeId,
                              faceIndices: [],
                              edgePairs: [],
                              vertexIndices: [],
                            })
                          }
                          className={`py-1 rounded text-[10px] font-semibold capitalize cursor-pointer ${
                            (subSelection?.mode || 'object') === m
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/50'
                              : 'bg-slate-900 text-slate-400 border border-slate-800'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    {subSelection && subSelection.mode !== 'object' && (
                      <p className="text-[10px] text-slate-400">
                        Selected: {subSelection.mode === 'face'
                          ? `${subSelection.faceIndices.length} face(s)`
                          : subSelection.mode === 'edge'
                            ? `${subSelection.edgePairs.length} edge(s)`
                            : `${subSelection.vertexIndices.length} vertex(es)`} (Shift-click for multi)
                      </p>
                    )}
                  </div>

                  {/* Precision Snapping */}
                  {snapConfig && onSnapConfigChange && (
                    <div className="space-y-1 pt-1 border-t border-slate-800/80">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase text-slate-400 font-semibold">Precision Snap</span>
                        <input
                          type="checkbox"
                          checked={snapConfig.enabled}
                          onChange={(e) => onSnapConfigChange({ ...snapConfig, enabled: e.target.checked })}
                        />
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={snapConfig.gridSnap}
                            onChange={(e) => onSnapConfigChange({ ...snapConfig, gridSnap: e.target.checked })}
                          />
                          Grid
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={snapConfig.vertexSnap}
                            onChange={(e) => onSnapConfigChange({ ...snapConfig, vertexSnap: e.target.checked })}
                          />
                          Vertex
                        </label>
                        <select
                          value={snapConfig.increment}
                          onChange={(e) => onSnapConfigChange({ ...snapConfig, increment: parseFloat(e.target.value) })}
                          className="ml-auto bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[10px]"
                        >
                          <option value={0.01}>0.01 m</option>
                          <option value={0.05}>0.05 m</option>
                          <option value={0.1}>0.10 m</option>
                          <option value={0.25}>0.25 m</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Duplicate & Mirror */}
                  {selectedHierarchyNode && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                      <div className="flex gap-1">
                        {onDuplicateNode && (
                          <button
                            type="button"
                            onClick={() => onDuplicateNode(selectedHierarchyNode.id)}
                            className="flex-1 py-1 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium cursor-pointer"
                          >
                            Duplicate
                          </button>
                        )}
                        <select
                          value={mirrorSpace}
                          onChange={(e) => setMirrorSpace(e.target.value as 'local' | 'world')}
                          className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[10px]"
                        >
                          <option value="local">Local</option>
                          <option value="world">World</option>
                        </select>
                      </div>
                      {onMirrorNode && (
                        <div className="grid grid-cols-3 gap-1">
                          {(['x', 'y', 'z'] as const).map((ax) => (
                            <button
                              key={ax}
                              type="button"
                              onClick={() => onMirrorNode(selectedHierarchyNode.id, ax, mirrorSpace)}
                              className="py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] uppercase cursor-pointer"
                            >
                              Mirror {ax}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Boolean CSG (Union / Difference / Intersection) */}
                  {onBooleanOp && selectedHierarchyNode?.nodeType === 'component' && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold block">Boolean CSG</span>
                      <select
                        value={boolTargetId}
                        onChange={(e) => setBoolTargetId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-[10px]"
                      >
                        <option value="">Select Operand B...</option>
                        {allMeshNodes
                          .filter((n) => n.id !== selectedHierarchyNode.id)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.name}
                            </option>
                          ))}
                      </select>
                      <div className="grid grid-cols-3 gap-1">
                        {(['union', 'difference', 'intersection'] as BooleanOpType[]).map((op) => (
                          <button
                            key={op}
                            type="button"
                            disabled={modelingBusy || !boolTargetId}
                            onClick={async () => {
                              setModelingBusy(true);
                              setModelingMsg(null);
                              try {
                                await onBooleanOp(selectedHierarchyNode.id, boolTargetId, op);
                                setModelingMsg(`Boolean ${op} applied.`);
                              } catch (err: any) {
                                setModelingMsg(err?.message || `Boolean ${op} failed`);
                              } finally {
                                setModelingBusy(false);
                              }
                            }}
                            className="py-1 rounded bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-700/50 text-cyan-200 text-[10px] capitalize disabled:opacity-40 cursor-pointer"
                          >
                            {op}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Extrude & Inset (Contextual to Face Selection) */}
                  {onExtrudeFaces && onInsetFaces && selectedHierarchyNode?.nodeType === 'component' && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold block">
                        Extrude & Inset {subSelection?.faceIndices.length ? `(${subSelection.faceIndices.length} faces)` : '(select faces)'}
                      </span>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step={0.05}
                          value={extrudeDist}
                          onChange={(e) => setExtrudeDist(parseFloat(e.target.value) || 0)}
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 font-mono text-[10px]"
                        />
                        <button
                          type="button"
                          disabled={modelingBusy || !subSelection?.faceIndices.length}
                          onClick={async () => {
                            setModelingBusy(true);
                            setModelingMsg(null);
                            try {
                              await onExtrudeFaces(selectedHierarchyNode.id, subSelection!.faceIndices, extrudeDist);
                              setModelingMsg('Extrusion applied.');
                            } catch (err: any) {
                              setModelingMsg(err?.message || 'Extrude failed');
                            } finally {
                              setModelingBusy(false);
                            }
                          }}
                          className="flex-1 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] disabled:opacity-40 cursor-pointer"
                        >
                          Extrude
                        </button>
                        <input
                          type="number"
                          step={0.01}
                          min={0.005}
                          value={insetDist}
                          onChange={(e) => setInsetDist(parseFloat(e.target.value) || 0.01)}
                          className="w-14 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 font-mono text-[10px]"
                        />
                        <button
                          type="button"
                          disabled={modelingBusy || !subSelection?.faceIndices.length}
                          onClick={async () => {
                            setModelingBusy(true);
                            setModelingMsg(null);
                            try {
                              await onInsetFaces(selectedHierarchyNode.id, subSelection!.faceIndices, insetDist);
                              setModelingMsg('Inset applied.');
                            } catch (err: any) {
                              setModelingMsg(err?.message || 'Inset failed');
                            } finally {
                              setModelingBusy(false);
                            }
                          }}
                          className="flex-1 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] disabled:opacity-40 cursor-pointer"
                        >
                          Inset
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Mesh Slicing & Bevel */}
                  {onSliceNode && onBevelEdges && selectedHierarchyNode?.nodeType === 'component' && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold block">Plane Slice</span>
                      <div className="flex items-center gap-1">
                        <select value={sliceAxis} onChange={(e) => setSliceAxis(e.target.value as 'x' | 'y' | 'z')} className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[10px]">
                          <option value="x">X</option>
                          <option value="y">Y</option>
                          <option value="z">Z</option>
                        </select>
                        <select value={sliceKeep} onChange={(e) => setSliceKeep(e.target.value as SliceKeepMode)} className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[10px]">
                          <option value="positive">+ Side</option>
                          <option value="negative">- Side</option>
                          <option value="both">Both</option>
                        </select>
                        <label className="flex items-center gap-1 text-[10px]">
                          <input type="checkbox" checked={sliceCap} onChange={(e) => setSliceCap(e.target.checked)} />
                          Cap
                        </label>
                        <button
                          type="button"
                          disabled={modelingBusy}
                          onClick={async () => {
                            setModelingBusy(true);
                            setModelingMsg(null);
                            try {
                              await onSliceNode(selectedHierarchyNode.id, sliceAxis, sliceKeep, sliceCap);
                              setModelingMsg('Slice applied.');
                            } catch (err: any) {
                              setModelingMsg(err?.message || 'Slice failed');
                            } finally {
                              setModelingBusy(false);
                            }
                          }}
                          className="ml-auto py-1 px-2 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 text-amber-200 text-[10px] cursor-pointer"
                        >
                          Slice
                        </button>
                      </div>

                      <span className="text-[10px] uppercase text-slate-400 font-semibold block pt-1">Bevel / Chamfer</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step={0.01}
                          min={0.005}
                          value={bevelWidth}
                          onChange={(e) => setBevelWidth(parseFloat(e.target.value) || 0.02)}
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 font-mono text-[10px]"
                        />
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={bevelSegments}
                          onChange={(e) => setBevelSegments(parseInt(e.target.value, 10) || 1)}
                          className="w-12 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 font-mono text-[10px]"
                          title="Segments (1=chamfer, >=2=bevel)"
                        />
                        <button
                          type="button"
                          disabled={modelingBusy}
                          onClick={async () => {
                            setModelingBusy(true);
                            setModelingMsg(null);
                            try {
                              await onBevelEdges(selectedHierarchyNode.id, bevelWidth, bevelSegments);
                              setModelingMsg('Bevel applied.');
                            } catch (err: any) {
                              setModelingMsg(err?.message || 'Bevel failed');
                            } finally {
                              setModelingBusy(false);
                            }
                          }}
                          className="ml-auto py-1 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] cursor-pointer"
                        >
                          Bevel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Precision Measurement Summary */}
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold">Measurement</span>
                      <select
                        value={measureUnit}
                        onChange={(e) => setMeasureUnit(e.target.value as MeasurementUnit)}
                        className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="mm">mm</option>
                        <option value="cm">cm</option>
                        <option value="m">m</option>
                        <option value="in">in</option>
                      </select>
                    </div>
                    {selectedHierarchyNode?.dimensions && (
                      <div className="text-[10px] font-mono text-slate-300">
                        Bounds: {selectedHierarchyNode.dimensions.map((d) => convertMetersToUnit(d, measureUnit).toFixed(2)).join(' × ')} {measureUnit}
                      </div>
                    )}
                    {measurementData?.distance != null && (
                      <div className="text-[10px] font-mono text-cyan-300">
                        Caliper: {convertMetersToUnit(measurementData.distance, measureUnit).toFixed(2)} {measureUnit}
                      </div>
                    )}
                  </div>

                  {modelingMsg && (
                    <p className="text-[10px] text-amber-300 bg-slate-900/90 border border-slate-800 rounded p-1.5">
                      {modelingMsg}
                    </p>
                  )}
                </div>
              </CollapsibleSection>
            )}

            {/* Mesh Diagnostics & 3D Print Slicing */}
            <CollapsibleSection
              title="Mesh Diagnostics"
              icon={<Printer className="w-3.5 h-3.5 text-cyan-400" />}
              defaultOpen={false}
              badge={
                liveStats?.volume && liveStats.volume > 0.0001 ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    Watertight
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-400">
                    <AlertTriangle className="w-3 h-3" />
                    Open Hull
                  </span>
                )
              }
            >
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div>
                  <span className="text-slate-500 block text-[10px]">Surface Area:</span>
                  <span className="font-mono text-amber-300">
                    {liveStats?.surfaceArea != null ? `${liveStats.surfaceArea} m²` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Mesh Volume:</span>
                  <span className="font-mono text-emerald-300">
                    {liveStats?.volume != null ? `${liveStats.volume} m³` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Print Material Vol:</span>
                  <span className="font-mono text-slate-200">
                    {liveStats?.volume != null ? `${(liveStats.volume * 1000000).toFixed(1)} cm³` : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Print Surface:</span>
                  <span className="font-mono text-slate-200">
                    {liveStats?.surfaceArea != null ? `${(liveStats.surfaceArea * 10000).toFixed(1)} cm²` : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">A/V Ratio:</span>
                  <span className="font-mono text-slate-200">
                    {liveStats?.surfaceArea && liveStats?.volume && liveStats.volume > 0
                      ? `${(liveStats.surfaceArea / liveStats.volume).toFixed(1)} m⁻¹`
                      : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Slicer Ready:</span>
                  <span className="font-semibold text-cyan-300 text-[10px]">FDM / SLA (STL)</span>
                </div>
              </div>
            </CollapsibleSection>

            {/* Rigging & Animation */}
            <CollapsibleSection
              title="Rigging & Animation"
              icon={<Play className="w-3.5 h-3.5 text-lime-400" />}
              defaultOpen={false}
              badge={
                <span className="text-[10px] font-mono text-slate-400">
                  {liveStats?.animationClips && liveStats.animationClips.length > 0
                    ? `${liveStats.animationClips.length} Clips`
                    : 'Static'}
                </span>
              }
            >
              {liveStats?.animationClips && liveStats.animationClips.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Embedded Skeletal Clips:</span>
                    <span className="font-mono text-lime-400 font-bold">{liveStats.animationClips.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {liveStats.animationClips.map((clip, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-lime-950/40 border border-lime-500/30 text-[10px] text-lime-300 font-mono"
                      >
                        ▶ {clip}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="pt-1 text-[10px] text-slate-400 leading-relaxed">
                  Procedural turntable rotation, hover levitation, and harmonic scale motion available in viewport.
                </p>
              )}
            </CollapsibleSection>

            {/* QEM Optimization Metrics if present */}
            {(asset.attributes?.optimization_metrics || (asset as any).optimization_metrics) && (() => {
              const opt = asset.attributes?.optimization_metrics || (asset as any).optimization_metrics;
              return (
                <CollapsibleSection
                  title="Optimization"
                  icon={<Gauge className="w-3.5 h-3.5 text-cyan-400" />}
                  defaultOpen={false}
                  badge={
                    opt.optimized && opt.reduction_percentage > 0 ? (
                      <span className="text-[10px] font-semibold text-emerald-400">
                        -{opt.reduction_percentage.toFixed(1)}%
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">QEM</span>
                    )
                  }
                >
                  <div className="space-y-2 pt-1">
                    <div className="text-[10px] text-slate-400 flex items-center justify-between">
                      <span>Algorithm:</span>
                      <span className="font-mono text-slate-200">{opt.algorithm}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono bg-slate-900/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Orig Faces:</span>
                        <span className="text-slate-200 font-bold">{opt.original_face_count?.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Final Faces:</span>
                        <span className="text-cyan-400 font-bold">{opt.final_face_count?.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Reduction:</span>
                        <span className="text-emerald-400 font-bold">{opt.reduction_percentage?.toFixed(1)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Target Faces:</span>
                        <span className="text-slate-200">{opt.requested_target_faces ? opt.requested_target_faces.toLocaleString() : 'N/A'}</span>
                      </div>
                    </div>

                    {opt.warnings && opt.warnings.length > 0 && (
                      <div className="text-[10px] text-amber-300/90 bg-amber-950/40 p-1.5 rounded border border-amber-500/20">
                        {opt.warnings.join(' | ')}
                      </div>
                    )}
                  </div>
                </CollapsibleSection>
              );
            })()}

            {/* UV Information & Validation Specs if present */}
            {asset.attributes?.validation && (() => {
              const v = asset.attributes.validation;
              return (
                <CollapsibleSection
                  title="UV Information"
                  icon={<Sparkles className="w-3.5 h-3.5 text-indigo-400" />}
                  defaultOpen={false}
                  badge={
                    <span className="text-[10px] font-mono text-indigo-300">
                      {v.uv_chart_count ?? 0} Charts
                    </span>
                  }
                >
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-mono bg-slate-900/60 p-2 rounded-lg border border-slate-800/80 mt-1">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Watertight:</span>
                      <span className={v.is_watertight ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                        {v.is_watertight ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">UV Charts:</span>
                      <span className="text-indigo-400 font-bold">{v.uv_chart_count ?? 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Seam Verts:</span>
                      <span className="text-slate-200 font-bold">{v.seam_vertex_duplications ?? 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Surface:</span>
                      <span className="text-slate-200">{v.surface_area != null ? `${v.surface_area.toFixed(2)} m²` : 'N/A'}</span>
                    </div>
                  </div>
                </CollapsibleSection>
              );
            })()}
          </div>

          {/* Tags */}
          {asset.tags && asset.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Tag className="w-3 h-3 text-slate-500 mr-1" />
              {asset.tags.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-md bg-slate-800/60 border border-slate-700/40 text-[10px] text-slate-400"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}

          {/* Export & Download Buttons */}
          <div className="border-t border-slate-800/80 pt-3">
            <div className="flex items-center justify-between text-slate-400 mb-2 font-medium">
              <div className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Export Formats</span>
              </div>
              {onCaptureSnapshot && (
                <button
                  onClick={onCaptureSnapshot}
                  className="flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 transition-colors"
                  title="Capture Viewport Screenshot"
                >
                  <Camera className="w-3 h-3" />
                  <span>Snapshot</span>
                </button>
              )}
            </div>
            
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              <a
                href={api.getDownloadUrl(asset.id, 'glb')}
                download={`${asset.id}.glb`}
                className="flex flex-col items-center justify-center p-2 rounded-lg bg-cyan-950/40 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/50 hover:border-cyan-400 transition-all font-medium text-center"
              >
                <span className="text-xs font-bold tracking-wider">GLB</span>
                <span className="text-[9px] text-cyan-400/70">glTF Binary</span>
              </a>

              <a
                href={api.getDownloadUrl(asset.id, 'obj')}
                download={`${asset.id}.obj`}
                className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-800/60 border border-slate-700/60 text-slate-300 hover:bg-slate-700/60 hover:text-white transition-all font-medium text-center"
              >
                <span className="text-xs font-bold tracking-wider">OBJ</span>
                <span className="text-[9px] text-slate-400">Wavefront</span>
              </a>

              <a
                href={api.getDownloadUrl(asset.id, 'stl')}
                download={`${asset.id}.stl`}
                className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-800/60 border border-slate-700/60 text-slate-300 hover:bg-slate-700/60 hover:text-white transition-all font-medium text-center"
              >
                <span className="text-xs font-bold tracking-wider">STL</span>
                <span className="text-[9px] text-slate-400">3D Printing</span>
              </a>
            </div>

            {/* All-in-One ZIP Bundle Download Button */}
            <a
              href={api.getBundleUrl(asset.id)}
              download={`PolyGen_${asset.id}_bundle.zip`}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 border border-amber-500/40 text-amber-300 font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
              title="Download ZIP package with GLB, OBJ, STL, and manifest.json"
            >
              <Archive className="w-3.5 h-3.5 text-amber-400" />
              <span>Download Asset Bundle (.ZIP)</span>
            </a>

            {onDeleteAsset && (
              <button
                onClick={() => {
                  if (confirm(`Are you sure you want to delete "${asset.title}"?`)) {
                    onDeleteAsset(asset.id);
                  }
                }}
                className="w-full py-2 rounded-xl bg-rose-950/30 hover:bg-rose-900/40 border border-rose-500/30 text-rose-300 font-medium flex items-center justify-center gap-1.5 transition-colors mt-2"
                title="Delete this 3D model from storage"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Delete Asset</span>
              </button>
            )}
          </div>
        </>
      )}
      </div>
    </div>
  );
};
export default ModelInspector;
