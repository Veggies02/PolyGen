import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { 
  Asset, 
  JobStatus, 
  ProviderInfo, 
  StatsOverview, 
  GenerationSettings, 
  ViewerOptions, 
  TransformData,
  ModelAnnotation,
  MeasurementData,
  SceneHierarchyNode,
  MaterialEditProps,
  SceneEditorBridge,
  ProjectSummary,
  SaveStatus,
} from './types';
import {
  clearRecoverySnapshot,
  loadRecoverySnapshot,
  saveRecoverySnapshot,
  type RecoverySnapshot,
} from './utils/projectRecovery';
import {
  createEmptyHistory,
  pushEditAction,
  stepRedo,
  stepUndo,
  type EditHistoryState,
} from './utils/assemblyHistory';
import type {
  BooleanOpType,
  SliceKeepMode,
  SnapConfig,
  SubElementSelection,
} from './modeling/modelingTypes';
import { createEmptySubSelection } from './modeling/meshSelection';
import { modelingApi } from './modeling/modelingOperations';
import type {
  ModifierType,
  ParametricComponentState,
  ParametricPrimitiveType,
} from './modeling/modifiers/modifierTypes';
import { getDefaultParamsForPrimitive } from './modeling/modifiers/parametricPrimitives';
import {
  addModifierToStack,
  removeModifierFromStack,
  reorderModifierInStack,
  toggleModifierInStack,
  updateModifierParamsInStack,
} from './modeling/modifiers/modifierStack';
import {
  evaluateParametricComponent,
  resolveParametricDependencies,
} from './modeling/modifiers/modifierEvaluator';
import type { SketchDocument, SketchPlane } from './modeling/sketches/sketchTypes';
import { createSketchDocument } from './modeling/sketches/sketchManager';
import { extractClosedProfilesMeters } from './modeling/sketches/sketchGeometry';
import type { FeatureRecord } from './modeling/features/featureTypes';
import { toggleFeatureSuppression, validateFeatureReferences } from './modeling/features/featureHistory';
import { SketchEditorOverlay } from './components/studio/SketchEditorOverlay';
import type {
  EvaluatedMaterialResult,
  GraphValidationResult,
  MaterialAssignmentMap,
  MaterialGraph,
} from './materials/materialTypes';
import { createDefaultMaterialGraph } from './materials/materialGraph';
import { MaterialGraphEvaluator } from './materials/materialEvaluator';
import { validateMaterialGraph } from './materials/materialValidation';
import { compileToThreeMaterial } from './materials/materialCompiler';
import {
  deserializeMaterialsState,
  serializeMaterialsState,
} from './materials/materialSerialization';
import { MaterialWorkspace } from './components/materials/MaterialWorkspace';
import type { RenderProgressState, SceneRenderConfig } from './rendering/renderTypes';
import { getDefaultRenderConfig } from './rendering/renderPresets';
import {
  deserializeRenderConfig,
  serializeRenderConfig,
} from './rendering/renderSerialization';
import { RenderingWorkspace } from './components/rendering/RenderingWorkspace';
import { api } from './api/client';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { Canvas3D } from './components/viewer/Canvas3D';
import { ModelInspector } from './components/viewer/ModelInspector';
import { PromptBox } from './components/studio/PromptBox';
import { SettingsPanel } from './components/studio/SettingsPanel';
import { JobProgressModal } from './components/studio/JobProgressModal';
import { GenerationHistoryModal } from './components/studio/GenerationHistoryModal';
import { RenderStudioModal } from './components/studio/RenderStudioModal';
import { DashboardView } from './components/dashboard/DashboardView';
import { AssetGalleryView } from './components/gallery/AssetGalleryView';
import { PromptLabView } from './components/studio/PromptLabView';
import { ProjectBrowserView } from './components/projects/ProjectBrowserView';
import { 
  CommandPaletteModal, 
  ConfigApiModal, 
  HelpModal
} from './components/modals/ActionModals';
import {
  AlertCircle,
  RefreshCw,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
} from 'lucide-react';

export const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<'dashboard' | 'studio' | 'gallery' | 'promptlab' | 'projects'>('dashboard');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [activeAsset, setActiveAsset] = useState<Asset | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Zen Mode state (Fullscreen Mixar Viewport)
  const [isZenMode, setIsZenMode] = useState<boolean>(false);

  // Collapsible Workspace Panels (session-persisted)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = sessionStorage.getItem('polygen.sidebarCollapsed');
      return saved !== null ? saved === 'true' : (typeof window !== 'undefined' && window.innerWidth < 1280);
    } catch {
      return false;
    }
  });
  const [isGeneratorOpen, setIsGeneratorOpen] = useState<boolean>(() => {
    try {
      const saved = sessionStorage.getItem('polygen.generatorOpen');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(() => {
    try {
      const saved = sessionStorage.getItem('polygen.inspectorOpen');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try { sessionStorage.setItem('polygen.sidebarCollapsed', String(isSidebarCollapsed)); } catch {}
  }, [isSidebarCollapsed]);
  useEffect(() => {
    try { sessionStorage.setItem('polygen.generatorOpen', String(isGeneratorOpen)); } catch {}
  }, [isGeneratorOpen]);
  useEffect(() => {
    try { sessionStorage.setItem('polygen.inspectorOpen', String(isInspectorOpen)); } catch {}
  }, [isInspectorOpen]);

  // Global Action Modals state
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isConfigApiOpen, setIsConfigApiOpen] = useState<boolean>(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [isRenderStudioOpen, setIsRenderStudioOpen] = useState<boolean>(false);
  const [helpModalSection, setHelpModalSection] = useState<'guides' | 'faq' | 'support' | null>(null);

  // Live Three.js Geometry Telemetry
  const [liveStats, setLiveStats] = useState<{
    polyCount: number;
    vertexCount: number;
    dimensions: { x: number; y: number; z: number };
    materialCount: number;
    surfaceArea?: number;
    volume?: number;
    animationClips?: string[];
  }>({
    polyCount: 0,
    vertexCount: 0,
    dimensions: { x: 0, y: 0, z: 0 },
    materialCount: 0,
  });

  // Live Transform Telemetry & Explode Assembly State
  const [transformData, setTransformData] = useState<TransformData>({
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  const [explodeFactor, setExplodeFactor] = useState<number>(0);

  // Hierarchical Assembly Tree & Editing State (GEM-06 / GEM-07)
  const [hierarchyTree, setHierarchyTree] = useState<SceneHierarchyNode | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hiddenNodeIds, setHiddenNodeIds] = useState<Record<string, boolean>>({});
  const [editHistory, setEditHistory] = useState<EditHistoryState>(() => createEmptyHistory());
  const editorBridgeRef = useRef<SceneEditorBridge | null>(null);

  // GEM-09 Native Project & Autosave/Recovery State
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProjectName, setActiveProjectName] = useState<string>('Untitled Project');
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [recoverySession, setRecoverySession] = useState<RecoverySnapshot | null>(() => loadRecoverySnapshot());

  // GEM-10 Parametric & Non-Destructive Modifier State
  const [parametricStates, setParametricStates] = useState<Record<string, ParametricComponentState>>({});
  const [evalStatus, setEvalStatus] = useState<'idle' | 'evaluating' | 'cached' | 'error'>('idle');
  const [evalError, setEvalError] = useState<string | null>(null);
  const evalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // GEM-11 CAD Sketching & Feature History State
  const [sketches, setSketches] = useState<Record<string, SketchDocument>>({});
  const [activeSketchId, setActiveSketchId] = useState<string | null>(null);
  const [featureHistory, setFeatureHistory] = useState<FeatureRecord[]>([]);

  // GEM-12 Procedural Materials & Visual Node Editor State
  const initialDefaultMat = useRef<MaterialGraph>(createDefaultMaterialGraph('Default PBR', 'mat_default'));
  const [materials, setMaterials] = useState<Record<string, MaterialGraph>>(() => ({
    [initialDefaultMat.current.id]: initialDefaultMat.current,
  }));
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(
    () => initialDefaultMat.current.id
  );
  const [materialAssignments, setMaterialAssignments] = useState<MaterialAssignmentMap>({
    byNodeId: {},
  });
  const [isMaterialWorkspaceOpen, setIsMaterialWorkspaceOpen] = useState(false);
  const [renderConfig, setRenderConfig] = useState<SceneRenderConfig>(() => getDefaultRenderConfig());
  const [isRenderingWorkspaceOpen, setIsRenderingWorkspaceOpen] = useState(false);
  const [renderProgress, setRenderProgress] = useState<RenderProgressState>({
    status: 'idle',
    progress: 0,
    message: 'Ready to render.',
  });
  const renderAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      editorBridgeRef.current?.applyRenderConfig(renderConfig);
    }, 50);
    return () => clearTimeout(timer);
  }, [renderConfig]);

  const handleStartFinalRender = useCallback(async () => {
    if (!editorBridgeRef.current) return;
    renderAbortRef.current?.abort();
    const ac = new AbortController();
    renderAbortRef.current = ac;
    setRenderProgress({ status: 'preparing', progress: 5, message: 'Initializing render...' });
    const res = await editorBridgeRef.current.executeFinalRender(
      renderConfig,
      (st: RenderProgressState) => setRenderProgress(st),
      ac.signal
    );
    setRenderProgress(res);
  }, [renderConfig]);

  const handleCancelFinalRender = useCallback(() => {
    renderAbortRef.current?.abort();
  }, []);
  const materialEvaluatorRef = useRef<MaterialGraphEvaluator>(new MaterialGraphEvaluator());
  const compiledThreeMatsRef = useRef<Map<string, any>>(new Map());
  const [matGraphHistory, setMatGraphHistory] = useState<{
    past: Record<string, MaterialGraph>[];
    future: Record<string, MaterialGraph>[];
  }>({ past: [], future: [] });

  const validationByMaterial = React.useMemo(() => {
    const out: Record<string, GraphValidationResult> = {};
    for (const [id, g] of Object.entries(materials)) {
      out[id] = validateMaterialGraph(g);
    }
    return out;
  }, [materials]);

  const evaluatedMaterials = React.useMemo(() => {
    const out: Record<string, EvaluatedMaterialResult> = {};
    for (const [id, g] of Object.entries(materials)) {
      out[id] = materialEvaluatorRef.current.evaluate(
        g,
        g.previewSettings?.resolution || 256
      );
    }
    return out;
  }, [materials]);

  // Apply assigned procedural materials to live Three.js nodes (debounced, without scene rebuild)
  useEffect(() => {
    const timer = setTimeout(() => {
      const bridge = editorBridgeRef.current;
      if (!bridge) return;
      for (const [nodeId, matId] of Object.entries(materialAssignments.byNodeId)) {
        const ev = evaluatedMaterials[matId];
        if (!ev || !ev.valid) continue;
        const existingThreeMat = compiledThreeMatsRef.current.get(matId);
        const compiled = compileToThreeMaterial(ev, existingThreeMat);
        compiledThreeMatsRef.current.set(matId, compiled);
        bridge.applyProceduralMaterial(nodeId, compiled, false);
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [evaluatedMaterials, materialAssignments]);

  const handleUpdateMaterialGraph = useCallback(
    (materialId: string, next: MaterialGraph, recordHistory = true) => {
      setMaterials((prev) => {
        if (recordHistory) {
          setMatGraphHistory((h) => ({
            past: [...h.past.slice(-24), prev],
            future: [],
          }));
        }
        return { ...prev, [materialId]: next };
      });
      setIsDirty(true);
      setSaveStatus('unsaved');
    },
    []
  );

  const handleUndoMaterialGraph = useCallback(() => {
    setMatGraphHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setMaterials((cur) => {
        setMatGraphHistory((inner) => ({
          past: inner.past.slice(0, -1),
          future: [cur, ...inner.future.slice(0, 24)],
        }));
        return previous;
      });
      return h;
    });
  }, []);

  const handleRedoMaterialGraph = useCallback(() => {
    setMatGraphHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setMaterials((cur) => {
        setMatGraphHistory((inner) => ({
          past: [...inner.past.slice(-24), cur],
          future: inner.future.slice(1),
        }));
        return next;
      });
      return h;
    });
  }, []);

  const handleAssignMaterialToNode = useCallback(
    (nodeId: string, materialId: string, applyToSubtree: boolean) => {
      const ev = evaluatedMaterials[materialId];
      if (ev && ev.valid) {
        const existingThreeMat = compiledThreeMatsRef.current.get(materialId);
        const compiled = compileToThreeMaterial(ev, existingThreeMat);
        compiledThreeMatsRef.current.set(materialId, compiled);
        editorBridgeRef.current?.applyProceduralMaterial(nodeId, compiled, applyToSubtree);
      }

      setMaterialAssignments((prev) => {
        const nextByNode = { ...prev.byNodeId, [nodeId]: materialId };
        if (applyToSubtree && hierarchyTree) {
          const collectIds = (n: SceneHierarchyNode, active: boolean) => {
            const matched = active || n.id === nodeId;
            if (matched) nextByNode[n.id] = materialId;
            n.children.forEach((c) => collectIds(c, matched));
          };
          collectIds(hierarchyTree, false);
        }
        return { byNodeId: nextByNode };
      });
      setIsDirty(true);
      setSaveStatus('unsaved');
    },
    [evaluatedMaterials, hierarchyTree]
  );

  const handleCreateSketch = useCallback((plane: SketchPlane) => {
    const count = Object.keys(sketches).length + 1;
    const sk = createSketchDocument(`Sketch_${count}`, plane, 10);
    setSketches((prev) => ({ ...prev, [sk.id]: sk }));
    setFeatureHistory((prev) => [
      ...prev,
      {
        id: `feat_sk_${sk.id}`,
        name: `${sk.name} (${plane})`,
        type: 'sketch',
        sketchId: sk.id,
        params: { plane },
        dependencies: [],
        status: 'valid',
        visible: true,
        suppressed: false,
      },
    ]);
    setActiveSketchId(sk.id);
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, [sketches]);

  const handleToggleSketchVisibility = useCallback((sketchId: string) => {
    setSketches((prev) => {
      const sk = prev[sketchId];
      if (!sk) return prev;
      return { ...prev, [sketchId]: { ...sk, visible: !sk.visible } };
    });
  }, []);

  const handleSketchExtrude = useCallback(async (sketchId: string, depth: number) => {
    const sk = sketches[sketchId];
    if (!sk) return;
    const profiles = extractClosedProfilesMeters(sk);
    if (profiles.length === 0) {
      throw new Error('Sketch has no closed profile to extrude.');
    }
    const res = await modelingApi.sketchExtrude(profiles[0], sk.plane, depth, sk.origin3D, `${sk.name}_Extrude`);
    const tree = await editorBridgeRef.current?.addSubassemblyGlb(null, res.glb_base64);
    if (tree) setHierarchyTree(tree);
    setFeatureHistory((prev) => [
      ...prev,
      {
        id: `feat_ext_${Date.now().toString(36)}`,
        name: `Extrude (${sk.name}, ${depth}m)`,
        type: 'extrude',
        sketchId,
        params: { depth, plane: sk.plane },
        dependencies: [`feat_sk_${sketchId}`],
        status: 'valid',
        visible: true,
        suppressed: false,
      },
    ]);
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, [sketches]);

  const handleSketchRevolve = useCallback(async (sketchId: string, axis: 'x' | 'y', angleDeg: number) => {
    const sk = sketches[sketchId];
    if (!sk) return;
    const profiles = extractClosedProfilesMeters(sk);
    if (profiles.length === 0) {
      throw new Error('Sketch has no closed profile to revolve.');
    }
    const res = await modelingApi.sketchRevolve(profiles[0], sk.plane, axis, angleDeg, 32, sk.origin3D, `${sk.name}_Revolve`);
    const tree = await editorBridgeRef.current?.addSubassemblyGlb(null, res.glb_base64);
    if (tree) setHierarchyTree(tree);
    setFeatureHistory((prev) => [
      ...prev,
      {
        id: `feat_rev_${Date.now().toString(36)}`,
        name: `Revolve (${sk.name}, ${angleDeg}°)`,
        type: 'revolve',
        sketchId,
        params: { axis, angleDeg },
        dependencies: [`feat_sk_${sketchId}`],
        status: 'valid',
        visible: true,
        suppressed: false,
      },
    ]);
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, [sketches]);

  const handleSketchSweep = useCallback(async (sketchId: string) => {
    const sk = sketches[sketchId];
    if (!sk) return;
    const profiles = extractClosedProfilesMeters(sk);
    if (profiles.length === 0) {
      throw new Error('Sketch has no closed profile to sweep.');
    }
    const path3d: Array<[number, number, number]> = [
      [0, 0, 0],
      [0, 0.25, 0.15],
      [0, 0.5, 0.0],
    ];
    const res = await modelingApi.sketchSweep(profiles[0], path3d, `${sk.name}_Sweep`);
    const tree = await editorBridgeRef.current?.addSubassemblyGlb(null, res.glb_base64);
    if (tree) setHierarchyTree(tree);
    setFeatureHistory((prev) => [
      ...prev,
      {
        id: `feat_swp_${Date.now().toString(36)}`,
        name: `Sweep (${sk.name})`,
        type: 'sweep',
        sketchId,
        params: { pathPoints: path3d.length },
        dependencies: [`feat_sk_${sketchId}`],
        status: 'valid',
        visible: true,
        suppressed: false,
      },
    ]);
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, [sketches]);

  const handleToggleFeatureSuppression = useCallback((featureId: string) => {
    setFeatureHistory((prev) => validateFeatureReferences(toggleFeatureSuppression(prev, featureId), sketches));
  }, [sketches]);

  const scheduleParametricEval = useCallback((
    nodeId: string,
    nextStates: Record<string, ParametricComponentState>
  ) => {
    if (evalTimerRef.current) clearTimeout(evalTimerRef.current);
    setEvalStatus('evaluating');
    setEvalError(null);
    evalTimerRef.current = setTimeout(async () => {
      try {
        const target = nextStates[nodeId];
        if (!target) return;
        const baseGeo = editorBridgeRef.current?.getNodeBaseGeometry(nodeId);
        const res = await evaluateParametricComponent(target, baseGeo || undefined);
        if (res.cancelled) return;
        const snap = editorBridgeRef.current?.applyEvaluatedGeometry(nodeId, res.geometry, false);
        if (snap) setHierarchyTree(snap);
        setEvalStatus(res.fromCache ? 'cached' : 'idle');
        setIsDirty(true);
        setSaveStatus('unsaved');
      } catch (err: any) {
        setEvalStatus('error');
        setEvalError(err?.message || 'Parametric evaluation failed');
      }
    }, 180);
  }, []);

  const handleInitParametric = useCallback((nodeId: string, primitive: ParametricPrimitiveType) => {
    const defaults = getDefaultParamsForPrimitive(primitive);
    const created: ParametricComponentState = {
      componentId: nodeId,
      primitive,
      parameters: { ...defaults },
      defaultParameters: { ...defaults },
      units: 'm',
      dependencies: [],
      modifiers: [],
      appliedModifiers: [],
      dirty: false,
    };
    setParametricStates((prev) => {
      const next = { ...prev, [nodeId]: created };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleUpdateParametricParam = useCallback((nodeId: string, key: string, value: number) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const updatedNode: ParametricComponentState = {
        ...cur,
        parameters: { ...cur.parameters, [key]: value },
        dirty: true,
      };
      const withDeps = resolveParametricDependencies({ ...prev, [nodeId]: updatedNode }, nodeId);
      scheduleParametricEval(nodeId, withDeps);
      // Also evaluate any dirty dependent components
      for (const [cid, st] of Object.entries(withDeps)) {
        if (cid !== nodeId && st.dirty) {
          scheduleParametricEval(cid, withDeps);
        }
      }
      return withDeps;
    });
  }, [scheduleParametricEval]);

  const handleResetParametricParams = useCallback((nodeId: string) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, parameters: { ...cur.defaultParameters }, dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleAddModifier = useCallback((nodeId: string, type: ModifierType) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, modifiers: addModifierToStack(cur.modifiers, type), dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleRemoveModifier = useCallback((nodeId: string, modId: string) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, modifiers: removeModifierFromStack(cur.modifiers, modId), dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleToggleModifier = useCallback((nodeId: string, modId: string) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, modifiers: toggleModifierInStack(cur.modifiers, modId), dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleReorderModifier = useCallback((nodeId: string, modId: string, dir: 'up' | 'down') => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, modifiers: reorderModifierInStack(cur.modifiers, modId, dir), dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleUpdateModifierParams = useCallback((nodeId: string, modId: string, params: Record<string, any>) => {
    setParametricStates((prev) => {
      const cur = prev[nodeId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [nodeId]: { ...cur, modifiers: updateModifierParamsInStack(cur.modifiers, modId, params), dirty: true },
      };
      scheduleParametricEval(nodeId, next);
      return next;
    });
  }, [scheduleParametricEval]);

  const handleApplyModifiersPermanently = useCallback(async (nodeId: string) => {
    const cur = parametricStates[nodeId];
    if (!cur) return;
    const baseGeo = editorBridgeRef.current?.getNodeBaseGeometry(nodeId);
    const res = await evaluateParametricComponent(cur, baseGeo || undefined);
    if (res.cancelled) return;
    const snap = editorBridgeRef.current?.applyEvaluatedGeometry(nodeId, res.geometry, true);
    if (snap) setHierarchyTree(snap);
    setParametricStates((prev) => ({
      ...prev,
      [nodeId]: {
        ...cur,
        primitive: 'custom_mesh',
        appliedModifiers: [...cur.appliedModifiers, ...cur.modifiers.filter((m) => m.enabled).map((m) => m.type)],
        modifiers: [],
        dirty: false,
      },
    }));
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, [parametricStates]);

  const refreshProjects = useCallback(async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
    } catch {
      // backend may be starting up
    }
  }, []);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  const handleSaveCurrentProject = useCallback(async (saveAsName?: string) => {
    setSaveStatus('saving');
    try {
      const glbB64 = await editorBridgeRef.current?.exportFullSceneGlbBase64();
      if (!activeProjectId || saveAsName) {
        const name = saveAsName || activeProjectName || activeAsset?.title || 'Untitled Project';
        const created = await api.createProject({
          name,
          scene_glb_base64: glbB64,
          prompt: activeAsset?.prompt || undefined,
          hierarchy: hierarchyTree,
          units: 'm',
          modeling_history: editHistory.past,
          parametric_components: parametricStates,
          sketches,
          feature_history: featureHistory,
          materials: serializeMaterialsState(materials, materialAssignments, activeMaterialId),
          material_assignments: materialAssignments,
          render_settings: serializeRenderConfig(renderConfig),
        });
        setActiveProjectId(created.project_id);
        setActiveProjectName(created.name);
      } else {
        await api.saveProject(activeProjectId, {
          name: activeProjectName,
          scene_glb_base64: glbB64,
          hierarchy: hierarchyTree,
          modeling_history: editHistory.past,
          parametric_components: parametricStates,
          sketches,
          feature_history: featureHistory,
          materials: serializeMaterialsState(materials, materialAssignments, activeMaterialId),
          material_assignments: materialAssignments,
          render_settings: serializeRenderConfig(renderConfig),
        });
      }
      setIsDirty(false);
      setSaveStatus('saved');
      clearRecoverySnapshot();
      await refreshProjects();
    } catch {
      setSaveStatus('error');
    }
  }, [activeAsset, activeMaterialId, activeProjectId, activeProjectName, editHistory.past, featureHistory, hierarchyTree, materialAssignments, materials, parametricStates, refreshProjects, renderConfig, sketches]);

  const handleOpenProject = useCallback(async (projectId: string) => {
    const detail = await api.getProject(projectId);
    setActiveProjectId(detail.project_id);
    setActiveProjectName(detail.name);
    setParametricStates(detail.manifest?.parametric_components || {});
    setSketches(detail.manifest?.sketches || {});
    setFeatureHistory(detail.manifest?.feature_history || []);
    const restoredMats = deserializeMaterialsState(detail.manifest?.materials);
    const restoredAssignments = detail.manifest?.material_assignments?.byNodeId
      ? detail.manifest.material_assignments
      : restoredMats.assignments;
    if (Object.keys(restoredMats.materials).length > 0) {
      setMaterials(restoredMats.materials);
      setActiveMaterialId(restoredMats.activeMaterialId || null);
      setMaterialAssignments(restoredAssignments);
    }
    if (detail.manifest?.render_settings) {
      setRenderConfig(deserializeRenderConfig(detail.manifest.render_settings));
    }
    setCurrentView('studio');
    if (detail.scene_glb_base64) {
      // Wait a tick for Canvas3D to mount if coming from Projects view
      setTimeout(async () => {
        await editorBridgeRef.current?.loadSceneFromGlbBase64(detail.scene_glb_base64!);
        for (const [nodeId, matId] of Object.entries(restoredAssignments?.byNodeId || {})) {
          const graph = restoredMats.materials[matId as string];
          if (!graph) continue;
          const ev = materialEvaluatorRef.current.evaluate(
            graph,
            graph.previewSettings?.resolution || 256
          );
          if (!ev.valid) continue;
          const compiled = compileToThreeMaterial(ev, compiledThreeMatsRef.current.get(matId as string));
          compiledThreeMatsRef.current.set(matId as string, compiled);
          editorBridgeRef.current?.applyProceduralMaterial(nodeId, compiled, false);
        }
      }, 80);
    }
    setIsDirty(false);
    setSaveStatus('saved');
    clearRecoverySnapshot();
  }, []);

  const handleRestoreRecovery = useCallback(async () => {
    if (!recoverySession) return;
    setActiveProjectId(recoverySession.projectId);
    setActiveProjectName(recoverySession.name);
    if (recoverySession.parametricComponents) {
      setParametricStates(recoverySession.parametricComponents);
    }
    if (recoverySession.sketches) {
      setSketches(recoverySession.sketches);
    }
    if (recoverySession.featureHistory) {
      setFeatureHistory(recoverySession.featureHistory);
    }
    const restoredMats = deserializeMaterialsState(recoverySession.materials);
    const restoredAssignments = recoverySession.materialAssignments?.byNodeId
      ? (recoverySession.materialAssignments as MaterialAssignmentMap)
      : restoredMats.assignments;
    if (Object.keys(restoredMats.materials).length > 0) {
      setMaterials(restoredMats.materials);
      setActiveMaterialId(restoredMats.activeMaterialId || null);
      setMaterialAssignments(restoredAssignments);
    }
    if (recoverySession.renderSettings) {
      setRenderConfig(deserializeRenderConfig(recoverySession.renderSettings));
    }
    setCurrentView('studio');
    if (recoverySession.sceneGlbBase64) {
      setTimeout(async () => {
        await editorBridgeRef.current?.loadSceneFromGlbBase64(recoverySession.sceneGlbBase64!);
        for (const [nodeId, matId] of Object.entries(restoredAssignments?.byNodeId || {})) {
          const graph = restoredMats.materials[matId as string];
          if (!graph) continue;
          const ev = materialEvaluatorRef.current.evaluate(
            graph,
            graph.previewSettings?.resolution || 256
          );
          if (!ev.valid) continue;
          const compiled = compileToThreeMaterial(ev, compiledThreeMatsRef.current.get(matId as string));
          compiledThreeMatsRef.current.set(matId as string, compiled);
          editorBridgeRef.current?.applyProceduralMaterial(nodeId, compiled, false);
        }
      }, 80);
    }
    setIsDirty(true);
    setSaveStatus('unsaved');
    setRecoverySession(null);
  }, [recoverySession]);

  // Mark dirty when editHistory grows
  useEffect(() => {
    if (editHistory.past.length > 0) {
      setIsDirty(true);
      setSaveStatus('unsaved');
    }
  }, [editHistory.past.length]);

  // Debounced autosave & crash recovery snapshot every 30s when dirty
  useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(async () => {
      const glbB64 = await editorBridgeRef.current?.exportFullSceneGlbBase64().catch(() => null);
      saveRecoverySnapshot({
        projectId: activeProjectId,
        name: activeProjectName,
        prompt: activeAsset?.prompt || null,
        savedAt: new Date().toISOString(),
        hierarchy: hierarchyTree,
        sceneGlbBase64: glbB64 || null,
        parametricComponents: parametricStates,
        sketches,
        featureHistory,
        materials: serializeMaterialsState(materials, materialAssignments, activeMaterialId),
        materialAssignments,
        renderSettings: serializeRenderConfig(renderConfig),
      });
      if (activeProjectId) {
        await handleSaveCurrentProject();
      }
    }, 30000);
    return () => clearTimeout(timer);
  }, [activeAsset, activeProjectId, activeProjectName, handleSaveCurrentProject, hierarchyTree, isDirty]);
  const [subSelection, setSubSelection] = useState<SubElementSelection>(() => createEmptySubSelection('object'));
  const [snapConfig, setSnapConfig] = useState<SnapConfig>({
    enabled: false,
    gridSnap: true,
    vertexSnap: true,
    edgeSnap: false,
    increment: 0.05,
    threshold: 0.08,
  });

  const findTreeNode = useCallback((node: SceneHierarchyNode | null, id: string): SceneHierarchyNode | null => {
    if (!node) return null;
    if (node.id === id) return node;
    for (const c of node.children) {
      const found = findTreeNode(c, id);
      if (found) return found;
    }
    return null;
  }, []);

  const handleHierarchyChange = useCallback((tree: SceneHierarchyNode | null) => {
    setHierarchyTree(tree);
    setSelectedNodeId(null);
    setHiddenNodeIds({});
    setEditHistory(createEmptyHistory());
  }, []);

  const handleToggleNodeVisibility = useCallback((nodeId: string) => {
    setHiddenNodeIds((prev) => {
      const prevHidden = Boolean(prev[nodeId]);
      const nextHidden = !prevHidden;
      setEditHistory((h) => pushEditAction(h, { type: 'visibility', nodeId, prevHidden, nextHidden }));
      return { ...prev, [nodeId]: nextHidden };
    });
  }, []);

  const handleNodeTransformCommit = useCallback((nodeId: string, prev: TransformData, next: TransformData) => {
    setEditHistory((h) => pushEditAction(h, { type: 'transform', nodeId, prev, next }));
    const snap = editorBridgeRef.current?.getLiveHierarchyTree();
    if (snap) setHierarchyTree(snap);
  }, []);

  const handleUpdateNodeTransform = useCallback((nodeId: string, next: TransformData) => {
    const cur = findTreeNode(hierarchyTree, nodeId);
    const prev: TransformData = {
      position: cur?.position || [0, 0, 0],
      rotation: cur?.rotation || [0, 0, 0],
      scale: cur?.scale || [1, 1, 1],
    };
    editorBridgeRef.current?.setNodeTransform(nodeId, next);
    const snap = editorBridgeRef.current?.getLiveHierarchyTree();
    if (snap) setHierarchyTree(snap);
    setEditHistory((h) => pushEditAction(h, { type: 'transform', nodeId, prev, next }));
  }, [findTreeNode, hierarchyTree]);

  const handleUpdateNodeMaterial = useCallback((nodeId: string, next: MaterialEditProps, applyToSubtree = false) => {
    const cur = findTreeNode(hierarchyTree, nodeId);
    const prev: MaterialEditProps = cur?.materialProps || {
      colorHex: '#9aa0a8',
      metallic: 0.2,
      roughness: 0.6,
      opacity: 1,
      transparent: false,
    };
    editorBridgeRef.current?.setNodeMaterial(nodeId, next, applyToSubtree);
    const snap = editorBridgeRef.current?.getLiveHierarchyTree();
    if (snap) setHierarchyTree(snap);
    setEditHistory((h) => pushEditAction(h, { type: 'material', nodeId, prev, next, applyToSubtree }));
  }, [findTreeNode, hierarchyTree]);

  const handleAddSubassembly = useCallback(async (payload: {
    builder_name: string;
    parentId: string | null;
    position: [number, number, number];
  }) => {
    const res = await api.buildSubassembly({
      builder_name: payload.builder_name,
      position: payload.position,
    });
    const updatedTree = await editorBridgeRef.current?.addSubassemblyGlb(payload.parentId, res.glb_base64);
    if (updatedTree) {
      setHierarchyTree(updatedTree);
      setEditHistory((h) => pushEditAction(h, {
        type: 'add_node',
        parentId: payload.parentId,
        nodeId: res.assembly_id,
        nodeName: res.name,
      }));
    }
  }, []);

  const handleRemoveNode = useCallback((nodeId: string) => {
    const removed = findTreeNode(hierarchyTree, nodeId);
    if (!removed) return;
    const updatedTree = editorBridgeRef.current?.removeNode(nodeId);
    if (updatedTree) {
      setHierarchyTree(updatedTree);
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(null);
      }
      setEditHistory((h) => pushEditAction(h, {
        type: 'remove_node',
        parentId: removed.parentId ?? null,
        node: removed,
      }));
    }
  }, [findTreeNode, hierarchyTree, selectedNodeId]);

  const handleDuplicateNode = useCallback((nodeId: string) => {
    const snap = editorBridgeRef.current?.duplicateNode(nodeId, [0.35, 0, 0]);
    if (snap) setHierarchyTree(snap);
  }, []);

  const handleMirrorNode = useCallback((nodeId: string, axis: 'x' | 'y' | 'z', space: 'local' | 'world') => {
    const snap = editorBridgeRef.current?.mirrorNode(nodeId, axis, space);
    if (snap) setHierarchyTree(snap);
  }, []);

  const handleBooleanOp = useCallback(async (nodeAId: string, nodeBId: string, op: BooleanOpType) => {
    const glbA = await editorBridgeRef.current?.exportNodeGlbBase64(nodeAId);
    const glbB = await editorBridgeRef.current?.exportNodeGlbBase64(nodeBId);
    if (!glbA || !glbB) throw new Error('Select two valid mesh components for Boolean CSG.');
    const res = await modelingApi.booleanOp(glbA, glbB, op);
    const replaced = await editorBridgeRef.current?.replaceNodeGeometryFromGlb(nodeAId, res.glb_base64);
    if (replaced?.tree) {
      setHierarchyTree(replaced.tree);
      setEditHistory((h) => pushEditAction(h, {
        type: 'replace_geometry',
        nodeId: nodeAId,
        prevGeoKey: replaced.prevGeoKey,
        nextGeoKey: replaced.nextGeoKey,
      }));
    }
  }, []);

  const handleSliceNode = useCallback(async (nodeId: string, axis: 'x' | 'y' | 'z', keep: SliceKeepMode, cap: boolean) => {
    const glb = await editorBridgeRef.current?.exportNodeGlbBase64(nodeId);
    if (!glb) throw new Error('Select a valid mesh component to slice.');
    const normal: [number, number, number] = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    const node = findTreeNode(hierarchyTree, nodeId);
    const orig: [number, number, number] = node?.position || [0, 0, 0];
    const res = await modelingApi.sliceMesh(glb, normal, orig, keep, cap);
    const primarySlice = res.positive || res.negative;
    if (primarySlice) {
      const replaced = await editorBridgeRef.current?.replaceNodeGeometryFromGlb(nodeId, primarySlice.glb_base64);
      if (replaced?.tree) {
        setHierarchyTree(replaced.tree);
        setEditHistory((h) => pushEditAction(h, {
          type: 'replace_geometry',
          nodeId,
          prevGeoKey: replaced.prevGeoKey,
          nextGeoKey: replaced.nextGeoKey,
        }));
      }
    }
    if (keep === 'both' && res.negative) {
      const parentId = node?.parentId ?? null;
      const tree2 = await editorBridgeRef.current?.addSubassemblyGlb(parentId, res.negative.glb_base64);
      if (tree2) setHierarchyTree(tree2);
    }
  }, [findTreeNode, hierarchyTree]);

  const handleExtrudeFaces = useCallback(async (nodeId: string, faceIndices: number[], distance: number) => {
    const glb = await editorBridgeRef.current?.exportNodeGlbBase64(nodeId);
    if (!glb) throw new Error('Select a valid mesh component.');
    const res = await modelingApi.extrudeFaces(glb, faceIndices, distance);
    const replaced = await editorBridgeRef.current?.replaceNodeGeometryFromGlb(nodeId, res.glb_base64);
    if (replaced?.tree) {
      setHierarchyTree(replaced.tree);
      setEditHistory((h) => pushEditAction(h, {
        type: 'replace_geometry',
        nodeId,
        prevGeoKey: replaced.prevGeoKey,
        nextGeoKey: replaced.nextGeoKey,
      }));
    }
  }, []);

  const handleInsetFaces = useCallback(async (nodeId: string, faceIndices: number[], distance: number) => {
    const glb = await editorBridgeRef.current?.exportNodeGlbBase64(nodeId);
    if (!glb) throw new Error('Select a valid mesh component.');
    const res = await modelingApi.insetFaces(glb, faceIndices, distance);
    const replaced = await editorBridgeRef.current?.replaceNodeGeometryFromGlb(nodeId, res.glb_base64);
    if (replaced?.tree) {
      setHierarchyTree(replaced.tree);
      setEditHistory((h) => pushEditAction(h, {
        type: 'replace_geometry',
        nodeId,
        prevGeoKey: replaced.prevGeoKey,
        nextGeoKey: replaced.nextGeoKey,
      }));
    }
  }, []);

  const handleBevelEdges = useCallback(async (nodeId: string, width: number, segments: number) => {
    const glb = await editorBridgeRef.current?.exportNodeGlbBase64(nodeId);
    if (!glb) throw new Error('Select a valid mesh component.');
    const res = await modelingApi.bevelEdges(glb, width, segments);
    const replaced = await editorBridgeRef.current?.replaceNodeGeometryFromGlb(nodeId, res.glb_base64);
    if (replaced?.tree) {
      setHierarchyTree(replaced.tree);
      setEditHistory((h) => pushEditAction(h, {
        type: 'replace_geometry',
        nodeId,
        prevGeoKey: replaced.prevGeoKey,
        nextGeoKey: replaced.nextGeoKey,
      }));
    }
  }, []);

  const handleUndo = useCallback(() => {
    const { state, action } = stepUndo(editHistory);
    if (!action) return;
    setEditHistory(state);
    if (action.type === 'transform') {
      editorBridgeRef.current?.setNodeTransform(action.nodeId, action.prev);
      const snap = editorBridgeRef.current?.getLiveHierarchyTree();
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'material') {
      editorBridgeRef.current?.setNodeMaterial(action.nodeId, action.prev, action.applyToSubtree);
      const snap = editorBridgeRef.current?.getLiveHierarchyTree();
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'visibility') {
      setHiddenNodeIds((prev) => ({ ...prev, [action.nodeId]: action.prevHidden }));
    } else if (action.type === 'remove_node') {
      const snap = editorBridgeRef.current?.restoreNode(action.node.id);
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'replace_geometry') {
      const snap = editorBridgeRef.current?.restoreGeometrySnapshot(action.nodeId, action.prevGeoKey);
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'add_node') {
      const target = findTreeNode(hierarchyTree, action.nodeName) || findTreeNode(hierarchyTree, action.nodeId);
      if (target) {
        const snap = editorBridgeRef.current?.removeNode(target.id);
        if (snap) setHierarchyTree(snap);
        if (selectedNodeId === target.id) setSelectedNodeId(null);
      }
    }
  }, [editHistory, findTreeNode, hierarchyTree, selectedNodeId]);

  const handleRedo = useCallback(() => {
    const { state, action } = stepRedo(editHistory);
    if (!action) return;
    setEditHistory(state);
    if (action.type === 'transform') {
      editorBridgeRef.current?.setNodeTransform(action.nodeId, action.next);
      const snap = editorBridgeRef.current?.getLiveHierarchyTree();
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'material') {
      editorBridgeRef.current?.setNodeMaterial(action.nodeId, action.next, action.applyToSubtree);
      const snap = editorBridgeRef.current?.getLiveHierarchyTree();
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'visibility') {
      setHiddenNodeIds((prev) => ({ ...prev, [action.nodeId]: action.nextHidden }));
    } else if (action.type === 'remove_node') {
      const snap = editorBridgeRef.current?.removeNode(action.node.id);
      if (snap) setHierarchyTree(snap);
      if (selectedNodeId === action.node.id) setSelectedNodeId(null);
    } else if (action.type === 'replace_geometry') {
      const snap = editorBridgeRef.current?.restoreGeometrySnapshot(action.nodeId, action.nextGeoKey);
      if (snap) setHierarchyTree(snap);
    } else if (action.type === 'add_node') {
      const snap = editorBridgeRef.current?.restoreNode(action.nodeId) || editorBridgeRef.current?.restoreNode(action.nodeName);
      if (snap) setHierarchyTree(snap);
    }
  }, [editHistory, selectedNodeId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // 3D Viewport Annotations & Caliper Measurement State
  const [annotations, setAnnotations] = useState<ModelAnnotation[]>([]);
  const [measurementData, setMeasurementData] = useState<MeasurementData | null>(null);
  const focusAnnotationRef = useRef<((ann: ModelAnnotation) => void) | null>(null);
  const captureSnapshotRef = useRef<((options: { width: number; height: number; transparent: boolean; watermark: boolean }) => string) | null>(null);

  // 3D Viewer Configuration
  const [viewerOptions, setViewerOptions] = useState<ViewerOptions>({
    wireframe: false,
    grid: true,
    autoRotate: false,
    shadingMode: 'pbr',
    lightingPreset: 'studio',
    backgroundColor: '#0c0e14',
    exposure: 1.1,
    toneMapping: 'aces',
    motionMode: 'hover-float',
    playbackSpeed: 1.0,
    studioBackdrop: 'studio-vignette',
  });

  // Studio Generation Settings
  const [generationSettings, setGenerationSettings] = useState<GenerationSettings>({
    prompt: 'futuristic tactical stealth recon drone with dual thruster wings and sensor array',
    negative_prompt: '',
    provider: 'demo',
    style: 'scifi',
    poly_budget: 'medium',
    symmetry: true,
    seed: undefined,
  });

  // Active Job for modal tracking
  const [activeJob, setActiveJob] = useState<JobStatus | null>(null);

  // Global Keyboard Shortcuts (Ctrl+K / Cmd+K and Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
        setIsConfigApiOpen(false);
        setIsHistoryOpen(false);
        setIsRenderStudioOpen(false);
        setHelpModalSection(null);
        if (isZenMode) {
          setIsZenMode(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenMode]);

  // Fetch initial data
  const loadInitialData = useCallback(async () => {
    setBackendError(null);
    try {
      const [assetsData, providersData, statsData] = await Promise.all([
        api.listAssets(),
        api.getProviders(),
        api.getStats(),
      ]);

      setAssets(assetsData);
      setProviders(providersData);
      setStats(statsData);

      if (assetsData.length > 0 && !activeAsset) {
        setActiveAsset(assetsData[0]);
      }
    } catch (err: any) {
      console.error('Failed to connect to PolyGen backend:', err);
      setBackendError(
        'Unable to reach PolyGen FastAPI backend at http://127.0.0.1:8000. Ensure the backend server is running.'
      );
    }
  }, [activeAsset]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Handle Generate
  const handleGenerate = async () => {
    try {
      const job = await api.generate(generationSettings);
      setActiveJob(job);
    } catch (err: any) {
      alert(`Generation failed: ${err.message}`);
    }
  };

  // Poll Active Job
  useEffect(() => {
    if (!activeJob || activeJob.status === 'completed' || activeJob.status === 'failed') {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const updated = await api.getJob(activeJob.id);
        setActiveJob(updated);

        if (updated.status === 'completed') {
          const [updatedAssets, updatedStats] = await Promise.all([
            api.listAssets(),
            api.getStats(),
          ]);
          setAssets(updatedAssets);
          setStats(updatedStats);

          if (updated.asset_id) {
            const newAsset = updatedAssets.find((a) => a.id === updated.asset_id);
            if (newAsset) {
              setActiveAsset(newAsset);
            }
          }
        }
      } catch (err) {
        console.error('Failed polling job:', err);
      }
    }, 700);

    return () => clearInterval(interval);
  }, [activeJob]);

  // Handle Inspect Asset from any view
  const handleInspectAsset = (asset: Asset) => {
    setActiveAsset(asset);
    setCurrentView('studio');
  };

  const handleAssetProcessed = (newAsset: Asset, _newModelUrl?: string) => {
    setAssets((prev) => [newAsset, ...prev.filter((a) => a.id !== newAsset.id)]);
    setActiveAsset(newAsset);
    api.getStats().then(setStats).catch(console.error);
  };

  // Handle Delete Asset
  const handleDeleteAsset = async (id: string) => {
    try {
      await api.deleteAsset(id);
      const updated = assets.filter((a) => a.id !== id);
      setAssets(updated);
      if (activeAsset?.id === id) {
        setActiveAsset(updated.length > 0 ? updated[0] : null);
      }
      api.getStats().then(setStats).catch(() => {});
    } catch (err: any) {
      alert(`Failed to delete asset: ${err.message || 'Unknown error'}`);
    }
  };

  return (
    <div className="flex h-screen w-screen bg-[#090a0f] text-slate-200 overflow-hidden font-sans">
      {/* Sidebar (collapses in Zen Mode for distraction-free 3D work) */}
      {!isZenMode && (
        <Sidebar
          currentView={currentView}
          onSelectView={setCurrentView}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenHelp={(sec) => setHelpModalSection(sec)}
          onOpenConfigApi={() => setIsConfigApiOpen(true)}
          assetCount={assets.length}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Header (hidden in Zen Mode for full-bleed 3D viewport) */}
        {!isZenMode && (
          <Header
            currentView={currentView}
            onNavigateStudio={() => setCurrentView('studio')}
            onOpenConfigApi={() => setIsConfigApiOpen(true)}
            onOpenHistory={() => setIsHistoryOpen(true)}
            assetCount={assets.length}
          />
        )}

        {/* Floating Exit Zen Mode Button if in Zen Mode */}
        {isZenMode && (
          <div className="absolute top-3 right-4 z-50">
            <button
              onClick={() => setIsZenMode(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-xl transition-all"
              title="Exit Zen Mode (Esc)"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit Zen Mode</span>
            </button>
          </div>
        )}

        {/* Backend Error Banner */}
        {backendError && (
          <div className="p-3 bg-rose-950/90 border-b border-rose-500/40 text-xs text-rose-200 flex items-center justify-between px-6">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400" />
              <span>{backendError}</span>
            </div>
            <button
              onClick={loadInitialData}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-900/60 hover:bg-rose-800 text-rose-200 font-medium transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* View Switcher */}
        <main className="flex-1 overflow-y-auto">
          {currentView === 'dashboard' && (
            <DashboardView
              stats={stats}
              recentAssets={assets}
              providers={providers}
              onNavigateStudio={() => setCurrentView('studio')}
              onInspectAsset={handleInspectAsset}
              onNavigateGallery={() => setCurrentView('gallery')}
            />
          )}

          {currentView === 'gallery' && (
            <AssetGalleryView
              assets={assets}
              onInspectAsset={handleInspectAsset}
              onDeleteAsset={handleDeleteAsset}
            />
          )}

          {currentView === 'projects' && (
            <ProjectBrowserView
              projects={projects}
              activeProjectId={activeProjectId}
              onOpenProject={handleOpenProject}
              onCreateNewProject={async () => {
                const name = window.prompt('New .polygen project name:', activeProjectName || 'New PolyGen Project');
                if (name) {
                  await handleSaveCurrentProject(name);
                  setCurrentView('studio');
                }
              }}
              onRenameProject={async (pid, newName) => {
                await api.saveProject(pid, { name: newName });
                if (pid === activeProjectId) setActiveProjectName(newName);
                await refreshProjects();
              }}
              onDuplicateProject={async (pid) => {
                await api.duplicateProject(pid);
                await refreshProjects();
              }}
              onDeleteProject={async (pid) => {
                await api.deleteProject(pid);
                if (pid === activeProjectId) setActiveProjectId(null);
                await refreshProjects();
              }}
              onImportProject={async (file) => {
                const imported = await api.importProject(file);
                await refreshProjects();
                await handleOpenProject(imported.project_id);
              }}
            />
          )}

          {currentView === 'promptlab' && (
            <PromptLabView
              onSelectPrompt={(promptText, style, polyBudget) => {
                setGenerationSettings((prev) => ({
                  ...prev,
                  prompt: promptText,
                  style: style || prev.style,
                  poly_budget: polyBudget || prev.poly_budget,
                }));
              }}
              onNavigateStudio={() => setCurrentView('studio')}
            />
          )}

          {currentView === 'studio' && (
            <div className="flex flex-col xl:flex-row h-full w-full overflow-y-auto xl:overflow-hidden">
              {/* Left Column: Collapsible Generation Controls (CSS-hidden when collapsed to preserve state & active jobs) */}
              <div
                aria-hidden={isZenMode || !isGeneratorOpen}
                className={
                  !isZenMode && isGeneratorOpen
                    ? 'w-full xl:w-88 border-r border-slate-800/80 bg-slate-950/90 flex flex-col shrink-0 xl:h-full'
                    : 'hidden'
                }
              >
                <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>Generator</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsGeneratorOpen(false)}
                    aria-label="Collapse generator panel"
                    title="Collapse Generator Panel"
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 xl:overflow-y-auto p-4 flex flex-col gap-4">
                  <PromptBox
                    prompt={generationSettings.prompt}
                    negativePrompt={generationSettings.negative_prompt || ''}
                    style={generationSettings.style}
                    onPromptChange={(val) =>
                      setGenerationSettings({ ...generationSettings, prompt: val })
                    }
                    onNegativePromptChange={(val) =>
                      setGenerationSettings({ ...generationSettings, negative_prompt: val })
                    }
                    onGenerate={handleGenerate}
                    disabled={activeJob?.status === 'synthesizing' || activeJob?.status === 'meshing'}
                  />

                  <SettingsPanel
                    settings={generationSettings}
                    providers={providers}
                    onChange={setGenerationSettings}
                    disabled={activeJob?.status === 'synthesizing' || activeJob?.status === 'meshing'}
                  />
                </div>
              </div>

              {/* Center: Primary 3D Studio Viewport */}
              <div className="order-first xl:order-none flex-1 relative flex flex-col min-w-0 h-[620px] xl:h-full shrink-0 xl:shrink bg-[#0c0e14]">
                {/* Slim Studio Panel Toggle Strip */}
                {!isZenMode && (
                  <div className="h-9 px-3 bg-[#0d0f14] border-b border-slate-800/80 flex items-center justify-between text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsGeneratorOpen((prev) => !prev)}
                      aria-expanded={isGeneratorOpen}
                      aria-label={isGeneratorOpen ? 'Hide generator panel' : 'Show generator panel'}
                      className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isGeneratorOpen
                          ? 'bg-slate-900 border-slate-700 text-slate-200'
                          : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {isGeneratorOpen ? (
                        <PanelLeftClose className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <PanelLeftOpen className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>Generator</span>
                    </button>

                    <span className="text-[11px] text-slate-400 truncate px-3 hidden sm:inline">
                      {activeAsset?.title || '3D Viewport'}
                    </span>

                    <button
                      type="button"
                      onClick={() => setIsInspectorOpen((prev) => !prev)}
                      aria-expanded={isInspectorOpen}
                      aria-label={isInspectorOpen ? 'Hide model inspector' : 'Show model inspector'}
                      className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isInspectorOpen
                          ? 'bg-slate-900 border-slate-700 text-slate-200'
                          : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>Inspector</span>
                      {isInspectorOpen ? (
                        <PanelRightClose className="w-3.5 h-3.5 text-cyan-400" />
                      ) : (
                        <PanelRightOpen className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                    </button>
                  </div>
                )}

                <div className="flex-1 min-h-0 relative">
                  <Canvas3D
                    modelUrl={activeAsset ? api.getDownloadUrl(activeAsset.id, 'glb') : null}
                    assetTitle={activeAsset?.title}
                    assetId={activeAsset?.id}
                    options={viewerOptions}
                    onOptionsChange={setViewerOptions}
                    onStatsCalculated={setLiveStats}
                    onTransformChange={setTransformData}
                    explodeFactor={explodeFactor}
                    onExplodeChange={setExplodeFactor}
                    annotations={annotations}
                    onAnnotationsChange={setAnnotations}
                    measurementData={measurementData}
                    onMeasurementChange={setMeasurementData}
                    onFocusAnnotationRef={focusAnnotationRef}
                    captureSnapshotRef={captureSnapshotRef}
                    isZenMode={isZenMode}
                    onToggleZenMode={() => setIsZenMode(!isZenMode)}
                    onAssetProcessed={handleAssetProcessed}
                    onHierarchyChange={handleHierarchyChange}
                    selectedNodeId={selectedNodeId}
                    onSelectNode={setSelectedNodeId}
                    hiddenNodeIds={hiddenNodeIds}
                    onNodeTransformCommit={handleNodeTransformCommit}
                    editorBridgeRef={editorBridgeRef}
                    subSelection={subSelection}
                    onSubSelectionChange={setSubSelection}
                    snapConfig={snapConfig}
                    className="w-full h-full"
                  />

                  {/* Compact Top Viewport Bar */}
                  {!isZenMode && (
                    <div className="h-11 px-4 border-b border-slate-800/80 bg-[#0d0f14] flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-white truncate">{activeProjectName}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                          saveStatus === 'saved' ? 'bg-emerald-500/15 text-emerald-300' :
                          saveStatus === 'saving' ? 'bg-cyan-500/15 text-cyan-300' :
                          saveStatus === 'error' ? 'bg-red-500/15 text-red-300' :
                          'bg-amber-500/15 text-amber-300'
                        }`}>
                          {saveStatus}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {recoverySession && (
                          <button
                            type="button"
                            onClick={handleRestoreRecovery}
                            className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-semibold cursor-pointer"
                          >
                            Recover Unsaved Session
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsRenderingWorkspaceOpen(true)}
                          className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Render Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveCurrentProject()}
                          className="px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Save .polygen
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const name = window.prompt('Save project as:', `${activeProjectName} Copy`);
                            if (name) handleSaveCurrentProject(name);
                          }}
                          className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] cursor-pointer"
                        >
                          Save As
                        </button>
                        {activeProjectId && (
                          <a
                            href={api.getProjectExportUrl(activeProjectId)}
                            className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
                          >
                            Export .polygen
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Bottom Model Quick-Switch Strip */}
                  {assets.length > 0 && !isZenMode && (
                    <div className="absolute bottom-12 left-4 right-4 z-10 flex items-center gap-2 overflow-x-auto p-1.5 bg-slate-950/80 border border-slate-800/80 rounded-xl backdrop-blur-md">
                      <span className="text-[10px] font-bold text-slate-500 uppercase px-2 shrink-0">
                        Models:
                      </span>
                      {assets.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => setActiveAsset(a)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                            activeAsset?.id === a.id
                              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm shadow-amber-500/30'
                              : 'bg-slate-900 hover:bg-slate-850 text-slate-300 border border-slate-800'
                          }`}
                        >
                          {a.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Collapsible Model Inspector (CSS-hidden when collapsed to preserve tab & inspection state) */}
              <div
                aria-hidden={isZenMode || !isInspectorOpen}
                className={
                  !isZenMode && isInspectorOpen
                    ? 'w-full xl:w-80 border-l border-slate-800/80 bg-slate-950/90 shrink-0 flex flex-col xl:h-full'
                    : 'hidden'
                }
              >
                <ModelInspector
                  asset={activeAsset}
                  liveStats={liveStats}
                  options={viewerOptions}
                  onOptionsChange={setViewerOptions}
                  onDeleteAsset={handleDeleteAsset}
                  transformData={transformData}
                  explodeFactor={explodeFactor}
                  onExplodeChange={setExplodeFactor}
                  annotations={annotations}
                  onAnnotationsChange={setAnnotations}
                  onFocusAnnotation={(ann) => focusAnnotationRef.current?.(ann)}
                  measurementData={measurementData}
                  onResetMeasurement={() => setMeasurementData(null)}
                  onResetTransform={() => {
                    setTransformData({
                      position: [0, 0, 0],
                      rotation: [0, 0, 0],
                      scale: [1, 1, 1],
                    });
                    const resetBtn = document.querySelector('button[title*="Reset Position"]') as HTMLButtonElement;
                    if (resetBtn) resetBtn.click();
                  }}
                  onCaptureSnapshot={() => setIsRenderStudioOpen(true)}
                  onCollapse={() => setIsInspectorOpen(false)}
                  hierarchyTree={hierarchyTree}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  hiddenNodeIds={hiddenNodeIds}
                  onToggleNodeVisibility={handleToggleNodeVisibility}
                  onUpdateNodeTransform={handleUpdateNodeTransform}
                  onUpdateNodeMaterial={handleUpdateNodeMaterial}
                  onAddSubassembly={handleAddSubassembly}
                  onRemoveNode={handleRemoveNode}
                  canUndo={editHistory.past.length > 0}
                  canRedo={editHistory.future.length > 0}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  subSelection={subSelection}
                  onSubSelectionChange={setSubSelection}
                  snapConfig={snapConfig}
                  onSnapConfigChange={setSnapConfig}
                  onDuplicateNode={handleDuplicateNode}
                  onMirrorNode={handleMirrorNode}
                  onBooleanOp={handleBooleanOp}
                  onSliceNode={handleSliceNode}
                  onExtrudeFaces={handleExtrudeFaces}
                  onInsetFaces={handleInsetFaces}
                  onBevelEdges={handleBevelEdges}
                  parametricState={selectedNodeId ? parametricStates[selectedNodeId] || null : null}
                  evalStatus={evalStatus}
                  evalError={evalError}
                  onInitParametric={handleInitParametric}
                  onUpdateParametricParam={handleUpdateParametricParam}
                  onResetParametricParams={handleResetParametricParams}
                  onAddModifier={handleAddModifier}
                  onRemoveModifier={handleRemoveModifier}
                  onToggleModifier={handleToggleModifier}
                  onReorderModifier={handleReorderModifier}
                  onUpdateModifierParams={handleUpdateModifierParams}
                  onApplyModifiersPermanently={handleApplyModifiersPermanently}
                  sketches={Object.values(sketches)}
                  featureHistory={featureHistory}
                  onCreateSketch={handleCreateSketch}
                  onOpenSketch={(id) => setActiveSketchId(id)}
                  onToggleSketchVisibility={handleToggleSketchVisibility}
                  onSketchExtrude={handleSketchExtrude}
                  onSketchRevolve={handleSketchRevolve}
                  onSketchSweep={handleSketchSweep}
                  onToggleFeatureSuppression={handleToggleFeatureSuppression}
                  onOpenMaterialEditor={(nodeId) => {
                    if (nodeId && materialAssignments.byNodeId[nodeId]) {
                      setActiveMaterialId(materialAssignments.byNodeId[nodeId]);
                    }
                    setIsMaterialWorkspaceOpen(true);
                  }}
                  proceduralMaterials={Object.values(materials).map((m) => ({ id: m.id, name: m.name }))}
                  assignedMaterialMap={materialAssignments.byNodeId}
                  onAssignProceduralMaterial={handleAssignMaterialToNode}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Generation Progress Modal */}
      <JobProgressModal
        job={activeJob}
        onInspect={(assetId) => {
          const found = assets.find((a) => a.id === assetId);
          if (found) {
            setActiveAsset(found);
            setCurrentView('studio');
          }
          setActiveJob(null);
        }}
        onClose={() => setActiveJob(null)}
      />

      {/* Generation History & Queue Modal */}
      <GenerationHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onInspectAsset={handleInspectAsset}
        onReusePrompt={(promptText) => {
          setGenerationSettings((prev) => ({ ...prev, prompt: promptText }));
          setCurrentView('studio');
        }}
        assets={assets}
      />

      {/* Global Interactive Modals */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectAction={(view) => {
          setCurrentView(view);
          setIsCommandPaletteOpen(false);
        }}
        onSelectAsset={handleInspectAsset}
        assets={assets}
      />

      <ConfigApiModal
        isOpen={isConfigApiOpen}
        onClose={() => setIsConfigApiOpen(false)}
        providers={providers}
        stats={stats}
        backendError={backendError}
        onRetryConnection={loadInitialData}
      />

      {helpModalSection && (
        <HelpModal
          isOpen={Boolean(helpModalSection)}
          onClose={() => setHelpModalSection(null)}
          section={helpModalSection}
        />
      )}

      {/* 2D CAD Sketch Editor Overlay (GEM-11) */}
      {activeSketchId && sketches[activeSketchId] && (
        <SketchEditorOverlay
          sketch={sketches[activeSketchId]}
          onChange={(updated) => {
            setSketches((prev) => ({ ...prev, [updated.id]: updated }));
            setIsDirty(true);
            setSaveStatus('unsaved');
          }}
          onClose={() => setActiveSketchId(null)}
        />
      )}

      {/* Procedural Material & Visual Node Editor Workspace (GEM-12) */}
      {isMaterialWorkspaceOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-3 sm:p-5 flex">
          <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl">
            <MaterialWorkspace
              materials={materials}
              activeMaterialId={activeMaterialId}
              assignments={materialAssignments}
              evaluatedMaterials={evaluatedMaterials}
              validationByMaterial={validationByMaterial}
              selectedSceneNode={
                selectedNodeId && hierarchyTree
                  ? (() => {
                      const findNode = (n: SceneHierarchyNode): SceneHierarchyNode | null => {
                        if (n.id === selectedNodeId) return n;
                        for (const c of n.children) {
                          const found = findNode(c);
                          if (found) return found;
                        }
                        return null;
                      };
                      return findNode(hierarchyTree);
                    })()
                  : null
              }
              rootSceneNode={hierarchyTree}
              onSelectMaterial={(id) => setActiveMaterialId(id)}
              onCreateMaterial={(g) => {
                setMaterials((prev) => ({ ...prev, [g.id]: g }));
                setIsDirty(true);
                setSaveStatus('unsaved');
              }}
              onUpdateMaterialGraph={handleUpdateMaterialGraph}
              onDeleteMaterial={(id) => {
                setMaterials((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                const remaining = Object.keys(materials).filter((k) => k !== id);
                setActiveMaterialId(remaining[0] || null);
              }}
              onAssignMaterialToNode={handleAssignMaterialToNode}
              canUndoGraph={matGraphHistory.past.length > 0}
              canRedoGraph={matGraphHistory.future.length > 0}
              onUndoGraph={handleUndoMaterialGraph}
              onRedoGraph={handleRedoMaterialGraph}
              onClose={() => setIsMaterialWorkspaceOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Professional Rendering & Scene Presentation Workspace (GEM-13) */}
      {isRenderingWorkspaceOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-3 sm:p-5 flex">
          <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl">
            <RenderingWorkspace
              config={renderConfig}
              onChangeConfig={(next) => {
                setRenderConfig(next);
                setIsDirty(true);
                setSaveStatus('unsaved');
              }}
              renderProgress={renderProgress}
              onStartRender={handleStartFinalRender}
              onCancelRender={handleCancelFinalRender}
              onAutoFrameCamera={() => editorBridgeRef.current?.autoFrameRenderCamera()}
              onSetCameraView={(view) => {
                if (view !== 'free') {
                  editorBridgeRef.current?.setRenderCameraView(view);
                }
              }}
              onClose={() => setIsRenderingWorkspaceOpen(false)}
            />
          </div>
        </div>
      )}

      {/* 4K High-Res Render Studio Modal */}
      <RenderStudioModal
        isOpen={isRenderStudioOpen}
        onClose={() => setIsRenderStudioOpen(false)}
        assetTitle={activeAsset?.title}
        onCapture={(opts) => {
          if (captureSnapshotRef.current) {
            return captureSnapshotRef.current(opts);
          }
          const canvas = document.querySelector('canvas');
          return canvas ? canvas.toDataURL('image/png') : null;
        }}
      />
    </div>
  );
};

export default App;
