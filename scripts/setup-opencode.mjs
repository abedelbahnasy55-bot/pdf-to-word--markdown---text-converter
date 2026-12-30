#!/usr/bin/env node
/**
 * One-Command OpenCode Auto-Setup for books-word-converter MCP Server (v3.5.0).
 *
 * Automatically:
 * 1) Backs up ~/.config/opencode/opencode.json to a timestamped .bak file.
 * 2) Registers/updates mcp["books-word-converter"] with the exact local mcp-server.js path
 *    pointing directly to the public live site (zero Gemini API key required).
 * 3) Optionally writes --api-key=... into a private sibling .env file (chmod 600 on POSIX)
 *    if you ever want local direct-API fallback.
 * 4) Runs a live stdio MCP handshake + check_pipeline_health self-test.
 *
 * Usage:
 *   node setup-opencode.mjs
 *   node setup-opencode.mjs --server="http://localhost:3000"
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_PATH = path.resolve(SCRIPT_DIR, 'mcp-server.js');
const DEFAULT_SERVER_URL = 'https://pdf-to-word-markdown-text-converter.ai.studio';
const PRIVATE_PREVIEW_RE = /^https?:\/\/ais-(?:dev|pre)-[a-z0-9.-]+\.run\.app(?:\/.*)?$/i;

function normalizePublicUrl(url) {
  const cleaned = String(url || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '');
  if (!cleaned || PRIVATE_PREVIEW_RE.test(cleaned)) return DEFAULT_SERVER_URL;
  return cleaned;
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const get = (name, fallback = '') => {
    const prefix = `--${name}=`;
    const found = args.find((a) => a.startsWith(prefix));
    if (found) return found.slice(prefix.length).replace(/^["']|["']$/g, '');
    const idx = args.indexOf(`--${name}`);
    if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
      return args[idx + 1].replace(/^["']|["']$/g, '');
    }
    return fallback;
  };
  return {
    apiKey: get('api-key') || get('key') || '',
    serverUrl: get('server') || DEFAULT_SERVER_URL,
    configPath: get('config') || path.join(os.homedir(), '.config', 'opencode', 'opencode.json'),
    ifExists: args.includes('--if-exists'),
    skipSelfTest: args.includes('--skip-self-test'),
  };
}

function saveJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, filePath);
}

function upsertDotEnvKey(envPath, key, value) {
  let lines = [];
  if (fs.existsSync(envPath)) {
    lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  }
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
  let updated = false;
  lines = lines.map((line) => {
    if (re.test(line)) {
      updated = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!updated) {
    lines.push(`${key}=${value}`);
  }
  const clean = lines.filter((l, i, arr) => i < arr.length - 1 || l.trim() !== '').join('\n') + '\n';
  fs.writeFileSync(envPath, clean, 'utf-8');
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(envPath, 0o600);
    } catch {}
  }
}

export function configureOpenCode({
  configPath = path.join(os.homedir(), '.config', 'opencode', 'opencode.json'),
  mcpServerPath = MCP_SERVER_PATH,
  serverUrl = DEFAULT_SERVER_URL,
  apiKey = '',
  envFilePath = path.join(SCRIPT_DIR, '.env'),
  ifExists = false,
} = {}) {
  const resolvedConfig = path.resolve(configPath);
  const configDir = path.dirname(resolvedConfig);

  if (ifExists && !fs.existsSync(configDir) && !fs.existsSync(resolvedConfig)) {
    return { skipped: true, reason: 'opencode_dir_not_found', configPath: resolvedConfig };
  }

  let backupPath = null;
  let configObj = {};
  if (fs.existsSync(resolvedConfig)) {
    const raw = fs.readFileSync(resolvedConfig, 'utf-8');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = `${resolvedConfig}.${stamp}.bak`;
    fs.writeFileSync(backupPath, raw, 'utf-8');
    try {
      configObj = JSON.parse(raw);
      if (!configObj || typeof configObj !== 'object' || Array.isArray(configObj)) {
        configObj = {};
      }
    } catch (err) {
      throw new Error(
        `Existing OpenCode config (${resolvedConfig}) is not valid JSON (backup saved to ${backupPath}): ${err.message}`
      );
    }
  }

  if (!configObj.$schema) {
    configObj.$schema = 'https://opencode.ai/config.json';
  }
  if (!configObj.mcp || typeof configObj.mcp !== 'object' || Array.isArray(configObj.mcp)) {
    configObj.mcp = {};
  }

  const existingEntry =
    configObj.mcp['books-word-converter'] && typeof configObj.mcp['books-word-converter'] === 'object'
      ? configObj.mcp['books-word-converter']
      : {};
  const existingEnv =
    existingEntry.environment && typeof existingEntry.environment === 'object'
      ? existingEntry.environment
      : {};

  const nextEnvironment = {
    ...existingEnv,
    CONVERTER_SERVER_URL: normalizePublicUrl(serverUrl),
    ...(existingEnv.GEMINI_API_KEY ? { GEMINI_API_KEY: existingEnv.GEMINI_API_KEY } : {}),
  };

  configObj.mcp['books-word-converter'] = {
    ...existingEntry,
    type: 'local',
    enabled: true,
    command: ['node', path.resolve(mcpServerPath)],
    environment: nextEnvironment,
  };

  saveJsonAtomic(resolvedConfig, configObj);

  let savedEnvFile = null;
  if (apiKey && String(apiKey).trim()) {
    upsertDotEnvKey(envFilePath, 'GEMINI_API_KEY', String(apiKey).trim());
    savedEnvFile = envFilePath;
  }

  return {
    skipped: false,
    configPath: resolvedConfig,
    backupPath,
    mcpServerPath: path.resolve(mcpServerPath),
    savedEnvFile,
  };
}

function runMcpSelfTest(mcpServerPath) {
  const input =
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) +
    '\n' +
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'check_pipeline_health', arguments: { probe_server: true } },
    }) +
    '\n';
  const proc = spawnSync(process.execPath, [mcpServerPath], {
    input,
    encoding: 'utf-8',
    timeout: 15_000,
  });
  if (proc.status !== 0) {
    return { ok: false, error: proc.stderr || `Exit code ${proc.status}` };
  }
  const lines = proc.stdout
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const initResp = lines.find((x) => x.id === 1);
  const healthResp = lines.find((x) => x.id === 2);
  let healthData = null;
  try {
    healthData = JSON.parse(healthResp?.result?.content?.[0]?.text || 'null');
  } catch {}
  return {
    ok: Boolean(initResp?.result?.serverInfo?.version),
    version: initResp?.result?.serverInfo?.version || 'unknown',
    health: healthData,
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const opts = parseArgs(process.argv);
  try {
    const res = configureOpenCode({
      configPath: opts.configPath,
      mcpServerPath: MCP_SERVER_PATH,
      serverUrl: opts.serverUrl,
      apiKey: opts.apiKey,
      ifExists: opts.ifExists,
    });

    if (res.skipped) {
      process.exit(0);
    }

    console.log('===============================================================');
    console.log('  تم ربط books-word-converter مع OpenCode بنجاح!');
    console.log('===============================================================');
    console.log(`ملف الإعدادات:  ${res.configPath}`);
    if (res.backupPath) console.log(`نسخة احتياطية:  ${res.backupPath}`);
    console.log(`مسار خادم MCP:  ${res.mcpServerPath}`);
    if (res.savedEnvFile) {
      console.log(`ملف المفتاح:    ${res.savedEnvFile} (محمي محلياً)`);
    }

    if (!opts.skipSelfTest) {
      const check = runMcpSelfTest(MCP_SERVER_PATH);
      if (check.ok) {
        console.log(`\nفحص الجاهزية (MCP v${check.version}):`);
        console.log(
          `- الاتصال بخادم الموقع المجاني: ${
            check.health?.remoteServerReachable
              ? 'متصل وجاهز تلقائياً بدون مفتاح!'
              : check.health?.remoteServerStatus || 'غير متاح'
          }`
        );
        if (check.health?.geminiApiKeyConfigured) {
          console.log(`- مفتاح Gemini احتياطي (اختياري): مفعّل (${check.health.geminiApiKeySource})`);
        }
      }
    }

    console.log('\nالخطوة الأخيرة: أعد فتح/تحميل OpenCode واطلب منه تحويل أي كتاب أو مجلد تلقائياً.');
  } catch (err) {
    console.error(`[setup-opencode] خطأ: ${err.message}`);
    process.exit(1);
  }
}
