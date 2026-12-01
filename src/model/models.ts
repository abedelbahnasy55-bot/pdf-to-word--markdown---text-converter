export type ModelHealthStatus =
  | 'verified_free'
  | 'candidate'
  | 'cooldown'
  | 'daily_exhausted'
  | 'paid_required'
  | 'unavailable';

export type ModelQualityTier = 'flagship' | 'standard' | 'lite';

export interface ManagedModelView {
  id: string;
  displayName: string;
  tier?: ModelQualityTier;
  status: ModelHealthStatus;
  cooldownRemainingSec: number;
  avgLatencyMs?: number | null;
  diagnosticNote?: string | null;
  successCount: number;
  errorCount: number;
  lastError: string | null;
}

export interface ModelPoolStatusResponse {
  success: boolean;
  models: ManagedModelView[];
  verifiedCount?: number;
  activeCount: number;
  lastRefreshedAt?: number | null;
}

export interface ApiHealthResponse {
  status?: string;
  mcpVersion?: string;
  numberingEngineReady?: boolean;
  models?: string[];
}
