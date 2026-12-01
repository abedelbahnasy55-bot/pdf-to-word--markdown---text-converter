/**
 * ETA & Remaining Time Calculator for Document Processing & Batch Queues
 * Accurately estimates time remaining based on remaining files count, file sizes in bytes,
 * elapsed processing duration, and adaptive throughput.
 */

export interface BatchEtaInfo {
  totalFiles: number;
  completedFiles: number;
  remainingFiles: number;
  totalBytes: number;
  processedBytes: number;
  remainingBytes: number;
  overallPercentage: number;
  estimatedSecondsRemaining: number;
  formattedEta: string;
  speedFormatted: string;
  estimatedTotalSeconds: number;
}

/**
 * Formats a duration in seconds into natural, friendly Arabic phrasing
 */
export function formatEtaArabic(totalSeconds: number): string {
  if (totalSeconds <= 0) return 'لحظات قليلة...';
  if (totalSeconds < 6) return 'أقل من 5 ثوانٍ';
  if (totalSeconds < 60) return `حوالي ${Math.round(totalSeconds)} ثانية`;

  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = Math.round(totalSeconds % 60);

  if (minutes === 1) {
    return remainingSeconds > 0
      ? `حوالي دقيقة و ${remainingSeconds} ثانية`
      : 'حوالي دقيقة واحدة';
  }

  if (minutes === 2) {
    return remainingSeconds > 0
      ? `حوالي دقيقتين و ${remainingSeconds} ثانية`
      : 'حوالي دقيقتين';
  }

  if (minutes >= 3 && minutes <= 10) {
    return remainingSeconds > 0
      ? `حوالي ${minutes} دقائق و ${remainingSeconds} ثانية`
      : `حوالي ${minutes} دقائق`;
  }

  if (minutes > 10 && minutes < 60) {
    return remainingSeconds > 0
      ? `حوالي ${minutes} دقيقة و ${remainingSeconds} ثانية`
      : `حوالي ${minutes} دقيقة`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `حوالي ${hours} ساعة و ${remainingMinutes} دقيقة`;
}

/**
 * Calculates estimated remaining time for a batch queue based on:
 * - Number of remaining files
 * - Remaining byte volume (files sizes)
 * - Actual elapsed processing time and throughput
 */
export function calculateBatchQueueEta(
  items: Array<{ size: number; status: string; progress?: number }>,
  elapsedSeconds: number
): BatchEtaInfo {
  const totalFiles = items.length;
  if (totalFiles === 0) {
    return {
      totalFiles: 0,
      completedFiles: 0,
      remainingFiles: 0,
      totalBytes: 0,
      processedBytes: 0,
      remainingBytes: 0,
      overallPercentage: 0,
      estimatedSecondsRemaining: 0,
      formattedEta: '0 ثانية',
      speedFormatted: '0 ك.ب/ث',
      estimatedTotalSeconds: 0,
    };
  }

  let totalBytes = 0;
  let processedBytes = 0;
  let completedFiles = 0;
  let remainingFiles = 0;

  for (const item of items) {
    const itemSize = Math.max(1024, item.size || 1024);
    totalBytes += itemSize;

    if (item.status === 'done') {
      completedFiles++;
      processedBytes += itemSize;
    } else if (item.status === 'processing') {
      remainingFiles++;
      const currentProgressRatio = Math.max(0, Math.min(100, item.progress || 10)) / 100;
      processedBytes += itemSize * currentProgressRatio;
    } else {
      // pending or error
      if (item.status === 'pending') {
        remainingFiles++;
      }
    }
  }

  const remainingBytes = Math.max(0, totalBytes - processedBytes);
  const overallPercentage = Math.min(
    100,
    Math.max(0, Math.round((processedBytes / Math.max(1, totalBytes)) * 100))
  );

  // If all done
  if (remainingFiles === 0 || overallPercentage >= 100) {
    return {
      totalFiles,
      completedFiles,
      remainingFiles: 0,
      totalBytes,
      processedBytes: totalBytes,
      remainingBytes: 0,
      overallPercentage: 100,
      estimatedSecondsRemaining: 0,
      formattedEta: 'اكتملت المعالجة بالكامل',
      speedFormatted: 'مكتمل',
      estimatedTotalSeconds: elapsedSeconds,
    };
  }

  // Calculate Throughput & ETA
  // Base OCR heuristic: ~7 seconds per file + ~4 seconds per 500KB of document data
  const baseFileHeuristicSec = remainingFiles * 7;
  const baseSizeHeuristicSec = (remainingBytes / (500 * 1024)) * 4;
  const heuristicEtaSeconds = Math.max(5, baseFileHeuristicSec + baseSizeHeuristicSec);

  let effectiveSecondsRemaining: number;
  let currentBytesPerSec = 0;

  if (elapsedSeconds >= 3 && processedBytes > 1024) {
    currentBytesPerSec = processedBytes / elapsedSeconds;
    // Calculate based on observed speed
    const empiricalEtaSeconds = remainingBytes / Math.max(5000, currentBytesPerSec);
    // Blend empirical with heuristic to avoid wild spikes early on
    const weight = Math.min(0.85, (elapsedSeconds / 15) * 0.7);
    effectiveSecondsRemaining = Math.max(
      4,
      Math.round(heuristicEtaSeconds * (1 - weight) + empiricalEtaSeconds * weight)
    );
  } else {
    effectiveSecondsRemaining = Math.round(heuristicEtaSeconds);
    currentBytesPerSec = totalBytes / Math.max(10, heuristicEtaSeconds);
  }

  // Format speed (e.g. 150 KB/s or 1.2 MB/s)
  let speedFormatted = '';
  if (currentBytesPerSec >= 1024 * 1024) {
    speedFormatted = `${(currentBytesPerSec / (1024 * 1024)).toFixed(1)} م.ب/ث`;
  } else {
    speedFormatted = `${Math.round(currentBytesPerSec / 1024)} ك.ب/ث`;
  }

  return {
    totalFiles,
    completedFiles,
    remainingFiles,
    totalBytes,
    processedBytes,
    remainingBytes,
    overallPercentage,
    estimatedSecondsRemaining: effectiveSecondsRemaining,
    formattedEta: formatEtaArabic(effectiveSecondsRemaining),
    speedFormatted,
    estimatedTotalSeconds: elapsedSeconds + effectiveSecondsRemaining,
  };
}

/**
 * Calculates estimated remaining time for a single active document conversion
 */
export function calculateSingleFileEta(
  percentage: number,
  elapsedSeconds: number,
  fileSize?: number
): { remainingSeconds: number; formattedEta: string } {
  const safePercentage = Math.max(1, Math.min(99, percentage || 5));
  if (safePercentage >= 98) {
    return { remainingSeconds: 2, formattedEta: 'ثوانٍ معدودة...' };
  }

  let remainingSec: number;
  if (elapsedSeconds >= 2) {
    const totalEstSec = (elapsedSeconds / (safePercentage / 100));
    remainingSec = Math.max(3, Math.round(totalEstSec - elapsedSeconds));
  } else {
    // Default baseline estimation based on document size
    const sizeInMb = (fileSize || 500000) / (1024 * 1024);
    const baseline = Math.max(8, Math.min(60, 10 + sizeInMb * 8));
    remainingSec = Math.max(3, Math.round(baseline * (1 - safePercentage / 100)));
  }

  return {
    remainingSeconds: remainingSec,
    formattedEta: formatEtaArabic(remainingSec),
  };
}

export interface StableBatchEtaState {
  lastEtaSeconds: number | null;
  lastPercentage: number;
  lastTotalFiles: number;
  lastTotalBytes: number;
  lastElapsedSeconds: number;
}

export function createInitialStableEtaState(): StableBatchEtaState {
  return {
    lastEtaSeconds: null,
    lastPercentage: 0,
    lastTotalFiles: 0,
    lastTotalBytes: 0,
    lastElapsedSeconds: 0,
  };
}

/**
 * Computes a stable, smoothed, and monotonic ETA for active batch queues.
 * Prevents the raw throughput formula from spiking upward when an active file's
 * progress pauses while waiting on an in-flight AI OCR chunk.
 */
export function calculateStableBatchEta(
  items: Array<{ size: number; status: string; progress?: number }>,
  elapsedSeconds: number,
  prevState?: StableBatchEtaState | null
): { eta: BatchEtaInfo; nextState: StableBatchEtaState } {
  const totalFiles = items.length;
  if (totalFiles === 0) {
    return {
      eta: calculateBatchQueueEta(items, elapsedSeconds),
      nextState: createInitialStableEtaState(),
    };
  }

  let totalBytes = 0;
  let processedBytes = 0;
  let completedFiles = 0;
  let remainingFiles = 0;
  let maxActiveProgress = 0;
  let baselineTotalSeconds = 0;
  let baselineRemainingSeconds = 0;

  for (const item of items) {
    const itemSize = Math.max(1024, item.size || 1024);
    totalBytes += itemSize;
    // Realistic OCR baseline: ~12s base overhead + ~10s per 500KB of document
    const itemEstSec = Math.max(15, 12 + (itemSize / (500 * 1024)) * 10);
    baselineTotalSeconds += itemEstSec;

    if (item.status === 'done') {
      completedFiles++;
      processedBytes += itemSize;
    } else if (item.status === 'processing') {
      remainingFiles++;
      const pct = Math.max(0, Math.min(100, item.progress ?? 5));
      maxActiveProgress = Math.max(maxActiveProgress, pct);
      const ratio = pct / 100;
      processedBytes += itemSize * ratio;
      baselineRemainingSeconds += itemEstSec * Math.max(0.05, 1 - ratio);
    } else if (item.status === 'pending') {
      remainingFiles++;
      baselineRemainingSeconds += itemEstSec;
    }
  }

  const remainingBytes = Math.max(0, totalBytes - processedBytes);
  const rawPercentage = Math.min(
    100,
    Math.max(0, Math.round((processedBytes / Math.max(1, totalBytes)) * 100))
  );

  if (remainingFiles === 0 || rawPercentage >= 100) {
    const doneEta: BatchEtaInfo = {
      totalFiles,
      completedFiles,
      remainingFiles: 0,
      totalBytes,
      processedBytes: totalBytes,
      remainingBytes: 0,
      overallPercentage: 100,
      estimatedSecondsRemaining: 0,
      formattedEta: 'اكتملت المعالجة بالكامل',
      speedFormatted: 'مكتمل',
      estimatedTotalSeconds: elapsedSeconds,
    };
    return {
      eta: doneEta,
      nextState: {
        lastEtaSeconds: 0,
        lastPercentage: 100,
        lastTotalFiles: totalFiles,
        lastTotalBytes: totalBytes,
        lastElapsedSeconds: elapsedSeconds,
      },
    };
  }

  const queueExpanded =
    !prevState ||
    totalFiles > prevState.lastTotalFiles ||
    totalBytes > prevState.lastTotalBytes;

  const overallPercentage = queueExpanded
    ? rawPercentage
    : Math.max(prevState.lastPercentage, rawPercentage);

  // Only blend empirical throughput once meaningful work is actually completed
  // (at least 1 finished file OR active progress has advanced beyond initial overhead).
  const hasMeaningfulProgress =
    elapsedSeconds >= 5 &&
    (completedFiles >= 1 || maxActiveProgress >= 25) &&
    processedBytes > 1024;

  let targetRemaining = Math.max(4, Math.round(baselineRemainingSeconds));
  let displayBytesPerSec = totalBytes / Math.max(15, baselineTotalSeconds);

  if (hasMeaningfulProgress) {
    const observedBytesPerSec = processedBytes / Math.max(1, elapsedSeconds);
    // Floor observed speed to avoid absurd spikes on slow single chunks
    const safeObservedSpeed = Math.max(displayBytesPerSec * 0.4, observedBytesPerSec);
    const empiricalEta = remainingBytes / Math.max(5000, safeObservedSpeed);
    const blendWeight = completedFiles >= 1
      ? Math.min(0.65, 0.25 + completedFiles * 0.1)
      : Math.min(0.35, (maxActiveProgress - 20) / 100);
    targetRemaining = Math.max(
      4,
      Math.round(baselineRemainingSeconds * (1 - blendWeight) + empiricalEta * blendWeight)
    );
    displayBytesPerSec = safeObservedSpeed;
  }

  let effectiveSecondsRemaining: number;
  if (!prevState || prevState.lastEtaSeconds === null) {
    effectiveSecondsRemaining = targetRemaining;
  } else if (queueExpanded) {
    const addedBytes = Math.max(0, totalBytes - prevState.lastTotalBytes);
    const addedFiles = Math.max(0, totalFiles - prevState.lastTotalFiles);
    const addedEst = Math.round(addedFiles * 12 + (addedBytes / (500 * 1024)) * 10);
    effectiveSecondsRemaining = Math.max(4, prevState.lastEtaSeconds + addedEst);
  } else {
    const deltaElapsed = Math.max(0, elapsedSeconds - prevState.lastElapsedSeconds);
    // Smooth natural countdown by elapsed seconds
    const decremented = Math.max(4, prevState.lastEtaSeconds - deltaElapsed);

    if (targetRemaining < decremented) {
      // Gently pull down toward faster observed progress (max 25% of gap per tick)
      const stepDown = Math.max(deltaElapsed, Math.round((decremented - targetRemaining) * 0.25));
      effectiveSecondsRemaining = Math.max(4, prevState.lastEtaSeconds - stepDown);
    } else {
      // Strict anti-spike: never jump upward while waiting on an in-flight chunk
      effectiveSecondsRemaining = decremented;
    }
  }

  let speedFormatted = '';
  if (displayBytesPerSec >= 1024 * 1024) {
    speedFormatted = `${(displayBytesPerSec / (1024 * 1024)).toFixed(1)} م.ب/ث`;
  } else {
    speedFormatted = `${Math.max(1, Math.round(displayBytesPerSec / 1024))} ك.ب/ث`;
  }

  const formattedEta =
    effectiveSecondsRemaining <= 5
      ? 'ثوانٍ معدودة...'
      : formatEtaArabic(effectiveSecondsRemaining);

  return {
    eta: {
      totalFiles,
      completedFiles,
      remainingFiles,
      totalBytes,
      processedBytes,
      remainingBytes,
      overallPercentage,
      estimatedSecondsRemaining: effectiveSecondsRemaining,
      formattedEta,
      speedFormatted,
      estimatedTotalSeconds: elapsedSeconds + effectiveSecondsRemaining,
    },
    nextState: {
      lastEtaSeconds: effectiveSecondsRemaining,
      lastPercentage: overallPercentage,
      lastTotalFiles: totalFiles,
      lastTotalBytes: totalBytes,
      lastElapsedSeconds: elapsedSeconds,
    },
  };
}

export interface FileConversionEstimate {
  estimatedSeconds: number;
  minSeconds: number;
  maxSeconds: number;
  formattedEstimate: string;
  formattedRange: string;
  estimatedPages: number;
  modeHintArabic: string;
}

export interface PrecisionFileEta {
  remainingSeconds: number;
  estimatedTotalSeconds: number;
  formattedEta: string;
  estimatedFinishClock: string;
  paceLabel: string;
  confidenceLabel: string;
  isHighConfidence: boolean;
}

export interface PrecisionFileEtaState {
  lastEtaSeconds: number | null;
  lastPercentage: number;
  lastElapsedSeconds: number;
  lastTotalPages: number;
}

export function createInitialPrecisionFileEtaState(): PrecisionFileEtaState {
  return {
    lastEtaSeconds: null,
    lastPercentage: 0,
    lastElapsedSeconds: 0,
    lastTotalPages: 0,
  };
}

/**
 * Formats an estimated completion clock time in clear Arabic locale (e.g., "04:22 م").
 */
export function formatFinishClockArabic(remainingSeconds: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 2) {
    return 'الآن';
  }
  const target = new Date(nowMs + Math.round(remainingSeconds) * 1000);
  try {
    return target.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    const h = String(target.getHours()).padStart(2, '0');
    const m = String(target.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}

/**
 * Compact Arabic duration formatter for completed file badges (e.g., "14 ث", "2 د 18 ث").
 */
export function formatDurationCompactArabic(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '1 ث';
  const rounded = Math.max(1, Math.round(totalSeconds));
  if (rounded < 60) return `${rounded} ث`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins} د ${secs} ث` : `${mins} د`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} س ${remMins} د` : `${hrs} س`;
}

/**
 * Fast, non-blocking client-side PDF page count inspector.
 * Reads head + tail slices (never loads huge multi-100MB PDFs fully into RAM)
 * to extract the PDF page tree /Count or /Type /Page count before conversion starts.
 */
export async function quickEstimatePdfPages(file: File): Promise<number | null> {
  try {
    const lower = (file.name || '').toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf || !file.size || typeof file.slice !== 'function') return null;

    const maxDirectRead = 1.5 * 1024 * 1024;
    let textChunk = '';
    if (file.size <= maxDirectRead) {
      const buf = await file.arrayBuffer();
      textChunk = new TextDecoder('latin1').decode(buf);
    } else {
      const sliceBytes = 512 * 1024;
      const [headBuf, tailBuf] = await Promise.all([
        file.slice(0, sliceBytes).arrayBuffer(),
        file.slice(Math.max(0, file.size - sliceBytes), file.size).arrayBuffer(),
      ]);
      const decoder = new TextDecoder('latin1');
      textChunk = `${decoder.decode(headBuf)}\n${decoder.decode(tailBuf)}`;
    }

    // Look for PDF Pages tree root /Type /Pages ... /Count N
    const countMatches: number[] = [];
    const pagesTreeRe = /\/Type\s*\/Pages\b[\s\S]{0,240}?\/Count\s+(\d{1,5})/g;
    let m: RegExpExecArray | null;
    while ((m = pagesTreeRe.exec(textChunk)) !== null) {
      const val = parseInt(m[1], 10);
      if (Number.isFinite(val) && val > 0 && val <= 10000) {
        countMatches.push(val);
      }
    }
    const reverseTreeRe = /\/Count\s+(\d{1,5})[\s\S]{0,160}?\/Type\s*\/Pages\b/g;
    while ((m = reverseTreeRe.exec(textChunk)) !== null) {
      const val = parseInt(m[1], 10);
      if (Number.isFinite(val) && val > 0 && val <= 10000) {
        countMatches.push(val);
      }
    }

    if (countMatches.length > 0) {
      return Math.max(...countMatches);
    }

    // Fallback for small PDFs where full buffer was read: count /Type /Page objects
    if (file.size <= maxDirectRead) {
      const pageObjs = textChunk.match(/\/Type\s*\/Page\b(?!s)/g);
      if (pageObjs && pageObjs.length > 0) {
        return pageObjs.length;
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Predicts conversion duration for an individual file before or while queued,
 * calibrating for file type (DOCX vs Image vs PDF), page count, page range,
 * and digital-vs-scanned density.
 */
export function estimateFileConversionProfile(input: {
  name: string;
  size: number;
  type?: string;
  pageCount?: number | null;
  digitalPages?: number;
  ocrPages?: number;
  pageRange?: { enabled?: boolean; startPage: number; endPage: number };
}): FileConversionEstimate {
  const lower = (input.name || '').toLowerCase();
  const sizeBytes = Math.max(1024, input.size || 1024);

  const isWord =
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    (input.type || '').includes('word') ||
    (input.type || '').includes('officedocument');

  if (isWord) {
    const estSec = Math.max(2, Math.min(10, Math.round(2 + sizeBytes / (2 * 1024 * 1024))));
    return {
      estimatedSeconds: estSec,
      minSeconds: 2,
      maxSeconds: Math.max(4, estSec + 2),
      formattedEstimate: formatEtaArabic(estSec),
      formattedRange: `${formatDurationCompactArabic(2)} – ${formatDurationCompactArabic(Math.max(4, estSec + 2))}`,
      estimatedPages: Math.max(1, input.pageCount || Math.round(sizeBytes / (40 * 1024))),
      modeHintArabic: 'قراءة مستند وورد مباشرة',
    };
  }

  const isImage =
    (input.type || '').startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|tiff?|gif)$/i.test(lower);

  if (isImage) {
    const sizeMb = sizeBytes / (1024 * 1024);
    const estSec = Math.max(7, Math.min(18, Math.round(7 + sizeMb * 2.2)));
    return {
      estimatedSeconds: estSec,
      minSeconds: Math.max(5, estSec - 2),
      maxSeconds: estSec + 4,
      formattedEstimate: formatEtaArabic(estSec),
      formattedRange: `${formatDurationCompactArabic(Math.max(5, estSec - 2))} – ${formatDurationCompactArabic(estSec + 4)}`,
      estimatedPages: 1,
      modeHintArabic: 'تنقية صورة وتفريغ بصري',
    };
  }

  // PDF estimation
  let effectivePages =
    input.pageCount && input.pageCount > 0
      ? input.pageCount
      : Math.max(1, Math.round(sizeBytes / (140 * 1024)));

  if (input.pageRange && input.pageRange.enabled !== false) {
    const start = Math.max(1, input.pageRange.startPage);
    const end = Math.max(start, input.pageRange.endPage);
    const rangeCount = end - start + 1;
    effectivePages = input.pageCount && input.pageCount > 0
      ? Math.min(effectivePages, rangeCount)
      : rangeCount;
  }

  // Exact digital/OCR split already known (from triage or server job)
  if (
    typeof input.digitalPages === 'number' &&
    typeof input.ocrPages === 'number' &&
    input.digitalPages + input.ocrPages > 0
  ) {
    const digitalSec = input.digitalPages * 0.14;
    const batchSize = input.ocrPages > 24 ? 4 : 3;
    const ocrBatches = Math.ceil(input.ocrPages / batchSize);
    const ocrSec = ocrBatches * 7.8;
    const estSec = Math.max(3, Math.round(2 + digitalSec + ocrSec));
    const minSec = Math.max(2, Math.round(estSec * 0.8));
    const maxSec = Math.max(minSec + 3, Math.round(estSec * 1.25));
    const modeHintArabic =
      input.ocrPages === 0
        ? 'نص رقمي فوري (أسرع وضع)'
        : input.digitalPages === 0
          ? 'ملف مصوّر (تفريغ بصري دقيق)'
          : `هجين (${input.digitalPages} رقمية + ${input.ocrPages} مصوّرة)`;

    return {
      estimatedSeconds: estSec,
      minSeconds: minSec,
      maxSeconds: maxSec,
      formattedEstimate: formatEtaArabic(estSec),
      formattedRange: `${formatDurationCompactArabic(minSec)} – ${formatDurationCompactArabic(maxSec)}`,
      estimatedPages: input.digitalPages + input.ocrPages,
      modeHintArabic,
    };
  }

  // Pre-triage PDF: infer likelihood of digital vs scanned from bytes per page
  const bytesPerPage = sizeBytes / Math.max(1, effectivePages);
  const digitalFastSec = Math.max(3, Math.round(2.5 + effectivePages * 0.16));
  const batchSize = effectivePages > 24 ? 4 : 3;
  const scannedOcrSec = Math.max(7, Math.round(3 + Math.ceil(effectivePages / batchSize) * 7.8));

  let estSec: number;
  let modeHintArabic: string;

  if (bytesPerPage < 55 * 1024) {
    // Low bytes/page -> almost certainly clean digital PDF
    estSec = Math.round(digitalFastSec * 0.75 + scannedOcrSec * 0.25);
    modeHintArabic = 'يُرجّح أنه رقمي سريع';
  } else if (bytesPerPage > 190 * 1024) {
    // Heavy bytes/page -> high-res scan / photographed book
    estSec = scannedOcrSec;
    modeHintArabic = 'يُرجّح أنه مصوّر (تفريغ بصري)';
  } else {
    // Mixed / medium density PDF
    estSec = Math.round(digitalFastSec * 0.4 + scannedOcrSec * 0.6);
    modeHintArabic = 'تقدير متوازن (رقمي/مصوّر)';
  }

  const minSec = Math.max(3, Math.min(digitalFastSec, Math.round(estSec * 0.7)));
  const maxSec = Math.max(estSec + 4, scannedOcrSec);

  return {
    estimatedSeconds: estSec,
    minSeconds: minSec,
    maxSeconds: maxSec,
    formattedEstimate: formatEtaArabic(estSec),
    formattedRange: `${formatDurationCompactArabic(minSec)} – ${formatDurationCompactArabic(maxSec)}`,
    estimatedPages: effectivePages,
    modeHintArabic,
  };
}

/**
 * World-class monotonic, page- and chunk-calibrated live ETA for a single active file.
 * Replaces fixed-constant guesses with empirical page throughput blended with document profile.
 */
export function calculatePrecisionFileEta(
  input: {
    percentage: number;
    elapsedSeconds: number;
    totalPages?: number;
    currentChunk?: number;
    totalChunks?: number;
    hasTextLayer?: boolean;
    fileSize?: number;
    fileName?: string;
    isRateLimited?: boolean;
    rateLimitCountdownSec?: number;
  },
  prevState?: PrecisionFileEtaState | null,
  nowMs: number = Date.now()
): { eta: PrecisionFileEta; nextState: PrecisionFileEtaState } {
  const pct = Math.max(1, Math.min(100, Number.isFinite(input.percentage) ? input.percentage : 5));
  const elapsed = Math.max(0, Number.isFinite(input.elapsedSeconds) ? input.elapsedSeconds : 0);
  const totalPages = Math.max(1, input.totalPages || 1);
  const rateLimitExtra =
    input.isRateLimited && input.rateLimitCountdownSec && input.rateLimitCountdownSec > 0
      ? Math.round(input.rateLimitCountdownSec)
      : 0;

  if (pct >= 96) {
    const rem = Math.max(2, rateLimitExtra || 2);
    return {
      eta: {
        remainingSeconds: rem,
        estimatedTotalSeconds: elapsed + rem,
        formattedEta: rateLimitExtra > 0 ? formatEtaArabic(rem) : 'ثوانٍ معدودة...',
        estimatedFinishClock: formatFinishClockArabic(rem, nowMs),
        paceLabel: 'المرحلة النهائية وتجهيز الوورد',
        confidenceLabel: 'دقة عالية',
        isHighConfidence: true,
      },
      nextState: {
        lastEtaSeconds: rem,
        lastPercentage: pct,
        lastElapsedSeconds: elapsed,
        lastTotalPages: totalPages,
      },
    };
  }

  // Baseline total duration from known document profile
  const digitalPages = input.hasTextLayer === true ? totalPages : undefined;
  const ocrPages = input.hasTextLayer === false ? totalPages : undefined;
  const profile = estimateFileConversionProfile({
    name: input.fileName || 'document.pdf',
    size: input.fileSize || totalPages * 140 * 1024,
    pageCount: input.totalPages,
    digitalPages,
    ocrPages,
  });

  const baselineRemaining = Math.max(3, Math.round(profile.estimatedSeconds * (1 - pct / 100)));

  // Empirical estimation once real work has progressed
  const completedChunks = Math.max(0, (input.currentChunk || 1) - 1);
  const hasEmpiricalSignal =
    elapsed >= 4 && (pct >= 18 || completedChunks >= 1);

  let targetRemaining = baselineRemaining;
  let paceLabel =
    input.hasTextLayer === true
      ? 'استخراج رقمي فوري'
      : `${totalPages} ${totalPages === 1 ? 'صفحة' : 'صفحة'} قيد المعالجة`;

  if (hasEmpiricalSignal) {
    const empiricalTotal = elapsed / (pct / 100);
    const empiricalRemaining = Math.max(3, Math.round(empiricalTotal - elapsed));
    // Weight grows smoothly as more of the file is completed
    const weight = Math.min(0.85, 0.35 + (pct / 100) * 0.55);
    targetRemaining = Math.max(
      3,
      Math.round(baselineRemaining * (1 - weight) + empiricalRemaining * weight)
    );

    const processedPagesEst = Math.max(0.5, totalPages * (pct / 100));
    const pagesPerMin = Math.round((processedPagesEst / Math.max(1, elapsed)) * 60);
    if (totalPages > 1 && pagesPerMin > 0) {
      paceLabel = `~${pagesPerMin} صفحة/دقيقة`;
    } else if (input.totalChunks && input.totalChunks > 1) {
      paceLabel = `الدفعة ${Math.min(input.currentChunk || 1, input.totalChunks)} من ${input.totalChunks}`;
    }
  }

  targetRemaining += rateLimitExtra;

  // Monotonic smoothing: count down smoothly each second and adjust gently when real page count arrives
  let smoothedSeconds: number;
  const pageCountRevealed =
    prevState && prevState.lastTotalPages <= 1 && totalPages > 1;

  if (!prevState || prevState.lastEtaSeconds === null || pageCountRevealed) {
    smoothedSeconds = targetRemaining;
  } else if (rateLimitExtra > 0) {
    smoothedSeconds = Math.max(prevState.lastEtaSeconds, targetRemaining);
  } else {
    const deltaElapsed = Math.max(0, elapsed - prevState.lastElapsedSeconds);
    const decremented = Math.max(3, prevState.lastEtaSeconds - deltaElapsed);
    if (targetRemaining < decremented) {
      const pull = Math.max(deltaElapsed, Math.round((decremented - targetRemaining) * 0.3));
      smoothedSeconds = Math.max(3, prevState.lastEtaSeconds - pull);
    } else if (targetRemaining > decremented * 1.45 && pct >= 20 && pct > prevState.lastPercentage) {
      // Allow gentle upward recalibration ONLY if file is genuinely much slower than first guessed
      smoothedSeconds = Math.round(decremented + (targetRemaining - decremented) * 0.25);
    } else {
      smoothedSeconds = decremented;
    }
  }

  return {
    eta: {
      remainingSeconds: smoothedSeconds,
      estimatedTotalSeconds: elapsed + smoothedSeconds,
      formattedEta: formatEtaArabic(smoothedSeconds),
      estimatedFinishClock: formatFinishClockArabic(smoothedSeconds, nowMs),
      paceLabel,
      confidenceLabel: hasEmpiricalSignal
        ? 'تقدير دقيق مبني على سرعة الصفحات الفعلية'
        : 'تقدير مبدئي بناءً على عدد الصفحات ونوع الملف',
      isHighConfidence: hasEmpiricalSignal,
    },
    nextState: {
      lastEtaSeconds: smoothedSeconds,
      lastPercentage: pct,
      lastElapsedSeconds: elapsed,
      lastTotalPages: totalPages,
    },
  };
}


