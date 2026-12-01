import { apiFetch } from '../utils/apiClient';
import type {
  AdminOverviewResponse,
  AnnouncementBannerConfig,
  BulkUserAction,
  ClientPolicyState,
  ConversionStatus,
  FeatureFlagsConfig,
  GlobalLimitsConfig,
  SiteControlsConfig,
  TrackedUserView,
  UserAccessMode,
  UserFeatureOverrides,
  UserRoleTier,
} from '../model/governance';

export async function fetchClientPolicy(): Promise<ClientPolicyState | null> {
  const res = await apiFetch('/api/client/policy', { method: 'GET', cache: 'no-store' });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.success && data?.policy ? (data.policy as ClientPolicyState) : null;
}

export interface ClientTelemetryPayload {
  eventId?: string;
  jobId?: string;
  fileName: string;
  fileSize?: number;
  mimeType?: string;
  operation?: string;
  status: ConversionStatus;
  pagesCount?: number;
  wordsCount?: number;
  charsCount?: number;
  extractionMethod?: string;
  durationMs?: number;
  errorMessage?: string;
  blockReason?: string;
  startedAt?: number;
  completedAt?: number;
}

export async function reportClientTelemetry(
  payload: ClientTelemetryPayload
): Promise<{ eventId?: string; policy?: ClientPolicyState } | null> {
  try {
    const res = await apiFetch(
      '/api/client/telemetry',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      { transientRetries: 0 }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.success) return null;
    return { eventId: data.eventId, policy: data.policy };
  } catch {
    return null;
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse | null> {
  const res = await apiFetch('/api/admin/overview', { method: 'GET', cache: 'no-store' });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.success ? (data as AdminOverviewResponse) : null;
}

export async function saveAdminControls(patch: {
  siteEnabled?: boolean;
  siteDisabledMessage?: string;
  conversionsEnabled?: boolean;
  conversionsPausedMessage?: string;
  announcementBanner?: Partial<AnnouncementBannerConfig>;
  featureFlags?: Partial<FeatureFlagsConfig>;
  globalLimits?: Partial<GlobalLimitsConfig>;
  blockedIps?: string[];
}): Promise<{ ok: boolean; siteControls?: SiteControlsConfig; error?: string }> {
  const res = await apiFetch('/api/admin/controls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => null);
  return {
    ok: res.ok && Boolean(data?.success),
    siteControls: data?.siteControls,
    error: data?.error,
  };
}

export async function updateAdminUserControls(
  clientId: string,
  patch: {
    displayName?: string;
    adminNote?: string;
    role?: UserRoleTier;
    accessMode?: UserAccessMode;
    customBlockMessage?: string;
    customDailyPageLimit?: number;
    customDailyConversionLimit?: number;
    customMaxPagesPerFile?: number;
    featureOverrides?: Record<keyof FeatureFlagsConfig, boolean | null> | UserFeatureOverrides;
    blockMatchingIpToo?: boolean;
    resetTodayQuota?: boolean;
  }
): Promise<{ ok: boolean; user?: TrackedUserView; error?: string }> {
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(clientId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => null);
  return {
    ok: res.ok && Boolean(data?.success),
    user: data?.user,
    error: data?.error,
  };
}

export async function bulkUpdateAdminUsers(
  clientIds: string[],
  action: BulkUserAction
): Promise<{ ok: boolean; updatedCount?: number; error?: string }> {
  const res = await apiFetch('/api/admin/users/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientIds, action }),
  });
  const data = await res.json().catch(() => null);
  return {
    ok: res.ok && Boolean(data?.success),
    updatedCount: Number(data?.updatedCount) || 0,
    error: data?.error,
  };
}

export async function deleteAdminUser(
  clientId: string,
  includeLogs = false
): Promise<boolean> {
  const q = includeLogs ? '?includeLogs=1' : '';
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(clientId)}${q}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function clearAdminLogs(clientId?: string): Promise<boolean> {
  const q = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
  const res = await apiFetch(`/api/admin/logs${q}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function clearAdminAuditLogs(): Promise<boolean> {
  const res = await apiFetch('/api/admin/audit-logs', {
    method: 'DELETE',
  });
  return res.ok;
}

export interface HistoricalClientItemSyncPayload {
  id: string;
  fileName: string;
  fileSize?: number;
  totalPages?: number;
  wordsCount?: number;
  charsCount?: number;
  durationMs?: number;
  extractionMethod?: string;
  operation?: string;
  status?: 'completed' | 'failed';
  errorMessage?: string;
  timestamp?: number;
}

export async function syncClientHistoryToServer(
  items: HistoricalClientItemSyncPayload[]
): Promise<{ importedCount: number; skippedCount: number } | null> {
  if (!items || items.length === 0) {
    return { importedCount: 0, skippedCount: 0 };
  }
  try {
    const res = await apiFetch(
      '/api/client/sync-history',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      },
      { transientRetries: 0 }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.success) return null;
    return {
      importedCount: Number(data.importedCount) || 0,
      skippedCount: Number(data.skippedCount) || 0,
    };
  } catch {
    return null;
  }
}

export async function triggerAdminHistorySync(): Promise<
  (AdminOverviewResponse & {
    scannedJobs?: number;
    importedJobs?: number;
    updatedJobs?: number;
    prePublishImported?: number;
    prePublishTagged?: number;
  }) | null
> {
  try {
    const res = await apiFetch('/api/admin/sync-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.success ? data : null;
  } catch {
    return null;
  }
}

export async function triggerPrePublishArchiveSync(): Promise<
  (AdminOverviewResponse & { importedCount?: number; taggedCount?: number }) | null
> {
  try {
    const res = await apiFetch('/api/admin/sync-prepublish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.success ? data : null;
  } catch {
    return null;
  }
}

export async function importAdminHistoricalLogs(
  items: Array<Record<string, unknown>>
): Promise<{
  ok: boolean;
  importedCount?: number;
  skippedCount?: number;
  error?: string;
}> {
  const res = await apiFetch('/api/admin/import-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => null);
  return {
    ok: res.ok && Boolean(data?.success),
    importedCount: Number(data?.importedCount) || 0,
    skippedCount: Number(data?.skippedCount) || 0,
    error: data?.error,
  };
}
