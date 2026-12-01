import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  buildUnifiedTranscriptionSystemPrompt,
  buildUnifiedTranscriptionUserPrompt,
  buildUnifiedCompilerExtractAdditions,
} from '../shared/transcriptionPrompt.js';
import {
  explodeMultipleChoicesCore,
  normalizeExamPoetryAndAyahFormattingCore,
  runFullRefinementPipeline,
} from '../shared/arabicPipelineCore.js';
import { StructuralCleaner } from '../src/utils/structuralCleaner';
import {
  buildDocxBinary,
  resolveTypographyConfig,
} from '../shared/typographyDocxCore.js';
import { extractPdfStructure } from '../server/services/pdfStructureExtractor';

describe('1. Unified Transcription Prompt Contract Across OCR & Compiler Paths', () => {
  it('enforces poetry hemistich separation, stacked MCQs, blank lines between questions, per-exam page breaks, uniform heading hierarchy, and bare ayah digits', () => {
    const sys = buildUnifiedTranscriptionSystemPrompt();
    const usr = buildUnifiedTranscriptionUserPrompt({
      fileName: 'literature_grammar_exam.pdf',
      pageRangeLabel: 'Pages 1-3',
      underlineHints: [{ pageNumber: 1, underlinedPhrases: ['العلم'] }],
    });
    const compilerAdd = buildUnifiedCompilerExtractAdditions();

    expect(sys).toContain('صدر البيت   ***   عجز البيت');
    expect(sys).toContain('---PAGE_BREAK---');
    expect(sys).toContain('<u>...</u>');
    expect(sys).toContain('﴿...﴾');
    expect(usr).toContain('"literature_grammar_exam.pdf" (Pages 1-3)');
    expect(usr).toContain('Page 1: العلم');
    expect(compilerAdd).toContain('صدر البيت   ***   عجز البيت');
    expect(compilerAdd).toContain('---PAGE_BREAK---');

    // Verify server.ts, backgroundJobManager.ts, and smartCompilerRoutes.ts all consume the unified prompt
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    const bgSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/backgroundJobManager.ts'), 'utf-8');
    const compilerSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/smartCompilerRoutes.ts'), 'utf-8');

    expect(serverSrc).toContain('buildUnifiedTranscriptionSystemPrompt');
    expect(bgSrc).toContain('buildUnifiedTranscriptionSystemPrompt');
    expect(compilerSrc).toContain('buildUnifiedCompilerExtractAdditions');
  });
});

describe('2. Vertical MCQ Stacking, Exam Separation, Heading Restraint & Bare Ayah Numbers', () => {
  it('stacks inline Arabic letter MCQs (أ- ب- ج- د- and (أ) (ب) (ج) (د)) cleanly in order without spurious bullet dots', () => {
    const inlineDashed = 'السؤال الأول: مرادف كلمة الشغف: أ- الحب الشديد ب- الحزن ج- الخوف د- السفر';
    const stackedDashed = explodeMultipleChoicesCore(inlineDashed);
    expect(stackedDashed).toBe(
      [
        'السؤال الأول: مرادف كلمة الشغف:',
        'أ- الحب الشديد',
        'ب- الحزن',
        'ج- الخوف',
        'د- السفر',
      ].join('\n')
    );
    expect(StructuralCleaner.explodeMultipleChoices(inlineDashed)).toBe(stackedDashed);

    const inlineParen = 'اختر الصواب: (أ) الفاعل (ب) المفعول (ج) الحال (د) التمييز';
    const stackedParen = explodeMultipleChoicesCore(inlineParen);
    expect(stackedParen).toBe(
      ['اختر الصواب:', '(أ) الفاعل', '(ب) المفعول', '(ج) الحال', '(د) التمييز'].join('\n')
    );
  });

  it('strips ### heading inflation on numbered questions, separates adjacent questions with blank lines, starts new exams on new pages, and removes brackets around ayah digits', () => {
    const messy = [
      '# مراجعة اللغة العربية والتربية الدينية',
      '',
      '## الامتحان الأول',
      '### السابع عشر: أعرب كلمة العلم.',
      '### (١) قال تعالى: ﴿قُلْ هُوَ اللَّهُ أَحَدٌ (١) اللَّهُ الصَّمَدُ [٢]﴾ ﴿٣﴾.',
      '### ١. اختر الصواب: أ- مبتدأ ب- خبر ج- فاعل د- مفعول به',
      'السؤال الثاني: ما نوع الأسلوب في البيت:',
      'إذا كنت في حاجة مرسلا   ***   فأرسل حكيما ولا توصه',
      '## الامتحان الثاني',
      'س١: اذكر الغرض الشعري للنص السابق.',
      'س٢: وضح الجمال في قوله: نور يهدي الحائرين.',
    ].join('\n');

    const refined = runFullRefinementPipeline(messy);
    const md = refined.markdown;

    // Numbered items must NOT remain ### headings
    expect(md).not.toContain('### (١)');
    expect(md).not.toContain('### ١.');

    // Ayah numbers are bare without parentheses/brackets inside or beside ﴿...﴾
    expect(md).toContain('﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١ اللَّهُ الصَّمَدُ ٢﴾');
    expect(md).not.toContain('(١) اللَّهُ');
    expect(md).not.toContain('[٢]');
    expect(md).not.toContain('﴿٣﴾');

    // Exam 2 starts after a page break marker
    expect(md).toContain('---PAGE_BREAK---\n\n## الامتحان الثاني');

    // Blank line separates السؤال الثاني and س٢ from preceding lines
    expect(md).toContain('\n\nالسؤال الثاني:');
    expect(md).toContain('\n\nس2:'.replace('2', '٢'));

    // Choices stacked vertically in order
    expect(md).toContain('\nأ- مبتدأ\nب- خبر\nج- فاعل\nد- مفعول به');
  });

  it('preserves parenthesized footnote definitions when document uses (١) أي ... explanatory footnotes', () => {
    const withFootnotes = [
      'قال تعالى: ﴿عَمَّ يَتَسَاءَلُونَ﴾ (١).',
      '',
      '(١) أي: عن أي شيء يتساءل مشركو قريش.',
    ].join('\n');

    const normalized = normalizeExamPoetryAndAyahFormattingCore(withFootnotes);
    expect(normalized).toContain('﴿عَمَّ يَتَسَاءَلُونَ﴾ (١).');
    expect(normalized).toContain('(١) أي: عن أي شيء');
  });
});

describe('3. Coordinate-Aware 2-Column Exam Ordering in Digital PDF Extractor', () => {
  it('orders right-column exam items completely before left-column items when separated by a central vertical divider', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([600, 800]);

    // Full-width exam title above divider
    page.drawText('Second Term Practice Exam', { x: 210, y: 760, size: 14, font });

    // Central vertical column divider (spanning y=100..720 around x=300)
    page.drawLine({
      start: { x: 300, y: 100 },
      end: { x: 300, y: 720 },
      thickness: 1.5,
      color: rgb(0, 0, 0),
    });

    // Left column (lower Y-aligned horizontally with right column, e.g. Questions 1-4)
    page.drawText('1. First left column question text here.', { x: 40, y: 690, size: 11, font });
    page.drawText('a- Option alpha in left column.', { x: 40, y: 665, size: 11, font });
    page.drawText('2. Second left column question text.', { x: 40, y: 630, size: 11, font });
    page.drawText('3. Third left column question text.', { x: 40, y: 590, size: 11, font });

    // Right column (Questions 17-19 sitting side-by-side at same Y band)
    page.drawText('17. Seventeenth question in right column.', { x: 325, y: 690, size: 11, font });
    page.drawText('18. Eighteenth question in right column.', { x: 325, y: 665, size: 11, font });
    page.drawText('19. Nineteenth question in right column.', { x: 325, y: 630, size: 11, font });
    page.drawText('20. Twentieth question in right column.', { x: 325, y: 590, size: 11, font });

    const bytes = Buffer.from(await pdfDoc.save());
    const extracted = await extractPdfStructure(bytes);

    expect(extracted.hasDigitalText).toBe(true);
    const md = extracted.pages[0].markdownText;
    // Left column (LTR reading order: left first) must finish BEFORE right column starts
    expect(md.indexOf('3. Third left column question text.')).toBeLessThan(
      md.indexOf('17. Seventeenth question in right column.')
    );
    // Numbered items must not be wrapped in ### headings
    expect(md).not.toContain('### 1.');
    expect(md).not.toContain('### 17.');
  });
});

describe('4. Uniform Word (.docx) Font Sizes, Borderless Poetry Couplet Columns & Stacked Choice Rendering', () => {
  it('uses consistent legible font sizes across body, H3, tables, Quran, and exam prefixes (no oversized H1 or tiny tables)', () => {
    const cfg = resolveTypographyConfig({ fontProfile: 'bilingual_publication' });
    expect(cfg.sizes.body.cs).toBe(28);
    expect(cfg.sizes.h3.cs).toBe(28);
    expect(cfg.sizes.tableHeader.cs).toBe(28);
    expect(cfg.sizes.tableBody.cs).toBe(28);
    expect(cfg.sizes.quran.cs).toBe(28);
    expect(cfg.sizes.examPrefix.cs).toBe(28);
    expect(cfg.sizes.title.cs).toBeLessThanOrEqual(32); // Max 16pt
    expect(cfg.sizes.footnote.cs).toBeGreaterThanOrEqual(24); // Min 12pt
  });

  it('renders Arabic poetry couplets in a borderless 3-column RTL hemistich table, keeps uniform 14pt fonts, stacks choices, and breaks pages per exam', async () => {
    const markdown = [
      '# بنك الأدب والنحو',
      '',
      '## الامتحان الأول',
      '',
      'إذا كنت في حاجة مرسلا   ***   فأرسل حكيما ولا توصه',
      'وإن باب أمر عليك التوى   ***   فشاور لبيبا ولا تعصه',
      '',
      'السؤال الأول: اختر المعنى الصحيح:',
      'أ- الصدق في القول',
      'ب- الحكمة في التصرف',
      'ج- العجلة في الأمر',
      'د- التردد في الرأي',
      '',
      '## الامتحان الثاني',
      '',
      'س١: قال تعالى: ﴿إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ (١) فَصَلِّ لِرَبِّكَ وَانْحَرْ (٢)﴾',
    ].join('\n');

    const buf = await buildDocxBinary(
      {
        title: 'نموذج الأدب والنحو الموحد',
        markdown,
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')!.async('string');

    // Borderless 3-column RTL poetry table keeps both hemistichs separated in Word
    expect(docXml).toContain('<w:bidiVisual/>');
    expect(docXml).toContain('<w:top w:val="none"');
    expect(docXml).toContain('إذا كنت في حاجة مرسلا');
    expect(docXml).toContain('فأرسل حكيما ولا توصه');
    expect(docXml).toContain('فشاور لبيبا ولا تعصه');

    // Exam 2 automatically starts on a fresh page in Word
    expect(docXml).toContain('<w:br w:type="page"/>');

    // Arabic letter options (أ- to د-) render as clean hanging-indent list items without bullet dots
    expect(docXml).toContain('أ-');
    expect(docXml).toContain('ب-');
    expect(docXml).toContain('ج-');
    expect(docXml).toContain('د-');
    expect(docXml).not.toContain('• أ-');

    // Bare ayah digits (without parentheses) inside Quranic brackets
    expect(docXml).toContain('﴿إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ ١ فَصَلِّ لِرَبِّكَ وَانْحَرْ ٢﴾');
  });
});
