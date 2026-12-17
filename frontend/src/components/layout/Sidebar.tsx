import React from 'react';
import {
  LayoutDashboard,
  FolderArchive,
  Search,
  HelpCircle,
  BookOpen,
  LifeBuoy,
  Users,
  BarChart2,
  Settings,
  Box,
  Wand2,
  Cpu,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface SidebarProps {
  currentView: 'dashboard' | 'studio' | 'gallery' | 'promptlab' | 'projects';
  onSelectView: (view: 'dashboard' | 'studio' | 'gallery' | 'promptlab' | 'projects') => void;
  onOpenCommandPalette: () => void;
  onOpenHelp: (section: 'guides' | 'faq' | 'support') => void;
  onOpenConfigApi: () => void;
  assetCount: number;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  onOpenCommandPalette,
  onOpenHelp,
  onOpenConfigApi,
  assetCount,
  isCollapsed,
  onToggleCollapse,
}) => {
  const navBtnClass = (active: boolean) =>
    `w-full flex items-center ${
      isCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'
    } rounded-xl text-xs font-medium transition-colors cursor-pointer ${
      active
        ? 'bg-slate-900 border border-slate-700/80 text-white font-semibold'
        : 'text-slate-400 hover:text-white hover:bg-slate-900/50 border border-transparent'
    }`;

  return (
    <aside
      className={`${
        isCollapsed ? 'w-16' : 'w-56'
      } bg-[#0d0f14] border-r border-slate-800/80 flex flex-col justify-between shrink-0 select-none overflow-y-auto overflow-x-hidden font-sans transition-all duration-200 ease-out`}
    >
      <div className={`${isCollapsed ? 'p-2' : 'p-3'} flex flex-col gap-3`}>
        {/* 1. PROFILE + SIDEBAR COLLAPSE TOGGLE */}
        <div
          className={`flex items-center ${
            isCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'
          }`}
        >
          {!isCollapsed && (
            <button
              type="button"
              onClick={onOpenConfigApi}
              className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-slate-900/60 transition-colors text-left min-w-0 flex-1 cursor-pointer"
              title="Account & Settings"
            >
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=80&q=80"
                alt="Julia Johnson"
                className="w-7 h-7 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-white truncate">Julia Johnson</span>
                <span className="text-[10px] text-slate-400 truncate">Creative Lead</span>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
            title={isCollapsed ? 'Expand Navigation' : 'Collapse Navigation'}
            className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* 2. SEARCH BAR / ICON */}
        {isCollapsed ? (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Search commands & assets (⌘K)"
            className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        ) : (
          <div
            onClick={onOpenCommandPalette}
            className="relative cursor-pointer group"
            title="Press Ctrl+K or click to search"
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" />
            <input
              type="text"
              placeholder="Search..."
              readOnly
              className="w-full pl-8 pr-8 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300 placeholder-slate-500 cursor-pointer group-hover:border-slate-700 transition-colors"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-500 border border-slate-800 px-1 rounded">
              ⌘K
            </span>
          </div>
        )}

        {/* 3. MAIN */}
        <div className="flex flex-col gap-1">
          {!isCollapsed && (
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
              Main
            </span>
          )}
          <button
            type="button"
            onClick={() => onSelectView('dashboard')}
            title="Dashboard"
            className={navBtnClass(currentView === 'dashboard')}
          >
            <span className="flex items-center gap-2.5">
              <LayoutDashboard className="w-4 h-4 text-slate-400 shrink-0" />
              {!isCollapsed && <span>Dashboard</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('projects')}
            title="Native Projects (.polygen)"
            className={navBtnClass(currentView === 'projects')}
          >
            <span className="flex items-center gap-2.5">
              <FolderArchive className="w-4 h-4 text-cyan-400 shrink-0" />
              {!isCollapsed && <span>Projects (.polygen)</span>}
            </span>
          </button>
        </div>

        {/* 4. GENERATORS */}
        <div className="flex flex-col gap-1">
          {!isCollapsed && (
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
              Generators
            </span>
          )}

          <button
            type="button"
            onClick={() => onSelectView('studio')}
            title="3D Studio (Mixar)"
            className={navBtnClass(currentView === 'studio')}
          >
            <span className="flex items-center gap-2.5">
              <Box className="w-4 h-4 text-cyan-400 shrink-0" />
              {!isCollapsed && <span>3D Studio (Mixar)</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('studio')}
            title="VisionForge 3D"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>VisionForge 3D</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('promptlab')}
            title="PromptLab"
            className={navBtnClass(currentView === 'promptlab')}
          >
            <span className="flex items-center gap-2.5">
              <Wand2 className="w-4 h-4 text-blue-400 shrink-0" />
              {!isCollapsed && <span>PromptLab</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('studio')}
            title="StreamCraft AI"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>StreamCraft AI</span>}
            </span>
          </button>
        </div>

        {/* 5. DESIGN MODES */}
        <div className="flex flex-col gap-1">
          {!isCollapsed && (
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
              Design modes
            </span>
          )}

          <button
            type="button"
            onClick={() => onSelectView('gallery')}
            title={`Asset Library (${assetCount})`}
            className={navBtnClass(currentView === 'gallery')}
          >
            <span className="flex items-center gap-2.5">
              <FolderArchive className="w-4 h-4 text-amber-400 shrink-0" />
              {!isCollapsed && <span>Asset Library (Cargo)</span>}
            </span>
            {!isCollapsed && (
              <span className="text-[10px] text-slate-500 font-mono">{assetCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectView('dashboard')}
            title="Metrics"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <BarChart2 className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>Metrics</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('dashboard')}
            title="Teams"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>Teams</span>}
            </span>
          </button>
        </div>

        {/* 6. GUIDES & HELP */}
        <div className="flex flex-col gap-1">
          {!isCollapsed && (
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
              Guides & Help
            </span>
          )}

          <button
            type="button"
            onClick={() => onOpenHelp('guides')}
            title="Guides"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>Guides</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenHelp('faq')}
            title="FAQ"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <HelpCircle className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>FAQ</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenHelp('support')}
            title="Support Hub"
            className={navBtnClass(false)}
          >
            <span className="flex items-center gap-2.5">
              <LifeBuoy className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && <span>Support Hub</span>}
            </span>
          </button>
        </div>
      </div>

      {/* 7. SETTINGS */}
      <div className={`${isCollapsed ? 'p-2' : 'p-3'} border-t border-slate-800/80`}>
        <button
          type="button"
          onClick={onOpenConfigApi}
          title="Settings (System & AI)"
          className={`w-full py-2 ${
            isCollapsed ? 'px-2 justify-center' : 'px-3 justify-between'
          } rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center transition-colors cursor-pointer`}
        >
          <span className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-slate-400 shrink-0" />
            {!isCollapsed && <span>Settings</span>}
          </span>
          {!isCollapsed && <span className="text-[10px] text-slate-500">System & AI</span>}
        </button>
      </div>
    </aside>
  );
};
