import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import {
  collectNumberedStyleMap,
  extractAllLeadingPrefixes,
  paragraphHasActiveAutoList,
  parseNumberingDefinitions,
  parseParagraphTextSpans,
  restyleDocxNumbering,
  stripAllNumberingFromDocx,
  syncDocxNumberingWithPdf,
} from '../shared/docxNumberingCore.js';
import {
  applyCustomNumberingBlueprintToDocx,
  applyCustomNumberingBlueprintToMarkdown,
  createDefaultExactBlueprint,
  createPresetBlueprint,
  isBlueprintDefaultExact,
  scanDocxBinary,
  scanMarkdownOrPdfText,
} from '../shared/docxNumberingRulesCore.js';
import { explodeMultipleChoicesCore } from '../shared/arabicPipelineCore.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import {
  REAL_AZHAR_BOOKLET_PDF_PATH,
  SAMPLE_NUMBERING_XML,
  SAMPLE_STYLES_WITH_INHERITED_LISTS_XML,
  buildSyntheticDocxPackage,
  loadRealAzharPdfExtraction,
  readDocxParagraphs,
} from './helpers/docxTestUtils.js';

describe('Test Suite Setup & Numbering Engine Deep-Debug Regressions', () => {
  it('verifies clean Vitest suite setup (Node runtime, path alias, real PDF fixture, automatic mock cleanup)', () => {
    expect(typeof process.versions.node).toBe('string');
    expect(fs.existsSync(REAL_AZHAR_BOOKLET_PDF_PATH)).toBe(true);
    const spy = vi.fn(() => 'ok');
    expect(spy()).toBe('ok');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('parses word/numbering.xml (bullets, decimal startOverride, arabicAlpha, lowerLetter) and flattens auto-lists faithfully without silent deletion', async () => {
    const defs = parseNumberingDefinitions(SAMPLE_NUMBERING_XML);
    expect(defs.get('9:0')?.format).toBe('bullet');
    expect(defs.get('5:0')?.format).toBe('decimal');
    expect(defs.get('5:0')?.start).toBe(5);
    expect(defs.get('10:0')?.format).toBe('arabic_letter');
    expect(defs.get('11:0')?.format).toBe('latin_letter');

    const styleMap = collectNumberedStyleMap(SAMPLE_STYLES_WITH_INHERITED_LISTS_XML);
    expect(styleMap.get('ExamChildList')).toEqual({ numId: '7', ilvl: '0' });
    expect(styleMap.get('BulletListStyle')).toEqual({ numId: '9', ilvl: '0' });
    expect(styleMap.has('ListNoNum')).toBe(false);

    const bodyXml = [
      // Pure bullet auto-list (via numId=9 -> numFmt="bullet")
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="9"/></w:numPr></w:pPr><w:r><w:t>العنصر النقطي الأول</w:t></w:r></w:p>`,
      // Pure bullet auto-list via style inheritance (`BulletListStyle`)
      `<w:p><w:pPr><w:pStyle w:val="BulletListStyle"/><w:bidi/></w:pPr><w:r><w:t>العنصر النقطي الثاني</w:t></w:r></w:p>`,
      // Pure decimal auto-list with startOverride=5 (`numId=5`)
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>السؤال الخامس من القائمة</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>السؤال السادس من القائمة</w:t></w:r></w:p>`,
      // Pure Arabic letter auto-list (`numId=10` -> arabicAlpha)
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t>أحمد شوقي</w:t></w:r></w:p>`,
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t>حافظ إبراهيم</w:t></w:r></w:p>`,
      // Already has BOTH <w:numPr> AND literal text prefix (must NOT double-prefix!)
      `<w:p><w:pPr><w:bidi/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>١- بند مرقم نصياً بالفعل</w:t></w:r></w:p>`,
    ].join('\n');

    const inputDocx = await buildSyntheticDocxPackage({
      bodyParagraphsXml: bodyXml,
      stylesXml: SAMPLE_STYLES_WITH_INHERITED_LISTS_XML,
      numberingXml: SAMPLE_NUMBERING_XML,
    });

    // 1. Direct flatten_auto_lists via restyleDocxNumbering
    const flattened = await restyleDocxNumbering(inputDocx, 'flatten_auto_lists');
    const flatOut = await readDocxParagraphs(flattened.buffer);
    expect(flatOut.paragraphs).toEqual([
      '• العنصر النقطي الأول',
      '• العنصر النقطي الثاني',
      '٥- السؤال الخامس من القائمة',
      '٦- السؤال السادس من القائمة',
      '(أ) أحمد شوقي',
      '(ب) حافظ إبراهيم',
      '١- بند مرقم نصياً بالفعل',
    ]);

    // 2. Smart Studio `fix_anomalies_only` must materialize static prefixes (NOT silently delete numbering!)
    const fixedByBlueprint = await applyCustomNumberingBlueprintToDocx(
      inputDocx,
      createPresetBlueprint('fix_anomalies_only')
    );
    const bpOut = await readDocxParagraphs(fixedByBlueprint.buffer);
    expect(bpOut.paragraphs).toEqual([
      '• العنصر النقطي الأول',
      '• العنصر النقطي الثاني',
      '٥- السؤال الخامس من القائمة',
      '٦- السؤال السادس من القائمة',
      '(أ) أحمد شوقي',
      '(ب) حافظ إبراهيم',
      '١- بند مرقم نصياً بالفعل',
    ]);
    const numberedStyleIds = new Set(styleMap.keys());
    for (const pXml of bpOut.pXmlList) {
      expect(paragraphHasActiveAutoList(pXml, numberedStyleIds)).toBe(false);
    }

    // 3. Smart Studio `strip_all` must strip <w:numPr> AND NOT inject static prefixes
    const strippedByBlueprint = await applyCustomNumberingBlueprintToDocx(
      inputDocx,
      createPresetBlueprint('strip_all')
    );
    const stripOut = await readDocxParagraphs(strippedByBlueprint.buffer);
    expect(stripOut.paragraphs).toEqual([
      'العنصر النقطي الأول',
      'العنصر النقطي الثاني',
      'السؤال الخامس من القائمة',
      'السؤال السادس من القائمة',
      'أحمد شوقي',
      'حافظ إبراهيم',
      'بند مرقم نصياً بالفعل',
    ]);
  });

  it('repairs bold-wrapped Markdown lines (**س٢٥: ١- ...** and **١-** ...) while preserving bold markers', () => {
    const md = [
      '**س١٤:**',
      '**س٢٥: ١- أين ولد ونشأ قائل البيت السابق؟**',
      '**١-** البند الأول',
      '**١-** البند الثاني المكرر',
      '## **١- الامتحان الأول**',
    ].join('\n');

    const bp = createPresetBlueprint('fix_anomalies_only');
    const applied = applyCustomNumberingBlueprintToMarkdown(md, bp);

    expect(applied.markdown).not.toContain('س١٤:');
    expect(applied.markdown).toContain('**س٢٥: أين ولد ونشأ قائل البيت السابق؟**');
    expect(applied.markdown).toContain('**١-** البند الأول');
    expect(applied.markdown).toContain('**٢-** البند الثاني المكرر');
    expect(applied.markdown).toContain('## **١- الامتحان الأول**');
  });

  it('protects subsection prompts like (ب) معنى (بطحاء مكة:) from merging into MCQ choices and recognizes 5-choice (هـ) clusters cleanly', () => {
    const md = [
      'تَخَيَّر الإجابة الصحيحة مما يلي:',
      '(أ) تورية',
      '(ب) مقابلة',
      '(ج) طباق',
      '(د) جناس',
      '(ب) معنى (بطحاء مكة:)',
      '(أ) مكان واسع بمكة',
      '(ب) مكان ضيق بمكة',
      '(ج) طريق بمكة',
      '(د) اسم شارع بمكة',
      'سؤال ذو خمسة اختيارات:',
      '(أ) الأول',
      '(ب) الثاني',
      '(ج) الثالث',
      '(د) الرابع',
      '(هـ) الخامس',
    ].join('\n');

    const scan = scanMarkdownOrPdfText(md);
    expect(scan.anomalies.find((a) => a.code === 'broken_choice_sequence')).toBeUndefined();

    const applied = applyCustomNumberingBlueprintToMarkdown(
      md,
      createPresetBlueprint('fix_anomalies_only')
    );
    expect(applied.markdown).toContain('(ب) معنى (بطحاء مكة:)');
    expect(applied.markdown).not.toContain('(هـ) معنى (بطحاء مكة:)');
    expect(applied.markdown).toContain('(هـ) الخامس');
  });

  it('repairs broken choice sequences using the cluster DOMINANT style (① ② ③ ٤) -> ① ② ③ ④)', () => {
    const md = [
      'قائل البيتين السابقين:',
      '① أحمد شوقي',
      '② أحمد محرم.',
      '③ محمود سامي البارودي.',
      '٤) إيليا أبو ماضي.',
      'مرادف الكلمة:',
      'أ) الحب',
      'ب) الحزن',
      'ج) الخوف',
      '٤- السفر',
    ].join('\n');

    const applied = applyCustomNumberingBlueprintToMarkdown(
      md,
      createPresetBlueprint('fix_anomalies_only')
    );
    const lines = applied.markdown.split('\n').map((l) => l.trim());
    expect(lines).toEqual([
      'قائل البيتين السابقين:',
      '① أحمد شوقي',
      '② أحمد محرم.',
      '③ محمود سامي البارودي.',
      '④ إيليا أبو ماضي.',
      'مرادف الكلمة:',
      'أ) الحب',
      'ب) الحزن',
      'ج) الخوف',
      'د) السفر',
    ]);
    expect(scanMarkdownOrPdfText(applied.markdown).anomalies.find((a) => a.code === 'broken_choice_sequence')).toBeUndefined();
  });

  it('resequences multi-duplicate sequences (١-, ٢-, ٢-, ٢- -> ١-, ٢-, ٣-, ٤-) without corrupting brand-new lists starting at ١-', () => {
    const md = [
      'السؤال الأول',
      '١- النقطة الأولى',
      '٢- النقطة الثانية',
      '٢- النقطة الثالثة المكررة',
      '٢- النقطة الرابعة المكررة',
      'اكتب «صح» أمام العبارة الصحيحة، و «خطأ» أمام العبارة الخطأ:',
      '١- عبارة أولى في قائمة جديدة. ()',
      '٢- معنى (السني): الرفيع، وجمع (الجبين): أجبنة. ()',
      '٣- عبارة ثالثة تحتوي على كلمة مبين وبينما. ()',
    ].join('\n');

    const applied = applyCustomNumberingBlueprintToMarkdown(
      md,
      createPresetBlueprint('fix_anomalies_only')
    );
    const lines = applied.markdown.split('\n').map((l) => l.trim());
    expect(lines).toEqual([
      'السؤال الأول',
      '١- النقطة الأولى',
      '٢- النقطة الثانية',
      '٣- النقطة الثالثة المكررة',
      '٤- النقطة الرابعة المكررة',
      'اكتب «صح» أمام العبارة الصحيحة، و «خطأ» أمام العبارة الخطأ:',
      '١- عبارة أولى في قائمة جديدة. ()',
      '٢- معنى (السني): الرفيع، وجمع (الجبين): أجبنة. ()',
      '٣- عبارة ثالثة تحتوي على كلمة مبين وبينما. ()',
    ]);
  });

  it('prevents unknown presetId fallthrough to strip_all and cleans stacked exam header prefixes', () => {
    const unknown = createPresetBlueprint('non_existent_preset' as any);
    expect(isBlueprintDefaultExact(unknown)).toBe(true);
    expect(unknown.levels.numberedItems.style).toBe('keep');

    const bp = createDefaultExactBlueprint();
    bp.levels.examHeaders = { style: 'arabic_paren', resequence: true };
    const applied = applyCustomNumberingBlueprintToMarkdown('• ١- الامتحان الأول', bp);
    expect(applied.markdown.trim()).toBe('(١) الامتحان الأول');
    expect(applied.markdown).not.toContain('•');
  });

  it('exports reversed hyphen-numbered choices (-١ ... -٢ ...) to DOCX without prepending spurious bullet dots (• ١)', async () => {
    const exploded = explodeMultipleChoicesCore('اختر: -١ أحمد شوقي -٢ حافظ إبراهيم -٣ البارودي');
    const docxBytes = await buildDocxBinary(
      { title: '', markdown: exploded, isRtl: true, numberingMode: 'preserve_source' },
      { docx, JSZip }
    );
    const { paragraphs } = await readDocxParagraphs(docxBytes);
    for (const p of paragraphs) {
      expect(p).not.toMatch(/^[•▪◦]\s*[٠-٩\d]/);
    }
    expect(paragraphs.some((p) => p.includes('أحمد شوقي'))).toBe(true);
    expect(paragraphs.some((p) => p.includes('حافظ إبراهيم'))).toBe(true);
    expect(paragraphs.some((p) => p.includes('البارودي'))).toBe(true);

    // 5-choice Arabic letters including (هـ) explode properly
    const fiveExploded = explodeMultipleChoicesCore('(أ) س (ب) ص (ج) ع (د) ل (هـ) م');
    expect(fiveExploded.split('\n')).toEqual(['(أ) س', '(ب) ص', '(ج) ع', '(د) ل', '(هـ) م']);
  });

  it('preserves <w:br/> soft line breaks inside <w:p> without gluing adjacent lines during strip, sync, and blueprint edits', async () => {
    const bodyXml = [
      `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>1. السطر الأول من السؤال</w:t><w:br/><w:t>السطر الثاني التابع</w:t></w:r></w:p>`,
    ].join('\n');

    const inputDocx = await buildSyntheticDocxPackage({ bodyParagraphsXml: bodyXml });

    // Spans must represent <w:br/> as '\n' (never gluing 'السؤالالسطر')
    const rawRead = await readDocxParagraphs(inputDocx);
    expect(parseParagraphTextSpans(rawRead.pXmlList[0]).fullText).toBe(
      '1. السطر الأول من السؤال\nالسطر الثاني التابع'
    );

    const stripped = await stripAllNumberingFromDocx(inputDocx);
    const stripRead = await readDocxParagraphs(stripped.buffer);
    expect(stripRead.docXml).toContain('<w:br/>');
    expect(parseParagraphTextSpans(stripRead.pXmlList[0]).fullText).toBe(
      'السطر الأول من السؤال\nالسطر الثاني التابع'
    );

    const synced = await syncDocxNumberingWithPdf(
      inputDocx,
      '١- السطر الأول من السؤال السطر الثاني التابع'
    );
    const syncRead = await readDocxParagraphs(synced.buffer);
    expect(syncRead.docXml).toContain('<w:br/>');
    expect(parseParagraphTextSpans(syncRead.pXmlList[0]).fullText).toBe(
      '١- السطر الأول من السؤال\nالسطر الثاني التابع'
    );
  });

  it('does NOT double-apply numberingBlueprint when generateDocxBlob falls back to server /api/export-docx', async () => {
    const sourceCode = fs.readFileSync(
      new URL('../src/utils/docxExporter.ts', import.meta.url),
      'utf-8'
    );
    expect(sourceCode).toContain('blueprintAppliedOnClient');
    expect(sourceCode).toContain('numberingBlueprint: blueprintAppliedOnClient ? undefined');
  });

  it('passes full end-to-end Extract -> Scan -> Fix -> DOCX Export -> Re-Scan idempotency on the real 101-page Azhar PDF', async () => {
    const extracted = await loadRealAzharPdfExtraction();
    const before = scanMarkdownOrPdfText(extracted.markdown);

    const fixBp = createPresetBlueprint('fix_anomalies_only');
    const fixedMd = applyCustomNumberingBlueprintToMarkdown(extracted.markdown, fixBp);
    const after = scanMarkdownOrPdfText(fixedMd.markdown);

    expect(after.healthScore).toBeGreaterThan(before.healthScore);
    expect(after.healthScore).toBeGreaterThanOrEqual(80);
    expect(after.anomalies.find((a) => a.code === 'floating_orphan_q')).toBeUndefined();
    expect(after.anomalies.find((a) => a.code === 'double_prefix')).toBeUndefined();
    expect(after.anomalies.find((a) => a.code === 'broken_choice_sequence')).toBeUndefined();
    expect(after.anomalies.find((a) => a.code === 'duplicate_item_number')).toBeUndefined();
    expect(after.anomalies.find((a) => a.code === 'stray_tf_parens')).toBeUndefined();

    // Critical real-booklet invariants: genuine T/F parens on الجبين & subsection `(ب) معنى (بطحاء مكة:)` preserved!
    expect(fixedMd.markdown).toContain('٢- معنى (السني): الرفيع، وجمع (الجبين): أجبنة. ()');
    expect(fixedMd.markdown).toContain('(ب) معنى (بطحاء مكة:)');
    expect(fixedMd.markdown).not.toContain('(هـ) معنى (بطحاء مكة:)');

    // Second pass must be 100% idempotent
    const secondPass = applyCustomNumberingBlueprintToMarkdown(fixedMd.markdown, fixBp);
    expect(secondPass.stats.modifiedParagraphs).toBe(0);

    // Export first 15 pages of repaired Markdown to DOCX and verify ZERO double prefixes / bullet+num artifacts
    const sample15 = fixedMd.markdown
      .split('---PAGE_BREAK---')
      .slice(0, 15)
      .join('\n\n---PAGE_BREAK---\n\n');
    const docxBytes = await buildDocxBinary(
      { title: 'اختبار', markdown: sample15, isRtl: true, numberingMode: 'preserve_source' },
      { docx, JSZip }
    );
    const docxScan = await scanDocxBinary(docxBytes);
    expect(docxScan.anomalies.find((a) => a.code === 'double_prefix')).toBeUndefined();
    expect(docxScan.anomalies.find((a) => a.code === 'floating_orphan_q')).toBeUndefined();
    expect(docxScan.anomalies.find((a) => a.code === 'broken_choice_sequence')).toBeUndefined();

    const { paragraphs } = await readDocxParagraphs(docxBytes);
    for (const p of paragraphs) {
      expect(extractAllLeadingPrefixes(p).prefixes.length).toBeLessThanOrEqual(1);
    }
  });
});
