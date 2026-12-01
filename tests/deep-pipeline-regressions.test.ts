import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { StrictQAGatesEngine } from '../src/utils/strictQAGatesEngine';
import { cleanTextWithEngine } from '../shared/textCleanerEngine';
import { TextProcessor } from '../shared/textProcessor';
import { documentStructuralAuditor } from '../src/utils/documentStructuralAuditor';
import {
  normalizeExamPoetryAndAyahFormattingCore,
  runFullRefinementPipeline,
} from '../shared/arabicPipelineCore.js';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import {
  extractSourceOutline,
  buildDeterministicPlan,
  deterministicExtractFromChunk,
  assembleCompilationDocument,
  applyDeterministicRefinement,
} from '../shared/smartCompilerCore';
import { runMicroscopicAudit } from '../src/utils/microscopicAuditEngine';
import { generateBatchZipBlob } from '../src/utils/batchZipExporter';
import { extractPdfStructure } from '../server/services/pdfStructureExtractor';

describe('Deep Pipeline & Bilingual Typography Regressions', () => {
  it('StrictQAGatesEngine preserves Arabic poetry *** and wide-gap separators while cleaning prose double spaces', () => {
    const input = [
      'قِفَا  نَبْكِ  مِنْ ذِكْرَى   ***   بِسِقْطِ اللِّوَى',
      'ألا أيها الليل الطويل\tبصبح وما الإصباح',
      'شرح    البيت    الأول.',
    ].join('\n');

    const report = StrictQAGatesEngine.auditAndRepair(input);
    expect(report.repairedText).toContain('   ***   بِسِقْطِ اللِّوَى');
    expect(report.repairedText).toContain('ألا أيها الليل الطويل\tبصبح وما الإصباح');
    expect(report.repairedText).toContain('شرح البيت الأول.');
  });

  it('TextCleanerEngine & TextProcessor keep two-hemistich Arabic poetry while formatting tab-delimited tables', () => {
    const poetry = 'أَرَاكَ عَصِيَّ الدَّمْعِ شِيمَتُكَ الصَّبْرُ\tأَمَا لِلْهَوَى نَهْيٌ عَلَيْكَ وَلَا أَمْرُ';
    const table = [
      'الكلمة\tالإعراب\tالعلامة',
      'العلمُ\tمبتدأ\tالضمة',
      'نورٌ\tخبر\tالضمة',
    ].join('\n');

    const cleanedPoetry = cleanTextWithEngine(`${poetry}\n\n${table}`);
    expect(cleanedPoetry.cleanedText).toContain(
      'أَرَاكَ عَصِيَّ الدَّمْعِ شِيمَتُكَ الصَّبْرُ   ***   أَمَا لِلْهَوَى نَهْيٌ عَلَيْكَ وَلَا أَمْرُ'
    );
    expect(cleanedPoetry.cleanedText).toContain('| الكلمة | الإعراب | العلامة |');

    const proc = new TextProcessor();
    const procRes = proc.clean(poetry);
    expect(procRes.processedText).toContain('   ***   ');
    expect(procRes.processedText).not.toContain('| --- |');
  });

  it('documentStructuralAuditor does not hijack Arabic exam questions (١) ...؟ into bottom footnotes', async () => {
    const examMd = [
      '## الامتحان الأول: النحو',
      '',
      '(١) ما إعراب كلمة <u>المتفوقون</u> في الجملة السابقة؟',
      '(١) هو امرؤ القيس بن حجر الكندي.',
      '(٢) استخرج من الفقرة بدلاً وبين نوعه؟',
    ].join('\n');

    const { repairedMarkdown } = await documentStructuralAuditor(examMd);
    expect(repairedMarkdown).toContain('(١) ما إعراب كلمة <u>المتفوقون</u> في الجملة السابقة؟');
    expect(repairedMarkdown).toContain('(٢) استخرج من الفقرة بدلاً وبين نوعه؟');
    expect(repairedMarkdown).toContain('[^1]: (1) هو امرؤ القيس بن حجر الكندي.');
  });

  it('arabicPipelineCore handles compound Arabic ordinals, bold headings, en/em-dashes, and multi-line ayahs', () => {
    const raw = [
      '**السؤال الحادي عشر: الأدب**',
      'قال تعالى: ﴿يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ',
      'وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ﴾ (11).',
      'س – ما سمات الشعر في العصر العباسي؟ أ- السهولة ب- الجدة ج- العمق د- الوضوح',
    ].join('\n');

    const { markdown } = runFullRefinementPipeline(raw);
    expect(markdown).toContain('﴿يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ﴾ 11.');
    expect(markdown).toContain('أ- السهولة\nب- الجدة\nج- العمق\nد- الوضوح');

    const secondExam = normalizeExamPoetryAndAyahFormattingCore(
      'الامتحان الأول\nس١: أجب\n\nالامتحان السابع عشر\nس١: أجب'
    );
    expect(secondExam).toContain('---PAGE_BREAK---\n\nالامتحان السابع عشر');
  });

  it('preserves ---PAGE_BREAK--- newlines when the next page begins with a combining diacritic and never leaks literal PAGE_BREAK into DOCX XML', async () => {
    const gluedDiacriticBreak = [
      'الصفحة الأولى: نص صحيح واضح.',
      '',
      '---PAGE_BREAK---',
      '',
      '\u065Aالصفحة الثانية تبدأ بحركة عارضة.',
      '3)المتشابهات في سورة البقرة فقط.',
    ].join('\n');

    const refined = runFullRefinementPipeline(gluedDiacriticBreak);
    expect(refined.markdown).toContain('---PAGE_BREAK---\n\n\u065Aالصفحة الثانية');

    const docBuf = await buildDocxBinary(
      {
        title: 'اختبار فواصل الصفحات',
        markdown: 'سطر أول\n\n---PAGE_BREAK---\u065Aسطر ثاني\n\n3)المتشابهات في سورة البقرة',
        isRtl: true,
      },
      { docx, JSZip }
    );
    const zip = await JSZip.loadAsync(docBuf);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(docXml).not.toContain('PAGE_BREAK');
    expect(docXml).toContain('<w:br w:type="page"/>');
    expect(docXml).toContain('3)');
    expect(docXml).toContain('المتشابهات في سورة البقرة');
  });

  it('typographyDocxCore emits RTL bidiVisual tables, readable uniform question sizing, <u> runs, and poetry table rows', async () => {
    const markdown = [
      '## السؤال السابع عشر: القواعد والنصوص',
      '',
      '**س١: أعرب ما تحته خط في الجملة الآتية:** يرفعُ الله <u>المخلصين</u> قدراً.',
      '',
      'أ- فاعل مرفوع',
      'ب– مفعول به منصوب',
      '',
      'قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ   ***   بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ',
      '',
      '| الشاعر | العصر | البيت |',
      '| --- | --- | --- |',
      '| شوقي | الحديث | نص تجريبي |',
    ].join('\n');

    const binary = await buildDocxBinary(
      {
        title: 'نموذج امتحان شامل',
        markdown,
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(binary);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(docXml).toContain('<w:bidiVisual');
    expect(docXml).toContain('<w:u ');
    expect(docXml).toContain('المخلصين');
    expect(docXml).toContain('قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ');
    expect(docXml).toContain('بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ');
    // Must not leave unbalanced literal ** asterisks around question stem
    expect(docXml).not.toContain('**س١');
  });

  it('smartCompilerCore handles compound Arabic ordinals (السابع عشر), deduplicates questions, and strips HTML tags in outline headings', () => {
    const md1 = [
      '## <u>الدرس الحادي عشر</u>: التمييز',
      '',
      'السؤال الأول: ما هو التمييز؟',
      'السؤال السابع عشر: أعرب كلمة <u>العلم</u>؟',
    ].join('\n');

    const md2 = [
      '## <u>الدرس الثاني عشر</u>: التمييز',
      '',
      'السؤال السابع عشر: أعرب كلمة <u>العلم</u>؟',
    ].join('\n');

    const out1 = extractSourceOutline(md1, 1);
    const out2 = extractSourceOutline(md2, 1);
    expect(out1.outline[0].heading).toBe('الدرس الحادي عشر: التمييز');
    expect(out1.outline[0].heading).not.toContain('<u>');

    const plan = buildDeterministicPlan('اجمع الأسئلة في بنك أسئلة موحد بدون تكرار', 'deduplicate_bank', [
      { id: 's1', title: 'امتحان 2023', fileName: 'exam_2023.pdf', totalPages: 1, ...out1 },
      { id: 's2', title: 'امتحان 2024', fileName: 'exam_2024.pdf', totalPages: 1, ...out2 },
    ]);

    const b1 = deterministicExtractFromChunk(md1, plan.sourceDirectives[0], 'امتحان 2023', 0);
    const b2 = deterministicExtractFromChunk(md2, plan.sourceDirectives[1], 'امتحان 2024', 0);
    const assembled = assembleCompilationDocument(plan, [b1, b2]);
    expect(assembled.repetitionStats.consolidatedBankDuplicatesCount).toBeGreaterThanOrEqual(1);

    const refined = applyDeterministicRefinement(
      '## 2022\nس١\n---PAGE_BREAK---\n## 2024\nس١',
      'رتب الامتحانات من الأحدث للأقدم'
    );
    expect(refined.applied).toBe(true);
    expect(refined.updatedMarkdown.indexOf('2024')).toBeLessThan(refined.updatedMarkdown.indexOf('2022'));
  });

  it('microscopicAuditEngine accurately counts س/السؤال/(١٠)/أ) questions and ignores [^id]: footnote definitions', () => {
    const source = [
      'س١: اذكر أركان التشبيه؟',
      'السؤال الثاني: ما أنواع الاستعارة؟',
      '(١٠) بين سر الجمال[^١].',
      'أ) التوضيح',
    ].join('\n');

    const target = [source, '', '[^١]: مصدر بلاغي معتمد.'].join('\n');

    const audit = runMicroscopicAudit(source, target);
    expect(audit.summary.questionsDetectedInSource).toBe(4);
    expect(audit.summary.questionsPreservedInTarget).toBe(4);
    expect(audit.summary.footnotesCount).toBe(1);
  });

  it('batchZipExporter deduplicates collision filenames cleanly so no DOCX overwrites another', async () => {
    const fakeResult = (markdown: string) => ({
      title: 'اختبار',
      markdown,
      plainText: markdown,
      textDirection: 'rtl' as const,
      hasArabicText: true,
      hasMath: false,
      totalPages: 1,
      processingTimeMs: 100,
    });

    const { blob, validCount } = await generateBatchZipBlob(
      [
        {
          id: '1',
          file: new File(['a'], 'exam.pdf'),
          type: 'pdf',
          name: 'exam.pdf',
          size: 10,
          status: 'done',
          progressPercentage: 100,
          result: fakeResult('المحتوى الأول'),
        },
        {
          id: '2',
          file: new File(['b'], 'EXAM.pdf'),
          type: 'pdf',
          name: 'EXAM.pdf',
          size: 10,
          status: 'done',
          progressPercentage: 100,
          result: fakeResult('المحتوى الثاني'),
        },
      ],
      { onlyWord: false, includeMarkdown: true, includeText: true }
    );

    expect(validCount).toBe(2);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const rootDocxFiles = Object.keys(zip.files).filter((k) => k.endsWith('.docx'));
    expect(rootDocxFiles).toContain('exam.docx');
    expect(rootDocxFiles).toContain('EXAM (2).docx');
    expect(zip.file('ملفات_نصية_Markdown/exam.md')).toBeTruthy();
    expect(zip.file('ملفات_نصية_Markdown/EXAM (2).md')).toBeTruthy();
  });

  it('extractPdfStructure extracts underlined words and RTL column order from a real PDF without crashing', async () => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595, 842]);
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // Draw bordered 2-column coordinate headers & rows (right col higher X, left col lower X)
    page.drawText('HeaderRight', { x: 380, y: 760, size: 12, font });
    page.drawText('HeaderLeft', { x: 120, y: 760, size: 12, font });
    page.drawText('ValueRight', { x: 380, y: 735, size: 12, font });
    page.drawText('ValueLeft', { x: 120, y: 735, size: 12, font });

    // Vertical divider between columns + horizontal line so grid support is detected
    page.drawLine({ start: { x: 300, y: 775 }, end: { x: 300, y: 725 }, thickness: 1 });
    page.drawLine({ start: { x: 90, y: 750 }, end: { x: 500, y: 750 }, thickness: 1 });

    // Extra underlined word below
    page.drawText('Explain grammar target word carefully in class', { x: 80, y: 660, size: 12, font });
    page.drawLine({ start: { x: 205, y: 657 }, end: { x: 245, y: 657 }, thickness: 1 });

    const bytes = await pdfDoc.save();
    const res = await extractPdfStructure(Buffer.from(bytes));

    expect(res.totalPages).toBe(1);
    expect(res.hasDigitalText).toBe(true);
    expect(res.pages[0].underlinedPhrases.some((p) => p.includes('word'))).toBe(true);
    expect(res.pages[0].markdownText).toContain('<u>');
  });
});
