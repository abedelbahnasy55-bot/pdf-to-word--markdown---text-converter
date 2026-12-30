/**
 * Unified Shared Conversion, Resilient HTTP Waterfall, Adaptive Chunking & Resumable Checkpoint Engine
 * consumed identically by scripts/mcp-server.js and scripts/batch-runner.js.
 *
 * Key Architectural Upgrades (v3.3.0):
 * - Single source of truth for HTTP timeouts (AbortController on EVERY fetch), permanent vs transient HTTP classification
 *   (fast-fail 400/401/403/404 vs exponential backoff 429/502/503/504), and clean raw pdfBase64 formatting.
 * - Arabic & bilingual text-layer quality gate (assessExtractedTextQualityCore) on local digital PDF extraction so
 *   reversed Arabic ("ةسردملا" / "باتكلا") or PUA-corrupted text layers are NEVER silently accepted.
 * - Flash-first free-tier Gemini model matrix with safe ThinkingLevel config (never defaulting to Lite ahead of Flash).
 * - Adaptive chunk-size halving on failure (6 -> 3 -> 1 or 4 -> 2 -> 1) when a multi-page chunk hits timeout/output limits.
 * - Per-chunk atomic checkpoint files (<outputDir>/.checkpoints/<hash>.json) so a 200-page book failing at page 180
 *   resumes cleanly from page 181 without re-converting earlier chunks.
 * - Subdirectory-preserving output paths (resolvePreservedOutputPaths) preventing identically named files in nested
 *   folders (e.g. علمي/النحو.pdf vs أدبي/النحو.pdf) from overwriting each other in outputDir or ZIP archives.
 * - Atomic JSON writes (temp file + rename) preventing corrupted batch_resume.json under concurrent access or crashes.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CLI_SUITE_VERSION,
  SCRIPT_ROOT,
  ensureDependencies,
  ensureSharedModules,
  getLoadedDeps,
} from './docx-builder.js';

export const DEFAULT_CONVERTER_SERVER_URL =
  'https://pdf-to-word-markdown-text-converter.ai.studio';

const PRIVATE_AISTUDIO_PREVIEW_RE = /^https?:\/\/ais-(?:dev|pre)-[a-z0-9.-]+\.run\.app(?:\/.*)?$/i;

/**
 * Automatically upgrades private AI Studio sandbox preview URLs (ais-dev-*.run.app / ais-pre-*.run.app,
 * which return HTTP 302 -> __cookie_check.html to external CLI/MCP clients) to the public zero-key JSON API.
 */
export function normalizePublicConverterUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_CONVERTER_SERVER_URL;
  if (PRIVATE_AISTUDIO_PREVIEW_RE.test(cleaned)) {
    return DEFAULT_CONVERTER_SERVER_URL;
  }
  return cleaned;
}

export const SUPPORTED_BOOK_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.md',
  '.markdown',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
];

// Active free-tier priority matrix synced 1:1 with server/modelPool.ts (Flash strictly ahead of Lite)
export const PREFERRED_FREE_RANK = [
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
  /-tts/i,
  /-live/i,
  /-pro(?:-|$)/i,
];

export function isAllowedFreeModel(modelId) {
  if (!modelId || typeof modelId !== 'string') return false;
  return !BANNED_MODEL_PATTERNS.some((re) => re.test(modelId));
}

export function buildSafeThinkingConfig(modelId) {
  const id = (modelId || '').toLowerCase();
  if (/^gemini-4|hydrogen|^gemini-3\.[78]-flash/.test(id)) {
    return { thinkingLevel: 'LOW' };
  }
  if (/^gemini-3/.test(id)) {
    return { thinkingLevel: 'MINIMAL' };
  }
  return undefined;
}

/**
 * Strips any `data:...;base64,` URI prefix so both MCP and CLI transmit clean, uniform raw base64.
 */
export function normalizeRawBase64(data) {
  if (typeof data !== 'string') return '';
  return data.replace(/^data:[^;]+;base64,/i, '').trim();
}

/**
 * Classifies HTTP status codes (and optional Content-Type) into:
 * - 'auth_redirect': HTTP 3xx redirect or 200 HTML login wall (e.g. Cloud Run / Google AI Studio IAP)
 * - 'rate_limit': HTTP 429
 * - 'transient': retryable 408/425/5xx
 * - 'permanent': non-retryable 4xx client error
 * - 'ok': 2xx JSON-compatible response
 */
export function classifyHttpStatus(status, contentType = '') {
  if (status >= 300 && status < 400) return 'auth_redirect';
  const ct = String(contentType || '').toLowerCase();
  if (status >= 200 && status < 300 && (ct.includes('text/html') || ct.includes('application/xhtml'))) {
    return 'auth_redirect';
  }
  if (status === 429) return 'rate_limit';
  if (status === 408 || status === 425 || status === 500 || status === 502 || status === 503 || status === 504) {
    return 'transient';
  }
  if (status >= 400 && status < 500) {
    return 'permanent';
  }
  return status >= 500 ? 'transient' : 'ok';
}

/**
 * Inspects a Fetch Response to detect Google IAP / Cloud Run / OAuth 302 redirects or HTML login walls.
 */
export function detectAuthRedirectResponse(res) {
  if (!res) return { isAuthRedirect: false, status: 0, contentType: '', location: '' };
  const status = Number(res.status) || 0;
  const contentType = res.headers?.get?.('content-type') || '';
  const location = res.headers?.get?.('location') || '';
  const kind = classifyHttpStatus(status, contentType);
  const isAuthRedirect = kind === 'auth_redirect' || Boolean(res.redirected && contentType.toLowerCase().includes('text/html'));
  return { isAuthRedirect, status, contentType, location };
}

/**
 * Parses a minimal .env file into a plain key-value map without modifying process.env.
 */
function parseDotEnvText(content) {
  const out = {};
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
    if (!key) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val) out[key] = val;
  }
  return out;
}

/**
 * Safely reads a local OpenCode JSON config/auth file (if present) to reuse an existing
 * Google/Gemini API key configured by the user in OpenCode without duplicating keys.
 */
function readOpenCodeGeminiKey(homeDir) {
  const candidates = [
    path.join(homeDir, '.local', 'share', 'opencode', 'auth.json'),
    path.join(homeDir, '.config', 'opencode', 'auth.json'),
    path.join(homeDir, '.config', 'opencode', 'opencode.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      const rawCandidates = [
        parsed?.google?.key,
        parsed?.google?.apiKey,
        parsed?.gemini?.key,
        parsed?.gemini?.apiKey,
        parsed?.['google-ai-studio']?.key,
        parsed?.provider?.google?.options?.apiKey,
        parsed?.provider?.gemini?.options?.apiKey,
        parsed?.mcp?.['books-word-converter']?.environment?.GEMINI_API_KEY,
        parsed?.mcp?.['books-word-converter']?.env?.GEMINI_API_KEY,
      ];
      for (const candidate of rawCandidates) {
        if (typeof candidate !== 'string') continue;
        const trimmed = candidate.trim();
        // Ignore unresolved placeholder syntax like "{env:GEMINI_API_KEY}" or "YOUR_GEMINI_API_KEY"
        if (
          trimmed.length >= 20 &&
          !trimmed.startsWith('{') &&
          !trimmed.startsWith('$') &&
          !/^YOUR_/i.test(trimmed)
        ) {
          return { key: trimmed, source: `opencode:${path.basename(filePath)}`, filePath };
        }
      }
    } catch {
      // Ignore unreadable or non-JSON OpenCode config files
    }
  }
  return null;
}

/**
 * Resolves GEMINI_API_KEY (or GOOGLE_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY alias),
 * CONVERTER_SERVER_URL, and TEAM_ACCESS_CODE from:
 *   1) process.env
 *   2) local .env / .env.local files (<scriptDir>, <cwd>, ~/.config/books-word-converter, ~/.gemini)
 *   3) OpenCode's own local Google/Gemini key in ~/.local/share/opencode/auth.json or opencode.json
 */
export function loadLocalEnvConfig({
  scriptDir = SCRIPT_ROOT,
  extraEnvPaths = [],
  homeDir = os.homedir(),
  checkOpenCodeAuth = true,
} = {}) {
  const merged = {};
  const loadedFiles = [];
  const candidateFiles = [
    ...(Array.isArray(extraEnvPaths) ? extraEnvPaths : []),
    scriptDir ? path.join(scriptDir, '.env') : '',
    scriptDir ? path.join(scriptDir, '.env.local') : '',
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), '.env.local'),
    path.join(homeDir, '.config', 'books-word-converter', '.env'),
    path.join(homeDir, '.gemini', '.env'),
  ].filter(Boolean);

  const seen = new Set();
  for (const filePath of candidateFiles) {
    const resolved = path.resolve(filePath);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        const parsed = parseDotEnvText(fs.readFileSync(resolved, 'utf-8'));
        for (const [k, v] of Object.entries(parsed)) {
          if (!merged[k]) merged[k] = v;
        }
        loadedFiles.push(resolved);
      }
    } catch {
      // Ignore unreadable optional .env locations
    }
  }

  let geminiApiKey = '';
  let geminiApiKeySource = 'missing';
  const envKeyPairs = [
    ['GEMINI_API_KEY', process.env.GEMINI_API_KEY],
    ['GOOGLE_API_KEY', process.env.GOOGLE_API_KEY],
    ['GOOGLE_GENERATIVE_AI_API_KEY', process.env.GOOGLE_GENERATIVE_AI_API_KEY],
  ];
  for (const [name, rawVal] of envKeyPairs) {
    const v = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (v && !v.startsWith('{env:') && !/^YOUR_/i.test(v)) {
      geminiApiKey = v;
      geminiApiKeySource = `env:${name}`;
      break;
    }
  }

  if (!geminiApiKey) {
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY']) {
      const v = typeof merged[name] === 'string' ? merged[name].trim() : '';
      if (v && !v.startsWith('{env:') && !/^YOUR_/i.test(v)) {
        geminiApiKey = v;
        geminiApiKeySource = `dotenv:${name}`;
        break;
      }
    }
  }

  if (!geminiApiKey && checkOpenCodeAuth) {
    const oc = readOpenCodeGeminiKey(homeDir);
    if (oc?.key) {
      geminiApiKey = oc.key;
      geminiApiKeySource = oc.source;
      loadedFiles.push(oc.filePath);
    }
  }

  const rawServerUrl = (
    process.env.CONVERTER_SERVER_URL ||
    merged.CONVERTER_SERVER_URL ||
    DEFAULT_CONVERTER_SERVER_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const serverUrl = normalizePublicConverterUrl(rawServerUrl);

  const teamAccessCode = (
    process.env.TEAM_ACCESS_CODE ||
    merged.TEAM_ACCESS_CODE ||
    ''
  ).trim();

  return {
    geminiApiKey,
    geminiApiKeySource,
    serverUrl,
    teamAccessCode,
    loadedFiles,
  };
}

/**
 * AbortController-guarded fetch ensuring no network call in MCP or CLI can hang indefinitely.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 45_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Atomic JSON file write (write sibling temp file -> rename) to prevent partial writes or races.
 */
export function saveJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Reads JSON cleanly with fallback default value if file does not exist or is corrupted.
 */
export function readJsonSafe(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

/**
 * Resolves output paths while preserving nested subdirectory hierarchy relative to inputRootDir
 * (e.g. `علمي/النحو.pdf` and `أدبي/النحو.pdf` never collide in outputDir or ZIP archives).
 */
export function resolvePreservedOutputPaths(inputRootDir, sourceFilePath, outputRootDir) {
  const resolvedSource = path.resolve(sourceFilePath);
  const fileName = path.basename(resolvedSource);
  const baseName = fileName.replace(/\.[^/.]+$/, '');

  let relativeDir = '';
  if (inputRootDir) {
    const resolvedRoot = path.resolve(inputRootDir);
    const rel = path.relative(resolvedRoot, path.dirname(resolvedSource));
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      relativeDir = rel;
    }
  }

  const targetDir = relativeDir ? path.join(outputRootDir, relativeDir) : outputRootDir;
  const posixRelDir = relativeDir ? relativeDir.split(path.sep).join('/') : '';

  return {
    fileName,
    baseName,
    relativeDir,
    targetDir,
    mdPath: path.join(targetDir, `${baseName}.md`),
    docxPath: path.join(targetDir, `${baseName}.docx`),
    zipDocxArcPath: posixRelDir ? `${posixRelDir}/${baseName}.docx` : `${baseName}.docx`,
    zipMdArcPath: posixRelDir
      ? `نصوص_markdown/${posixRelDir}/${baseName}.md`
      : `نصوص_markdown/${baseName}.md`,
  };
}

/**
 * Recursively scans a folder for all supported document/image formats, sorted deterministically.
 */
export function scanSupportedBooks(dirPath, recursive = true) {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Directory does not exist: ${dirPath}`);
  }
  const results = [];
  const resolvedRoot = path.resolve(dirPath);

  function scan(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (recursive && !ent.name.startsWith('.') && ent.name !== 'node_modules') {
          scan(full);
        }
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (SUPPORTED_BOOK_EXTENSIONS.includes(ext)) {
          const stats = fs.statSync(full);
          const relPath = path.relative(resolvedRoot, full);
          results.push({
            name: ent.name,
            path: full,
            relativePath: relPath,
            sizeBytes: stats.size,
            sizeMB: parseFloat((stats.size / (1024 * 1024)).toFixed(2)),
            ext,
          });
        }
      }
    }
  }

  scan(resolvedRoot);
  const totalBytes = results.reduce((acc, r) => acc + r.sizeBytes, 0);

  return {
    directory: dirPath,
    totalFiles: results.length,
    totalSizeBytes: totalBytes,
    totalSizeGB: (totalBytes / (1024 * 1024 * 1024)).toFixed(2),
    files: results,
  };
}

export function unwrapModelMarkdownResponse(rawText) {
  if (!rawText) return '';
  let text = String(rawText).trim();
  if (text.startsWith('{') && text.includes('"markdown"')) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed.markdown === 'string') return parsed.markdown;
    } catch {}
  }
  const fenceMatch = text.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
  if (fenceMatch) return fenceMatch[1];
  return text;
}

function buildBookCheckpointPath(outputDir, filePath) {
  const stats = fs.existsSync(filePath) ? fs.statSync(filePath) : { size: 0, mtimeMs: 0 };
  const fingerprint = crypto
    .createHash('sha1')
    .update(`${path.resolve(filePath)}|${stats.size}|${Math.floor(stats.mtimeMs)}`)
    .digest('hex')
    .slice(0, 16);
  const baseSafe = path
    .basename(filePath, path.extname(filePath))
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .slice(0, 32);
  return path.join(outputDir, '.checkpoints', `${baseSafe}_${fingerprint}.json`);
}

/**
 * Creates a configured, stateful resilient converter client shared by MCP Server and CLI Batch Runner.
 * @param {object} [options]
 * @param {string} [options.serverUrl]
 * @param {string} [options.geminiApiKey]
 * @param {string} [options.teamAccessCode]
 * @param {string} [options.clientId]
 * @param {string} [options.deviceLabel]
 * @param {(msg: string) => void} [options.log]
 */
export function createConverterClient({
  serverUrl = undefined,
  geminiApiKey = undefined,
  teamAccessCode = undefined,
  clientId = process.env.MCP_CLIENT_ID || process.env.CLI_CLIENT_ID || 'books-converter-cli',
  deviceLabel = `Books Converter CLI v${CLI_SUITE_VERSION} (${process.platform})`,
  log = () => {},
} = {}) {
  const resolvedEnv = loadLocalEnvConfig();
  const requestedServerUrl = String(
    serverUrl !== undefined ? serverUrl : resolvedEnv.serverUrl
  ).replace(/\/+$/, '');
  const normalizedServerUrl = requestedServerUrl
    ? normalizePublicConverterUrl(requestedServerUrl)
    : '';
  if (requestedServerUrl && normalizedServerUrl !== requestedServerUrl) {
    log(
      `Private AI Studio preview URL detected (${requestedServerUrl}); automatically routed to public zero-key API (${normalizedServerUrl}).`
    );
  }
  const resolvedGeminiApiKey = String(
    geminiApiKey !== undefined && geminiApiKey !== '' ? geminiApiKey : resolvedEnv.geminiApiKey
  ).trim();
  const resolvedTeamAccessCode = String(
    teamAccessCode !== undefined && teamAccessCode !== ''
      ? teamAccessCode
      : resolvedEnv.teamAccessCode
  ).trim();

  const serverCircuit = {
    isDown: false,
    authRedirect: false,
    downUntil: 0,
    consecutiveFailures: 0,
    lastError: '',
  };
  const modelCooldowns = new Map();
  let cachedTeamSessionToken = '';

  function markServerAuthRedirect(status, contentType, location = '') {
    serverCircuit.isDown = true;
    serverCircuit.authRedirect = true;
    serverCircuit.consecutiveFailures++;
    serverCircuit.downUntil = Date.now() + 5 * 60_000;
    const locSuffix = location ? ` -> ${location.slice(0, 80)}` : '';
    const ctSuffix = contentType ? ` (${contentType.split(';')[0].trim()})` : '';
    serverCircuit.lastError =
      `HTTP ${status}${ctSuffix}${locSuffix} — السيرفر أعاد صفحة دخول HTML بدلاً من JSON (بوابة مصادقة Cloud Run / AI Studio).`;
  }

  function getActiveFreeModelQueue() {
    const now = Date.now();
    const candidates = PREFERRED_FREE_RANK.filter(isAllowedFreeModel);
    const ready = candidates.filter((m) => (modelCooldowns.get(m) || 0) <= now);
    return ready.length > 0 ? ready : candidates;
  }

  function recordModelCooldown(modelId, errMsg = '') {
    const msg = String(errMsg || '').toLowerCase();
    const isQuota = /429|resource_exhausted|quota|rate/.test(msg);
    const isMissing = /404|not found|not supported|deprecated|invalid model/.test(msg);
    const ms = isMissing ? 10 * 60 * 1000 : isQuota ? 45 * 1000 : 12 * 1000;
    modelCooldowns.set(modelId, Date.now() + ms);
  }

  async function getTeamAuthHeaders() {
    const baseHeaders = {
      'X-Client-Id': clientId,
      'X-Client-Device': deviceLabel,
    };
    if (!resolvedTeamAccessCode || !normalizedServerUrl) return baseHeaders;
    if (cachedTeamSessionToken) {
      return { ...baseHeaders, 'X-Team-Session': cachedTeamSessionToken };
    }
    try {
      const authRes = await fetchWithTimeout(
        `${normalizedServerUrl}/api/auth/verify`,
        {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json', ...baseHeaders },
          body: JSON.stringify({ code: resolvedTeamAccessCode, rememberDevice: true }),
        },
        15_000
      );
      const redir = detectAuthRedirectResponse(authRes);
      if (redir.isAuthRedirect) {
        markServerAuthRedirect(redir.status, redir.contentType, redir.location);
        return baseHeaders;
      }
      const authJson = await authRes.json().catch(() => null);
      if (authRes.ok && authJson?.sessionToken) {
        cachedTeamSessionToken = authJson.sessionToken;
        return { ...baseHeaders, 'X-Team-Session': cachedTeamSessionToken };
      }
    } catch {}
    return baseHeaders;
  }

  async function checkServerConnectivity(forceProbe = false) {
    if (!normalizedServerUrl) {
      return { ok: false, authRedirect: false, reason: 'No server URL configured' };
    }
    if (!forceProbe && serverCircuit.isDown && Date.now() < serverCircuit.downUntil) {
      return {
        ok: false,
        authRedirect: serverCircuit.authRedirect,
        reason: serverCircuit.lastError || 'Server circuit breaker active',
      };
    }
    try {
      const res = await fetchWithTimeout(
        `${normalizedServerUrl}/api/health`,
        { method: 'GET', redirect: 'manual' },
        5_000
      );
      const redir = detectAuthRedirectResponse(res);
      if (redir.isAuthRedirect) {
        markServerAuthRedirect(redir.status, redir.contentType, redir.location);
        return { ok: false, authRedirect: true, status: redir.status, reason: serverCircuit.lastError };
      }
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (!json || typeof json !== 'object' || json.status !== 'ok') {
          markServerAuthRedirect(res.status, res.headers?.get?.('content-type') || 'non-json');
          return { ok: false, authRedirect: true, status: res.status, reason: serverCircuit.lastError };
        }
        serverCircuit.isDown = false;
        serverCircuit.authRedirect = false;
        serverCircuit.consecutiveFailures = 0;
        serverCircuit.lastError = '';
        return { ok: true, authRedirect: false, data: json };
      }
      serverCircuit.consecutiveFailures++;
      if (res.status === 404 || serverCircuit.consecutiveFailures >= 2) {
        serverCircuit.isDown = true;
        serverCircuit.downUntil = Date.now() + 60_000;
      }
      serverCircuit.lastError = `HTTP ${res.status}`;
      return { ok: false, authRedirect: false, status: res.status, reason: `HTTP ${res.status}` };
    } catch (err) {
      serverCircuit.consecutiveFailures++;
      serverCircuit.isDown = true;
      serverCircuit.downUntil = Date.now() + 60_000;
      serverCircuit.lastError = err?.name === 'AbortError' ? 'Connection timeout' : err?.message || String(err);
      return { ok: false, authRedirect: false, reason: serverCircuit.lastError };
    }
  }

  /**
   * Local zero-quota digital PDF text extraction with strict Arabic quality / PUA / reversed-text gate.
   * Never silently accepts reversed Arabic ("ةسردملا" / "باتكلا") or PUA-garbled text layers!
   */
  async function extractDigitalPdfLocally(pdfBytes) {
    await ensureDependencies();
    const { PDFParseClass } = getLoadedDeps();
    const { sharedPipeline } = await ensureSharedModules();

    if (!PDFParseClass) {
      return { hasDigitalText: false, markdown: '', totalPages: 0, qualityRejectedReason: 'pdf_parse_unavailable' };
    }

    const parser = new PDFParseClass({ data: new Uint8Array(pdfBytes) });
    try {
      const parsed = await parser.getText({ lineThreshold: 4 });
      const pages = Array.isArray(parsed?.pages) ? parsed.pages : [];
      const totalPages = parsed?.total || pages.length || 0;

      const rawPagesText =
        pages.length > 0
          ? pages.map((p) => (p.text || '').trim()).filter(Boolean)
          : (parsed?.text || '').trim()
          ? [(parsed.text || '').trim()]
          : [];

      const rawJoined = rawPagesText.join('\n\n---PAGE_BREAK---\n\n');
      const quality = sharedPipeline.assessExtractedTextQualityCore(rawJoined);

      if (!quality.acceptable) {
        log(
          `Local digital PDF layer rejected by quality gate (${quality.reason}, score=${quality.score}). Escalating to Vision OCR.`
        );
        return {
          hasDigitalText: false,
          markdown: '',
          totalPages,
          qualityRejectedReason: quality.reason,
          qualityScore: quality.score,
          qualityMetrics: quality.metrics,
        };
      }

      const cleanedPages = rawPagesText.map((raw) => sharedPipeline.runPostOcrCleaningGateCore(raw));
      const nonEmptyPages = cleanedPages.filter((p) => p.replace(/\s+/g, '').length > 20);
      const totalNonWs = cleanedPages.join('').replace(/\s+/g, '').length;

      if (
        totalNonWs > 50 &&
        nonEmptyPages.length >= Math.max(1, Math.floor((totalPages || 1) * 0.5))
      ) {
        return {
          hasDigitalText: true,
          markdown: cleanedPages.join('\n\n---PAGE_BREAK---\n\n'),
          totalPages: totalPages || cleanedPages.length,
          recoveredPages: nonEmptyPages.length,
          qualityScore: quality.score,
        };
      }
      return { hasDigitalText: false, markdown: '', totalPages, qualityRejectedReason: 'sparse_pages' };
    } catch {
      return { hasDigitalText: false, markdown: '', totalPages: 0, qualityRejectedReason: 'parse_error' };
    } finally {
      if (typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }

  /**
   * Digital-first zero-quota PDF extraction via server /api/extract-direct-pdf (preserves vector <u> underlines).
   */
  async function tryRemoteDirectPdfExtract(pdfBytes, filename) {
    if (!normalizedServerUrl) return null;
    if (serverCircuit.isDown && Date.now() < serverCircuit.downUntil) return null;

    const { sharedPipeline } = await ensureSharedModules();
    try {
      const teamHeaders = await getTeamAuthHeaders();
      const res = await fetchWithTimeout(
        `${normalizedServerUrl}/api/extract-direct-pdf`,
        {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json', ...teamHeaders },
          body: JSON.stringify({
            pdfBase64: Buffer.from(pdfBytes).toString('base64'),
            filename,
          }),
        },
        75_000
      );

      const redir = detectAuthRedirectResponse(res);
      if (redir.isAuthRedirect) {
        markServerAuthRedirect(redir.status, redir.contentType, redir.location);
        log(`Remote /api/extract-direct-pdf hit auth redirect (${serverCircuit.lastError}); switching to local pipeline.`);
        return null;
      }

      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success && json?.hasDigitalText && json?.data?.isFullyDigital && json?.data?.markdown) {
          const quality = sharedPipeline.assessExtractedTextQualityCore(json.data.markdown);
          if (!quality.acceptable) {
            log(`Remote digital extract rejected by quality gate (${quality.reason}) for ${filename}; escalating to OCR.`);
            return null;
          }
          serverCircuit.isDown = false;
          serverCircuit.authRedirect = false;
          serverCircuit.consecutiveFailures = 0;
          return {
            markdown: sharedPipeline.runPostOcrCleaningGateCore(json.data.markdown),
            totalPages: json.data.totalPages || 1,
            method: 'remote_digital_pdf',
          };
        }
        return null;
      }

      const kind = classifyHttpStatus(res.status, res.headers?.get?.('content-type') || '');
      if (res.status === 401 || res.status === 403) {
        cachedTeamSessionToken = '';
      } else if (res.status === 404 || kind === 'transient') {
        serverCircuit.consecutiveFailures++;
        if (res.status === 404 || serverCircuit.consecutiveFailures >= 2) {
          serverCircuit.isDown = true;
          serverCircuit.downUntil = Date.now() + 60_000;
        }
        serverCircuit.lastError = `Server returned ${res.status}`;
      }
    } catch (err) {
      serverCircuit.consecutiveFailures++;
      serverCircuit.isDown = true;
      serverCircuit.downUntil = Date.now() + 60_000;
      serverCircuit.lastError = err?.message || String(err);
    }
    return null;
  }

  /**
   * Tier-2 Local Direct Gemini Vision OCR using official @google/genai SDK, Flash-first free pool,
   * unified verbatim prompt, safe ThinkingLevel, and Post-OCR cleaning gate.
   */
  async function callDirectGeminiOcr(base64Input, filename, mimeType = 'application/pdf', diagramMode = 'auto') {
    await ensureDependencies();
    const { GoogleGenAIClass } = getLoadedDeps();
    const { sharedPrompt, sharedDiagramCore, sharedPipeline } = await ensureSharedModules();

    if (!resolvedGeminiApiKey || !GoogleGenAIClass) {
      throw new Error('GEMINI_API_KEY is not configured or @google/genai is unavailable locally.');
    }

    const ai = new GoogleGenAIClass({ apiKey: resolvedGeminiApiKey });
    const rawBase64 = normalizeRawBase64(base64Input);
    const normalizedDiagramMode = sharedDiagramCore.normalizeDiagramMode(diagramMode);
    const promptText = sharedPrompt.buildUnifiedTranscriptionPrompt({
      direction: 'rtl',
      preserveHandwriting: true,
      diagramMode: normalizedDiagramMode,
    });

    const models = getActiveFreeModelQueue();
    let lastErr = null;

    for (const modelId of models) {
      try {
        const thinkingConfig = buildSafeThinkingConfig(modelId);
        const config = {
          temperature: 0.0,
          maxOutputTokens: 65536,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        };

        const response = await ai.models.generateContent({
          model: modelId,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: rawBase64 } },
                { text: promptText },
              ],
            },
          ],
          config,
        });

        const candidateText = unwrapModelMarkdownResponse(response?.text || '');
        if (candidateText && candidateText.trim().length > 5) {
          log(`Local Direct Gemini OCR succeeded via ${modelId} for ${filename}`);
          return sharedPipeline.runPostOcrCleaningGateCore(candidateText);
        }
      } catch (err) {
        lastErr = err;
        recordModelCooldown(modelId, err?.message || String(err));
        log(`Direct Gemini model ${modelId} failed (${String(err?.message || err).slice(0, 90)}); rotating...`);
      }
    }

    throw lastErr || new Error(`All local free-tier Gemini models failed for ${filename}`);
  }

  /**
   * Optional deep contextual verification via server /api/contextual-check with AbortController timeout.
   */
  async function runOptionalDeepContextualVerify(markdown) {
    if (!markdown || !normalizedServerUrl) return { markdown, verified: false };
    if (serverCircuit.isDown && Date.now() < serverCircuit.downUntil) {
      return { markdown, verified: false };
    }
    try {
      const teamHeaders = await getTeamAuthHeaders();
      const res = await fetchWithTimeout(
        `${normalizedServerUrl}/api/contextual-check`,
        {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json', ...teamHeaders },
          body: JSON.stringify({ markdown }),
        },
        45_000
      );
      if (detectAuthRedirectResponse(res).isAuthRedirect) {
        return { markdown, verified: false };
      }
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.success && typeof data?.correctedMarkdown === 'string' && data.correctedMarkdown.length > 0) {
          return { markdown: data.correctedMarkdown, verified: true };
        }
      }
    } catch {}
    return { markdown, verified: false };
  }

  function buildMissingOcrEngineError(filename, digitalRejectedReason = '') {
    const serverReason = serverCircuit.authRedirect
      ? `السيرفر (${normalizedServerUrl}) أعاد إعادة توجيه/صفحة دخول HTML (${serverCircuit.lastError}) بدلاً من JSON.`
      : serverCircuit.lastError
      ? `تعذر الوصول للسيرفر (${normalizedServerUrl}): ${serverCircuit.lastError}.`
      : 'لا يوجد سيرفر تحويل متاح حالياً.';
    const digitalNote = digitalRejectedReason
      ? ` كما لم يجتز الملف بوابة النص الرقمي المحلي (${digitalRejectedReason} — كتاب مصور/ممسوح ضوئياً).`
      : '';
    const err = new Error(
      `تعذرت معالجة ${filename}: ${serverReason}${digitalNote} ` +
        `ومفتاح GEMINI_API_KEY غير مضبوط في بيئة التشغيل.\n` +
        `الحل الفوري:\n` +
        `1) في OpenCode (~/.config/opencode/opencode.json) أضف داخل الخادم: "environment": { "GEMINI_API_KEY": "{env:GEMINI_API_KEY}" }\n` +
        `2) أو في Claude/Cursor أضف داخل "env": { "GEMINI_API_KEY": "YOUR_KEY" }\n` +
        `3) أو أنشئ ملف .env بجوار mcp-server.js يحتوي على: GEMINI_API_KEY=YOUR_KEY\n` +
        `4) أو وجّه CONVERTER_SERVER_URL إلى خادم يرجع JSON مباشرة (مثل http://localhost:3000).`
    );
    err.code = serverCircuit.authRedirect
      ? 'REMOTE_AUTH_REDIRECT_AND_NO_GEMINI_KEY'
      : 'NO_OCR_ENGINE_AVAILABLE';
    err.nonRetryable = true;
    return err;
  }

  /**
   * Resilient multi-tier chunk converter with:
   * - Clean raw pdfBase64 payload
   * - AbortController timeout + redirect:'manual' auth-redirect detection on every request
   * - Proper HTTP classification: instant auth_redirect circuit-break, fast-fail permanent 4xx, exponential backoff 429/5xx
   * - Automatic fallback to Direct Gemini OCR (Flash-first) and Quality-Gated Local Digital PDF extraction
   * - Post-OCR cleaning gate on every output chunk
   */
  async function convertChunkResilient(
    base64Input,
    rawBytes,
    filename,
    mimeType = 'application/pdf',
    extractionMode = 'auto',
    diagramMode = 'auto'
  ) {
    const { sharedPipeline } = await ensureSharedModules();
    const cleanBase64 = normalizeRawBase64(base64Input);

    if (extractionMode === 'digital_only' && mimeType === 'application/pdf' && rawBytes) {
      const digital = await extractDigitalPdfLocally(rawBytes);
      if (digital.hasDigitalText) {
        return { markdown: digital.markdown, method: 'local_digital_pdf' };
      }
      const err = new Error(
        `الملف ${filename} لا يحتوي على طبقة نصوص رقمية صالحة (${digital.qualityRejectedReason || 'scanned_pdf'}).`
      );
      err.nonRetryable = true;
      throw err;
    }

    let lastError = null;
    let lastDigitalRejectedReason = '';
    const maxAttempts = extractionMode === 'local_ocr' ? 2 : 3;
    let skipServerForThisChunk = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const serverAllowed =
        Boolean(normalizedServerUrl) &&
        !skipServerForThisChunk &&
        extractionMode !== 'local_ocr' &&
        !(serverCircuit.isDown && Date.now() < serverCircuit.downUntil);

      if (serverAllowed) {
        try {
          const teamHeaders = await getTeamAuthHeaders();
          const res = await fetchWithTimeout(
            `${normalizedServerUrl}/api/convert-pdf`,
            {
              method: 'POST',
              redirect: 'manual',
              headers: { 'Content-Type': 'application/json', ...teamHeaders },
              body: JSON.stringify({
                pdfBase64: cleanBase64,
                filename,
                options: { direction: 'rtl', preserveHandwriting: true, diagramMode },
              }),
            },
            180_000
          );

          const redir = detectAuthRedirectResponse(res);
          if (redir.isAuthRedirect) {
            markServerAuthRedirect(redir.status, redir.contentType, redir.location);
            lastError = new Error(serverCircuit.lastError);
            skipServerForThisChunk = true;
            log(`Auth redirect / HTML wall detected on /api/convert-pdf (${serverCircuit.lastError}); jumping directly to local Gemini OCR.`);
          } else if (res.ok) {
            const data = await res.json().catch(() => null);
            if (data?.success && data?.data?.markdown) {
              serverCircuit.isDown = false;
              serverCircuit.authRedirect = false;
              serverCircuit.consecutiveFailures = 0;
              return {
                markdown: sharedPipeline.runPostOcrCleaningGateCore(data.data.markdown),
                method: 'remote_server',
              };
            }
            markServerAuthRedirect(res.status, res.headers?.get?.('content-type') || 'non-json');
            lastError = new Error(serverCircuit.lastError);
            skipServerForThisChunk = true;
          } else {
            const statusKind = classifyHttpStatus(res.status, res.headers?.get?.('content-type') || '');
            if (statusKind === 'rate_limit') {
              const errJson = await res.json().catch(() => null);
              const retryAfterHeader = Number(res.headers.get('retry-after'));
              const waitSec = Math.min(
                45,
                Math.max(
                  6,
                  Number(errJson?.retryAfterSeconds) ||
                    (Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader : 12)
                )
              );
              lastError = new Error(`Server rate limited (429); retrying after ${waitSec}s`);
              log(`Rate limited (429) for ${filename}. Waiting ${waitSec}s...`);
              await new Promise((r) => setTimeout(r, waitSec * 1000));
              continue;
            }

            const errText = await res.text().catch(() => '');
            lastError = new Error(`Server returned HTTP ${res.status}: ${errText.slice(0, 140)}`);

            if (statusKind === 'permanent') {
              if (res.status === 401 || res.status === 403) {
                cachedTeamSessionToken = '';
              }
              if (res.status === 404) {
                serverCircuit.isDown = true;
                serverCircuit.downUntil = Date.now() + 90_000;
                serverCircuit.lastError = lastError.message;
              }
              skipServerForThisChunk = true;
              log(`Permanent HTTP ${res.status} from server for ${filename}; skipping remote retries.`);
            } else {
              serverCircuit.consecutiveFailures++;
              if (serverCircuit.consecutiveFailures >= 3) {
                serverCircuit.isDown = true;
                serverCircuit.downUntil = Date.now() + 60_000;
                serverCircuit.lastError = lastError.message;
                log(`Repeated transient server failures (${res.status}); enabling offline fallback circuit.`);
              } else {
                const backoffSec = Math.min(20, Math.pow(2, attempt) * 2);
                log(`Transient HTTP ${res.status} for ${filename}; backing off ${backoffSec}s...`);
                await new Promise((r) => setTimeout(r, backoffSec * 1000));
                continue;
              }
            }
          }
        } catch (netErr) {
          lastError = netErr;
          serverCircuit.consecutiveFailures++;
          serverCircuit.isDown = true;
          serverCircuit.downUntil = Date.now() + 60_000;
          serverCircuit.lastError = netErr?.name === 'AbortError' ? 'Request timed out' : netErr?.message || String(netErr);
          log(`Remote server unreachable (${serverCircuit.lastError}). Activating offline fallback!`);
        }
      }

      // Tier 2: Direct Gemini Vision OCR (Flash-first)
      if (resolvedGeminiApiKey) {
        try {
          const md = await callDirectGeminiOcr(cleanBase64, filename, mimeType, diagramMode);
          if (md) return { markdown: md, method: 'local_gemini_ocr' };
        } catch (geminiErr) {
          lastError = geminiErr;
        }
      }

      // Tier 3: Quality-gated local digital PDF extraction
      if (mimeType === 'application/pdf' && rawBytes) {
        try {
          const digital = await extractDigitalPdfLocally(rawBytes);
          if (digital.hasDigitalText) {
            log(`Extracted quality-verified digital text locally for ${filename} (${digital.recoveredPages} pages, 0 quota).`);
            return { markdown: digital.markdown, method: 'local_digital_pdf' };
          }
          lastDigitalRejectedReason = digital.qualityRejectedReason || 'scanned_or_insufficient_text';
        } catch (digErr) {
          lastError = digErr;
        }
      }

      // Fast-fail cleanly when neither remote server nor local GEMINI_API_KEY is available (no useless retries)
      const remoteUnavailableNow =
        !normalizedServerUrl ||
        skipServerForThisChunk ||
        extractionMode === 'local_ocr' ||
        (serverCircuit.isDown && Date.now() < serverCircuit.downUntil);
      if (remoteUnavailableNow && !resolvedGeminiApiKey) {
        throw buildMissingOcrEngineError(filename, lastDigitalRejectedReason);
      }

      if (attempt < maxAttempts) {
        const waitSec = Math.min(18, Math.pow(2, attempt) * 2);
        log(`Retry wait (${waitSec}s) for ${filename} [${attempt}/${maxAttempts}]...`);
        await new Promise((r) => setTimeout(r, waitSec * 1000));
      }
    }

    throw (
      lastError ||
      buildMissingOcrEngineError(filename, lastDigitalRejectedReason)
    );
  }

  /**
   * Converts a PDF with:
   * 1. Digital-first fast path (remote /api/extract-direct-pdf or quality-gated local extraction)
   * 2. Per-chunk atomic checkpointing (<outputDir>/.checkpoints/<hash>.json) for crash-safe resumption
   * 3. Adaptive chunk-size halving (e.g. 6 -> 3 -> 1 or 4 -> 2 -> 1) when a multi-page chunk fails
   * 4. Prompt buffer release after each chunk to keep peak memory low on large books
   */
  async function convertPdfWithAdaptiveChunkingAndCheckpoints({
    filePath,
    fileName,
    outputDir,
    extractionMode = 'auto',
    diagramMode = 'auto',
    resumeCheckpoints = true,
    initialChunkSizeOverride = null,
    chunkConverterOverride = null,
    onProgress = null,
  }) {
    await ensureDependencies();
    const { PDFDocument } = getLoadedDeps();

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

    const totalPages = srcDoc.getPageCount();
    const serverOffline = serverCircuit.isDown && Date.now() < serverCircuit.downUntil;

    // 1. Digital-first fast path via server /api/extract-direct-pdf (0 quota + vector underlines)
    if (
      !chunkConverterOverride &&
      (extractionMode === 'auto' || extractionMode === 'server_first') &&
      !serverOffline &&
      fileBytes.length <= 24 * 1024 * 1024
    ) {
      const remoteDigital = await tryRemoteDirectPdfExtract(fileBytes, fileName);
      if (remoteDigital) {
        fileBytes = null;
        srcDoc = null;
        return {
          markdown: remoteDigital.markdown,
          totalPages: remoteDigital.totalPages || totalPages,
          extractionMethod: remoteDigital.method,
          resumedChunks: 0,
          adaptiveSplits: 0,
        };
      }
    }

    // 2. Local zero-quota digital extraction when digital_only or offline without API key
    if (
      !chunkConverterOverride &&
      (extractionMode === 'digital_only' ||
        ((serverCircuit.isDown && Date.now() < serverCircuit.downUntil) && !resolvedGeminiApiKey))
    ) {
      const digital = await extractDigitalPdfLocally(fileBytes);
      if (digital.hasDigitalText) {
        fileBytes = null;
        srcDoc = null;
        return {
          markdown: digital.markdown,
          totalPages,
          extractionMethod: 'local_digital_pdf',
          resumedChunks: 0,
          adaptiveSplits: 0,
        };
      }
      if (extractionMode === 'digital_only') {
        fileBytes = null;
        srcDoc = null;
        throw new Error(
          `الملف ${fileName} لا يحتوي على نص رقمي صالح للاستخراج المباشر (${digital.qualityRejectedReason || 'no_digital_text'}).`
        );
      }
      if (!resolvedGeminiApiKey && serverCircuit.isDown && Date.now() < serverCircuit.downUntil) {
        fileBytes = null;
        srcDoc = null;
        throw buildMissingOcrEngineError(fileName, digital.qualityRejectedReason || 'scanned_pdf');
      }
    }

    // 3. Adaptive chunking + per-chunk atomic checkpoints
    const avgBytesPerPage = totalPages > 0 ? fileBytes.length / totalPages : 0;
    const baseChunkSize =
      typeof initialChunkSizeOverride === 'number' && initialChunkSizeOverride >= 1
        ? Math.floor(initialChunkSizeOverride)
        : avgBytesPerPage > 1024 * 1024
        ? 2
        : avgBytesPerPage > 500 * 1024
        ? 3
        : totalPages > 50
        ? 6
        : totalPages > 15
        ? 4
        : 2;

    const initialChunkSize =
      typeof initialChunkSizeOverride === 'number' && initialChunkSizeOverride >= 1
        ? Math.floor(initialChunkSizeOverride)
        : diagramMode !== 'off'
        ? totalPages <= 20
          ? 1
          : Math.min(2, baseChunkSize)
        : baseChunkSize;

    // Release raw fileBytes immediately; PDFDocument already holds parsed streams
    fileBytes = null;

    const checkpointPath =
      resumeCheckpoints && outputDir ? buildBookCheckpointPath(outputDir, filePath) : null;

    let checkpointData = {
      filePath: path.resolve(filePath),
      totalPages,
      completedRanges: [], // [{ start: 0, end: 6, markdown, method }]
      updatedAt: new Date().toISOString(),
    };

    if (checkpointPath && fs.existsSync(checkpointPath)) {
      const loaded = readJsonSafe(checkpointPath, null);
      if (
        loaded &&
        loaded.totalPages === totalPages &&
        Array.isArray(loaded.completedRanges)
      ) {
        checkpointData = loaded;
      }
    }

    const completedRanges = [...checkpointData.completedRanges].sort((a, b) => a.start - b.start);
    const coveredPages = new Set();
    for (const r of completedRanges) {
      for (let p = r.start; p < r.end; p++) coveredPages.add(p);
    }
    const resumedChunks = completedRanges.length;
    if (resumedChunks > 0) {
      log(`Resuming ${fileName} from checkpoint: ${coveredPages.size}/${totalPages} pages already completed.`);
    }

    // Build initial work queue of uncovered page ranges [start, end)
    const workQueue = [];
    let cursor = 0;
    while (cursor < totalPages) {
      if (coveredPages.has(cursor)) {
        cursor++;
        continue;
      }
      let end = Math.min(cursor + initialChunkSize, totalPages);
      while (end > cursor + 1 && coveredPages.has(end - 1)) {
        end--;
      }
      workQueue.push({ start: cursor, end });
      cursor = end;
    }

    const methodsUsed = new Set(completedRanges.map((r) => r.method).filter(Boolean));
    let adaptiveSplits = 0;

    while (workQueue.length > 0) {
      const range = workQueue.shift();
      const rangeLen = range.end - range.start;

      let chunkDoc = await PDFDocument.create();
      const indices = [];
      for (let idx = range.start; idx < range.end; idx++) indices.push(idx);
      const copied = await chunkDoc.copyPages(srcDoc, indices);
      for (const page of copied) chunkDoc.addPage(page);

      let chunkUint8 = await chunkDoc.save();
      let chunkBuf = Buffer.from(chunkUint8);
      let rawBase64 = chunkBuf.toString('base64');
      chunkDoc = null;
      chunkUint8 = null;

      log(`  -> Converting pages ${range.start + 1}-${range.end} of ${totalPages} (chunk=${rangeLen})...`);

      try {
        const chunkRes =
          typeof chunkConverterOverride === 'function'
            ? await chunkConverterOverride({
                startPage: range.start + 1,
                endPage: range.end,
                pageCount: rangeLen,
                rawBase64,
                chunkBytes: chunkBuf,
                filename: `${fileName} (pages ${range.start + 1}-${range.end})`,
              })
            : await convertChunkResilient(
                rawBase64,
                chunkBuf,
                `${fileName} (pages ${range.start + 1}-${range.end})`,
                'application/pdf',
                extractionMode,
                diagramMode
              );

        // Release large chunk buffers immediately after conversion
        rawBase64 = null;
        chunkBuf = null;

        completedRanges.push({
          start: range.start,
          end: range.end,
          markdown: (chunkRes.markdown || '').trim(),
          method: chunkRes.method || 'remote_server',
        });
        completedRanges.sort((a, b) => a.start - b.start);
        methodsUsed.add(chunkRes.method || 'remote_server');
        for (let p = range.start; p < range.end; p++) coveredPages.add(p);

        if (checkpointPath) {
          saveJsonAtomic(checkpointPath, {
            filePath: path.resolve(filePath),
            totalPages,
            completedRanges,
            updatedAt: new Date().toISOString(),
          });
        }

        if (typeof onProgress === 'function') {
          onProgress({
            completedPages: coveredPages.size,
            totalPages,
            currentChunkStart: range.start + 1,
            currentChunkEnd: range.end,
            method: chunkRes.method,
          });
        }

        if (workQueue.length > 0 && !chunkConverterOverride) {
          await new Promise((r) => setTimeout(r, chunkRes.method === 'local_digital_pdf' ? 50 : 3200));
        }
      } catch (chunkErr) {
        rawBase64 = null;
        chunkBuf = null;

        // Adaptive chunk-size halving: if multi-page chunk failed (and error is retryable), split in half!
        if (rangeLen > 1 && !chunkErr?.nonRetryable) {
          const mid = range.start + Math.ceil(rangeLen / 2);
          adaptiveSplits++;
          log(
            `Chunk pages ${range.start + 1}-${range.end} failed (${chunkErr?.message || chunkErr}). ` +
              `Adaptively splitting into [${range.start + 1}-${mid}] and [${mid + 1}-${range.end}]...`
          );
          // Push right half first, then left half at the front so page order stays sequential
          workQueue.unshift({ start: mid, end: range.end });
          workQueue.unshift({ start: range.start, end: mid });
          continue;
        }
        throw chunkErr;
      }
    }

    srcDoc = null;

    const assembledMarkdown = completedRanges
      .sort((a, b) => a.start - b.start)
      .map((r) => r.markdown)
      .filter(Boolean)
      .join('\n\n---PAGE_BREAK---\n\n');

    // Clean up checkpoint file once the entire book completed successfully
    if (checkpointPath && fs.existsSync(checkpointPath)) {
      try {
        fs.unlinkSync(checkpointPath);
      } catch {}
    }

    return {
      markdown: assembledMarkdown,
      totalPages,
      extractionMethod: Array.from(methodsUsed).join('+') || 'remote_server',
      resumedChunks,
      adaptiveSplits,
    };
  }

  return {
    serverUrl: normalizedServerUrl,
    geminiApiKeyConfigured: Boolean(resolvedGeminiApiKey),
    geminiApiKeySource: geminiApiKey ? 'explicit' : resolvedEnv.geminiApiKeySource,
    loadedEnvFiles: resolvedEnv.loadedFiles,
    serverCircuit,
    getTeamAuthHeaders,
    checkServerConnectivity,
    extractDigitalPdfLocally,
    tryRemoteDirectPdfExtract,
    callDirectGeminiOcr,
    runOptionalDeepContextualVerify,
    convertChunkResilient,
    convertPdfWithAdaptiveChunkingAndCheckpoints,
  };
}
