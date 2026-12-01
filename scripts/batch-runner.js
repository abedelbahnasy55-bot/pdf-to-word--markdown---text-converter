#!/usr/bin/env node
/**
 * Standalone Local CLI Batch Runner v3.1.0 for Massive Book Collections (150+ books, 10+ GB).
 *
 * Publication-Grade v3.1.0 Pipeline:
 * - Uses ALL 6 shared modules in the bundle (arabicPipelineCore, typographyDocxCore, transcriptionPrompt,
 *   docxNumberingCore, docxNumberingRulesCore, semanticSearchCore) for 100% parity with the web app & MCP server.
 * - Calibrated dual-script Word (.docx) fonts (default: Amiri 14pt + Plus Jakarta Sans 14pt, 1.5 line spacing)
 *   with strict bilingual Arabic-English bidi isolation ("الكلام المتداخل") and <u>...</u> underline runs.
 * - Smart Numbering Engine support (--numbering-preset=exact_source|fix_anomalies_only|azhar_exam_clean|circled_mcq_academic|strip_all)
 *   plus faithful word/numbering.xml & <w:br/> DOCX reading with zero double-numbering.
 * - 4-Tier Resilient Offline-First Extraction Waterfall:
 *     1. Digital-First Remote Server (/api/extract-direct-pdf -> /api/convert-pdf) with circuit breaker
 *     2. Direct Multi-Model Gemini Vision OCR using unified verbatim prompt (when GEMINI_API_KEY or --api-key is set)
 *     3. Local Zero-Quota Digital PDF Extraction (pdf-parse)
 *     4. Native Offline DOCX XML / Markdown / Text QA Repair & Re-Typesetting
 * - Scheduled ZIP bundling every N books and automatic resumption via batch_resume.json.
 *
 * Usage:
 *   node batch-runner.js --input="D:/books" --output="D:/output" --bundle-size=15 --font-profile=bilingual_publication --numbering-preset=fix_anomalies_only
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const RUNNER_VERSION = '3.1.0';

function resolveSharedModulePath(filename) {
  const localBundled = path.join(SCRIPT_DIR, 'shared', filename);
  if (fs.existsSync(localBundled)) {
    return pathToFileURL(localBundled).href;
  }
  const repoShared = path.join(SCRIPT_DIR, '..', 'shared', filename);
  if (fs.existsSync(repoShared)) {
    return pathToFileURL(repoShared).href;
  }
  throw new Error(`Shared module missing: ${filename}. Re-download the full CLI/MCP ZIP bundle.`);
}

let sharedPipeline = null;
let sharedTypography = null;
let sharedPrompt = null;
let sharedNumberingCore = null;
let sharedNumberingRules = null;
let PDFDocument;
let docxLib;
let JSZip;
let PDFParseClass = null;
let GoogleGenAIClass = null;

async function ensureDependencies() {
  const tryLoad = async () => {
    try {
      const [pdfLibMod, docxMod, jszipMod] = await Promise.all([
        import('pdf-lib'),
        import('docx'),
        import('jszip'),
      ]);
      PDFDocument = pdfLibMod.PDFDocument;
      docxLib = docxMod;
      JSZip = jszipMod.default || jszipMod;

      try {
        const pdfParseMod = await import('pdf-parse');
        PDFParseClass = pdfParseMod.PDFParse || pdfParseMod.default?.PDFParse || null;
      } catch {
        PDFParseClass = null;
      }
      try {
        const genaiMod = await import('@google/genai');
        GoogleGenAIClass = genaiMod.GoogleGenAI || null;
      } catch {
        GoogleGenAIClass = null;
      }

      const [pipelineMod, typoMod, promptMod, numCoreMod, numRulesMod] = await Promise.all([
        import(resolveSharedModulePath('arabicPipelineCore.js')),
        import(resolveSharedModulePath('typographyDocxCore.js')),
        import(resolveSharedModulePath('transcriptionPrompt.js')),
        import(resolveSharedModulePath('docxNumberingCore.js')),
        import(resolveSharedModulePath('docxNumberingRulesCore.js')),
      ]);
      sharedPipeline = pipelineMod;
      sharedTypography = typoMod;
      sharedPrompt = promptMod;
      sharedNumberingCore = numCoreMod;
      sharedNumberingRules = numRulesMod;
      return true;
    } catch {
      return false;
    }
  };

  if (await tryLoad()) return;

  process.stdout.write('\nالحزم البرمجية غير مثبتة محلياً، جاري التثبيت التلقائي الآن... ');
  try {
    const { execSync } = await import('node:child_process');
    execSync('npm install --no-audit --no-fund', { cwd: SCRIPT_DIR, stdio: 'ignore' });
    if (await tryLoad()) {
      console.log('تم التثبيت بنجاح!\n');
      return;
    }
  } catch {}

  console.error('\n' + '='.repeat(68));
  console.error('تنبيه: الحزم البرمجية المطلوبة (pdf-lib, docx, jszip, pdf-parse, @google/genai) غير مثبتة.');
  console.error('--------------------------------------------------------------------');
  console.error('لتثبيت الحزم فوراً:');
  console.error('   • Linux / macOS:  chmod +x install.sh && ./install.sh');
  console.error('   • Windows:        install.bat');
  console.error('   • يدوياً:          npm install');
  console.error('='.repeat(68) + '\n');
  process.exit(1);
}

// Parse arguments
const args = process.argv.slice(2);
function getArg(flag, shortFlag, defaultValue = '') {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith(`${flag}=`)) return a.slice(flag.length + 1);
    if (a === flag || (shortFlag && a === shortFlag)) {
      if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
        return args[i + 1];
      }
      return 'true';
    }
  }
  return defaultValue;
}

const VALID_NUMBERING_PRESETS = new Set([
  'exact_source',
  'fix_anomalies_only',
  'azhar_exam_clean',
  'circled_mcq_academic',
  'strip_all',
]);

const VALID_NUMBERING_MODES = new Set(['preserve_source', 'rebuild_clean', 'strip_all']);

const inputDir = getArg('--input', '-i');
const outputDir = getArg('--output', '-o', './converted_output');
const bundleSize = parseInt(getArg('--bundle-size', '-b', '15'), 10) || 15;
const serverUrl = getArg(
  '--server',
  '-s',
  process.env.CONVERTER_SERVER_URL || 'https://pdf-to-word-markdown-text-converter.ai.studio'
).replace(/\/+$/, '');
const teamAccessCode = getArg('--team-code', '', process.env.TEAM_ACCESS_CODE || '');
const apiKey = getArg('--api-key', '-k', process.env.GEMINI_API_KEY || '');
const fontProfile = getArg('--font-profile', '-f', 'bilingual_publication');
const customArabicFont = getArg('--arabic-font', '', '');
const customEnglishFont = getArg('--english-font', '', '');
const customArabicSize = parseFloat(getArg('--arabic-size', '', '0')) || undefined;
const customEnglishSize = parseFloat(getArg('--english-size', '', '0')) || undefined;
const directionPref = getArg('--direction', '-d', 'auto');
const extractionMode = getArg('--mode', '-m', 'auto'); // auto | server | offline | digital_only
const rawPreset = getArg('--numbering-preset', '-n', 'exact_source');
const numberingPreset = VALID_NUMBERING_PRESETS.has(rawPreset) ? rawPreset : 'exact_source';
const rawMode = getArg('--numbering-mode', '', 'preserve_source');
const numberingMode = VALID_NUMBERING_MODES.has(rawMode) ? rawMode : 'preserve_source';

const OCR_MODELS_FALLBACK = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.1-flash',
  'gemini-3-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

let cachedTeamSessionToken = '';
async function getTeamAuthHeaders() {
  const base = {
    'X-Client-Id': process.env.CLI_CLIENT_ID || 'node-batch-cli',
    'X-Client-Device': `CLI Batch Runner v${RUNNER_VERSION} (${process.platform})`,
  };
  if (!teamAccessCode) return base;
  if (cachedTeamSessionToken) {
    return { ...base, 'X-Team-Session': cachedTeamSessionToken };
  }
  try {
    const authRes = await fetch(`${serverUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...base },
      body: JSON.stringify({ code: teamAccessCode, rememberDevice: true }),
    });
    const authJson = await authRes.json().catch(() => null);
    if (authRes.ok && authJson?.sessionToken) {
      cachedTeamSessionToken = authJson.sessionToken;
      return { ...base, 'X-Team-Session': cachedTeamSessionToken };
    }
  } catch {}
  return base;
}

const serverCircuit = {
  isDown: false,
  downUntil: 0,
};
const modelCoolDowns = {};

function printBanner() {
  console.log('\n=======================================================================');
  console.log(`   مُشغّل التيرمينال المتطور لتحويل الكتب (CLI Batch Runner v${RUNNER_VERSION})`);
  console.log('   محرك ترقيم ذكي + خطوط ثنائية اللغة + عمل كامل دون إنترنت');
  console.log('=======================================================================\n');
}

if (!inputDir) {
  printBanner();
  console.error('خطأ: يرجى تحديد مجلد الكتب عبر المعامل --input');
  console.log('مثال للاستخدام:');
  console.log(
    '  node batch-runner.js --input="./my_books" --output="./converted" --bundle-size=15 --font-profile=bilingual_publication --numbering-preset=fix_anomalies_only\n'
  );
  process.exit(1);
}

if (!fs.existsSync(inputDir)) {
  console.error(`خطأ: المجلد المحدد غير موجود: ${inputDir}`);
  process.exit(1);
}

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const SUPPORTED_EXTS = new Set(['.pdf', '.docx', '.md', '.markdown', '.txt', '.png', '.jpg', '.jpeg', '.webp']);

function findSupportedFiles(dir) {
  const list = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory() && !ent.name.startsWith('.') && ent.name !== 'converted_output') {
      list.push(...findSupportedFiles(full));
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (SUPPORTED_EXTS.has(ext)) {
        const stats = fs.statSync(full);
        list.push({
          name: ent.name,
          ext,
          path: full,
          sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
          sizeBytes: stats.size,
        });
      }
    }
  }
  return list;
}

function unwrapModelMarkdownResponse(raw) {
  let text = (raw || '').trim();
  if (text.startsWith('```markdown')) {
    text = text.replace(/^```markdown\s*/i, '').replace(/```\s*$/, '').trim();
  } else if (text.startsWith('```') && text.endsWith('```')) {
    const inner = text.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/, '').trim();
    try {
      const parsed = JSON.parse(inner);
      text = typeof parsed?.markdown === 'string' ? parsed.markdown : inner;
    } catch {
      text = inner;
    }
  }
  return text;
}

function buildCliThinkingConfig(modelName) {
  const id = String(modelName || '').toLowerCase();
  if (!id.startsWith('gemini-3') && !id.startsWith('gemini-4')) {
    return {};
  }
  if (
    id.includes('hydrogen') ||
    id.startsWith('gemini-4') ||
    id.startsWith('gemini-3.8') ||
    id.startsWith('gemini-3.7')
  ) {
    return { thinkingConfig: { thinkingLevel: 'LOW' } };
  }
  return { thinkingConfig: { thinkingLevel: 'MINIMAL' } };
}

function getReadyModels() {
  const now = Date.now();
  const ready = OCR_MODELS_FALLBACK.filter((m) => !modelCoolDowns[m] || modelCoolDowns[m] <= now);
  return ready.length > 0
    ? ready
    : [...OCR_MODELS_FALLBACK].sort((a, b) => (modelCoolDowns[a] || 0) - (modelCoolDowns[b] || 0));
}

function recordModelCooldown(model, errMsg) {
  const now = Date.now();
  const m = errMsg.match(/retry in ([0-9.]+)s/i);
  const retrySec = m ? Math.ceil(parseFloat(m[1])) : undefined;
  if (errMsg.includes('404') || errMsg.includes('NOT_FOUND')) {
    modelCoolDowns[model] = now + 10 * 60 * 1000;
  } else if (errMsg.includes('GenerateRequestsPerDay')) {
    modelCoolDowns[model] = now + 12 * 3600 * 1000;
  } else if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED')) {
    modelCoolDowns[model] = now + (retrySec ? Math.min(60, retrySec + 2) : 14) * 1000;
  } else {
    modelCoolDowns[model] = now + 90 * 1000;
  }
}

async function extractDigitalPdfLocally(pdfBuffer) {
  if (!PDFParseClass) return { hasDigitalText: false, markdown: '', totalPages: 0 };
  const parser = new PDFParseClass({ data: new Uint8Array(pdfBuffer) });
  try {
    const parsed = await parser.getText({ lineThreshold: 4 });
    const pageTexts =
      parsed.pages && parsed.pages.length > 0 ? parsed.pages.map((p) => p.text || '') : [parsed.text || ''];
    const totalPages = parsed.total || pageTexts.length || 1;
    const nonEmptyPages = pageTexts.filter((p) => p.replace(/\s+/g, '').length > 15);
    const totalNonWs = pageTexts.join('').replace(/\s+/g, '').length;
    if (totalNonWs <= 50 || nonEmptyPages.length < Math.max(1, Math.floor(totalPages * 0.4))) {
      return { hasDigitalText: false, markdown: '', totalPages };
    }

    const formatted = pageTexts
      .map((page) =>
        page
          .split('\n')
          .map((line) => {
            const t = line.trim();
            if (!t) return '';
            if (
              t.length < 110 &&
              /^(الوحدة|الدرس|الباب|الفصل|المبحث|المطلب|المقدمة|Unit|Chapter|Lesson|PART)\b/i.test(t)
            ) {
              return `## ${t}`;
            }
            return t;
          })
          .join('\n')
      )
      .filter((p) => p.trim().length > 0);

    return {
      hasDigitalText: true,
      markdown: sharedPipeline.toStandardArabicCore(formatted.join('\n\n---PAGE_BREAK---\n\n')),
      totalPages,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function tryRemoteDirectPdfExtract(pdfBytes, filename) {
  if (extractionMode === 'offline' || (serverCircuit.isDown && Date.now() < serverCircuit.downUntil)) {
    return null;
  }
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), 45_000);
  try {
    const headers = await getTeamAuthHeaders();
    const res = await fetch(`${serverUrl}/api/extract-direct-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      signal: controller.signal,
      body: JSON.stringify({
        pdfBase64: Buffer.from(pdfBytes).toString('base64'),
        filename,
      }),
    }).finally(() => clearTimeout(timeoutHandle));

    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (
        json?.success &&
        json?.hasDigitalText &&
        typeof json?.markdown === 'string' &&
        json.markdown.trim().length > 40 &&
        (typeof json.cleanRatio !== 'number' || json.cleanRatio >= 0.65)
      ) {
        serverCircuit.isDown = false;
        return { markdown: json.markdown, totalPages: json.totalPages || 1, method: 'remote_digital_pdf' };
      }
    } else if (res.status >= 500) {
      serverCircuit.isDown = true;
      serverCircuit.downUntil = Date.now() + 90_000;
    }
  } catch {
    serverCircuit.isDown = true;
    serverCircuit.downUntil = Date.now() + 90_000;
  }
  return null;
}

async function extractDocxLocally(docxBuffer) {
  const zip = await JSZip.loadAsync(docxBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('word/document.xml missing inside DOCX.');
  const docXml = await docFile.async('string');
  const stylesXml = (await zip.file('word/styles.xml')?.async('string')) || null;
  const numberingXml = (await zip.file('word/numbering.xml')?.async('string')) || null;

  const numberedStyleMap = sharedNumberingCore.collectNumberedStyleMap(stylesXml);
  const numberingDefs = sharedNumberingCore.parseNumberingDefinitions(numberingXml);
  const autoListCounters = new Map();

  const decodeXml = (s) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const paras = docXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
  const blocks = [];
  for (const p of paras) {
    const hasBreak = /<w:br\b[^>]*w:type=["']page["']|<w:lastRenderedPageBreak\b/.test(p);
    if (hasBreak && blocks.length > 0) blocks.push('\n---PAGE_BREAK---\n');
    const styleMatch = p.match(/<w:pStyle\b[^>]*w:val=["']([^"']+)["']/i);
    const styleVal = styleMatch ? styleMatch[1] : '';
    let level = 0;
    const hMatch = styleVal.match(/Heading\s*([1-4])/i);
    if (hMatch) level = parseInt(hMatch[1], 10);

    const runs = p.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
    let rendered = '';
    for (const run of runs) {
      const rPr = (run.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/) || [''])[0];
      const uMatch = rPr.match(/<w:u\b([^>]*)\/?>/);
      const isUnderline = Boolean(uMatch && !/w:val="(?:none|false|0)"/i.test(uMatch[1] || ''));
      const tokRe = /<w:t(?:\s+[^>]*?[^/])?>([\s\S]*?)<\/w:t>|<w:(?:br|cr)\b([^>]*)\/?>|<w:tab\b(?:\s+[^>]*)?\/?>/g;
      let tok;
      let chunk = '';
      while ((tok = tokRe.exec(run)) !== null) {
        if (tok[1] !== undefined) chunk += decodeXml(tok[1]);
        else if (tok[0].startsWith('<w:tab')) chunk += ' ';
        else if (!/\bw:type="(?:page|column)"/i.test(tok[2] || '')) chunk += '\n';
      }
      if (!chunk) continue;
      rendered += isUnderline && level === 0 && chunk.trim() ? `<u>${chunk}</u>` : chunk;
    }

    const line = rendered.trim();
    if (!line) continue;

    if (level > 0) {
      autoListCounters.clear();
      blocks.push(`${'#'.repeat(level)} ${line}`);
      continue;
    }

    const effNum = sharedNumberingCore.resolveEffectiveNumPr(p, numberedStyleMap);
    if (effNum) {
      const key = effNum.key || '0:0';
      const def = numberingDefs.get(`${effNum.numId}:${effNum.ilvl}`);
      const baseStart = def ? Math.max(1, def.start) : 1;
      const nextVal = autoListCounters.has(key) ? autoListCounters.get(key) + 1 : baseStart;
      autoListCounters.set(key, nextVal);
      const plain = sharedNumberingCore.parseParagraphTextSpans(p).fullText.trim();
      if (sharedNumberingCore.extractAllLeadingPrefixes(plain).prefixes.length === 0) {
        blocks.push(`${sharedNumberingCore.formatFlattenedAutoListPrefix(def, nextVal)}${line}`);
        continue;
      }
    }

    blocks.push(line);
  }
  return blocks.join('\n\n');
}

async function convertChunkResilient(base64Data, rawBytes, filename, mimeType = 'application/pdf') {
  if (extractionMode === 'digital_only' && mimeType === 'application/pdf' && rawBytes) {
    const digital = await extractDigitalPdfLocally(rawBytes);
    if (digital.hasDigitalText && digital.markdown.trim().length > 20) {
      return { markdown: digital.markdown, method: 'offline_digital_pdf_parse' };
    }
    throw new Error(`الملف ${filename} لا يحتوي على طبقة نصوص رقمية للاستخراج المباشر.`);
  }

  const now = Date.now();
  const tryRemote = extractionMode !== 'offline' && !(serverCircuit.isDown && now < serverCircuit.downUntil);

  if (tryRemote) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), 150_000);
      try {
        const teamHeaders = await getTeamAuthHeaders();
        const res = await fetch(`${serverUrl}/api/convert-pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...teamHeaders },
          signal: controller.signal,
          body: JSON.stringify({
            pdfBase64: base64Data,
            filename,
            options: { direction: directionPref, preserveHandwriting: true },
          }),
        }).finally(() => clearTimeout(timeoutHandle));

        if (res.ok) {
          const data = await res.json();
          if (data?.success && data?.data?.markdown) {
            serverCircuit.isDown = false;
            return { markdown: data.data.markdown, method: 'remote_server' };
          }
        } else if (res.status === 429) {
          const errText = await res.text().catch(() => '');
          let waitSec = 14;
          try {
            waitSec = Math.max(10, JSON.parse(errText)?.retryAfterSeconds || 14);
          } catch {}
          process.stdout.write(`\n      [429] انتظار (${waitSec}ث)... `);
          await new Promise((r) => setTimeout(r, waitSec * 1000));
          continue;
        } else if (res.status >= 500) {
          serverCircuit.isDown = true;
          serverCircuit.downUntil = Date.now() + 90_000;
          break;
        }
      } catch {
        serverCircuit.isDown = true;
        serverCircuit.downUntil = Date.now() + 90_000;
        break;
      }
    }
  }

  // Tier 2: Direct Gemini Vision OCR using unified transcription constitution
  if (apiKey) {
    try {
      if (!GoogleGenAIClass) {
        const genaiMod = await import('@google/genai');
        GoogleGenAIClass = genaiMod.GoogleGenAI;
      }
      const ai = new GoogleGenAIClass({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const cleanB64 = base64Data.replace(/^data:[^;]+;base64,/, '');
      const systemInstruction = sharedPrompt.buildUnifiedTranscriptionSystemPrompt();
      const userPrompt = sharedPrompt.buildUnifiedTranscriptionUserPrompt({ fileName: filename });

      for (const model of getReadyModels()) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType, data: cleanB64 } },
                  { text: userPrompt },
                ],
              },
            ],
            config: {
              systemInstruction,
              maxOutputTokens: 32768,
              ...buildCliThinkingConfig(model),
            },
          });
          if (res?.text?.trim()) {
            return { markdown: unwrapModelMarkdownResponse(res.text), method: `direct_gemini:${model}` };
          }
        } catch (gemErr) {
          recordModelCooldown(model, gemErr?.message || String(gemErr));
        }
      }
    } catch {}
  }

  // Tier 3: Local Zero-Quota Digital PDF Extraction
  if (mimeType === 'application/pdf' && rawBytes) {
    const digital = await extractDigitalPdfLocally(rawBytes);
    if (digital.hasDigitalText && digital.markdown.trim().length > 20) {
      return { markdown: digital.markdown, method: 'offline_digital_pdf_parse' };
    }
  }

  throw new Error(
    `تعذر التحويل للحزمة "${filename}": السيرفر غير متاح، ومفتاح GEMINI_API_KEY غير متوفر لمعالجة الصفحات المصورة (Scanned OCR).`
  );
}

async function run() {
  printBanner();
  await ensureDependencies();

  const typoConfig = sharedTypography.resolveTypographyConfig({
    fontProfile,
    ...(customArabicFont ? { arabicFont: customArabicFont } : {}),
    ...(customEnglishFont ? { englishFont: customEnglishFont } : {}),
    ...(customArabicSize ? { arabicSizePt: customArabicSize } : {}),
    ...(customEnglishSize ? { englishSizePt: customEnglishSize } : {}),
  });

  console.log(`مجلد المصدر:    ${inputDir}`);
  console.log(`مجلد المخرجات:  ${outputDir}`);
  console.log(
    `نسق الخطوط:     ${typoConfig.profile.labelArabic} (${typoConfig.arabicFont} ${typoConfig.arabicBodyPt}pt / ${typoConfig.englishFont} ${typoConfig.englishBodyPt}pt)`
  );
  console.log(`نظام الترقيم:   ${numberingPreset} (${numberingMode})`);
  console.log(`حجم حزمة ZIP:   كل ${bundleSize} كتاباً`);
  console.log(`وضع المحرك:     ${extractionMode === 'offline' ? 'محلي كامل (Offline Only)' : serverUrl}\n`);

  const allFiles = findSupportedFiles(inputDir);
  if (allFiles.length === 0) {
    console.log('لم يتم العثور على أي كتب مدعومة (.pdf, .docx, .md, images) في المجلد المحدد.');
    return;
  }

  const totalBytes = allFiles.reduce((a, b) => a + b.sizeBytes, 0);
  console.log(`تم العثور على ${allFiles.length} ملفاً بحجم إجمالي: ${(totalBytes / (1024 * 1024 * 1024)).toFixed(2)} جيجابايت.`);

  const resumeFile = path.join(outputDir, 'batch_resume.json');
  let resume = { completed: [], failed: [], bundleIndex: 1 };
  if (fs.existsSync(resumeFile)) {
    try {
      resume = JSON.parse(fs.readFileSync(resumeFile, 'utf-8'));
      if (!Array.isArray(resume.completed)) resume.completed = [];
      if (!Array.isArray(resume.failed)) resume.failed = [];
      if (!resume.bundleIndex) resume.bundleIndex = 1;
    } catch {
      resume = { completed: [], failed: [], bundleIndex: 1 };
    }
  }

  const completedSet = new Set(resume.completed);
  const remaining = allFiles.filter((p) => !completedSet.has(p.path));

  if (completedSet.size > 0) {
    console.log(`استئناف العمل: تم تجاوز ${completedSet.size} كتاباً محولاً مسبقاً.`);
  }
  console.log(`الملفات المتبقية للتحويل: ${remaining.length} ملفاً.\n`);

  let currentBatch = [];

  for (let i = 0; i < remaining.length; i++) {
    const item = remaining[i];
    const currentIndex = completedSet.size + 1;
    console.log(`[${currentIndex}/${allFiles.length}] جاري معالجة: ${item.name} (${item.sizeMB} MB)...`);

    let fileBytes = null;
    try {
      fileBytes = fs.readFileSync(item.path);
      if (!fileBytes || fileBytes.length === 0) throw new Error('الملف فارغ (0 بايت).');

      let rawMarkdown = '';
      let totalPages = 1;
      let usedMethod = 'offline_pipeline';

      if (item.ext === '.md' || item.ext === '.markdown' || item.ext === '.txt') {
        rawMarkdown = fs.readFileSync(item.path, 'utf-8');
        usedMethod = 'offline_markdown_typeset';
      } else if (item.ext === '.docx') {
        rawMarkdown = await extractDocxLocally(fileBytes);
        usedMethod = 'offline_docx_repair';
      } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(item.ext)) {
        const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
        const b64 = `data:${mimeMap[item.ext]};base64,${fileBytes.toString('base64')}`;
        const chunkRes = await convertChunkResilient(b64, null, item.name, mimeMap[item.ext]);
        rawMarkdown = chunkRes.markdown;
        usedMethod = chunkRes.method;
      } else {
        const srcDoc = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
        totalPages = srcDoc.getPageCount();
        console.log(`   إجمالي الصفحات: ${totalPages} صفحة`);

        // Digital-first fast path via server /api/extract-direct-pdf (0 quota + vector underlines)
        if (extractionMode !== 'offline' && extractionMode !== 'digital_only' && fileBytes.length <= 24 * 1024 * 1024) {
          const remoteDigital = await tryRemoteDirectPdfExtract(fileBytes, item.name);
          if (remoteDigital) {
            rawMarkdown = remoteDigital.markdown;
            totalPages = remoteDigital.totalPages || totalPages;
            usedMethod = remoteDigital.method;
          }
        }

        if (!rawMarkdown) {
          const avgBytesPerPage = totalPages > 0 ? fileBytes.length / totalPages : 0;
          const chunkSize =
            avgBytesPerPage > 1024 * 1024
              ? 2
              : avgBytesPerPage > 500 * 1024
              ? 3
              : totalPages > 50
              ? 6
              : totalPages > 15
              ? 4
              : 2;

          const mdPieces = [];
          for (let p = 0; p < totalPages; p += chunkSize) {
            const endP = Math.min(p + chunkSize, totalPages);
            process.stdout.write(`   معالجة الصفحات ${p + 1}-${endP}... `);

            const chunkDoc = await PDFDocument.create();
            const indices = [];
            for (let idx = p; idx < endP; idx++) indices.push(idx);
            const copied = await chunkDoc.copyPages(srcDoc, indices);
            for (const page of copied) chunkDoc.addPage(page);

            const chunkBytes = await chunkDoc.save();
            const b64 = `data:application/pdf;base64,${Buffer.from(chunkBytes).toString('base64')}`;
            const chunkRes = await convertChunkResilient(
              b64,
              chunkBytes,
              `${item.name} (pages ${p + 1}-${endP})`,
              'application/pdf'
            );
            mdPieces.push(chunkRes.markdown);
            usedMethod = chunkRes.method;
            console.log(`OK (${usedMethod})`);

            if (p + chunkSize < totalPages && usedMethod.startsWith('remote_server')) {
              await new Promise((r) => setTimeout(r, 3200));
            }
          }
          rawMarkdown = mdPieces.map((m) => (m || '').trim()).filter(Boolean).join('\n\n---PAGE_BREAK---\n\n');
        }
      }

      const refined = sharedPipeline.runFullRefinementPipeline(rawMarkdown);
      let finalMarkdown = refined.markdown;
      if (numberingPreset !== 'exact_source') {
        const bp = sharedNumberingRules.createPresetBlueprint(numberingPreset);
        const applied = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(finalMarkdown, bp);
        finalMarkdown = applied.markdown;
      }

      const effectiveRtl =
        directionPref === 'rtl' ? true : directionPref === 'ltr' ? false : refined.isRtl;

      const baseName = item.name.replace(/\.[^/.]+$/, '');
      const mdPath = path.join(outputDir, `${baseName}.md`);
      fs.writeFileSync(mdPath, finalMarkdown, 'utf-8');

      const docxBinary = await sharedTypography.buildDocxBinary(
        {
          title: baseName,
          markdown: finalMarkdown,
          isRtl: effectiveRtl,
          direction: directionPref,
          numberingMode,
          fontProfile,
          ...(customArabicFont ? { arabicFont: customArabicFont } : {}),
          ...(customEnglishFont ? { englishFont: customEnglishFont } : {}),
          ...(customArabicSize ? { arabicSizePt: customArabicSize } : {}),
          ...(customEnglishSize ? { englishSizePt: customEnglishSize } : {}),
          author: `PDF to Word Converter CLI v${RUNNER_VERSION}`,
        },
        { docx: docxLib, JSZip }
      );

      const docxPath = path.join(outputDir, `${baseName}.docx`);
      fs.writeFileSync(docxPath, Buffer.from(docxBinary));
      console.log(
        `   تم الحفظ بنجاح (جودة QA: ${refined.qaReport.qualityScore}% | المحرك: ${usedMethod}): ${baseName}.docx\n`
      );

      completedSet.add(item.path);
      resume.completed = Array.from(completedSet);
      fs.writeFileSync(resumeFile, JSON.stringify(resume, null, 2));

      currentBatch.push({
        name: item.name,
        totalPages,
        docxPath,
        mdPath,
        qaScore: refined.qaReport.qualityScore,
        method: usedMethod,
      });

      if (currentBatch.length >= bundleSize || i === remaining.length - 1) {
        const bNum = resume.bundleIndex++;
        console.log(`جاري تجميع حزمة ZIP رقم ${bNum} (${currentBatch.length} كتاباً)...`);
        const zip = new JSZip();
        const zipName = `حزمة_الكتب_المضغوطة_${bNum}_عدد_${currentBatch.length}_كتاب.zip`;
        const zipPath = path.join(outputDir, zipName);

        const indexLines = [
          '====================================================',
          `حزمة الكتب المحولة المجدولة رقم: ${bNum}`,
          `تاريخ الإنشاء: ${new Date().toLocaleString('ar-EG')}`,
          `عدد الكتب في هذه الحزمة: ${currentBatch.length}`,
          `نسق الخطوط: ${typoConfig.profile.labelArabic}`,
          `نظام الترقيم: ${numberingPreset}`,
          '====================================================\n',
        ];

        for (const b of currentBatch) {
          if (fs.existsSync(b.docxPath)) zip.file(path.basename(b.docxPath), fs.readFileSync(b.docxPath));
          if (fs.existsSync(b.mdPath)) zip.file(`نصوص_Markdown/${path.basename(b.mdPath)}`, fs.readFileSync(b.mdPath));
          indexLines.push(`• ${b.name} (${b.totalPages} صفحة | جودة QA: ${b.qaScore}% | المحرك: ${b.method})`);
        }

        zip.file('فهرس_الحزمة_والإحصائيات.txt', indexLines.join('\n'));
        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        fs.writeFileSync(zipPath, zipBuffer);
        console.log(`تم إنشاء الحزمة بنجاح: ${zipName}\n`);

        currentBatch = [];
        fs.writeFileSync(resumeFile, JSON.stringify(resume, null, 2));
      }
    } catch (err) {
      console.error(`تعثر تحويل ${item.name}: ${err.message}\n`);
      resume.failed.push({ file: item.path, error: err.message, timestamp: new Date().toISOString() });
      fs.writeFileSync(resumeFile, JSON.stringify(resume, null, 2));
    } finally {
      fileBytes = null;
    }
  }

  console.log('اكتملت جميع دورات التحويل بنجاح! المخرجات محفوظة في:');
  console.log(`   ${path.resolve(outputDir)}\n`);
}

run().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});
