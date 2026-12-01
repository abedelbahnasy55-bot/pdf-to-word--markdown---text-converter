import type { HistoricalClientItemSyncPayload } from '../api/governanceApi';
import { syncClientHistoryToServer } from '../api/governanceApi';
import type { SavedConversion } from '../types';
import { getBatchSession, getHistory, type PersistedBatchItem } from './historyStorage';

const SYNCED_HIST_IDS_KEY = 'studio_synced_hist_ids_v1';

export function getSyncedHistoryIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SYNCED_HIST_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set<string>(parsed.map(String)) : new Set<string>();
  } catch {
    return new Set<string>();
  }
}

export function markSyncedHistoryIds(ids: string[]): void {
  if (!ids || ids.length === 0) return;
  try {
    const current = getSyncedHistoryIds();
    for (const id of ids) {
      if (id) current.add(id);
    }
    const trimmed = Array.from(current).slice(-600);
    localStorage.setItem(SYNCED_HIST_IDS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function countWordsAndChars(text?: string): { wordsCount: number; charsCount: number } {
  const safe = (text || '').trim();
  if (!safe) return { wordsCount: 0, charsCount: 0 };
  return {
    wordsCount: safe.split(/\s+/).length,
    charsCount: safe.length,
  };
}

export function collectHistoricalSyncPayloads(
  savedItems: SavedConversion[],
  persistedBatch: PersistedBatchItem[] | null,
  opts?: { forceAll?: boolean }
): HistoricalClientItemSyncPayload[] {
  const forceAll = Boolean(opts?.forceAll);
  const alreadySynced = forceAll ? new Set<string>() : getSyncedHistoryIds();
  const payloads: HistoricalClientItemSyncPayload[] = [];
  const seenKeys = new Set<string>();

  for (const item of savedItems) {
    if (!item || !item.id || !item.fileName) continue;
    const syncId = `saved_${item.id}`;
    if (alreadySynced.has(syncId)) continue;

    const text = item.result?.plainText || item.result?.markdown || '';
    const { wordsCount, charsCount } = countWordsAndChars(text);
    const dedupeKey = `${item.fileName.trim()}__${Math.round((item.timestamp || 0) / 60000)}`;
    seenKeys.add(dedupeKey);

    payloads.push({
      id: syncId,
      fileName: item.fileName,
      fileSize: item.fileSize || item.result?.fileSize || 0,
      totalPages: item.totalPages || item.result?.totalPages || item.result?.pageCountEstimate || 1,
      wordsCount,
      charsCount,
      durationMs: item.result?.conversionDurationMs || 0,
      extractionMethod: 'client_historical',
      operation: 'historical-browser-import',
      status: 'completed',
      timestamp: item.timestamp || Date.now(),
    });
  }

  if (Array.isArray(persistedBatch)) {
    for (const bItem of persistedBatch) {
      if (!bItem || !bItem.id || !bItem.name) continue;
      if (bItem.status !== 'done' && bItem.status !== 'error') continue;

      const syncId = `batch_${bItem.id}`;
      if (alreadySynced.has(syncId)) continue;

      const ts = bItem.lastUpdatedAt || Date.now();
      const dedupeKey = `${bItem.name.trim()}__${Math.round(ts / 60000)}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const text = bItem.result?.plainText || bItem.result?.markdown || '';
      const { wordsCount, charsCount } = countWordsAndChars(text);

      payloads.push({
        id: syncId,
        fileName: bItem.name,
        fileSize: bItem.size || bItem.result?.fileSize || 0,
        totalPages:
          bItem.result?.totalPages || bItem.result?.pageCountEstimate || 1,
        wordsCount,
        charsCount,
        durationMs: bItem.result?.conversionDurationMs || 0,
        extractionMethod: 'client_batch_session',
        operation: 'historical-batch-import',
        status: bItem.status === 'error' ? 'failed' : 'completed',
        errorMessage: bItem.error,
        timestamp: ts,
      });
    }
  }

  return payloads.slice(0, 300);
}

export async function syncBrowserHistoryNow(forceAll = false): Promise<{
  sentCount: number;
  importedCount: number;
  skippedCount: number;
}> {
  const [savedItems, persistedBatch] = await Promise.all([
    getHistory().catch(() => [] as SavedConversion[]),
    getBatchSession().catch(() => null),
  ]);

  const payloads = collectHistoricalSyncPayloads(savedItems, persistedBatch, {
    forceAll,
  });

  if (payloads.length === 0) {
    return { sentCount: 0, importedCount: 0, skippedCount: 0 };
  }

  const res = await syncClientHistoryToServer(payloads);
  if (!res) {
    return { sentCount: payloads.length, importedCount: 0, skippedCount: 0 };
  }

  markSyncedHistoryIds(payloads.map((p) => p.id));
  return {
    sentCount: payloads.length,
    importedCount: res.importedCount,
    skippedCount: res.skippedCount,
  };
}
