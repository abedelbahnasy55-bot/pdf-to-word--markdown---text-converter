import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as docx from 'docx';
import JSZip from 'jszip';
import { isUnsafeArchiveEntryName, loadSafeZip } from '../shared/safeZipCore';
import {
  autoFixDocxPrePublish,
  batchExportStyledWordAndIdml,
  buildAndInspectIdmlFromDocx,
  buildParagraphDiffFromAnalyses,
  inspectIdmlPackage,
} from '../shared/docxPublishWorkbenchCore';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';
import { analyzeDocxForStyling } from '../shared/docxStylingCore';
import { csrfOriginGuardMiddleware } from '../server/middleware/errorHandlers';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
});

async function buildRichArabicDocx(title = 'اختبار النحو التطبيقي'): Promise<Uint8Array> {
  const markdown = `# ${title}

## الوحدة الأولى: المنادى وأحكامه

المنادى هو الاسم المطلوب إقباله بحرف من أحرف النداء.

قال تعالى: ﴿يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ﴾

السؤال الأول: أعرب ما تحته خط في قوله: يا <u>خالدُ</u> أقبلْ.

1- 1- راجع أحكام المنادى المضاف.
2- قارن بين النكرة المقصودة وغير المقصودة.

| النوع | الحكم الإعرابي |
| --- | --- |
| علم مفرد | مبني على الضم |
| مضاف | منصوب بالفتحة |
`;
  const buf = await buildDocxBinary(
    {
      title,
      markdown,
      isRtl: true,
      fontProfile: 'bilingual_publication',
    },
    { docx, JSZip }
  );
  return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
}

describe('safeZipCore Archive Security Guards', () => {
  it('flags unsafe archive entry paths (traversal, drive letters, null bytes, leading slashes)', () => {
    expect(isUnsafeArchiveEntryName('../evil.xml')).toBe(true);
    expect(isUnsafeArchiveEntryName('word/../../etc/passwd')).toBe(true);
    expect(isUnsafeArchiveEntryName('/abs/path.xml')).toBe(true);
    expect(isUnsafeArchiveEntryName('C:\\windows\\system32\\cmd.exe')).toBe(true);
    expect(isUnsafeArchiveEntryName('word/document.xml\0.txt')).toBe(true);
    expect(isUnsafeArchiveEntryName('word/document.xml')).toBe(false);
    expect(isUnsafeArchiveEntryName('Stories/Story_u100.xml')).toBe(false);
  });

  it('rejects non-ZIP payloads cleanly via magic-byte check', async () => {
    const fake = new TextEncoder().encode('NOT_A_ZIP_FILE_AT_ALL');
    await expect(loadSafeZip(fake)).rejects.toThrow(/صيغة|ZIP|أرشيف/i);
  });

  it('rejects archives containing path traversal entries', async () => {
    const zip = new JSZip();
    zip.file('../escape.xml', '<evil/>');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(loadSafeZip(bytes)).rejects.toThrow(/مسار|آمن|خطير/i);
  });

  it('rejects archives exceeding maxEntries limit', async () => {
    const zip = new JSZip();
    for (let i = 0; i < 6; i++) {
      zip.file(`entry_${i}.txt`, 'ok');
    }
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(loadSafeZip(bytes, { maxEntries: 4 })).rejects.toThrow(/عدد الملفات|الحد/i);
  });

  it('accepts a valid generated .docx archive', async () => {
    const raw = await buildRichArabicDocx();
    const loaded = await loadSafeZip(raw);
    expect(loaded.file('word/document.xml')).toBeTruthy();
  });
});

describe('docxPublishWorkbenchCore (Auto-Fix, Diff, IDML Inspector & Batch Export)', () => {
  it('autoFixDocxPrePublish repairs styling & double-numbering, raises or maintains readiness, and preserves Quran & underlines', async () => {
    const rawDocx = await buildRichArabicDocx('ملف_فحص_وإصلاح');
    const fixed = await autoFixDocxPrePublish(rawDocx, {
      kitId: 'editorial_book',
      pageFormat: 'B5',
      cleanDirectFormatting: true,
      fixNumbering: true,
    });

    expect(fixed.fixedDocxBuffer.byteLength).toBeGreaterThan(1000);
    expect(fixed.afterAudit.readinessPercent).toBeGreaterThanOrEqual(
      fixed.beforeAudit.readinessPercent
    );
    expect(fixed.actionsTaken.length).toBeGreaterThan(0);
    expect(fixed.diff.totalCompared).toBeGreaterThan(0);

    // Check verbatim invariants preserved inside repaired docx XML
    const outZip = await loadSafeZip(fixed.fixedDocxBuffer);
    const docXml = (await outZip.file('word/document.xml')?.async('string')) || '';
    expect(docXml).toContain('﴿');
    expect(docXml).toContain('﴾');
    expect(docXml).toContain('<w:u ');
  });

  it('buildParagraphDiffFromAnalyses accurately identifies style and text edits', async () => {
    const raw = await buildRichArabicDocx();
    const a1 = await analyzeDocxForStyling(raw);
    const fixed = await autoFixDocxPrePublish(raw, { kitId: 'editorial_book' });
    const diff = buildParagraphDiffFromAnalyses(a1, fixed.afterAnalysis);
    expect(diff.totalCompared).toBe(a1.blocks.length);
    expect(diff.entries.length).toBe(a1.blocks.length);
    expect(diff.changedCount).toBeGreaterThanOrEqual(diff.styleChangedCount);
  });

  it('inspectIdmlPackage & buildAndInspectIdmlFromDocx verify IDML RTL integrity, styles, fonts, swatches & invariants', async () => {
    const raw = await buildRichArabicDocx();
    const { idmlBuffer, inspection } = await buildAndInspectIdmlFromDocx(raw, {
      documentName: 'كتاب_النحو.docx',
      kitId: 'editorial_book',
      pageFormat: 'B5',
    });

    expect(inspection.valid).toBe(true);
    expect(inspection.pageBinding).toBe('RightToLeft');
    expect(inspection.pageFormat).toBe('B5');
    expect(inspection.paragraphStyles.length).toBeGreaterThanOrEqual(5);
    expect(inspection.characterStyles.length).toBeGreaterThanOrEqual(2);
    expect(inspection.colorSwatches.length).toBeGreaterThanOrEqual(1);
    expect(inspection.fontFamilies.length).toBeGreaterThanOrEqual(1);
    expect(inspection.storyStats.underlineRangesCount).toBeGreaterThanOrEqual(1);
    expect(inspection.storyStats.tablesCount).toBeGreaterThanOrEqual(1);

    const directInspect = await inspectIdmlPackage(idmlBuffer);
    expect(directInspect.valid).toBe(true);
    expect(directInspect.integrityChecks.every((c) => c.passed)).toBe(true);
  });

  it('batchExportStyledWordAndIdml bundles multiple chapters into word/, indesign_idml/, reports/ and enforces max 20 files', async () => {
    const d1 = await buildRichArabicDocx('الفصل الأول');
    const d2 = await buildRichArabicDocx('الفصل الثاني');

    const batch = await batchExportStyledWordAndIdml(
      [
        { fileName: 'chapter_1.docx', docxBuffer: d1 },
        { fileName: 'chapter_2.docx', docxBuffer: d2 },
      ],
      {
        packName: 'nahw_series',
        kitId: 'editorial_book',
        pageFormat: 'B5',
      }
    );

    expect(batch.fileCount).toBe(2);
    expect(batch.chapters.length).toBe(2);
    expect(batch.avgReadinessPercent).toBeGreaterThan(50);

    const zip = await loadSafeZip(batch.zipBuffer);
    const names = Object.keys(zip.files);
    expect(names.some((n) => n.startsWith('word/') && n.endsWith('.docx'))).toBe(true);
    expect(names.some((n) => n.startsWith('indesign_idml/') && n.endsWith('.idml'))).toBe(true);
    expect(names.some((n) => n.startsWith('reports/') && n.endsWith('.json'))).toBe(true);
    expect(names).toContain('InDesign_Style_Map.txt');
    expect(names).toContain('batch_summary.json');

    // Enforce max 20 files limit
    const tooMany = Array.from({ length: 21 }, (_, i) => ({
      fileName: `ch_${i}.docx`,
      docxBuffer: d1,
    }));
    await expect(batchExportStyledWordAndIdml(tooMany)).rejects.toThrow(/20/);
  });
});

describe('csrfOriginGuardMiddleware', () => {
  function runGuard(method: string, headers: Record<string, string>) {
    let statusCode = 200;
    let body: any = null;
    const responseHeaders: Record<string, string> = {};
    let nextCalled = false;
    const req: any = {
      method,
      headers,
      header(name: string) {
        return headers[name.toLowerCase()];
      },
      get(name: string) {
        return headers[name.toLowerCase()];
      },
    };
    const res: any = {
      setHeader(name: string, val: string) {
        responseHeaders[name.toLowerCase()] = val;
        return this;
      },
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: any) {
        body = payload;
        return this;
      },
    };
    csrfOriginGuardMiddleware(req, res, () => {
      nextCalled = true;
    });
    return { statusCode, body, responseHeaders, nextCalled };
  }

  it('allows safe GET requests regardless of Origin', () => {
    const r = runGuard('GET', { origin: 'https://other.example', host: 'localhost:3000' });
    expect(r.nextCalled).toBe(true);
  });

  it('allows POST requests with no Origin header (CLI / server-to-server / curl)', () => {
    const r = runGuard('POST', { host: 'localhost:3000' });
    expect(r.nextCalled).toBe(true);
  });

  it('allows same-host POST requests', () => {
    const r = runGuard('POST', {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
    });
    expect(r.nextCalled).toBe(true);
  });

  it('blocks cross-origin POST requests from untrusted domains with HTTP 403', () => {
    const r = runGuard('POST', {
      origin: 'https://evil-attacker.example',
      host: 'localhost:3000',
    });
    expect(r.nextCalled).toBe(false);
    expect(r.statusCode).toBe(403);
    expect(r.body?.code).toBe('ORIGIN_FORBIDDEN');
  });
});

describe('MCP Server v3.6.0 Offline Workbench Tools (stdio JSON-RPC)', () => {
  it('executes autofix_docx_pre_publish, inspect_indesign_idml, and batch_export_styled_word_and_idml offline', async () => {
    const dir = makeTempDir();
    const doc1 = path.join(dir, 'ch1.docx');
    const doc2 = path.join(dir, 'ch2.docx');
    const fixedOut = path.join(dir, 'ch1_fixed.docx');
    const batchOut = path.join(dir, 'batch_out.zip');

    fs.writeFileSync(doc1, Buffer.from(await buildRichArabicDocx('الفصل الأول')));
    fs.writeFileSync(doc2, Buffer.from(await buildRichArabicDocx('الفصل الثاني')));

    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'autofix_docx_pre_publish',
          arguments: { docx_path: doc1, output_path: fixedOut, kit_id: 'editorial_book', page_format: 'B5' },
        },
      },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'inspect_indesign_idml',
          arguments: { docx_path: doc1, kit_id: 'editorial_book', page_format: 'B5' },
        },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'batch_export_styled_word_and_idml',
          arguments: {
            docx_paths: [doc1, doc2],
            output_zip_path: batchOut,
            pack_name: 'mcp_series',
            kit_id: 'editorial_book',
            page_format: 'B5',
          },
        },
      },
    ];

    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/mcp-server.js'], {
        cwd: process.cwd(),
        env: { ...process.env, PDF_CONVERTER_API_URL: 'http://127.0.0.1:9' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk.toString()));
      child.on('error', reject);
      child.on('close', () => resolve(out));
      for (const req of requests) {
        child.stdin.write(JSON.stringify(req) + '\n');
      }
      child.stdin.end();
    });

    const responses = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    const r1 = responses.find((r) => r.id === 1);
    expect(r1?.result?.serverInfo?.version).toBe('3.7.0');

    const r2 = JSON.parse(responses.find((r) => r.id === 2).result.content[0].text);
    expect(r2.outputFile).toBeTruthy();
    expect(fs.existsSync(fixedOut)).toBe(true);
    expect(r2.afterReadinessPercent).toBeGreaterThanOrEqual(r2.beforeReadinessPercent);

    const r3 = JSON.parse(responses.find((r) => r.id === 3).result.content[0].text);
    expect(r3.inspection?.valid).toBe(true);
    expect(r3.inspection?.pageBinding).toBe('RightToLeft');

    const r4 = JSON.parse(responses.find((r) => r.id === 4).result.content[0].text);
    expect(r4.fileCount).toBe(2);
    expect(fs.existsSync(batchOut)).toBe(true);
  });
});
