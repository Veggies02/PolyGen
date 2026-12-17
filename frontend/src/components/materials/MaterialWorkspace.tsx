import React, { useMemo, useState } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Layers,
  Sparkles,
  Check,
  AlertTriangle,
  Download,
  Sliders,
  X,
} from 'lucide-react';
import { bakeProceduralMaterialMaps } from '../../materials/materialCompiler';
import {
  createDefaultMaterialGraph,
  updateNodeInputValue,
  updateNodeParamValue,
} from '../../materials/materialGraph';
import { generateStableId } from '../../materials/materialNode';
import { MATERIAL_PRESETS } from '../../materials/materialPresets';
import { getNodeDef } from '../../materials/materialRegistry';
import type {
  BakedTextureMaps,
  ColorRampStop,
  EvaluatedMaterialResult,
  GraphValidationResult,
  MaterialAssignmentMap,
  MaterialGraph,
} from '../../materials/materialTypes';
import type { SceneHierarchyNode } from '../../types';
import { MaterialPreview3D } from './MaterialPreview3D';
import { NodeGraphEditor } from './NodeGraphEditor';

interface MaterialWorkspaceProps {
  materials: Record<string, MaterialGraph>;
  activeMaterialId: string | null;
  assignments: MaterialAssignmentMap;
  evaluatedMaterials: Record<string, EvaluatedMaterialResult>;
  validationByMaterial: Record<string, GraphValidationResult>;
  selectedSceneNode: SceneHierarchyNode | null;
  rootSceneNode: SceneHierarchyNode | null;
  onSelectMaterial: (materialId: string) => void;
  onCreateMaterial: (graph: MaterialGraph) => void;
  onUpdateMaterialGraph: (materialId: string, next: MaterialGraph, recordHistory?: boolean) => void;
  onDeleteMaterial: (materialId: string) => void;
  onAssignMaterialToNode: (nodeId: string, materialId: string, applyToSubtree: boolean) => void;
  canUndoGraph: boolean;
  canRedoGraph: boolean;
  onUndoGraph: () => void;
  onRedoGraph: () => void;
  onClose?: () => void;
}

export const MaterialWorkspace: React.FC<MaterialWorkspaceProps> = ({
  materials,
  activeMaterialId,
  assignments,
  evaluatedMaterials,
  validationByMaterial,
  selectedSceneNode,
  rootSceneNode,
  onSelectMaterial,
  onCreateMaterial,
  onUpdateMaterialGraph,
  onDeleteMaterial,
  onAssignMaterialToNode,
  canUndoGraph,
  canRedoGraph,
  onUndoGraph,
  onRedoGraph,
  onClose,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [bakeResolution, setBakeResolution] = useState<number>(512);
  const [bakedMaps, setBakedMaps] = useState<BakedTextureMaps | null>(null);
  const [showPresets, setShowPresets] = useState(false);

  const materialList = useMemo(() => Object.values(materials), [materials]);
  const activeGraph = activeMaterialId ? materials[activeMaterialId] : materialList[0] || null;
  const activeEvaluated = activeGraph ? evaluatedMaterials[activeGraph.id] : undefined;
  const activeValidation = activeGraph ? validationByMaterial[activeGraph.id] : undefined;

  const selectedGraphNode = useMemo(
    () => activeGraph?.nodes.find((n) => n.id === selectedNodeId) || null,
    [activeGraph, selectedNodeId]
  );
  const selectedGraphNodeDef = selectedGraphNode ? getNodeDef(selectedGraphNode.type) : undefined;

  const assignedCount = useMemo(() => {
    if (!activeGraph) return 0;
    return Object.values(assignments.byNodeId).filter((id) => id === activeGraph.id).length;
  }, [assignments, activeGraph]);

  const handleCreateBlank = () => {
    const g = createDefaultMaterialGraph(`Material ${materialList.length + 1}`);
    onCreateMaterial(g);
    onSelectMaterial(g.id);
    setSelectedNodeId(null);
  };

  const handleCreateFromPreset = (presetId: string) => {
    const preset = MATERIAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const g = preset.buildGraph(generateStableId('mat'));
    onCreateMaterial(g);
    onSelectMaterial(g.id);
    setSelectedNodeId(null);
    setShowPresets(false);
  };

  const handleDuplicate = () => {
    if (!activeGraph) return;
    const copy: MaterialGraph = {
      ...JSON.parse(JSON.stringify(activeGraph)),
      id: generateStableId('mat'),
      name: `${activeGraph.name} Copy`,
      updatedAt: new Date().toISOString(),
    };
    onCreateMaterial(copy);
    onSelectMaterial(copy.id);
  };

  const handleBake = () => {
    if (!activeEvaluated) return;
    const baked = bakeProceduralMaterialMaps(activeEvaluated, bakeResolution);
    setBakedMaps(baked);
  };

  const downloadDataUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#0b0d13] text-slate-200 overflow-hidden">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-950/90 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-white">
              Procedural Material & Shader Node Editor
            </h2>
          </div>
          {activeGraph && (
            <input
              type="text"
              value={activeGraph.name}
              onChange={(e) =>
                onUpdateMaterialGraph(
                  activeGraph.id,
                  { ...activeGraph, name: e.target.value, updatedAt: new Date().toISOString() },
                  false
                )
              }
              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500 w-48"
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPresets((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-indigo-500 text-xs text-slate-200 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Presets ({MATERIAL_PRESETS.length})
          </button>

          {selectedSceneNode && activeGraph && (
            <button
              type="button"
              onClick={() => onAssignMaterialToNode(selectedSceneNode.id, activeGraph.id, false)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Assign to {selectedSceneNode.name}
            </button>
          )}

          {rootSceneNode && activeGraph && (
            <button
              type="button"
              onClick={() => onAssignMaterialToNode(rootSceneNode.id, activeGraph.id, true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
            >
              Apply to Whole Model
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              title="Back to 3D Viewport"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Presets Drawer */}
      {showPresets && (
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/90 grid grid-cols-2 sm:grid-cols-5 gap-2 shrink-0">
          {MATERIAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleCreateFromPreset(preset.id)}
              className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-800 bg-slate-950/70 hover:border-indigo-500 text-left cursor-pointer transition-colors"
            >
              <span
                className="w-6 h-6 rounded-full border border-slate-700 shrink-0"
                style={{ backgroundColor: preset.swatchHex }}
              />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">{preset.name}</div>
                <div className="text-[10px] text-slate-400 truncate">{preset.category}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Main 3-Column Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left: Material Browser */}
        <div className="w-56 border-r border-slate-800 bg-slate-950/60 flex flex-col shrink-0">
          <div className="p-2.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Materials ({materialList.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCreateBlank}
                title="New Material"
                className="p-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDuplicate}
                disabled={!activeGraph}
                title="Duplicate Material"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => activeGraph && onDeleteMaterial(activeGraph.id)}
                disabled={!activeGraph || materialList.length <= 1}
                title="Delete Material"
                className="p-1 rounded bg-slate-800 hover:bg-rose-900/70 text-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
            {materialList.map((mat) => {
              const ev = evaluatedMaterials[mat.id];
              const isActive = activeGraph?.id === mat.id;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => {
                    onSelectMaterial(mat.id);
                    setSelectedNodeId(null);
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left cursor-pointer border transition-colors ${
                    isActive
                      ? 'bg-indigo-950/50 border-indigo-500/60 text-white'
                      : 'bg-slate-900/40 border-transparent hover:bg-slate-900 text-slate-300'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-slate-700 shrink-0"
                    style={{ backgroundColor: ev?.pbr.baseColorHex || '#9aa0a8' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{mat.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {mat.nodes.length} nodes
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Interactive Node Graph Editor */}
        <div className="flex-1 min-w-0 p-2.5">
          {activeGraph && activeValidation ? (
            <NodeGraphEditor
              graph={activeGraph}
              validation={activeValidation}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              onChangeGraph={(next, record = true) =>
                onUpdateMaterialGraph(activeGraph.id, next, record)
              }
              canUndo={canUndoGraph}
              canRedo={canRedoGraph}
              onUndo={onUndoGraph}
              onRedo={onRedoGraph}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Select or create a material to open the node editor.
            </div>
          )}
        </div>

        {/* Right: Preview, Node Properties & Bake */}
        <div className="w-80 border-l border-slate-800 bg-slate-950/60 p-3 overflow-y-auto flex flex-col gap-3 shrink-0">
          {activeGraph && activeEvaluated && (
            <>
              <MaterialPreview3D
                evaluated={activeEvaluated}
                shape={activeGraph.previewSettings?.shape || 'sphere'}
                onChangeShape={(shape) =>
                  onUpdateMaterialGraph(
                    activeGraph.id,
                    {
                      ...activeGraph,
                      previewSettings: {
                        shape,
                        resolution: activeGraph.previewSettings?.resolution || 256,
                      },
                    },
                    false
                  )
                }
              />

              {/* Summary & Assignment */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-1.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Assigned Objects</span>
                  <span className="text-white font-mono">{assignedCount}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Metallic / Roughness</span>
                  <span className="text-white font-mono">
                    {activeEvaluated.pbr.metallic.toFixed(2)} / {activeEvaluated.pbr.roughness.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Alpha Mode</span>
                  <span className="text-white font-mono">{activeEvaluated.pbr.alphaMode}</span>
                </div>
                {activeEvaluated.unsupportedFeatures.length > 0 && (
                  <div className="mt-1 p-2 rounded-lg bg-amber-950/50 border border-amber-800/60 text-[10px] text-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{activeEvaluated.unsupportedFeatures[0]}</span>
                  </div>
                )}
              </div>

              {/* Selected Node Properties */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                  {selectedGraphNode && selectedGraphNodeDef
                    ? `${selectedGraphNodeDef.label} Properties`
                    : 'Node Properties'}
                </div>

                {!selectedGraphNode || !selectedGraphNodeDef ? (
                  <div className="text-[11px] text-slate-500 py-2">
                    Click a node in the graph to edit its parameters and socket defaults.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {/* Node Params */}
                    {selectedGraphNodeDef.params.map((param) => {
                      const val = selectedGraphNode.params[param.key] ?? param.defaultValue;
                      if (param.type === 'select') {
                        return (
                          <label key={param.key} className="flex flex-col gap-1 text-[11px]">
                            <span className="text-slate-400">{param.label}</span>
                            <select
                              value={String(val)}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeParamValue(activeGraph, selectedGraphNode.id, param.key, e.target.value),
                                  true
                                )
                              }
                              className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-xs"
                            >
                              {param.options?.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      }
                      if (param.type === 'number') {
                        return (
                          <label key={param.key} className="flex flex-col gap-1 text-[11px]">
                            <div className="flex justify-between text-slate-400">
                              <span>{param.label}</span>
                              <span className="font-mono text-white">{Number(val).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={param.min ?? 0}
                              max={param.max ?? 10}
                              step={param.step ?? 0.05}
                              value={Number(val)}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeParamValue(
                                    activeGraph,
                                    selectedGraphNode.id,
                                    param.key,
                                    Number(e.target.value)
                                  ),
                                  false
                                )
                              }
                              className="accent-indigo-500"
                            />
                          </label>
                        );
                      }
                      if (param.type === 'color') {
                        return (
                          <label key={param.key} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">{param.label}</span>
                            <input
                              type="color"
                              value={String(val)}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeParamValue(activeGraph, selectedGraphNode.id, param.key, e.target.value),
                                  true
                                )
                              }
                              className="w-8 h-6 rounded bg-transparent border border-slate-700 cursor-pointer"
                            />
                          </label>
                        );
                      }
                      if (param.type === 'boolean') {
                        return (
                          <label key={param.key} className="flex items-center justify-between text-[11px] cursor-pointer">
                            <span className="text-slate-400">{param.label}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeParamValue(activeGraph, selectedGraphNode.id, param.key, e.target.checked),
                                  true
                                )
                              }
                            />
                          </label>
                        );
                      }
                      if (param.type === 'colorRamp') {
                        const stops: ColorRampStop[] = Array.isArray(val) ? val : [];
                        return (
                          <div key={param.key} className="flex flex-col gap-1.5 text-[11px]">
                            <span className="text-slate-400">{param.label}</span>
                            {stops.map((stop, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={stop.color}
                                  onChange={(e) => {
                                    const nextStops = stops.map((s, i) =>
                                      i === idx ? { ...s, color: e.target.value } : s
                                    );
                                    onUpdateMaterialGraph(
                                      activeGraph.id,
                                      updateNodeParamValue(activeGraph, selectedGraphNode.id, param.key, nextStops),
                                      true
                                    );
                                  }}
                                  className="w-7 h-5 rounded border border-slate-700"
                                />
                                <input
                                  type="range"
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  value={stop.position}
                                  onChange={(e) => {
                                    const nextStops = stops.map((s, i) =>
                                      i === idx ? { ...s, position: Number(e.target.value) } : s
                                    );
                                    onUpdateMaterialGraph(
                                      activeGraph.id,
                                      updateNodeParamValue(activeGraph, selectedGraphNode.id, param.key, nextStops),
                                      false
                                    );
                                  }}
                                  className="flex-1 accent-indigo-500"
                                />
                                <span className="font-mono text-[10px] text-slate-400 w-8">
                                  {stop.position.toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      }
                      return null;
                    })}

                    {/* Unconnected Socket Defaults */}
                    {selectedGraphNodeDef.inputs.map((sock) => {
                      const isConnected = activeGraph.connections.some(
                        (c) => c.toNodeId === selectedGraphNode.id && c.toSocketId === sock.id
                      );
                      if (isConnected || sock.type === 'shader') return null;
                      const val = selectedGraphNode.inputs[sock.id] ?? sock.defaultValue;

                      if (sock.type === 'color') {
                        return (
                          <label key={sock.id} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">{sock.label}</span>
                            <input
                              type="color"
                              value={String(val || '#9aa0a8')}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeInputValue(activeGraph, selectedGraphNode.id, sock.id, e.target.value),
                                  true
                                )
                              }
                              className="w-8 h-6 rounded border border-slate-700 cursor-pointer"
                            />
                          </label>
                        );
                      }
                      if (sock.type === 'float') {
                        return (
                          <label key={sock.id} className="flex flex-col gap-1 text-[11px]">
                            <div className="flex justify-between text-slate-400">
                              <span>{sock.label}</span>
                              <span className="font-mono text-white">{Number(val ?? 0).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={sock.min ?? 0}
                              max={sock.max ?? 10}
                              step={sock.step ?? 0.01}
                              value={Number(val ?? 0)}
                              onChange={(e) =>
                                onUpdateMaterialGraph(
                                  activeGraph.id,
                                  updateNodeInputValue(
                                    activeGraph,
                                    selectedGraphNode.id,
                                    sock.id,
                                    Number(e.target.value)
                                  ),
                                  false
                                )
                              }
                              className="accent-indigo-500"
                            />
                          </label>
                        );
                      }
                      return null;
                    })}
                  </div>
                )}
              </div>

              {/* Texture Baking & Export */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Texture Baking
                  </span>
                  <select
                    value={bakeResolution}
                    onChange={(e) => setBakeResolution(Number(e.target.value))}
                    className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[11px] text-white"
                  >
                    <option value={256}>256 px</option>
                    <option value={512}>512 px</option>
                    <option value={1024}>1024 px</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleBake}
                  className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white cursor-pointer"
                >
                  Bake Procedural Maps
                </button>
                {bakedMaps && bakedMaps.materialId === activeGraph.id && (
                  <div className="flex flex-col gap-1.5 text-[11px]">
                    {[
                      { label: 'Base Color', url: bakedMaps.baseColorDataUrl, name: 'baseColor.png' },
                      { label: 'Metallic-Roughness', url: bakedMaps.metallicRoughnessDataUrl, name: 'metallicRoughness.png' },
                      { label: 'Normal', url: bakedMaps.normalDataUrl, name: 'normal.png' },
                      { label: 'AO', url: bakedMaps.aoDataUrl, name: 'ao.png' },
                      { label: 'Emissive', url: bakedMaps.emissiveDataUrl, name: 'emissive.png' },
                    ]
                      .filter((m) => Boolean(m.url))
                      .map((m) => (
                        <div key={m.label} className="flex items-center justify-between bg-slate-950/70 px-2 py-1 rounded">
                          <span className="text-slate-300">{m.label}</span>
                          <button
                            type="button"
                            onClick={() => m.url && downloadDataUrl(m.url, m.name)}
                            className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PNG
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
