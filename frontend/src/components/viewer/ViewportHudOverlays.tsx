import React from 'react';
import { Activity, Cpu, Keyboard, X } from 'lucide-react';

export interface WebGLPerfMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  fpsHistory: number[];
}

interface ViewportHudOverlaysProps {
  showProfiler: boolean;
  onCloseProfiler: () => void;
  perfStats: WebGLPerfMetrics;
  postProcessingActive: boolean;
  quadViewActive: boolean;
  showShortcuts: boolean;
  onCloseShortcuts: () => void;
}

const HOTKEY_GROUPS: Array<{
  title: string;
  accent: string;
  items: Array<{ keys: string; label: string }>;
}> = [
  {
    title: 'Transform & CAD Tools',
    accent: 'text-lime-400',
    items: [
      { keys: 'Q / Esc', label: 'Select / Orbit Mode' },
      { keys: 'G', label: 'Move Transform Gizmo' },
      { keys: 'R', label: 'Rotate Transform Gizmo' },
      { keys: 'S', label: 'Scale Transform Gizmo' },
      { keys: 'E', label: 'Explode Assembly' },
      { keys: 'X', label: 'CAD Cross-Section Slice' },
      { keys: 'M', label: '3D Surface Caliper' },
      { keys: 'A', label: 'Pinpoint Annotations' },
    ],
  },
  {
    title: 'Camera & Viewports',
    accent: 'text-cyan-400',
    items: [
      { keys: '1', label: 'Snap Front View (+Z)' },
      { keys: '2', label: 'Snap Top View (+Y)' },
      { keys: '3', label: 'Snap Right View (+X)' },
      { keys: '4', label: 'Snap Back View (-Z)' },
      { keys: '5', label: 'Snap Isometric 3/4 View' },
      { keys: '0', label: 'Auto-Fit Camera to Model' },
      { keys: 'C', label: 'Perspective / Ortho Toggle' },
      { keys: 'V', label: 'Quad CAD 4-View Split' },
    ],
  },
  {
    title: 'Playback & Diagnostics',
    accent: 'text-amber-400',
    items: [
      { keys: 'Space', label: 'Play / Pause Motion' },
      { keys: 'D', label: 'Bounding Caliper HUD' },
      { keys: 'P', label: 'WebGL GPU Profiler HUD' },
      { keys: '? / H', label: 'Toggle Shortcuts Guide' },
    ],
  },
];

export const ViewportHudOverlays: React.FC<ViewportHudOverlaysProps> = ({
  showProfiler,
  onCloseProfiler,
  perfStats,
  postProcessingActive,
  quadViewActive,
  showShortcuts,
  onCloseShortcuts,
}) => {
  const fpsColor =
    perfStats.fps >= 50
      ? 'text-emerald-400'
      : perfStats.fps >= 30
        ? 'text-amber-400'
        : 'text-rose-400';

  const pipelineLabel = quadViewActive
    ? 'Quad Scissor'
    : postProcessingActive
      ? 'EffectComposer'
      : 'Direct WebGL';

  // Compute SVG sparkline points normalized against 0..75 FPS
  const sparkPoints = (() => {
    const hist = perfStats.fpsHistory;
    if (!hist || hist.length === 0) return '0,24 180,24';
    const w = 180;
    const h = 28;
    const step = hist.length > 1 ? w / (hist.length - 1) : w;
    return hist
      .map((val, i) => {
        const clamped = Math.max(0, Math.min(val, 75));
        const x = (i * step).toFixed(1);
        const y = (h - (clamped / 75) * (h - 4) - 2).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
  })();

  return (
    <>
      {/* Real-Time WebGL GPU Profiler HUD */}
      {showProfiler && (
        <div className="absolute right-4 bottom-28 z-20 w-64 p-3 rounded-2xl bg-slate-950/90 border border-emerald-500/40 backdrop-blur-md shadow-2xl text-xs flex flex-col gap-2.5 animate-in fade-in">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-1.5">
            <span className="font-bold text-white flex items-center gap-1.5 text-[11px]">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              WebGL GPU Profiler
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                {pipelineLabel}
              </span>
              <button
                onClick={onCloseProfiler}
                className="text-slate-500 hover:text-white transition-colors"
                title="Close Profiler [P]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Live FPS & Sparkline */}
          <div className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800/80 rounded-xl p-2">
            <div>
              <div className={`text-lg font-mono font-extrabold leading-none ${fpsColor}`}>
                {perfStats.fps} <span className="text-[10px] font-normal text-slate-400">FPS</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 mt-1">
                {perfStats.frameTimeMs.toFixed(1)} ms/frame
              </div>
            </div>
            <svg width="110" height="28" viewBox="0 0 180 28" className="overflow-visible">
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            </svg>
          </div>

          {/* Draw Calls, Triangles, Geometries, Textures */}
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
            <div className="p-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
              <span className="text-slate-500 block text-[9px]">Draw Calls</span>
              <span className="text-cyan-300 font-bold">{perfStats.drawCalls.toLocaleString()}</span>
            </div>
            <div className="p-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
              <span className="text-slate-500 block text-[9px]">GPU Triangles</span>
              <span className="text-amber-300 font-bold">{perfStats.triangles.toLocaleString()}</span>
            </div>
            <div className="p-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
              <span className="text-slate-500 block text-[9px]">Buffer Geos</span>
              <span className="text-slate-200 font-bold">{perfStats.geometries}</span>
            </div>
            <div className="p-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
              <span className="text-slate-500 block text-[9px]">GPU Textures</span>
              <span className="text-slate-200 font-bold">{perfStats.textures}</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[9px] font-mono text-slate-500 pt-1 border-t border-slate-800/60">
            <span className="flex items-center gap-1">
              <Cpu className="w-3 h-3 text-emerald-400" />
              GLSL Programs: {perfStats.programs}
            </span>
            <span>[P] Toggle</span>
          </div>
        </div>
      )}

      {/* Viewport Keyboard Shortcuts Cheat-Sheet Modal */}
      {showShortcuts && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
          onClick={onCloseShortcuts}
        >
          <div
            className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-sm text-white">3D Viewport Keyboard Shortcuts</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                  CAD & Studio Hotkeys
                </span>
              </div>
              <button
                onClick={onCloseShortcuts}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Close [Esc]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              {HOTKEY_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex flex-col gap-2"
                >
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${group.accent}`}>
                    {group.title}
                  </span>
                  <div className="flex flex-col gap-1.5">
                    {group.items.map((item) => (
                      <div key={item.keys} className="flex items-center justify-between gap-2">
                        <span className="text-slate-300 text-[11px]">{item.label}</span>
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono font-bold text-slate-200 shrink-0">
                          {item.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-2.5 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between text-[10px] text-slate-500 font-mono">
              <span>Mouse Orbit: Left-Drag • Pan: Right-Drag • Zoom: Scroll</span>
              <span>Press [?] or [Esc] to close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
