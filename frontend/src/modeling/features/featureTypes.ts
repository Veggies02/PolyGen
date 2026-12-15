export type CadFeatureType = 'sketch' | 'extrude' | 'revolve' | 'sweep' | 'boolean';

export type FeatureEvalStatus = 'valid' | 'dirty' | 'suppressed' | 'broken_ref' | 'error';

export interface FeatureRecord {
  id: string;
  name: string;
  type: CadFeatureType;
  sketchId?: string | null;
  params: Record<string, any>;
  dependencies: string[];
  status: FeatureEvalStatus;
  errorMessage?: string | null;
  resultNodeId?: string | null;
  visible: boolean;
  suppressed: boolean;
}
