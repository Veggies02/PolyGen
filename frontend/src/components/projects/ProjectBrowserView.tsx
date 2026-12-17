import React, { useRef, useState } from 'react';
import type { ProjectSummary } from '../../types';
import {
  FolderKanban,
  Plus,
  Upload,
  Download,
  Copy,
  Trash2,
  Edit3,
  FolderOpen,
  Clock,
  Box,
} from 'lucide-react';
import { api } from '../../api/client';

interface ProjectBrowserViewProps {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  onOpenProject: (projectId: string) => Promise<void>;
  onCreateNewProject: () => Promise<void>;
  onRenameProject: (projectId: string, newName: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onImportProject: (file: File) => Promise<void>;
}

export const ProjectBrowserView: React.FC<ProjectBrowserViewProps> = ({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateNewProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onImportProject,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#0a0c10] text-slate-200">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
              <FolderKanban className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Native Projects (.polygen)</h1>
              <p className="text-xs text-slate-400">
                Save, reopen, duplicate, and export editable hierarchical 3D projects.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".polygen,.zip"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setErrorMsg(null);
                try {
                  await onImportProject(f);
                } catch (err: any) {
                  setErrorMsg(err?.message || 'Import failed');
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>Import .polygen</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateNewProject()}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project from Studio</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Projects Grid */}
        {projects.length === 0 ? (
          <div className="p-12 rounded-2xl border border-dashed border-slate-800 text-center space-y-2">
            <Box className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No saved .polygen projects yet</p>
            <p className="text-xs text-slate-500">
              Generate or edit a model in 3D Studio and click Save Project, or import a .polygen file.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => {
              const isActive = p.project_id === activeProjectId;
              return (
                <div
                  key={p.project_id}
                  className={`rounded-2xl border bg-[#0f131b] p-4 flex flex-col gap-3 transition-colors ${
                    isActive ? 'border-cyan-500/60' : 'border-slate-800/90 hover:border-slate-700'
                  }`}
                >
                  {/* Thumbnail or placeholder */}
                  <div className="h-32 rounded-xl bg-slate-950 border border-slate-800/80 overflow-hidden flex items-center justify-center relative">
                    {p.thumbnail_data_url ? (
                      <img src={p.thumbnail_data_url} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      <Box className="w-8 h-8 text-slate-700" />
                    )}
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[10px] font-mono text-cyan-300">
                      v{p.schema_version}
                    </span>
                  </div>

                  {/* Name / Rename */}
                  {renamingId === p.project_id ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (renameText.trim()) {
                          await onRenameProject(p.project_id, renameText.trim());
                        }
                        setRenamingId(null);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="flex-1 bg-slate-900 border border-cyan-500/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                      />
                      <button type="submit" className="px-2 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[11px] font-bold">
                        Save
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">{p.name}</h3>
                        {p.prompt && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5" title={p.prompt}>
                            {p.prompt}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Dates & size */}
                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(p.updated_at).toLocaleDateString()}
                    </span>
                    <span>{(p.glb_size_bytes / 1024).toFixed(1)} KB</span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onOpenProject(p.project_id)}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      title="Rename"
                      onClick={() => {
                        setRenamingId(p.project_id);
                        setRenameText(p.name);
                      }}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate"
                      onClick={() => onDuplicateProject(p.project_id)}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={api.getProjectExportUrl(p.project_id)}
                      title="Export .polygen"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    {confirmDeleteId === p.project_id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProject(p.project_id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setConfirmDeleteId(p.project_id)}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-950/60 border border-slate-800 text-slate-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
