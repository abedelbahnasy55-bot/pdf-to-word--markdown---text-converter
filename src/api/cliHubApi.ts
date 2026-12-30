import { apiFetch } from '../utils/apiClient';

export type CliToolCategory = 'conversion' | 'styling' | 'numbering' | 'compiler' | 'jobs';

export interface CliToolDescriptor {
  name: string;
  category?: CliToolCategory;
  offlineCapable?: boolean;
  description: string;
}

export interface CliToolsInfoResponse {
  status: string;
  serverVersion: string;
  mcpProtocolVersion: string;
  offlineCapable: boolean;
  numberingEngineReady?: boolean;
  stylingEngineReady?: boolean;
  idmlExportReady?: boolean;
  idmlInspectorReady?: boolean;
  batchIdmlExportReady?: boolean;
  autoFixReady?: boolean;
  prePublishAuditReady?: boolean;
  semanticSearchReady?: boolean;
  smartCorrectionReady?: boolean;
  diagramEngineReady?: boolean;
  sharedModulesBundled?: string[];
  libModulesBundled?: string[];
  tools: CliToolDescriptor[];
}

export async function fetchCliToolsInfo(): Promise<CliToolsInfoResponse | null> {
  try {
    const res = await apiFetch('/api/cli/tools-info');
    if (!res.ok) return null;
    return (await res.json()) as CliToolsInfoResponse;
  } catch {
    return null;
  }
}

export async function downloadCliArtifactBlob(endpoint: string): Promise<Blob> {
  const res = await apiFetch(endpoint);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return await res.blob();
}
