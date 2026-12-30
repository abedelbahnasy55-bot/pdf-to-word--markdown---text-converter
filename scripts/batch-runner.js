#!/usr/bin/env node
/**
 * Standalone CLI Batch Runner v3.3.0 for High-Volume Arabic & Bilingual Books.
 * Powered by unified lib/converter.js + lib/docx-builder.js (100% shared with mcp-server.js).
 *
 * Key Capabilities:
 * - Zero code drift with MCP Server: shares exact HTTP retry/timeout engine, quality-gated local
 *   digital PDF extraction, Flash-first Gemini fallback, adaptive chunk halving (6->3->1),
 *   per-chunk atomic checkpoints (.checkpoints/), and calibrated bilingual DOCX builder.
 * - Preserves nested subdirectory structure in outputDir and ZIP archives (علمي/ & أدبي/ never overwrite).
 * - Atomic batch_resume.json persistence + scheduled ZIP archiving every N books.
 * - Full support for SVG/Crop diagrams (--diagrams=auto|svg|crop|off) and Smart Numbering presets.
 *
 * Usage:
 *   node batch-runner.js --input="D:/books" --output="D:/word_output" --bundle-size=15 \
 *     --diagrams=auto --font-profile=bilingual_publication --numbering-preset=fix_anomalies_only
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  CLI_SUITE_VERSION,
  NUMBERING_PRESETS,
  ensureDependencies,
  ensureSharedModules,
  getLoadedDeps,
  extractTypographyOptions,
  extractMarkdownFromDocxBuffer,
  refineAndExportDocument,
} from './lib/docx-builder.js';
import {
  DEFAULT_CONVERTER_SERVER_URL,
  loadLocalEnvConfig,
  createConverterClient,
  scanSupportedBooks,
  resolvePreservedOutputPaths,
  saveJsonAtomic,
  readJsonSafe,
} from './lib/converter.js';

const args = process.argv.slice(2);
function getArg(name, fallback = '') {
  const prefix = `--${name}=`;
  const found = args.find((a) => a.startsWith(prefix));
  if (found) return found.slice(prefix.length).replace(/^["']|["']$/g, '');
  const idx = args.indexOf(`--${name}`);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1].replace(/^["']|["']$/g, '');
  }
  return fallback;
}
function hasFlag(name) {
  return args.includes(`--${name}`);
}

const RESOLVED_ENV = loadLocalEnvConfig();
const INPUT_DIR = getArg('input') || getArg('i');
const OUTPUT_DIR = getArg('output') || getArg('o') || './converted_output';
const BUNDLE_SIZE = Math.max(1, parseInt(getArg('bundle-size', '15'), 10) || 15);
const SERVER_URL = (
  getArg('server') ||
  RESOLVED_ENV.serverUrl ||
  DEFAULT_CONVERTER_SERVER_URL
).replace(/\/+$/, '');
const GEMINI_API_KEY = getArg('api-key') || RESOLVED_ENV.geminiApiKey || '';
const TEAM_ACCESS_CODE = getArg('team-code') || RESOLVED_ENV.teamAccessCode || '';
const EXTRACTION_MODE = getArg('mode', 'auto'); // auto | server_first | local_ocr | digital_only
const DIAGRAM_MODE_RAW = getArg('diagrams') || getArg('diagram-mode') || 'auto'; // auto | svg | crop | off
const FONT_PROFILE = getArg('font-profile', 'bilingual_publication');
const ARABIC_FONT = getArg('arabic-font', '');
const ENGLISH_FONT = getArg('english-font', '');
const DIRECTION = getArg('direction', 'auto');
const NUMBERING_MODE = getArg('numbering-mode', 'preserve_source');
const NUMBERING_PRESET_RAW = getArg('numbering-preset', 'exact_source');
const NUMBERING_PRESET = NUMBERING_PRESETS.includes(NUMBERING_PRESET_RAW)
  ? NUMBERING_PRESET_RAW
  : 'exact_source';
const DEEP_VERIFY = hasFlag('deep-verify');

function printHelp() {
  console.log(`
==========================================================================
  PDF to Word CLI Batch Runner v${CLI_SUITE_VERSION} (Arabic & Bilingual Studio)
  Adaptive Chunking · Per-Chunk Checkpoints · Subfolder Preservation
==========================================================================
Usage:
  node batch-runner.js --input="<books_folder>" --output="<output_folder>" [options]

Options:
  --input=<dir>              Source directory containing PDF, DOCX, MD, TXT, or Images (required)
  --output=<dir>             Output directory for .docx, .md, and scheduled ZIP bundles (default: ./converted_output)
  --bundle-size=<N>          Books per scheduled ZIP bundle (default: 15)
  --server=<url>             Converter server URL (default: ${DEFAULT_CONVERTER_SERVER_URL})
  --team-code=<code>         Team access code (or TEAM_ACCESS_CODE env)
  --api-key=<key>            Optional Gemini API key for direct offline OCR fallback (or GEMINI_API_KEY env)
  --mode=<mode>              auto | server_first | local_ocr | digital_only (default: auto)
  --diagrams=<mode>          auto | svg | crop | off (default: auto)
  --font-profile=<id>        bilingual_publication | heritage_azhari | academic_editorial | modern_crisp | cairo_modern
  --arabic-font=<name>       Custom Arabic font override (e.g. "Amiri", "Traditional Arabic")
  --english-font=<name>      Custom English font override (e.g. "Plus Jakarta Sans", "Calibri")
  --direction=<dir>          auto | rtl | ltr (default: auto)
  --numbering-mode=<mode>    preserve_source | rebuild_clean | strip_all (default: preserve_source)
  --numbering-preset=<id>    exact_source | fix_anomalies_only | azhar_exam_clean | circled_mcq_academic | strip_all
  --deep-verify              Run optional contextual & Quranic Uthmani verification when online
  --help                     Show this help message
`);
}

async function runBatch() {
  if (hasFlag('help') || hasFlag('h')) {
    printHelp();
    process.exit(0);
  }

  if (!INPUT_DIR || !fs.existsSync(INPUT_DIR)) {
    console.error('[خطأ] يرجى تحديد مجلد الكتب الصحيح عبر --input="مسار_المجلد"');
    process.exit(1);
  }

  const depsOk = await ensureDependencies({
    autoInstall: true,
    log: (m) => console.log(`[CLI] ${m}`),
  });
  if (!depsOk) {
    console.error('[خطأ] تعذر تحميل الحزم المطلوبة (pdf-lib, docx, jszip). يرجى تشغيل npm install أولاً.');
    process.exit(1);
  }

  const { JSZip } = getLoadedDeps();
  const { sharedDiagramCore } = await ensureSharedModules();
  const DIAGRAM_MODE = sharedDiagramCore.normalizeDiagramMode(DIAGRAM_MODE_RAW);

  const converter = createConverterClient({
    serverUrl: SERVER_URL,
    geminiApiKey: GEMINI_API_KEY,
    teamAccessCode: TEAM_ACCESS_CODE,
    clientId: process.env.CLI_CLIENT_ID || 'node-batch-cli',
    deviceLabel: `Node Batch Runner v${CLI_SUITE_VERSION} (${process.platform})`,
    log: (msg) => console.log(`  [Engine] ${msg}`),
  });

  const typoOptions = extractTypographyOptions({
    font_profile: FONT_PROFILE,
    arabic_font: ARABIC_FONT || undefined,
    english_font: ENGLISH_FONT || undefined,
    direction: DIRECTION,
    numbering_mode: NUMBERING_MODE,
    numbering_preset: NUMBERING_PRESET,
  });

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const scan = scanSupportedBooks(INPUT_DIR, true);
  const books = scan.files;

  console.log('==========================================================================');
  console.log(`  PDF to Word CLI Batch Runner v${CLI_SUITE_VERSION} — محرك التحويل المجمّع الاحترافي`);
  console.log('==========================================================================');
  console.log(`  مجلد الإدخال:        ${path.resolve(INPUT_DIR)}`);
  console.log(`  مجلد المخرجات:       ${path.resolve(OUTPUT_DIR)}`);
  console.log(`  إجمالي الملفات:      ${books.length} ملفاً (${scan.totalSizeGB} GB)`);
  console.log(`  وضع الاستخراج:       ${EXTRACTION_MODE} | وضع الرسومات: ${DIAGRAM_MODE}`);
  console.log(`  نسق الخطوط:          ${typoOptions.fontProfile} | الترقيم: ${typoOptions.numberingPreset}`);
  console.log(`  حجم حزمة ZIP:        كل ${BUNDLE_SIZE} كتاباً | حفظ هيكل المجلدات الفرعية: مفعل`);
  console.log(`  الخادم:              ${SERVER_URL}`);
  console.log('==========================================================================\n');

  if (books.length === 0) {
    console.log('لم يتم العثور على ملفات مدعومة في المجلد المحدد.');
    process.exit(0);
  }

  const resumeFile = path.join(OUTPUT_DIR, 'batch_resume.json');
  const resumeState = readJsonSafe(resumeFile, {
    completed: [],
    failed: [],
    bundleIndex: 1,
    version: CLI_SUITE_VERSION,
  });
  if (!Array.isArray(resumeState.completed)) resumeState.completed = [];
  if (!Array.isArray(resumeState.failed)) resumeState.failed = [];
  if (!resumeState.bundleIndex) resumeState.bundleIndex = 1;

  const completedSet = new Set(resumeState.completed);
  const remaining = books.filter((b) => !completedSet.has(b.path));
  console.log(`المتبقي للمعالجة: ${remaining.length} ملفاً (تم تخطي ${completedSet.size} محولاً مسبقاً).\n`);

  let currentBatchFiles = [];

  for (let i = 0; i < remaining.length; i++) {
    const book = remaining[i];
    const paths = resolvePreservedOutputPaths(INPUT_DIR, book.path, OUTPUT_DIR);
    const displayRel = paths.relativeDir ? `${paths.relativeDir}/${book.name}` : book.name;
    console.log(`[${i + 1}/${remaining.length}] جاري تحويل: ${displayRel} (${book.sizeMB} MB)...`);

    try {
      let rawMarkdown = '';
      let totalPages = 1;
      let extractionMethod = 'local';

      if (book.ext === '.md' || book.ext === '.markdown' || book.ext === '.txt') {
        rawMarkdown = fs.readFileSync(book.path, 'utf-8');
        extractionMethod = 'local_text_retypeset';
        totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
      } else if (book.ext === '.docx') {
        rawMarkdown = await extractMarkdownFromDocxBuffer(fs.readFileSync(book.path));
        extractionMethod = 'local_docx_upgrade';
        totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
      } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(book.ext)) {
        const imgBytes = fs.readFileSync(book.path);
        const mime =
          book.ext === '.png' ? 'image/png' : book.ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const res = await converter.convertChunkResilient(
          imgBytes.toString('base64'),
          null,
          book.name,
          mime,
          EXTRACTION_MODE,
          DIAGRAM_MODE
        );
        rawMarkdown = res.markdown;
        extractionMethod = res.method;
      } else if (book.ext === '.pdf') {
        const pdfRes = await converter.convertPdfWithAdaptiveChunkingAndCheckpoints({
          filePath: book.path,
          fileName: book.name,
          outputDir: OUTPUT_DIR,
          extractionMode: EXTRACTION_MODE,
          diagramMode: DIAGRAM_MODE,
          resumeCheckpoints: true,
        });
        rawMarkdown = pdfRes.markdown;
        totalPages = pdfRes.totalPages;
        extractionMethod = pdfRes.extractionMethod;
      } else {
        throw new Error(`Unsupported file extension: ${book.ext}`);
      }

      fs.mkdirSync(paths.targetDir, { recursive: true });
      const exported = await refineAndExportDocument({
        title: paths.baseName,
        rawMarkdown,
        outputDir: paths.targetDir,
        baseName: paths.baseName,
        typoOptions,
        deepVerify: DEEP_VERIFY,
        deepVerifyFn: DEEP_VERIFY ? converter.runOptionalDeepContextualVerify : null,
        writeMarkdown: true,
        customDocxOutPath: paths.docxPath,
        author: `PDF to Word CLI Runner v${CLI_SUITE_VERSION}`,
      });

      console.log(
        `  ✓ تم بنجاح: ${paths.zipDocxArcPath} (${totalPages} صفحة | جودة QA: ${exported.refined.qaReport.qualityScore}% | المحرك: ${extractionMethod} | الرسومات: ${exported.diagramsCount})\n`
      );

      completedSet.add(book.path);
      resumeState.completed = Array.from(completedSet);
      resumeState.updatedAt = new Date().toISOString();
      saveJsonAtomic(resumeFile, resumeState);

      currentBatchFiles.push({
        bookName: displayRel,
        totalPages,
        docxPath: exported.docxPath,
        markdownPath: exported.markdownPath,
        zipDocxArcPath: paths.zipDocxArcPath,
        zipMdArcPath: paths.zipMdArcPath,
        qaScore: exported.refined.qaReport.qualityScore,
        extractionMethod,
        diagramsCount: exported.diagramsCount,
      });

      if (currentBatchFiles.length >= BUNDLE_SIZE || i === remaining.length - 1) {
        const batchNum = resumeState.bundleIndex++;
        const zip = new JSZip();
        const zipName = `حزمة_الكتب_المضغوطة_${batchNum}_عدد_${currentBatchFiles.length}_كتاب.zip`;
        const zipPath = path.join(OUTPUT_DIR, zipName);

        const summaryLines = [
          '====================================================',
          `حزمة الكتب المحولة المجدولة رقم: ${batchNum}`,
          `الإصدار: CLI Runner v${CLI_SUITE_VERSION}`,
          `تاريخ الإنشاء: ${new Date().toLocaleString('ar-EG')}`,
          `عدد الكتب في هذه الحزمة: ${currentBatchFiles.length}`,
          `نسق الخطوط: ${typoOptions.fontProfile}`,
          `نظام الترقيم: ${typoOptions.numberingPreset}`,
          `وضع الرسومات: ${DIAGRAM_MODE}`,
          '====================================================\n',
        ];

        for (const item of currentBatchFiles) {
          if (item.docxPath && fs.existsSync(item.docxPath)) {
            zip.file(item.zipDocxArcPath, fs.readFileSync(item.docxPath));
          }
          if (item.markdownPath && fs.existsSync(item.markdownPath)) {
            zip.file(item.zipMdArcPath, fs.readFileSync(item.markdownPath));
          }
          summaryLines.push(
            `• ${item.bookName} (${item.totalPages} صفحة | جودة QA: ${item.qaScore}% | رسومات: ${item.diagramsCount} | المحرك: ${item.extractionMethod})`
          );
        }

        zip.file('فهرس_الحزمة_والإحصائيات.txt', summaryLines.join('\n'));
        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        fs.writeFileSync(zipPath, zipBuffer);
        console.log(`  ★ تم إنشاء الحزمة المضغوطة: ${zipName}\n`);

        currentBatchFiles = [];
        resumeState.updatedAt = new Date().toISOString();
        saveJsonAtomic(resumeFile, resumeState);
      }
    } catch (err) {
      console.error(`  ✗ تعثر تحويل ${displayRel}: ${err?.message || err}\n`);
      resumeState.failed.push({
        file: book.path,
        relativePath: displayRel,
        error: err?.message || String(err),
        timestamp: new Date().toISOString(),
      });
      resumeState.updatedAt = new Date().toISOString();
      saveJsonAtomic(resumeFile, resumeState);
    }
  }

  console.log('==========================================================================');
  console.log(`  اكتملت المعالجة! المكتمل: ${resumeState.completed.length} | الفاشل: ${resumeState.failed.length}`);
  console.log(`  المخرجات محفوظة في: ${path.resolve(OUTPUT_DIR)}`);
  console.log('==========================================================================');
}

runBatch().catch((err) => {
  console.error('[Fatal CLI Error]', err?.message || err);
  process.exit(1);
});
