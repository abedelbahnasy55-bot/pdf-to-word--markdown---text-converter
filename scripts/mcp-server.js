#!/usr/bin/env node
/**
 * Model Context Protocol (MCP) Server v3.3.0 for Arabic & Bilingual PDF/Book Conversion,
 * Vector SVG & Cropped Diagram Extraction, Smart DOCX Numbering Studio, Targeted Smart Correction,
 * Offline Semantic Search & Compiler, and Calibrated Word (.docx) Typesetting.
 *
 * v3.3.0 Engineering & Reliability Upgrades:
 * - Zero code duplication with CLI Batch Runner via unified `lib/converter.js` & `lib/docx-builder.js`.
 * - Non-blocking `batch_convert_folder` returning an immediate `job_id` (with live progress via
 *   `get_batch_status` + optional MCP `notifications/progress`, plus `background: false` sync option).
 * - Per-chunk atomic checkpoints (`<outputDir>/.checkpoints/`) + adaptive chunk-size halving (`6->3->1`).
 * - Subfolder hierarchy preservation (`علمي/` & `أدبي/` never overwrite identically named books).
 * - Quality-gated local digital PDF extraction rejecting PUA/reversed Arabic layers cleanly.
 * - AbortController timeouts on every HTTP call + permanent (4xx) vs transient (429/5xx) retry separation.
 * - Full Post-OCR cleaning gate (PUA, BIDI isolates, NFKC, stacked diacritics, inverted MCQ parens,
 *   flipped 2x2 MCQ grid reordering, strict Markdown table detection, blank-page prevention).
 * - Atomic JSON writes (`saveJsonAtomic`) + serialized `rl.on('line')` JSON-RPC dispatch.
 *
 * Implements MCP JSON-RPC 2.0 over standard I/O (stdio).
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  CLI_SUITE_VERSION,
  DESIGNER_STYLE_KIT_IDS,
  NUMBERING_PRESETS,
  RESTYLE_TARGETS,
  SMART_CORRECTION_MODES,
  COMPILER_ACTIONS,
  ensureDependencies as ensureSharedDeps,
  ensureSharedModules,
  getLoadedDeps,
  extractTypographyOptions,
  extractMarkdownFromDocxBuffer as extractMarkdownFromDocxBufferShared,
  refineAndExportDocument as refineAndExportDocumentShared,
} from './lib/docx-builder.js';
import {
  DEFAULT_CONVERTER_SERVER_URL,
  fetchWithTimeout,
  detectAuthRedirectResponse,
  loadLocalEnvConfig,
  saveJsonAtomic,
  readJsonSafe,
  resolvePreservedOutputPaths,
  scanSupportedBooks,
  createConverterClient,
} from './lib/converter.js';

const SERVER_NAME = 'pdf-to-word-mcp-server';
const SERVER_VERSION = CLI_SUITE_VERSION;
const PROTOCOL_VERSION = '2024-11-05';

const RESOLVED_ENV = loadLocalEnvConfig();
const DEFAULT_SERVER_URL = RESOLVED_ENV.serverUrl || DEFAULT_CONVERTER_SERVER_URL;
const GEMINI_API_KEY = RESOLVED_ENV.geminiApiKey;
const TEAM_ACCESS_CODE = RESOLVED_ENV.teamAccessCode;
const CLIENT_ID = process.env.MCP_CLIENT_ID || 'mcp-cli-agent';
const SAFE_JOB_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

function logInfo(...args) {
  process.stderr.write(`[MCP Server] ${args.join(' ')}\n`);
}

function sendResponse(id, result, error = null) {
  const payload = { jsonrpc: '2.0', id };
  if (error) payload.error = error;
  else payload.result = result;
  process.stdout.write(JSON.stringify(payload) + '\n');
}

function sendProgressNotification(progressToken, progress, total, message) {
  if (progressToken === undefined || progressToken === null) return;
  const payload = {
    jsonrpc: '2.0',
    method: 'notifications/progress',
    params: {
      progressToken,
      progress,
      ...(typeof total === 'number' ? { total } : {}),
      ...(message ? { message } : {}),
    },
  };
  process.stdout.write(JSON.stringify(payload) + '\n');
}

const converter = createConverterClient({
  serverUrl: DEFAULT_SERVER_URL,
  geminiApiKey: GEMINI_API_KEY,
  teamAccessCode: TEAM_ACCESS_CODE,
  clientId: CLIENT_ID,
  deviceLabel: `MCP Server v${SERVER_VERSION} (${process.platform})`,
  log: (msg) => logInfo(msg),
});

export async function ensureDependencies() {
  return ensureSharedDeps({ autoInstall: true, log: logInfo });
}

export async function extractMarkdownFromDocxBuffer(docxBuffer) {
  return extractMarkdownFromDocxBufferShared(docxBuffer);
}

// Serialized per-directory write lock preventing concurrent batch_resume.json races
const resumeWriteQueues = new Map();
function enqueueResumeStateWrite(resumeFilePath, mutatorFn) {
  const key = path.resolve(resumeFilePath);
  const prev = resumeWriteQueues.get(key) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => {
      const current = readJsonSafe(resumeFilePath, {
        completed: [],
        failed: [],
        bundleIndex: 1,
        version: SERVER_VERSION,
      });
      if (!Array.isArray(current.completed)) current.completed = [];
      if (!Array.isArray(current.failed)) current.failed = [];
      if (!current.bundleIndex) current.bundleIndex = 1;
      const updated = mutatorFn(current) || current;
      updated.updatedAt = new Date().toISOString();
      saveJsonAtomic(resumeFilePath, updated);
      return updated;
    });
  resumeWriteQueues.set(key, next);
  return next;
}

// In-memory registry of active & recent background batch jobs
const activeBatchJobs = new Map();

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

// Tool definitions for MCP v3.3.0 (14 tools: Full Website <-> MCP 1:1 Parity)
const TOOLS = [
  {
    name: 'scan_books_directory',
    description:
      'Scans a local directory for PDF, Word (.docx), Markdown (.md/.txt), and scanned image files, calculating file counts, relative paths, and sizes.',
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
      'PREFERRED PRIMARY TOOL for converting any PDF (digital or scanned/image), image, Markdown, or DOCX book into publication-grade Arabic/bilingual Word (.docx) and cleaned Markdown (.md). NEVER fall back to shell pdftotext manually. Automatically handles quality-gated digital-first extraction, Flash-first Gemini Vision OCR, adaptive chunk-size halving (6->3->1), per-chunk resumable checkpoints, vector SVG/cropped diagrams, Uthmani Quran, <u> underlines, and smart numbering. If a folder path is passed instead of a file, automatically delegates to batch_convert_folder.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Path to the input book (.pdf, .png, .jpg, .docx, .md, .txt) or folder on the local system',
        },
        output_dir: {
          type: 'string',
          description: 'Optional folder where converted .docx and .md files should be saved (defaults automatically to the source folder)',
        },
        extraction_mode: {
          type: 'string',
          enum: ['auto', 'server_first', 'local_ocr', 'digital_only'],
          description: 'Extraction routing strategy (default: auto with quality-gated digital-first + server circuit breaker + offline fallback)',
        },
        diagram_mode: {
          type: 'string',
          enum: ['auto', 'svg', 'crop', 'off'],
          description: 'Scientific/geometric diagram conversion mode: auto (SVG + crop), svg, crop, or off. Default: auto',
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
      'Launches autonomous low-memory batch conversion on an entire folder (or single file) of PDFs, DOCX, images, and Markdown, preserving nested subfolder hierarchies, adaptive chunk halving, per-chunk checkpoints, Post-OCR quality gates, diagram extraction, smart numbering, atomic resume state, and scheduled ZIP bundles. Runs non-blocking in background by default (returning jobId immediately so OpenCode/MCP never times out) — automatically poll get_batch_status({ job_id }) every 5 seconds until status is "completed", or set background=false to await completion directly.',
    inputSchema: {
      type: 'object',
      properties: {
        input_dir: {
          type: 'string',
          description: 'Folder containing the source books (supports nested subfolders; also accepts a single file path)',
        },
        output_dir: {
          type: 'string',
          description: 'Optional folder where output files (mirroring subfolder structure) and scheduled ZIP bundles will be saved (defaults to <input_dir>/converted_output)',
        },
        bundle_size: {
          type: 'number',
          description: 'Number of books per scheduled ZIP archive bundle (default: 15)',
        },
        background: {
          type: 'boolean',
          description: 'Run non-blocking in background and return jobId immediately (default: true; set false to await synchronous completion)',
        },
        extraction_mode: {
          type: 'string',
          enum: ['auto', 'server_first', 'local_ocr', 'digital_only'],
          description: 'Extraction routing strategy (default: auto)',
        },
        diagram_mode: {
          type: 'string',
          enum: ['auto', 'svg', 'crop', 'off'],
          description: 'Diagram conversion mode (default: auto)',
        },
        ...TYPOGRAPHY_ARG_SCHEMA,
      },
      required: ['input_dir'],
    },
  },
  {
    name: 'get_batch_status',
    description:
      'Checks live progress of a background batch job (by job_id) and/or persisted resume state and active per-chunk checkpoints in an output directory.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: {
          type: 'string',
          description: 'Optional background batch job_id returned by batch_convert_folder',
        },
        output_dir: {
          type: 'string',
          description: 'Optional output folder where books are being converted',
        },
      },
    },
  },
  {
    name: 'audit_and_repair_document',
    description:
      'Runs complete offline Arabic/bilingual linguistic normalization, Post-OCR PUA/BIDI/MCQ repair, underline preservation, structural QA gates, and optional smart numbering repair on any Markdown, Text, or Word (.docx) file, exporting a repaired .docx and full QA + numbering health report.',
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
      'Converts raw Markdown text or a local .md file directly into a calibrated bilingual Word (.docx) document completely offline with strict Arabic/English script isolation, underline runs, MCQ normalization, safe table detection, and optional numbering preset.',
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
      'Diagnoses live converter server reachability, offline Gemini OCR readiness, quality-gated digital PDF extractor readiness, adaptive chunking/checkpointing status, Smart Numbering Engine status, unified prompt version, and available Word typography profiles.',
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
      'Deep diagnostic numbering scanner for .docx, .pdf, or .md/.txt files (100% offline-capable). Detects health score (0-100), full level inventory, all 8 numbering anomalies, and recommended blueprint.',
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
        diagram_mode: {
          type: 'string',
          enum: ['auto', 'svg', 'crop', 'off'],
          description: 'Optional diagram extraction mode when submitting a job (default: auto)',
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
  {
    name: 'inspect_docx_styles',
    description:
      'Analyzes any Word (.docx) file completely offline and classifies every paragraph into 16 semantic Word/InDesign Paragraph Style roles (PS_BookTitle, PS_UnitHeading, PS_QuranVerse, PS_ArabicPoetry, PS_QuestionStem, PS_McqOption, PS_AnswerKey, PS_NoteCallout, etc.) plus 5 Character Style roles (including CS_GrammarUnderline for <w:u>).',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the local .docx file to analyze for semantic styles',
        },
        include_blocks: {
          type: 'boolean',
          description: 'Whether to include per-paragraph classification blocks in the response (default: true, capped at 250 blocks)',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'inspect_template_styles',
    description:
      'Inspects a designer Word template (.docx or .dotx) completely offline, extracting all named Paragraph & Character Styles from word/styles.xml and returning an auto-suggested semantic role mapping for InDesign/Word style injection.',
    inputSchema: {
      type: 'object',
      properties: {
        template_path: {
          type: 'string',
          description: 'Path to the designer .docx or .dotx template file',
        },
      },
      required: ['template_path'],
    },
  },
  {
    name: 'apply_docx_styles',
    description:
      'Applies real named OOXML Paragraph & Character Styles (word/styles.xml, <w:pStyle>, <w:rStyle>, <w:bidi/>) to a .docx file completely offline for Microsoft Word and Adobe InDesign Place -> Style Mapping. Supports built-in designer kits, uploaded .docx/.dotx templates, stripping direct overrides, preserving grammar underlines <w:u>, and optional Designer Delivery ZIP export (styled .docx + InDesign_Style_Map.txt + style_manifest.json + pre_publish_qa_report.json).',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the input .docx file',
        },
        output_path: {
          type: 'string',
          description: 'Optional destination path for the styled .docx file (defaults to <name>_styled.docx next to input)',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
          description: 'Built-in designer style kit (default: editorial_book)',
        },
        target_app: {
          type: 'string',
          enum: ['both', 'word', 'indesign'],
          description: 'Target designer environment (default: both)',
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
          description: 'Page dimensions to apply (default: A4)',
        },
        clean_direct_formatting: {
          type: 'boolean',
          description: 'Strip conflicting direct font/size/color overrides so InDesign & Word inherit styles cleanly (default: true)',
        },
        template_path: {
          type: 'string',
          description: 'Optional path to a custom designer .docx or .dotx template whose styles will be merged and mapped',
        },
        template_role_map: {
          type: 'object',
          description: 'Optional mapping from semantic role (e.g. PS_BodyText) to template styleId',
        },
        role_overrides: {
          type: 'object',
          description: 'Optional typography overrides per semantic role (arabicFont, sizePt, colorHex, bold, spaceBeforePt, spaceAfterPt, lineSpacingMultiple)',
        },
        paragraph_role_overrides: {
          type: 'object',
          description: 'Optional per-paragraph semantic role overrides keyed by paragraph index',
        },
        create_delivery_zip: {
          type: 'boolean',
          description: 'When true, also writes a Designer Delivery ZIP containing styled .docx, matching Adobe InDesign .idml package, InDesign_Style_Map.txt, style_manifest.json, and pre_publish_qa_report.json',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'export_indesign_idml',
    description:
      'Exports any .docx document directly to a standards-compliant Adobe InDesign IDML (.idml) package completely offline, strictly matching the configured Paragraph Styles and Character Styles (built-in designer kit, role overrides, or custom .docx/.dotx template), with Arabic RTL World-Ready Composer, Quranic Uthmani script ﴿...﴾, <w:u> grammar underlines, and native InDesign tables.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the input .docx file',
        },
        output_path: {
          type: 'string',
          description: 'Optional destination path for the .idml file (defaults to <name>_InDesign.idml next to input)',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
          description: 'Built-in designer style kit (default: editorial_book)',
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
          description: 'Page dimensions to apply in InDesign Preferences & Spreads (default: A4)',
        },
        clean_direct_formatting: {
          type: 'boolean',
          description: 'Strip conflicting direct font/size/color overrides before exporting IDML (default: true)',
        },
        template_path: {
          type: 'string',
          description: 'Optional path to a custom designer .docx or .dotx template whose Paragraph & Character Styles will be matched in the IDML package',
        },
        template_role_map: {
          type: 'object',
          description: 'Optional mapping from semantic paragraph role to template styleId',
        },
        template_char_role_map: {
          type: 'object',
          description: 'Optional mapping from semantic character role to template styleId',
        },
        role_overrides: {
          type: 'object',
          description: 'Optional typography overrides per semantic role (styleName, fontArabic, sizePt, colorHex, bold, alignment, spaceBeforePt, spaceAfterPt, lineSpacingMultiple)',
        },
        paragraph_role_overrides: {
          type: 'object',
          description: 'Optional per-paragraph semantic role overrides keyed by paragraph index',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'audit_pre_publish',
    description:
      'Runs the 8-check deterministic Pre-Publish QA Gate on any .docx file completely offline: checks named styles coverage, RTL/BiDi consistency, Quranic Uthmani script brackets, grammar underline preservation, double-numbering anomalies, native auto-lists, page geometry, and InDesign Style Mapping readiness.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the .docx file to audit before publishing or InDesign placement',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'autofix_docx_pre_publish',
    description:
      'Runs the 1-Click deterministic Pre-Publish Auto-Fix pipeline offline on any .docx file: repairs double numbering, injects named Word/InDesign styles, strips conflicting direct formatting, enforces RTL/BiDi, preserves Quranic script and grammar underlines, re-audits, and returns the exact Before/After diff and readiness delta.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to the source .docx file to auto-fix',
        },
        output_path: {
          type: 'string',
          description: 'Optional output path for the fixed .docx (defaults to <name>_autofixed.docx)',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
          description: 'Optional style kit ID (defaults to editorial_book)',
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
          description: 'Target page size (A4 or B5)',
        },
        fix_numbering: {
          type: 'boolean',
          description: 'Whether to run numbering hygiene pass (defaults to auto-detect)',
        },
      },
      required: ['docx_path'],
    },
  },
  {
    name: 'inspect_indesign_idml',
    description:
      'Inspects an Adobe InDesign IDML (.idml) package offline (or builds and inspects one from a .docx source): verifies mimetype, XML structure, World-Ready Composer RTL settings, page geometry (mm/pt), Paragraph & Character Style counts, Color Swatches, Fonts, Quranic verses, grammar underlines, and tables.',
    inputSchema: {
      type: 'object',
      properties: {
        idml_path: {
          type: 'string',
          description: 'Path to an existing .idml package to inspect',
        },
        docx_path: {
          type: 'string',
          description: 'Optional path to a .docx file to compile to IDML and inspect',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
        },
      },
    },
  },
  {
    name: 'batch_export_styled_word_and_idml',
    description:
      'Batch-exports up to 20 Word (.docx) chapters offline using the same Designer Style Kit, page format (A4/B5), and optional template into a single structured delivery ZIP containing word/*_styled.docx, indesign_idml/*_InDesign.idml, reports/*_qa_report.json, InDesign_Style_Map.txt, and batch_summary.json.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of .docx file paths to style and export together (max 20)',
        },
        output_zip_path: {
          type: 'string',
          description: 'Optional path for the output batch delivery ZIP archive',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
        },
        template_path: {
          type: 'string',
          description: 'Optional .docx or .dotx designer template path',
        },
      },
      required: ['docx_paths'],
    },
  },
  {
    name: 'run_book_factory',
    description:
      'One-Click Book Factory pipeline (offline): runs numbering hygiene & auto-fix, Designer Style Kit injection, pre-publish before/after audit, InDesign IDML export + XML verification, RTL Print Proof HTML generation, and packs everything with QA reports into a single delivery ZIP.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of .docx chapter file paths (max 20)',
        },
        output_zip_path: {
          type: 'string',
          description: 'Optional output path for the Book Factory delivery ZIP archive',
        },
        book_title: {
          type: 'string',
          description: 'Book title shown in running headers and QA report',
        },
        author_line: {
          type: 'string',
          description: 'Optional author or publisher line for running headers',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
        },
        fix_numbering: {
          type: 'boolean',
          description: 'Whether to auto-repair double numbering conflicts (default: true)',
        },
        include_print_proof: {
          type: 'boolean',
          description: 'Whether to include RTL paginated print proof HTML files (default: true)',
        },
        show_margin_guides: {
          type: 'boolean',
        },
        show_crop_marks: {
          type: 'boolean',
        },
      },
      required: ['docx_paths'],
    },
  },
  {
    name: 'generate_print_proof',
    description:
      'Generates a calibrated standalone RTL Print Proof HTML file (saveable directly as PDF) with mirrored A4/B5 margins, running headers/footers, Arabic-Indic page numbers, optional margin guides, and crop marks.',
    inputSchema: {
      type: 'object',
      properties: {
        docx_path: {
          type: 'string',
          description: 'Path to source .docx file',
        },
        output_html_path: {
          type: 'string',
          description: 'Optional output path for the print proof .html file',
        },
        book_title: {
          type: 'string',
        },
        author_line: {
          type: 'string',
        },
        kit_id: {
          type: 'string',
          enum: DESIGNER_STYLE_KIT_IDS,
        },
        page_format: {
          type: 'string',
          enum: ['A4', 'B5'],
        },
        show_margin_guides: {
          type: 'boolean',
        },
        show_crop_marks: {
          type: 'boolean',
        },
      },
      required: ['docx_path'],
    },
  },
];

async function refineAndExportDocument(opts) {
  return refineAndExportDocumentShared({
    ...opts,
    deepVerifyFn: opts.deepVerify ? converter.runOptionalDeepContextualVerify : null,
    author: `PDF to Word MCP Converter v${SERVER_VERSION}`,
  });
}

export async function handleScanDirectory(dirPath, recursive = true) {
  return scanSupportedBooks(dirPath, recursive);
}

/**
 * Converts a single book/file (.pdf, image, .docx, .md, .txt) into publication-grade .docx and .md.
 */
export async function handleConvertBook(filePath, customOutputDir, options = {}, onProgress = null) {
  await ensureDependencies();
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`File does not exist: ${filePath}`);
  }
  if (fs.statSync(filePath).isDirectory()) {
    return handleBatchConvert(filePath, customOutputDir, options.bundle_size || 15, options);
  }

  const outputDir = customOutputDir || path.dirname(filePath);
  fs.mkdirSync(outputDir, { recursive: true });

  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();
  const baseName = fileName.replace(/\.[^/.]+$/, '');
  const typoOptions = extractTypographyOptions(options);
  const extractionMode = options.extraction_mode || 'auto';
  const { sharedDiagramCore } = await ensureSharedModules();
  const diagramMode = sharedDiagramCore.normalizeDiagramMode(options.diagram_mode);
  const deepVerify = Boolean(options.deep_verify);
  const checkpointRoot = options._checkpointRoot || outputDir;

  logInfo(
    `Processing: ${fileName} (mode=${extractionMode}, diagrams=${diagramMode}, profile=${typoOptions.fontProfile}, numbering=${typoOptions.numberingPreset})`
  );

  let rawMarkdown = '';
  let totalPages = 1;
  let extractionMethod = 'local';
  let resumedChunks = 0;
  let adaptiveSplits = 0;

  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    rawMarkdown = fs.readFileSync(filePath, 'utf-8');
    extractionMethod = 'local_text_retypeset';
    totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
  } else if (ext === '.docx') {
    rawMarkdown = await extractMarkdownFromDocxBuffer(fs.readFileSync(filePath));
    extractionMethod = 'local_docx_upgrade';
    totalPages = Math.max(1, (rawMarkdown.match(/---PAGE_BREAK---/g) || []).length + 1);
  } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    const imgBytes = fs.readFileSync(filePath);
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const res = await converter.convertChunkResilient(
      imgBytes.toString('base64'),
      null,
      fileName,
      mime,
      extractionMode,
      diagramMode
    );
    rawMarkdown = res.markdown;
    extractionMethod = res.method;
  } else if (ext === '.pdf') {
    const pdfRes = await converter.convertPdfWithAdaptiveChunkingAndCheckpoints({
      filePath,
      fileName,
      outputDir: checkpointRoot,
      extractionMode,
      diagramMode,
      resumeCheckpoints: true,
      onProgress,
    });
    rawMarkdown = pdfRes.markdown;
    totalPages = pdfRes.totalPages;
    extractionMethod = pdfRes.extractionMethod;
    resumedChunks = pdfRes.resumedChunks || 0;
    adaptiveSplits = pdfRes.adaptiveSplits || 0;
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
    diagramMode,
    diagramsCount: exported.diagramsCount,
    resumedChunks,
    adaptiveSplits,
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

export async function handleAuditAndRepair(filePath, customOutputDir, options = {}) {
  await ensureDependencies();
  const { sharedNumberingRules } = await ensureSharedModules();
  if (!fs.existsSync(filePath)) {
    throw new Error(`File does not exist: ${filePath}`);
  }
  const outputDir = customOutputDir || path.dirname(filePath);
  fs.mkdirSync(outputDir, { recursive: true });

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

export async function handleScanDocumentNumbering(args = {}) {
  await ensureDependencies();
  const { sharedNumberingRules } = await ensureSharedModules();

  if (typeof args.markdown === 'string' && args.markdown.trim()) {
    const report = sharedNumberingRules.scanMarkdownOrPdfText(args.markdown);
    return { sourceType: 'markdown', ...report };
  }

  const filePath = args.file_path;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath || '(missing file_path or markdown)'}`);
  }

  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.docx') {
    const report = await sharedNumberingRules.scanDocxBinary(fs.readFileSync(filePath));
    return { sourceType: 'docx', filePath, ...report };
  }
  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const report = sharedNumberingRules.scanMarkdownOrPdfText(fs.readFileSync(filePath, 'utf-8'));
    return { sourceType: 'markdown', filePath, ...report };
  }
  if (ext === '.pdf') {
    const buf = fs.readFileSync(filePath);
    let text = '';
    let extractionSource = 'local_digital_pdf';
    const localDigital = await converter.extractDigitalPdfLocally(buf);
    if (localDigital.hasDigitalText) {
      text = localDigital.markdown;
    } else {
      const remoteDigital = await converter.tryRemoteDirectPdfExtract(buf, path.basename(filePath));
      if (remoteDigital?.markdown) {
        text = remoteDigital.markdown;
        extractionSource = 'remote_digital_pdf';
      }
    }
    if (!text.trim()) {
      throw new Error(
        'تعذر استخراج نص رقمي صالح من ملف PDF (ملف مصور أو طبقة نص معطوبة). استخدم convert_book_to_word أولاً ثم افحص الناتج.'
      );
    }
    const report = sharedNumberingRules.scanMarkdownOrPdfText(text);
    return { sourceType: 'pdf', extractionSource, filePath, ...report };
  }

  throw new Error(`Unsupported file extension for scan_document_numbering: ${ext}`);
}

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
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  if (ext === '.docx') {
    const result = await sharedNumberingRules.applyCustomNumberingBlueprintToDocx(
      fs.readFileSync(filePath),
      blueprint
    );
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
    const result = sharedNumberingRules.applyCustomNumberingBlueprintToMarkdown(
      fs.readFileSync(filePath, 'utf-8'),
      blueprint
    );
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
      const localDigital = await converter.extractDigitalPdfLocally(pdfBytes);
      if (localDigital.hasDigitalText) {
        referenceText = localDigital.markdown;
        referenceSource = 'local_digital_pdf';
      } else {
        const remoteDigital = await converter.tryRemoteDirectPdfExtract(pdfBytes, path.basename(pdfPath));
        if (remoteDigital?.markdown) {
          referenceText = remoteDigital.markdown;
          referenceSource = 'remote_digital_pdf';
        }
      }
      if (
        !referenceText.trim() &&
        !(converter.serverCircuit.isDown && Date.now() < converter.serverCircuit.downUntil)
      ) {
        const headers = await converter.getTeamAuthHeaders();
        const res = await fetchWithTimeout(
          `${DEFAULT_SERVER_URL}/api/docx/numbering/sync-with-pdf`,
          {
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
          },
          120_000
        );
        if (res.ok) {
          const json = await res.json().catch(() => null);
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

  const outPath = path.resolve(args.output_path || docxPath.replace(/\.docx$/i, '_synced.docx'));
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
  const outPath = path.resolve(args.output_path || docxPath.replace(/\.docx$/i, `_${suffix}.docx`));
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

export async function handleManageServerJobs(args = {}) {
  const action = args.action;
  const allowedActions = ['list', 'status', 'submit', 'cancel', 'resume', 'download_docx'];
  if (!allowedActions.includes(action)) {
    throw new Error(`Invalid action "${action}". Allowed: ${allowedActions.join(', ')}`);
  }

  const headers = await converter.getTeamAuthHeaders();

  if (action === 'list') {
    const res = await fetchWithTimeout(`${DEFAULT_SERVER_URL}/api/jobs`, { headers }, 30_000);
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
    const { sharedDiagramCore } = await ensureSharedModules();
    const form = new FormData();
    const bytes = fs.readFileSync(filePath);
    form.append('file', new Blob([bytes], { type: mimeType }), path.basename(filePath));
    form.append('direction', args.direction || 'rtl');
    form.append('diagramMode', sharedDiagramCore.normalizeDiagramMode(args.diagram_mode));
    const res = await fetchWithTimeout(
      `${DEFAULT_SERVER_URL}/api/jobs`,
      { method: 'POST', headers, body: form },
      120_000
    );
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
    const res = await fetchWithTimeout(
      `${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}`,
      { headers },
      30_000
    );
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error || `GET /api/jobs/${jobId} failed (${res.status})`);
    return json;
  }

  if (action === 'cancel' || action === 'resume') {
    const res = await fetchWithTimeout(
      `${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}/${action}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers } },
      30_000
    );
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error || `POST /api/jobs/${jobId}/${action} failed (${res.status})`);
    return json;
  }

  if (action === 'download_docx') {
    if (!args.output_path) {
      throw new Error('output_path is required for action="download_docx".');
    }
    const res = await fetchWithTimeout(
      `${DEFAULT_SERVER_URL}/api/jobs/${encodeURIComponent(jobId)}/download-docx`,
      { headers },
      120_000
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

  if (!(converter.serverCircuit.isDown && Date.now() < converter.serverCircuit.downUntil)) {
    try {
      const headers = await converter.getTeamAuthHeaders();
      const res = await fetchWithTimeout(
        `${DEFAULT_SERVER_URL}/api/smart-correct`,
        {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            selectedText: sourceText,
            mode,
            customInstruction,
            options: {
              preserveQuranVerses: preserveQuran,
              preserveUnderlines,
            },
          }),
        },
        90_000
      );
      if (!detectAuthRedirectResponse(res).isAuthRedirect) {
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success && typeof json?.correctedText === 'string' && json.correctedText.trim()) {
          correctedText = json.correctedText;
          executionMode = 'remote_smart_correct';
          summaryArabic = json.summaryArabic || summaryArabic;
          modelUsed = json.modelUsed || 'server-model-pool';
        }
      }
    } catch {
      // Fall through cleanly to offline deterministic engine
    }
  }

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
      const pdfBytes = fs.readFileSync(resolved);
      const localDigital = await converter.extractDigitalPdfLocally(pdfBytes);
      if (localDigital.hasDigitalText) {
        markdown = localDigital.markdown;
      } else {
        const remoteDigital = await converter.tryRemoteDirectPdfExtract(pdfBytes, path.basename(resolved));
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
    if (!(converter.serverCircuit.isDown && Date.now() < converter.serverCircuit.downUntil)) {
      try {
        const headers = await converter.getTeamAuthHeaders();
        const res = await fetchWithTimeout(
          `${DEFAULT_SERVER_URL}/api/compiler/semantic-search`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              query,
              sources: sources.map(({ id, title, markdown }) => ({ id, title, markdown })),
              kindFilter,
              topK,
            }),
          },
          30_000
        );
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

  const endpointMap = {
    ask: '/api/compiler/ask',
    plan: '/api/compiler/plan',
    extract: '/api/compiler/extract',
  };
  const headers = await converter.getTeamAuthHeaders();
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

  const res = await fetchWithTimeout(
    `${DEFAULT_SERVER_URL}${endpointMap[action]}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(payload),
    },
    120_000
  );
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

export async function handleInspectDocxStyles(args = {}) {
  await ensureDependencies();
  const { sharedStylingCore } = await ensureSharedModules();
  if (!args.docx_path || !fs.existsSync(args.docx_path)) {
    throw new Error(`DOCX file not found: ${args.docx_path}`);
  }
  const buf = new Uint8Array(fs.readFileSync(args.docx_path));
  const report = await sharedStylingCore.analyzeDocxForStyling(buf);
  const includeBlocks = args.include_blocks !== false;
  return {
    sourceFile: args.docx_path,
    totalParagraphs: report.totalParagraphs,
    nonEmptyParagraphs: report.nonEmptyParagraphs,
    totalWords: report.totalWords,
    existingNamedStyleCount: report.existingNamedStyleCount,
    existingStyleIds: report.existingStyleIds,
    roleCounts: report.roleCounts,
    underlineRunsCount: report.underlineRunsCount,
    quranParagraphsCount: report.quranParagraphsCount,
    poetryParagraphsCount: report.poetryParagraphsCount,
    questionParagraphsCount: report.questionParagraphsCount,
    tableParagraphsCount: report.tableParagraphsCount,
    bilingualRatioPercent: report.bilingualRatioPercent,
    headingOutline: report.headingOutline,
    blocks: includeBlocks ? report.blocks.slice(0, 250) : undefined,
    blocksTruncated: includeBlocks && report.blocks.length > 250,
  };
}

export async function handleInspectTemplateStyles(args = {}) {
  await ensureDependencies();
  const { sharedStylingCore } = await ensureSharedModules();
  if (!args.template_path || !fs.existsSync(args.template_path)) {
    throw new Error(`Template file not found: ${args.template_path}`);
  }
  const buf = new Uint8Array(fs.readFileSync(args.template_path));
  const inspection = await sharedStylingCore.inspectTemplateDocxStyles(buf);
  return {
    templateFile: args.template_path,
    ...inspection,
  };
}

export async function handleApplyDocxStyles(args = {}) {
  await ensureDependencies();
  const { JSZip } = getLoadedDeps();
  const { sharedStylingCore, sharedIndesignIdmlCore } = await ensureSharedModules();
  if (!args.docx_path || !fs.existsSync(args.docx_path)) {
    throw new Error(`DOCX file not found: ${args.docx_path}`);
  }

  const inputBuf = new Uint8Array(fs.readFileSync(args.docx_path));
  let templateBuffer;
  let templateRoleMap = args.template_role_map;
  if (args.template_path) {
    if (!fs.existsSync(args.template_path)) {
      throw new Error(`Template file not found: ${args.template_path}`);
    }
    templateBuffer = new Uint8Array(fs.readFileSync(args.template_path));
    if (!templateRoleMap) {
      const inspected = await sharedStylingCore.inspectTemplateDocxStyles(templateBuffer);
      templateRoleMap = inspected.suggestedRoleMap;
    }
  }

  const stylingOpts = {
    kitId: args.kit_id || 'editorial_book',
    targetApp: args.target_app || 'both',
    pageFormat: args.page_format || 'A4',
    cleanDirectFormatting: args.clean_direct_formatting !== false,
    roleOverrides: args.role_overrides,
    paragraphRoleOverrides: args.paragraph_role_overrides,
    templateBuffer,
    templateRoleMap,
    templateCharRoleMap: args.template_char_role_map,
  };

  const result = await sharedStylingCore.applyDesignerStylesToDocx(inputBuf, stylingOpts);

  const baseName = path.basename(args.docx_path, path.extname(args.docx_path));
  const outputPath = args.output_path
    ? path.resolve(args.output_path)
    : path.join(path.dirname(args.docx_path), `${baseName}_styled.docx`);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, Buffer.from(result.buffer));

  const auditReport = await sharedStylingCore.auditDocxPrePublish(result.buffer);

  let deliveryZipPath = null;
  let idmlStats = null;
  if (args.create_delivery_zip) {
    const builtIdml = await sharedIndesignIdmlCore.buildIdmlFromStyledDocx(result.buffer, {
      ...stylingOpts,
      documentName: baseName,
    });
    idmlStats = builtIdml.idmlStats;

    const zip = new JSZip();
    const styledFilename = path.basename(outputPath);
    zip.file(styledFilename, result.buffer);
    zip.file(`${baseName}_InDesign.idml`, builtIdml.idmlBuffer);
    zip.file('InDesign_Style_Map.txt', result.mappingGuideText);
    zip.file('style_manifest.json', JSON.stringify(result.manifest, null, 2));
    zip.file('pre_publish_qa_report.json', JSON.stringify(auditReport, null, 2));
    const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    deliveryZipPath = path.join(path.dirname(outputPath), `${baseName}_designer_delivery.zip`);
    fs.writeFileSync(deliveryZipPath, zipBuf);
  }

  return {
    sourceFile: args.docx_path,
    outputPath,
    deliveryZipPath,
    ...(idmlStats ? { idmlStats } : {}),
    stats: result.stats,
    manifest: result.manifest,
    mappingGuideText: result.mappingGuideText,
    prePublishAudit: {
      readinessStatus: auditReport.readinessStatus,
      readinessPercent: auditReport.readinessPercent,
      passedCount: auditReport.passedCount,
      warningCount: auditReport.warningCount,
      failedCount: auditReport.failedCount,
    },
    status: 'completed',
  };
}

export async function handleExportInDesignIdml(args = {}) {
  await ensureDependencies();
  const { sharedStylingCore, sharedIndesignIdmlCore } = await ensureSharedModules();
  if (!args.docx_path || !fs.existsSync(args.docx_path)) {
    throw new Error(`DOCX file not found: ${args.docx_path}`);
  }

  const inputBuf = new Uint8Array(fs.readFileSync(args.docx_path));
  let templateBuffer;
  let templateRoleMap = args.template_role_map;
  let templateCharRoleMap = args.template_char_role_map;
  if (args.template_path) {
    if (!fs.existsSync(args.template_path)) {
      throw new Error(`Template file not found: ${args.template_path}`);
    }
    templateBuffer = new Uint8Array(fs.readFileSync(args.template_path));
    if (!templateRoleMap || !templateCharRoleMap) {
      const inspected = await sharedStylingCore.inspectTemplateDocxStyles(templateBuffer);
      if (!templateRoleMap) templateRoleMap = inspected.suggestedRoleMap;
      if (!templateCharRoleMap) templateCharRoleMap = inspected.suggestedCharRoleMap;
    }
  }

  const baseName = path.basename(args.docx_path, path.extname(args.docx_path));
  const exported = await sharedIndesignIdmlCore.exportDocxToInDesignIdml(inputBuf, {
    kitId: args.kit_id || 'editorial_book',
    targetApp: 'indesign',
    pageFormat: args.page_format || 'A4',
    cleanDirectFormatting: args.clean_direct_formatting !== false,
    roleOverrides: args.role_overrides,
    paragraphRoleOverrides: args.paragraph_role_overrides,
    templateBuffer,
    templateRoleMap,
    templateCharRoleMap,
    documentName: baseName,
  });

  const outputPath = args.output_path
    ? path.resolve(args.output_path)
    : path.join(path.dirname(args.docx_path), `${baseName}_InDesign.idml`);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, Buffer.from(exported.idmlBuffer));

  const auditReport = await sharedStylingCore.auditDocxPrePublish(exported.styledDocxBuffer);

  return {
    sourceFile: args.docx_path,
    outputPath,
    stats: exported.stats,
    idmlStats: exported.idmlStats,
    manifest: exported.manifest,
    prePublishAudit: {
      readinessStatus: auditReport.readinessStatus,
      readinessPercent: auditReport.readinessPercent,
      passedCount: auditReport.passedCount,
      warningCount: auditReport.warningCount,
      failedCount: auditReport.failedCount,
    },
    status: 'completed',
  };
}

export async function handleAuditPrePublish(args = {}) {
  await ensureDependencies();
  const { sharedStylingCore } = await ensureSharedModules();
  if (!args.docx_path || !fs.existsSync(args.docx_path)) {
    throw new Error(`DOCX file not found: ${args.docx_path}`);
  }
  const buf = new Uint8Array(fs.readFileSync(args.docx_path));
  const report = await sharedStylingCore.auditDocxPrePublish(buf);
  return {
    sourceFile: args.docx_path,
    ...report,
  };
}

export async function handleAutoFixDocxPrePublish(args = {}) {
  await ensureDependencies();
  const { sharedWorkbenchCore } = await ensureSharedModules();
  if (!args.docx_path || !fs.existsSync(args.docx_path)) {
    throw new Error(`DOCX file not found: ${args.docx_path}`);
  }
  const sourceBuf = new Uint8Array(fs.readFileSync(args.docx_path));
  const result = await sharedWorkbenchCore.autoFixDocxPrePublish(sourceBuf, {
    kitId: args.kit_id,
    pageFormat: args.page_format,
    fixNumbering: typeof args.fix_numbering === 'boolean' ? args.fix_numbering : undefined,
    cleanDirectFormatting: true,
  });
  const baseName = path.basename(args.docx_path, path.extname(args.docx_path));
  const outPath = args.output_path
    ? path.resolve(args.output_path)
    : path.join(path.dirname(args.docx_path), `${baseName}_autofixed.docx`);
  fs.writeFileSync(outPath, result.fixedDocxBuffer);
  return {
    sourceFile: args.docx_path,
    outputFile: outPath,
    beforeReadinessPercent: result.beforeAudit.readinessPercent,
    afterReadinessPercent: result.afterAudit.readinessPercent,
    readinessDelta: result.readinessDelta,
    actionsTaken: result.actionsTaken,
    diffSummary: {
      totalCompared: result.diff.totalCompared,
      changedCount: result.diff.changedCount,
      textChangedCount: result.diff.textChangedCount,
      styleChangedCount: result.diff.styleChangedCount,
    },
    afterAudit: result.afterAudit,
  };
}

export async function handleInspectInDesignIdml(args = {}) {
  await ensureDependencies();
  const { sharedWorkbenchCore } = await ensureSharedModules();
  if (args.idml_path) {
    if (!fs.existsSync(args.idml_path)) {
      throw new Error(`IDML file not found: ${args.idml_path}`);
    }
    const idmlBuf = new Uint8Array(fs.readFileSync(args.idml_path));
    const inspection = await sharedWorkbenchCore.inspectIdmlPackage(idmlBuf);
    return { sourceFile: args.idml_path, inspection };
  }
  if (args.docx_path) {
    if (!fs.existsSync(args.docx_path)) {
      throw new Error(`DOCX file not found: ${args.docx_path}`);
    }
    const docxBuf = new Uint8Array(fs.readFileSync(args.docx_path));
    const baseName = path.basename(args.docx_path, path.extname(args.docx_path));
    const built = await sharedWorkbenchCore.buildAndInspectIdmlFromDocx(docxBuf, {
      kitId: args.kit_id,
      pageFormat: args.page_format,
      targetApp: 'indesign',
      cleanDirectFormatting: true,
      documentName: baseName,
    });
    return {
      sourceFile: args.docx_path,
      idmlStats: built.idmlStats,
      inspection: built.inspection,
    };
  }
  throw new Error('Provide either idml_path or docx_path to inspect an IDML package.');
}

export async function handleBatchExportStyledWordAndIdml(args = {}) {
  await ensureDependencies();
  const { sharedWorkbenchCore } = await ensureSharedModules();
  if (!Array.isArray(args.docx_paths) || args.docx_paths.length === 0) {
    throw new Error('docx_paths must be a non-empty array of .docx file paths.');
  }
  const files = args.docx_paths.map((p) => {
    if (!p || !fs.existsSync(p)) {
      throw new Error(`DOCX file not found: ${p}`);
    }
    return {
      fileName: path.basename(p),
      docxBuffer: new Uint8Array(fs.readFileSync(p)),
    };
  });
  let templateBuffer;
  if (args.template_path) {
    if (!fs.existsSync(args.template_path)) {
      throw new Error(`Template file not found: ${args.template_path}`);
    }
    templateBuffer = new Uint8Array(fs.readFileSync(args.template_path));
  }
  const batch = await sharedWorkbenchCore.batchExportStyledWordAndIdml(files, {
    kitId: args.kit_id,
    pageFormat: args.page_format,
    targetApp: 'both',
    cleanDirectFormatting: true,
    templateBuffer,
  });
  const firstDir = path.dirname(path.resolve(args.docx_paths[0]));
  const outZip = args.output_zip_path
    ? path.resolve(args.output_zip_path)
    : path.join(firstDir, `styled_word_idml_batch_${Date.now()}.zip`);
  fs.writeFileSync(outZip, batch.zipBuffer);
  return {
    outputZipPath: outZip,
    fileCount: batch.fileCount,
    totalParagraphs: batch.totalParagraphs,
    avgReadinessPercent: batch.avgReadinessPercent,
    kitId: batch.kitId,
    pageFormat: batch.pageFormat,
    chapters: batch.chapters,
  };
}

export async function handleRunBookFactory(args = {}) {
  const rawPaths = Array.isArray(args.docx_paths) ? args.docx_paths : [];
  if (rawPaths.length === 0) {
    throw new Error('docx_paths array with at least one .docx path is required.');
  }
  const files = rawPaths.map((p) => {
    const resolved = path.resolve(String(p));
    if (!fs.existsSync(resolved)) {
      throw new Error(`Input DOCX file not found: ${resolved}`);
    }
    return {
      fileName: path.basename(resolved),
      docxBuffer: new Uint8Array(fs.readFileSync(resolved)),
    };
  });
  const { sharedBookFactoryCore } = await ensureSharedModules();
  const result = await sharedBookFactoryCore.runBookFactoryPipeline(files, {
    bookTitle: typeof args.book_title === 'string' ? args.book_title : undefined,
    authorLine: typeof args.author_line === 'string' ? args.author_line : undefined,
    kitId: typeof args.kit_id === 'string' ? args.kit_id : undefined,
    pageFormat: args.page_format === 'A4' || args.page_format === 'B5' ? args.page_format : undefined,
    fixNumbering: typeof args.fix_numbering === 'boolean' ? args.fix_numbering : undefined,
    includePrintProof:
      typeof args.include_print_proof === 'boolean' ? args.include_print_proof : true,
    showMarginGuides:
      typeof args.show_margin_guides === 'boolean' ? args.show_margin_guides : true,
    showCropMarks: typeof args.show_crop_marks === 'boolean' ? args.show_crop_marks : true,
  });
  const firstDir = path.dirname(path.resolve(String(rawPaths[0])));
  const outZip = args.output_zip_path
    ? path.resolve(args.output_zip_path)
    : path.join(firstDir, `book_factory_${Date.now()}.zip`);
  fs.writeFileSync(outZip, result.zipBuffer);
  return {
    outputZipPath: outZip,
    bookTitle: result.bookTitle,
    kitId: result.kitId,
    pageFormat: result.pageFormat,
    chaptersCount: result.chaptersCount,
    totalParagraphs: result.totalParagraphs,
    totalProofPages: result.totalProofPages,
    avgBeforeReadinessPercent: result.avgBeforeReadinessPercent,
    avgAfterReadinessPercent: result.avgAfterReadinessPercent,
    avgReadinessDelta: result.avgReadinessDelta,
    chapters: result.chapters,
  };
}

export async function handleGeneratePrintProof(args = {}) {
  const docxPath = path.resolve(String(args.docx_path || ''));
  if (!docxPath || !fs.existsSync(docxPath)) {
    throw new Error(`Input DOCX file not found: ${docxPath}`);
  }
  const { sharedStylingCore, sharedPrintProofCore } = await ensureSharedModules();
  const analysis = await sharedStylingCore.analyzeDocxForStyling(
    new Uint8Array(fs.readFileSync(docxPath))
  );
  const proof = sharedPrintProofCore.generatePrintProofHtml(analysis, {
    bookTitle:
      typeof args.book_title === 'string'
        ? args.book_title
        : path.basename(docxPath, path.extname(docxPath)),
    authorLine: typeof args.author_line === 'string' ? args.author_line : undefined,
    kitId: typeof args.kit_id === 'string' ? args.kit_id : undefined,
    pageFormat: args.page_format === 'A4' || args.page_format === 'B5' ? args.page_format : 'B5',
    showMarginGuides: Boolean(args.show_margin_guides),
    showCropMarks: Boolean(args.show_crop_marks),
  });
  const outHtml = args.output_html_path
    ? path.resolve(args.output_html_path)
    : path.join(
        path.dirname(docxPath),
        `${path.basename(docxPath, path.extname(docxPath))}_proof.html`
      );
  fs.writeFileSync(outHtml, proof.html, 'utf8');
  return {
    outputHtmlPath: outHtml,
    pageCount: proof.pageCount,
    spreadCount: proof.spreadCount,
    pageFormat: proof.pageFormat,
  };
}

export async function handleCheckPipelineHealth(probeServer = true) {
  await ensureDependencies();
  const { docxLib, JSZip, PDFParseClass, GoogleGenAIClass, sharpLib } = getLoadedDeps();
  const {
    sharedPipeline,
    sharedDiagramCore,
    sharedTypography,
    sharedPrompt,
    sharedNumberingCore,
    sharedNumberingRules,
    sharedSemanticSearch,
    sharedStylingCore,
    sharedIndesignIdmlCore,
  } = await ensureSharedModules();
  const serverStatus = await converter.checkServerConnectivity(probeServer);
  const directOcrReady = Boolean(converter.geminiApiKeyConfigured && GoogleGenAIClass);
  const remediationHint =
    !serverStatus.ok && !directOcrReady
      ? {
          issue: serverStatus.authRedirect
            ? 'CONVERTER_SERVER_URL returned HTTP 302/HTML login redirect instead of JSON, and GEMINI_API_KEY is missing.'
            : 'Remote converter server is unreachable and GEMINI_API_KEY is missing for scanned-PDF OCR.',
          openCodeFix:
            'In ~/.config/opencode/opencode.json under "books-word-converter", add: "environment": { "GEMINI_API_KEY": "{env:GEMINI_API_KEY}" }',
          claudeOrCursorFix:
            'In your MCP config under "books-word-converter", add: "env": { "GEMINI_API_KEY": "YOUR_KEY" }',
          dotEnvFix:
            'Or create a .env file right next to mcp-server.js containing: GEMINI_API_KEY=YOUR_KEY',
          alternativeServerFix:
            'Or set CONVERTER_SERVER_URL to a directly reachable JSON API server (e.g. http://localhost:3000).',
        }
      : null;

  return {
    mcpServer: SERVER_NAME,
    version: SERVER_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    unifiedPromptVersion: sharedPrompt.UNIFIED_TRANSCRIPTION_VERSION || '3.0.0',
    totalTools: TOOLS.length,
    serverUrl: DEFAULT_SERVER_URL,
    remoteServerReachable: serverStatus.ok,
    remoteServerAuthRedirect: Boolean(serverStatus.authRedirect),
    remoteServerStatus: serverStatus.ok
      ? 'online'
      : serverStatus.authRedirect
      ? `auth_redirect_html_wall (${serverStatus.reason})`
      : `offline_fallback_active (${serverStatus.reason})`,
    geminiApiKeyConfigured: converter.geminiApiKeyConfigured,
    geminiApiKeySource: converter.geminiApiKeySource,
    loadedEnvFiles: converter.loadedEnvFiles,
    ...(remediationHint ? { remediationHint } : {}),
    offlineCapabilities: {
      directGeminiOcrReady: directOcrReady,
      localDigitalPdfExtractorReady: Boolean(PDFParseClass),
      arabicTextLayerQualityGateReady: typeof sharedPipeline?.assessExtractedTextQualityCore === 'function',
      postOcrCleaningGateReady: typeof sharedPipeline?.runPostOcrCleaningGateCore === 'function',
      adaptiveChunkHalvingAndCheckpointsReady: true,
      nonBlockingBatchJobsReady: true,
      subfolderPreservationReady: true,
      localDocxUpgradeAndAuditReady: Boolean(docxLib && JSZip),
      sharedQaPipelineLoaded: Boolean(sharedPipeline),
      diagramEngineReady: Boolean(sharedDiagramCore),
      svgRasterizerReady: Boolean(sharpLib),
      numberingEngineReady: Boolean(sharedNumberingCore && sharedNumberingRules),
      stylingEngineReady: Boolean(sharedStylingCore),
      idmlExportReady: typeof sharedIndesignIdmlCore?.exportDocxToInDesignIdml === 'function',
      prePublishAuditReady: typeof sharedStylingCore?.auditDocxPrePublish === 'function',
      smartCorrectionReady: true,
      semanticSearchReady: Boolean(sharedSemanticSearch),
      underlinePreservationReady: true,
    },
    availableDiagramModes: sharedDiagramCore.DIAGRAM_MODES,
    availableNumberingPresets: NUMBERING_PRESETS,
    availableSmartCorrectionModes: SMART_CORRECTION_MODES,
    availableDesignerStyleKits: Object.keys(sharedStylingCore?.DESIGNER_STYLE_KITS || {}),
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
 * Executes a folder batch job with preserved subfolder paths, per-chunk checkpoints,
 * adaptive chunk halving, atomic resume persistence, and optional MCP progress notifications.
 */
async function executeBatchJobWorker(jobState, supported, remaining, options = {}, progressToken = null) {
  const { JSZip } = getLoadedDeps();
  const { inputDir, outputDir, bundleSize, resumeFilePath } = jobState;
  const completedSet = new Set(jobState.completedPaths);
  let currentBatchFiles = [];

  try {
    for (let i = 0; i < remaining.length; i++) {
      const file = remaining[i];
      const paths = resolvePreservedOutputPaths(inputDir, file.path, outputDir);
      const displayRel = paths.relativeDir ? `${paths.relativeDir}/${file.name}` : file.name;
      jobState.currentBook = displayRel;
      jobState.currentBookProgress = { completedPages: 0, totalPages: 0 };
      jobState.updatedAt = new Date().toISOString();

      logInfo(`[${jobState.jobId}] [${i + 1}/${remaining.length}] Converting: ${displayRel}`);
      sendProgressNotification(
        progressToken,
        jobState.completedBooks,
        jobState.totalBooks,
        `Converting ${displayRel}`
      );

      try {
        fs.mkdirSync(paths.targetDir, { recursive: true });
        const res = await handleConvertBook(
          file.path,
          paths.targetDir,
          { ...options, _checkpointRoot: outputDir },
          (chunkProgress) => {
            jobState.currentBookProgress = chunkProgress;
            jobState.updatedAt = new Date().toISOString();
          }
        );

        completedSet.add(file.path);
        jobState.completedPaths = Array.from(completedSet);
        jobState.completedBooks = completedSet.size;
        jobState.updatedAt = new Date().toISOString();

        await enqueueResumeStateWrite(resumeFilePath, (st) => {
          st.completed = Array.from(completedSet);
          st.lastJobId = jobState.jobId;
          st.status = 'running';
          return st;
        });

        currentBatchFiles.push({
          ...res,
          displayRel,
          zipDocxArcPath: paths.zipDocxArcPath,
          zipMdArcPath: paths.zipMdArcPath,
        });

        if (currentBatchFiles.length >= bundleSize || i === remaining.length - 1) {
          let batchNum = 1;
          await enqueueResumeStateWrite(resumeFilePath, (st) => {
            batchNum = st.bundleIndex || 1;
            st.bundleIndex = batchNum + 1;
            return st;
          });

          const zip = new JSZip();
          const zipName = `حزمة_الكتب_المضغوطة_${batchNum}_عدد_${currentBatchFiles.length}_كتاب.zip`;
          const zipPath = path.join(outputDir, zipName);

          const summaryLines = [
            '====================================================',
            `حزمة الكتب المحولة المجدولة رقم: ${batchNum}`,
            `الإصدار: MCP Server v${SERVER_VERSION}`,
            `تاريخ الإنشاء: ${new Date().toLocaleString('ar-EG')}`,
            `عدد الكتب في هذه الحزمة: ${currentBatchFiles.length}`,
            `نسق الخطوط: ${options.font_profile || 'bilingual_publication'}`,
            `نظام الترقيم: ${options.numbering_preset || 'exact_source'}`,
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
              `• ${item.displayRel} (${item.totalPages} صفحة | جودة QA: ${item.qaScore}% | المحرك: ${item.extractionMethod})`
            );
          }

          zip.file('فهرس_الحزمة_والإحصائيات.txt', summaryLines.join('\n'));
          const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
          fs.writeFileSync(zipPath, zipBuffer);
          jobState.bundlesCreated.push(zipName);
          logInfo(`[${jobState.jobId}] Created scheduled bundle ZIP: ${zipName}`);
          currentBatchFiles = [];
        }
      } catch (err) {
        logInfo(`[${jobState.jobId}] Error converting ${displayRel}: ${err.message}`);
        const failEntry = {
          file: file.path,
          relativePath: displayRel,
          error: err.message,
          timestamp: new Date().toISOString(),
        };
        jobState.failedItems.push(failEntry);
        jobState.failedBooks = jobState.failedItems.length;
        jobState.updatedAt = new Date().toISOString();

        await enqueueResumeStateWrite(resumeFilePath, (st) => {
          st.failed.push(failEntry);
          return st;
        });
      }
    }

    jobState.currentBook = null;
    jobState.currentBookProgress = null;
    jobState.status = 'completed';
    jobState.completedAt = new Date().toISOString();
    jobState.updatedAt = jobState.completedAt;

    await enqueueResumeStateWrite(resumeFilePath, (st) => {
      st.status = 'completed';
      st.lastJobId = jobState.jobId;
      return st;
    });

    sendProgressNotification(
      progressToken,
      jobState.totalBooks,
      jobState.totalBooks,
      `Batch conversion finished (${jobState.completedBooks}/${jobState.totalBooks})`
    );
  } catch (fatalErr) {
    jobState.status = 'failed';
    jobState.error = fatalErr?.message || String(fatalErr);
    jobState.updatedAt = new Date().toISOString();
    await enqueueResumeStateWrite(resumeFilePath, (st) => {
      st.status = 'failed';
      st.error = jobState.error;
      return st;
    }).catch(() => {});
  }

  return {
    jobId: jobState.jobId,
    status: jobState.status,
    totalBooks: supported.length,
    completedBooks: jobState.completedBooks,
    failedBooks: jobState.failedBooks,
    bundlesCreated: jobState.bundlesCreated,
    outputDirectory: outputDir,
    preserveSubfolders: true,
    serverFallbackMode: converter.serverCircuit.isDown ? 'offline_pipeline_active' : 'remote_server_connected',
    message: `Batch conversion finished successfully. All documents packaged in ${outputDir}.`,
  };
}

/**
 * Batch folder conversion:
 * - Non-blocking by default (`background !== false`): returns `jobId` immediately so MCP stdio clients
 *   never hit tool-call timeouts; poll progress via `get_batch_status`.
 * - Set `background: false` (or `wait: true`) to await full completion synchronously.
 */
export async function handleBatchConvert(
  inputDir,
  customOutputDir,
  bundleSize = 15,
  options = {},
  progressToken = null
) {
  await ensureDependencies();
  if (!inputDir || !fs.existsSync(inputDir)) {
    throw new Error(`Directory or file does not exist: ${inputDir}`);
  }
  if (fs.statSync(inputDir).isFile()) {
    return handleConvertBook(inputDir, customOutputDir, options);
  }

  const scan = await handleScanDirectory(inputDir, true);
  const supported = scan.files;

  const outputDir = path.resolve(customOutputDir || path.join(inputDir, 'converted_output'));
  fs.mkdirSync(outputDir, { recursive: true });

  const resumeFilePath = path.join(outputDir, 'batch_resume.json');
  const resumeState = readJsonSafe(resumeFilePath, {
    completed: [],
    failed: [],
    bundleIndex: 1,
    version: SERVER_VERSION,
  });
  if (!Array.isArray(resumeState.completed)) resumeState.completed = [];
  if (!Array.isArray(resumeState.failed)) resumeState.failed = [];
  if (!resumeState.bundleIndex) resumeState.bundleIndex = 1;

  const completedSet = new Set(resumeState.completed);
  const remaining = supported.filter((f) => !completedSet.has(f.path));

  const jobId = `batch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const jobState = {
    jobId,
    status: remaining.length === 0 ? 'completed' : 'running',
    inputDir: path.resolve(inputDir),
    outputDir,
    bundleSize: Math.max(1, Number(bundleSize) || 15),
    resumeFilePath,
    totalBooks: supported.length,
    alreadyCompleted: completedSet.size,
    remainingBooks: remaining.length,
    completedBooks: completedSet.size,
    completedPaths: Array.from(completedSet),
    failedBooks: resumeState.failed.length,
    failedItems: [...resumeState.failed],
    bundlesCreated: [],
    currentBook: null,
    currentBookProgress: null,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: remaining.length === 0 ? new Date().toISOString() : null,
    error: null,
  };
  activeBatchJobs.set(jobId, jobState);

  logInfo(
    `[${jobId}] Total books: ${supported.length}, Already converted: ${completedSet.size}, Remaining: ${remaining.length}`
  );

  const runInBackground = options.background !== false && options.wait !== true;

  if (remaining.length === 0) {
    await enqueueResumeStateWrite(resumeFilePath, (st) => {
      st.status = 'completed';
      st.lastJobId = jobId;
      return st;
    });
    return {
      jobId,
      status: 'completed',
      totalBooks: supported.length,
      completedBooks: completedSet.size,
      failedBooks: resumeState.failed.length,
      outputDirectory: outputDir,
      preserveSubfolders: true,
      message: 'All books in this directory were already converted.',
    };
  }

  const workerPromise = executeBatchJobWorker(jobState, supported, remaining, options, progressToken);
  jobState._promise = workerPromise;

  if (!runInBackground) {
    return await workerPromise;
  }

  // Non-blocking return for MCP clients (avoids stdio timeout on multi-hour batches)
  return {
    jobId,
    status: 'running',
    background: true,
    totalBooks: supported.length,
    alreadyCompleted: completedSet.size,
    remainingBooks: remaining.length,
    outputDirectory: outputDir,
    preserveSubfolders: true,
    pollIntervalSeconds: 5,
    agentNextStep: `Poll get_batch_status({ "job_id": "${jobId}" }) every 5 seconds until status is "completed" or "failed", then report the generated .docx/.md file paths to the user.`,
    message: `Background batch job ${jobId} started for ${remaining.length} book(s). Poll progress with get_batch_status({ job_id: "${jobId}" }).`,
  };
}

/**
 * Returns live status for a background batch job (by job_id) and/or persisted resume/checkpoint status in output_dir.
 */
export function handleGetBatchStatus(args = {}) {
  const jobId = typeof args.job_id === 'string' ? args.job_id.trim() : '';
  const liveJob = jobId ? activeBatchJobs.get(jobId) : null;
  const outputDir = args.output_dir ? path.resolve(args.output_dir) : liveJob?.outputDir || null;

  let persistedResume = null;
  let activeCheckpointsCount = 0;
  if (outputDir) {
    const resumePath = path.join(outputDir, 'batch_resume.json');
    if (fs.existsSync(resumePath)) {
      persistedResume = readJsonSafe(resumePath, null);
    }
    const cpDir = path.join(outputDir, '.checkpoints');
    if (fs.existsSync(cpDir)) {
      try {
        activeCheckpointsCount = fs.readdirSync(cpDir).filter((f) => f.endsWith('.json')).length;
      } catch {}
    }
  }

  if (liveJob) {
    return {
      jobId: liveJob.jobId,
      status: liveJob.status,
      inputDirectory: liveJob.inputDir,
      outputDirectory: liveJob.outputDir,
      totalBooks: liveJob.totalBooks,
      completedBooks: liveJob.completedBooks,
      failedBooks: liveJob.failedBooks,
      currentBook: liveJob.currentBook,
      currentBookProgress: liveJob.currentBookProgress,
      bundlesCreated: liveJob.bundlesCreated,
      activeCheckpointsCount,
      startedAt: liveJob.startedAt,
      updatedAt: liveJob.updatedAt,
      completedAt: liveJob.completedAt,
      error: liveJob.error,
      persistedResume,
    };
  }

  if (persistedResume) {
    return {
      ...persistedResume,
      outputDirectory: outputDir,
      activeCheckpointsCount,
    };
  }

  return {
    status: 'no_batch_in_progress',
    ...(jobId ? { jobId } : {}),
    ...(outputDir ? { outputDirectory: outputDir } : {}),
    activeCheckpointsCount,
    message: 'No active batch state found for the supplied job_id or output_dir.',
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
    const { name, arguments: args = {}, _meta = {} } = params || {};
    const progressToken = _meta?.progressToken ?? null;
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
          args,
          progressToken
        );
      } else if (name === 'get_batch_status') {
        resultData = handleGetBatchStatus(args);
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
      } else if (name === 'inspect_docx_styles') {
        resultData = await handleInspectDocxStyles(args);
      } else if (name === 'inspect_template_styles') {
        resultData = await handleInspectTemplateStyles(args);
      } else if (name === 'apply_docx_styles') {
        resultData = await handleApplyDocxStyles(args);
      } else if (name === 'export_indesign_idml') {
        resultData = await handleExportInDesignIdml(args);
      } else if (name === 'audit_pre_publish') {
        resultData = await handleAuditPrePublish(args);
      } else if (name === 'autofix_docx_pre_publish') {
        resultData = await handleAutoFixDocxPrePublish(args);
      } else if (name === 'inspect_indesign_idml') {
        resultData = await handleInspectInDesignIdml(args);
      } else if (name === 'batch_export_styled_word_and_idml') {
        resultData = await handleBatchExportStyledWordAndIdml(args);
      } else if (name === 'run_book_factory') {
        resultData = await handleRunBookFactory(args);
      } else if (name === 'generate_print_proof') {
        resultData = await handleGeneratePrintProof(args);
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

  // Serialize JSON-RPC line dispatch so sequential tool calls and state mutations never race
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    queue = queue
      .then(() => processLine(line))
      .catch((err) => {
        logInfo('Unexpected handler error:', err);
      });
  });

  logInfo(
    `${SERVER_NAME} v${SERVER_VERSION} started (${TOOLS.length} Tools · Book Factory · Print Proof · Word/InDesign Style Engine · Direct IDML Export & Inspector · Batch Word+IDML · Pre-Publish Auto-Fix).`
  );
  // Warm already-installed packages without blocking MCP stdio handshake on npm install
  ensureSharedDeps({ autoInstall: false }).catch(() => {});
}
