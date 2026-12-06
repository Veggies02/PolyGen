import React from 'react';
import type { GenerationSettings, ProviderInfo } from '../../types';
import { Sliders, Cpu, Dna, ShieldAlert, Sparkles, Shuffle } from 'lucide-react';
import { CollapsibleSection } from '../common/CollapsibleSection';

interface SettingsPanelProps {
  settings: GenerationSettings;
  providers: ProviderInfo[];
  onChange: (settings: GenerationSettings) => void;
  disabled?: boolean;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  providers,
  onChange,
  disabled = false,
}) => {
  const styles = [
    { id: 'scifi', label: 'Sci-Fi Hard Surface', desc: 'Panels, emissive vents & titanium chassis' },
    { id: 'cyberpunk', label: 'Cyberpunk Industrial', desc: 'Neon conduits, grit & modular cyberware' },
    { id: 'low-poly', label: 'Stylized Low-Poly', desc: 'Faceted geometric game-ready silhouettes' },
    { id: 'realistic', label: 'Photorealistic PBR', desc: 'Accurate surface roughness & micro-details' },
    { id: 'organic', label: 'Biomechanical', desc: 'Chitinous curves, musculature & alien forms' },
  ];

  const polyBudgets = [
    { id: 'low', label: 'Low (~5k)', desc: 'Mobile / XR' },
    { id: 'medium', label: 'Mid (~25k)', desc: 'Game Real-time' },
    { id: 'high', label: 'High (~60k)', desc: 'Cinematic / Render' },
  ];

  const handleRandomSeed = () => {
    const s = Math.floor(Math.random() * 900000) + 100000;
    onChange({ ...settings, seed: s });
  };

  const activeProvider = providers.find((p) => p.id === settings.provider);

  return (
    <div className="flex flex-col gap-3 p-4 bg-slate-900/90 border border-slate-800/90 rounded-2xl shadow-xl text-xs text-slate-300">
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-cyan-400" />
          <span className="font-semibold text-white uppercase tracking-wider">Generation Settings</span>
        </div>
        <span className="text-[10px] font-mono text-slate-400">
          {activeProvider?.name?.split(' ')[0] || settings.provider}
        </span>
      </div>

      {/* Essential Style Preset */}
      <div className="flex flex-col gap-1.5">
        <label className="text-slate-400 font-medium flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>Style Preset</span>
        </label>
        <select
          value={settings.style}
          onChange={(e) => onChange({ ...settings, style: e.target.value })}
          disabled={disabled}
          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/60 cursor-pointer"
        >
          {styles.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label} — {st.desc}
            </option>
          ))}
        </select>
      </div>

      {/* Essential Polygon Budget */}
      <div className="flex flex-col gap-1.5">
        <label className="text-slate-400 font-medium flex items-center gap-1.5">
          <Dna className="w-3.5 h-3.5 text-cyan-400" />
          <span>Polygon Budget</span>
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {polyBudgets.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onChange({ ...settings, poly_budget: b.id })}
              disabled={disabled}
              className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                settings.poly_budget === b.id
                  ? 'bg-cyan-950/50 border-cyan-500/60 text-cyan-300'
                  : 'bg-slate-950/40 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="font-semibold text-xs">{b.label}</div>
              <div className="text-[9px] text-slate-500">{b.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Advanced Settings (Providers, Symmetry, Seed) */}
      <CollapsibleSection
        title="Advanced Settings"
        icon={<Cpu className="w-3.5 h-3.5 text-cyan-400" />}
        defaultOpen={false}
      >
        <div className="flex flex-col gap-3 pt-1">
          {/* Provider Selector */}
          <div className="flex flex-col gap-1.5">
            <span className="text-slate-400 font-medium text-[11px]">AI Model / Engine Provider</span>
            <div className="flex flex-col gap-1.5">
              {providers.map((p) => {
                const isSelected = settings.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChange({ ...settings, provider: p.id })}
                    disabled={disabled}
                    className={`flex items-start justify-between p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-cyan-950/40 border-cyan-500/60 text-white'
                        : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <div className="pr-2">
                      <span className="font-semibold text-xs text-slate-200 block">{p.name}</span>
                      <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">{p.description}</p>
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      {p.is_configured ? (
                        <span className="text-[10px] text-emerald-400 font-medium">Ready</span>
                      ) : (
                        <span className="text-[10px] text-amber-400 font-medium flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" />
                          Key Needed
                        </span>
                      )}
                      <span className="text-[10px] text-slate-500 font-mono">{p.speed_estimate}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bilateral Symmetry & Random Seed */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.symmetry}
                onChange={(e) => onChange({ ...settings, symmetry: e.target.checked })}
                disabled={disabled}
                className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-cyan-500 focus:ring-0"
              />
              <span className="text-slate-300 font-medium">Bilateral Symmetry</span>
            </label>

            <div className="flex items-center gap-1.5">
              <input
                type="number"
                value={settings.seed ?? ''}
                onChange={(e) =>
                  onChange({ ...settings, seed: e.target.value ? parseInt(e.target.value) : undefined })
                }
                placeholder="Seed (Auto)"
                disabled={disabled}
                className="w-24 px-2 py-1 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500/60"
              />
              <button
                type="button"
                onClick={handleRandomSeed}
                disabled={disabled}
                title="Randomize Seed"
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
};
