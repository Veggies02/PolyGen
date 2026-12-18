import React, { useRef, useState } from 'react';
import {
  Camera,
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createLightConfig, duplicateLightConfig } from '../../rendering/lightingManager';
import { cloneRenderConfig, RENDER_PRESETS } from '../../rendering/renderPresets';
import type {
  AspectRatioPreset,
  CameraViewPreset,
  LightConfig,
  LightType,
  RenderProgressState,
  SceneRenderConfig,
} from '../../rendering/renderTypes';

type RenderTab =
  | 'settings'
  | 'lighting'
  | 'environment'
  | 'camera'
  | 'background'
  | 'post'
  | 'output';

interface RenderingWorkspaceProps {
  config: SceneRenderConfig;
  onChangeConfig: (next: SceneRenderConfig) => void;
  renderProgress: RenderProgressState;
  onStartRender: () => void;
  onCancelRender: () => void;
  onAutoFrameCamera?: () => void;
  onSetCameraView?: (view: CameraViewPreset) => void;
  onClose?: () => void;
}

const TABS: Array<{ id: RenderTab; label: string; icon: React.ReactNode }> = [
  { id: 'settings', label: 'Render Settings', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'lighting', label: 'Lighting', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'environment', label: 'Environment', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'camera', label: 'Camera', icon: <Camera className="w-3.5 h-3.5" /> },
  { id: 'background', label: 'Background & Ground', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: 'post', label: 'Post-Processing', icon: <Sliders className="w-3.5 h-3.5" /> },
  { id: 'output', label: 'Output', icon: <Download className="w-3.5 h-3.5" /> },
];

export const RenderingWorkspace: React.FC<RenderingWorkspaceProps> = ({
  config,
  onChangeConfig,
  renderProgress,
  onStartRender,
  onCancelRender,
  onAutoFrameCamera,
  onSetCameraView,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<RenderTab>('settings');
  const [newLightType, setNewLightType] = useState<LightType>('directional');
  const hdrInputRef = useRef<HTMLInputElement>(null);

  const isRendering =
    renderProgress.status === 'preparing' ||
    renderProgress.status === 'rendering' ||
    renderProgress.status === 'compositing';

  const applyPreset = (presetId: string) => {
    const found = RENDER_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    onChangeConfig(cloneRenderConfig(found.config));
  };

  const updateLight = (id: string, patch: Partial<LightConfig>) => {
    onChangeConfig({
      ...config,
      activePresetId: 'custom',
      lights: config.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const handleAspectRatioChange = (ratio: AspectRatioPreset) => {
    const baseW = config.output.width || 1920;
    let nextH = config.output.height;
    if (ratio === '1:1') nextH = baseW;
    else if (ratio === '4:3') nextH = Math.round((baseW * 3) / 4);
    else if (ratio === '16:9') nextH = Math.round((baseW * 9) / 16);
    onChangeConfig({
      ...config,
      output: { ...config.output, aspectRatio: ratio, height: nextH },
    });
  };

  const handleDownloadRender = () => {
    if (!renderProgress.imageDataUrl) return;
    const ext = config.output.format === 'jpeg' ? 'jpg' : 'png';
    const a = document.createElement('a');
    a.href = renderProgress.imageDataUrl;
    a.download = `${config.output.filename || 'polygen_render'}.${ext}`;
    a.click();
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#0b0d13] text-slate-200 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-950/90 shrink-0">
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">
            Professional Rendering & Scene Presentation
          </h2>
          <select
            aria-label="Render Preset"
            value={config.activePresetId}
            onChange={(e) => applyPreset(e.target.value)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
          >
            {RENDER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                Preset: {p.name}
              </option>
            ))}
            {config.activePresetId === 'custom' && <option value="custom">Custom</option>}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {isRendering ? (
            <button
              type="button"
              onClick={onCancelRender}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Cancel Render
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartRender}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Render Final Image
            </button>
          )}
          {renderProgress.imageDataUrl && (
            <button
              type="button"
              onClick={handleDownloadRender}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export {config.output.format.toUpperCase()}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              title="Close Rendering Studio"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Tabs */}
        <div className="w-52 border-r border-slate-800 bg-slate-950/60 p-2 flex flex-col gap-1 shrink-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                activeTab === t.id
                  ? 'bg-amber-500/15 border border-amber-500/40 text-amber-200'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Center Controls */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'settings' && (
            <div className="space-y-4 max-w-2xl">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Scene Presentation Presets
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RENDER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id)}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                        config.activePresetId === p.id
                          ? 'bg-amber-500/15 border-amber-500/50 text-white'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{p.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{p.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
                <h4 className="text-xs font-semibold text-white">Shadows & Ambient Occlusion</h4>
                <label className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Shadow Mapping</span>
                  <input
                    type="checkbox"
                    checked={config.shadowsAO.enabled}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        shadowsAO: { ...config.shadowsAO, enabled: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Shadow Quality</span>
                  <select
                    value={config.shadowsAO.quality}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        shadowsAO: { ...config.shadowsAO, quality: e.target.value as any },
                      })
                    }
                    className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs"
                  >
                    <option value="low">Low (512)</option>
                    <option value="medium">Medium (1024)</option>
                    <option value="high">High (2048)</option>
                    <option value="ultra">Ultra (4096)</option>
                  </select>
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Soft Shadows</span>
                  <input
                    type="checkbox"
                    checked={config.shadowsAO.softShadows}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        shadowsAO: { ...config.shadowsAO, softShadows: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Contact Shadows</span>
                  <input
                    type="checkbox"
                    checked={config.shadowsAO.contactShadows}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        shadowsAO: { ...config.shadowsAO, contactShadows: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Ambient Occlusion (SSAO in Final Render)</span>
                  <input
                    type="checkbox"
                    checked={config.shadowsAO.aoEnabled}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        shadowsAO: { ...config.shadowsAO, aoEnabled: e.target.checked },
                      })
                    }
                  />
                </label>
                {config.shadowsAO.aoEnabled && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span className="text-slate-400">AO Intensity ({config.shadowsAO.aoIntensity.toFixed(2)})</span>
                      <input
                        type="range"
                        min={0.1}
                        max={2}
                        step={0.05}
                        value={config.shadowsAO.aoIntensity}
                        onChange={(e) =>
                          onChangeConfig({
                            ...config,
                            shadowsAO: { ...config.shadowsAO, aoIntensity: Number(e.target.value) },
                          })
                        }
                        className="accent-amber-500"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span className="text-slate-400">AO Radius ({config.shadowsAO.aoRadius.toFixed(2)})</span>
                      <input
                        type="range"
                        min={0.05}
                        max={1.5}
                        step={0.05}
                        value={config.shadowsAO.aoRadius}
                        onChange={(e) =>
                          onChangeConfig({
                            ...config,
                            shadowsAO: { ...config.shadowsAO, aoRadius: Number(e.target.value) },
                          })
                        }
                        className="accent-amber-500"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'lighting' && (
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Scene Lights ({config.lights.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={newLightType}
                    onChange={(e) => setNewLightType(e.target.value as LightType)}
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs"
                  >
                    <option value="directional">Directional</option>
                    <option value="point">Point</option>
                    <option value="spot">Spotlight</option>
                    <option value="hemisphere">Hemisphere</option>
                    <option value="ambient">Ambient</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        activePresetId: 'custom',
                        lights: [
                          ...config.lights,
                          createLightConfig(newLightType, config.lights.length + 1),
                        ],
                      })
                    }
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Light
                  </button>
                </div>
              </div>

              {config.lights.map((light) => (
                <div
                  key={light.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={light.enabled}
                        onChange={(e) => updateLight(light.id, { enabled: e.target.checked })}
                      />
                      <span className="text-xs font-semibold text-white">{light.name}</span>
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-950 text-slate-400">
                        {light.type}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={light.color}
                        onChange={(e) => updateLight(light.id, { color: e.target.value })}
                        className="w-7 h-5 rounded border border-slate-700 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...config,
                            activePresetId: 'custom',
                            lights: [...config.lights, duplicateLightConfig(light)],
                          })
                        }
                        title="Duplicate Light"
                        className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...config,
                            activePresetId: 'custom',
                            lights: config.lights.filter((l) => l.id !== light.id),
                          })
                        }
                        title="Remove Light"
                        className="p-1 rounded bg-slate-800 hover:bg-rose-900/70 text-slate-300 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400">Intensity</span>
                      <input
                        type="number"
                        step={0.2}
                        min={0}
                        max={100}
                        value={light.intensity}
                        onChange={(e) =>
                          updateLight(light.id, { intensity: Math.max(0, Number(e.target.value)) })
                        }
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={axis} className="flex flex-col gap-0.5">
                        <span className="text-slate-400">Pos {axis}</span>
                        <input
                          type="number"
                          step={0.5}
                          value={light.position[idx]}
                          onChange={(e) => {
                            const nextPos: [number, number, number] = [...light.position];
                            nextPos[idx] = Number(e.target.value);
                            updateLight(light.id, { position: nextPos });
                          }}
                          className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-white font-mono"
                        />
                      </label>
                    ))}
                  </div>

                  {(light.type === 'directional' || light.type === 'spot' || light.type === 'point') && (
                    <div className="flex items-center gap-4 text-[11px] pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={light.castShadow}
                          onChange={(e) => updateLight(light.id, { castShadow: e.target.checked })}
                        />
                        <span className="text-slate-300">Cast Shadow</span>
                      </label>
                      {light.type === 'spot' && (
                        <label className="flex items-center gap-2">
                          <span className="text-slate-400">Cone Angle</span>
                          <input
                            type="number"
                            min={5}
                            max={85}
                            value={light.angleDeg ?? 42}
                            onChange={(e) => updateLight(light.id, { angleDeg: Number(e.target.value) })}
                            className="w-14 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'environment' && (
            <div className="space-y-3 max-w-xl rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="text-xs font-semibold text-white">HDR Environment & IBL</h3>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400">Environment Preset</span>
                <select
                  value={config.environment.presetId}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      environment: { ...config.environment, presetId: e.target.value as any },
                    })
                  }
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="studio_soft">Soft Studio (RoomEnvironment)</option>
                  <option value="warehouse">Industrial Warehouse</option>
                  <option value="outdoor_sky">Outdoor Daylight Sky</option>
                  <option value="sunset_warm">Warm Sunset Rim</option>
                  <option value="dark_rim">Dark Product Rim</option>
                  <option value="custom_hdr">Custom .HDR File</option>
                </select>
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={hdrInputRef}
                  type="file"
                  accept=".hdr"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      onChangeConfig({
                        ...config,
                        environment: {
                          ...config.environment,
                          presetId: 'custom_hdr',
                          customHdrName: f.name,
                          customHdrDataUrl: String(reader.result || ''),
                        },
                      });
                    };
                    reader.readAsDataURL(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => hdrInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Load Local .HDR
                </button>
                {config.environment.customHdrName && (
                  <span className="text-[11px] text-slate-400 truncate">
                    {config.environment.customHdrName}
                  </span>
                )}
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400">
                  IBL Intensity ({config.environment.intensity.toFixed(2)})
                </span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.05}
                  value={config.environment.intensity}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      environment: { ...config.environment, intensity: Number(e.target.value) },
                    })
                  }
                  className="accent-amber-500"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400">
                  Environment Rotation ({config.environment.rotationDeg}°)
                </span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={config.environment.rotationDeg}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      environment: { ...config.environment, rotationDeg: Number(e.target.value) },
                    })
                  }
                  className="accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Show Environment as Background</span>
                <input
                  type="checkbox"
                  checked={config.environment.showBackground}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      environment: { ...config.environment, showBackground: e.target.checked },
                    })
                  }
                />
              </label>
            </div>
          )}

          {activeTab === 'camera' && (
            <div className="space-y-3 max-w-xl rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Camera & Presentation</h3>
                {onAutoFrameCamera && (
                  <button
                    type="button"
                    onClick={onAutoFrameCamera}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] cursor-pointer"
                  >
                    Auto Frame Model
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['front', 'rear', 'top', 'side', 'isometric'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => {
                      onSetCameraView?.(v);
                      onChangeConfig({
                        ...config,
                        camera: { ...config.camera, activeView: v },
                      });
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] capitalize cursor-pointer border ${
                      config.camera.activeView === v
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Projection</span>
                  <select
                    value={config.camera.projection}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        camera: { ...config.camera, projection: e.target.value as any },
                      })
                    }
                    className="px-2 py-1 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value="perspective">Perspective</option>
                    <option value="orthographic">Orthographic</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">FOV ({config.camera.fov}°)</span>
                  <input
                    type="range"
                    min={18}
                    max={85}
                    step={1}
                    value={config.camera.fov}
                    onChange={(e) => {
                      const fov = Number(e.target.value);
                      const focalLengthMm = Math.round(18 / Math.tan(((fov / 2) * Math.PI) / 180));
                      onChangeConfig({
                        ...config,
                        camera: { ...config.camera, fov, focalLengthMm },
                      });
                    }}
                    className="accent-amber-500"
                  />
                </label>
              </div>

              <label className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Depth of Field (Final Render Bokeh)</span>
                <input
                  type="checkbox"
                  checked={config.camera.dofEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      camera: { ...config.camera, dofEnabled: e.target.checked },
                    })
                  }
                />
              </label>
              {config.camera.dofEnabled && (
                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Focus Distance ({config.camera.focusDistance.toFixed(1)}m)</span>
                    <input
                      type="range"
                      min={0.5}
                      max={20}
                      step={0.1}
                      value={config.camera.focusDistance}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          camera: { ...config.camera, focusDistance: Number(e.target.value) },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Aperture (f/{config.camera.aperture.toFixed(1)})</span>
                    <input
                      type="range"
                      min={1.2}
                      max={16}
                      step={0.2}
                      value={config.camera.aperture}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          camera: { ...config.camera, aperture: Number(e.target.value) },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                </div>
              )}

              <label className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Turntable Presentation Spin</span>
                <input
                  type="checkbox"
                  checked={config.camera.turntableEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      camera: { ...config.camera, turntableEnabled: e.target.checked },
                    })
                  }
                />
              </label>
            </div>
          )}

          {activeTab === 'background' && (
            <div className="space-y-3 max-w-xl rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <h3 className="font-semibold text-white">Background & Ground Plane</h3>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Background Mode</span>
                <select
                  value={config.backgroundGround.backgroundMode}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      backgroundGround: {
                        ...config.backgroundGround,
                        backgroundMode: e.target.value as any,
                      },
                    })
                  }
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700"
                >
                  <option value="solid">Solid Color</option>
                  <option value="gradient">Studio Gradient</option>
                  <option value="transparent">Transparent</option>
                </select>
              </label>

              {config.backgroundGround.backgroundMode === 'solid' && (
                <label className="flex items-center justify-between">
                  <span className="text-slate-300">Solid Color</span>
                  <input
                    type="color"
                    value={config.backgroundGround.solidColor}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        backgroundGround: { ...config.backgroundGround, solidColor: e.target.value },
                      })
                    }
                  />
                </label>
              )}

              {config.backgroundGround.backgroundMode === 'gradient' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between">
                    <span className="text-slate-300">Top Color</span>
                    <input
                      type="color"
                      value={config.backgroundGround.gradientTop}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          backgroundGround: { ...config.backgroundGround, gradientTop: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between">
                    <span className="text-slate-300">Bottom Color</span>
                    <input
                      type="color"
                      value={config.backgroundGround.gradientBottom}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          backgroundGround: { ...config.backgroundGround, gradientBottom: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              <label className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-300">Ground Plane</span>
                <input
                  type="checkbox"
                  checked={config.backgroundGround.groundEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      backgroundGround: { ...config.backgroundGround, groundEnabled: e.target.checked },
                    })
                  }
                />
              </label>

              {config.backgroundGround.groundEnabled && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Ground Material</span>
                    <select
                      value={config.backgroundGround.groundMaterial}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          backgroundGround: {
                            ...config.backgroundGround,
                            groundMaterial: e.target.value as any,
                          },
                        })
                      }
                      className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700"
                    >
                      <option value="matte">Matte Studio</option>
                      <option value="glossy">Glossy</option>
                      <option value="reflective">Reflective Floor</option>
                      <option value="shadow_catcher">Shadow Catcher</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between">
                    <span className="text-slate-300">Ground Shadows</span>
                    <input
                      type="checkbox"
                      checked={config.backgroundGround.groundShadows}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          backgroundGround: { ...config.backgroundGround, groundShadows: e.target.checked },
                        })
                      }
                    />
                  </label>
                </>
              )}

              <label className="flex items-center justify-between">
                <span className="text-slate-300">CAD Grid Visible</span>
                <input
                  type="checkbox"
                  checked={config.backgroundGround.gridVisible}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      backgroundGround: { ...config.backgroundGround, gridVisible: e.target.checked },
                    })
                  }
                />
              </label>
            </div>
          )}

          {activeTab === 'post' && (
            <div className="space-y-3 max-w-xl rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <h3 className="font-semibold text-white">Tone Mapping & Post-Processing</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Tone Mapping</span>
                  <select
                    value={config.postProcessing.toneMapping}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        postProcessing: { ...config.postProcessing, toneMapping: e.target.value as any },
                      })
                    }
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value="aces">ACES Filmic</option>
                    <option value="neutral">Khronos Neutral</option>
                    <option value="reinhard">Reinhard</option>
                    <option value="none">Linear (None)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Anti-Aliasing</span>
                  <select
                    value={config.postProcessing.antialiasing}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        postProcessing: { ...config.postProcessing, antialiasing: e.target.value as any },
                      })
                    }
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value="smaa">SMAA</option>
                    <option value="fxaa">FXAA</option>
                    <option value="none">None</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Exposure ({config.postProcessing.exposure.toFixed(2)})</span>
                <input
                  type="range"
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={config.postProcessing.exposure}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      postProcessing: { ...config.postProcessing, exposure: Number(e.target.value) },
                    })
                  }
                  className="accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-300">Bloom</span>
                <input
                  type="checkbox"
                  checked={config.postProcessing.bloomEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      postProcessing: { ...config.postProcessing, bloomEnabled: e.target.checked },
                    })
                  }
                />
              </label>
              {config.postProcessing.bloomEnabled && (
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Bloom Strength ({config.postProcessing.bloomStrength.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    value={config.postProcessing.bloomStrength}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        postProcessing: { ...config.postProcessing, bloomStrength: Number(e.target.value) },
                      })
                    }
                    className="accent-amber-500"
                  />
                </label>
              )}

              <label className="flex items-center justify-between">
                <span className="text-slate-300">Vignette</span>
                <input
                  type="checkbox"
                  checked={config.postProcessing.vignetteEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      postProcessing: { ...config.postProcessing, vignetteEnabled: e.target.checked },
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between">
                <span className="text-slate-300">Color Grading</span>
                <input
                  type="checkbox"
                  checked={config.postProcessing.colorGradingEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      postProcessing: {
                        ...config.postProcessing,
                        colorGradingEnabled: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              {config.postProcessing.colorGradingEnabled && (
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Sat ({config.postProcessing.saturation.toFixed(2)})</span>
                    <input
                      type="range"
                      min={0.4}
                      max={1.6}
                      step={0.05}
                      value={config.postProcessing.saturation}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          postProcessing: { ...config.postProcessing, saturation: Number(e.target.value) },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Contrast ({config.postProcessing.contrast.toFixed(2)})</span>
                    <input
                      type="range"
                      min={0.6}
                      max={1.5}
                      step={0.05}
                      value={config.postProcessing.contrast}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          postProcessing: { ...config.postProcessing, contrast: Number(e.target.value) },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">Temp ({config.postProcessing.temperature.toFixed(2)})</span>
                    <input
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.05}
                      value={config.postProcessing.temperature}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          postProcessing: { ...config.postProcessing, temperature: Number(e.target.value) },
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {activeTab === 'output' && (
            <div className="space-y-3 max-w-xl rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <h3 className="font-semibold text-white">Final Image Output</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Format</span>
                  <select
                    value={config.output.format}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, format: e.target.value as any },
                      })
                    }
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value="png">PNG (Lossless)</option>
                    <option value="jpeg">JPEG</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Aspect Ratio</span>
                  <select
                    value={config.output.aspectRatio}
                    onChange={(e) => handleAspectRatioChange(e.target.value as AspectRatioPreset)}
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value="16:9">16:9 Widescreen</option>
                    <option value="4:3">4:3 Standard</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Width (px)</span>
                  <input
                    type="number"
                    min={128}
                    max={3840}
                    value={config.output.width}
                    onChange={(e) => {
                      const w = Math.max(128, Math.min(3840, Number(e.target.value) || 1280));
                      let h = config.output.height;
                      if (config.output.aspectRatio === '1:1') h = w;
                      else if (config.output.aspectRatio === '4:3') h = Math.round((w * 3) / 4);
                      else if (config.output.aspectRatio === '16:9') h = Math.round((w * 9) / 16);
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, width: w, height: h },
                      });
                    }}
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Height (px)</span>
                  <input
                    type="number"
                    min={128}
                    max={2160}
                    value={config.output.height}
                    onChange={(e) => {
                      const h = Math.max(128, Math.min(2160, Number(e.target.value) || 720));
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, height: h, aspectRatio: 'custom' },
                      });
                    }}
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">AA Samples ({config.output.samples}x)</span>
                  <select
                    value={config.output.samples}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, samples: Number(e.target.value) },
                      })
                    }
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  >
                    <option value={1}>1x (Fast)</option>
                    <option value={4}>4x (High Quality)</option>
                    <option value={8}>8x (Ultra)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Filename</span>
                  <input
                    type="text"
                    value={config.output.filename}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, filename: e.target.value },
                      })
                    }
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                  />
                </label>
              </div>

              {config.output.format === 'png' && (
                <label className="flex items-center justify-between">
                  <span className="text-slate-300">Transparent PNG Background</span>
                  <input
                    type="checkbox"
                    checked={config.output.transparent}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        output: { ...config.output, transparent: e.target.checked },
                      })
                    }
                  />
                </label>
              )}
            </div>
          )}
        </div>

        {/* Right Render Output & Progress Preview */}
        <div className="w-80 border-l border-slate-800 bg-slate-950/60 p-3 flex flex-col gap-3 shrink-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Render Output Preview
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#07090e] aspect-video flex items-center justify-center overflow-hidden">
            {renderProgress.imageDataUrl ? (
              <img
                src={renderProgress.imageDataUrl}
                alt="Final Render Preview"
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-[11px] text-slate-500 text-center px-4">
                Click "Render Final Image" to render at {config.output.width}×{config.output.height}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Status</span>
              <span className="font-mono text-amber-300 uppercase">{renderProgress.status}</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${renderProgress.progress}%` }}
              />
            </div>
            <div className="text-slate-400">{renderProgress.message}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
