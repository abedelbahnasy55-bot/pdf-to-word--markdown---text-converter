import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as docx from 'docx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { buildDocxBinary } from '../shared/typographyDocxCore';
import {
  deglueArabicBoundariesCore,
  normalizeMarkdownTablesCore,
  runFullRefinementPipeline,
} from '../shared/arabicPipelineCore';
import { extractPdfStructure } from '../server/services/pdfStructureExtractor';
import { BackgroundJobManager, MAX_SERVER_UPLOAD_BYTES } from '../server/backgroundJobManager';
import { auditAndRestructureLayout } from '../src/utils/layoutIntegrityCore';
import { applyVerifiedUnderlinesToPageText, normalizeCombiningUnderlines } from '../server/pdfUnderlineExtractor';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('1. RTL OOXML Table & Fine Typography Regression Suite', () => {
  it('emits <w:bidiVisual/>, fixed DXA layout totaling 9890 twips, proportional widths, and :----: center alignment', async () => {
    const markdown = [
      '# اختبار الجداول والتنسيق المتقن',
      '',
      '| م | المصطلح النحوي | الشرح والتفصيل الكامل مع الأمثلة التوضيحية |',
      '| --- | :---: | --- |',
      '| 1 | المبتدأ | اسم مرفوع متجرد عن العوامل اللفظية غير الزائدة<br>ويأتي غالباً في بداية الجملة الاسمية |',
      '| 2 | الخبر | الجزء المتم الفائدة مع المبتدأ في الجملة |',
      '',
      '- البند الرئيسي الأول',
      '  - البند الفرعي المتداخل',
    ].join('\n');

    const buf = await buildDocxBinary(
      {
        title: 'اختبار التنسيق المتقن',
        markdown,
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')!.async('string');

    // Genuine RTL table properties
    expect(docXml).toContain('<w:bidiVisual/>');
    expect(docXml).toContain('<w:tblLayout w:type="fixed"/>');
    expect(docXml).toMatch(/<w:tblW\b[^>]*w:w="9890"[^>]*w:type="dxa"|<w:tblW\b[^>]*w:type="dxa"[^>]*w:w="9890"/);

    // Extract tblGrid widths and verify they match 9890 and increase proportionally for wider columns
    const gridMatches = [...docXml.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(gridMatches.length).toBe(3);
    expect(gridMatches.reduce((a, b) => a + b, 0)).toBe(9890);
    expect(gridMatches[2]).toBeGreaterThan(gridMatches[0]);

    // Centered separator (:---:) emits <w:jc w:val="center"/>
    expect(docXml).toContain('<w:jc w:val="center"/>');

    // Multi-line <br> in cell splits cleanly into multiple paragraphs inside <w:tc> without leaking <br>
    expect(docXml).not.toContain('__DOCX_CELL_BR__');
    expect(docXml).toContain('ويأتي غالباً في بداية الجملة الاسمية');

    // Page footer exists in OOXML footer1.xml
    const footerFile = zip.file('word/footer1.xml');
    expect(footerFile).not.toBeNull();
    const footerXml = await footerFile!.async('string');
    expect(footerXml).toContain('PAGE');
    expect(footerXml).toContain('NUMPAGES');
  });

  it('escapes pipes correctly inside normalizeMarkdownTablesCore and preserves alignment markers', () => {
    const ragged = [
      '| أ | ب | ج |',
      '| :--- | :---: | ---: |',
      '| عنصر \\| أول | وسط |',
    ].join('\n');

    const normalized = normalizeMarkdownTablesCore(ragged);
    expect(normalized).toContain('| :--- | :---: | ---: |');
    expect(normalized).toContain('| عنصر \\| أول | وسط |  |');
  });
});

describe('2. Morphological Arabic Boundary Degluing & Pipeline Fidelity', () => {
  it('splits unambiguous Arabic words glued onto definite article "ال..." and Taa Marbuta / Alif Maqsura boundaries', () => {
    const glued = [
      'مادةالنحو فيالكتاب ومكتوبة علىالأرض.',
      'هذه شروطالبيع وحكمالصلاة.',
      'كلمة تنتهي بى علىمكتب أو قضىالأمر.',
      'هذاالمثال يوضح تعريفالفعل وإعرابالمفعول.',
      'اتفق علماءالأمة على قواعدالنحو و مسائل الفقه وإعراب أسماءالإشارة.',
    ].join('\n');

    const cleaned = deglueArabicBoundariesCore(glued);
    expect(cleaned).toContain('مادة النحو');
    expect(cleaned).toContain('في الكتاب');
    expect(cleaned).toContain('على الأرض');
    expect(cleaned).toContain('شروط البيع');
    expect(cleaned).toContain('وحكم الصلاة');
    expect(cleaned).toContain('قضى الأمر');
    expect(cleaned).toContain('هذا المثال');
    expect(cleaned).toContain('تعريف الفعل');
    expect(cleaned).toContain('وإعراب المفعول');
    expect(cleaned).toContain('علماء الأمة');
    expect(cleaned).toContain('قواعد النحو');
    expect(cleaned).toContain('أسماء الإشارة');
  });

  it('strictly preserves genuine Arabic words that happen to contain similar substrings plus URLs & tags', () => {
    const authenticWords =
      'معالجة البيانات مهمة، ولا تحتال في سؤال الطالب منال وبلال عن شهر شوال وجميعالأعمال في <mark>فيالكتاب</mark> https://example.com/فيالكتاب';
    const cleaned = deglueArabicBoundariesCore(authenticWords);

    expect(cleaned).toContain('معالجة');
    expect(cleaned).toContain('تحتال');
    expect(cleaned).toContain('سؤال');
    expect(cleaned).toContain('منال');
    expect(cleaned).toContain('بلال');
    expect(cleaned).toContain('شوال');
    expect(cleaned).toContain('وجميع الأعمال');
    expect(cleaned).toContain('https://example.com/فيالكتاب');
  });

  it('still repairs glued table headers before degluing in full pipeline', () => {
    const raw = 'خطة القسم الأدبياالفترة الزمنيةاالموضوعات\nشرحالدرس فيالكتاب.';
    const res = runFullRefinementPipeline(raw);
    expect(res.markdown).toContain('| خطة القسم الأدبي | الفترة الزمنية | الموضوعات |');
    expect(res.markdown).toContain('شرح الدرس في الكتاب.');
  });
});

describe('3. Coordinate-Aware PDF Structure Extractor & Multi-Column Table Geometry', () => {
  it('extracts multi-column tables and underlined phrases from a digital PDF in one unified pass', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([600, 800]);

    // Draw a heading and paragraph with vector underline under "Syntax"
    page.drawText('Document Structure & Table Test', { x: 60, y: 740, size: 16, font });
    page.drawText('Analyze the underlined word: Syntax carefully in prose.', { x: 60, y: 700, size: 12, font });
    page.drawLine({
      start: { x: 222, y: 697 },
      end: { x: 262, y: 697 },
      thickness: 1.2,
      color: rgb(0, 0, 0),
    });

    // Draw a 3-column aligned table at lower Y coordinates
    const rows = [
      ['Column A', 'Column B', 'Column C'],
      ['Alpha', 'Beta', 'Gamma'],
      ['One', 'Two', 'Three'],
    ];
    let y = 620;
    for (const r of rows) {
      page.drawText(r[0], { x: 70, y, size: 11, font });
      page.drawText(r[1], { x: 230, y, size: 11, font });
      page.drawText(r[2], { x: 400, y, size: 11, font });
      y -= 24;
    }

    const bytes = Buffer.from(await pdfDoc.save());
    const extracted = await extractPdfStructure(bytes);

    expect(extracted.hasDigitalText).toBe(true);
    expect(extracted.totalPages).toBe(1);
    expect(extracted.pages[0].tableCount).toBeGreaterThanOrEqual(1);
    expect(extracted.pages[0].markdownText).toContain('| Column A | Column B | Column C |');
    expect(extracted.pages[0].markdownText).toContain('| Alpha | Beta | Gamma |');
  });

  it('keeps bordered table intact across a sparse 1-cell continuation row', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([600, 800]);

    // Draw bordered grid lines (3 columns)
    for (const vx of [50, 200, 380, 540]) {
      page.drawLine({
        start: { x: vx, y: 500 },
        end: { x: vx, y: 650 },
        thickness: 1,
        color: rgb(0, 0, 0),
      });
    }
    page.drawLine({ start: { x: 50, y: 640 }, end: { x: 540, y: 640 }, thickness: 1, color: rgb(0, 0, 0) });

    page.drawText('Term', { x: 70, y: 620, size: 11, font });
    page.drawText('Meaning', { x: 220, y: 620, size: 11, font });
    page.drawText('Notes', { x: 400, y: 620, size: 11, font });

    page.drawText('Noun', { x: 70, y: 590, size: 11, font });
    page.drawText('Person or place', { x: 220, y: 590, size: 11, font });
    page.drawText('Primary', { x: 400, y: 590, size: 11, font });

    // Sparse row inside bordered grid (only middle column filled)
    page.drawText('Extended', { x: 220, y: 560, size: 11, font });

    page.drawText('Verb', { x: 70, y: 530, size: 11, font });
    page.drawText('Action', { x: 220, y: 530, size: 11, font });
    page.drawText('Tense', { x: 400, y: 530, size: 11, font });

    const bytes = Buffer.from(await pdfDoc.save());
    const extracted = await extractPdfStructure(bytes);
    expect(extracted.pages[0].tableCount).toBe(1);
    expect(extracted.pages[0].markdownText).toContain('|  | Extended |  |');
    expect(extracted.pages[0].markdownText).toContain('| Verb | Action | Tense |');
  });
});

describe('4. High-Capacity Resumable Chunked Upload Lifecycle', () => {
  it('supports upload capacities well beyond 28 MB (up to 1 GB) and reassembles disk chunks cleanly', async () => {
    expect(MAX_SERVER_UPLOAD_BYTES).toBeGreaterThanOrEqual(1024 * 1024 * 1024);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'chunked-upload-test-'));
    tempDirs.push(tmpRoot);

    const pdfDoc = await PDFDocument.create();
    const p = pdfDoc.addPage();
    p.drawText('Chunked PDF upload verification document with sufficient digital content.');
    const pdfBuffer = Buffer.from(await pdfDoc.save());

    const manager = new BackgroundJobManager(tmpRoot, () => ({} as any));
    const partSize = Math.ceil(pdfBuffer.byteLength / 3);
    const totalChunks = 3;

    const session = manager.initUploadSession({
      fileName: 'كتاب_كبير_مدمج.pdf',
      fileSize: pdfBuffer.byteLength,
      mimeType: 'application/pdf',
      direction: 'rtl',
      totalChunks,
    });
    expect(session.uploadId).toMatch(/^up_/);

    let offset = 0;
    for (let i = 0; i < totalChunks; i++) {
      const slice = pdfBuffer.subarray(offset, Math.min(pdfBuffer.byteLength, offset + partSize));
      const res = manager.appendUploadChunk(session.uploadId, i, slice, offset);
      expect(res.chunkIndex).toBe(i);
      offset += slice.byteLength;
    }

    const job = manager.completeUploadSession(session.uploadId);
    expect(job.id).toMatch(/^job_/);
    expect(job.fileName).toBe('كتاب_كبير_مدمج.pdf');
    expect(job.fileSize).toBe(pdfBuffer.byteLength);

    // Reassembled source.bin on disk matches exact original PDF bytes
    const storedBytes = fs.readFileSync(path.join(tmpRoot, '.jobs', job.id, 'source.bin'));
    expect(storedBytes.equals(pdfBuffer)).toBe(true);

    // Reject negative or out-of-bounds offsets
    expect(() =>
      manager.appendUploadChunk(session.uploadId, 0, Buffer.from('bad'), -10)
    ).toThrow();
    expect(() =>
      manager.appendUploadChunk(
        session.uploadId,
        0,
        Buffer.from('bad'),
        MAX_SERVER_UPLOAD_BYTES
      )
    ).toThrow();

    // Pause/delete before worker touches mocked client
    expect(manager.deleteJob(job.id)).toBe(true);
    manager.shutdown();
  });
});

describe('5. Inline Run Fidelity, Parenthesized Lists, Justified Prose Guard & Escaped Pipes', () => {
  it('preserves square brackets [انظر: المغني], standalone *, poetry ***, $50, parenthesized lists (١), and escaped pipes in DOCX', async () => {
    const markdown = [
      '# اختبار الدقة المطبعية الشاملة',
      '',
      'قال الفقيه [انظر: المغني ٣/١٢] إن السعر $50 والنسبة 2 * 3 كما ورد في البيت:',
      '',
      'إذا كنت في حاجة مرسلا   ***   فأرسل حكيما ولا توصه',
      '',
      '(١) الشرط الأول في صحة البيع.',
      '(أ) الفرع الثاني للتدقيق.',
      '',
      'فقرة تحتوي على فاصل مهرب \\| داخل النص العادي.',
      '',
      '| Item | Amount |',
      '| :--- | ---: |',
      '| Book | 125.50 |',
    ].join('\n');

    const buf = await buildDocxBinary(
      {
        title: 'اختبار الدقة الشاملة',
        markdown,
        isRtl: true,
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(docXml).toContain('[انظر: المغني ٣/١٢]');
    expect(docXml).toContain('$50');
    expect(docXml).toContain('2 * 3');
    expect(docXml).toContain('✦');
    expect(docXml).toContain('(١)');
    expect(docXml).toContain('(أ)');
    expect(docXml).toContain('فاصل مهرب | داخل النص العادي.');
    // Right-aligned English numeric cell (---:) inside LTR row emits <w:jc w:val="right"/>
    expect(docXml).toContain('<w:jc w:val="right"/>');
  });

  it('rejects justified prose lines with drifted ~19pt gaps so they do not become false Markdown tables', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([600, 800]);

    // Line 1 with an 19pt justified space around x=200
    page.drawText('This sentence has justified', { x: 60, y: 700, size: 12, font });
    page.drawText('spacing across the line.', { x: 220, y: 700, size: 12, font });
    // Line 2 with an 19pt justified space at a different X (~340)
    page.drawText('Another line of normal prose continues', { x: 60, y: 680, size: 12, font });
    page.drawText('smoothly here.', { x: 340, y: 680, size: 12, font });

    // Plus punctuation separated slightly by PDF kerning box
    page.drawText('Check punctuation', { x: 60, y: 650, size: 12, font });
    page.drawText('.', { x: 162, y: 650, size: 12, font });

    const bytes = Buffer.from(await pdfDoc.save());
    const extracted = await extractPdfStructure(bytes);

    expect(extracted.pages[0].tableCount).toBe(0);
    expect(extracted.pages[0].markdownText).not.toContain('| --- |');
    expect(extracted.pages[0].markdownText).toContain('Check punctuation.');
  });

  it('preserves escaped pipes in layoutIntegrityCore and per-page underline alignment', async () => {
    const res = await auditAndRestructureLayout('| البند | الوصف |\n| البند \\| أ | تفصيل \\| مهم |');
    expect(res.restructuredMarkdown).toContain('| البند \\| أ | تفصيل \\| مهم |');

    // Simulating cover page (empty p=1) + content page (p=2) underline preservation
    const pagesText: Record<string, string> = { '1': '', '2': 'أعرب كلمة العلم في الجملة.' };
    const detected = [{ pageNumber: 1, underlinedPhrases: [] }, { pageNumber: 2, underlinedPhrases: ['العلم'] }];
    const byPage = new Map<number, string[]>(detected.map((d) => [d.pageNumber, d.underlinedPhrases]));
    const p2 = applyVerifiedUnderlinesToPageText(normalizeCombiningUnderlines(pagesText['2']), byPage.get(2) || [], false);
    expect(p2).toContain('<u>العلم</u>');
  });
});
