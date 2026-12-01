import fs from 'node:fs';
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
} from '../shared/arabicPipelineCore.js';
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

describe('MCP Server v3.1.0 JSON-RPC Protocol, Full Website Parity & Offline Resilience', () => {
  it('responds to initialize (v3.1.0), tools/list (14 tools), check_pipeline_health, and export_markdown_to_docx cleanly over stdio when server is down', async () => {
    const outDir = makeTempDir();
    const docxOutPath = path.join(outDir, 'bilingual_test.docx');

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
            markdown: '# عنوان رئيسي\n\nيدعم التصدير Offline Mode بالكامل مع كلمات Arabic و English متداخلة و <u>تسطير نحوي</u>.',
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
    expect(initResp?.result?.serverInfo?.version).toBe('3.1.0');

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
    ]);

    const healthResp = responses.find((r) => r.id === 3);
    const healthData = JSON.parse(healthResp.result.content[0].text);
    expect(healthData.version).toBe('3.1.0');
    expect(healthData.totalTools).toBe(14);
    expect(healthData.remoteServerReachable).toBe(false);
    expect(healthData.offlineCapabilities.localDigitalPdfExtractorReady).toBe(true);
    expect(healthData.offlineCapabilities.localDocxUpgradeAndAuditReady).toBe(true);
    expect(healthData.offlineCapabilities.sharedQaPipelineLoaded).toBe(true);
    expect(healthData.offlineCapabilities.numberingEngineReady).toBe(true);
    expect(healthData.offlineCapabilities.smartCorrectionReady).toBe(true);
    expect(healthData.offlineCapabilities.semanticSearchReady).toBe(true);
    expect(healthData.offlineCapabilities.underlinePreservationReady).toBe(true);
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
    expect(docXml).toContain('Traditional Arabic');
    expect(docXml).toContain('Calibri');
    expect(docXml).toContain('Offline Mode');
    expect(docXml).toContain('<w:u ');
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

describe('Website Plain-Text Sanitizer & MCP / CLI v3.1.0 Bundle Integrity', () => {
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

  it('validates syntax of scripts/mcp-server.js, scripts/batch-runner.js, and Python batch_runner.py plus all 6 shared bundle modules', async () => {
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/mcp-server.js')]);
    await execFileAsync(process.execPath, ['--check', path.resolve(process.cwd(), 'scripts/batch-runner.js')]);

    // Verify all 6 shared modules required for standalone bundle.zip exist on disk
    const requiredBundleShared = [
      path.resolve(process.cwd(), 'shared/arabicPipelineCore.js'),
      path.resolve(process.cwd(), 'shared/typographyDocxCore.js'),
      path.resolve(process.cwd(), 'shared/transcriptionPrompt.js'),
      path.resolve(process.cwd(), 'scripts/shared/docxNumberingCore.js'),
      path.resolve(process.cwd(), 'scripts/shared/docxNumberingRulesCore.js'),
      path.resolve(process.cwd(), 'scripts/shared/semanticSearchCore.js'),
    ];
    for (const filePath of requiredBundleShared) {
      expect(fs.existsSync(filePath), `Missing bundled shared module: ${filePath}`).toBe(true);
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
});
