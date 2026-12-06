import React, { useRef, useState } from 'react';
import {
  Wand2,
  Loader2,
  Image as ImageIcon,
  Zap,
  Layers,
  Box,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { CollapsibleSection } from '../common/CollapsibleSection';

interface PromptBoxProps {
  prompt: string;
  negativePrompt: string;
  style: string;
  onPromptChange: (val: string) => void;
  onNegativePromptChange: (val: string) => void;
  onGenerate: () => void;
  disabled?: boolean;
}

export const PromptBox: React.FC<PromptBoxProps> = ({
  prompt,
  style,
  onPromptChange,
  onGenerate,
  disabled = false,
}) => {
  const [enhancing, setEnhancing] = useState(false);
  const [mode, setMode] = useState<'one-click' | 'refine'>('one-click');
  const [workflow, setWorkflow] = useState<'text-to-3d' | 'multiview' | 'batch'>('text-to-3d');
  const [meshRes, setMeshRes] = useState<'standard' | 'ultra'>('standard');
  const [refImageName, setRefImageName] = useState<string | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);

  const presets = [
    { label: 'Cyber Recon Drone', text: 'futuristic tactical stealth recon drone with dual thruster wings and sensor array' },
    { label: 'Skyrend Axe', text: 'Skyrend Axe of the Stormhowl Clan, giant double-bladed weapon of steel and dragonbone, lightning runes, electric arcs, leather grip, wolf-head motif.' },
    { label: 'Obsidian Monolith', text: 'obsidian crystal cluster monolith with sharp faceted mineral spires' },
    { label: 'Exo Combat Helmet', text: 'cyberpunk tactical combat helmet with reinforced ballistic visor and rebreather' },
  ];

  const handleEnhance = async () => {
    if (!prompt.trim() || enhancing) return;
    setEnhancing(true);
    try {
      const res = await api.enhancePrompt(prompt, style);
      onPromptChange(res.enhanced_prompt);
    } catch (err) {
      console.error('Enhancement error:', err);
    } finally {
      setEnhancing(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 bg-slate-950/95 border border-slate-800/80 rounded-2xl shadow-xl text-slate-200">
      {/* 1. PRIMARY PROMPT TEXTAREA */}
      <div className="relative rounded-xl bg-slate-900/70 border border-slate-700/80 focus-within:border-amber-500/60 p-3 transition-colors">
        <textarea
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder="Describe your 3D asset in detail..."
          rows={3}
          maxLength={1000}
          disabled={disabled}
          className="w-full bg-transparent text-sm font-medium text-slate-100 placeholder-slate-500 focus:outline-none resize-none leading-relaxed font-sans"
        />

        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
          <button
            type="button"
            onClick={handleEnhance}
            disabled={!prompt.trim() || enhancing || disabled}
            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-amber-500/40 text-amber-300 hover:text-amber-200 transition-colors flex items-center gap-1 text-[11px] cursor-pointer disabled:opacity-40"
            title="Enhance prompt with PBR materials and high-definition normal descriptors"
          >
            {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" /> : <Wand2 className="w-3.5 h-3.5" />}
            <span>Enhance</span>
          </button>

          <span className="text-[10px] font-mono text-slate-500">
            {prompt.length}/1000
          </span>
        </div>
      </div>

      {/* 2. REFERENCE IMAGE UPLOAD */}
      <input
        ref={refInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setRefImageName(f.name);
        }}
      />
      <div
        role="button"
        tabIndex={0}
        onClick={() => refInputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') refInputRef.current?.click(); }}
        className="border border-dashed border-slate-800 hover:border-slate-600 bg-slate-950/50 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <UploadCloud className="w-4 h-4 text-slate-500 group-hover:text-slate-300 shrink-0" />
          <span className="text-xs text-slate-400 group-hover:text-slate-200 truncate">
            {refImageName ? refImageName : 'Upload Reference Image (JPG, PNG, WEBP)'}
          </span>
        </div>
        {refImageName && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRefImageName(null);
              if (refInputRef.current) refInputRef.current.value = '';
            }}
            className="p-0.5 rounded text-slate-400 hover:text-white"
            title="Clear reference image"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 3. QUICK PRESETS & MESH RESOLUTION */}
      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-slate-500 mr-1">Presets:</span>
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onPromptChange(p.text)}
            className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors text-[10px] cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between pt-0.5">
        <span className="text-xs text-slate-400 font-medium">Mesh Resolution</span>
        <div className="flex items-center gap-1 p-0.5 bg-slate-900 rounded-lg border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setMeshRes('ultra')}
            className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
              meshRes === 'ultra' ? 'bg-indigo-900 text-indigo-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Ultra
          </button>
          <button
            type="button"
            onClick={() => setMeshRes('standard')}
            className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
              meshRes === 'standard' ? 'bg-indigo-900 text-indigo-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Standard
          </button>
        </div>
      </div>

      {/* 4. COLLAPSIBLE WORKFLOW & GENERATION MODE */}
      <CollapsibleSection
        title="Workflow & Mode"
        defaultOpen={false}
        badge={<span className="text-[10px] font-mono text-slate-400">{mode === 'one-click' ? 'One-Click' : 'Refine'}</span>}
      >
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('one-click')}
              className={`flex-1 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'one-click' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              One-Click
            </button>
            <button
              type="button"
              onClick={() => setMode('refine')}
              className={`flex-1 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'refine' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Build & Refine
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setWorkflow('text-to-3d')}
              className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer ${
                workflow === 'text-to-3d'
                  ? 'bg-indigo-950/60 border-indigo-500/80 text-white'
                  : 'bg-slate-900/50 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-[10px] font-medium leading-tight">Image / Text</span>
            </button>

            <button
              type="button"
              onClick={() => setWorkflow('multiview')}
              className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer ${
                workflow === 'multiview'
                  ? 'bg-indigo-950/60 border-indigo-500/80 text-white'
                  : 'bg-slate-900/50 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[10px] font-medium leading-tight">Multi-View</span>
            </button>

            <button
              type="button"
              onClick={() => setWorkflow('batch')}
              className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer ${
                workflow === 'batch'
                  ? 'bg-indigo-950/60 border-indigo-500/80 text-white'
                  : 'bg-slate-900/50 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[10px] font-medium leading-tight">Batch Gen</span>
            </button>
          </div>
        </div>
      </CollapsibleSection>

      {/* 5. PRIMARY GENERATE CTA */}
      <button
        type="button"
        onClick={onGenerate}
        disabled={!prompt.trim() || disabled}
        className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm tracking-wide shadow-md active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
      >
        <Zap className="w-4 h-4 fill-slate-950" />
        <span>Generate</span>
      </button>
    </div>
  );
};
