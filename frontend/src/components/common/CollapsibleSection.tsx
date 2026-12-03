import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface CollapsibleSectionProps {
  title: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  isOpen?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * Reusable accessible collapsible panel section.
 * Uses CSS `hidden` (`display: none`) when collapsed so child state is preserved
 * and collapsed content cannot intercept pointer events.
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  icon,
  badge,
  defaultOpen = false,
  isOpen: controlledOpen,
  onToggle,
  children,
  className = '',
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleToggle = () => {
    const next = !open;
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onToggle?.(next);
  };

  return (
    <div className={`rounded-xl bg-slate-950/70 border border-slate-800/80 ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-900/50 rounded-xl transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          {icon && <span className="shrink-0">{icon}</span>}
          <span className="truncate font-semibold">{title}</span>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </button>

      <div
        className={open ? 'px-3 pb-3 pt-1 border-t border-slate-800/60' : 'hidden'}
        aria-hidden={!open}
      >
        {children}
      </div>
    </div>
  );
};
