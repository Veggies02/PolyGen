import React, { useEffect, useState, useCallback } from 'react';
import { 
  X, 
  ShieldCheck, 
  Key, 
  Search, 
  HelpCircle, 
  BookOpen, 
  LifeBuoy, 
  Box, 
  Sliders,
  Activity,
  Cpu,
  Gauge,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import type { ProviderInfo, Asset, StatsOverview, MeshProcessingCapabilities } from '../../types';
import { api } from '../../api/client';
import { formatFileSizeKB } from '../../utils/format';

// 1. COMMAND PALETTE MODAL (Ctrl+K / ⌘K)
interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAction: (view: 'dashboard' | 'studio' | 'gallery' | 'promptlab') => void;
  onSelectAsset: (asset: Asset) => void;
  assets: Asset[];
}

export const CommandPaletteModal: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectAction,
  onSelectAsset,
  assets,
}) => {
  const [query, setQuery] = useState('');

  if (!isOpen) return null;

  const filteredAssets = assets.filter(
    (a) => a.title.toLowerCase().includes(query.toLowerCase()) || a.prompt.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-lg bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-200">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, search 3D models or jump to view..."
            autoFocus
            className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button onClick={onClose} className="p-1 rounded bg-slate-900 text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-2 max-h-80 overflow-y-auto flex flex-col gap-1 text-xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 px-3 py-1">Quick Navigation</span>
          <button
            onClick={() => { onSelectAction('studio'); onClose(); }}
            className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-900 text-slate-300 hover:text-white transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-cyan-400" />
              <span>Launch 3D Studio & Viewport (Mixar)</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Workspace</span>
          </button>

          <button
            onClick={() => { onSelectAction('gallery'); onClose(); }}
            className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-900 text-slate-300 hover:text-white transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-amber-400" />
              <span>Browse 3D Model Library (Cargo)</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Library</span>
          </button>

          <button
            onClick={() => { onSelectAction('dashboard'); onClose(); }}
            className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-900 text-slate-300 hover:text-white transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              <span>Open Workspace Insights Dashboard</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Insights</span>
          </button>

          <button
            onClick={() => { onSelectAction('promptlab'); onClose(); }}
            className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-900 text-slate-300 hover:text-white transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-400" />
              <span>Explore PromptLab 3D Matrix & Recipes</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">PromptLab</span>
          </button>

          {filteredAssets.length > 0 && (
            <>
              <div className="w-full h-px bg-slate-800 my-1" />
              <span className="text-[10px] font-bold uppercase text-slate-500 px-3 py-1">3D Assets ({filteredAssets.length})</span>
              {filteredAssets.slice(0, 5).map((asset) => (
                <button
                  key={asset.id}
                  onClick={() => { onSelectAsset(asset); onClose(); }}
                  className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-900 text-slate-300 hover:text-white transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    <Box className="w-4 h-4 text-lime-400" />
                    <span className="truncate max-w-[280px]">{asset.title}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">{asset.style}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// 2. SETTINGS & SYSTEM CONFIGURATION MODAL
interface ConfigApiModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: ProviderInfo[];
  stats?: StatsOverview | null;
  backendError?: string | null;
  onRetryConnection?: () => void;
}

type SettingsTab = 'general' | 'providers' | 'status' | 'engine' | 'diagnostics';

export const ConfigApiModal: React.FC<ConfigApiModalProps> = ({
  isOpen,
  onClose,
  providers,
  stats,
  backendError,
  onRetryConnection,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [tripoKey, setTripoKey] = useState('');
  const [meshyKey, setMeshyKey] = useState('');
  const [saved, setSaved] = useState(false);

  const [health, setHealth] = useState<{ status: string; version: string; default_provider: string; total_assets: number } | null>(null);
  const [capabilities, setCapabilities] = useState<MeshProcessingCapabilities | null>(null);
  const [textureProviders, setTextureProviders] = useState<Record<string, any> | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fetchLiveDiagnostics = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const [h, cap, tex] = await Promise.all([
        api.getHealth(),
        api.getMeshCapabilities(),
        api.getTextureProviders(),
      ]);
      setHealth(h);
      setCapabilities(cap);
      setTextureProviders(tex?.providers || null);
    } catch (err: any) {
      setHealth(null);
      setStatusError(err?.message || 'Unable to reach PolyGen backend API.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchLiveDiagnostics();
    }
  }, [isOpen, fetchLiveDiagnostics]);

  if (!isOpen) return null;

  const isConnected = Boolean(health && health.status === 'healthy' && !statusError && !backendError);
  const demoActive = providers.some((p) => p.is_demo && p.is_configured);

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'providers', label: 'AI Providers' },
    { id: 'status', label: 'System Status' },
    { id: 'engine', label: 'Generation Engine' },
    { id: 'diagnostics', label: 'Diagnostics' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-2xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl p-6 text-slate-200 max-h-[88vh] flex flex-col">
        <button onClick={onClose} className="absolute top-4 right-4 p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-4 shrink-0">
          <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-cyan-400">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Settings</h2>
            <p className="text-xs text-slate-400">Workspace configuration, live API status, and engine diagnostics</p>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-xl mb-4 shrink-0 text-xs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-slate-800 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto pr-1 text-xs space-y-3">
          {activeTab === 'general' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Workspace Overview</span>
                  <span className="text-[11px] font-mono text-slate-400">PolyGen {health?.version ? `v${health.version}` : 'v1.0'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-slate-500 block">Stored 3D Assets</span>
                    <span className="font-mono font-semibold text-white">{stats?.total_assets ?? health?.total_assets ?? 0}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-slate-500 block">Storage Used</span>
                    <span className="font-mono font-semibold text-white">
                      {stats ? formatFileSizeKB(stats.storage_used_bytes) : 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5">
                <span className="font-semibold text-white block">Workspace Mode</span>
                <p className="text-slate-400 leading-relaxed">
                  {demoActive
                    ? 'Demo Mode Active: Local procedural 3D synthesis is enabled with zero external API keys required.'
                    : 'External cloud synthesis providers are configured.'}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'providers' && (
            <div className="space-y-3">
              {providers.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-500">AI Providers & API Connections</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    {providers.map((p) => (
                      <div key={p.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col gap-1">
                        <span className="font-semibold text-white">{p.name}</span>
                        <span className={`text-[10px] font-medium ${p.is_configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {p.is_configured ? 'Connected / Ready' : 'Requires API Key'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">{p.speed_estimate}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 pt-1">
                <div>
                  <label className="text-slate-400 font-medium block mb-1">Tripo3D API Key (Optional)</label>
                  <div className="relative">
                    <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                    <input
                      type="password"
                      value={tripoKey}
                      onChange={(e) => setTripoKey(e.target.value)}
                      placeholder="tsk_live_..."
                      className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-400 font-medium block mb-1">Meshy AI API Key (Optional)</label>
                  <div className="relative">
                    <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                    <input
                      type="password"
                      value={meshyKey}
                      onChange={(e) => setMeshyKey(e.target.value)}
                      placeholder="msy_..."
                      className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>

              {saved && (
                <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs text-center">
                  API configuration updated for this session.
                </div>
              )}
            </div>
          )}

          {activeTab === 'status' && (
            <div className="space-y-3">
              <div className={`p-3.5 rounded-xl border ${isConnected ? 'bg-emerald-950/25 border-emerald-500/40' : 'bg-rose-950/25 border-rose-500/40'}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    {isConnected ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400" />
                    )}
                    <span>Backend API Connection</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => { fetchLiveDiagnostics(); onRetryConnection?.(); }}
                    disabled={statusLoading}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {isConnected ? (
                  <p className="text-emerald-200/90 text-[11px]">
                    Connected to FastAPI backend ({health?.status}, v{health?.version}). Default provider: <span className="font-mono">{health?.default_provider}</span>.
                  </p>
                ) : (
                  <p className="text-rose-200 text-[11px]">
                    {statusError || backendError || 'Disconnected from PolyGen FastAPI backend.'}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Active Jobs</span>
                  <span className="font-mono font-semibold text-white">{stats?.active_jobs ?? 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Completed Jobs</span>
                  <span className="font-mono font-semibold text-white">{stats?.completed_jobs ?? 0}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'engine' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-cyan-400" />
                    <span>Generation Engine</span>
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">
                    {health?.default_provider || 'demo'}
                  </span>
                </div>
                <p className="text-slate-400 leading-relaxed text-[11px]">
                  Built-in procedural 3D synthesis core is operational locally, producing glTF 2.0 (.glb), Wavefront (.obj), and binary STL (.stl) outputs.
                </p>
              </div>

              {textureProviders && (
                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                  <span className="font-semibold text-white block">Texture Synthesis Backends</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {Object.entries(textureProviders).map(([key, info]: [string, any]) => (
                      <div key={key} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-200 capitalize">{key.replace('_', ' ')}</span>
                          <span className={info?.available ? 'text-emerald-400' : 'text-amber-400'}>
                            {info?.available ? 'Available' : 'Unavailable'}
                          </span>
                        </div>
                        <p className="text-slate-500 text-[10px]">{info?.description || info?.hardware}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'diagnostics' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-cyan-400" />
                  <span>Performance & Mesh Processing Diagnostics</span>
                </span>
                {capabilities ? (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <span className="text-slate-500 block">QEM Simplification</span>
                      <span className="font-mono text-slate-200">
                        {capabilities.qem_simplification?.available ? 'Enabled' : 'Unavailable'}
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {capabilities.qem_simplification?.algorithm || '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <span className="text-slate-500 block">Max Mesh Upload</span>
                      <span className="font-mono text-slate-200">{capabilities.max_upload_size_mb} MB</span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        Formats: {capabilities.supported_formats.join(', ').toUpperCase()}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 col-span-2">
                      <span className="text-slate-500 block">Neural Diffusion Compute Device</span>
                      <span className="font-mono text-slate-200">
                        {capabilities.texture_providers.stable_diffusion.device_info?.backend_description || 'Unavailable'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-400 text-[11px] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-slate-500" />
                    <span>{statusError || 'Connect to backend to view live mesh and GPU diagnostics.'}</span>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 mt-3 border-t border-slate-800 shrink-0">
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs cursor-pointer">
            Close
          </button>
          {activeTab === 'providers' && (
            <button
              onClick={() => { setSaved(true); setTimeout(() => setSaved(false), 1500); }}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Apply & Save
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// 3. HELP & DOCUMENTATION MODAL
interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  section: 'guides' | 'faq' | 'support';
}

export const HelpModal: React.FC<HelpModalProps> = ({ isOpen, onClose, section }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-lg bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl p-6 text-slate-200">
        <button onClick={onClose} className="absolute top-4 right-4 p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <div className="p-2 rounded-xl bg-indigo-950 border border-indigo-500/40 text-indigo-400">
            {section === 'guides' && <BookOpen className="w-5 h-5" />}
            {section === 'faq' && <HelpCircle className="w-5 h-5" />}
            {section === 'support' && <LifeBuoy className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-base font-bold text-white uppercase tracking-wide">
              {section === 'guides' ? 'PolyGen Studio Guide' : section === 'faq' ? 'Frequently Asked Questions' : 'Support Hub'}
            </h2>
            <p className="text-xs text-slate-400">Documentation & Help Center</p>
          </div>
        </div>

        <div className="flex flex-col gap-3 text-xs text-slate-300 my-4 max-h-80 overflow-y-auto">
          {section === 'guides' && (
            <>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-white block mb-1">1. Generating 3D Assets</span>
                <p className="text-slate-400 leading-relaxed">
                  Type a prompt describing your desired 3D asset in the studio. Click "Enhance" to automatically append PBR material and lighting keywords. Choose a polygon budget and click "Generate ⚡ 35".
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-white block mb-1">2. Viewport Inspection</span>
                <p className="text-slate-400 leading-relaxed">
                  Use left-click to orbit, right-click to pan, and wheel to zoom. Toggle wireframe, turntable auto-rotation, or switch between PBR, Clay, and Normal shaders.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-white block mb-1">3. Multi-Format Exports</span>
                <p className="text-slate-400 leading-relaxed">
                  Export valid .GLB (for Three.js / Web), .OBJ (for Blender / Maya), or .STL (for 3D printing).
                </p>
              </div>
            </>
          )}

          {section === 'faq' && (
            <>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-white block mb-1">Is this running real AI or a demo?</span>
                <p className="text-slate-400 leading-relaxed">
                  PolyGen includes a local procedural 3D synthesis core by default that creates genuine, valid 3D meshes without fees. You can seamlessly plug in your Tripo3D or Meshy API keys at any time.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-white block mb-1">What formats are supported?</span>
                <p className="text-slate-400 leading-relaxed">
                  Every asset generated in PolyGen is immediately packaged into binary glTF 2.0 (.glb), Wavefront (.obj), and binary STL (.stl).
                </p>
              </div>
            </>
          )}

          {section === 'support' && (
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-center flex flex-col items-center gap-2">
              <LifeBuoy className="w-8 h-8 text-cyan-400" />
              <span className="font-semibold text-white text-sm">Need help or want custom engine integration?</span>
              <p className="text-slate-400 text-xs max-w-xs">
                Our team is ready to connect custom enterprise models, proprietary weights, or local ComfyUI pipelines.
              </p>
            </div>
          )}
        </div>

        <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-850 text-slate-200 text-xs font-semibold">
          Close
        </button>
      </div>
    </div>
  );
};
