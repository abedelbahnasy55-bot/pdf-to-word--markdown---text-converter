import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, it, expect, afterEach } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  buildDocxBinary,
  segmentByScript,
  resolveParagraphDirection,
  TYPOGRAPHY_PROFILES,
} from '../shared/typographyDocxCore.js';
import {
  runFullRefinementPipeline,
  polishBilingualBoundariesCore,
  assessExtractedTextQualityCore,
  normalizeMcqStructureCore,
  auditMcqChoicesCore,
  runPostOcrCleaningGateCore,
  normalizeMarkdownTablesCore,
} from '../shared/arabicPipelineCore.js';
import {
  createConverterClient,
  resolvePreservedOutputPaths,
  classifyHttpStatus,
  loadLocalEnvConfig,
  normalizePublicConverterUrl,
} from '../scripts/lib/converter.js';
import { configureOpenCode } from '../scripts/setup-opencode.mjs';
import { generateDocxBlob } from '../src/utils/docxExporter';
import { markdownToPlainTextClean } from '../src/utils/smartCorrectionRegions';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-docx-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('Bilingual Script Segmentation & Mixed Arabic-English Isolation', () => {
  it('separates interleaved English phrases, acronyms, and parentheticals into LTR runs inside Arabic prose', () => {
    const input = 'يدعم النظام Model Context Protocol و PDF (v2.0) بدقة عالية';
    const segments = segmentByScript(input);

    const englishSegments = segments.filter((s) => !s.isArabic && /[A-Za-z]/.test(s.text));
    const arabicSegments = segments.filter((s) => s.isArabic);

    expect(englishSegments.map((s) => s.text.trim())).toEqual([
      'Model Context Protocol',
      'PDF (v2.0)',
    ]);
    expect(arabicSegments.map((s) => s.text.trim()).join(' ')).toContain('يدعم النظام');
    expect(arabicSegments.map((s) => s.text.trim()).join(' ')).toContain('بدقة عالية');
  });

  it('keeps URLs and hyphenated identifiers together as LTR segments', () => {
    const input = 'زر الرابط https://example.com/docs/v2-final لتحميل الحزمة.';
    const segments = segmentByScript(input);
    const urlSeg = segments.find((s) => s.text.includes('https://example.com/docs/v2-final'));
    expect(urlSeg).toBeDefined();
    expect(urlSeg?.isArabic).toBe(false);
  });

  it('detects pure English paragraphs inside RTL books as LTR dynamically', () => {
    expect(resolveParagraphDirection('This is a standalone English section.', true)).toBe(false);
    expect(resolveParagraphDirection('يدعم النظام بروتوكول MCP بدقة.', true)).toBe(true);
    expect(resolveParagraphDirection('Regular English paragraph.', false)).toBe(false);
  });
});

describe('Calibrated Dual-Script OOXML Typography & Fidelity Generation', () => {
  it('generates calibrated Traditional Arabic (15pt CS) + Calibri (11.5pt ASCII) DOCX with isolated LTR runs and bidi sectPr', async () => {
    const markdown = [
      '# الفصل الأول: مقدمة في الذكاء الاصطناعي (Introduction to AI)',
      '',
      'يدعم المحرك الحديث بروتوكول Model Context Protocol ويعالج ملفات PDF و Word بدقة مطبعية عالية.',
      '',
      'قال تعالى: ﴿عَمَّ يَتَسَاءَلُونَ﴾[^1].',
      '',
      '| العنصر | النوع | الحالة |',
      '| :--- | :--- | :--- |',
      '| الأداة | MCP Server v2.0 | نشط |',
      '',
      '[^1]: سورة النبأ، الآية 1.',
    ].join('\n');

    const binary = await buildDocxBinary(
      {
        title: 'دليل التحويل الشامل (v2.0)',
        markdown,
        isRtl: true,
        fontProfile: 'heritage_azhari',
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(binary);
    const docXml = await zip.file('word/document.xml')!.async('string');

    // Verify Traditional Arabic & Calibri font pairing
    expect(docXml).toContain('Traditional Arabic');
    expect(docXml).toContain('Calibri');

    // Verify dual half-point sizes for body (15pt CS = 30, 11.5pt ASCII = 23)
    expect(docXml).toContain('w:val="30"');
    expect(docXml).toContain('w:val="23"');

    // Verify bidi section property & A4 page geometry
    expect(docXml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi\b[^>]*\/>[\s\S]*?<\/w:sectPr>/);
    expect(docXml).toContain('w:w="11906"');
    expect(docXml).toContain('w:h="16838"');

    // Verify isolated LTR English run carries en-US and contains Model Context Protocol
    expect(docXml).toContain('Model Context Protocol');
    expect(docXml).toContain('en-US');
    expect(docXml).toContain('ar-SA');

    // Verify Footnotes XML was created
    const footnotesXml = await zip.file('word/footnotes.xml')?.async('string');
    expect(footnotesXml).toBeDefined();
    expect(footnotesXml).toContain('سورة النبأ');
  });

  it('supports academic_editorial profile (Amiri + Times New Roman) cleanly via generateDocxBlob', async () => {
    const blob = await generateDocxBlob({
      title: 'بحث أكاديمي',
      markdown: 'فقرة عربية تحتوي على مصطلح Natural Language Processing داخل السطر.',
      isRtl: true,
      fontProfile: 'academic_editorial',
    });

    const buf = Buffer.from(await blob.arrayBuffer());
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(TYPOGRAPHY_PROFILES.academic_editorial.arabicFont).toBe('Amiri');
    expect(docXml).toContain('Amiri');
    expect(docXml).toContain('Times New Roman');
    expect(docXml).toContain('w:val="27"'); // 13.5pt Amiri
    expect(docXml).toContain('w:val="23"'); // 11.5pt Times New Roman
  });

  it('defaults to Amiri (AR 14pt) + Plus Jakarta Sans (EN 14pt) with exact 1.5 line spacing (360 twips) when no fontProfile is specified', async () => {
    const markdown = [
      '# المقدمة في الذكاء الاصطناعي (AI Overview)',
      '',
      'يدعم المحرك الجديد خط Amiri و Plus Jakarta Sans بحجم 14 نقطة وتباعد أسطر 1.5 بدقة فائقة.',
    ].join('\n');

    const binary = await buildDocxBinary(
      {
        title: 'دليل الجودة الطباعية',
        markdown,
        isRtl: true,
      },
      { docx, JSZip }
    );

    const zip = await JSZip.loadAsync(binary);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(docXml).toContain('Amiri');
    expect(docXml).toContain('Plus Jakarta Sans');
    // 14pt = 28 half-points on both w:sz and w:szCs for body text
    expect(docXml).toContain('w:sz w:val="28"');
    expect(docXml).toContain('w:szCs w:val="28"');
    // Exact 1.5 line spacing = 360 twips (1.5 * 240)
    expect(docXml).toContain('w:line="360"');
    expect(docXml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi\b[^>]*\/>[\s\S]*?<\/w:sectPr>/);
  });
});

describe('Unified Bilingual & Arabic QA Refinement Pipeline', () => {
  it('polishes glued Arabic-English boundaries, splits glued table headers, wraps Quranic verses, and normalizes ligatures', () => {
    const raw = [
      'خطة القسم الأدبياالفترة الزمنيةاالموضوعات',
      'يدعم النظامModel Context Protocolبدقة فيﬁle.',
      'قال تعالى: {قل هو الله أحد}',
      'ان العلم الي النور.',
    ].join('\n');

    const refined = runFullRefinementPipeline(raw);

    expect(refined.markdown).toContain('| خطة القسم الأدبي | الفترة الزمنية | الموضوعات |');
    expect(refined.markdown).toContain('النظام Model Context Protocol بدقة');
    expect(refined.markdown).toContain('file');
    expect(refined.markdown).toContain('﴿قل هو الله أحد﴾');
    expect(refined.markdown).toContain('إلى');
    expect(refined.qaReport.qualityScore).toBeGreaterThanOrEqual(85);
  });

  it('preserves Markdown URLs and <mark> tags when polishing bilingual boundaries', () => {
    const raw = 'راجع [التوثيق](https://example.com/ar-test) و <mark>ملاحظةArabicEnglish</mark>';
    const polished = polishBilingualBoundariesCore(raw);
    expect(polished).toContain('https://example.com/ar-test');
    expect(polished).toContain('<mark>ملاحظة ArabicEnglish</mark>');
  });
});

describe('MCP Server v3.3.0 JSON-RPC Protocol, Full Website Parity & Offline Resilience', () => {
  it('responds to initialize (v3.3.0), tools/list (14 tools), check_pipeline_health, and export_markdown_to_docx (with SVG diagram) cleanly over stdio when server is down', async () => {
    const outDir = makeTempDir();
    const docxOutPath = path.join(outDir, 'bilingual_test.docx');

    const sampleSvgDiagram = [
      '```diagram-svg',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120" width="240" height="120">',
      '  <title>الشكل (١): قضيب أ ب</title>',
      '  <rect width="240" height="120" fill="#FFFFFF"/>',
      '  <line x1="30" y1="70" x2="210" y2="70" stroke="#0F172A" stroke-width="3"/>',
      '  <text x="20" y="74" font-size="14" fill="#0F172A">أ</text>',
      '  <text x="220" y="74" font-size="14" fill="#0F172A">ب</text>',
      '</svg>',
      '```',
    ].join('\n');

    const requests = [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'vitest', version: '1.0' } },
      },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'check_pipeline_health', arguments: { probe_server: true } },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'export_markdown_to_docx',
          arguments: {
            title: 'مستند اختبار MCP الشامل',
            markdown: `# عنوان رئيسي\n\nيدعم التصدير Offline Mode بالكامل مع كلمات Arabic و English متداخلة و <u>تسطير نحوي</u>.\n\n${sampleSvgDiagram}`,
            output_path: docxOutPath,
            font_profile: 'heritage_azhari',
          },
        },
      },
    ];

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(
      process.execPath,
      [scriptPath],
      {
        env: {
          ...process.env,
          CONVERTER_SERVER_URL: 'http://127.0.0.1:59999', // Force unreachable server
          GEMINI_API_KEY: '', // No API key
        },
        timeout: 25000,
      }
    );

    const payload = requests.map((r) => JSON.stringify(r)).join('\n') + '\n';
    child.stdin!.write(payload);
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (chunk) => {
      stdout += String(chunk);
    });

    await new Promise<void>((resolve, reject) => {
      child.on('exit', (code) => {
        if (code === 0 || code === null) resolve();
        else reject(new Error(`MCP exited with code ${code}`));
      });
      child.on('error', reject);
    });

    const responses = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    const initResp = responses.find((r) => r.id === 1);
    expect(initResp?.result?.serverInfo?.version).toBe('3.7.0');

    const toolsResp = responses.find((r) => r.id === 2);
    const toolNames = toolsResp?.result?.tools?.map((t: any) => t.name) || [];
    expect(toolNames).toEqual([
      'scan_books_directory',
      'convert_book_to_word',
      'batch_convert_folder',
      'get_batch_status',
      'audit_and_repair_document',
      'export_markdown_to_docx',
      'check_pipeline_health',
      'scan_document_numbering',
      'apply_numbering_blueprint',
      'sync_docx_numbering_with_pdf',
      'restyle_or_strip_docx_numbering',
      'manage_server_jobs',
      'smart_correct_document',
      'search_and_compile_sources',
      'inspect_docx_styles',
      'inspect_template_styles',
      'apply_docx_styles',
      'export_indesign_idml',
      'audit_pre_publish',
      'autofix_docx_pre_publish',
      'inspect_indesign_idml',
      'batch_export_styled_word_and_idml',
      'run_book_factory',
      'generate_print_proof',
    ]);

    const healthResp = responses.find((r) => r.id === 3);
    const healthData = JSON.parse(healthResp.result.content[0].text);
    expect(healthData.version).toBe('3.7.0');
    expect(healthData.totalTools).toBe(24);
    expect(healthData.remoteServerReachable).toBe(false);
    expect(healthData.offlineCapabilities.localDigitalPdfExtractorReady).toBe(true);
    expect(healthData.offlineCapabilities.arabicTextLayerQualityGateReady).toBe(true);
    expect(healthData.offlineCapabilities.postOcrCleaningGateReady).toBe(true);
    expect(healthData.offlineCapabilities.adaptiveChunkHalvingAndCheckpointsReady).toBe(true);
    expect(healthData.offlineCapabilities.nonBlockingBatchJobsReady).toBe(true);
    expect(healthData.offlineCapabilities.subfolderPreservationReady).toBe(true);
    expect(healthData.offlineCapabilities.localDocxUpgradeAndAuditReady).toBe(true);
    expect(healthData.offlineCapabilities.sharedQaPipelineLoaded).toBe(true);
    expect(healthData.offlineCapabilities.numberingEngineReady).toBe(true);
    expect(healthData.offlineCapabilities.stylingEngineReady).toBe(true);
    expect(healthData.offlineCapabilities.idmlExportReady).toBe(true);
    expect(healthData.offlineCapabilities.prePublishAuditReady).toBe(true);
    expect(healthData.offlineCapabilities.smartCorrectionReady).toBe(true);
    expect(healthData.offlineCapabilities.semanticSearchReady).toBe(true);
    expect(healthData.offlineCapabilities.underlinePreservationReady).toBe(true);
    expect(healthData.offlineCapabilities.diagramEngineReady).toBe(true);
    expect(healthData.availableDiagramModes).toEqual(['auto', 'svg', 'crop', 'off']);
    expect(healthData.availableDesignerStyleKits).toEqual([
      'editorial_book',
      'azhar_exam_booklet',
      'heritage_manuscript',
      'indesign_clean_tagger',
    ]);
    expect(healthData.availableTypographyProfiles.length).toBe(5);
    expect(healthData.availableTypographyProfiles[0].arabicFont).toBe('Amiri');
    expect(healthData.availableTypographyProfiles[0].englishFont).toBe('Plus Jakarta Sans');
    expect(healthData.availableTypographyProfiles[0].arabicBodyPt).toBe(14);
    expect(healthData.availableTypographyProfiles[0].englishBodyPt).toBe(14);

    const exportResp = responses.find((r) => r.id === 4);
    const exportData = JSON.parse(exportResp.result.content[0].text);
    expect(exportData.status).toBe('completed');
    expect(fs.existsSync(docxOutPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(docxOutPath));
    const docXml = await zip.file('word/document.xml')!.async('string');
    const mediaFiles = Object.keys(zip.files).filter((f) => f.startsWith('word/media/'));
    expect(docXml).toContain('Traditional Arabic');
    expect(docXml).toContain('Calibri');
    expect(docXml).toContain('Offline Mode');
    expect(docXml).toContain('<w:u ');
    expect(docXml).toContain('svgBlip');
    expect(mediaFiles.some((f) => f.endsWith('.svg'))).toBe(true);
    expect(mediaFiles.some((f) => f.endsWith('.png'))).toBe(true);
  });

  it('converts a digital PDF offline via Tier-3 pdf-parse fallback when remote server is completely down', async () => {
    const workDir = makeTempDir();
    const outDir = path.join(workDir, 'out');
    const pdfPath = path.join(workDir, 'sample_digital.pdf');

    // Create a clean digital PDF with selectable text >= 60 chars
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([595, 842]);
    page.drawText('Chapter 1: Model Context Protocol Offline Pipeline Verification', {
      x: 50,
      y: 760,
      size: 14,
      font,
    });
    page.drawText('This digital PDF is converted offline without requiring the converter server.', {
      x: 50,
      y: 730,
      size: 12,
      font,
    });
    fs.writeFileSync(pdfPath, await pdfDoc.save());

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(
      process.execPath,
      [scriptPath],
      {
        env: {
          ...process.env,
          CONVERTER_SERVER_URL: 'http://127.0.0.1:59999', // Unreachable server
          GEMINI_API_KEY: '', // No Gemini key
        },
        timeout: 25000,
      }
    );

    const requests = [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'convert_book_to_word',
          arguments: {
            file_path: pdfPath,
            output_dir: outDir,
            font_profile: 'academic_editorial',
          },
        },
      },
    ];

    child.stdin!.write(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (c) => {
      stdout += String(c);
    });

    await new Promise<void>((resolve, reject) => {
      child.on('exit', () => resolve());
      child.on('error', reject);
    });

    const resp = JSON.parse(stdout.trim().split('\n')[0]);
    expect(resp.result.isError).not.toBe(true);
    const result = JSON.parse(resp.result.content[0].text);
    expect(result.extractionMethod).toBe('local_digital_pdf');
    expect(fs.existsSync(result.docxPath)).toBe(true);
    expect(fs.existsSync(result.markdownPath)).toBe(true);

    const mdContent = fs.readFileSync(result.markdownPath, 'utf-8');
    expect(mdContent).toContain('Model Context Protocol');

    const zip = await JSZip.loadAsync(fs.readFileSync(result.docxPath));
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('Times New Roman');
  });

  it('audits and repairs an existing corrupted .docx locally via audit_and_repair_document while preserving underlines and soft breaks', async () => {
    const workDir = makeTempDir();
    const outDir = path.join(workDir, 'repaired');
    const rawDocxPath = path.join(workDir, 'legacy_book.docx');

    // Create a minimal raw DOCX with glued Arabic-English text, OCR artifacts, an underlined phrase, and a soft break
    const rawDoc = new docx.Document({
      sections: [
        {
          children: [
            new docx.Paragraph({
              children: [
                new docx.TextRun('النظامModel Context Protocolيعمل بدقة. ان العلم الي النور شمخ.'),
              ],
            }),
            new docx.Paragraph({
              children: [
                new docx.TextRun('أعرب ما تحته خط: '),
                new docx.TextRun({ text: 'العلم', underline: { type: docx.UnderlineType.SINGLE } }),
                new docx.TextRun({ text: ' نور.', break: 1 }),
              ],
            }),
          ],
        },
      ],
    });
    const rawBuf = await docx.Packer.toBuffer(rawDoc);
    fs.writeFileSync(rawDocxPath, rawBuf);

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(
      process.execPath,
      [scriptPath],
      {
        env: { ...process.env, CONVERTER_SERVER_URL: 'http://127.0.0.1:59999' },
        timeout: 25000,
      }
    );

    child.stdin!.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'audit_and_repair_document',
          arguments: { file_path: rawDocxPath, output_dir: outDir },
        },
      }) + '\n'
    );
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (c) => {
      stdout += String(c);
    });

    await new Promise<void>((resolve, reject) => {
      child.on('exit', () => resolve());
      child.on('error', reject);
    });

    const resp = JSON.parse(stdout.trim().split('\n')[0]);
    const result = JSON.parse(resp.result.content[0].text);
    expect(result.overallPassed).toBe(true);
    expect(result.qualityScore).toBeGreaterThanOrEqual(85);
    expect(fs.existsSync(result.repairedDocxPath)).toBe(true);

    const repairedMd = fs.readFileSync(result.repairedMarkdownPath, 'utf-8');
    expect(repairedMd).toContain('النظام Model Context Protocol يعمل');
    expect(repairedMd).toContain('إلى');
    expect(repairedMd).not.toContain('شمخ');
    expect(repairedMd).toContain('<u>العلم</u>');
  });

  it('runs all 4 Smart Numbering MCP tools offline (scan, apply_blueprint, sync_with_pdf, restyle/strip) without double-numbering', async () => {
    const workDir = makeTempDir();
    const messyDocxPath = path.join(workDir, 'exam_messy.docx');
    const fixedDocxPath = path.join(workDir, 'exam_fixed.docx');
    const syncedDocxPath = path.join(workDir, 'exam_synced.docx');
    const flattenedDocxPath = path.join(workDir, 'exam_flattened.docx');
    const strippedDocxPath = path.join(workDir, 'exam_stripped.docx');

    // Build a synthetic DOCX with word/numbering.xml + stacked double-numbering + underline
    const zipIn = new JSZip();
    zipIn.file(
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        '</Types>'
    );
    zipIn.file(
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '</Relationships>'
    );
    zipIn.file(
      'word/_rels/document.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
        '</Relationships>'
    );
    zipIn.file(
      'word/numbering.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1-"/></w:lvl></w:abstractNum>' +
        '<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>' +
        '</w:numbering>'
    );
    zipIn.file(
      'word/document.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' +
        '<w:r><w:t xml:space="preserve">1- 1- أعرب ما تحته خط: </w:t></w:r>' +
        '<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>المجتهد</w:t></w:r>' +
        '<w:r><w:t xml:space="preserve"> ناجح.</w:t></w:r></w:p>' +
        '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' +
        '<w:r><w:t>ما حكم النون الساكنة في التجويد؟</w:t></w:r></w:p>' +
        '</w:body></w:document>'
    );
    fs.writeFileSync(messyDocxPath, await zipIn.generateAsync({ type: 'nodebuffer' }));

    const referenceText = [
      'س١: أعرب ما تحته خط: المجتهد ناجح.',
      'س٢: ما حكم النون الساكنة في التجويد؟',
    ].join('\n');

    const requests = [
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'scan_document_numbering', arguments: { file_path: messyDocxPath } },
      },
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          name: 'apply_numbering_blueprint',
          arguments: {
            file_path: messyDocxPath,
            output_path: fixedDocxPath,
            preset_id: 'fix_anomalies_only',
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: {
          name: 'sync_docx_numbering_with_pdf',
          arguments: {
            docx_path: messyDocxPath,
            pdf_text: referenceText,
            output_path: syncedDocxPath,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'restyle_or_strip_docx_numbering',
          arguments: {
            docx_path: messyDocxPath,
            target_style: 'flatten_auto_lists',
            output_path: flattenedDocxPath,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: {
          name: 'restyle_or_strip_docx_numbering',
          arguments: {
            docx_path: messyDocxPath,
            target_style: 'strip',
            output_path: strippedDocxPath,
          },
        },
      },
    ];

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(process.execPath, [scriptPath], {
      env: { ...process.env, CONVERTER_SERVER_URL: 'http://127.0.0.1:59999', GEMINI_API_KEY: '' },
      timeout: 25000,
    });
    child.stdin!.write(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (c) => {
      stdout += String(c);
    });
    await new Promise<void>((resolve, reject) => {
      child.on('exit', () => resolve());
      child.on('error', reject);
    });

    const responses = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    // 10. scan_document_numbering
    const scanResp = responses.find((r) => r.id === 10);
    expect(scanResp.result.isError).not.toBe(true);
    const scanData = JSON.parse(scanResp.result.content[0].text);
    expect(scanData.totalParagraphs).toBe(2);
    const autoListEntry = scanData.levelInventory.find((e: any) => e.role === 'word_auto_list');
    expect(autoListEntry?.count).toBe(2);
    expect(scanData.anomalies.length).toBeGreaterThan(0);

    // 11. apply_numbering_blueprint
    const applyResp = responses.find((r) => r.id === 11);
    expect(applyResp.result.isError).not.toBe(true);
    expect(fs.existsSync(fixedDocxPath)).toBe(true);
    const fixedXml = await (await JSZip.loadAsync(fs.readFileSync(fixedDocxPath)))
      .file('word/document.xml')!
      .async('string');
    expect(fixedXml).toContain('<w:u w:val="single"/>');
    expect(fixedXml).not.toContain('1- 1-');

    // 12. sync_docx_numbering_with_pdf
    const syncResp = responses.find((r) => r.id === 12);
    expect(syncResp.result.isError).not.toBe(true);
    const syncData = JSON.parse(syncResp.result.content[0].text);
    expect(syncData.status).toBe('completed');
    expect(fs.existsSync(syncedDocxPath)).toBe(true);
    const syncedXml = await (await JSZip.loadAsync(fs.readFileSync(syncedDocxPath)))
      .file('word/document.xml')!
      .async('string');
    expect(syncedXml).toContain('س١:');
    expect(syncedXml).toContain('س٢:');
    expect(syncedXml).not.toContain('<w:numPr>');
    expect(syncedXml).toContain('<w:u w:val="single"/>');

    // 13. restyle_or_strip_docx_numbering (flatten_auto_lists)
    const flatResp = responses.find((r) => r.id === 13);
    expect(flatResp.result.isError).not.toBe(true);
    const flatXml = await (await JSZip.loadAsync(fs.readFileSync(flattenedDocxPath)))
      .file('word/document.xml')!
      .async('string');
    expect(flatXml).not.toContain('<w:numPr>');
    expect(flatXml).toContain('<w:u w:val="single"/>');

    // 14. restyle_or_strip_docx_numbering (strip)
    const stripResp = responses.find((r) => r.id === 14);
    expect(stripResp.result.isError).not.toBe(true);
    const stripXml = await (await JSZip.loadAsync(fs.readFileSync(strippedDocxPath)))
      .file('word/document.xml')!
      .async('string');
    expect(stripXml).not.toContain('<w:numPr>');
    expect(stripXml).not.toContain('1- ');
    expect(stripXml).toContain('المجتهد');
  });

  it('runs v3.1.0 smart_correct_document and search_and_compile_sources (semantic_search) completely offline over stdio', async () => {
    const workDir = makeTempDir();
    const correctedDocxPath = path.join(workDir, 'corrected_exam.docx');
    const sourceA = path.join(workDir, 'nahw_exam.md');
    const sourceB = path.join(workDir, 'tajweed_book.md');

    fs.writeFileSync(
      sourceA,
      [
        '# مراجعة النحو العربي',
        '',
        'س١: أعرب ما تحته خط: إن <u>العلم</u> نور يضيء الطريق.',
        '',
        'س٢: استخرج فاعلاً مرفوعاً من الفقرة السابقة.',
      ].join('\n'),
      'utf-8'
    );
    fs.writeFileSync(
      sourceB,
      [
        '# أحكام التجويد والقراءات',
        '',
        'الدرس الأول: أحكام النون الساكنة والتنوين (الإظهار، الإدغام، الإقلاب، الإخفاء).',
        '',
        'س١: ما حكم النون الساكنة إذا جاء بعدها حرف الباء؟',
      ].join('\n'),
      'utf-8'
    );

    const requests = [
      {
        jsonrpc: '2.0',
        id: 20,
        method: 'tools/call',
        params: {
          name: 'smart_correct_document',
          arguments: {
            markdown: '1- 1- أعرب ما تحته خط: ان <u>المجتهد</u> الي النجاح شمخ.',
            mode: 'numbering_and_format',
            output_path: correctedDocxPath,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: {
          name: 'search_and_compile_sources',
          arguments: {
            action: 'semantic_search',
            query: 'حكم النون الساكنة والتنوين',
            source_paths: [sourceA, sourceB],
            kind_filter: 'all',
            top_k: 5,
          },
        },
      },
    ];

    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(process.execPath, [scriptPath], {
      env: { ...process.env, CONVERTER_SERVER_URL: 'http://127.0.0.1:59999', GEMINI_API_KEY: '' },
      timeout: 25000,
    });
    child.stdin!.write(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    child.stdin!.end();

    let stdout = '';
    child.stdout!.on('data', (c) => {
      stdout += String(c);
    });
    await new Promise<void>((resolve, reject) => {
      child.on('exit', () => resolve());
      child.on('error', reject);
    });

    const responses = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    // 20. smart_correct_document offline fallback
    const scResp = responses.find((r) => r.id === 20);
    expect(scResp.result.isError).not.toBe(true);
    const scData = JSON.parse(scResp.result.content[0].text);
    expect(scData.status).toBe('completed');
    expect(scData.executionMode).toBe('local_deterministic_fallback');
    expect(scData.underlinesPreservedCount).toBe(1);
    expect(scData.correctedMarkdown).toContain('<u>المجتهد</u>');
    expect(scData.correctedMarkdown).not.toContain('1- 1-');
    expect(scData.correctedMarkdown).not.toContain('شمخ');
    expect(fs.existsSync(correctedDocxPath)).toBe(true);

    // 21. search_and_compile_sources offline semantic_search
    const semResp = responses.find((r) => r.id === 21);
    expect(semResp.result.isError).not.toBe(true);
    const semData = JSON.parse(semResp.result.content[0].text);
    expect(semData.executionMode).toBe('offline_lexical_core');
    expect(semData.sourcesLoaded).toBe(2);
    expect(semData.results.length).toBeGreaterThan(0);
    expect(semData.results[0].sourceTitle).toBe('tajweed_book');
  });
});

describe('Website Plain-Text Sanitizer & MCP / CLI v3.3.0 Bundle Integrity', () => {
  it('strips ---PAGE_BREAK---, <u> tags, and Markdown URLs cleanly in markdownToPlainTextClean', () => {
    const md = '# عنوان\n\nأعرب ما تحته خط: <u>العلم</u> نور.\n\n---PAGE_BREAK---\n\nراجع [الدليل](https://example.com) الآن.';
    const plain = markdownToPlainTextClean(md);
    expect(plain).not.toContain('<u>');
    expect(plain).not.toContain('</u>');
    expect(plain).not.toContain('---PAGE_BREAK---');
    expect(plain).not.toContain('https://example.com');
    expect(plain).toContain('العلم نور.');
    expect(plain).toContain('راجع الدليل الآن.');
  });

  it('rejects reversed Arabic, disconnected Arabic letters, and PUA-corrupted text layers in assessExtractedTextQualityCore', () => {
    const reversed =
      'ةسردملا ةيبرعلا باتكلا ةباتكلا ةءارقلا ةغللا ةيملاسلإا ةيبرعلا ةسردملا باتكلا';
    const reversedRes = assessExtractedTextQualityCore(reversed);
    expect(reversedRes.acceptable).toBe(false);
    expect(reversedRes.reason).toBe('reversed_arabic_text_layer');

    const puaCorrupted =
      'نص عربي \uE101\uE102\uE103\uE104\uE105\uE106\uE107\uE108\uE109\uE10A مشوه بشدة من طبقة خط غير قياسية.';
    const puaRes = assessExtractedTextQualityCore(puaCorrupted);
    expect(puaRes.acceptable).toBe(false);
    expect(puaRes.reason).toBe('pua_font_corruption');

    const disconnected =
      'ا ل ك ت ا ب ا ل ع ر ب ي ف ي ا ل ن ح و و ا ل ص ر ف و ا ل ب ل ا غ ة و ا ل أ د ب و ا ل ن ص و ص و ا ل إ م ل ا ء';
    const discRes = assessExtractedTextQualityCore(disconnected);
    expect(discRes.acceptable).toBe(false);
    expect(discRes.reason).toBe('disconnected_arabic_letters');

    const cleanArabic =
      'الحمد لله رب العالمين، والصلاة والسلام على أشرف المرسلين. هذا كتاب واضح في النحو والصرف والبلاغة العربية.';
    const cleanRes = assessExtractedTextQualityCore(cleanArabic);
    expect(cleanRes.acceptable).toBe(true);
    expect(cleanRes.score).toBe(100);
  });

  it('applies Post-OCR cleaning gate: strips PUA & BIDI isolates, collapses stacked diacritics, fixes inverted MCQ parens, reorders 2x2 grids, and detects missing/duplicate MCQ choices', () => {
    const raw = [
      '---PAGE_BREAK---',
      '# الباب الأول',
      '',
      '---PAGE_BREAK---',
      '---PAGE_BREAK---',
      'تخيّر الإجابة \u2066الصحيحة\u2069 من \uE205القوسين: الْعِلْمُُ نُورٌٌ.',
      ')أ( المبتدأ )ج( الفاعل )ب( الخبر )د( المفعول',
      '',
      '---PAGE_BREAK---',
    ].join('\n');

    const cleaned = runPostOcrCleaningGateCore(raw);
    expect(cleaned).not.toContain('\u2066');
    expect(cleaned).not.toContain('\u2069');
    expect(cleaned).not.toContain('\uE205');
    expect(cleaned).not.toContain('ُُ');
    expect(cleaned).not.toMatch(/^---PAGE_BREAK---/);
    expect(cleaned).not.toMatch(/---PAGE_BREAK---$/);
    expect(cleaned).not.toContain(')أ(');

    const lines = cleaned.split('\n').map((l) => l.trim());
    const idxA = lines.findIndex((l) => l.startsWith('(أ)'));
    const idxB = lines.findIndex((l) => l.startsWith('(ب)'));
    const idxC = lines.findIndex((l) => l.startsWith('(ج)'));
    const idxD = lines.findIndex((l) => l.startsWith('(د)'));
    expect(idxA).toBeGreaterThan(-1);
    expect(idxB).toBe(idxA + 1);
    expect(idxC).toBe(idxB + 1);
    expect(idxD).toBe(idxC + 1);

    const brokenMcq = '(أ) الأول\n(ب) الثاني\n(ب) مكرر\n(د) الرابع';
    const audit = auditMcqChoicesCore(normalizeMcqStructureCore(brokenMcq));
    expect(audit.anomaliesCount).toBeGreaterThanOrEqual(2);
    expect(audit.warnings.some((w) => w.type === 'duplicate_choice')).toBe(true);
    expect(audit.warnings.some((w) => w.type === 'missing_choice')).toBe(true);
  });

  it('prevents false-positive Markdown tables on math absolute-value pipes while rendering ###/####/<u>/>/poetry/real tables in DOCX', async () => {
    const md = [
      '### المبحث الثالث: القيمة المطلقة',
      '#### قاعدة مهمة',
      '> تذكر أن القيمة المطلقة دائماً غير سالبة.',
      '',
      'أوجد قيمة |س - 3| + |ص| = 5 عندما س = 1.',
      '',
      'أعرب ما تحته خط: إن <u>العلم</u> نور.',
      '',
      'قف نبك من ذكرى حبيب ومنزل   ***   بسقط اللوى بين الدخول فحومل',
      '',
      '| رقم | الشرح التفصيلي للقاعدة |',
      '| :---: | :--- |',
      '| 1 | السطر الأول<br>السطر الثاني |',
    ].join('\n');

    const normalizedMd = normalizeMarkdownTablesCore(md);
    expect(normalizedMd).toContain('أوجد قيمة |س - 3| + |ص| = 5 عندما س = 1.');
    expect(normalizedMd).not.toContain('| أوجد قيمة');

    const binary = await buildDocxBinary(
      { title: 'اختبار التنسيق الشامل', markdown: md, isRtl: true },
      { docx, JSZip }
    );
    const zip = await JSZip.loadAsync(binary);
    const docXml = await zip.file('word/document.xml')!.async('string');

    expect(docXml).toContain('Heading3');
    expect(docXml).toContain('Heading4');
    expect(docXml).toContain('<w:u ');
    expect(docXml).toContain('قف نبك من ذكرى حبيب ومنزل');
    expect(docXml).toContain('بسقط اللوى بين الدخول فحومل');
    expect(docXml).toContain('السطر الأول');
    expect(docXml).toContain('السطر الثاني');
    expect(docXml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi\b[^>]*\/>[\s\S]*?<\/w:sectPr>/);
    // Only 2 tables should exist: 1 poetry hemistich table + 1 real data table (NOT the math |س - 3| line!)
    const tableMatches = docXml.match(/<w:tbl>/g) || [];
    expect(tableMatches.length).toBe(2);
  });

  it('classifies HTTP status codes properly, adaptively halves failing chunks (6->3->2/1), and resumes from per-chunk atomic checkpoints', async () => {
    expect(classifyHttpStatus(400)).toBe('permanent');
    expect(classifyHttpStatus(401)).toBe('permanent');
    expect(classifyHttpStatus(404)).toBe('permanent');
    expect(classifyHttpStatus(429)).toBe('rate_limit');
    expect(classifyHttpStatus(502)).toBe('transient');
    expect(classifyHttpStatus(503)).toBe('transient');
    expect(classifyHttpStatus(504)).toBe('transient');

    const workDir = makeTempDir();
    const outDir = path.join(workDir, 'out');
    const pdfPath = path.join(workDir, 'six_pages.pdf');

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    for (let p = 1; p <= 6; p++) {
      const page = pdfDoc.addPage([595, 842]);
      page.drawText(`Page ${p} content`, { x: 50, y: 760, size: 12, font });
    }
    fs.writeFileSync(pdfPath, await pdfDoc.save());

    const client = createConverterClient({ serverUrl: 'http://127.0.0.1:59999' });

    // 1. Adaptive chunk halving: reject any chunk with > 2 pages, forcing 6 -> 3 -> (2 + 1)
    const callsRun1: string[] = [];
    const adaptiveRes = await client.convertPdfWithAdaptiveChunkingAndCheckpoints({
      filePath: pdfPath,
      fileName: 'six_pages.pdf',
      outputDir: outDir,
      diagramMode: 'off',
      initialChunkSizeOverride: 6,
      chunkConverterOverride: async ({ startPage, endPage, pageCount }) => {
        callsRun1.push(`${startPage}-${endPage}`);
        if (pageCount > 2) {
          throw new Error('Simulated timeout on oversized chunk');
        }
        return { markdown: `محتوى الصفحات ${startPage} إلى ${endPage}`, method: 'mock_ocr' };
      },
    });
    expect(adaptiveRes.adaptiveSplits).toBeGreaterThanOrEqual(3);
    expect(adaptiveRes.totalPages).toBe(6);
    expect(adaptiveRes.markdown).toContain('محتوى الصفحات 1 إلى 2');
    expect(adaptiveRes.markdown).toContain('محتوى الصفحات 6 إلى 6');
    expect(callsRun1[0]).toBe('1-6');

    // 2. Per-chunk checkpoint crash & resume: fail on pages 4-6 after pages 1-3 succeed
    const cpOutDir = path.join(workDir, 'cp_out');
    await expect(
      client.convertPdfWithAdaptiveChunkingAndCheckpoints({
        filePath: pdfPath,
        fileName: 'six_pages.pdf',
        outputDir: cpOutDir,
        diagramMode: 'off',
        initialChunkSizeOverride: 3,
        chunkConverterOverride: async ({ startPage, endPage }) => {
          if (startPage >= 4) throw new Error('Simulated network drop on page 4');
          return { markdown: `دفعة اولى ${startPage}-${endPage}`, method: 'mock_ocr' };
        },
      })
    ).rejects.toThrow(/page 4/);

    const cpFiles = fs.readdirSync(path.join(cpOutDir, '.checkpoints'));
    expect(cpFiles.length).toBe(1);

    // Resume: pages 1-3 must NOT be called again!
    const resumedCalls: string[] = [];
    const resumedRes = await client.convertPdfWithAdaptiveChunkingAndCheckpoints({
      filePath: pdfPath,
      fileName: 'six_pages.pdf',
      outputDir: cpOutDir,
      diagramMode: 'off',
      initialChunkSizeOverride: 3,
      chunkConverterOverride: async ({ startPage, endPage }) => {
        resumedCalls.push(`${startPage}-${endPage}`);
        return { markdown: `دفعة ثانية ${startPage}-${endPage}`, method: 'mock_ocr' };
      },
    });
    expect(resumedRes.resumedChunks).toBe(1);
    expect(resumedCalls).toEqual(['4-6']);
    expect(resumedRes.markdown).toContain('دفعة اولى 1-3');
    expect(resumedRes.markdown).toContain('دفعة ثانية 4-6');
    expect(fs.readdirSync(path.join(cpOutDir, '.checkpoints')).length).toBe(0);
  });

  it('preserves nested subfolder paths (علمي/ & أدبي/) without overwriting and executes non-blocking MCP batch_convert_folder + get_batch_status', async () => {
    const workDir = makeTempDir();
    const inputDir = path.join(workDir, 'books');
    const outDir = path.join(workDir, 'output');
    fs.mkdirSync(path.join(inputDir, 'علمي'), { recursive: true });
    fs.mkdirSync(path.join(inputDir, 'أدبي'), { recursive: true });

    const sciBook = path.join(inputDir, 'علمي', 'النحو.md');
    const litBook = path.join(inputDir, 'أدبي', 'النحو.md');
    fs.writeFileSync(sciBook, '# منهج القسم العلمي\n\nدرس الفاعل والمفعول به للقسم العلمي.', 'utf-8');
    fs.writeFileSync(litBook, '# منهج القسم الأدبي\n\nدرس المبتدأ والخبر للقسم الأدبي.', 'utf-8');

    const sciPaths = resolvePreservedOutputPaths(inputDir, sciBook, outDir);
    const litPaths = resolvePreservedOutputPaths(inputDir, litBook, outDir);
    expect(sciPaths.docxPath).not.toBe(litPaths.docxPath);
    expect(sciPaths.zipDocxArcPath).toBe('علمي/النحو.docx');
    expect(litPaths.zipDocxArcPath).toBe('أدبي/النحو.docx');

    // Run non-blocking batch_convert_folder over live MCP stdio and poll get_batch_status
    const scriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.js');
    const child = execFile(process.execPath, [scriptPath], {
      env: { ...process.env, CONVERTER_SERVER_URL: 'http://127.0.0.1:59999', GEMINI_API_KEY: '' },
      timeout: 25000,
    });

    const received = new Map<number, any>();
    let buffer = '';
    child.stdout!.on('data', (chunk) => {
      buffer += String(chunk);
      let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const parsed = JSON.parse(line);
        if (parsed.id !== undefined) received.set(parsed.id, parsed);
      }
    });

    const waitForId = (id: number) =>
      new Promise<any>((resolve, reject) => {
        const start = Date.now();
        const timer = setInterval(() => {
          if (received.has(id)) {
            clearInterval(timer);
            resolve(received.get(id));
          } else if (Date.now() - start > 15000) {
            clearInterval(timer);
            reject(new Error(`Timeout waiting for MCP response id=${id}`));
          }
        }, 40);
      });

    child.stdin!.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'batch_convert_folder',
          arguments: { input_dir: inputDir, output_dir: outDir, bundle_size: 10 },
        },
      }) + '\n'
    );

    const startResp = await waitForId(1);
    expect(startResp.result.isError).not.toBe(true);
    const startData = JSON.parse(startResp.result.content[0].text);
    expect(startData.jobId).toBeTruthy();
    expect(startData.background).toBe(true);
    expect(startData.preserveSubfolders).toBe(true);

    // Poll get_batch_status until completed
    let pollId = 2;
    let finalStatus: any = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      child.stdin!.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: pollId,
          method: 'tools/call',
          params: {
            name: 'get_batch_status',
            arguments: { job_id: startData.jobId },
          },
        }) + '\n'
      );
      const statusResp = await waitForId(pollId++);
      finalStatus = JSON.parse(statusResp.result.content[0].text);
      if (finalStatus.status === 'completed' || finalStatus.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 120));
    }

    child.stdin!.end();
    await new Promise<void>((resolve) => child.on('exit', () => resolve()));

    expect(finalStatus?.status).toBe('completed');
    expect(finalStatus?.completedBooks).toBe(2);
    expect(fs.existsSync(sciPaths.docxPath)).toBe(true);
    expect(fs.existsSync(litPaths.docxPath)).toBe(true);
    expect(fs.readFileSync(sciPaths.mdPath, 'utf-8')).toContain('القسم العلمي');
    expect(fs.readFileSync(litPaths.mdPath, 'utf-8')).toContain('القسم الأدبي');

    // Verify ZIP archive preserved subfolder paths without collision
    const zipFiles = fs.readdirSync(outDir).filter((f) => f.endsWith('.zip'));
    expect(zipFiles.length).toBe(1);
    const bundleZip = await JSZip.loadAsync(fs.readFileSync(path.join(outDir, zipFiles[0])));
    expect(bundleZip.file('علمي/النحو.docx')).toBeTruthy();
    expect(bundleZip.file('أدبي/النحو.docx')).toBeTruthy();
  });

  it('validates syntax of scripts/mcp-server.js, scripts/batch-runner.js, scripts/lib/*.js, and Python batch_runner.py plus all 7 shared bundle modules', async () => {
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/mcp-server.js')]);
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/batch-runner.js')]);
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/setup-opencode.mjs')]);
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/lib/converter.js')]);
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/lib/docx-builder.js')]);

    // Verify all 7 shared modules + 2 unified lib modules + setup-opencode.mjs exist on disk
    const requiredBundleModules = [
      path.resolve(process.cwd(), 'shared/arabicPipelineCore.js'),
      path.resolve(process.cwd(), 'shared/typographyDocxCore.js'),
      path.resolve(process.cwd(), 'shared/transcriptionPrompt.js'),
      path.resolve(process.cwd(), 'shared/diagramCore.js'),
      path.resolve(process.cwd(), 'scripts/shared/docxNumberingCore.js'),
      path.resolve(process.cwd(), 'scripts/shared/docxNumberingRulesCore.js'),
      path.resolve(process.cwd(), 'scripts/shared/semanticSearchCore.js'),
      path.resolve(process.cwd(), 'scripts/lib/converter.js'),
      path.resolve(process.cwd(), 'scripts/lib/docx-builder.js'),
      path.resolve(process.cwd(), 'scripts/setup-opencode.mjs'),
    ];
    for (const filePath of requiredBundleModules) {
      expect(fs.existsSync(filePath), `Missing bundled module: ${filePath}`).toBe(true);
    }

    // Verify Python runner compiles cleanly if python3 is present
    try {
      await execFileAsync('python3', [
        '-m',
        'py_compile',
        path.resolve(process.cwd(), 'scripts/batch_runner.py'),
      ]);
    } catch (err: any) {
      if (err?.code !== 'ENOENT') throw err;
    }
  });

  it('detects HTTP 302/HTML auth redirects immediately, auto-loads .env & OpenCode auth.json keys, and configures OpenCode safely with .bak backup', async () => {
    expect(classifyHttpStatus(302)).toBe('auth_redirect');
    expect(classifyHttpStatus(200, 'text/html; charset=utf-8')).toBe('auth_redirect');

    // Verify .env auto-loader and OpenCode auth.json fallback
    const envDir = makeTempDir();
    const fakeHome = makeTempDir();
    fs.mkdirSync(path.join(fakeHome, '.local', 'share', 'opencode'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.local', 'share', 'opencode', 'auth.json'),
      JSON.stringify({ google: { type: 'api', key: 'AIzaSyFakeOpenCodeAuthKey987654321' } }),
      'utf-8'
    );

    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGoogle = process.env.GOOGLE_API_KEY;
    const prevGenAi = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const prevServer = process.env.CONVERTER_SERVER_URL;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.CONVERTER_SERVER_URL;
    try {
      // 1) Auto-discovers OpenCode's auth.json Google key even without .env
      const fromOpenCode = loadLocalEnvConfig({ scriptDir: envDir, homeDir: fakeHome });
      expect(fromOpenCode.geminiApiKey).toBe('AIzaSyFakeOpenCodeAuthKey987654321');
      expect(fromOpenCode.geminiApiKeySource).toBe('opencode:auth.json');

      // 2) Local .env next to mcp-server.js takes precedence over OpenCode auth.json
      fs.writeFileSync(
        path.join(envDir, '.env'),
        '# local MCP fallback key\nGEMINI_API_KEY="AIzaSyTestLocalDotEnvKey123"\nCONVERTER_SERVER_URL=http://localhost:3000\n',
        'utf-8'
      );
      const fromDotEnv = loadLocalEnvConfig({ scriptDir: envDir, homeDir: fakeHome });
      expect(fromDotEnv.geminiApiKey).toBe('AIzaSyTestLocalDotEnvKey123');
      expect(fromDotEnv.geminiApiKeySource).toBe('dotenv:GEMINI_API_KEY');
      expect(fromDotEnv.serverUrl).toBe('http://localhost:3000');

      // 3) Private AI Studio preview URLs auto-upgrade to the public zero-key API
      expect(
        normalizePublicConverterUrl(
          'https://ais-dev-wpsct27fdufcpry5x6ikjn-685461883733.europe-west2.run.app'
        )
      ).toBe('https://pdf-to-word-markdown-text-converter.ai.studio');
      expect(
        normalizePublicConverterUrl(
          'https://ais-pre-wpsct27fdufcpry5x6ikjn-685461883733.europe-west2.run.app/'
        )
      ).toBe('https://pdf-to-word-markdown-text-converter.ai.studio');
      expect(normalizePublicConverterUrl('http://localhost:3000')).toBe('http://localhost:3000');

      // 4) configureOpenCode creates a .bak backup, upgrades stale ais-dev URL, and works zero-key
      const ocConfigPath = path.join(fakeHome, '.config', 'opencode', 'opencode.json');
      fs.mkdirSync(path.dirname(ocConfigPath), { recursive: true });
      fs.writeFileSync(
        ocConfigPath,
        JSON.stringify({ theme: 'dark', mcp: { existing: { type: 'local', command: ['echo'] } } }, null, 2),
        'utf-8'
      );
      const envOutPath = path.join(envDir, '.env.generated');
      const setupRes = configureOpenCode({
        configPath: ocConfigPath,
        mcpServerPath: path.join(envDir, 'mcp-server.js'),
        serverUrl: 'https://ais-dev-wpsct27fdufcpry5x6ikjn-685461883733.europe-west2.run.app',
        apiKey: '',
        envFilePath: envOutPath,
      });
      expect(setupRes.skipped).toBe(false);
      expect(setupRes.backupPath && fs.existsSync(setupRes.backupPath)).toBe(true);
      const updatedCfg = JSON.parse(fs.readFileSync(ocConfigPath, 'utf-8'));
      expect(updatedCfg.theme).toBe('dark');
      expect(updatedCfg.mcp.existing).toBeTruthy();
      expect(updatedCfg.mcp['books-word-converter'].type).toBe('local');
      expect(updatedCfg.mcp['books-word-converter'].environment.CONVERTER_SERVER_URL).toBe(
        'https://pdf-to-word-markdown-text-converter.ai.studio'
      );
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
      if (prevGenAi !== undefined) process.env.GOOGLE_GENERATIVE_AI_API_KEY = prevGenAi;
      if (prevServer !== undefined) process.env.CONVERTER_SERVER_URL = prevServer;
    }

    // Spin up a local HTTP server simulating Google AI Studio / Cloud Run 302 -> HTML login redirect
    const redirectServer = http.createServer((_req, res) => {
      res.writeHead(302, {
        Location: 'https://accounts.google.com/ServiceLogin',
        'Content-Type': 'text/html; charset=utf-8',
      });
      res.end('<html><body>Redirecting to login...</body></html>');
    });
    await new Promise<void>((resolve) => redirectServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = redirectServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const savedGemini = process.env.GEMINI_API_KEY;
      const savedGoogle = process.env.GOOGLE_API_KEY;
      const savedGenAi = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      try {
        const client = createConverterClient({
          serverUrl: `http://127.0.0.1:${port}`,
          geminiApiKey: '',
        });

        const health = await client.checkServerConnectivity(true);
        expect(health.ok).toBe(false);
        expect(health.authRedirect).toBe(true);

        // Blank 1-page PDF simulating a scanned image book with no text layer
        const blankPdfDoc = await PDFDocument.create();
        blankPdfDoc.addPage([400, 400]);
        const blankBytes = Buffer.from(await blankPdfDoc.save());

        let caughtErr: any = null;
        try {
          await client.convertChunkResilient(
            blankBytes.toString('base64'),
            blankBytes,
            'scanned_book.pdf',
            'application/pdf',
            'auto',
            'off'
          );
        } catch (err) {
          caughtErr = err;
        }
        expect(caughtErr).toBeTruthy();
        expect(caughtErr.code).toBe('REMOTE_AUTH_REDIRECT_AND_NO_GEMINI_KEY');
        expect(caughtErr.nonRetryable).toBe(true);
        expect(caughtErr.message).toContain('opencode.json');
        expect(caughtErr.message).toContain('{env:GEMINI_API_KEY}');
      } finally {
        if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
        if (savedGoogle !== undefined) process.env.GOOGLE_API_KEY = savedGoogle;
        if (savedGenAi !== undefined) process.env.GOOGLE_GENERATIVE_AI_API_KEY = savedGenAi;
      }
    } finally {
      await new Promise<void>((resolve) => redirectServer.close(() => resolve()));
    }
  });
});
