import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { Express, Request, Response, NextFunction } from "express";
import { extractClientIp, logServerError } from "./utils/errorLogger.js";

const ADMIN_SESSION_COOKIE = "studio_admin_session";
const ADMIN_SESSION_HEADER = "x-admin-session";
const ADMIN_AUTH_FILE = "admin_auth.json";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MIN_PASSWORD_LENGTH = 8;
const DEFAULT_OWNER_EMAIL = "abedelbahnasy55@gmail.com";
const GOOGLE_SECURETOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export interface PersistedAdminAuth {
  salt: string;
  passwordHash: string;
  sessionVersion: number;
  updatedAt: number;
}

export interface VerifiedFirebaseAdmin {
  uid: string;
  email: string;
}

export interface AdminAuthManagerOptions {
  firebaseProjectId?: string;
  allowedOwnerEmails?: string[];
  verifyFirebaseIdToken?: (idToken: string) => Promise<VerifiedFirebaseAdmin | null>;
}

interface AttemptState {
  count: number;
  resetAt: number;
}

interface CachedGoogleCerts {
  certs: Record<string, string>;
  fetchedAt: number;
  expiresAt: number;
}

let cachedGoogleCerts: CachedGoogleCerts | null = null;

function readConfiguredFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8")) as { projectId?: string };
      if (typeof parsed.projectId === "string" && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // fallback below
  }
  return "spherical-tenure-fklwk";
}

function readAllowedOwnerEmails(override?: string[]): Set<string> {
  const emails = new Set<string>([DEFAULT_OWNER_EMAIL]);
  const envList = (process.env.ADMIN_OWNER_EMAILS || "").split(",");
  for (const item of envList) {
    const normalized = item.trim().toLowerCase();
    if (normalized) emails.add(normalized);
  }
  if (Array.isArray(override)) {
    for (const item of override) {
      const normalized = String(item || "").trim().toLowerCase();
      if (normalized) emails.add(normalized);
    }
  }
  return emails;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, "base64url").toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedGoogleCerts &&
    cachedGoogleCerts.expiresAt > now &&
    Object.keys(cachedGoogleCerts.certs).length > 0
  ) {
    return cachedGoogleCerts.certs;
  }
  if (forceRefresh && cachedGoogleCerts && now - cachedGoogleCerts.fetchedAt < 60_000) {
    return cachedGoogleCerts.certs;
  }

  try {
    const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return cachedGoogleCerts?.certs ?? null;
    const certs = (await res.json()) as Record<string, string>;
    if (!certs || typeof certs !== "object") return cachedGoogleCerts?.certs ?? null;

    let ttlMs = 3600 * 1000;
    const cacheControl = res.headers.get("cache-control") || "";
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    if (maxAgeMatch) {
      const parsedSec = Number(maxAgeMatch[1]);
      if (Number.isFinite(parsedSec) && parsedSec > 60) {
        ttlMs = Math.min(parsedSec * 1000, 6 * 3600 * 1000);
      }
    }

    cachedGoogleCerts = {
      certs,
      fetchedAt: now,
      expiresAt: now + ttlMs,
    };
    return certs;
  } catch (err) {
    logServerError("adminAuth.fetchGooglePublicCerts", err);
    return cachedGoogleCerts?.certs ?? null;
  }
}

export async function verifyGoogleFirebaseIdToken(
  idToken: string,
  expectedProjectId: string,
  allowedEmails: Set<string>,
  certsOverride?: Record<string, string>
): Promise<VerifiedFirebaseAdmin | null> {
  if (!idToken || typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== expectedProjectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) return null;
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) return null;
  if (payload.email_verified !== true || typeof payload.email !== "string") return null;

  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!allowedEmails.has(normalizedEmail)) return null;

  let certs = certsOverride ?? (await fetchGooglePublicCerts(false));
  let certPem = certs?.[header.kid];
  if (!certPem && !certsOverride) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs?.[header.kid];
  }
  if (!certPem) return null;

  try {
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(sigB64, "base64url");
    if (!verifier.verify(certPem, signature)) return null;
    return {
      uid: payload.sub,
      email: normalizedEmail,
    };
  } catch (err) {
    logServerError("adminAuth.verifyGoogleFirebaseIdToken", err);
    return null;
  }
}

function isValidVaultCandidate(candidate: unknown): candidate is PersistedAdminAuth {
  if (!candidate || typeof candidate !== "object") return false;
  const c = candidate as Record<string, unknown>;
  return (
    typeof c.salt === "string" &&
    c.salt.length >= 16 &&
    c.salt.length <= 128 &&
    /^[a-fA-F0-9]+$/.test(c.salt) &&
    typeof c.passwordHash === "string" &&
    c.passwordHash.length >= 64 &&
    c.passwordHash.length <= 256 &&
    /^[a-fA-F0-9]+$/.test(c.passwordHash) &&
    typeof c.sessionVersion === "number" &&
    Number.isInteger(c.sessionVersion) &&
    c.sessionVersion >= 1 &&
    c.sessionVersion <= 1_000_000 &&
    typeof c.updatedAt === "number" &&
    Number.isFinite(c.updatedAt) &&
    c.updatedAt > 0
  );
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (proto.includes("https")) return true;
  const origin = String(req.headers.origin || "").toLowerCase();
  if (origin.startsWith("https://")) return true;
  return process.env.NODE_ENV === "production";
}

function buildCookieHeader(req: Request, value: string, maxAgeSeconds: number): string {
  const secure = isSecureRequest(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSeconds}`,
    secure ? "SameSite=None" : "SameSite=Lax",
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  return parts.join("; ");
}

export class AdminAuthManager {
  private readonly storeDir: string;
  private readonly authFilePath: string;
  private readonly signingSecret: string;
  private readonly firebaseProjectId: string;
  private readonly allowedOwnerEmails: Set<string>;
  private readonly customFirebaseVerifier?: (idToken: string) => Promise<VerifiedFirebaseAdmin | null>;
  private readonly attempts = new Map<string, AttemptState>();
  private state: PersistedAdminAuth | null = null;

  constructor(storeDir = path.join(process.cwd(), ".jobs"), options?: AdminAuthManagerOptions) {
    this.storeDir = storeDir;
    this.authFilePath = path.join(storeDir, ADMIN_AUTH_FILE);
    this.firebaseProjectId = options?.firebaseProjectId || readConfiguredFirebaseProjectId();
    this.allowedOwnerEmails = readAllowedOwnerEmails(options?.allowedOwnerEmails);
    this.customFirebaseVerifier = options?.verifyFirebaseIdToken;
    fs.mkdirSync(storeDir, { recursive: true });
    this.signingSecret = this.loadOrCreateSigningSecret();
    this.loadState();
  }

  private loadOrCreateSigningSecret(): string {
    if (process.env.ADMIN_AUTH_SECRET && process.env.ADMIN_AUTH_SECRET.trim().length >= 16) {
      return process.env.ADMIN_AUTH_SECRET.trim();
    }
    const secretFile = path.join(this.storeDir, ".admin_auth_secret");
    try {
      if (fs.existsSync(secretFile)) {
        const existing = fs.readFileSync(secretFile, "utf8").trim();
        if (existing.length >= 32) return existing;
      }
      const created = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(secretFile, created, { mode: 0o600 });
      return created;
    } catch {
      return crypto.randomBytes(32).toString("hex");
    }
  }

  private loadState(): void {
    try {
      if (fs.existsSync(this.authFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.authFilePath, "utf8")) as PersistedAdminAuth;
        if (parsed && typeof parsed.salt === "string" && typeof parsed.passwordHash === "string") {
          this.state = {
            salt: parsed.salt,
            passwordHash: parsed.passwordHash,
            sessionVersion: typeof parsed.sessionVersion === "number" ? parsed.sessionVersion : 1,
            updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
          };
          return;
        }
      }
    } catch (err) {
      logServerError("adminAuth.loadState", err);
    }

    // Seed from environment variable if provided
    const envCode = (process.env.ADMIN_ACCESS_CODE || "").trim();
    if (envCode.length >= MIN_PASSWORD_LENGTH) {
      this.setPasswordInternal(envCode);
    }
  }

  private persistState(): void {
    if (!this.state) return;
    try {
      fs.mkdirSync(this.storeDir, { recursive: true });
      const tmp = `${this.authFilePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.authFilePath);
    } catch (err) {
      logServerError("adminAuth.persistState", err);
    }
  }

  private setPasswordInternal(rawPassword: string): void {
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPasswordScrypt(rawPassword, salt);
    this.state = {
      salt,
      passwordHash,
      sessionVersion: (this.state?.sessionVersion ?? 0) + 1,
      updatedAt: Date.now(),
    };
    this.persistState();
  }

  public exportVaultState(): PersistedAdminAuth | null {
    if (!this.state) return null;
    return {
      salt: this.state.salt,
      passwordHash: this.state.passwordHash,
      sessionVersion: this.state.sessionVersion,
      updatedAt: this.state.updatedAt,
    };
  }

  public hydrateVaultState(candidate: unknown, force = false): boolean {
    if (!isValidVaultCandidate(candidate)) return false;
    if (
      !force &&
      this.state &&
      this.state.updatedAt >= candidate.updatedAt &&
      this.state.sessionVersion >= candidate.sessionVersion
    ) {
      return false;
    }
    this.state = {
      salt: candidate.salt,
      passwordHash: candidate.passwordHash,
      sessionVersion: candidate.sessionVersion,
      updatedAt: candidate.updatedAt,
    };
    this.persistState();
    return true;
  }

  public async verifyFirebaseOwnerIdToken(idToken: string): Promise<VerifiedFirebaseAdmin | null> {
    if (this.customFirebaseVerifier) {
      return this.customFirebaseVerifier(idToken);
    }
    return verifyGoogleFirebaseIdToken(idToken, this.firebaseProjectId, this.allowedOwnerEmails);
  }

  public isConfigured(): boolean {
    const envCode = (process.env.ADMIN_ACCESS_CODE || "").trim();
    return Boolean(this.state || envCode.length >= MIN_PASSWORD_LENGTH);
  }

  public verifyPassword(candidate: string): boolean {
    if (!candidate || typeof candidate !== "string") return false;
    const trimmed = candidate.trim();
    if (!trimmed) return false;

    // Environment override always accepted if configured
    const envCode = (process.env.ADMIN_ACCESS_CODE || "").trim();
    if (envCode.length >= MIN_PASSWORD_LENGTH) {
      const envSalt = "env_admin_constant_salt_v1";
      const expected = hashPasswordScrypt(envCode, envSalt);
      const actual = hashPasswordScrypt(trimmed, envSalt);
      if (constantTimeHexEqual(expected, actual)) return true;
    }

    if (!this.state) return false;
    const candidateHash = hashPasswordScrypt(trimmed, this.state.salt);
    return constantTimeHexEqual(candidateHash, this.state.passwordHash);
  }

  public createSessionToken(kind: "pwd" | "google" = "pwd"): string {
    const prefix = kind === "google" ? "admg" : "adm";
    const version = kind === "google" ? 1 : (this.state?.sessionVersion ?? 1);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const nonce = crypto.randomBytes(8).toString("hex");
    const payload = `${prefix}.${version}.${expiresAt}.${nonce}`;
    const sig = crypto.createHmac("sha256", this.signingSecret).update(payload).digest("hex");
    return `${payload}.${sig}`;
  }

  public verifySessionToken(token: string | undefined): boolean {
    if (!token || typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 5) return false;
    const [prefix, versionStr, expiresStr, nonce, sig] = parts;
    if ((prefix !== "adm" && prefix !== "admg") || !nonce || !sig) return false;

    const version = Number(versionStr);
    const expiresAt = Number(expiresStr);
    if (!Number.isFinite(version) || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      return false;
    }

    if (prefix === "adm") {
      if (!this.isConfigured()) return false;
      const expectedVersion = this.state?.sessionVersion ?? 1;
      if (version !== expectedVersion) return false;
    } else if (version !== 1) {
      return false;
    }

    const payload = `${prefix}.${versionStr}.${expiresStr}.${nonce}`;
    const expectedSig = crypto.createHmac("sha256", this.signingSecret).update(payload).digest("hex");
    return constantTimeHexEqual(expectedSig, sig);
  }

  public extractToken(req: Request): string | undefined {
    const headerVal = req.headers[ADMIN_SESSION_HEADER];
    if (typeof headerVal === "string" && headerVal.trim()) {
      return headerVal.trim();
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[ADMIN_SESSION_COOKIE];
  }

  public isAuthenticated(req: Request): boolean {
    return this.verifySessionToken(this.extractToken(req));
  }

  private checkRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
    const now = Date.now();
    const rec = this.attempts.get(ip);
    if (!rec || rec.resetAt <= now) {
      return { allowed: true };
    }
    if (rec.count >= MAX_LOGIN_ATTEMPTS) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
    }
    return { allowed: true };
  }

  private recordFailure(ip: string): void {
    const now = Date.now();
    const rec = this.attempts.get(ip);
    if (!rec || rec.resetAt <= now) {
      this.attempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      rec.count += 1;
    }
  }

  private clearFailures(ip: string): void {
    this.attempts.delete(ip);
  }

  public requireAdminMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (this.isAuthenticated(req)) {
        return next();
      }
      res.status(401).json({
        error: "يتطلب هذا الإجراء تسجيل الدخول بحساب المشرف.",
        adminAuthRequired: true,
        adminConfigured: this.isConfigured(),
      });
    };
  }

  public registerRoutes(app: Express): void {
    app.get("/api/admin/auth/status", (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        configured: this.isConfigured(),
        authenticated: this.isAuthenticated(req),
      });
    });

    app.get("/api/admin/auth/vault", this.requireAdminMiddleware(), (_req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        configured: this.isConfigured(),
        vaultRecord: this.exportVaultState(),
      });
    });

    // First-run admin password setup (only permitted when no password exists yet)
    app.post("/api/admin/auth/setup", (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const limit = this.checkRateLimit(ip);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec ?? 60));
        return res.status(429).json({
          error: "تم تجاوز عدد المحاولات المسموح به. يرجى الانتظار قبل المحاولة مجدداً.",
          retryAfterSeconds: limit.retryAfterSec,
        });
      }

      if (this.isConfigured()) {
        return res.status(409).json({
          error: "كلمة مرور المشرف مُعدّة مسبقاً. يرجى تسجيل الدخول.",
          configured: true,
        });
      }

      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
        this.recordFailure(ip);
        return res.status(400).json({
          error: `يجب أن تتكون كلمة مرور المشرف من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
        });
      }

      this.setPasswordInternal(password);
      this.clearFailures(ip);
      const token = this.createSessionToken("pwd");
      res.setHeader("Set-Cookie", buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)));
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        configured: true,
        authenticated: true,
        adminToken: token,
        vaultRecord: this.exportVaultState(),
      });
    });

    app.post("/api/admin/auth/login", (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const limit = this.checkRateLimit(ip);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec ?? 60));
        return res.status(429).json({
          error: "تم قفل المحاولات مؤقتاً بسبب تكرار كلمة المرور الخاطئة. يرجى الانتظار قليلاً.",
          retryAfterSeconds: limit.retryAfterSec,
        });
      }

      if (!this.isConfigured()) {
        return res.status(409).json({
          error: "لم يتم إعداد كلمة مرور المشرف بعد. يرجى إنشاؤها أولاً.",
          configured: false,
        });
      }

      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!this.verifyPassword(password)) {
        this.recordFailure(ip);
        return res.status(401).json({
          error: "كلمة مرور المشرف غير صحيحة.",
          authenticated: false,
        });
      }

      this.clearFailures(ip);
      const token = this.createSessionToken("pwd");
      res.setHeader("Set-Cookie", buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)));
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        configured: true,
        authenticated: true,
        adminToken: token,
        vaultRecord: this.exportVaultState(),
      });
    });

    app.post("/api/admin/auth/firebase-login", async (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const limit = this.checkRateLimit(ip);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec ?? 60));
        return res.status(429).json({
          error: "تم تجاوز عدد المحاولات المسموح به. يرجى الانتظار قليلاً.",
          retryAfterSeconds: limit.retryAfterSec,
        });
      }

      const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
      if (!idToken) {
        this.recordFailure(ip);
        return res.status(400).json({ error: "رمز التحقق من Google مفقود." });
      }

      const verified = await this.verifyFirebaseOwnerIdToken(idToken);
      if (!verified) {
        this.recordFailure(ip);
        return res.status(403).json({
          error: "هذا الحساب غير مخوّل للدخول إلى لوحة المشرف. استخدم حساب المالك المعتمد.",
          authenticated: false,
        });
      }

      if (req.body?.vault) {
        this.hydrateVaultState(req.body.vault, false);
      }

      this.clearFailures(ip);
      const token = this.createSessionToken("google");
      res.setHeader("Set-Cookie", buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)));
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        ok: true,
        configured: this.isConfigured(),
        authenticated: true,
        adminToken: token,
        email: verified.email,
        vaultRecord: this.exportVaultState(),
      });
    });

    app.post("/api/admin/auth/restore-vault", async (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const limit = this.checkRateLimit(ip);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec ?? 60));
        return res.status(429).json({
          error: "تم تجاوز عدد المحاولات المسموح به.",
          retryAfterSeconds: limit.retryAfterSec,
        });
      }

      const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
      if (!idToken) {
        return res.status(400).json({ error: "رمز التحقق مفقود." });
      }

      const verified = await this.verifyFirebaseOwnerIdToken(idToken);
      if (!verified) {
        this.recordFailure(ip);
        return res.status(403).json({ error: "الحساب غير مخوّل لاستعادة إعدادات المشرف." });
      }

      const hydrated = this.hydrateVaultState(req.body?.vault, false);
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        ok: true,
        configured: this.isConfigured(),
        hydrated,
      });
    });

    app.post("/api/admin/auth/logout", (req: Request, res: Response) => {
      res.setHeader("Set-Cookie", buildCookieHeader(req, "", 0));
      res.json({ ok: true, authenticated: false });
    });

    app.post("/api/admin/auth/change-password", this.requireAdminMiddleware(), (req: Request, res: Response) => {
      const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

      if (this.isConfigured() && !this.verifyPassword(currentPassword)) {
        return res.status(401).json({ error: "كلمة المرور الحالية غير صحيحة." });
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 128) {
        return res.status(400).json({
          error: `يجب أن تتكون كلمة المرور الجديدة من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
        });
      }

      this.setPasswordInternal(newPassword);
      const token = this.createSessionToken("pwd");
      res.setHeader("Set-Cookie", buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)));
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        ok: true,
        authenticated: true,
        adminToken: token,
        vaultRecord: this.exportVaultState(),
      });
    });
  }
}
