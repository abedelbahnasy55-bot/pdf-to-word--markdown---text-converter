import type { BatchFileItem, BatchFilterTab } from '../model/batch';
import { formatEtaArabic, type BatchEtaInfo } from './etaCalculator';

export type BatchSegmentKey = 'done' | 'processing' | 'pending' | 'error';

export interface BatchRingSegment {
  key: BatchSegmentKey;
  label: string;
  count: number;
  bytes: number;
  percentage: number;
  color: string;
  filterTab: BatchFilterTab;
}

export interface BatchBarDatum {
  key: string;
  label: string;
  count: number;
  bytes: number;
  percentage: number;
  color: string;
  filterTab: BatchFilterTab;
}

export interface BatchEtaVisualSummary {
  label: string;
  caption: string;
  speedLabel: string;
  estimatedSecondsRemaining: number;
  source: 'live' | 'estimated' | 'completed' | 'empty';
}

export interface BatchProgressMetrics {
  totalFiles: number;
  doneFiles: number;
  processingFiles: number;
  pendingFiles: number;
  errorFiles: number;
  remainingFiles: number;
  completionPercent: number;
  totalBytes: number;
  processedBytes: number;
  remainingBytes: number;
  totalConvertedPages: number;
  ringSegments: BatchRingSegment[];
  comparisonBars: BatchBarDatum[];
  breakdownBars: BatchBarDatum[];
  etaSummary: BatchEtaVisualSummary;
}

const PALETTE = {
  light: {
    done: '#059669',
    processing: '#2563eb',
    pending: '#94a3b8',
    error: '#dc2626',
    remaining: '#475569',
  },
  dark: {
    done: '#10b981',
    processing: '#3b82f6',
    pending: '#475569',
    error: '#ef4444',
    remaining: '#64748b',
  },
} as const;

function estimateItemHeuristicSeconds(sizeBytes: number): number {
  const safeSize = Math.max(1024, sizeBytes || 1024);
  return Math.max(15, 12 + (safeSize / (500 * 1024)) * 10);
}

/**
 * Pure metrics builder for the BatchQueuePanel Recharts progress ring,
 * converted-vs-remaining bar chart, and completion time visual summary.
 */
export function buildBatchProgressMetrics(
  batchQueue: BatchFileItem[],
  batchEta: BatchEtaInfo | null,
  isBatchRunning: boolean,
  isDark: boolean
): BatchProgressMetrics {
  const colors = isDark ? PALETTE.dark : PALETTE.light;
  const totalFiles = batchQueue.length;

  if (totalFiles === 0) {
    return {
      totalFiles: 0,
      doneFiles: 0,
      processingFiles: 0,
      pendingFiles: 0,
      errorFiles: 0,
      remainingFiles: 0,
      completionPercent: 0,
      totalBytes: 0,
      processedBytes: 0,
      remainingBytes: 0,
      totalConvertedPages: 0,
      ringSegments: [],
      comparisonBars: [],
      breakdownBars: [],
      etaSummary: {
        label: '—',
        caption: 'لا توجد ملفات في الطابور',
        speedLabel: '—',
        estimatedSecondsRemaining: 0,
        source: 'empty',
      },
    };
  }

  let doneFiles = 0;
  let processingFiles = 0;
  let pendingFiles = 0;
  let errorFiles = 0;

  let doneBytes = 0;
  let processingBytes = 0;
  let pendingBytes = 0;
  let errorBytes = 0;
  let totalBytes = 0;
  let processedBytesCalc = 0;
  let totalConvertedPages = 0;

  let completedDurationMsSum = 0;
  let completedDurationBytesSum = 0;
  let completedDurationCount = 0;
  let heuristicRemainingSec = 0;
  let weightedFileProgress = 0;

  for (const item of batchQueue) {
    const itemSize = Math.max(0, item.size || 0);
    const safeCalcSize = Math.max(1024, itemSize);
    totalBytes += itemSize;

    if (item.status === 'done') {
      doneFiles++;
      doneBytes += itemSize;
      processedBytesCalc += itemSize;
      weightedFileProgress += 1;

      const pages = item.result?.totalPages ?? item.result?.pageCountEstimate ?? 0;
      if (pages > 0) {
        totalConvertedPages += pages;
      }

      if (item.result?.conversionDurationMs && item.result.conversionDurationMs > 0) {
        completedDurationMsSum += item.result.conversionDurationMs;
        completedDurationBytesSum += safeCalcSize;
        completedDurationCount++;
      }
    } else if (item.status === 'processing') {
      processingFiles++;
      processingBytes += itemSize;
      const pct = Math.max(0, Math.min(100, item.progress ?? 10));
      const ratio = pct / 100;
      processedBytesCalc += itemSize * ratio;
      weightedFileProgress += ratio;
      heuristicRemainingSec += estimateItemHeuristicSeconds(itemSize) * Math.max(0.05, 1 - ratio);
    } else if (item.status === 'pending') {
      pendingFiles++;
      pendingBytes += itemSize;
      heuristicRemainingSec += estimateItemHeuristicSeconds(itemSize);
    } else {
      errorFiles++;
      errorBytes += itemSize;
      heuristicRemainingSec += estimateItemHeuristicSeconds(itemSize);
    }
  }

  const remainingFiles = pendingFiles + processingFiles + errorFiles;
  const remainingBytesRaw = Math.max(0, totalBytes - processedBytesCalc);

  const processedBytes =
    isBatchRunning && batchEta ? Math.min(totalBytes || batchEta.totalBytes, batchEta.processedBytes) : processedBytesCalc;
  const remainingBytes =
    isBatchRunning && batchEta ? batchEta.remainingBytes : remainingBytesRaw;

  let completionPercent: number;
  if (doneFiles === totalFiles) {
    completionPercent = 100;
  } else if (isBatchRunning && batchEta) {
    completionPercent = Math.min(99, Math.max(0, Math.round(batchEta.overallPercentage)));
  } else {
    completionPercent = Math.min(99, Math.max(0, Math.round((weightedFileProgress / totalFiles) * 100)));
  }

  const toPct = (count: number) => Math.round((count / totalFiles) * 100);

  const allSegments: BatchRingSegment[] = [
    {
      key: 'done',
      label: 'تم تحويلها',
      count: doneFiles,
      bytes: doneBytes,
      percentage: toPct(doneFiles),
      color: colors.done,
      filterTab: 'done',
    },
    {
      key: 'processing',
      label: 'قيد التحويل',
      count: processingFiles,
      bytes: processingBytes,
      percentage: toPct(processingFiles),
      color: colors.processing,
      filterTab: 'pending',
    },
    {
      key: 'pending',
      label: 'في الانتظار',
      count: pendingFiles,
      bytes: pendingBytes,
      percentage: toPct(pendingFiles),
      color: colors.pending,
      filterTab: 'pending',
    },
    {
      key: 'error',
      label: 'متعثرة',
      count: errorFiles,
      bytes: errorBytes,
      percentage: toPct(errorFiles),
      color: colors.error,
      filterTab: 'error',
    },
  ];

  const ringSegments = allSegments.filter((seg) => seg.count > 0);

  const comparisonBars: BatchBarDatum[] = [
    {
      key: 'converted',
      label: 'المحوّلة',
      count: doneFiles,
      bytes: doneBytes,
      percentage: toPct(doneFiles),
      color: colors.done,
      filterTab: 'done',
    },
    {
      key: 'remaining',
      label: 'المتبقية',
      count: remainingFiles,
      bytes: processingBytes + pendingBytes + errorBytes,
      percentage: toPct(remainingFiles),
      color: processingFiles > 0 ? colors.processing : errorFiles > 0 && pendingFiles === 0 ? colors.error : colors.remaining,
      filterTab: pendingFiles + processingFiles > 0 ? 'pending' : errorFiles > 0 ? 'error' : 'all',
    },
  ];

  const breakdownBars: BatchBarDatum[] = allSegments.map((seg) => ({
    key: seg.key,
    label: seg.label,
    count: seg.count,
    bytes: seg.bytes,
    percentage: seg.percentage,
    color: seg.color,
    filterTab: seg.filterTab,
  }));

  let etaSummary: BatchEtaVisualSummary;
  if (remainingFiles === 0) {
    etaSummary = {
      label: 'اكتملت المعالجة',
      caption: 'تم تحويل جميع الملفات في الطابور بنجاح',
      speedLabel: 'مكتمل 100%',
      estimatedSecondsRemaining: 0,
      source: 'completed',
    };
  } else if (isBatchRunning && batchEta) {
    etaSummary = {
      label: batchEta.formattedEta,
      caption: `تقدير حي لـ ${batchEta.remainingFiles} ملفات متبقية`,
      speedLabel: batchEta.speedFormatted,
      estimatedSecondsRemaining: batchEta.estimatedSecondsRemaining,
      source: 'live',
    };
  } else {
    let estSeconds = Math.max(5, Math.round(heuristicRemainingSec));
    let speedLabel = 'تقدير أولي';

    if (completedDurationCount > 0 && completedDurationMsSum > 0) {
      const avgSecPerFile = completedDurationMsSum / 1000 / completedDurationCount;
      const bytesPerSec = completedDurationBytesSum / (completedDurationMsSum / 1000);
      const empiricalByCount = avgSecPerFile * remainingFiles;
      const empiricalBySize = remainingBytesRaw > 0 && bytesPerSec > 0
        ? remainingBytesRaw / bytesPerSec
        : empiricalByCount;

      estSeconds = Math.max(5, Math.round(empiricalByCount * 0.5 + empiricalBySize * 0.5));
      speedLabel =
        bytesPerSec >= 1024 * 1024
          ? `${(bytesPerSec / (1024 * 1024)).toFixed(1)} م.ب/ث`
          : `${Math.max(1, Math.round(bytesPerSec / 1024))} ك.ب/ث`;
    }

    etaSummary = {
      label: formatEtaArabic(estSeconds),
      caption:
        pendingFiles === 0 && errorFiles > 0
          ? `تقدير عند إعادة محاولة ${errorFiles} ملفات متعثرة`
          : `تقدير تقريبي عند استئناف ${remainingFiles} ملفات متبقية`,
      speedLabel,
      estimatedSecondsRemaining: estSeconds,
      source: 'estimated',
    };
  }

  return {
    totalFiles,
    doneFiles,
    processingFiles,
    pendingFiles,
    errorFiles,
    remainingFiles,
    completionPercent,
    totalBytes,
    processedBytes,
    remainingBytes,
    totalConvertedPages,
    ringSegments,
    comparisonBars,
    breakdownBars,
    etaSummary,
  };
}
