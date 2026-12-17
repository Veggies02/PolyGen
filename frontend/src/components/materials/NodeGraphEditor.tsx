import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FolderPlus,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  getCategoryLabel,
  getNodeDef,
  getNodeSocketColor,
  MATERIAL_NODE_DEFINITIONS,
} from '../../materials/materialRegistry';
import {
  addNodeToGraph,
  connectSocketsInGraph,
  createGroupInGraph,
  moveNodeInGraph,
  removeConnectionFromGraph,
  removeNodeFromGraph,
} from '../../materials/materialGraph';
import { createMaterialNode } from '../../materials/materialNode';
import type {
  GraphValidationResult,
  MaterialGraph,
  NodeCategory,
} from '../../materials/materialTypes';

interface NodeGraphEditorProps {
  graph: MaterialGraph;
  validation: GraphValidationResult;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onChangeGraph: (next: MaterialGraph, recordHistory?: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const NODE_WIDTH = 204;
const HEADER_H = 28;
const ROW_H = 22;

function getSocketCoords(
  graph: MaterialGraph,
  nodeId: string,
  socketId: string,
  direction: 'input' | 'output'
): { x: number; y: number } {
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node) return { x: 0, y: 0 };
  const def = getNodeDef(node.type);
  if (!def) return { x: node.position.x, y: node.position.y };

  if (direction === 'output') {
    const idx = Math.max(0, def.outputs.findIndex((s) => s.id === socketId));
    return {
      x: node.position.x + NODE_WIDTH,
      y: node.position.y + HEADER_H + 14 + idx * ROW_H,
    };
  }
  const idx = Math.max(0, def.inputs.findIndex((s) => s.id === socketId));
  return {
    x: node.position.x,
    y: node.position.y + HEADER_H + 14 + def.outputs.length * ROW_H + idx * ROW_H,
  };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.55);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export const NodeGraphEditor: React.FC<NodeGraphEditorProps> = ({
  graph,
  validation,
  selectedNodeId,
  onSelectNode,
  onChangeGraph,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });
  const [zoom, setZoom] = useState<number>(0.92);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<NodeCategory | 'all'>('all');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [pendingWire, setPendingWire] = useState<{
    fromNodeId: string;
    fromSocketId: string;
    x: number;
    y: number;
  } | null>(null);

  const dragStateRef = useRef<{
    kind: 'pan' | 'node';
    nodeId?: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const screenToGraph = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const filteredNodeDefs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MATERIAL_NODE_DEFINITIONS.filter((def) => {
      if (categoryFilter !== 'all' && def.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        def.label.toLowerCase().includes(q) ||
        def.type.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter]);

  const handleAddNode = (type: string) => {
    const offset = graph.nodes.length * 24;
    const node = createMaterialNode(type, {
      x: Math.round((180 - pan.x + (offset % 180)) / zoom),
      y: Math.round((120 - pan.y + (offset % 140)) / zoom),
    });
    onChangeGraph(addNodeToGraph(graph, node), true);
    onSelectNode(node.id);
    setSearchOpen(false);
    setSearchQuery('');
  };

  const handleMouseDownCanvas = (e: React.MouseEvent) => {
    if (e.target !== canvasRef.current && !(e.target as HTMLElement).dataset.graphBg) {
      return;
    }
    onSelectNode(null);
    setPendingWire(null);
    dragStateRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (pendingWire) {
      const pt = screenToGraph(e.clientX, e.clientY);
      setPendingWire((prev) => (prev ? { ...prev, x: pt.x, y: pt.y } : null));
    }
    const ds = dragStateRef.current;
    if (!ds) return;
    if (ds.kind === 'pan') {
      setPan({
        x: ds.origX + (e.clientX - ds.startClientX),
        y: ds.origY + (e.clientY - ds.startClientY),
      });
    } else if (ds.kind === 'node' && ds.nodeId) {
      const nx = ds.origX + (e.clientX - ds.startClientX) / zoom;
      const ny = ds.origY + (e.clientY - ds.startClientY) / zoom;
      onChangeGraph(moveNodeInGraph(graph, ds.nodeId, { x: nx, y: ny }), false);
    }
  };

  const handleMouseUp = () => {
    if (dragStateRef.current?.kind === 'node') {
      // Commit final position to undo stack
      onChangeGraph(graph, true);
    }
    dragStateRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.08 : 0.92;
    setZoom((z) => Math.max(0.4, Math.min(1.8, Number((z * delta).toFixed(2)))));
  };

  const handleStartOutputWire = (e: React.MouseEvent, nodeId: string, socketId: string) => {
    e.stopPropagation();
    setConnectionError(null);
    const pt = getSocketCoords(graph, nodeId, socketId, 'output');
    setPendingWire({ fromNodeId: nodeId, fromSocketId: socketId, x: pt.x, y: pt.y });
  };

  const handleCompleteInputWire = (e: React.MouseEvent, toNodeId: string, toSocketId: string) => {
    e.stopPropagation();
    if (!pendingWire) return;
    const res = connectSocketsInGraph(
      graph,
      pendingWire.fromNodeId,
      pendingWire.fromSocketId,
      toNodeId,
      toSocketId
    );
    if (res.error) {
      setConnectionError(res.error);
    } else {
      setConnectionError(null);
      onChangeGraph(res.graph, true);
    }
    setPendingWire(null);
  };

  const handleGroupSelected = () => {
    if (!selectedNodeId) return;
    const name = `Group ${graph.groups.length + 1}`;
    onChangeGraph(createGroupInGraph(graph, name, [selectedNodeId]), true);
  };

  const categoryColor = (cat: NodeCategory) => {
    switch (cat) {
      case 'input':
        return 'bg-sky-900/60 border-sky-700/60 text-sky-200';
      case 'texture':
        return 'bg-amber-900/60 border-amber-700/60 text-amber-200';
      case 'procedural':
        return 'bg-indigo-900/60 border-indigo-700/60 text-indigo-200';
      case 'shader':
        return 'bg-emerald-900/60 border-emerald-700/60 text-emerald-200';
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#090b10] rounded-xl border border-slate-800 overflow-hidden select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800 bg-slate-950/90">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Node
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo Graph Edit"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo Graph Edit"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGroupSelected}
            disabled={!selectedNodeId}
            title="Group Selected Node"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          {selectedNodeId && (
            <button
              type="button"
              onClick={() => {
                onChangeGraph(removeNodeFromGraph(graph, selectedNodeId), true);
                onSelectNode(null);
              }}
              title="Delete Selected Node"
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:bg-rose-900/60 text-xs cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {validation.valid ? (
            <span className="flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" />
              Graph Valid ({graph.nodes.length} nodes)
            </span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] text-rose-400 bg-rose-950/40 border border-rose-800/50 px-2 py-0.5 rounded-full">
              <AlertTriangle className="w-3 h-3" />
              {validation.issues.filter((i) => i.severity === 'error').length} Error(s)
            </span>
          )}

          <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] text-slate-300 w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPan({ x: 24, y: 24 });
                setZoom(0.92);
              }}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              title="Reset View"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {connectionError && (
        <div className="px-3 py-1.5 bg-rose-950/70 border-b border-rose-800/60 text-xs text-rose-200 flex items-center justify-between">
          <span>{connectionError}</span>
          <button
            type="button"
            onClick={() => setConnectionError(null)}
            className="text-rose-300 hover:text-white text-[11px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Canvas */}
      <div
        ref={canvasRef}
        data-graph-bg="true"
        onMouseDown={handleMouseDownCanvas}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(148,163,184,0.16) 1px, transparent 1px)',
          backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        {/* Searchable Node Creation Popover */}
        {searchOpen && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-3 left-3 z-30 w-72 rounded-xl border border-slate-700 bg-slate-900/95 backdrop-blur shadow-2xl p-2.5 flex flex-col gap-2"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shader nodes..."
                className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['all', 'input', 'texture', 'procedural', 'shader'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2 py-0.5 rounded text-[10px] capitalize cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="max-h-56 overflow-y-auto flex flex-col gap-1 pr-1">
              {filteredNodeDefs.map((def) => (
                <button
                  key={def.type}
                  type="button"
                  onClick={() => handleAddNode(def.type)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{def.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">{def.description}</div>
                  </div>
                  <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-slate-950 text-slate-400 shrink-0">
                    {getCategoryLabel(def.category)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Transformed Graph Layer */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0 pointer-events-none"
        >
          {/* SVG Connections */}
          <svg className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-auto">
            {graph.connections.map((conn) => {
              const p1 = getSocketCoords(graph, conn.fromNodeId, conn.fromSocketId, 'output');
              const p2 = getSocketCoords(graph, conn.toNodeId, conn.toSocketId, 'input');
              const fromNode = graph.nodes.find((n) => n.id === conn.fromNodeId);
              const fromDef = fromNode ? getNodeDef(fromNode.type) : undefined;
              const sock = fromDef?.outputs.find((s) => s.id === conn.fromSocketId);
              const stroke = getNodeSocketColor(sock?.type || 'float');
              return (
                <g
                  key={conn.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeGraph(removeConnectionFromGraph(graph, conn.id), true);
                  }}
                  className="cursor-pointer group"
                >
                  <path
                    d={bezierPath(p1.x, p1.y, p2.x, p2.y)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                  />
                  <path
                    d={bezierPath(p1.x, p1.y, p2.x, p2.y)}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2.4}
                    className="group-hover:stroke-rose-400 transition-colors"
                  />
                </g>
              );
            })}

            {pendingWire && (() => {
              const p1 = getSocketCoords(
                graph,
                pendingWire.fromNodeId,
                pendingWire.fromSocketId,
                'output'
              );
              return (
                <path
                  d={bezierPath(p1.x, p1.y, pendingWire.x, pendingWire.y)}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth={2.2}
                  strokeDasharray="5 4"
                />
              );
            })()}
          </svg>

          {/* Nodes */}
          {graph.nodes.map((node) => {
            const def = getNodeDef(node.type);
            if (!def) return null;
            const isSelected = selectedNodeId === node.id;
            const hasIssue = validation.issues.some((i) => i.nodeId === node.id);

            return (
              <div
                key={node.id}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectNode(node.id);
                  dragStateRef.current = {
                    kind: 'node',
                    nodeId: node.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: node.position.x,
                    origY: node.position.y,
                  };
                }}
                style={{
                  left: node.position.x,
                  top: node.position.y,
                  width: NODE_WIDTH,
                }}
                className={`absolute pointer-events-auto rounded-xl border bg-slate-900/95 shadow-xl transition-shadow ${
                  isSelected
                    ? 'border-indigo-400 ring-2 ring-indigo-500/40'
                    : hasIssue
                      ? 'border-amber-500/70'
                      : 'border-slate-700/80 hover:border-slate-600'
                }`}
              >
                {/* Header */}
                <div
                  className={`px-2.5 h-7 rounded-t-xl border-b flex items-center justify-between text-[11px] font-semibold cursor-move ${categoryColor(
                    def.category
                  )}`}
                >
                  <span className="truncate">{node.label || def.label}</span>
                  <span className="text-[9px] opacity-75 uppercase">{def.category}</span>
                </div>

                {/* Sockets */}
                <div className="py-1.5 flex flex-col">
                  {def.outputs.map((sock) => {
                    const color = getNodeSocketColor(sock.type);
                    return (
                      <div
                        key={sock.id}
                        className="relative h-[22px] px-2.5 flex items-center justify-end text-[11px] text-slate-300"
                      >
                        <span className="mr-1.5 truncate">{sock.label}</span>
                        <button
                          type="button"
                          title={`Drag/Click output ${sock.label} (${sock.type})`}
                          onMouseDown={(e) => handleStartOutputWire(e, node.id, sock.id)}
                          style={{ backgroundColor: color }}
                          className="w-3 h-3 rounded-full border border-slate-950 -mr-[18px] cursor-crosshair hover:scale-125 transition-transform"
                        />
                      </div>
                    );
                  })}

                  {def.inputs.map((sock) => {
                    const color = getNodeSocketColor(sock.type);
                    const isConnected = graph.connections.some(
                      (c) => c.toNodeId === node.id && c.toSocketId === sock.id
                    );
                    return (
                      <div
                        key={sock.id}
                        className="relative h-[22px] px-2.5 flex items-center justify-between text-[11px] text-slate-300"
                      >
                        <button
                          type="button"
                          title={`Connect to ${sock.label} (${sock.type})`}
                          onMouseUp={(e) => handleCompleteInputWire(e, node.id, sock.id)}
                          onClick={(e) => handleCompleteInputWire(e, node.id, sock.id)}
                          style={{
                            backgroundColor: isConnected ? color : '#0f172a',
                            borderColor: color,
                          }}
                          className="w-3 h-3 rounded-full border-2 -ml-[18px] cursor-crosshair hover:scale-125 transition-transform shrink-0"
                        />
                        <span className="ml-1.5 truncate flex-1">{sock.label}</span>
                        {!isConnected && sock.type === 'float' && typeof node.inputs[sock.id] === 'number' && (
                          <span className="text-[10px] text-slate-500 font-mono">
                            {Number(node.inputs[sock.id]).toFixed(2)}
                          </span>
                        )}
                        {!isConnected && sock.type === 'color' && typeof node.inputs[sock.id] === 'string' && (
                          <span
                            className="w-3 h-3 rounded border border-slate-700 shrink-0"
                            style={{ backgroundColor: String(node.inputs[sock.id]) }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
