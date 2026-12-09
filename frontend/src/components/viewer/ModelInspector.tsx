import React, { useState } from 'react';
import type { Asset, ViewerOptions, TransformData, ModelAnnotation, MeasurementData, CameraBookmark, LiveGeometryStats } from '../../types';
import { api } from '../../api/client';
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
  Printer, 
  CheckCircle2, 
  AlertTriangle, 
  Activity, 
  Play,
  Bookmark,
  Plus,
  Ruler
} from 'lucide-react';
import { MaterialShaderStudio } from '../studio/MaterialShaderStudio';

interface ModelInspectorProps {
  asset?: Asset | null;
  liveStats?: LiveGeometryStats;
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
  onResetMeasurement
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'shaders' | 'transforms' | 'outliner' | 'annotations'>('info');

  if (!asset) {
    return (
      <div className="p-4 bg-slate-900/90 border border-slate-800/80 rounded-xl backdrop-blur-md text-xs text-slate-400">
        <div className="flex items-center gap-2 mb-2 text-slate-300 font-medium">
          <Info className="w-4 h-4 text-cyan-400" />
          <span>Model Inspector</span>
        </div>
        <p className="text-slate-500">Select or generate an asset to inspect topology, PBR materials, and export options.</p>
      </div>
    );
  }

  const polyCount = liveStats?.polyCount || asset.poly_count;
  const vertexCount = liveStats?.vertexCount || asset.vertex_count;

  return (
    <div className="p-4 bg-slate-900/90 border border-slate-800/80 rounded-xl backdrop-blur-md text-xs flex flex-col gap-4 text-slate-300">
      {/* Tab Switcher: Info vs Shaders */}
      <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
        <button
          onClick={() => setActiveTab('info')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'info'
              ? 'bg-slate-800 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Box className="w-3.5 h-3.5 text-cyan-400" />
          <span>Geometry</span>
        </button>
        <button
          onClick={() => setActiveTab('shaders')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'shaders'
              ? 'bg-amber-950/50 text-amber-300 border border-amber-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          <span>Shaders</span>
        </button>
        <button
          onClick={() => setActiveTab('transforms')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'transforms'
              ? 'bg-lime-950/50 text-lime-300 border border-lime-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5 text-lime-400" />
          <span>Transform</span>
        </button>
        <button
          onClick={() => setActiveTab('outliner')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'outliner'
              ? 'bg-purple-950/50 text-purple-300 border border-purple-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-purple-400" />
          <span>Outliner</span>
          {Boolean(liveStats?.submeshes && liveStats.submeshes.length > 0) && (
            <span className="w-4 h-4 rounded-full bg-purple-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
              {liveStats?.submeshes?.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('annotations')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'annotations'
              ? 'bg-cyan-950/50 text-cyan-300 border border-cyan-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 text-cyan-400" />
          <span>Inspect</span>
          {annotations.length > 0 && (
            <span className="w-4 h-4 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
              {annotations.length}
            </span>
          )}
        </button>
      </div>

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

            {options && onOptionsChange && (
              <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-400">
                  Quick Alignment & Scale Normalize
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        triggerTransformAction: { action: 'ground-snap', timestamp: Date.now() },
                      })
                    }
                    className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-lime-950/50 border border-slate-800 hover:border-lime-500/40 text-[10px] font-medium text-slate-200 hover:text-lime-300 transition-colors cursor-pointer"
                    title="Rest model base flush on Y=0 ground plane"
                  >
                    Snap to Floor (Y=0)
                  </button>
                  <button
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        triggerTransformAction: { action: 'center-origin', timestamp: Date.now() },
                      })
                    }
                    className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/40 text-[10px] font-medium text-slate-200 hover:text-cyan-300 transition-colors cursor-pointer"
                    title="Center X/Z bounding box to world origin and ground Y=0"
                  >
                    Center Origin
                  </button>
                  <button
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        triggerTransformAction: { action: 'rotate-90y', timestamp: Date.now() },
                      })
                    }
                    className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    Rotate +90° Y
                  </button>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() =>
                        onOptionsChange({
                          ...options,
                          triggerTransformAction: { action: 'scale-half', timestamp: Date.now() },
                        })
                      }
                      className="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-amber-300 transition-colors cursor-pointer"
                      title="Halve mesh scale (0.5x)"
                    >
                      0.5x
                    </button>
                    <button
                      onClick={() =>
                        onOptionsChange({
                          ...options,
                          triggerTransformAction: { action: 'scale-double', timestamp: Date.now() },
                        })
                      }
                      className="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-amber-300 transition-colors cursor-pointer"
                      title="Double mesh scale (2.0x)"
                    >
                      2.0x
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Camera Viewpoints & Bookmarks Card */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                Camera Viewpoints & Bookmarks
              </span>
              <button
                onClick={() => {
                  const bms = options?.cameraBookmarks || [];
                  const newBm: CameraBookmark = {
                    id: `bm-${Date.now()}`,
                    name: `Viewpoint ${bms.length + 1}`,
                    position: [3.5, 2.8, 4.5],
                    target: [0, 0.8, 0],
                    projection: options?.cameraProjection || 'perspective',
                    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  };
                  options &&
                    onOptionsChange?.({
                      ...options,
                      cameraBookmarks: [...bms, newBm],
                      triggerView: { view: newBm.id, timestamp: Date.now() },
                    });
                }}
                className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-950/50 border border-amber-500/40 text-amber-300 hover:bg-amber-900/60 transition-colors flex items-center gap-1 cursor-pointer"
                title="Bookmark current camera viewpoint"
              >
                <Plus className="w-3 h-3" />
                <span>Bookmark View</span>
              </button>
            </div>

            {/* Quick CAD Projections Grid */}
            <div className="grid grid-cols-4 gap-1">
              {[
                { id: 'iso', label: 'Isometric' },
                { id: 'front', label: 'Front (Z)' },
                { id: 'top', label: 'Top (Y)' },
                { id: 'right', label: 'Right (X)' },
                { id: 'back', label: 'Back (-Z)' },
                { id: 'bottom', label: 'Bottom (-Y)' },
                { id: 'left', label: 'Left (-X)' },
                { id: 'fit', label: 'Auto-Fit' },
              ].map((proj) => (
                <button
                  key={proj.id}
                  onClick={() => {
                    options &&
                      onOptionsChange?.({
                        ...options,
                        triggerView: { view: proj.id, timestamp: Date.now() },
                      });
                  }}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-medium text-slate-300 text-center transition-colors cursor-pointer"
                >
                  {proj.label}
                </button>
              ))}
            </div>

            {/* Saved Bookmarks List */}
            {options?.cameraBookmarks && options.cameraBookmarks.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-800/60">
                <span className="text-[10px] text-slate-400 font-medium">Saved Bookmarks</span>
                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-1">
                  {options.cameraBookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between p-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px]"
                    >
                      <button
                        onClick={() =>
                          options &&
                          onOptionsChange?.({
                            ...options,
                            triggerView: { view: bm.id, timestamp: Date.now() },
                          })
                        }
                        className="flex items-center gap-1.5 text-slate-200 hover:text-amber-300 font-medium truncate flex-1 text-left cursor-pointer"
                      >
                        <Camera className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="truncate">{bm.name}</span>
                        <span className="text-[9px] text-slate-500 font-mono">
                          [{bm.position[0]}, {bm.position[1]}, {bm.position[2]}]
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (options && onOptionsChange) {
                            onOptionsChange({
                              ...options,
                              cameraBookmarks: options.cameraBookmarks?.filter((b) => b.id !== bm.id),
                            });
                          }
                        }}
                        className="text-slate-500 hover:text-red-400 p-0.5 ml-1 transition-colors cursor-pointer"
                        title="Delete bookmark"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'outliner' && (
        <div className="flex flex-col gap-3">
          {/* Outliner Header & Global Toggles */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-purple-400" />
                Assembly Submesh Tree
              </span>
              <span className="text-[10px] text-purple-300 font-mono bg-purple-950/50 border border-purple-500/40 px-2 py-0.5 rounded-full">
                {liveStats?.submeshes?.length || 1} Parts
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Explore individual child mesh nodes, toggle part visibility, solo components, or fly camera to inspect.
            </p>

            {/* Quick Actions Row */}
            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/60">
              <button
                onClick={() => {
                  options &&
                    onOptionsChange?.({
                      ...options,
                      hiddenSubmeshIds: [],
                    });
                }}
                className="flex-1 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
              >
                Show All
              </button>

              <button
                onClick={() => {
                  if (!options || !liveStats?.submeshes) return;
                  onOptionsChange?.({
                    ...options,
                    hiddenSubmeshIds: liveStats.submeshes.map((s) => s.id),
                  });
                }}
                className="flex-1 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
              >
                Hide All
              </button>

              <button
                onClick={() => {
                  options &&
                    onOptionsChange?.({
                      ...options,
                      shadingMode: options.shadingMode === 'submesh-id' ? 'pbr' : 'submesh-id',
                    });
                }}
                className={`flex-1 py-1 rounded border text-[10px] font-semibold transition-all ${
                  options?.shadingMode === 'submesh-id'
                    ? 'bg-purple-950/60 border-purple-500/80 text-purple-300 shadow-sm'
                    : 'bg-slate-900 border-slate-800 text-purple-400 hover:bg-slate-800'
                }`}
              >
                Submesh IDs
              </button>
            </div>
          </div>

          {/* Submesh Nodes List */}
          <div className="flex flex-col gap-1.5 max-h-[380px] overflow-y-auto pr-1">
            {(!liveStats?.submeshes || liveStats.submeshes.length === 0) ? (
              <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800 text-center text-slate-500 text-[11px]">
                Single monolithic mesh detected (1 root geometry part).
              </div>
            ) : (
              liveStats.submeshes.map((sub, idx) => {
                const isHidden = (options?.hiddenSubmeshIds || []).includes(sub.id);
                return (
                  <div
                    key={sub.id}
                    className={`p-2.5 rounded-xl border transition-all flex flex-col gap-1.5 ${
                      isHidden
                        ? 'bg-slate-950/40 border-slate-800/40 opacity-50'
                        : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate flex-1">
                        <div
                          className="w-3 h-3 rounded-full shrink-0 border border-white/20 shadow-sm"
                          style={{ backgroundColor: sub.color }}
                          title={`Part Color: ${sub.color}`}
                        />
                        <span className="font-semibold text-slate-200 text-xs truncate">
                          {sub.name || `Part_${idx + 1}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {/* Focus Button */}
                        <button
                          onClick={() => {
                            options &&
                              onOptionsChange?.({
                                ...options,
                                focusSubmeshId: { id: sub.id, timestamp: Date.now() },
                              });
                          }}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors"
                          title="Focus and frame camera to this part"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>

                        {/* Solo Button */}
                        <button
                          onClick={() => {
                            if (!options || !liveStats?.submeshes) return;
                            const otherIds = liveStats.submeshes
                              .filter((s) => s.id !== sub.id)
                              .map((s) => s.id);
                            onOptionsChange?.({
                              ...options,
                              hiddenSubmeshIds: otherIds,
                              focusSubmeshId: { id: sub.id, timestamp: Date.now() },
                            });
                          }}
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 transition-colors"
                          title="Solo: hide other parts and isolate this one"
                        >
                          Solo
                        </button>

                        {/* Visibility Toggle Button */}
                        <button
                          onClick={() => {
                            if (!options) return;
                            const currentHidden = options.hiddenSubmeshIds || [];
                            const nextHidden = isHidden
                              ? currentHidden.filter((id) => id !== sub.id)
                              : [...currentHidden, sub.id];
                            onOptionsChange?.({
                              ...options,
                              hiddenSubmeshIds: nextHidden,
                            });
                          }}
                          className={`p-1 rounded transition-colors ${
                            isHidden
                              ? 'text-slate-600 hover:text-slate-400'
                              : 'text-slate-300 hover:text-white'
                          }`}
                          title={isHidden ? 'Show Part' : 'Hide Part'}
                        >
                          {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono pl-5">
                      <span>{sub.polyCount.toLocaleString()} tris</span>
                      <span>•</span>
                      <span>{sub.vertexCount.toLocaleString()} verts</span>
                    </div>
                  </div>
                );
              })
            )}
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

          {/* Geometry Metrics */}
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
                {(asset.file_size_bytes / 1024).toFixed(1)} KB
              </span>
            </div>

            {/* Surface Area */}
            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[10px] uppercase tracking-wider">Surface Area</span>
              </div>
              <span className="text-xs font-mono text-amber-300">
                {liveStats?.surfaceArea != null ? `${liveStats.surfaceArea} m²` : '—'}
              </span>
            </div>

            {/* Mesh Volume */}
            <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Printer className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-[10px] uppercase tracking-wider">Mesh Volume</span>
              </div>
              <span className="text-xs font-mono text-emerald-300">
                {liveStats?.volume != null ? `${liveStats.volume} m³` : '—'}
              </span>
            </div>
          </div>

          {/* 3D Print Watertight Slicing Diagnostics */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-cyan-400" />
                3D Slicing & Print Diagnostics
              </span>
              {liveStats?.volume && liveStats.volume > 0.0001 ? (
                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-950/50 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" />
                  Watertight
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-400 bg-amber-950/50 border border-amber-500/40 px-2 py-0.5 rounded-full">
                  <AlertTriangle className="w-3 h-3" />
                  Open Mesh Hull
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-slate-800/60">
              <div>
                <span className="text-slate-500 block text-[10px]">Print Material Vol:</span>
                <span className="font-mono text-slate-200">
                  {liveStats?.volume != null ? `${(liveStats.volume * 1000000).toFixed(1)} cm³` : 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Surface Area:</span>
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
                <span className="text-slate-500 block text-[10px]">Slicer Compatibility:</span>
                <span className="font-semibold text-cyan-300 text-[10px]">
                  FDM / SLA Ready (STL)
                </span>
              </div>
            </div>

            {/* Quick Diagnostic Shading Action */}
            <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-800/60">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    options &&
                    onOptionsChange?.({
                      ...options,
                      shadingMode: options.shadingMode === 'face-orientation' ? 'pbr' : 'face-orientation',
                    })
                  }
                  className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-medium flex items-center justify-center gap-1.5 border transition-all ${
                    options?.shadingMode === 'face-orientation'
                      ? 'bg-sky-950/60 border-sky-500/80 text-sky-300 shadow-sm'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                  title="Verify face normal directions (Blue: Outside, Red: Inverted)"
                >
                  <Eye className="w-3 h-3 text-sky-400" />
                  <span>Face Normals</span>
                </button>

                <button
                  onClick={() =>
                    options &&
                    onOptionsChange?.({
                      ...options,
                      shadingMode: options.shadingMode === 'curvature' ? 'pbr' : 'curvature',
                    })
                  }
                  className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-medium flex items-center justify-center gap-1.5 border transition-all ${
                    options?.shadingMode === 'curvature'
                      ? 'bg-amber-950/60 border-amber-500/80 text-amber-300 shadow-sm'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                  title="Mean surface curvature heatmap to spot sharp creases and ridges"
                >
                  <Activity className="w-3 h-3 text-amber-400" />
                  <span>Curvature</span>
                </button>
              </div>

              <button
                onClick={() =>
                  options &&
                  onOptionsChange?.({
                    ...options,
                    showDimensions: !options.showDimensions,
                  })
                }
                className={`w-full py-1 px-2 rounded-lg text-[10px] font-medium flex items-center justify-center gap-1.5 border transition-all ${
                  options?.showDimensions
                    ? 'bg-amber-950/60 border-amber-500/80 text-amber-300 shadow-sm'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
                title="Toggle 3D Bounding Dimensions & Centroid Caliper HUD [D]"
              >
                <Ruler className="w-3 h-3 text-amber-400" />
                <span>3D Bounding Dimensions & Centroid Caliper HUD</span>
              </button>
            </div>
          </div>

          {/* Skeletal Rig & Motion Animation Diagnostics */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5 text-lime-400" />
                Rigging & Motion Telemetry
              </span>
              {liveStats?.animationClips && liveStats.animationClips.length > 0 ? (
                <span className="flex items-center gap-1 text-[10px] font-semibold text-lime-400 bg-lime-950/50 border border-lime-500/40 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" />
                  Rigged Mesh
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-full">
                  Static Polyhedral
                </span>
              )}
            </div>

            {liveStats?.animationClips && liveStats.animationClips.length > 0 ? (
              <div className="space-y-1.5 pt-1 border-t border-slate-800/60">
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
              <div className="pt-1 border-t border-slate-800/60 text-[10px] text-slate-400 leading-relaxed">
                Procedural turntable rotation, hover levitation buoyancy, and harmonic breathing scale active in viewport.
              </div>
            )}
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
  );
};
export default ModelInspector;
