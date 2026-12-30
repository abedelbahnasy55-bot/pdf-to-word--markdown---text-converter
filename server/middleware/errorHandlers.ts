import type express from "express";
import { logServerError } from "../utils/errorLogger.js";

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  return proto.split(",")[0]?.trim() === "https";
}

function getRequestHost(req: express.Request): string {
  const forwardedHost = req.headers["x-forwarded-host"];
  if (typeof forwardedHost === "string" && forwardedHost.trim()) {
    return forwardedHost.split(",")[0].trim().toLowerCase();
  }
  return String(req.headers.host || "").trim().toLowerCase();
}

/**
 * Strict origin allowlist for credentialed CORS requests.
 * Permits same-host origins, AI Studio / Cloud Run deployment domains, explicit ALLOWED_ORIGINS,
 * and localhost during non-production development. Rejects arbitrary third-party origins.
 */
export function isAllowedCorsOrigin(origin: string, req: express.Request): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }

  const originHost = parsed.host.toLowerCase();
  const originHostname = parsed.hostname.toLowerCase();
  const requestHost = getRequestHost(req);

  // Same-origin (exact host match)
  if (requestHost && originHost === requestHost) {
    return true;
  }

  // Explicitly configured origins via ALLOWED_ORIGINS (comma-separated)
  const envAllowed = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (envAllowed.includes(origin.toLowerCase()) || envAllowed.includes(originHost)) {
    return true;
  }

  // Trusted Google AI Studio & Cloud Run preview/published origins
  if (
    parsed.protocol === "https:" &&
    (originHostname === "aistudio.google.com" ||
      originHostname.endsWith(".ai.studio") ||
      originHostname.endsWith(".run.app") ||
      originHostname.endsWith(".googleusercontent.com"))
  ) {
    return true;
  }

  // Local development origins
  if (
    process.env.NODE_ENV !== "production" &&
    (originHostname === "localhost" || originHostname === "127.0.0.1")
  ) {
    return true;
  }

  return false;
}

/**
 * Baseline HTTP hardening headers for responses served by the backend.
 * Includes HTTPS HSTS, Permissions-Policy, nosniff, Referrer-Policy, and iframe-compatible CSP frame-ancestors.
 */
export function securityHeadersMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader(
    "Content-Security-Policy",
    "frame-ancestors 'self' https://aistudio.google.com https://*.ai.studio https://*.google.com"
  );
  if (isHttpsRequest(req)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}

/**
 * Hardened CORS middleware for /api/* routes.
 * Only reflects Access-Control-Allow-Origin + Access-Control-Allow-Credentials for allowlisted origins.
 */
export function apiCorsMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");

  if (typeof origin === "string" && origin.trim()) {
    const cleanOrigin = origin.trim();
    if (isAllowedCorsOrigin(cleanOrigin, req)) {
      res.setHeader("Access-Control-Allow-Origin", cleanOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    // Disallowed third-party origins receive NO Access-Control-Allow-Origin or credentials reflection
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Requested-With, Accept, Origin, X-Team-Session, X-Admin-Session, X-Client-Session, X-Client-Id, X-Client-Device, X-Telemetry-Managed"
  );
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
}

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Cross-site request guard for cookie-authenticated state-changing endpoints.
 * Permits requests with no Origin header (same-origin navigation, server-to-server, CLI/MCP)
 * and rejects cross-origin mutations whose Origin fails the strict allowlist.
 */
export function csrfOriginGuardMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !origin.trim()) {
    next();
    return;
  }
  if (isAllowedCorsOrigin(origin.trim(), req)) {
    next();
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(403).json({
    success: false,
    error: "تم رفض الطلب لحماية أمان الجلسة (مصدر الطلب غير مصرّح به).",
    code: "ORIGIN_FORBIDDEN",
  });
}

/**
 * Unified Express body-parser & payload-size error handler (prevents raw HTML 413 / 400 errors).
 */
export function payloadAndSyntaxErrorHandler(
  err: any,
  _req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!err) {
    next();
    return;
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (err.type === "entity.too.large" || err.status === 413) {
    res.status(413).json({
      success: false,
      error: "حجم الحزمة كبير جداً.",
      isPayloadTooLarge: true,
      isRateLimit: false,
      isUnavailable: false,
    });
    return;
  }

  if (err instanceof SyntaxError || err.status === 400) {
    res.status(400).json({
      success: false,
      error: "استجابة غير صالحة: تنسيق بيانات الطلب غير صحيح.",
    });
    return;
  }

  next(err);
}

/**
 * 404 handler for all /api/* routes (ensures API callers never receive Vite SPA HTML).
 */
export function apiNotFoundHandler(_req: express.Request, res: express.Response): void {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(404).json({
    success: false,
    error: "المسار المطلوب غير موجود.",
    code: "NOT_FOUND",
  });
}

/**
 * Global Express error handler for all /api routes.
 * Records full details exclusively in server logs and returns a sanitized message + opaque requestId.
 */
export function apiUnhandledErrorHandler(
  err: any,
  req: express.Request,
  res: express.Response,
  _next: express.NextFunction
): void {
  const errorId = logServerError("api.unhandled", err, {
    method: req.method,
    path: req.path,
  });
  const rawStatus = Number(err?.status || err?.statusCode || 500);
  const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(status).json({
    success: false,
    error:
      status === 400
        ? "تنسيق بيانات الطلب غير صالح."
        : status === 401
          ? "يتطلب هذا الإجراء تسجيل الدخول أولاً."
          : status === 403
            ? "غير مصرح لك بتنفيذ هذا الإجراء."
            : "حدث خطأ غير متوقع أثناء معالجة الطلب. يرجى المحاولة مرة أخرى.",
    code: status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
    requestId: errorId,
  });
}

