import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { extractDirectTextFromPdf } from '../server/services/directPdfExtractor.js';
import {
  scanDocxBinary,
  scanMarkdownOrPdfText,
  applyCustomNumberingBlueprintToDocx,
  applyCustomNumberingBlueprintToMarkdown,
  createDefaultExactBlueprint,
  createPresetBlueprint,
  sanitizeCustomNumberingBlueprint,
  isBlueprintDefaultExact,
  type CustomNumberingBlueprint,
} from '../shared/docxNumberingRulesCore.js';

async function buildSyntheticDocx(paragraphsXml: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
  </w:body>
</w:document>`
  );
  return zip.generateAsync({ type: 'uint8array' });
}

describe('Deep Smart Document Numbering Scanner & Custom Per-Level Rule Engine', () => {
  it('scans the real 101-page Azhar exam booklet PDF and detects & repairs real-world numbering defects', async () => {
    const bookletPath = path.resolve(
      process.cwd(),
      'public/assets/aistudio/_______________________________-___________-______-_3__f5350653.pdf'
    );
    expect(fs.existsSync(bookletPath)).toBe(true);

    const pdfBuf = fs.readFileSync(bookletPath);
    const extracted = await extractDirectTextFromPdf(pdfBuf);

    expect(extracted.totalPages).toBe(101);
    expect(extracted.hasDigitalText).toBe(true);
    expect(extracted.markdown.length).toBeGreaterThan(20_000);

    const beforeReport = scanMarkdownOrPdfText(extracted.markdown);

    // Must detect real document structure across the 101-page booklet
    expect(beforeReport.totalParagraphs).toBeGreaterThan(500);
    expect(beforeReport.classifiedParagraphs).toBeGreaterThan(200);

    const invByRole = new Map(beforeReport.levelInventory.map((e) => [e.role, e]));
    expect(invByRole.get('exam_header')?.count || 0).toBeGreaterThanOrEqual(5);
    expect(invByRole.get('main_question')?.count || 0).toBeGreaterThanOrEqual(10);
    expect(invByRole.get('subsection')?.count || 0).toBeGreaterThanOrEqual(10);
    expect(invByRole.get('mcq_choice')?.count || 0).toBeGreaterThanOrEqual(20);

    // Must detect real anomalies observed in the booklet
    const anomalyCodes = new Set(beforeReport.anomalies.map((a) => a.code));
    expect(anomalyCodes.has('floating_orphan_q')).toBe(true);
    expect(anomalyCodes.has('double_prefix')).toBe(true);
    expect(anomalyCodes.has('broken_choice_sequence')).toBe(true);
    expect(anomalyCodes.has('stray_tf_parens')).toBe(true);

    // Every reported anomaly must include Arabic guidance & live examples
    for (const anomaly of beforeReport.anomalies) {
      expect(anomaly.titleArabic.length).toBeGreaterThan(4);
      expect(anomaly.howToFixArabic.length).toBeGreaterThan(8);
      expect(anomaly.examples.length).toBeGreaterThan(0);
    }

    // Applying the scanner's own recommended blueprint must significantly improve healthScore
    const applied = applyCustomNumberingBlueprintToMarkdown(
      extracted.markdown,
      beforeReport.recommendedBlueprint
    );
    const afterReport = scanMarkdownOrPdfText(applied.markdown);

    expect(applied.stats.modifiedParagraphs).toBeGreaterThan(20);
    expect(applied.stats.removedOrphans).toBeGreaterThan(0);
    expect(afterReport.healthScore).toBeGreaterThan(beforeReport.healthScore);

    // Essential exam text body must remain verbatim (never summarized or truncated)
    expect(applied.markdown).toContain('أين ولد ونشأ قائل البيت السابق');
    expect(applied.markdown).not.toContain('س٢٥: ١-');
  });

  it('surgically applies custom per-level templates, literal overrides, selective paragraph exclusions, and preserves <w:u> & Quranic verses in .docx', async () => {
    const paragraphsXml = [
      // p0: exam header
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>١- الامتحان التجريبي للشهادة الثانوية الأزهرية</w:t></w:r></w:p>`,
      // p1: main question
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>[السؤال الأول]:</w:t></w:r></w:p>`,
      // p2: floating orphan question (should be removed)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س١٤:</w:t></w:r></w:p>`,
      // p3: subsection (أ)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) تَخَيَّر الإجابة الصحيحة مما يلي:</w:t></w:r></w:p>`,
      // p4: double prefix with underlined word <w:u w:val="single"/>
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>س٢٥: ١- أعرب كلمة </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>النيل</w:t></w:r><w:r><w:t> في البيت السابق:</w:t></w:r></w:p>`,
      // p5..p8: broken MCQ choice cluster (أ)(ب)(أ)(ب)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ب) محمود سامي البارودي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(أ) حافظ إبراهيم</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>(ب) إيليا أبو ماضي</w:t></w:r></w:p>`,
      // p9: stray ( ) on essay question + native Word auto-list <w:numPr>
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>٢- علل: ازدهار الشعر الوطني في العصر الحديث. ( )</w:t></w:r></w:p>`,
      // p10: excluded paragraph (user opts out of changing p10)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>٣- اذكر أهم سمات مدرسة الإحياء والبعث.</w:t></w:r></w:p>`,
      // p11: Quranic verse (must never be touched)
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾</w:t></w:r></w:p>`,
      // p12: custom literal prefix override target
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>ملحوظة هامة: راجع الأبيات الشعرية بدقة.</w:t></w:r></w:p>`,
    ].join('\n');

    const docxBytes = await buildSyntheticDocx(paragraphsXml);
    const scanReport = await scanDocxBinary(docxBytes);

    const codes = new Set(scanReport.anomalies.map((a) => a.code));
    expect(codes.has('floating_orphan_q')).toBe(true);
    expect(codes.has('double_prefix')).toBe(true);
    expect(codes.has('broken_choice_sequence')).toBe(true);
    expect(codes.has('stray_tf_parens')).toBe(true);
    expect(codes.has('word_auto_lists')).toBe(true);

    const customBp: CustomNumberingBlueprint = {
      ...createPresetBlueprint('circled_mcq_academic'),
      levels: {
        ...createPresetBlueprint('circled_mcq_academic').levels,
        numberedItems: {
          style: 'custom',
          startFrom: 1,
          resetScope: 'per_subsection',
          resequence: true,
          customTemplate: '[{n}]',
        },
      },
      customOverrides: [
        {
          id: 'r1',
          enabled: true,
          matchPrefix: 'ملحوظة هامة:',
          replaceWith: 'تنبيه:',
        },
      ],
      // Exclude p10 from modification!
      excludedParagraphIndices: [10],
    };

    const applied = await applyCustomNumberingBlueprintToDocx(docxBytes, customBp);

    expect(applied.stats.removedOrphans).toBe(1);
    expect(applied.stats.autoListsRemoved).toBe(1);
    expect(applied.stats.strippedStrayParens).toBe(1);
    expect(applied.afterHealthScore).toBeGreaterThanOrEqual(applied.beforeHealthScore);

    const outZip = await JSZip.loadAsync(applied.buffer);
    const outXml = await outZip.file('word/document.xml')!.async('text');

    // Floating orphan removed
    expect(outXml).not.toContain('س١٤:');
    // Double prefix repaired & custom template [{n}] applied
    expect(outXml).not.toContain('س٢٥:');
    expect(outXml).toContain('[١]');
    // Underlined word XML preserved 100%
    expect(outXml).toContain('<w:u w:val="single"/>');
    expect(outXml).toContain('النيل');
    // Broken choices repaired into circled ①②③④
    expect(outXml).toContain('①');
    expect(outXml).toContain('②');
    expect(outXml).toContain('③');
    expect(outXml).toContain('④');
    // Word native auto-list stripped & stray () stripped
    expect(outXml).not.toContain('<w:numPr');
    expect(outXml).not.toContain('( )');
    // Excluded paragraph p10 remains completely untouched
    expect(outXml).toContain('٣- اذكر أهم سمات مدرسة الإحياء والبعث.');
    // Quranic verse preserved verbatim
    expect(outXml).toContain('﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾');
    // Custom literal prefix override applied
    expect(outXml).toContain('تنبيه:');
    expect(outXml).not.toContain('ملحوظة هامة:');
  });

  it('strictly sanitizes untrusted blueprint inputs and detects exact-source default cleanly', () => {
    const exact = createDefaultExactBlueprint();
    expect(isBlueprintDefaultExact(exact)).toBe(true);
    expect(isBlueprintDefaultExact(createPresetBlueprint('fix_anomalies_only'))).toBe(false);

    const sanitized = sanitizeCustomNumberingBlueprint({
      presetId: 'malicious\n<script>alert(1)</script>',
      levels: {
        examHeaders: { style: 'DROP TABLE', startFrom: -99, customTemplate: 'x'.repeat(200) },
        numberedItems: { style: 'arabic_dash', startFrom: 500000 },
      },
      customOverrides: [
        { id: '1', enabled: true, matchPrefix: '  ', replaceWith: 'ignored' },
        { id: '2', enabled: true, matchPrefix: 'س١:', replaceWith: 'السؤال:' },
      ],
      excludedParagraphIndices: [-5, 3, 3, 'invalid', 999999999],
    });

    expect(sanitized.levels.examHeaders.style).toBe('keep');
    expect(sanitized.levels.examHeaders.startFrom).toBe(1);
    expect((sanitized.levels.examHeaders.customTemplate || '').length).toBeLessThanOrEqual(40);
    expect(sanitized.levels.numberedItems.style).toBe('arabic_dash');
    expect(sanitized.levels.numberedItems.startFrom).toBe(9999);
    expect(sanitized.customOverrides?.length).toBe(1);
    expect(sanitized.customOverrides?.[0].matchPrefix).toBe('س١:');
    expect(sanitized.excludedParagraphIndices).toEqual([3]);
  });
});
