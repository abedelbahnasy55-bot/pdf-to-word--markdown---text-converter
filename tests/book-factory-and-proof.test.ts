import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as docx from 'docx';
import JSZip from 'jszip';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import { analyzeDocxForStyling } from '../shared/docxStylingCore';
import {
  getPrintPageGeometry,
  paginateAnalysisForProof,
  generatePrintProofHtml,
  toArabicIndicDigits,
} from '../shared/printProofCore';
import { runBookFactoryPipeline } from '../shared/bookFactoryCore';

async function buildSampleChapterDocx(heading: string): Promise<Uint8Array> {
  return buildDocxBinary(
    {
      markdown: `# ${heading}\n\n## الوحدة الأولى: أساليب النحو\n\nقال تعالى: ﴿يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ﴾.\n\nأعرب ما تحته خط: يا <u>خالدُ</u> أقبلْ.\n\n1- 1- سؤال مكرر الترقيم للاختبار.\n\n(أ) إجابة أولى\n(ب) إجابة ثانية\n`,
      title: heading,
    },
    { docx, JSZip }
  );
}

describe('Print Proof & Facing-Pages RTL Pagination Core', () => {
  it('formats Arabic-Indic digits and exposes A4 / B5 geometries accurately', () => {
    expect(toArabicIndicDigits(1)).toBe('١');
    expect(toArabicIndicDigits(24)).toBe('٢٤');
    expect(toArabicIndicDigits(105)).toBe('١٠٥');
    expect(getPrintPageGeometry('A4').widthMm).toBe(210);
    expect(getPrintPageGeometry('B5').widthMm).toBe(176);
  });

  it('paginates analyzed DOCX into recto/verso RTL spreads with mirrored margins', async () => {
    const bytes = await buildSampleChapterDocx('فصل النحو التطبيقي');
    const analysis = await analyzeDocxForStyling(bytes);
    const paginated = paginateAnalysisForProof(analysis, {
      bookTitle: 'كتاب النحو',
      pageFormat: 'B5',
      kitId: 'editorial_book',
    });

    expect(paginated.pages.length).toBeGreaterThanOrEqual(1);
    expect(paginated.spreads.length).toBeGreaterThanOrEqual(1);
    expect(paginated.pages[0].side).toBe('recto_right');
    expect(paginated.pages[0].pageNumber).toBe(1);
  });

  it('generates print-ready standalone RTL HTML proof with @page size, crop marks, and Quran verses', async () => {
    const bytes = await buildSampleChapterDocx('كتاب البلاغة');
    const analysis = await analyzeDocxForStyling(bytes);
    const proof = generatePrintProofHtml(analysis, {
      bookTitle: 'كتاب البلاغة',
      authorLine: 'دار النشر التجريبية',
      pageFormat: 'A4',
      showMarginGuides: true,
      showCropMarks: true,
    });

    expect(proof.pageCount).toBeGreaterThanOrEqual(1);
    expect(proof.html).toContain('dir="rtl"');
    expect(proof.html).toContain('size: 210mm 297mm;');
    expect(proof.html).toContain('crop-tl');
    expect(proof.html).toContain('body-guide');
    expect(proof.html).toContain('quran-verse');
    expect(proof.html).toContain('window.print()');
  });
});

describe('One-Click Book Factory Pipeline Core', () => {
  it('runs numbering fix + styling + audit + IDML + print proof across multiple chapters into a ZIP', async () => {
    const ch1 = await buildSampleChapterDocx('الفصل الأول');
    const ch2 = await buildSampleChapterDocx('الفصل الثاني');

    const result = await runBookFactoryPipeline(
      [
        { fileName: 'chapter_1.docx', docxBuffer: ch1 },
        { fileName: 'chapter_2.docx', docxBuffer: ch2 },
      ],
      {
        bookTitle: 'موسوعة النحو التجريبية',
        authorLine: 'إعداد القسم العلمي',
        kitId: 'editorial_book',
        pageFormat: 'B5',
        includePrintProof: true,
        showMarginGuides: true,
        showCropMarks: true,
      }
    );

    expect(result.chaptersCount).toBe(2);
    expect(result.totalProofPages).toBeGreaterThanOrEqual(2);
    expect(result.chapters.every((c) => c.idmlValid)).toBe(true);
    expect(result.combinedProofHtml).toContain('موسوعة النحو التجريبية');

    const zip = await JSZip.loadAsync(result.zipBuffer);
    const names = Object.keys(zip.files);
    expect(names).toContain('word/01_chapter_1_styled.docx');
    expect(names).toContain('word/02_chapter_2_styled.docx');
    expect(names).toContain('indesign/01_chapter_1.idml');
    expect(names).toContain('indesign/02_chapter_2.idml');
    expect(names).toContain('proof/01_chapter_1_proof.html');
    expect(names).toContain('proof/02_chapter_2_proof.html');
    expect(names).toContain('BOOK_FACTORY_REPORT.json');
    expect(names).toContain('README_AR.txt');
  });
});

describe('MCP Server v3.7.0 Book Factory & Print Proof (stdio JSON-RPC)', () => {
  it('executes run_book_factory and generate_print_proof offline via stdio JSON-RPC', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'book-factory-mcp-'));
    try {
      const ch1Path = path.join(dir, 'ch1.docx');
      const zipOut = path.join(dir, 'factory.zip');
      const proofOut = path.join(dir, 'ch1_proof.html');
      fs.writeFileSync(ch1Path, Buffer.from(await buildSampleChapterDocx('فصل الاختبار')));

      const requests = [
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'generate_print_proof',
            arguments: {
              docx_path: ch1Path,
              output_html_path: proofOut,
              book_title: 'اختبار إثبات الطباعة',
              page_format: 'B5',
              show_margin_guides: true,
              show_crop_marks: true,
            },
          },
        },
        {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'run_book_factory',
            arguments: {
              docx_paths: [ch1Path],
              output_zip_path: zipOut,
              book_title: 'اختبار مصنع الكتاب',
              kit_id: 'editorial_book',
              page_format: 'B5',
            },
          },
        },
      ];

      const stdout = execFileSync(process.execPath, ['scripts/mcp-server.js'], {
        input: requests.map((r) => JSON.stringify(r)).join('\n') + '\n',
        encoding: 'utf8',
        timeout: 25000,
      });

      const responses = stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));

      const initResp = responses.find((r) => r.id === 1);
      expect(initResp?.result?.serverInfo?.version).toBe('3.7.0');

      const toolsResp = responses.find((r) => r.id === 2);
      const toolNames = (toolsResp?.result?.tools || []).map((t: { name: string }) => t.name);
      expect(toolNames).toContain('run_book_factory');
      expect(toolNames).toContain('generate_print_proof');
      expect(toolNames.length).toBe(24);

      const proofResp = responses.find((r) => r.id === 3);
      expect(proofResp?.result?.isError).toBeFalsy();
      const proofPayload = JSON.parse(proofResp.result.content[0].text);
      expect(proofPayload.pageCount).toBeGreaterThanOrEqual(1);
      expect(fs.existsSync(proofOut)).toBe(true);

      const factoryResp = responses.find((r) => r.id === 4);
      expect(factoryResp?.result?.isError).toBeFalsy();
      const factoryPayload = JSON.parse(factoryResp.result.content[0].text);
      expect(factoryPayload.chaptersCount).toBe(1);
      expect(fs.existsSync(zipOut)).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
