import { describe, it, expect } from 'vitest';
import { computeDocumentConfidenceHeatmap } from '../src/utils/confidenceHeatmapEngine.js';

describe('Confidence Heatmap Engine', () => {
  it('scores clean well-formatted Arabic academic blocks as high confidence', () => {
    const cleanDoc = [
      '## [السؤال الأول]:',
      '',
      '﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾',
      '',
      '١- اذكر أهم سمات مدرسة الإحياء والبعث في الشعر العربي الحديث.',
      '',
      '٢- أعرب كلمة <u>العلم</u> في الجملة السابقة إعراباً تاماً.',
    ].join('\n');

    const heatmap = computeDocumentConfidenceHeatmap(cleanDoc, {
      sourceExtractText: cleanDoc,
    });

    expect(heatmap.blocks.length).toBe(4);
    expect(heatmap.overallScore).toBeGreaterThanOrEqual(90);
    expect(heatmap.counts.high).toBe(4);
    expect(heatmap.counts.low).toBe(0);
    expect(heatmap.attentionBlocks.length).toBe(0);
  });

  it('flags OCR garble, numbering anomalies, malformed tables, and strikethrough corruption with exact recommended SmartCorrectionPanel modes', () => {
    const noisyDoc = [
      '## [السؤال الأول]:',
      '',
      'س١٤:',
      '',
      'س٢٥: ١- أعرب كلمة ~النيل~ في البيت السابق مع توضيح السبب.',
      '',
      'ق ا ل ا ل ش ا ع ر في قصيدته المشهورة \uFFFD\uFFFD',
      '',
      '| الصدر | العجز |',
      '| --- | --- |',
      '| قفا نبك من ذكرى حبيب ومنزل | بسقط اللوى | عمود زائد |',
    ].join('\n');

    const heatmap = computeDocumentConfidenceHeatmap(noisyDoc, {
      totalChunksProcessed: 2,
      hasHandwriting: true,
    });

    expect(heatmap.blocks.length).toBe(5);
    expect(heatmap.counts.low).toBeGreaterThanOrEqual(2);
    expect(heatmap.attentionBlocks.length).toBeGreaterThanOrEqual(4);

    // Lowest confidence block should be sorted first in attentionBlocks
    expect(heatmap.attentionBlocks[0].confidenceScore).toBeLessThanOrEqual(
      heatmap.attentionBlocks[heatmap.attentionBlocks.length - 1].confidenceScore
    );

    // Orphan question block
    const orphanBlock = heatmap.blocks.find((b) => b.block.text.trim() === 'س١٤:');
    expect(orphanBlock?.level).not.toBe('high');
    expect(orphanBlock?.recommendedMode).toBe('numbering_only');

    // Double prefix + strikethrough block
    const grammarBlock = heatmap.blocks.find((b) => b.block.text.includes('~النيل~'));
    expect(grammarBlock?.level).toBe('low');
    expect(grammarBlock?.recommendedMode).toBe('grammar_underlines');
    expect(grammarBlock?.reasons.length).toBeGreaterThanOrEqual(2);

    // OCR garble + disconnected letters block
    const ocrBlock = heatmap.blocks.find((b) => b.block.text.includes('\uFFFD'));
    expect(ocrBlock?.level).toBe('low');

    // Malformed table block
    const tableBlock = heatmap.blocks.find((b) => b.block.kind === 'table');
    expect(tableBlock?.level).not.toBe('high');
    expect(tableBlock?.recommendedMode).toBe('arabic_poetry_tables');
  });

  it('cross-references grammar truncation, structural issues, and page layout warnings into block scores', () => {
    const doc = [
      '١- قال الإمام أبو حنيفة رحمه الله في كتاب النكاح إن العقد ينعقد بالإيجاب و',
      '',
      '---PAGE_BREAK---',
      '',
      '٢- فقرة سليمة بالكامل في الصفحة الثانية.',
    ].join('\n');

    const heatmap = computeDocumentConfidenceHeatmap(doc, {
      totalChunksProcessed: 2,
      grammarSyntaxReport: {
        analyzedSentencesCount: 2,
        hasCriticalTruncation: true,
        isAbruptTermination: true,
        overallGrammarVerdict: 'انقطاع محتمل',
        truncatedItems: [
          {
            id: 't1',
            truncatedText: 'قال الإمام أبو حنيفة رحمه الله في كتاب النكاح إن العقد ينعقد بالإيجاب و',
            predictedCompletion: 'القبول',
            grammaticalReason: 'حرف عطف معلق',
            confidence: 0.92,
          },
        ],
      },
      layoutIntegrityReport: {
        totalPagesAudited: 2,
        tablesStabilizedCount: 0,
        listsNormalizedCount: 0,
        rtlEnforcedCount: 2,
        overallLayoutScore: 80,
        overallVerdict: 'تحذير تخطيط',
        isAllPagesValid: false,
        pageAudits: [
          {
            pageNumber: 2,
            totalTables: 0,
            totalLists: 1,
            isRtlCompliant: true,
            tableIssues: [],
            listIssues: ['عدم انتظام قائمة'],
            overflowWarning: true,
            status: 'warning',
          },
        ],
      },
    });

    expect(heatmap.blocks.length).toBe(2);
    expect(heatmap.blocks[0].confidenceScore).toBeLessThan(70);
    expect(heatmap.blocks[0].reasons.some((r) => r.includes('انقطاع'))).toBe(true);
    expect(heatmap.blocks[1].reasons.some((r) => r.includes('الصفحة 2'))).toBe(true);
  });

  it('never flags embedded base64 diagram payloads containing /// as OCR mojibake', () => {
    const doc = [
      '## المجموعة الثانية',
      '',
      '![الشكل (١): قضيب متزن](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA///AAA///BBB===)',
      '',
      '① القياس الجبري لعزم الازدواج يساوي ١٠ نيوتن.متر.',
    ].join('\n');

    const heatmap = computeDocumentConfidenceHeatmap(doc, { hasHandwriting: true });
    const imgBlock = heatmap.blocks.find((b) => b.block.text.includes('data:image/png'));
    expect(imgBlock).toBeDefined();
    expect(imgBlock?.level).toBe('high');
    expect(imgBlock?.confidenceScore).toBeGreaterThanOrEqual(90);
    expect(heatmap.attentionBlocks.length).toBe(0);
  });
});
