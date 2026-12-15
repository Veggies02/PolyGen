export type SketchPlane = 'XY' | 'XZ' | 'YZ';

export type SketchUnit = 'mm' | 'cm' | 'm' | 'in';

export type SketchTool =
  | 'select'
  | 'line'
  | 'rectangle'
  | 'circle'
  | 'arc'
  | 'polygon'
  | 'polyline';

export type GeometricConstraintType =
  | 'coincident'
  | 'horizontal'
  | 'vertical'
  | 'parallel'
  | 'perpendicular'
  | 'tangent'
  | 'equal'
  | 'fixed'
  | 'concentric'
  | 'symmetric'
  | 'midpoint';

export type DimensionalConstraintType =
  | 'line_length'
  | 'horizontal_distance'
  | 'vertical_distance'
  | 'point_distance'
  | 'circle_diameter'
  | 'circle_radius'
  | 'arc_radius'
  | 'angle'
  | 'rect_width'
  | 'rect_height';

export type SketchConstraintType = GeometricConstraintType | DimensionalConstraintType;

export type SolverStatus =
  | 'under_constrained'
  | 'fully_constrained'
  | 'over_constrained'
  | 'inconsistent'
  | 'invalid_reference';

export interface SketchPoint {
  id: string;
  x: number; // in sketch units (default mm)
  y: number;
  fixed?: boolean;
}

export type SketchEntity =
  | {
      id: string;
      type: 'line';
      p1: string;
      p2: string;
      construction?: boolean;
    }
  | {
      id: string;
      type: 'rectangle';
      p1: string; // bottom-left
      p2: string; // bottom-right
      p3: string; // top-right
      p4: string; // top-left
    }
  | {
      id: string;
      type: 'circle';
      center: string;
      radius: number;
    }
  | {
      id: string;
      type: 'arc';
      center: string;
      radius: number;
      startAngleDeg: number;
      endAngleDeg: number;
    }
  | {
      id: string;
      type: 'polygon';
      center: string;
      radius: number;
      sides: number;
      rotationDeg: number;
    }
  | {
      id: string;
      type: 'polyline';
      pointIds: string[];
      closed: boolean;
    };

export interface SketchConstraint {
  id: string;
  type: SketchConstraintType;
  entityIds: string[];
  pointIds: string[];
  value?: number; // dimensional value in sketch units or degrees
  axis?: 'x' | 'y'; // optional symmetry axis
  enabled?: boolean;
}

export interface SketchSnapTarget {
  kind: 'grid' | 'endpoint' | 'midpoint' | 'center' | 'intersection';
  x: number;
  y: number;
  refId?: string;
}

export interface SolverDiagnostics {
  status: SolverStatus;
  iterations: number;
  maxResidual: number;
  degreesOfFreedom: number;
  freeVariables: number;
  equationCount: number;
  conflictingConstraintIds: string[];
  invalidConstraintIds: string[];
  message: string;
}

export interface SketchDocument {
  id: string;
  name: string;
  plane: SketchPlane;
  origin3D: [number, number, number];
  units: SketchUnit;
  gridSpacing: number;
  snapToGrid: boolean;
  points: Record<string, SketchPoint>;
  entities: SketchEntity[];
  constraints: SketchConstraint[];
  visible: boolean;
  editable: boolean;
  solverStatus: SolverStatus;
  dof: number;
  diagnostics?: SolverDiagnostics;
  featureId?: string;
}
