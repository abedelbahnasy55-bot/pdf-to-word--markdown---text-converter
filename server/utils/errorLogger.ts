import crypto from "crypto";
import { protectDiagramBlocks, restoreDiagramBlocks } from "../../shared/diagramCore.js";

/**
 * Generates a short opaque correlation ID for server-side error logs.
 * Returned to clients only as an opaque reference — never internal details.
 */
export function generateErrorId(): string {
  return `err_${crypto.randomBytes(6).toString("hex")}`;
}

/**
 * Records full internal error diagnostics exclusively in server logs.
 * Never returns internal stack traces, file paths, keys, or provider errors to users.
 */
export function logServerError(
  scope: string,
  err: unknown,
  context?: Record<string, unknown>
): string {
  const errorId = generateErrorId();
  const timestamp = new Date().toISOString();
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err ?? "Unknown error");
  const stack = err instanceof Error ? err.stack : undefined;

  const payload = {
    errorId,
    timestamp,
    scope,
    message,
    ...(context ? { context } : {}),
    ...(stack ? { stack } : {}),
  };

  console.error(`[SERVER_ERROR][${scope}][${errorId}]`, JSON.stringify(payload));
  return errorId;
}

/**
 * Patterns that indicate a leaked internal/system/provider error string that must NEVER
 * reach end users in API responses or persisted job statuses.
 */
const INTERNAL_LEAK_RE =
  /(?:ECONN|ENOENT|EACCES|EISDIR|EMFILE|ETIMEDOUT|ENOTFOUND|SQLITE|POSTGRES|TypeError|ReferenceError|SyntaxError|RangeError|at\s+\S+\s+\(|\/app\/|\/usr\/|node_modules|stack|API_KEY|GEMINI_API_KEY|Bearer\s+|AIza[0-9A-Za-z_-]{20,}|generativelanguage\.googleapis|PERMISSION_DENIED|UNAUTHENTICATED|INVALID_ARGUMENT|RESOURCE_EXHAUSTED|INTERNAL|status\s*[:=]\s*5\d\d|fetch failed|socket hang up)/i;

/**
 * Safe Arabic fallback mapper for client-facing responses.
 * Preserves only concise, explicitly user-friendly Arabic validation messages.
 */
export function toSafeClientError(
  err: unknown,
  fallbackArabic = "حدث خطأ غير متوقع أثناء معالجة الطلب. يرجى المحاولة مرة أخرى."
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";

  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 260) {
    return fallbackArabic;
  }

  if (INTERNAL_LEAK_RE.test(trimmed)) {
    return fallbackArabic;
  }

  // Detect rate-limit / quota conditions cleanly without exposing provider internals
  if (/429|quota|rate\s*limit|too\s+many\s+requests/i.test(trimmed)) {
    return "الخدمة تشهد ضغطاً مرتفعاً حالياً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.";
  }

  // Only pass through clean Arabic user-facing validation messages (no Latin stack/error codes)
  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);
  const hasSuspiciousPathOrCode = /[\\/<>{}]|https?:\/\/|\bError:\b/i.test(trimmed);
  if (hasArabic && !hasSuspiciousPathOrCode) {
    return trimmed;
  }

  return fallbackArabic;
}

/**
 * Validates and sanitizes Markdown output before returning it to clients or exporting it.
 * Strips dangerous HTML vectors (script/iframe/object/embed/style/form/event handlers/javascript URIs)
 * while strictly preserving safe editorial inline markup (<u>, <mark>, <sup>, <sub>, <s>, <ins>).
 */
export function sanitizeMarkdownOutput(markdown: string): string {
  if (typeof markdown !== "string" || !markdown) return "";

  // Strictly sanitize & protect fenced ```diagram-svg``` blocks and safe raster data URIs
  // before running general HTML stripping so clean vector/cropped diagrams survive intact.
  const { masked, vault } = protectDiagramBlocks(markdown);

  const sanitized = masked
      // Remove dangerous paired HTML containers completely (including inner code)
      .replace(
        /<(script|iframe|object|embed|applet|style|form|textarea|select|button|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi,
        ""
      )
      // Remove self-closing / unclosed dangerous tags
      .replace(
        /<\/?(?:script|iframe|object|embed|applet|style|form|input|textarea|select|button|meta|link|base|svg|math|img|video|audio|source|details|marquee)\b[^>]*>/gi,
        ""
      )
      // Strip inline event handlers (quoted or unquoted) from any remaining HTML tag
      .replace(
        /(<[a-z][^>]*?)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
        "$1"
      )
      // Strip attributes on surviving safe editorial tags (e.g. <u onclick="..."> -> <u>)
      .replace(
        /<(u|mark|sup|sub|s|ins|del|b|i|em|strong|br|hr)\b[^>]*>/gi,
        (_match, tag: string) => `<${tag.toLowerCase()}>`
      )
      // Neutralize javascript:, vbscript:, and data:text/html links in Markdown or HTML
      .replace(
        /(\]\(\s*)(?:javascript|vbscript|data\s*:\s*text\/html)\s*:[^)]*(\))/gi,
        "$1#$2"
      )
      .replace(
        /(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]*)/gi,
        '$1="#"'
      )
      // Strip invalid XML 1.0 control chars (preserving \t, \n, \r)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");

  return restoreDiagramBlocks(sanitized, vault);
}

/**
 * Validates uploaded binary magic bytes against claimed MIME type / extension.
 * Prevents disguised payloads (e.g. HTML/JS renamed to .pdf or .png).
 */
export function validateUploadedFileSignature(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): { valid: boolean; detectedMime?: string; error?: string } {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return { valid: false, error: "الملف فارغ أو تالف ولا يمكن معالجته." };
  }

  const head = buffer.subarray(0, 16);
  const lowerName = (fileName || "").toLowerCase();
  const lowerMime = (mimeType || "").toLowerCase();

  // PDF: "%PDF-" anywhere within first 1024 bytes (some PDFs have BOM/header prefix)
  const pdfWindow = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  const isPdfMagic = pdfWindow.includes("%PDF-");

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPngMagic =
    head.length >= 8 &&
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47 &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a;

  // JPEG: FF D8 FF
  const isJpegMagic = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;

  // WEBP: "RIFF" .... "WEBP"
  const isWebpMagic =
    head.length >= 12 &&
    head.subarray(0, 4).toString("ascii") === "RIFF" &&
    head.subarray(8, 12).toString("ascii") === "WEBP";

  // GIF: "GIF87a" or "GIF89a"
  const isGifMagic =
    head.length >= 6 &&
    (head.subarray(0, 6).toString("ascii") === "GIF87a" ||
      head.subarray(0, 6).toString("ascii") === "GIF89a");

  // BMP: "BM"
  const isBmpMagic = head[0] === 0x42 && head[1] === 0x4d;

  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) {
    if (!isPdfMagic) {
      return {
        valid: false,
        error: "الملف المرفوع ليس ملف PDF صالحاً. يرجى التحقق من الملف وإعادة المحاولة.",
      };
    }
    return { valid: true, detectedMime: "application/pdf" };
  }

  if (isPdfMagic) return { valid: true, detectedMime: "application/pdf" };
  if (isPngMagic) return { valid: true, detectedMime: "image/png" };
  if (isJpegMagic) return { valid: true, detectedMime: "image/jpeg" };
  if (isWebpMagic) return { valid: true, detectedMime: "image/webp" };
  if (isGifMagic) return { valid: true, detectedMime: "image/gif" };
  if (isBmpMagic) return { valid: true, detectedMime: "image/bmp" };

  return {
    valid: false,
    error: "صيغة الملف غير مدعومة أو تالفة. الصيغ المدعومة هي PDF والصور القياسية (PNG, JPG, WEBP).",
  };
}

/**
 * Extracts a normalized client IP using Express trust-proxy aware req.ip.
 */
export function extractClientIp(req: {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}
