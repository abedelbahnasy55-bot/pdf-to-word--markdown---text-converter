#!/usr/bin/env node
/**
 * Model Context Protocol (MCP) Server v3.1.0 for Arabic & Bilingual PDF/Book Conversion,
 * Smart DOCX Numbering Studio, Targeted Smart Correction, Offline Semantic Search & Compiler,
 * and Calibrated Word (.docx) Typesetting.
 *
 * v3.1.0 Full Website ↔ MCP 1:1 Parity Highlights:
 * - 100% synced with the web/server engine via 6 shared modules:
 *     arabicPipelineCore.js, typographyDocxCore.js, transcriptionPrompt.js,
 *     docxNumberingCore.js, docxNumberingRulesCore.js, semanticSearchCore.js
 * - 14 MCP Tools (Full 1:1 Parity with Website):
 *     1. scan_books_directory
 *     2. convert_book_to_word (digital-first + numbering_mode + numbering_preset)
 *     3. batch_convert_folder (scheduled ZIP + resume + numbering_preset)
 *     4. get_batch_status
 *     5. audit_and_repair_document (QA gates + numbering audit + underline preservation)
 *     6. export_markdown_to_docx (calibrated bilingual RTL + numbering_preset)
 *     7. check_pipeline_health (live server, offline readiness, numbering, semantic search, typography)
 *     8. scan_document_numbering (deep 8-anomaly scan on .docx / .pdf / .md, 100% offline-capable)
 *     9. apply_numbering_blueprint (surgical OOXML & Markdown rule engine preserving fonts/underlines/<w:br/>)
 *    10. sync_docx_numbering_with_pdf (verbatim PDF-to-DOCX numbering sync with zero double-numbering)
 *    11. restyle_or_strip_docx_numbering (strip / flatten_auto_lists via numbering.xml / unify styles)
 *    12. manage_server_jobs (list / status / submit / cancel / resume / download_docx on /api/jobs)
 *    13. smart_correct_document (targeted Smart Correction via /api/smart-correct + offline deterministic fallback)
 *    14. search_and_compile_sources (100% offline semantic_search via semanticSearchCore + server ask/plan/extract)
 * - 4-Tier Resilient Offline-First Extraction Waterfall with digital-first /api/extract-direct-pdf.
 *
 * Implements MCP JSON-RPC 2.0 over standard I/O (stdio).
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolves shared core modules cleanly both inside the monorepo (../shared/* or ./shared/*)
 * and inside standalone extracted ZIP bundles (./shared/*).
 */
function resolveSharedModulePath(filename) {
  const localBundled = path.join(SCRIPT_DIR, 'shared', filename);
  if (fs.existsSync(localBundled)) {
    return pathToFileURL(localBundled).href;
  }
  const repoShared = path.join(SCRIPT_DIR, '..', 'shared', filename);
  if (fs.existsSync(repoShared)) {
    return pathToFileURL(repoShared).href;
  }
  throw new Error(
    `Shared pipeline module not found: ${filename}. Please re-download the complete CLI/MCP bundle.`
  );
}

let sharedPipeline = null;
let sharedTypography = null;
let sharedPrompt = null;
let sharedNumberingCore = null;
let sharedNumberingRules = null;
let sharedSemanticSearch = null;

async function ensureSharedModules() {
  if (
    sharedPipeline &&
    sharedTypography &&
    sharedPrompt &&
    sharedNumberingCore &&
    sharedNumberingRules &&
    sharedSemanticSearch
  ) {
    return {
      sharedPipeline,
      sharedTypography,
      sharedPrompt,
      sharedNumberingCore,
      sharedNumberingRules,
      sharedSemanticSearch,
    };
  }
  const [pipelineMod, typoMod, promptMod, numCoreMod, numRulesMod, semSearchMod] = await Promise.all([
    import(resolveSharedModulePath('arabicPipelineCore.js')),
    import(resolveSharedModulePath('typographyDocxCore.js')),
    import(resolveSharedModulePath('transcriptionPrompt.js')),
    import(resolveSharedModulePath('docxNumberingCore.js')),
    import(resolveSharedModulePath('docxNumberingRulesCore.js')),
    import(resolveSharedModulePath('semanticSearchCore.js')),
  ]);
  sharedPipeline = pipelineMod;
  sharedTypography = typoMod;
  sharedPrompt = promptMod;
  sharedNumberingCore = numCoreMod;
  sharedNumberingRules = numRulesMod;
  sharedSemanticSearch = semSearchMod;
  return {
    sharedPipeline,
    sharedTypography,
    sharedPrompt,
    sharedNumberingCore,
    sharedNumberingRules,
    sharedSemanticSearch,
  };
}

let PDFDocument;
let docxLib;
let JSZip;
let PDFParseClass = null;
let GoogleGenAIClass = null;
let depsLoaded = false;

export async function ensureDependencies() {
  if (depsLoaded) return true;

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

      // Optional offline enhancers (loaded cleanly if installed)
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

      await ensureSharedModules();
      depsLoaded = true;
      return true;
    } catch {
      return false;
    }
  };

  if (await tryLoad()) return true;

  logInfo('Dependencies missing. Attempting auto-installation via npm...');
  try {
    const { execSync } = await import('node:child_process');
    execSync('npm install --no-audit --no-fund', { cwd: SCRIPT_DIR, stdio: 'ignore' });
    if (await tryLoad()) {
      logInfo('Dependencies successfully auto-installed.');
      return true;
    }
  } catch {}

  logInfo('Required packages (pdf-lib, docx, jszip, pdf-parse, @google/genai) are not installed yet.');
  logInfo('Run "./install.sh" (Linux/Mac), "install.bat" (Windows), or "npm install".');
  return false;
}

const SERVER_NAME = 'pdf-to-word-mcp-server';
const SERVER_VERSION = '3.1.0';
const PROTOCOL_VERSION = '2024-11-05';

const DEFAULT_SERVER_URL = (
  process.env.CONVERTER_SERVER_URL ||
  'https://pdf-to-word-markdown-text-converter.ai.studio'
).replace(/\/+$/, '');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const TEAM_ACCESS_CODE = process.env.TEAM_ACCESS_CODE || '';
const CLIENT_ID = process.env.MCP_CLIENT_ID || 'mcp-cli-agent';

let cachedTeamSessionToken = '';
async function getTeamAuthHeaders() {
  const baseHeaders = {
    'X-Client-Id': CLIENT_ID,
    'X-Client-Device': `MCP Server v${SERVER_VERSION} (${process.platform})`,
  };
  if (!TEAM_ACCESS_CODE) return baseHeaders;
  if (cachedTeamSessionToken) {
    return { ...baseHeaders, 'X-Team-Session': cachedTeamSessionToken };
  }
  try {
    const authRes = await fetch(`${DEFAULT_SERVER_URL}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...baseHeaders },
      body: JSON.stringify({ code: TEAM_ACCESS_CODE, rememberDevice: true }),
    });
    const authJson = await authRes.json().catch(() => null);
    if (authRes.ok && authJson?.sessionToken) {
      cachedTeamSessionToken = authJson.sessionToken;
      return { ...baseHeaders, 'X-Team-Session': cachedTeamSessionToken };
    }
  } catch {}
  return baseHeaders;
}

// Active free-tier priority matrix synced 1:1 with server/modelPool.ts
const PREFERRED_FREE_RANK = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.1-flash',
  'gemini-3-flash',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

const BANNED_MODEL_PATTERNS = [
  /^gemini-1\./i,
  /^gemini-2\.0/i,
  /^gemini-pro$/i,
  /carbon/i,
  /argon/i,
  /neon/i,
  /genie/i,
  /image/i,
  /nano-banana/i,
  /omni/i,
  /lyria/i,
  /embedding/i,
  /decision/i,
  /imagen/i,
  /\bveo\b/i,
  /transcribe/i,
  /-live\b/i,
  /-tts\b/i,
  /\baqa\b/i,
  /robotics/i,
  /computer-use/i,
  /deep-research/i,
  /-pro(?:-|$)/i,
];

let discoveredFreeModels = [...PREFERRED_FREE_RANK];
let lastModelDiscoveryAt = 0;

// Circuit breaker & per-model cooldown state
const serverCircuit = {
  isDown: false,
  downUntil: 0,
  consecutiveFailures: 0,
  lastError: null,
};

const modelCoolDowns = {};

const NUMBERING_PRESETS = [
  'exact_source',
  'fix_anomalies_only',
  'azhar_exam_clean',
  'circled_mcq_academic',
  'strip_all',
];

const RESTYLE_TARGETS = [
  'strip',
  'flatten_auto_lists',
  'arabic_indic_dash',
  'western_dash',
  'arabic_paren',
  'circled',
  'arabic_letters_paren',
];

const SMART_CORRECTION_MODES = [
  'numbering_and_format',
  'numbering_only',
  'arabic_poetry_tables',
  'exam_structure',
  'grammar_underlines',
  'custom_instruction',
];

const COMPILER_ACTIONS = ['semantic_search', 'ask', 'plan', 'extract'];

const SAFE_JOB_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const TYPOGRAPHY_ARG_SCHEMA = {
  font_profile: {
    type: 'string',
    enum: ['bilingual_publication', 'heritage_azhari', 'academic_editorial', 'modern_crisp', 'cairo_modern'],
    description:
      'Typography preset pairing calibrated Arabic & English fonts (default: bilingual_publication -> Amiri 14pt + Plus Jakarta Sans 14pt, 1.5 line spacing)',
  },
  arabic_font: {
    type: 'string',
    description: 'Optional custom Arabic font family override (default: "Amiri"; alternatives: "Traditional Arabic", "Sakkal Majalla", "Cairo")',
  },
  english_font: {
    type: 'string',
    description: 'Optional custom English/Latin font family override (default: "Plus Jakarta Sans"; alternatives: "Calibri", "Times New Roman", "Segoe UI")',
  },
  arabic_font_size: {
    type: 'number',
    description: 'Optional Arabic base body size in points (9-28pt, default 14pt)',
  },
  english_font_size: {
    type: 'number',
    description: 'Optional English base body size in points (8-24pt, default 14pt)',
  },
  direction: {
    type: 'string',
    enum: ['auto', 'rtl', 'ltr'],
    description: 'Document base direction (default: auto)',
  },
  numbering_mode: {
    type: 'string',
    enum: ['preserve_source', 'rebuild_clean', 'strip_all'],
    description: 'DOCX numbering export fidelity mode (default: preserve_source)',
  },
  numbering_preset: {
    type: 'string',
    enum: NUMBERING_PRESETS,
    description:
      'Optional Smart Numbering preset applied before DOCX export (default: exact_source; use fix_anomalies_only to clean double-prefixes, orphan labels, and broken MCQ sequences)',
  },
};

// Tool definitions for MCP v3.1.0 (14 tools: Full Website <-> MCP 1:1 Parity)
const TOOLS = [
  {
    name: 'scan_books_directory',
    description:
      'Scans a local directory for PDF, Word (.docx), Markdown (.md/.txt), and scanned image files, calculating file counts and sizes.',
    inputSchema: {
      type: 'object',
      properties: {
        directory_path: {
          type: 'string',
          description: 'Absolute or relative path to the folder containing books',
        },
        recursive: {
          type: 'boolean',
          description: 'Whether to scan subdirectories recursively (default: true)',
        },
      },
      required: ['directory_path'],
    },
  },
  {
    name: 'convert_book_to_word',
    description:
      'Converts a single PDF, scanned image, Markdown, or DOCX book into publication-grade Word (.docx) and cleaned Markdown (.md) using digital-first extraction, the unified transcription constitution, optional smart numbering repair, and automatic offline fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Path to the input book (.pdf, .png, .jpg, .docx, .md, .txt) on the local system',
        },
        output_dir: {
          type: 'string',
          description: 'Folder where converted .docx and .md files should be saved (defaults to source folder)',
        },
        extraction_mode: {
          type: 'string',
          enum: ['auto', 'server_first', 'local_ocr', 'digital_only'],
          description: 'Extraction routing strategy (default: auto with digital-first + server circuit breaker + offline fallback)',
        },
        deep_verify: {
          type: 'boolean',
          description: 'Run optional AI contextual & Quranic Uthmani verification pass when API is reachable (default: false)',
        },
        ...TYPOGRAPHY_ARG_SCHEMA,
      },
      required: ['file_path'],
    },
  },
  {
    name: 'batch_convert_folder',
    description:
      'Executes sequential, low-memory batch conversion on an entire folder (PDF, DOCX, images, Markdown). Automatically applies full QA gates, optional numbering repair, calibrated typography, resume state, and scheduled ZIP bundles.',
    inputSchema: {
      type: 'object',
      properties: {
        input_dir: {
          type: 'string',
          description: 'Folder containing the source books',
        },
        output_dir: {
          type: 'string',
          description: 'Folder where output files and scheduled ZIP bundles will be saved',
        },
        bundle_size: {
          type: 'number',
          description: 'Number of books per scheduled ZIP archive bundle (default: 15)',
        },
        extraction_mode: {
          type: 'string',
          enum: ['auto', 'server_first', 'local_ocr', 'digital_only'],
          description: 'Extraction routing strategy (default: auto)',
        },
        ...TYPOGRAPHY_ARG_SCHEMA,
      },
      required: ['input_dir'],
    },
  },
  {
    name: 'get_batch_status',
    description: 'Checks the current batch progress, failed items, and resume state of a conversion directory.',
    inputSchema: {
      type: 'object',
      properties: {
        output_dir: {
          type: 'string',
          description: 'The output folder where books are being converted',
        },
      },
      required: ['output_dir'],
    },
  },
  {
    name: 'audit_and_repair_document',
    description:
      'Runs complete offline Arabic/bilingual linguistic normalization, underline preservation, structural QA gates, and optional smart numbering repair on any Markdown, Text, or Word (.docx) file, exporting a repaired .docx and full QA + numbering health report.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Path to existing .md, .txt, or .docx file to audit and repair',
        },
        output_dir: {
          type: 'string',
          description: 'Optional output directory for the repaired .docx and .md files',
        },
        ...TYPOGRAPHY_ARG_SCHEMA,
      },
      required: ['file_path'],
    },
  },
  {
    name: 'export_markdown_to_docx',
    description:
      'Converts raw Markdown text or a local .md file directly into a calibrated bilingual Word (.docx) document completely offline with strict Arabic/English script isolation, underline runs, and optional numbering preset.',
    inputSchema: {
      type: 'object',
      properties: {
        markdown: {
          type: 'string',
          description: 'Markdown content to convert (optional if input_file is supplied)',
        },
        input_file: {
          type: 'string',
          description: 'Path to a local .md or .txt file (optional if markdown string is supplied)',
        },
        output_path: {
          type: 'string',
          description: 'Full output file path for the generated .docx file',
        },
        title: {
          type: 'string',
          description: 'Document title',
        },
        ...TYPOGRAPHY_ARG_SCHEMA,
      },
      required: ['output_path'],
    },
  },
  {
    name: 'check_pipeline_health',
    description:
      'Diagnoses live converter server reachability, offline Gemini OCR readiness, zero-quota digital PDF extractor readiness, Smart Numbering Engine status, unified prompt version, and available Word typography profiles.',
    inputSchema: {
      type: 'object',
      properties: {
        probe_server: {
          type: 'boolean',
          description: 'Whether to actively ping the configured remote converter server /api/health (default: true)',
        },
      },
    },
  },
  {
    name: 'scan_document_numbering',
    description:
      'Deep diagnostic numbering scanner for .docx, .pdf, or .md/.txt files (100% offline-capable). Detects health score (0-100), full level inventory, all 8 numbering anomalies (double prefixes, floating orphan questions, broken MCQ choice sequences, duplicate item numbers, stray T/F parens, nested letter collisions, mixed numerals, Word <w:numPr> auto-lists), and recommended blueprint.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Path to a .docx, .pdf, .md, or .txt file to scan',
        },
        markdown: {
          type: 'string',
          description: 'Optional raw Markdown text to scan directly instead of file_path',
        },
      },
    },
  },
  {
    name: 'apply_numbering_blueprint',
    description:
      'Applies a Smart Numbering preset (fix_anomalies_only, azhar_exam_clean, circled_mcq_academic, exact_source, strip_all) or custom rule blueprint directly to a .docx (surgical OOXML preserving fonts, colors, <w:u> underlines, <w:br/> breaks, tables, and Quranic verses) or .md file completely offline.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Path to the input .docx, .md, or .txt file',
        },
        output_path: {
          type: 'string',
          description: 'Optional output file path (defaults to <name>_numbered.<ext> beside source)',
        },
        preset_id: {
          type: 'string',
          enum: NUMBERING_PRESETS,
          description: 'Built-in numbering preset (default: fix_anomalies_only)',
        },
        blueprint: {
          type: 'object',
          description: 'Optional custom CustomNumberingBlueprint JSON object overriding preset_id',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'sync_docx_numbering_with_pdf',
    description:
      'Synchronizes any .docx file numbering 100% verbatim against its original source PDF (or reference Markdown/text), stripping conflicting Word <w:numPr> auto-lists and stacked old prefixes so zero double-numbering ever occurs while preserving original Word styling.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the target Word (.docx) file to repair',
        },
        pdf_path: {
          type: 'string',
          description: 'Path to the original source PDF (or .md/.txt reference file)',
        },
        pdf_text: {
          type: 'string',
          description: 'Optional reference PDF text/Markdown string (used instead of pdf_path)',
        },
        output_path: {
          type: 'string',
          description: 'Optional output .docx path (defaults to <name>_synced.docx beside source)',
        },
        include_tables: {
          type: 'boolean',
          description: 'Also sync numbered paragraphs inside Word tables (default: false)',
        },
        min_match_score: {
          type: 'number',
          description: 'Minimum Arabic-skeleton alignment threshold 0.5-0.95 (default: 0.72)',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'restyle_or_strip_docx_numbering',
    description:
      'Performs surgical OOXML numbering transformation on any .docx file completely offline: strip all numbering ("strip"), faithfully flatten native Word auto-lists using word/numbering.xml + word/styles.xml ("flatten_auto_lists"), or unify into arabic_indic_dash, western_dash, arabic_paren, circled, or arabic_letters_paren.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the .docx file',
        },
        target_style: {
          type: 'string',
          enum: RESTYLE_TARGETS,
          description: 'Operation mode: strip | flatten_auto_lists | arabic_indic_dash | western_dash | arabic_paren | circled | arabic_letters_paren',
        },
        output_path: {
          type: 'string',
          description: 'Optional output .docx path',
        },
        include_tables: {
          type: 'boolean',
          description: 'Whether to process paragraphs inside Word tables (default: false)',
        },
        reset_counter_on_headings: {
          type: 'boolean',
          description: 'Reset sequential counters when encountering Heading styles (default: true)',
        },
      },
      required: ['docx_path', 'target_style'],
    },
  },
  {
    name: 'manage_server_jobs',
    description:
      'Manages persistent disk-backed background conversion jobs on the converter server (/api/jobs): list active/completed jobs, inspect job status, submit a local PDF/image for server-side conversion, cancel, resume, or download the completed .docx directly to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'status', 'submit', 'cancel', 'resume', 'download_docx'],
          description: 'Server job action to perform',
        },
        job_id: {
          type: 'string',
          description: 'Background job ID (required for status, cancel, resume, download_docx)',
        },
        file_path: {
          type: 'string',
          description: 'Local PDF or image path (required for action="submit")',
        },
        output_path: {
          type: 'string',
          description: 'Local destination .docx path (required for action="download_docx")',
        },
        direction: {
          type: 'string',
          enum: ['auto', 'rtl', 'ltr'],
          description: 'Optional direction hint when submitting a job (default: rtl)',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'smart_correct_document',
    description:
      'Mirrors the Website Smart Correction Panel (/api/smart-correct): performs targeted correction on a region or full document (.md, .txt, .docx, or raw markdown) for numbering, Arabic poetry tables, exam structure, grammar underlines <u>...</u>, or custom instructions, with automatic local deterministic offline fallback and optional .md/.docx export.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Optional path to a .md, .txt, or .docx file to correct',
        },
        markdown: {
          type: 'string',
          description: 'Optional raw Markdown text to correct (used if file_path is not provided)',
        },
        mode: {
          type: 'string',
          enum: SMART_CORRECTION_MODES,
          description: 'Targeted correction preset (default: numbering_and_format)',
        },
        custom_instruction: {
          type: 'string',
          description: 'Optional user instruction refining how the text should be corrected',
        },
        preserve_quran_verses: {
          type: 'boolean',
          description: 'Keep Quranic verses strictly in Uthmani script inside ﴿...﴾ (default: true)',
        },
        preserve_underlines: {
          type: 'boolean',
          description: 'Strictly preserve <u>...</u> grammar underline spans (default: true)',
        },
        output_path: {
          type: 'string',
          description: 'Optional output file path (.md, .txt, or calibrated .docx)',
        },
        font_profile: {
          type: 'string',
          enum: ['bilingual_publication', 'heritage_azhari', 'academic_editorial', 'modern_crisp', 'cairo_modern'],
          description: 'Typography preset when exporting output_path as .docx',
        },
      },
    },
  },
  {
    name: 'search_and_compile_sources',
    description:
      'Mirrors the Website Smart Compiler & Semantic Search Studio across local .md, .txt, .docx, and .pdf files. Runs "semantic_search" 100% offline via bundled semanticSearchCore.js (or hybrid vector embeddings when server is reachable), and supports server-backed "ask", "plan", and "extract" actions with optional .md/.docx export.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: COMPILER_ACTIONS,
          description: 'Action to execute: semantic_search (offline-capable) | ask | plan | extract',
        },
        query: {
          type: 'string',
          description: 'Search query, question to ask across sources, or compilation prompt',
        },
        source_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of local file paths (.md, .txt, .docx, .pdf) to search or compile',
        },
        kind_filter: {
          type: 'string',
          enum: ['all', 'question', 'topic_lesson'],
          description: 'Filter for semantic_search passages (default: all)',
        },
        top_k: {
          type: 'number',
          description: 'Maximum number of ranked passages to return for semantic_search (default: 10)',
        },
        output_path: {
          type: 'string',
          description: 'Optional destination path (.md or calibrated .docx) for ask/extract output',
        },
        font_profile: {
          type: 'string',
          enum: ['bilingual_publication', 'heritage_azhari', 'academic_editorial', 'modern_crisp', 'cairo_modern'],
          description: 'Typography preset when exporting output_path as .docx',
        },
      },
      required: ['action', 'query', 'source_paths'],
    },
  },
];

function sendResponse(id, result, error = null) {
  const payload = { jsonrpc: '2.0', id };
  if (error) payload.error = error;
  else payload.result = result;
  process.stdout.write(JSON.stringify(payload) + '\n');
}

function logInfo(...args) {
  process.stderr.write(`[MCP Server] ${args.join(' ')}\n`);
}

function extractTypographyOptions(args = {}) {
  return {
    fontProfile: args.font_profile || process.env.MCP_FONT_PROFILE || 'bilingual_publication',
    arabicFont: args.arabic_font || process.env.MCP_ARABIC_FONT || undefined,
    englishFont: args.english_font || process.env.MCP_ENGLISH_FONT || undefined,
    arabicSizePt:
      typeof args.arabic_font_size === 'number' ? args.arabic_font_size : undefined,
    englishSizePt:
      typeof args.english_font_size === 'number' ? args.english_font_size : undefined,
    direction: args.direction || 'auto',
    numberingMode:
      args.numbering_mode && ['preserve_source', 'rebuild_clean', 'strip_all'].includes(args.numbering_mode)
        ? args.numbering_mode
        : 'preserve_source',
    numberingPreset:
      args.numbering_preset && NUMBERING_PRESETS.includes(args.numbering_preset)
        ? args.numbering_preset
        : 'exact_source',
  };
}

function decodeXmlEntities(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Pure-Node DOCX -> Structured Markdown extractor using JSZip (zero browser DOM dependency).
 * v3.0.0 upgrades:
 * - Preserves <w:u> underlined spans as <u>...</u> ("أعرب ما تحته خط").
 * - Preserves <w:br/> / <w:cr/> soft line breaks inside paragraphs without gluing lines.
 * - Parses word/numbering.xml + word/styles.xml so native Word auto-lists emit their true
 *   static prefix (•, ٥-, (أ)) ONLY when the paragraph does not already have a literal prefix,
 *   eliminating double-numbering (- ١-).
 */
export async function extractMarkdownFromDocxBuffer(docxBuffer) {
  const { sharedNumberingCore } = await ensureSharedModules();
  const zip = await JSZip.loadAsync(docxBuffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('ملف Word غير صالح (لا يحتوي على word/document.xml).');
  }
  const xmlText = await docEntry.async('text');
  const stylesXml = (await zip.file('word/styles.xml')?.async('text')) || null;
  const numberingXml = (await zip.file('word/numbering.xml')?.async('text')) || null;

  const numberedStyleMap = sharedNumberingCore.collectNumberedStyleMap(stylesXml);
  const numberingDefs = sharedNumberingCore.parseNumberingDefinitions(numberingXml);
  const autoListCounters = new Map();

  // Parse footnotes if present
  const footnotesMap = {};
  const fnEntry = zip.file('word/footnotes.xml');
  if (fnEntry) {
    const fnXml = await fnEntry.async('text');
    const fnBlocks = fnXml.match(/<w:footnote\b[^>]*>[\s\S]*?<\/w:footnote>/g) || [];
    for (const block of fnBlocks) {
      const idMatch = block.match(/w:id="([^"]+)"/);
      const typeMatch = block.match(/w:type="([^"]+)"/);
      if (typeMatch && (typeMatch[1] === 'separator' || typeMatch[1] === 'continuationSeparator')) {
        continue;
      }
      if (idMatch) {
        const texts = [...block.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
          decodeXmlEntities(m[1])
        );
        footnotesMap[idMatch[1]] = texts.join('').trim();
      }
    }
  }

  const bodyMatch = xmlText.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xmlText;

  // Tokenize top-level tables and paragraphs inside w:body
  const mdBlocks = [];
  const blockRegex = /(<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>)/g;
  let bMatch;

  const parseParagraphXml = (pXml, insideTable = false) => {
    const hasPageBreak = /<w:br[^>]*w:type="page"|<w:lastRenderedPageBreak\b/.test(pXml);
    const styleMatch = pXml.match(/<w:pStyle[^>]*w:val="([^"]+)"/i);
    let headingLevel = 0;
    if (styleMatch) {
      const s = styleMatch[1].toLowerCase();
      if (s.includes('heading1') || s === 'title' || s === 'h1') headingLevel = 1;
      else if (s.includes('heading2') || s === 'subtitle' || s === 'h2') headingLevel = 2;
      else if (s.includes('heading3') || s === 'h3') headingLevel = 3;
      else if (s.includes('heading4') || s === 'h4') headingLevel = 4;
    }

    const effectiveNum = insideTable
      ? null
      : sharedNumberingCore.resolveEffectiveNumPr(pXml, numberedStyleMap);

    const runs = pXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
    let fullText = '';
    for (const run of runs) {
      const rPr = (run.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/) || [''])[0];
      const isBold = /<w:b(?:\s|\/|>)/.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/.test(rPr);
      const isItalic = /<w:i(?:\s|\/|>)/.test(rPr) && !/<w:i\s+w:val="(?:false|0)"/.test(rPr);
      const uMatch = rPr.match(/<w:u\b([^>]*)\/?>/);
      const isUnderline = Boolean(uMatch && !/w:val="(?:none|false|0)"/i.test(uMatch[1] || ''));

      // Preserve inline <w:t>, <w:tab/>, and soft <w:br/> / <w:cr/> in exact document order
      const tokenRe =
        /<w:t(?:\s+[^>]*?[^/])?>([\s\S]*?)<\/w:t>|<w:tab\b(?:\s+[^>]*)?\/?>|<w:(?:br|cr)\b([^>]*)\/?>|<w:footnoteReference[^>]*w:id="([^"]+)"/g;
      let tok;
      let rText = '';
      while ((tok = tokenRe.exec(run)) !== null) {
        if (tok[1] !== undefined) {
          rText += decodeXmlEntities(tok[1]);
        } else if (tok[0].startsWith('<w:tab')) {
          rText += ' ';
        } else if (tok[0].startsWith('<w:br') || tok[0].startsWith('<w:cr')) {
          if (!/\bw:type="(?:page|column)"/i.test(tok[2] || '')) {
            rText += '\n';
          }
        } else if (tok[3] !== undefined && footnotesMap[tok[3]]) {
          rText += `[^${tok[3]}]`;
        }
      }

      if (!rText) continue;
      if (headingLevel === 0 && rText.trim()) {
        let decorated = rText;
        if (isUnderline) decorated = `<u>${decorated}</u>`;
        if (isBold && isItalic) decorated = `***${decorated}***`;
        else if (isBold) decorated = `**${decorated}**`;
        else if (isItalic) decorated = `*${decorated}*`;
        fullText += decorated;
      } else {
        fullText += rText;
      }
    }

    const plainText = sharedNumberingCore.parseParagraphTextSpans(pXml).fullText.trim();
    return { text: fullText.trim(), plainText, headingLevel, effectiveNum, hasPageBreak };
  };

  while ((bMatch = blockRegex.exec(bodyXml)) !== null) {
    const token = bMatch[0];
    if (token.startsWith('<w:tbl')) {
      const trs = token.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
      const tableRows = [];
      for (const tr of trs) {
        const tcs = tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        const cells = [];
        for (const tc of tcs) {
          const ps = tc.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
          const cellText = ps
            .map((p) => parseParagraphXml(p, true).text.replace(/\n+/g, ' '))
            .filter(Boolean)
            .join(' ');
          cells.push(cellText.replace(/\|/g, '\\|'));
        }
        if (cells.length > 0) tableRows.push(cells);
      }
      if (tableRows.length > 0) {
        const cols = Math.max(...tableRows.map((r) => r.length));
        const pad = (r) => {
          const copy = [...r];
          while (copy.length < cols) copy.push('');
          return copy;
        };
        mdBlocks.push('');
        mdBlocks.push(`| ${pad(tableRows[0]).join(' | ')} |`);
        mdBlocks.push(`| ${Array(cols).fill('---').join(' | ')} |`);
        for (let r = 1; r < tableRows.length; r++) {
          mdBlocks.push(`| ${pad(tableRows[r]).join(' | ')} |`);
        }
        mdBlocks.push('');
      }
    } else {
      const parsed = parseParagraphXml(token, false);
      if (parsed.hasPageBreak && mdBlocks.length > 0) {
        mdBlocks.push('\n---PAGE_BREAK---\n');
      }
      if (!parsed.text) {
        mdBlocks.push('');
      } else if (parsed.headingLevel > 0) {
        autoListCounters.clear();
        mdBlocks.push(`${'#'.repeat(parsed.headingLevel)} ${parsed.text}`);
      } else if (parsed.effectiveNum) {
        const key = parsed.effectiveNum.key || '0:0';
        const def = numberingDefs.get(`${parsed.effectiveNum.numId}:${parsed.effectiveNum.ilvl}`);
        const baseStart = def ? Math.max(1, def.start) : 1;
        const nextVal = autoListCounters.has(key) ? autoListCounters.get(key) + 1 : baseStart;
        autoListCounters.set(key, nextVal);

        // Guard against double-numbering: only prepend static auto-list prefix if no literal prefix exists
        const existingChain = sharedNumberingCore.extractAllLeadingPrefixes(parsed.plainText);
        if (existingChain.prefixes.length > 0) {
          mdBlocks.push(parsed.text);
        } else {
          const pfx = sharedNumberingCore.formatFlattenedAutoListPrefix(def, nextVal);
          mdBlocks.push(`${pfx}${parsed.text}`);
        }
      } else {
        mdBlocks.push(parsed.text);
      }
    }
  }

  for (const [id, note] of Object.entries(footnotesMap)) {
    if (note) mdBlocks.push(`[^${id}]: ${note}`);
  }

  return mdBlocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Local Zero-Quota Digital PDF Text Extractor (Tier 3 offline fallback).
 * Preserves exact printed numbering without wrapping numbered items in ### headings.
 */
export async function extractDigitalPdfLocally(pdfBuffer) {
  if (!PDFParseClass) {
    return { hasDigitalText: false, markdown: '', totalPages: 0, recoveredPages: 0 };
  }
  const { sharedPipeline } = await ensureSharedModules();
  const parser = new PDFParseClass({ data: new Uint8Array(pdfBuffer) });
  try {
    const parsed = await parser.getText({ lineThreshold: 4 });
    const pageTexts =
      parsed.pages && parsed.pages.length > 0
        ? parsed.pages.map((p) => p.text || '')
        : [parsed.text || ''];
    const totalPages = parsed.total || pageTexts.length || 1;
    const nonEmptyPages = pageTexts.filter((p) => p.replace(/\s+/g, '').length > 15);
    const totalNonWs = pageTexts.join('').replace(/\s+/g, '').length;

    const hasDigitalText =
      totalNonWs > 50 && nonEmptyPages.length >= Math.max(1, Math.floor(totalPages * 0.4));

    if (!hasDigitalText) {
      return { hasDigitalText: false, markdown: '', totalPages, recoveredPages: nonEmptyPages.length };
    }

    const formattedPages = pageTexts
      .map((page) => {
        const lines = page.split('\n');
        return lines
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return '';
            if (
              trimmed.length < 110 &&
              /^(الوحدة|الدرس|الباب|الفصل|المبحث|المطلب|المقدمة|سلسلة|كتاب|المذكرة|Unit|Chapter|Lesson|PART|MODULE)\b/i.test(
                trimmed
              )
            ) {
              return `## ${trimmed}`;
            }
            return trimmed;
          })
          .join('\n');
      })
      .filter((p) => p.trim().length > 0);

    const joined = sharedPipeline.toStandardArabicCore(
      formattedPages.join('\n\n---PAGE_BREAK---\n\n')
    );

    return {
      hasDigitalText: true,
      markdown: joined,
      totalPages,
      recoveredPages: nonEmptyPages.length,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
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
  } else if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed?.markdown === 'string') text = parsed.markdown;
    } catch {}
  }
  return text;
}

function buildSafeThinkingConfig(modelName) {
  const id = String(modelName || '').replace(/^models\//i, '').toLowerCase();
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

function isEligibleFreeModel(modelId) {
  const id = String(modelId || '').replace(/^models\//i, '').trim();
  if (!id.startsWith('gemini-')) return false;
  return !BANNED_MODEL_PATTERNS.some((re) => re.test(id));
}

async function discoverReadyGeminiModels(ai) {
  const now = Date.now();
  if (ai && now - lastModelDiscoveryAt > 15 * 60 * 1000) {
    lastModelDiscoveryAt = now;
    try {
      const listed = [];
      const pager = await ai.models.list();
      for await (const m of pager) {
        const id = String(m?.name || '').replace(/^models\//i, '').trim();
        if (isEligibleFreeModel(id)) listed.push(id);
      }
      if (listed.length > 0) {
        const rankOf = (id) => {
          const idx = PREFERRED_FREE_RANK.indexOf(id);
          return idx >= 0 ? idx : 500;
        };
        const merged = Array.from(new Set([...listed, ...PREFERRED_FREE_RANK])).filter(isEligibleFreeModel);
        merged.sort((a, b) => rankOf(a) - rankOf(b));
        discoveredFreeModels = merged;
      }
    } catch {
      // Retain curated free-tier fallback list when discovery is unavailable
    }
  }

  const ready = discoveredFreeModels.filter((m) => !modelCoolDowns[m] || modelCoolDowns[m] <= now);
  if (ready.length > 0) return ready;
  return [...discoveredFreeModels].sort((a, b) => (modelCoolDowns[a] || 0) - (modelCoolDowns[b] || 0));
}

function recordModelCooldown(modelName, errMsg) {
  const now = Date.now();
  let retrySec;
  const match = errMsg.match(/retry in ([0-9.]+)s/i) || errMsg.match(/retryDelay"?:\s*"(\d+)s"/i);
  if (match) retrySec = Math.ceil(parseFloat(match[1]));

  if (errMsg.includes('404') || errMsg.includes('NOT_FOUND') || errMsg.includes('no longer available')) {
    modelCoolDowns[modelName] = now + 10 * 60 * 1000;
  } else if (
    errMsg.includes('GenerateRequestsPerDay') ||
    (errMsg.includes('free_tier_requests') && (errMsg.includes('500') || (retrySec && retrySec > 300)))
  ) {
    modelCoolDowns[modelName] = now + (retrySec ? (retrySec + 10) * 1000 : 12 * 3600 * 1000);
  } else if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || /rate limit/i.test(errMsg)) {
    modelCoolDowns[modelName] = now + (retrySec ? Math.min(60, retrySec + 2) : 14) * 1000;
  } else if (errMsg.includes('503') || errMsg.includes('UNAVAILABLE') || /peak demand|high demand|overloaded/i.test(errMsg)) {
    modelCoolDowns[modelName] = now + 2 * 60 * 1000;
  }
}

async function callDirectGeminiOcr(base64Data, filename, mimeType = 'application/pdf') {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in environment.');
  }
  const { sharedPrompt } = await ensureSharedModules();
  if (!GoogleGenAIClass) {
    const genaiMod = await import('@google/genai');
    GoogleGenAIClass = genaiMod.GoogleGenAI;
  }

  const ai = new GoogleGenAIClass({
    apiKey: GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const cleanB64 = base64Data.replace(/^data:[^;]+;base64,/, '').trim();
  const systemInstruction = sharedPrompt.buildUnifiedTranscriptionSystemPrompt();
  const userPrompt = sharedPrompt.buildUnifiedTranscriptionUserPrompt({ fileName: filename });

  const modelsToTry = await discoverReadyGeminiModels(ai);
  let lastErr = null;

  for (const model of modelsToTry) {
    const config = {
      systemInstruction,
      maxOutputTokens: 32768,
      ...buildSafeThinkingConfig(model),
    };

    try {
      const response = await ai.models.generateContent({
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
        config,
      });

      if (response?.text && response.text.trim()) {
        delete modelCoolDowns[model];
        return unwrapModelMarkdownResponse(response.text);
      }
    } catch (err) {
      const msg = err?.message || String(err);
      lastErr = err;
      recordModelCooldown(model, msg);
      logInfo(`Direct Gemini model ${model} fallback (${msg.slice(0, 90)})...`);
    }
  }

  throw lastErr || new Error('All local Gemini OCR models are temporarily unavailable.');
}

async function runOptionalDeepContextualVerify(markdown) {
  if (!GEMINI_API_KEY || !markdown || markdown.length > 28000) return { markdown, verified: false };
  const arabicCount = (markdown.match(/[\u0600-\u06FF]/g) || []).length;
  if (arabicCount < 20) return { markdown, verified: false };

  try {
    if (!GoogleGenAIClass) {
      const genaiMod = await import('@google/genai');
      GoogleGenAIClass = genaiMod.GoogleGenAI;
    }
    const ai = new GoogleGenAIClass({
      apiKey: GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction =
      'أنت وحدة التدقيق السياقي الذكي: صحح أي تصحيف في الآيات القرآنية وضعها بالرسم العثماني بين ﴿...﴾ واضبط الأحاديث والمصطلحات مع الحفاظ التام على وسوم <u>...</u> وعلامات ---PAGE_BREAK--- وترقيم الأسئلة دون حذف أو تلخيص إطلاقاً.';

    const models = await discoverReadyGeminiModels(ai);
    for (const model of models.slice(0, 3)) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: `دقق النص التالي دون أي اختصار:\n\n${markdown}`,
          config: {
            systemInstruction,
            maxOutputTokens: 16384,
            ...buildSafeThinkingConfig(model),
          },
        });
        const out = unwrapModelMarkdownResponse(res?.text || '');
        if (!out) continue;
        if (markdown.length > 4000 && out.length < markdown.length * 0.78) continue;
        const origBreaks = (markdown.match(/---PAGE_BREAK---/g) || []).length;
        const outBreaks = (out.match(/---PAGE_BREAK---/g) || []).length;
        if (origBreaks > 0 && outBreaks < origBreaks) continue;
        return { markdown: out, verified: true };
      } catch (e) {
        recordModelCooldown(model, e?.message || String(e));
      }
    }
  } catch {}
  return { markdown, verified: false };
}

/**
 * Checks whether the configured remote server is reachable (circuit-aware).
 */
export async function checkServerConnectivity(forceProbe = false) {
  const now = Date.now();
  if (!forceProbe && serverCircuit.isDown && now < serverCircuit.downUntil) {
    return { ok: false, reason: serverCircuit.lastError || 'Circuit breaker open (offline fallback active)' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (res.ok) {
      serverCircuit.isDown = false;
      serverCircuit.consecutiveFailures = 0;
      serverCircuit.lastError = null;
      const body = await res.json().catch(() => ({}));
      return { ok: true, details: body };
    }
    const err = `Server health status ${res.status}`;
    serverCircuit.consecutiveFailures++;
    if (res.status >= 500) {
      serverCircuit.isDown = true;
      serverCircuit.downUntil = now + 90_000;
    }
    serverCircuit.lastError = err;
    return { ok: false, reason: err };
  } catch (err) {
    serverCircuit.isDown = true;
    serverCircuit.downUntil = now + 90_000;
    serverCircuit.consecutiveFailures++;
    serverCircuit.lastError = err?.message || 'Server unreachable';
    return { ok: false, reason: serverCircuit.lastError };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tries zero-quota server digital extraction (/api/extract-direct-pdf) including vector
 * underline detection (<u>...</u>) before falling back to Vision OCR.
 */
async function tryRemoteDirectPdfExtract(pdfBytes, filename) {
  if (serverCircuit.isDown && Date.now() < serverCircuit.downUntil) {
    return null;
  }
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), 45_000);
  try {
    const headers = await getTeamAuthHeaders();
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/extract-direct-pdf`, {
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
        serverCircuit.consecutiveFailures = 0;
        return {
          markdown: json.markdown,
          totalPages: json.totalPages || 1,
          method: 'remote_digital_pdf',
        };
      }
    } else if (res.status >= 500 || res.status === 404) {
      serverCircuit.consecutiveFailures++;
      serverCircuit.isDown = true;
      serverCircuit.downUntil = Date.now() + 90_000;
      serverCircuit.lastError = `Server returned ${res.status}`;
    }
  } catch (err) {
    serverCircuit.consecutiveFailures++;
    serverCircuit.isDown = true;
    serverCircuit.downUntil = Date.now() + 90_000;
    serverCircuit.lastError = err?.message || String(err);
  }
  return null;
}

/**
 * Resilient multi-tier chunk converter with offline server circuit-breaking and local fallbacks.
 */
async function convertChunkResilient(base64Data, rawBytes, filename, mimeType = 'application/pdf', extractionMode = 'auto') {
  if (extractionMode === 'digital_only' && mimeType === 'application/pdf' && rawBytes) {
    const digital = await extractDigitalPdfLocally(rawBytes);
    if (digital.hasDigitalText) {
      return { markdown: digital.markdown, method: 'local_digital_pdf' };
    }
    throw new Error(`الملف ${filename} لا يحتوي على طبقة نصوص رقمية للاستخراج المباشر (Scanned PDF).`);
  }

  let lastError = null;
  const maxAttempts = extractionMode === 'local_ocr' ? 2 : 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const serverAllowed =
      extractionMode !== 'local_ocr' &&
      !(serverCircuit.isDown && Date.now() < serverCircuit.downUntil);

    if (serverAllowed) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), 180_000);
      try {
        const teamHeaders = await getTeamAuthHeaders();
        const res = await fetch(`${DEFAULT_SERVER_URL}/api/convert-pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...teamHeaders },
          signal: controller.signal,
          body: JSON.stringify({
            pdfBase64: base64Data,
            filename,
            options: { direction: 'rtl', preserveHandwriting: true },
          }),
        }).finally(() => clearTimeout(timeoutHandle));

        if (res.ok) {
          const data = await res.json();
          if (data?.success && data?.data?.markdown) {
            serverCircuit.isDown = false;
            serverCircuit.consecutiveFailures = 0;
            return { markdown: data.data.markdown, method: 'remote_server' };
          }
        } else if (res.status === 429) {
          const errJson = await res.json().catch(() => null);
          const waitSec = Math.min(45, Math.max(8, Number(errJson?.retryAfterSeconds) || 14));
          lastError = new Error(`Server rate limited (429); retrying after ${waitSec}s`);
          logInfo(`Rate limited (429) for ${filename}. Waiting ${waitSec}s...`);
          await new Promise((r) => setTimeout(r, waitSec * 1000));
          continue;
        } else {
          const errText = await res.text().catch(() => '');
          lastError = new Error(`Server returned ${res.status}: ${errText.slice(0, 120)}`);
          if (res.status >= 500 || res.status === 404) {
            serverCircuit.consecutiveFailures++;
            serverCircuit.isDown = true;
            serverCircuit.downUntil = Date.now() + 90_000;
            serverCircuit.lastError = lastError.message;
            logInfo(`Remote server unavailable (${res.status}). Switching to offline local OCR/extraction!`);
          }
        }
      } catch (netErr) {
        lastError = netErr;
        serverCircuit.consecutiveFailures++;
        serverCircuit.isDown = true;
        serverCircuit.downUntil = Date.now() + 90_000;
        serverCircuit.lastError = netErr?.message || String(netErr);
        logInfo(`Remote server unreachable (${serverCircuit.lastError}). Activating offline fallback mode!`);
      }
    }

    // Tier 2: Local direct Gemini Vision OCR with unified verbatim prompt
    if (GEMINI_API_KEY) {
      try {
        const md = await callDirectGeminiOcr(base64Data, filename, mimeType);
        if (md) return { markdown: md, method: 'local_gemini_ocr' };
      } catch (geminiErr) {
        lastError = geminiErr;
      }
    }

    // Tier 3: Zero-quota local digital PDF extraction
    if (mimeType === 'application/pdf' && rawBytes) {
      try {
        const digital = await extractDigitalPdfLocally(rawBytes);
        if (digital.hasDigitalText) {
          logInfo(`Extracted digital text layer locally for ${filename} (${digital.recoveredPages} pages, 0 quota).`);
          return { markdown: digital.markdown, method: 'local_digital_pdf' };
        }
      } catch (digErr) {
        lastError = digErr;
      }
    }

    if (attempt < maxAttempts) {
      const waitSec = Math.min(18, attempt * 4);
      logInfo(`Retry wait (${waitSec}s) for ${filename} [${attempt}/${maxAttempts}]...`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
    }
  }

  throw (
    lastError ||
    new Error(
      `تعذرت معالجة ${filename}: السيرفر غير متاح ومفتاح GEMINI_API_KEY غير متوفر محلياً والملف لا يحتوي نصاً رقمياً.`
    )
  );
}

/**
 * Scans a folder for PDF, DOCX, Markdown, Text, and Image files.
 */
export async function handleScanDirectory(dirPath, recursive = true) {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Directory does not exist: ${dirPath}`);
  }

  const results = [];
  const supportedExts = ['.pdf', '.docx', '.md', '.markdown', '.txt', '.png', '.jpg', '.jpeg', '.webp'];

  function scan(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (recursive && !ent.name.startsWith('.') && ent.name !== 'node_modules') {
          scan(full);
        }
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (supportedExts.includes(ext)) {
          const stats = fs.statSync(full);
          results.push({
            name: ent.name,
            path: full,
            sizeBytes: stats.size,
            sizeMB: parseFloat((stats.size / (1024 * 1024)).toFixed(2)),
            ext,
          });
        }
      }
    }
  }

  scan(dirPath);
  const totalBytes = results.reduce((acc, r) => acc + r.sizeBytes, 0);

  return {
    directory: dirPath,
    totalFiles: results.length,
    totalSizeBytes: totalBytes,
    totalSizeGB: (totalBytes / (1024 * 1024 * 1024)).toFixed(2),
    files: results,
  };
}

/**
 * Runs complete shared refinement + optional Smart Numbering blueprint + strict QA gates + calibrated DOCX generation.
 */
async function refineAndExportDocument({
  title,
  rawMarkdown,
  outputDir,
  baseName,
  typoOptions,
  deepVerify = false,
  writeMarkdown = true,
  customDocxOutPath = null,
}) {
  const { sharedPipeline, sharedTypography, sharedNumberingRules } = await ensureSharedModules();

  let workingMarkdown = rawMarkdown || '';
  let deepVerified = false;
  if (deepVerify) {
    const check = await runOptionalDeepContextualVerify(workingMarkdown);
    workingMarkdown = check.markdown;
    deepVerified = check.verified;
  }

  const refined = sharedPipeline.runFullRefinementPipeline(workingMarkdown);
  let finalMarkdown = refined.markdown;
  let numberingSummary = null;

  if (typoOptions.numberingPreset && typoOptions.numberingPreset !== 'exact_source') {
    const bp = sharedNumberingRules.createPresetBlueprint(typoOptions.numberingPreset);
    const applied = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(finalMarkdown, bp);
    finalMarkdown = applied.markdown;
    numberingSummary = {
      presetId: typoOptions.numberingPreset,
      modifiedParagraphs: applied.stats.modifiedParagraphs,
      beforeHealthScore: applied.beforeHealthScore,
      afterHealthScore: applied.afterHealthScore,
    };
  }

  const effectiveDirection =
    typoOptions.direction === 'rtl'
      ? true
      : typoOptions.direction === 'ltr'
      ? false
      : refined.isRtl;

  let mdOutPath = null;
  if (writeMarkdown && outputDir) {
    mdOutPath = path.join(outputDir, `${baseName}.md`);
    fs.writeFileSync(mdOutPath, finalMarkdown, 'utf-8');
  }

  const docxUint8 = await sharedTypography.buildDocxBinary(
    {
      title: title || baseName,
      markdown: finalMarkdown,
      isRtl: effectiveDirection,
      direction: typoOptions.direction || 'auto',
      numberingMode: typoOptions.numberingMode || 'preserve_source',
      author: `PDF to Word MCP Converter v${SERVER_VERSION}`,
      typography: typoOptions,
    },
    { docx: docxLib, JSZip }
  );

  const docxOutPath = customDocxOutPath || path.join(outputDir, `${baseName}.docx`);
  const docxDir = path.dirname(docxOutPath);
  if (!fs.existsSync(docxDir)) fs.mkdirSync(docxDir, { recursive: true });
  fs.writeFileSync(docxOutPath, Buffer.from(docxUint8));

  return {
    docxPath: docxOutPath,
    markdownPath: mdOutPath,
    refined: { ...refined, markdown: finalMarkdown },
    numberingSummary,
    deepVerified,
    isRtl: effectiveDirection,
  };
}

/**
 * Converts a single book/file (.pdf, image, .docx, .md, .txt) into publication-grade .docx and .md.
 */
export async function handleConvertBook(filePath, customOutputDir, options = {}) {
  await ensureDependencies();
  if (!fs.existsSync(filePath)) {
    throw new Error(`File does not exist: ${filePath}`);
  }

  const outputDir = customOutputDir || path.dirname(filePath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();
  const baseName = fileName.replace(/\.[^/.]+$/, '');
  const typoOptions = extractTypographyOptions(options);
  const extractionMode = options.extraction_mode || 'auto';
  const deepVerify = Boolean(options.deep_verify);

  logInfo(
    `Processing: ${fileName} (mode=${extractionMode}, profile=${typoOptions.fontProfile}, numbering=${typoOptions.numberingPreset})`
  );

  let rawMarkdown = '';
  let totalPages = 1;
  let extractionMethod = 'local';

  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    rawMarkdown = fs.readFileSync(filePath, 'utf-8');
    extractionMethod = 'local_text_retypeset';
    totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
  } else if (ext === '.docx') {
    const buf = fs.readFileSync(filePath);
    rawMarkdown = await extractMarkdownFromDocxBuffer(buf);
    extractionMethod = 'local_docx_upgrade';
    totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
  } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    const imgBytes = fs.readFileSync(filePath);
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const b64 = `data:${mime};base64,${imgBytes.toString('base64')}`;
    const res = await convertChunkResilient(b64, null, fileName, mime, extractionMode);
    rawMarkdown = res.markdown;
    extractionMethod = res.method;
  } else if (ext === '.pdf') {
    let fileBytes = fs.readFileSync(filePath);
    if (!fileBytes || fileBytes.length === 0) {
      throw new Error(`File is empty (0 bytes): ${fileName}`);
    }

    let srcDoc = null;
    try {
      srcDoc = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
    } catch (pdfErr) {
      throw new Error(`Could not parse PDF: ${pdfErr.message}`);
    }

    totalPages = srcDoc.getPageCount();
    const serverOffline = serverCircuit.isDown && Date.now() < serverCircuit.downUntil;

    // 1. Digital-first fast path via server /api/extract-direct-pdf (0 quota + vector underlines)
    if (
      (extractionMode === 'auto' || extractionMode === 'server_first') &&
      !serverOffline &&
      fileBytes.length <= 24 * 1024 * 1024
    ) {
      const remoteDigital = await tryRemoteDirectPdfExtract(fileBytes, fileName);
      if (remoteDigital) {
        rawMarkdown = remoteDigital.markdown;
        totalPages = remoteDigital.totalPages || totalPages;
        extractionMethod = remoteDigital.method;
      }
    }

    // 2. Local zero-quota digital extraction when digital_only or offline without API key
    if (
      !rawMarkdown &&
      (extractionMode === 'digital_only' ||
        ((serverCircuit.isDown && Date.now() < serverCircuit.downUntil) && !GEMINI_API_KEY))
    ) {
      const digital = await extractDigitalPdfLocally(fileBytes);
      if (digital.hasDigitalText) {
        rawMarkdown = digital.markdown;
        extractionMethod = 'local_digital_pdf';
      } else if (extractionMode === 'digital_only') {
        throw new Error(`الملف ${fileName} لا يحتوي على نص رقمي للاستخراج المباشر.`);
      }
    }

    // 3. Chunked resilient conversion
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

      const markdownChunks = [];
      const methodsUsed = new Set();

      for (let p = 0; p < totalPages; p += chunkSize) {
        const endP = Math.min(p + chunkSize, totalPages);
        const chunkDoc = await PDFDocument.create();
        const indices = [];
        for (let idx = p; idx < endP; idx++) indices.push(idx);
        const copied = await chunkDoc.copyPages(srcDoc, indices);
        for (const page of copied) chunkDoc.addPage(page);

        const chunkUint8 = await chunkDoc.save();
        const base64 = `data:application/pdf;base64,${Buffer.from(chunkUint8).toString('base64')}`;

        logInfo(`  -> Converting pages ${p + 1}-${endP} of ${totalPages}...`);
        const chunkRes = await convertChunkResilient(
          base64,
          Buffer.from(chunkUint8),
          `${fileName} (pages ${p + 1}-${endP})`,
          'application/pdf',
          extractionMode
        );
        markdownChunks.push(chunkRes.markdown);
        methodsUsed.add(chunkRes.method);

        if (p + chunkSize < totalPages) {
          await new Promise((r) => setTimeout(r, chunkRes.method === 'local_digital_pdf' ? 50 : 3200));
        }
      }

      rawMarkdown = markdownChunks
        .map((c) => (c || '').trim())
        .filter(Boolean)
        .join('\n\n---PAGE_BREAK---\n\n');
      extractionMethod = Array.from(methodsUsed).join('+');
    }

    fileBytes = null;
    srcDoc = null;
  } else {
    throw new Error(`Unsupported file format: ${ext}`);
  }

  const exported = await refineAndExportDocument({
    title: baseName,
    rawMarkdown,
    outputDir,
    baseName,
    typoOptions,
    deepVerify,
  });

  return {
    bookName: fileName,
    totalPages,
    docxPath: exported.docxPath,
    markdownPath: exported.markdownPath,
    extractionMethod,
    detectedLanguage: exported.refined.detectedLanguage,
    direction: exported.isRtl ? 'rtl' : 'ltr',
    fontProfile: typoOptions.fontProfile,
    numberingMode: typoOptions.numberingMode,
    numberingRepair: exported.numberingSummary,
    qaScore: exported.refined.qaReport.qualityScore,
    autoFixedCount: exported.refined.autoFixedCount,
    deepVerified: exported.deepVerified,
    verdictArabic: exported.refined.qaReport.verdictArabic,
    status: 'completed',
  };
}

/**
 * Offline QA audit & repair for existing .md, .txt, or .docx files.
 */
export async function handleAuditAndRepair(filePath, customOutputDir, options = {}) {
  await ensureDependencies();
  const { sharedNumberingRules } = await ensureSharedModules();
  if (!fs.existsSync(filePath)) {
    throw new Error(`File does not exist: ${filePath}`);
  }
  const outputDir = customOutputDir || path.dirname(filePath);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();
  const baseName = `${fileName.replace(/\.[^/.]+$/, '')}_audited`;
  const typoOptions = extractTypographyOptions(options);

  let rawMarkdown = '';
  if (ext === '.docx') {
    rawMarkdown = await extractMarkdownFromDocxBuffer(fs.readFileSync(filePath));
  } else if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    rawMarkdown = fs.readFileSync(filePath, 'utf-8');
  } else {
    throw new Error(`audit_and_repair_document supports .md, .txt, and .docx (received ${ext})`);
  }

  const exported = await refineAndExportDocument({
    title: fileName.replace(/\.[^/.]+$/, ''),
    rawMarkdown,
    outputDir,
    baseName,
    typoOptions,
  });

  const numberingScan = sharedNumberingRules.scanMarkdownOrPdfText(exported.refined.markdown);

  return {
    sourceFile: filePath,
    repairedDocxPath: exported.docxPath,
    repairedMarkdownPath: exported.markdownPath,
    qualityScore: exported.refined.qaReport.qualityScore,
    overallPassed: exported.refined.qaReport.overallPassed,
    autoFixedCount: exported.refined.autoFixedCount,
    numberingHealthScore: numberingScan.healthScore,
    numberingAnomaliesCount: numberingScan.anomalies.length,
    numberingRepair: exported.numberingSummary,
    metrics: exported.refined.qaReport.metrics,
    verdictArabic: exported.refined.qaReport.verdictArabic,
  };
}

/**
 * Direct offline Markdown -> calibrated Word (.docx) exporter.
 */
export async function handleExportMarkdownToDocx(args = {}) {
  await ensureDependencies();
  let markdown = args.markdown || '';
  if (!markdown && args.input_file) {
    if (!fs.existsSync(args.input_file)) {
      throw new Error(`Input file not found: ${args.input_file}`);
    }
    markdown = fs.readFileSync(args.input_file, 'utf-8');
  }
  if (!markdown) {
    throw new Error('Either "markdown" string or valid "input_file" path is required.');
  }

  const outputPath = path.resolve(args.output_path);
  const baseName = path.basename(outputPath, path.extname(outputPath));
  const typoOptions = extractTypographyOptions(args);

  const exported = await refineAndExportDocument({
    title: args.title || baseName,
    rawMarkdown: markdown,
    outputDir: path.dirname(outputPath),
    baseName,
    typoOptions,
    writeMarkdown: false,
    customDocxOutPath: outputPath,
  });

  return {
    docxPath: exported.docxPath,
    fontProfile: typoOptions.fontProfile,
    numberingMode: typoOptions.numberingMode,
    numberingRepair: exported.numberingSummary,
    direction: exported.isRtl ? 'rtl' : 'ltr',
    detectedLanguage: exported.refined.detectedLanguage,
    qaScore: exported.refined.qaReport.qualityScore,
    autoFixedCount: exported.refined.autoFixedCount,
    status: 'completed',
  };
}

/**
 * NEW v3.0.0 Tool: Deep Smart Document Numbering Scanner (.docx / .pdf / .md / raw markdown).
 */
export async function handleScanDocumentNumbering(args = {}) {
  await ensureDependencies();
  const { sharedNumberingRules } = await ensureSharedModules();

  if (typeof args.markdown === 'string' && args.markdown.trim()) {
    const report = sharedNumberingRules.scanMarkdownOrPdfText(args.markdown);
    return {
      sourceType: 'markdown',
      ...report,
    };
  }

  const filePath = args.file_path;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath || '(missing file_path or markdown)'}`);
  }

  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.docx') {
    const buf = fs.readFileSync(filePath);
    const report = await sharedNumberingRules.scanDocxBinary(buf);
    return {
      sourceType: 'docx',
      filePath,
      ...report,
    };
  }
  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const text = fs.readFileSync(filePath, 'utf-8');
    const report = sharedNumberingRules.scanMarkdownOrPdfText(text);
    return {
      sourceType: 'markdown',
      filePath,
      ...report,
    };
  }
  if (ext === '.pdf') {
    const buf = fs.readFileSync(filePath);
    let text = '';
    let extractionSource = 'local_digital_pdf';
    const localDigital = await extractDigitalPdfLocally(buf);
    if (localDigital.hasDigitalText) {
      text = localDigital.markdown;
    } else {
      const remoteDigital = await tryRemoteDirectPdfExtract(buf, path.basename(filePath));
      if (remoteDigital?.markdown) {
        text = remoteDigital.markdown;
        extractionSource = 'remote_digital_pdf';
      }
    }
    if (!text.trim()) {
      throw new Error(
        'تعذر استخراج نص رقمي مباشر من ملف PDF (ملف مصور Scanned). استخدم convert_book_to_word أولاً ثم افحص الناتج.'
      );
    }
    const report = sharedNumberingRules.scanMarkdownOrPdfText(text);
    return {
      sourceType: 'pdf',
      extractionSource,
      filePath,
      ...report,
    };
  }

  throw new Error(`Unsupported file extension for scan_document_numbering: ${ext}`);
}

/**
 * NEW v3.0.0 Tool: Apply Smart Numbering Blueprint or Preset to .docx or .md/.txt (100% offline).
 */
export async function handleApplyNumberingBlueprint(args = {}) {
  await ensureDependencies();
  const { sharedNumberingRules } = await ensureSharedModules();

  const filePath = args.file_path;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath || '(missing file_path)'}`);
  }

  const presetId =
    args.preset_id && NUMBERING_PRESETS.includes(args.preset_id)
      ? args.preset_id
      : 'fix_anomalies_only';
  const blueprint = args.blueprint
    ? sharedNumberingRules.sanitizeCustomNumberingBlueprint(args.blueprint)
    : sharedNumberingRules.createPresetBlueprint(presetId);

  const ext = path.extname(filePath).toLowerCase();
  const baseNoExt = filePath.slice(0, filePath.length - ext.length);
  const outPath = path.resolve(args.output_path || `${baseNoExt}_numbered${ext}`);
  const outDir = path.dirname(outPath);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  if (ext === '.docx') {
    const buf = fs.readFileSync(filePath);
    const result = await sharedNumberingRules.applyCustomNumberingBlueprintToDocx(buf, blueprint);
    fs.writeFileSync(outPath, Buffer.from(result.buffer));
    return {
      sourceFile: filePath,
      outputPath: outPath,
      presetId: blueprint.presetId,
      beforeHealthScore: result.beforeHealthScore,
      afterHealthScore: result.afterHealthScore,
      stats: result.stats,
      sampleChanges: result.changes.slice(0, 30),
      status: 'completed',
    };
  }

  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const text = fs.readFileSync(filePath, 'utf-8');
    const result = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(text, blueprint);
    fs.writeFileSync(outPath, result.markdown, 'utf-8');
    return {
      sourceFile: filePath,
      outputPath: outPath,
      presetId: blueprint.presetId,
      beforeHealthScore: result.beforeHealthScore,
      afterHealthScore: result.afterHealthScore,
      stats: result.stats,
      sampleChanges: result.changes.slice(0, 30),
      status: 'completed',
    };
  }

  throw new Error(`apply_numbering_blueprint supports .docx, .md, and .txt (received ${ext})`);
}

/**
 * NEW v3.0.0 Tool: Sync any .docx file numbering 100% verbatim against its original source PDF/Markdown.
 */
export async function handleSyncDocxWithPdf(args = {}) {
  await ensureDependencies();
  const { sharedNumberingCore } = await ensureSharedModules();

  const docxPath = args.docx_path;
  if (!docxPath || !fs.existsSync(docxPath)) {
    throw new Error(`DOCX file not found: ${docxPath || '(missing docx_path)'}`);
  }

  let referenceText = typeof args.pdf_text === 'string' ? args.pdf_text.trim() : '';
  let referenceSource = 'provided_text';

  if (!referenceText) {
    const pdfPath = args.pdf_path;
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      throw new Error('Either valid "pdf_path" or non-empty "pdf_text" is required.');
    }
    const refExt = path.extname(pdfPath).toLowerCase();
    if (refExt === '.md' || refExt === '.markdown' || refExt === '.txt') {
      referenceText = fs.readFileSync(pdfPath, 'utf-8');
      referenceSource = 'markdown_file';
    } else if (refExt === '.pdf') {
      const pdfBytes = fs.readFileSync(pdfPath);
      const localDigital = await extractDigitalPdfLocally(pdfBytes);
      if (localDigital.hasDigitalText) {
        referenceText = localDigital.markdown;
        referenceSource = 'local_digital_pdf';
      } else {
        const remoteDigital = await tryRemoteDirectPdfExtract(pdfBytes, path.basename(pdfPath));
        if (remoteDigital?.markdown) {
          referenceText = remoteDigital.markdown;
          referenceSource = 'remote_digital_pdf';
        }
      }
      if (!referenceText.trim() && !(serverCircuit.isDown && Date.now() < serverCircuit.downUntil)) {
        // Fallback to server /api/docx/numbering/sync-with-pdf for scanned PDFs
        const headers = await getTeamAuthHeaders();
        const res = await fetch(`${DEFAULT_SERVER_URL}/api/docx/numbering/sync-with-pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            docxBase64: fs.readFileSync(docxPath).toString('base64'),
            fileName: path.basename(docxPath),
            pdfBase64: pdfBytes.toString('base64'),
            options: {
              includeTables: Boolean(args.include_tables),
              minMatchScore: typeof args.min_match_score === 'number' ? args.min_match_score : 0.72,
            },
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.docxBase64) {
            const outPath = path.resolve(
              args.output_path || docxPath.replace(/\.docx$/i, '_synced.docx')
            );
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            fs.writeFileSync(outPath, Buffer.from(json.docxBase64, 'base64'));
            return {
              sourceDocx: docxPath,
              outputPath: outPath,
              referenceSource: json.extractionSource || 'remote_sync',
              stats: json.stats,
              sampleChanges: (json.changes || []).slice(0, 30),
              status: 'completed',
            };
          }
        }
      }
    } else {
      throw new Error(`Unsupported pdf_path extension: ${refExt}`);
    }
  }

  if (!referenceText.trim()) {
    throw new Error('Could not extract readable reference text from the source PDF.');
  }

  const docxBytes = fs.readFileSync(docxPath);
  const result = await sharedNumberingCore.syncDocxNumberingWithPdf(docxBytes, referenceText, {
    removeInventedOrphans: true,
    stripConflictingAutoLists: true,
    includeTables: Boolean(args.include_tables),
    minMatchScore:
      typeof args.min_match_score === 'number' && args.min_match_score >= 0.5 && args.min_match_score <= 0.95
        ? args.min_match_score
        : 0.72,
  });

  const outPath = path.resolve(
    args.output_path || docxPath.replace(/\.docx$/i, '_synced.docx')
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(result.buffer));

  return {
    sourceDocx: docxPath,
    outputPath: outPath,
    referenceSource,
    stats: result.stats,
    sampleChanges: result.changes.slice(0, 30),
    status: 'completed',
  };
}

/**
 * NEW v3.0.0 Tool: Strip all numbering, flatten native Word auto-lists faithfully, or unify styles.
 */
export async function handleRestyleOrStripDocx(args = {}) {
  await ensureDependencies();
  const { sharedNumberingCore } = await ensureSharedModules();

  const docxPath = args.docx_path;
  if (!docxPath || !fs.existsSync(docxPath)) {
    throw new Error(`DOCX file not found: ${docxPath || '(missing docx_path)'}`);
  }
  const targetStyle = args.target_style;
  if (!RESTYLE_TARGETS.includes(targetStyle)) {
    throw new Error(`Invalid target_style "${targetStyle}". Allowed: ${RESTYLE_TARGETS.join(', ')}`);
  }

  const docxBytes = fs.readFileSync(docxPath);
  const result =
    targetStyle === 'strip'
      ? await sharedNumberingCore.stripAllNumberingFromDocx(docxBytes, {
          includeTables: Boolean(args.include_tables),
        })
      : await sharedNumberingCore.restyleDocxNumbering(docxBytes, targetStyle, {
          includeTables: Boolean(args.include_tables),
          resetCounterOnHeadings: args.reset_counter_on_headings !== false,
        });

  const suffix = targetStyle === 'strip' ? 'stripped' : targetStyle;
  const outPath = path.resolve(
    args.output_path || docxPath.replace(/\.docx$/i, `_${suffix}.docx`)
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(result.buffer));

  return {
    sourceDocx: docxPath,
    outputPath: outPath,
    targetStyle,
    stats: result.stats,
    sampleChanges: result.changes.slice(0, 30),
    status: 'completed',
  };
}

/**
 * NEW v3.0.0 Tool: Manage persistent server-side background conversion jobs (/api/jobs).
 */
export async function handleManageServerJobs(args = {}) {
  const action = args.action;
  const allowedActions = ['list', 'status', 'submit', 'cancel', 'resume', 'download_docx'];
  if (!allowedActions.includes(action)) {
    throw new Error(`Invalid action "${action}". Allowed: ${allowedActions.join(', ')}`);
  }

  const headers = await getTeamAuthHeaders();

  if (action === 'list') {
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/jobs`, { headers });
    if (!res.ok) throw new Error(`GET /api/jobs failed (${res.status})`);
    return await res.json();
  }

  if (action === 'submit') {
    const filePath = args.file_path;
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error(`File not found for submit: ${filePath || '(missing file_path)'}`);
    }
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
    };
    const mimeType = mimeMap[ext];
    if (!mimeType) {
      throw new Error(`Background jobs accept PDF/PNG/JPG/WEBP (received ${ext})`);
    }
    const form = new FormData();
    const bytes = fs.readFileSync(filePath);
    form.append('file', new Blob([bytes], { type: mimeType }), path.basename(filePath));
    form.append('direction', args.direction || 'rtl');
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/jobs`, {
      method: 'POST',
      headers,
      body: form,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error || `POST /api/jobs failed (${res.status})`);
    }
    return json;
  }

  const jobId = String(args.job_id || '').trim();
  if (!SAFE_JOB_ID_RE.test(jobId)) {
    throw new Error('Invalid or missing job_id.');
  }

  if (action === 'status') {
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}`, { headers });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error || `GET /api/jobs/${jobId} failed (${res.status})`);
    return json;
  }

  if (action === 'cancel' || action === 'resume') {
    const res = await fetch(`${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error || `POST /api/jobs/${jobId}/${action} failed (${res.status})`);
    return json;
  }

  if (action === 'download_docx') {
    if (!args.output_path) {
      throw new Error('output_path is required for action="download_docx".');
    }
    const res = await fetch(
      `${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}/download-docx`,
      { headers }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Failed to download job DOCX (${res.status}): ${errText.slice(0, 140)}`);
    }
    const outPath = path.resolve(args.output_path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(await res.arrayBuffer()));
    return { jobId, docxPath: outPath, status: 'downloaded' };
  }

  throw new Error(`Unhandled action: ${action}`);
}

/**
 * NEW v3.1.0 Tool #13: Targeted Smart Correction (mirrors Website SmartCorrectionPanel /api/smart-correct)
 * with automatic offline deterministic refinement & numbering hygiene fallback.
 */
export async function handleSmartCorrectDocument(args = {}) {
  await ensureDependencies();
  const { sharedPipeline, sharedNumberingRules } = await ensureSharedModules();

  let sourceText = typeof args.markdown === 'string' ? args.markdown : '';
  let sourceTitle = 'smart_corrected_document';

  if (!sourceText.trim() && args.file_path) {
    const filePath = path.resolve(args.file_path);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const ext = path.extname(filePath).toLowerCase();
    sourceTitle = path.basename(filePath, ext);
    if (ext === '.docx') {
      sourceText = await extractMarkdownFromDocxBuffer(fs.readFileSync(filePath));
    } else if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
      sourceText = fs.readFileSync(filePath, 'utf-8');
    } else {
      throw new Error(`smart_correct_document supports .md, .txt, and .docx (received ${ext})`);
    }
  }

  if (!sourceText.trim()) {
    throw new Error('Either non-empty "markdown" or valid "file_path" is required.');
  }

  const mode =
    args.mode && SMART_CORRECTION_MODES.includes(args.mode) ? args.mode : 'numbering_and_format';
  const customInstruction =
    typeof args.custom_instruction === 'string' ? args.custom_instruction.trim() : '';
  const preserveQuran = args.preserve_quran_verses !== false;
  const preserveUnderlines = args.preserve_underlines !== false;

  let correctedText = '';
  let executionMode = 'local_deterministic_fallback';
  let summaryArabic = 'تمت المعالجة المحلية الحتمية للنص مع حفظ التسطير والآيات والترقيم.';
  let modelUsed = 'local-deterministic-engine';

  // Online attempt: POST /api/smart-correct when circuit breaker is closed
  if (!(serverCircuit.isDown && Date.now() < serverCircuit.downUntil)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const headers = await getTeamAuthHeaders();
      const res = await fetch(`${DEFAULT_SERVER_URL}/api/smart-correct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        signal: controller.signal,
        body: JSON.stringify({
          selectedText: sourceText,
          mode,
          customInstruction,
          options: {
            preserveQuranVerses: preserveQuran,
            preserveUnderlines,
          },
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && typeof json?.correctedText === 'string' && json.correctedText.trim()) {
        correctedText = json.correctedText;
        executionMode = 'remote_smart_correct';
        summaryArabic = json.summaryArabic || summaryArabic;
        modelUsed = json.modelUsed || 'server-model-pool';
      }
    } catch {
      // Fall through cleanly to offline deterministic engine
    } finally {
      clearTimeout(timer);
    }
  }

  // Offline deterministic fallback (preserves <u>...</u> & ﴿...﴾ and cleans anomalies)
  if (!correctedText) {
    const refined = sharedPipeline.runFullRefinementPipeline(sourceText);
    correctedText = refined.markdown;
    if (mode === 'numbering_and_format' || mode === 'numbering_only' || mode === 'exam_structure') {
      const bp = sharedNumberingRules.createPresetBlueprint('fix_anomalies_only');
      const numRes = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(correctedText, bp);
      correctedText = numRes.markdown;
    }
  }

  let outputPath = null;
  if (args.output_path) {
    outputPath = path.resolve(args.output_path);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (path.extname(outputPath).toLowerCase() === '.docx') {
      const typoOptions = extractTypographyOptions(args);
      await refineAndExportDocument({
        title: sourceTitle,
        rawMarkdown: correctedText,
        outputDir: path.dirname(outputPath),
        baseName: path.basename(outputPath, '.docx'),
        typoOptions,
        writeMarkdown: false,
        customDocxOutPath: outputPath,
      });
    } else {
      fs.writeFileSync(outputPath, correctedText, 'utf-8');
    }
  }

  return {
    status: 'completed',
    mode,
    executionMode,
    modelUsed,
    summaryArabic,
    outputPath,
    originalLength: sourceText.length,
    correctedLength: correctedText.length,
    underlinesPreservedCount: (correctedText.match(/<u>[\s\S]*?<\/u>/gi) || []).length,
    correctedMarkdown: correctedText,
  };
}

/**
 * NEW v3.1.0 Tool #14: Smart Compiler & Offline Semantic Search across local .md/.txt/.docx/.pdf sources.
 */
export async function handleSearchAndCompileSources(args = {}) {
  await ensureDependencies();
  const { sharedSemanticSearch } = await ensureSharedModules();

  const action = args.action;
  if (!COMPILER_ACTIONS.includes(action)) {
    throw new Error(`Invalid action "${action}". Allowed: ${COMPILER_ACTIONS.join(', ')}`);
  }
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) {
    throw new Error('A non-empty "query" is required.');
  }
  if (!Array.isArray(args.source_paths) || args.source_paths.length === 0) {
    throw new Error('At least one path in "source_paths" is required.');
  }

  // Load all local source files into normalized { id, title, markdown } objects
  const sources = [];
  for (let i = 0; i < args.source_paths.length; i++) {
    const rawPath = String(args.source_paths[i] || '').trim();
    if (!rawPath) continue;
    const resolved = path.resolve(rawPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Source file not found: ${resolved}`);
    }
    const ext = path.extname(resolved).toLowerCase();
    const title = path.basename(resolved, ext);
    let markdown = '';
    if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
      markdown = fs.readFileSync(resolved, 'utf-8');
    } else if (ext === '.docx') {
      markdown = await extractMarkdownFromDocxBuffer(fs.readFileSync(resolved));
    } else if (ext === '.pdf') {
      const localDigital = await extractDigitalPdfLocally(fs.readFileSync(resolved));
      if (localDigital.hasDigitalText) {
        markdown = localDigital.markdown;
      } else {
        const remoteDigital = await tryRemoteDirectPdfExtract(
          fs.readFileSync(resolved),
          path.basename(resolved)
        );
        markdown = remoteDigital?.markdown || '';
      }
    } else {
      throw new Error(`Unsupported source file extension (${ext}): ${resolved}`);
    }
    if (markdown.trim()) {
      sources.push({ id: `src_${i + 1}`, title, markdown, filePath: resolved });
    }
  }

  if (sources.length === 0) {
    throw new Error('No readable text could be extracted from the supplied source_paths.');
  }

  const kindFilter = ['all', 'question', 'topic_lesson'].includes(args.kind_filter)
    ? args.kind_filter
    : 'all';
  const topK =
    typeof args.top_k === 'number' && Number.isFinite(args.top_k)
      ? Math.max(1, Math.min(50, Math.round(args.top_k)))
      : 10;

  if (action === 'semantic_search') {
    // Try server hybrid vector embedding search when online; fall back 100% offline to semanticSearchCore.js
    if (!(serverCircuit.isDown && Date.now() < serverCircuit.downUntil)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const headers = await getTeamAuthHeaders();
        const res = await fetch(`${DEFAULT_SERVER_URL}/api/compiler/semantic-search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          signal: controller.signal,
          body: JSON.stringify({
            query,
            sources: sources.map(({ id, title, markdown }) => ({ id, title, markdown })),
            kindFilter,
            topK,
          }),
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json && Array.isArray(json.results)) {
          return {
            action: 'semantic_search',
            executionMode: 'remote_hybrid_vector',
            sourcesLoaded: sources.length,
            ...json,
          };
        }
      } catch {
        // Fall back cleanly to offline semanticSearchCore.js
      } finally {
        clearTimeout(timer);
      }
    }

    const passages = sharedSemanticSearch.buildSearchablePassages(
      sources.map(({ id, title, markdown }) => ({ id, title, markdown })),
      kindFilter
    );
    const results = sharedSemanticSearch.rankSemanticPassagesHybrid({
      query,
      passages,
      topK,
      mode: 'lexical-fallback',
    });
    return {
      action: 'semantic_search',
      executionMode: 'offline_lexical_core',
      mode: 'lexical-fallback',
      sourcesLoaded: sources.length,
      totalSearched: passages.length,
      cachedHits: 0,
      embeddedCount: 0,
      results,
    };
  }

  // Server-backed Smart Compiler actions: ask | plan | extract
  const endpointMap = {
    ask: '/api/compiler/ask',
    plan: '/api/compiler/plan',
    extract: '/api/compiler/extract',
  };
  const headers = await getTeamAuthHeaders();
  const payload =
    action === 'ask'
      ? {
          question: query,
          sources: sources.map(({ id, title, markdown }) => ({ id, title, markdown })),
        }
      : {
          prompt: query,
          instruction: query,
          sources: sources.map(({ id, title, markdown }) => ({ id, title, markdown })),
        };

  const res = await fetch(`${DEFAULT_SERVER_URL}${endpointMap[action]}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    throw new Error(json?.error || `Compiler endpoint ${endpointMap[action]} failed (${res.status})`);
  }

  let outputPath = null;
  const exportableMarkdown =
    typeof json.markdown === 'string'
      ? json.markdown
      : typeof json.answer === 'string'
      ? json.answer
      : typeof json.compiledMarkdown === 'string'
      ? json.compiledMarkdown
      : '';

  if (args.output_path && exportableMarkdown.trim()) {
    outputPath = path.resolve(args.output_path);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (path.extname(outputPath).toLowerCase() === '.docx') {
      const typoOptions = extractTypographyOptions(args);
      await refineAndExportDocument({
        title: query.slice(0, 80) || 'compiled_output',
        rawMarkdown: exportableMarkdown,
        outputDir: path.dirname(outputPath),
        baseName: path.basename(outputPath, '.docx'),
        typoOptions,
        writeMarkdown: false,
        customDocxOutPath: outputPath,
      });
    } else {
      fs.writeFileSync(outputPath, exportableMarkdown, 'utf-8');
    }
  }

  return {
    action,
    executionMode: 'remote_compiler',
    sourcesLoaded: sources.length,
    outputPath,
    ...json,
  };
}

/**
 * Diagnostics tool reporting server reachability, local Gemini key, pdf-parse, numbering engine, semantic search, and typography profiles.
 */
export async function handleCheckPipelineHealth(probeServer = true) {
  await ensureDependencies();
  const {
    sharedTypography,
    sharedPrompt,
    sharedNumberingCore,
    sharedNumberingRules,
    sharedSemanticSearch,
  } = await ensureSharedModules();
  const serverStatus = await checkServerConnectivity(probeServer);

  return {
    mcpServer: SERVER_NAME,
    version: SERVER_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    unifiedPromptVersion: sharedPrompt.UNIFIED_TRANSCRIPTION_VERSION || '2.0.0',
    totalTools: TOOLS.length,
    serverUrl: DEFAULT_SERVER_URL,
    remoteServerReachable: serverStatus.ok,
    remoteServerStatus: serverStatus.ok ? 'online' : `offline_fallback_active (${serverStatus.reason})`,
    offlineCapabilities: {
      directGeminiOcrReady: Boolean(GEMINI_API_KEY && GoogleGenAIClass),
      localDigitalPdfExtractorReady: Boolean(PDFParseClass),
      localDocxUpgradeAndAuditReady: Boolean(docxLib && JSZip),
      sharedQaPipelineLoaded: Boolean(sharedPipeline),
      numberingEngineReady: Boolean(sharedNumberingCore && sharedNumberingRules),
      smartCorrectionReady: true,
      semanticSearchReady: Boolean(sharedSemanticSearch),
      underlinePreservationReady: true,
    },
    availableNumberingPresets: NUMBERING_PRESETS,
    availableSmartCorrectionModes: SMART_CORRECTION_MODES,
    availableTypographyProfiles: Object.values(sharedTypography.TYPOGRAPHY_PROFILES).map((p) => ({
      id: p.id,
      arabicFont: p.arabicFont,
      arabicBodyPt: p.arabicBodyPt,
      englishFont: p.englishFont,
      englishBodyPt: p.englishBodyPt,
      labelArabic: p.labelArabic,
    })),
  };
}

/**
 * Batch folder conversion with scheduled ZIP bundles and resume state.
 */
export async function handleBatchConvert(inputDir, customOutputDir, bundleSize = 15, options = {}) {
  await ensureDependencies();
  const scan = await handleScanDirectory(inputDir, true);
  const supported = scan.files.filter((f) =>
    ['.pdf', '.docx', '.md', '.markdown', '.txt', '.png', '.jpg', '.jpeg', '.webp'].includes(f.ext)
  );

  const outputDir = customOutputDir || path.join(inputDir, 'converted_output');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const resumeFilePath = path.join(outputDir, 'batch_resume.json');
  let resumeState = { completed: [], failed: [], bundleIndex: 1 };
  if (fs.existsSync(resumeFilePath)) {
    try {
      resumeState = JSON.parse(fs.readFileSync(resumeFilePath, 'utf-8'));
      if (!Array.isArray(resumeState.completed)) resumeState.completed = [];
      if (!Array.isArray(resumeState.failed)) resumeState.failed = [];
      if (!resumeState.bundleIndex) resumeState.bundleIndex = 1;
    } catch {
      resumeState = { completed: [], failed: [], bundleIndex: 1 };
    }
  }

  const completedSet = new Set(resumeState.completed);
  const remaining = supported.filter((f) => !completedSet.has(f.path));

  logInfo(
    `Total books: ${supported.length}, Already converted: ${completedSet.size}, Remaining: ${remaining.length}`
  );

  let currentBatchFiles = [];
  let totalProcessed = completedSet.size;

  for (let i = 0; i < remaining.length; i++) {
    const file = remaining[i];
    logInfo(`[${i + 1}/${remaining.length}] Converting: ${file.name}`);

    try {
      const res = await handleConvertBook(file.path, outputDir, options);
      completedSet.add(file.path);
      resumeState.completed = Array.from(completedSet);
      fs.writeFileSync(resumeFilePath, JSON.stringify(resumeState, null, 2));

      currentBatchFiles.push(res);
      totalProcessed++;

      if (currentBatchFiles.length >= bundleSize || i === remaining.length - 1) {
        const batchNum = resumeState.bundleIndex++;
        const zip = new JSZip();
        const zipName = `حزمة_الكتب_المضغوطة_${batchNum}_عدد_${currentBatchFiles.length}_كتاب.zip`;
        const zipPath = path.join(outputDir, zipName);

        const summaryLines = [
          '====================================================',
          `حزمة الكتب المحولة المجدولة رقم: ${batchNum}`,
          `تاريخ الإنشاء: ${new Date().toLocaleString('ar-EG')}`,
          `عدد الكتب في هذه الحزمة: ${currentBatchFiles.length}`,
          `نسق الخطوط: ${options.font_profile || 'bilingual_publication'}`,
          `نظام الترقيم: ${options.numbering_preset || 'exact_source'}`,
          '====================================================\n',
        ];

        for (const item of currentBatchFiles) {
          if (fs.existsSync(item.docxPath)) {
            zip.file(path.basename(item.docxPath), fs.readFileSync(item.docxPath));
          }
          if (item.markdownPath && fs.existsSync(item.markdownPath)) {
            zip.file(`نصوص_markdown/${path.basename(item.markdownPath)}`, fs.readFileSync(item.markdownPath));
          }
          summaryLines.push(
            `• ${item.bookName} (${item.totalPages} صفحة | جودة QA: ${item.qaScore}% | المحرك: ${item.extractionMethod})`
          );
        }

        zip.file('فهرس_الحزمة_والإحصائيات.txt', summaryLines.join('\n'));
        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        fs.writeFileSync(zipPath, zipBuffer);
        logInfo(`-> Created scheduled bundle ZIP: ${zipName}`);

        currentBatchFiles = [];
        fs.writeFileSync(resumeFilePath, JSON.stringify(resumeState, null, 2));
      }
    } catch (err) {
      logInfo(`Error converting ${file.name}: ${err.message}`);
      resumeState.failed.push({
        file: file.path,
        error: err.message,
        timestamp: new Date().toISOString(),
      });
      fs.writeFileSync(resumeFilePath, JSON.stringify(resumeState, null, 2));
    }
  }

  return {
    totalBooks: supported.length,
    completedBooks: totalProcessed,
    failedBooks: resumeState.failed.length,
    outputDirectory: outputDir,
    serverFallbackMode: serverCircuit.isDown ? 'offline_pipeline_active' : 'remote_server_connected',
    message: `Batch conversion finished successfully. All documents packaged in ${outputDir}.`,
  };
}

const TOOLS_REQUIRING_DEPS = new Set([
  'convert_book_to_word',
  'batch_convert_folder',
  'audit_and_repair_document',
  'export_markdown_to_docx',
  'check_pipeline_health',
  'scan_document_numbering',
  'apply_numbering_blueprint',
  'sync_docx_numbering_with_pdf',
  'restyle_or_strip_docx_numbering',
  'smart_correct_document',
  'search_and_compile_sources',
]);

/**
 * Handle incoming JSON-RPC line.
 */
export async function processLine(line) {
  if (!line || !line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    sendResponse(null, null, { code: -32700, message: 'Parse error' });
    return;
  }

  const { id, method, params } = msg;

  if (method === 'initialize') {
    sendResponse(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    });
    return;
  }

  if (method === 'notifications/initialized') return;

  if (method === 'ping') {
    sendResponse(id, {});
    return;
  }

  if (method === 'tools/list') {
    sendResponse(id, { tools: TOOLS });
    return;
  }

  if (method === 'tools/call') {
    const { name, arguments: args = {} } = params || {};
    try {
      if (TOOLS_REQUIRING_DEPS.has(name)) {
        const ok = await ensureDependencies();
        if (!ok) {
          sendResponse(id, {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: false,
                    error:
                      'Required packages (pdf-lib, docx, jszip, pdf-parse, @google/genai) are not installed.',
                    code: 'DEPENDENCY_MISSING',
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          });
          return;
        }
      }

      let resultData;
      if (name === 'scan_books_directory') {
        resultData = await handleScanDirectory(args.directory_path, args.recursive);
      } else if (name === 'convert_book_to_word') {
        resultData = await handleConvertBook(args.file_path, args.output_dir, args);
      } else if (name === 'batch_convert_folder') {
        resultData = await handleBatchConvert(
          args.input_dir,
          args.output_dir,
          args.bundle_size || 15,
          args
        );
      } else if (name === 'get_batch_status') {
        const resumePath = path.join(args.output_dir, 'batch_resume.json');
        resultData = fs.existsSync(resumePath)
          ? JSON.parse(fs.readFileSync(resumePath, 'utf-8'))
          : { status: 'no_batch_in_progress', message: 'No active batch state found in output directory' };
      } else if (name === 'audit_and_repair_document') {
        resultData = await handleAuditAndRepair(args.file_path, args.output_dir, args);
      } else if (name === 'export_markdown_to_docx') {
        resultData = await handleExportMarkdownToDocx(args);
      } else if (name === 'check_pipeline_health') {
        resultData = await handleCheckPipelineHealth(args.probe_server !== false);
      } else if (name === 'scan_document_numbering') {
        resultData = await handleScanDocumentNumbering(args);
      } else if (name === 'apply_numbering_blueprint') {
        resultData = await handleApplyNumberingBlueprint(args);
      } else if (name === 'sync_docx_numbering_with_pdf') {
        resultData = await handleSyncDocxWithPdf(args);
      } else if (name === 'restyle_or_strip_docx_numbering') {
        resultData = await handleRestyleOrStripDocx(args);
      } else if (name === 'manage_server_jobs') {
        resultData = await handleManageServerJobs(args);
      } else if (name === 'smart_correct_document') {
        resultData = await handleSmartCorrectDocument(args);
      } else if (name === 'search_and_compile_sources') {
        resultData = await handleSearchAndCompileSources(args);
      } else {
        sendResponse(id, null, { code: -32601, message: `Tool not found: ${name}` });
        return;
      }

      sendResponse(id, {
        content: [{ type: 'text', text: JSON.stringify(resultData, null, 2) }],
      });
    } catch (toolErr) {
      sendResponse(id, {
        content: [{ type: 'text', text: `Error executing ${name}: ${toolErr.message}` }],
        isError: true,
      });
    }
    return;
  }

  if (id !== undefined) {
    sendResponse(id, null, { code: -32601, message: `Method not found: ${method}` });
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: null,
    terminal: false,
  });

  // Serialize line handling so sequential JSON-RPC calls preserve deterministic ordering
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    queue = queue
      .then(() => processLine(line))
      .catch((err) => {
        logInfo('Unexpected handler error:', err);
      });
  });

  logInfo(`${SERVER_NAME} v${SERVER_VERSION} started (14 Tools · Full Website Parity + Smart Numbering + Offline Semantic Search Ready).`);
  ensureDependencies().catch(() => {});
}
