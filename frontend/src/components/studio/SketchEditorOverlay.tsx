import React, { useMemo, useRef, useState } from 'react';
import type {
  SketchConstraintType,
  SketchDocument,
  SketchPlane,
  SketchSnapTarget,
  SketchTool,
} from '../../modeling/sketches/sketchTypes';
import {
  addArcToSketch,
  addCircleToSketch,
  addConstraintToSketch,
  addLineToSketch,
  addPolygonToSketch,
  addPolylineToSketch,
  addRectangleToSketch,
  deleteEntityFromSketch,
  removeConstraintFromSketch,
} from '../../modeling/sketches/sketchManager';
import { findSketchSnapTarget } from '../../modeling/sketches/sketchGeometry';
import { Undo2, Redo2, Trash2, Check, X, Grid } from 'lucide-react';

interface SketchEditorOverlayProps {
  sketch: SketchDocument;
  onChange: (next: SketchDocument) => void;
  onClose: () => void;
}

const VIEW_SIZE = 520;
const HALF_MM = 120; // -120mm .. +120mm default canvas span

export const SketchEditorOverlay: React.FC<SketchEditorOverlayProps> = ({
  sketch,
  onChange,
  onClose,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<SketchTool>('line');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draftStart, setDraftStart] = useState<[number, number] | null>(null);
  const [polylinePts, setPolylinePts] = useState<Array<[number, number]>>([]);
  const [snapPreview, setSnapPreview] = useState<SketchSnapTarget | null>(null);
  const [dimValue, setDimValue] = useState<number>(40);
  const [polySides, setPolySides] = useState<number>(6);
  const [constraintMsg, setConstraintMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<{ past: SketchDocument[]; future: SketchDocument[] }>({
    past: [],
    future: [],
  });

  const commitSketch = (next: SketchDocument) => {
    setHistory((h) => ({ past: [...h.past.slice(-29), sketch], future: [] }));
    onChange(next);
  };

  const toSketchCoords = (e: React.MouseEvent<SVGSVGElement>): [number, number] => {
    const rect = svgRef.current!.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const rawX = (nx - 0.5) * 2 * HALF_MM;
    const rawY = (0.5 - ny) * 2 * HALF_MM;
    const snapped = findSketchSnapTarget(rawX, rawY, sketch, 6);
    setSnapPreview(snapped);
    return [Number(snapped.x.toFixed(2)), Number(snapped.y.toFixed(2))];
  };

  const toSvgX = (x: number) => ((x / HALF_MM) * 0.5 + 0.5) * VIEW_SIZE;
  const toSvgY = (y: number) => (0.5 - (y / HALF_MM) * 0.5) * VIEW_SIZE;

  const gridLines = useMemo(() => {
    const lines: number[] = [];
    const step = Math.max(5, sketch.gridSpacing);
    for (let v = -HALF_MM; v <= HALF_MM; v += step) lines.push(v);
    return lines;
  }, [sketch.gridSpacing]);

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === 'select') return;
    const [sx, sy] = toSketchCoords(e);

    if (tool === 'polyline') {
      setPolylinePts((prev) => [...prev, [sx, sy]]);
      return;
    }

    if (!draftStart) {
      setDraftStart([sx, sy]);
      return;
    }

    const [x1, y1] = draftStart;
    const dist = Math.hypot(sx - x1, sy - y1);
    if (tool === 'line' && dist > 0.5) {
      commitSketch(addLineToSketch(sketch, x1, y1, sx, sy));
    } else if (tool === 'rectangle' && Math.abs(sx - x1) > 0.5 && Math.abs(sy - y1) > 0.5) {
      commitSketch(addRectangleToSketch(sketch, x1, y1, sx, sy));
    } else if (tool === 'circle' && dist > 0.5) {
      commitSketch(addCircleToSketch(sketch, x1, y1, dist));
    } else if (tool === 'arc' && dist > 0.5) {
      commitSketch(addArcToSketch(sketch, x1, y1, dist, 0, 180));
    } else if (tool === 'polygon' && dist > 0.5) {
      commitSketch(addPolygonToSketch(sketch, x1, y1, dist, polySides));
    }
    setDraftStart(null);
  };

  const applyConstraint = (type: SketchConstraintType, needsValue = false) => {
    setConstraintMsg(null);
    const pointIds: string[] = [];
    if (selectedIds.length === 1) {
      const ent = sketch.entities.find((e) => e.id === selectedIds[0]);
      if (ent?.type === 'line') pointIds.push(ent.p1, ent.p2);
    }
    const { sketch: solved, error } = addConstraintToSketch(sketch, {
      type,
      entityIds: selectedIds,
      pointIds,
      value: needsValue ? dimValue : undefined,
    });
    if (error) {
      setConstraintMsg(error);
      return;
    }
    commitSketch(solved);
  };

  const statusColor =
    sketch.solverStatus === 'fully_constrained'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : sketch.solverStatus === 'under_constrained'
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : 'bg-red-500/20 text-red-300 border-red-500/40';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#0d1017] border border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden text-xs text-slate-200">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="font-bold text-sm text-white">2D CAD Sketch: {sketch.name}</span>
            <select
              value={sketch.plane}
              onChange={(e) => commitSketch({ ...sketch, plane: e.target.value as SketchPlane })}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px]"
            >
              <option value="XY">Plane: XY</option>
              <option value="XZ">Plane: XZ</option>
              <option value="YZ">Plane: YZ</option>
            </select>
            <span className={`px-2 py-0.5 rounded border font-mono text-[10px] ${statusColor}`}>
              {sketch.solverStatus} (DOF: {sketch.dof})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={history.past.length === 0}
              onClick={() => {
                const prev = history.past[history.past.length - 1];
                setHistory((h) => ({ past: h.past.slice(0, -1), future: [sketch, ...h.future] }));
                onChange(prev);
              }}
              className="p-1.5 rounded bg-slate-900 border border-slate-800 disabled:opacity-40 cursor-pointer"
              title="Undo Sketch"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={history.future.length === 0}
              onClick={() => {
                const [nxt, ...rest] = history.future;
                setHistory((h) => ({ past: [...h.past, sketch], future: rest }));
                onChange(nxt);
              }}
              className="p-1.5 rounded bg-slate-900 border border-slate-800 disabled:opacity-40 cursor-pointer"
              title="Redo Sketch"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Finish Sketch</span>
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded bg-slate-900 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col md:flex-row">
          {/* Left Drawing & Constraint Toolbar */}
          <div className="w-full md:w-64 p-3 border-b md:border-b-0 md:border-r border-slate-800 space-y-3 overflow-y-auto max-h-[540px]">
            <div className="space-y-1">
              <span className="text-[10px] uppercase text-slate-400 font-semibold">Drawing Tools</span>
              <div className="grid grid-cols-2 gap-1">
                {(['select', 'line', 'rectangle', 'circle', 'arc', 'polygon', 'polyline'] as SketchTool[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTool(t);
                      setDraftStart(null);
                    }}
                    className={`py-1 px-2 rounded text-[11px] capitalize cursor-pointer ${
                      tool === t
                        ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/50 font-semibold'
                        : 'bg-slate-900 text-slate-300 border border-slate-800'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {tool === 'polygon' && (
                <label className="flex items-center justify-between pt-1 text-[10px]">
                  <span className="text-slate-400">Sides</span>
                  <input
                    type="number"
                    min={3}
                    max={16}
                    value={polySides}
                    onChange={(e) => setPolySides(parseInt(e.target.value, 10) || 6)}
                    className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 font-mono"
                  />
                </label>
              )}
              {tool === 'polyline' && polylinePts.length >= 2 && (
                <div className="flex gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      commitSketch(addPolylineToSketch(sketch, polylinePts, true));
                      setPolylinePts([]);
                    }}
                    className="flex-1 py-1 rounded bg-emerald-600/25 border border-emerald-500/40 text-emerald-200 text-[10px]"
                  >
                    Close Loop
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commitSketch(addPolylineToSketch(sketch, polylinePts, false));
                      setPolylinePts([]);
                    }}
                    className="flex-1 py-1 rounded bg-slate-800 text-slate-200 text-[10px]"
                  >
                    Finish Open
                  </button>
                </div>
              )}
            </div>

            {/* Grid & Snap */}
            <div className="space-y-1 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase text-slate-400 font-semibold flex items-center gap-1">
                  <Grid className="w-3 h-3" /> Grid (mm)
                </span>
                <input
                  type="checkbox"
                  checked={sketch.snapToGrid}
                  onChange={(e) => onChange({ ...sketch, snapToGrid: e.target.checked })}
                />
              </div>
              <input
                type="number"
                min={1}
                max={50}
                value={sketch.gridSpacing}
                onChange={(e) => onChange({ ...sketch, gridSpacing: Math.max(1, parseFloat(e.target.value) || 10) })}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 font-mono text-[11px]"
              />
            </div>

            {/* Geometric Constraints */}
            <div className="space-y-1 pt-2 border-t border-slate-800">
              <span className="text-[10px] uppercase text-slate-400 font-semibold">
                Geometric Constraints ({selectedIds.length} sel)
              </span>
              <div className="grid grid-cols-2 gap-1">
                {([
                  ['horizontal', 'Horizontal'],
                  ['vertical', 'Vertical'],
                  ['parallel', 'Parallel'],
                  ['perpendicular', 'Perp.'],
                  ['equal', 'Equal'],
                  ['tangent', 'Tangent'],
                  ['concentric', 'Concentric'],
                  ['fixed', 'Fix'],
                ] as const).map(([ctype, label]) => (
                  <button
                    key={ctype}
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => applyConstraint(ctype, false)}
                    className="py-1 px-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] disabled:opacity-40 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dimensional Constraints */}
            <div className="space-y-1 pt-2 border-t border-slate-800">
              <span className="text-[10px] uppercase text-slate-400 font-semibold">Dimension ({sketch.units})</span>
              <input
                type="number"
                step={1}
                value={dimValue}
                onChange={(e) => setDimValue(parseFloat(e.target.value) || 10)}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 font-mono text-[11px]"
              />
              <div className="grid grid-cols-2 gap-1">
                {([
                  ['line_length', 'Length'],
                  ['circle_radius', 'Radius'],
                  ['rect_width', 'Rect W'],
                  ['rect_height', 'Rect H'],
                  ['angle', 'Angle (°)'],
                ] as const).map(([ctype, label]) => (
                  <button
                    key={ctype}
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => applyConstraint(ctype, true)}
                    className="py-1 px-1.5 rounded bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-700/50 text-cyan-200 text-[10px] disabled:opacity-40 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  let cur = sketch;
                  selectedIds.forEach((id) => {
                    cur = deleteEntityFromSketch(cur, id);
                  });
                  setSelectedIds([]);
                  commitSketch(cur);
                }}
                className="w-full py-1.5 rounded bg-red-950/60 border border-red-800/60 text-red-200 flex items-center justify-center gap-1 text-[11px] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected</span>
              </button>
            )}

            {sketch.constraints.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-800">
                <span className="text-[10px] uppercase text-slate-400 font-semibold">Active Constraints</span>
                {sketch.constraints.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-[10px] bg-slate-900 px-2 py-1 rounded">
                    <span>{c.type}{c.value !== undefined ? `: ${c.value}` : ''}</span>
                    <button
                      type="button"
                      onClick={() => commitSketch(removeConstraintFromSketch(sketch, c.id))}
                      className="text-slate-400 hover:text-red-400 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            {constraintMsg && <p className="text-[10px] text-red-400">{constraintMsg}</p>}
          </div>

          {/* 2D SVG Sketch Canvas */}
          <div className="flex-1 p-4 flex flex-col items-center justify-center bg-[#080a0f]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
              onMouseMove={(e) => toSketchCoords(e)}
              onClick={handleCanvasClick}
              className="w-full max-w-[520px] aspect-square bg-[#0b0f17] border border-slate-800 rounded-xl cursor-crosshair select-none"
            >
              {/* Grid */}
              {gridLines.map((v) => (
                <React.Fragment key={v}>
                  <line x1={toSvgX(v)} y1={0} x2={toSvgX(v)} y2={VIEW_SIZE} stroke={v === 0 ? '#334155' : '#1e293b'} strokeWidth={v === 0 ? 1.5 : 0.7} />
                  <line x1={0} y1={toSvgY(v)} x2={VIEW_SIZE} y2={toSvgY(v)} stroke={v === 0 ? '#334155' : '#1e293b'} strokeWidth={v === 0 ? 1.5 : 0.7} />
                </React.Fragment>
              ))}

              {/* Entities */}
              {sketch.entities.map((ent) => {
                const isSel = selectedIds.includes(ent.id);
                const stroke = isSel ? '#f59e0b' : '#38bdf8';
                const toggleSel = (ev: React.MouseEvent) => {
                  if (tool !== 'select') return;
                  ev.stopPropagation();
                  setSelectedIds((prev) =>
                    ev.shiftKey
                      ? prev.includes(ent.id) ? prev.filter((x) => x !== ent.id) : [...prev, ent.id]
                      : [ent.id]
                  );
                };

                if (ent.type === 'line') {
                  const p1 = sketch.points[ent.p1], p2 = sketch.points[ent.p2];
                  if (!p1 || !p2) return null;
                  return (
                    <line
                      key={ent.id}
                      x1={toSvgX(p1.x)} y1={toSvgY(p1.y)} x2={toSvgX(p2.x)} y2={toSvgY(p2.y)}
                      stroke={stroke} strokeWidth={2.5} onClick={toggleSel} className="cursor-pointer"
                    />
                  );
                }
                if (ent.type === 'rectangle') {
                  const p1 = sketch.points[ent.p1], p3 = sketch.points[ent.p3];
                  if (!p1 || !p3) return null;
                  const x = Math.min(toSvgX(p1.x), toSvgX(p3.x));
                  const y = Math.min(toSvgY(p1.y), toSvgY(p3.y));
                  const w = Math.abs(toSvgX(p3.x) - toSvgX(p1.x));
                  const h = Math.abs(toSvgY(p3.y) - toSvgY(p1.y));
                  return (
                    <rect
                      key={ent.id} x={x} y={y} width={w} height={h}
                      fill="rgba(56, 189, 248, 0.08)" stroke={stroke} strokeWidth={2}
                      onClick={toggleSel} className="cursor-pointer"
                    />
                  );
                }
                if (ent.type === 'circle') {
                  const c = sketch.points[ent.center];
                  if (!c) return null;
                  const r = (ent.radius / (2 * HALF_MM)) * VIEW_SIZE;
                  return (
                    <circle
                      key={ent.id} cx={toSvgX(c.x)} cy={toSvgY(c.y)} r={r}
                      fill="rgba(56, 189, 248, 0.08)" stroke={stroke} strokeWidth={2}
                      onClick={toggleSel} className="cursor-pointer"
                    />
                  );
                }
                if (ent.type === 'polygon') {
                  const c = sketch.points[ent.center];
                  if (!c) return null;
                  const pts: string[] = [];
                  for (let i = 0; i < ent.sides; i++) {
                    const a = ((ent.rotationDeg * Math.PI) / 180) + (2 * Math.PI * i) / ent.sides;
                    pts.push(`${toSvgX(c.x + ent.radius * Math.cos(a))},${toSvgY(c.y + ent.radius * Math.sin(a))}`);
                  }
                  return (
                    <polygon
                      key={ent.id} points={pts.join(' ')}
                      fill="rgba(56, 189, 248, 0.08)" stroke={stroke} strokeWidth={2}
                      onClick={toggleSel} className="cursor-pointer"
                    />
                  );
                }
                if (ent.type === 'polyline') {
                  const pts = ent.pointIds.map((pid) => sketch.points[pid]).filter(Boolean).map((p) => `${toSvgX(p.x)},${toSvgY(p.y)}`).join(' ');
                  return ent.closed ? (
                    <polygon key={ent.id} points={pts} fill="rgba(56, 189, 248, 0.08)" stroke={stroke} strokeWidth={2} onClick={toggleSel} />
                  ) : (
                    <polyline key={ent.id} points={pts} fill="none" stroke={stroke} strokeWidth={2} onClick={toggleSel} />
                  );
                }
                if (ent.type === 'arc') {
                  const c = sketch.points[ent.center];
                  if (!c) return null;
                  const r = (ent.radius / (2 * HALF_MM)) * VIEW_SIZE;
                  const a1 = (ent.startAngleDeg * Math.PI) / 180;
                  const a2 = (ent.endAngleDeg * Math.PI) / 180;
                  const x1 = toSvgX(c.x) + r * Math.cos(a1), y1 = toSvgY(c.y) - r * Math.sin(a1);
                  const x2 = toSvgX(c.x) + r * Math.cos(a2), y2 = toSvgY(c.y) - r * Math.sin(a2);
                  return (
                    <path
                      key={ent.id}
                      d={`M ${x1} ${y1} A ${r} ${r} 0 0 0 ${x2} ${y2}`}
                      fill="none" stroke={stroke} strokeWidth={2.5} onClick={toggleSel}
                    />
                  );
                }
                return null;
              })}

              {/* Draft points / Snap highlight */}
              {draftStart && (
                <circle cx={toSvgX(draftStart[0])} cy={toSvgY(draftStart[1])} r={4} fill="#f59e0b" />
              )}
              {snapPreview && (
                <circle
                  cx={toSvgX(snapPreview.x)}
                  cy={toSvgY(snapPreview.y)}
                  r={snapPreview.kind === 'grid' ? 3 : 5}
                  fill="none"
                  stroke={snapPreview.kind === 'grid' ? '#64748b' : '#10b981'}
                  strokeWidth={1.8}
                />
              )}
            </svg>
            <p className="text-[10px] text-slate-500 mt-2">
              {sketch.diagnostics?.message || 'Click two points to place geometry. Green ring indicates endpoint/midpoint/center/intersection snap.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
