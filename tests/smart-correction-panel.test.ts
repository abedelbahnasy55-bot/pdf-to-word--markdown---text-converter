import express from 'express';
import http from 'node:http';
import { describe, it, expect } from 'vitest';
import {
  parseDocumentIntoRegions,
  buildRegionFromSelectedBlocks,
  buildRegionFromRange,
  spliceCorrectedRegion,
  markdownToPlainTextClean,
} from '../src/utils/smartCorrectionRegions.js';
import {
  buildSmartCorrectionSystemPrompt,
  parseSmartCorrectionModelOutput,
  registerSmartCorrectionRoutes,
} from '../server/controllers/smartCorrectionRoutes.js';

function startTestApp(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('SmartCorrectionPanel Region Engine & Server Endpoint', () => {
  it('parses multi-page Arabic Markdown into accurate blocks and splices corrected regions without altering surrounding text', () => {
    const original = [
      '## [السؤال الأول]:',
      '',
      '﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾',
      '',
      'س١٤:',
      '',
      '(أ) تَخَيَّر الإجابة الصحيحة مما يلي:',
      '١- قائل البيت السابق هو <u>أحمد شوقي</u>:',
      '(أ) شوقي (ب) حافظ (أ) البارودي (ب) مطران',
      '',
      '---PAGE_BREAK---',
      '',
      '| الصدر | العجز |',
      '| --- | --- |',
      '| قفا نبك من ذكرى حبيب ومنزل | بسقط اللوى بين الدخول فحومل |',
    ].join('\n');

    const blocks = parseDocumentIntoRegions(original);
    expect(blocks.length).toBe(5);
    expect(blocks[0].kind).toBe('heading');
    expect(blocks[0].pageNumber).toBe(1);
    expect(blocks[1].kind).toBe('quran');
    expect(blocks[4].kind).toBe('table');
    expect(blocks[4].pageNumber).toBe(2);

    // Select blocks 2..3 (orphan "س١٤:" + MCQ question)
    const region = buildRegionFromSelectedBlocks(original, blocks, [2, 3]);
    expect(region).not.toBeNull();
    expect(region!.text).toContain('س١٤:');
    expect(region!.text).toContain('<u>أحمد شوقي</u>');
    expect(region!.contextBefore).toContain('﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾');
    expect(region!.contextAfter).toContain('| الصدر | العجز |');

    const refined = [
      '(أ) تَخَيَّر الإجابة الصحيحة مما يلي:',
      '١- قائل البيت السابق هو <u>أحمد شوقي</u>:',
      '① شوقي',
      '② حافظ',
      '③ البارودي',
      '④ مطران',
    ].join('\n');

    const spliced = spliceCorrectedRegion(original, region!.startOffset, region!.endOffset, refined);
    expect(spliced).not.toContain('س١٤:');
    expect(spliced).toContain('① شوقي');
    expect(spliced).toContain('④ مطران');
    // Surrounding content outside selected region remains 100% verbatim
    expect(spliced).toContain('## [السؤال الأول]:');
    expect(spliced).toContain('﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾');
    expect(spliced).toContain('---PAGE_BREAK---');
    expect(spliced).toContain('| قفا نبك من ذكرى حبيب ومنزل | بسقط اللوى بين الدخول فحومل |');

    const plain = markdownToPlainTextClean(spliced);
    expect(plain).not.toContain('<u>');
    expect(plain).toContain('أحمد شوقي');
  });

  it('supports exact free-range character selection cleanly', () => {
    const doc = 'أولاً: مقدمة.\nثانياً: س٢٥: ١- أين ولد الشاعر؟\nثالثاً: خاتمة.';
    const idxStart = doc.indexOf('س٢٥:');
    const idxEnd = doc.indexOf('؟') + 1;
    const region = buildRegionFromRange(doc, idxStart, idxEnd);

    expect(region).not.toBeNull();
    expect(region!.text).toBe('س٢٥: ١- أين ولد الشاعر؟');
    expect(region!.contextBefore).toContain('مقدمة.');
    expect(region!.contextAfter).toContain('خاتمة.');

    const updated = spliceCorrectedRegion(doc, region!.startOffset, region!.endOffset, '١- أين ولد الشاعر؟');
    expect(updated).toBe('أولاً: مقدمة.\nثانياً: ١- أين ولد الشاعر؟\nثالثاً: خاتمة.');
  });

  it('builds strict invariant system prompts and parses both JSON and fenced fallback model outputs', () => {
    const prompt = buildSmartCorrectionSystemPrompt({
      mode: 'grammar_underlines',
      preserveQuranVerses: true,
      preserveUnderlines: true,
    });
    expect(prompt).toContain('﴿...﴾');
    expect(prompt).toContain('<u>...</u>');
    expect(prompt).toContain('NEVER summarize');

    const jsonParsed = parseSmartCorrectionModelOutput(
      '```json\n{"correctedText":"١- أعرب <u>النيل</u>","summaryArabic":"تم ضبط الترقيم","changesList":["إصلاح الترقيم"]}\n```',
      'fallback'
    );
    expect(jsonParsed.correctedText).toBe('١- أعرب <u>النيل</u>');
    expect(jsonParsed.summaryArabic).toBe('تم ضبط الترقيم');
    expect(jsonParsed.changesList).toEqual(['إصلاح الترقيم']);

    const plainFallback = parseSmartCorrectionModelOutput('١- نص منسق مباشرة', 'fallback');
    expect(plainFallback.correctedText).toBe('١- نص منسق مباشرة');
    expect(plainFallback.changesList.length).toBeGreaterThan(0);
  });

  it('validates /api/smart-correct request payloads strictly on the server', async () => {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    registerSmartCorrectionRoutes(app);

    const { server, baseUrl } = await startTestApp(app);
    try {
      // Empty selectedText -> 400
      const resEmpty = await fetch(`${baseUrl}/api/smart-correct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedText: '   ', mode: 'numbering_only' }),
      });
      expect(resEmpty.status).toBe(400);

      // Oversized selectedText -> 413
      const resTooLarge = await fetch(`${baseUrl}/api/smart-correct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedText: 'أ'.repeat(65_000), mode: 'numbering_only' }),
      });
      expect(resTooLarge.status).toBe(413);

      // custom_instruction mode without customInstruction -> 400
      const resMissingInst = await fetch(`${baseUrl}/api/smart-correct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedText: '١- سؤال تجريبي',
          mode: 'custom_instruction',
          customInstruction: '   ',
        }),
      });
      expect(resMissingInst.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
