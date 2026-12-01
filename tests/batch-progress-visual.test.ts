import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import { buildBatchProgressMetrics } from '../src/utils/batchProgressMetrics';
import {
  estimateFileConversionProfile,
  calculatePrecisionFileEta,
  createInitialPrecisionFileEtaState,
  formatDurationCompactArabic,
  quickEstimatePdfPages,
  type BatchEtaInfo,
} from '../src/utils/etaCalculator';
import { buildDocxBinary, TYPOGRAPHY_PROFILES } from '../shared/typographyDocxCore.js';
import { buildUnifiedTranscriptionSystemPrompt } from '../shared/transcriptionPrompt.js';
import type { BatchFileItem } from '../src/model/batch';

function makeBatchItem(overrides: Partial<BatchFileItem> & { id: string }): BatchFileItem {
  return {
    file: new File(['sample'], `${overrides.id}.pdf`, { type: 'application/pdf' }),
    name: `${overrides.id}.pdf`,
    size: 512 * 1024,
    status: 'pending',
    ...overrides,
  };
}

describe('buildBatchProgressMetrics', () => {
  it('handles an empty queue cleanly', () => {
    const metrics = buildBatchProgressMetrics([], null, false, false);
    expect(metrics.totalFiles).toBe(0);
    expect(metrics.completionPercent).toBe(0);
    expect(metrics.ringSegments).toHaveLength(0);
    expect(metrics.comparisonBars).toHaveLength(0);
    expect(metrics.etaSummary.source).toBe('empty');
  });

  it('computes live progress ring segments and converted-vs-remaining bars while running', () => {
    const queue: BatchFileItem[] = [
      makeBatchItem({
        id: 'doc-1',
        status: 'done',
        size: 1024 * 1024,
        result: {
          detectedLanguage: 'ar',
          textDirection: 'rtl',
          totalPages: 42,
          title: 'كتاب النحو',
          markdown: '# نص',
          plainText: 'نص',
          conversionDurationMs: 18_000,
        },
      }),
      makeBatchItem({
        id: 'doc-2',
        status: 'processing',
        size: 1024 * 1024,
        progress: 50,
      }),
      makeBatchItem({
        id: 'doc-3',
        status: 'pending',
        size: 512 * 1024,
      }),
      makeBatchItem({
        id: 'doc-4',
        status: 'error',
        size: 512 * 1024,
      }),
    ];

    const liveEta: BatchEtaInfo = {
      totalFiles: 4,
      completedFiles: 1,
      remainingFiles: 2,
      totalBytes: 3 * 1024 * 1024,
      processedBytes: 1.5 * 1024 * 1024,
      remainingBytes: 1.5 * 1024 * 1024,
      overallPercentage: 50,
      estimatedSecondsRemaining: 75,
      formattedEta: 'حوالي دقيقة و 15 ثانية',
      speedFormatted: '120 ك.ب/ث',
      estimatedTotalSeconds: 120,
    };

    const metrics = buildBatchProgressMetrics(queue, liveEta, true, false);

    expect(metrics.totalFiles).toBe(4);
    expect(metrics.doneFiles).toBe(1);
    expect(metrics.processingFiles).toBe(1);
    expect(metrics.pendingFiles).toBe(1);
    expect(metrics.errorFiles).toBe(1);
    expect(metrics.remainingFiles).toBe(3);
    expect(metrics.completionPercent).toBe(50);
    expect(metrics.totalConvertedPages).toBe(42);

    expect(metrics.ringSegments.map((s) => s.key)).toEqual([
      'done',
      'processing',
      'pending',
      'error',
    ]);

    expect(metrics.comparisonBars).toHaveLength(2);
    expect(metrics.comparisonBars[0]).toMatchObject({
      key: 'converted',
      count: 1,
      percentage: 25,
      filterTab: 'done',
    });
    expect(metrics.comparisonBars[1]).toMatchObject({
      key: 'remaining',
      count: 3,
      percentage: 75,
      filterTab: 'pending',
    });

    expect(metrics.etaSummary.source).toBe('live');
    expect(metrics.etaSummary.label).toBe('حوالي دقيقة و 15 ثانية');
    expect(metrics.etaSummary.speedLabel).toBe('120 ك.ب/ث');
  });

  it('estimates remaining completion time empirically when paused with completed history', () => {
    const queue: BatchFileItem[] = [
      makeBatchItem({
        id: 'done-1',
        status: 'done',
        size: 1000 * 1024,
        result: {
          detectedLanguage: 'ar',
          textDirection: 'rtl',
          totalPages: 25,
          title: 'مذكرة 1',
          markdown: 'نص',
          plainText: 'نص',
          conversionDurationMs: 20_000,
        },
      }),
      makeBatchItem({
        id: 'pending-1',
        status: 'pending',
        size: 1000 * 1024,
      }),
      makeBatchItem({
        id: 'pending-2',
        status: 'pending',
        size: 1000 * 1024,
      }),
    ];

    const metrics = buildBatchProgressMetrics(queue, null, false, true);

    expect(metrics.doneFiles).toBe(1);
    expect(metrics.remainingFiles).toBe(2);
    expect(metrics.completionPercent).toBe(33);
    expect(metrics.etaSummary.source).toBe('estimated');
    expect(metrics.etaSummary.estimatedSecondsRemaining).toBe(40);
    expect(metrics.etaSummary.speedLabel).toContain('ك.ب/ث');
    expect(metrics.ringSegments[0].color).toBe('#10b981');
  });

  it('reports 100% completion and single emerald segment when all files are converted', () => {
    const queue: BatchFileItem[] = [
      makeBatchItem({
        id: 'done-a',
        status: 'done',
        result: {
          detectedLanguage: 'ar',
          textDirection: 'rtl',
          totalPages: 12,
          title: 'أ',
          markdown: 'أ',
          plainText: 'أ',
        },
      }),
      makeBatchItem({
        id: 'done-b',
        status: 'done',
        result: {
          detectedLanguage: 'ar',
          textDirection: 'rtl',
          pageCountEstimate: 8,
          title: 'ب',
          markdown: 'ب',
          plainText: 'ب',
        },
      }),
    ];

    const metrics = buildBatchProgressMetrics(queue, null, false, false);

    expect(metrics.completionPercent).toBe(100);
    expect(metrics.remainingFiles).toBe(0);
    expect(metrics.totalConvertedPages).toBe(20);
    expect(metrics.ringSegments).toHaveLength(1);
    expect(metrics.ringSegments[0].key).toBe('done');
    expect(metrics.ringSegments[0].color).toBe('#059669');
    expect(metrics.etaSummary.source).toBe('completed');
    expect(metrics.etaSummary.estimatedSecondsRemaining).toBe(0);
  });
});

describe('Precision Per-File ETA & PDF Page Detection', () => {
  it('estimates DOCX, image, digital PDF, and scanned PDF accurately with page range support', () => {
    const docxEst = estimateFileConversionProfile({ name: 'notes.docx', size: 120 * 1024 });
    expect(docxEst.estimatedSeconds).toBeLessThanOrEqual(5);

    const imgEst = estimateFileConversionProfile({
      name: 'scan.jpg',
      size: 1.5 * 1024 * 1024,
      type: 'image/jpeg',
    });
    expect(imgEst.estimatedPages).toBe(1);
    expect(imgEst.estimatedSeconds).toBeGreaterThanOrEqual(7);

    const digitalPdf = estimateFileConversionProfile({
      name: 'book.pdf',
      size: 2 * 1024 * 1024,
      pageCount: 100,
      digitalPages: 100,
      ocrPages: 0,
    });
    const scannedPdf = estimateFileConversionProfile({
      name: 'book.pdf',
      size: 25 * 1024 * 1024,
      pageCount: 100,
      digitalPages: 0,
      ocrPages: 100,
    });
    expect(digitalPdf.estimatedSeconds).toBeLessThan(scannedPdf.estimatedSeconds);
    expect(digitalPdf.modeHintArabic).toContain('رقمي');
    expect(scannedPdf.modeHintArabic).toContain('مصوّر');

    const rangedPdf = estimateFileConversionProfile({
      name: 'book.pdf',
      size: 20 * 1024 * 1024,
      pageCount: 200,
      pageRange: { enabled: true, startPage: 1, endPage: 10 },
    });
    expect(rangedPdf.estimatedPages).toBe(10);
  });

  it('produces monotonic live per-file ETA with finish clock and page rate', () => {
    let state = createInitialPrecisionFileEtaState();
    const t1 = calculatePrecisionFileEta(
      {
        percentage: 10,
        elapsedSeconds: 3,
        totalPages: 40,
        currentChunk: 1,
        totalChunks: 4,
        hasTextLayer: false,
        fileName: 'exam.pdf',
      },
      state,
      1_700_000_000_000
    );
    state = t1.nextState;
    expect(t1.eta.remainingSeconds).toBeGreaterThan(15);
    expect(t1.eta.estimatedFinishClock).not.toBe('الآن');

    const t2 = calculatePrecisionFileEta(
      {
        percentage: 50,
        elapsedSeconds: 30,
        totalPages: 40,
        currentChunk: 2,
        totalChunks: 4,
        hasTextLayer: false,
        fileName: 'exam.pdf',
      },
      state,
      1_700_000_030_000
    );
    expect(t2.eta.isHighConfidence).toBe(true);
    expect(t2.eta.paceLabel).toContain('صفحة/دقيقة');
    expect(t2.eta.remainingSeconds).toBeLessThan(t1.eta.remainingSeconds);

    expect(formatDurationCompactArabic(135)).toBe('2 د 15 ث');
  });

  it('extracts page count quickly from PDF /Pages /Count structure', async () => {
    const fakePdf = new File(
      ['%PDF-1.7\n1 0 obj << /Type /Pages /Kids [2 0 R] /Count 64 >> endobj\n%%EOF'],
      'sample.pdf',
      { type: 'application/pdf' }
    );
    const pages = await quickEstimatePdfPages(fakePdf);
    expect(pages).toBe(64);
  });
});

describe('Word DOCX Typography & Degraded Scan Prompt Polish', () => {
  it('uses clean Arabic typography profile labels and emits widowControl + centered Quranic block', async () => {
    expect(TYPOGRAPHY_PROFILES.bilingual_publication.labelArabic).not.toContain('الفاخر');
    expect(TYPOGRAPHY_PROFILES.bilingual_publication.labelArabic).toContain('Amiri');

    const buf = await buildDocxBinary(
      {
        title: 'نموذج اختبار',
        markdown:
          '﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١ اللَّهُ الصَّمَدُ ٢﴾\n\nأعرب ما تحته خط: إن <u>العلم</u> نور.',
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')!.async('text');
    expect(docXml).toContain('<w:widowControl');
    expect(docXml).toContain('<w:u w:val="single"');
    expect(docXml).toContain('قُلْ هُوَ اللَّهُ أَحَدٌ');
  });

  it('includes degraded scan and shadowed mobile photo recovery rules in unified prompt', () => {
    const prompt = buildUnifiedTranscriptionSystemPrompt();
    expect(prompt).toContain('Degraded Scans');
    expect(prompt).toContain('bleed-through');
  });
});
