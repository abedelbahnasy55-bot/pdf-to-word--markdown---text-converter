import {
  apiFetch,
  clearStoredAdminSessionToken,
  setStoredAdminSessionToken,
} from '../utils/apiClient';
import type { AdminVaultRecord } from '../utils/adminVaultStore';

export interface AdminAuthStatus {
  configured: boolean;
  authenticated: boolean;
}

export interface AdminAuthActionResult {
  ok: boolean;
  configured?: boolean;
  authenticated?: boolean;
  email?: string;
  vaultRecord?: AdminVaultRecord | null;
  error?: string;
  retryAfterSeconds?: number;
}

function parseVaultRecord(raw: unknown): AdminVaultRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.salt === 'string' &&
    typeof r.passwordHash === 'string' &&
    typeof r.sessionVersion === 'number' &&
    typeof r.updatedAt === 'number'
  ) {
    return {
      salt: r.salt,
      passwordHash: r.passwordHash,
      sessionVersion: r.sessionVersion,
      updatedAt: r.updatedAt,
    };
  }
  return null;
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus | null> {
  try {
    const res = await apiFetch('/api/admin/auth/status', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || typeof data.configured !== 'boolean') return null;
    return {
      configured: Boolean(data.configured),
      authenticated: Boolean(data.authenticated),
    };
  } catch {
    return null;
  }
}

export async function fetchAdminVaultRecord(): Promise<AdminVaultRecord | null> {
  try {
    const res = await apiFetch('/api/admin/auth/vault', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return parseVaultRecord(data?.vaultRecord);
  } catch {
    return null;
  }
}

export async function setupAdminPassword(password: string): Promise<AdminAuthActionResult> {
  try {
    const res = await apiFetch('/api/admin/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.authenticated) {
      if (typeof data.adminToken === 'string') {
        setStoredAdminSessionToken(data.adminToken);
      }
      return {
        ok: true,
        configured: true,
        authenticated: true,
        vaultRecord: parseVaultRecord(data?.vaultRecord),
      };
    }
    return {
      ok: false,
      configured: Boolean(data?.configured),
      authenticated: false,
      error: data?.error || 'تعذر إعداد كلمة مرور المشرف.',
      retryAfterSeconds: data?.retryAfterSeconds,
    };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم أثناء إعداد كلمة المرور.' };
  }
}

export async function loginAdmin(password: string): Promise<AdminAuthActionResult> {
  try {
    const res = await apiFetch('/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.authenticated) {
      if (typeof data.adminToken === 'string') {
        setStoredAdminSessionToken(data.adminToken);
      }
      return {
        ok: true,
        configured: true,
        authenticated: true,
        vaultRecord: parseVaultRecord(data?.vaultRecord),
      };
    }
    return {
      ok: false,
      configured: data?.configured,
      authenticated: false,
      error: data?.error || 'كلمة مرور المشرف غير صحيحة.',
      retryAfterSeconds: data?.retryAfterSeconds,
    };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم أثناء تسجيل الدخول.' };
  }
}

export async function loginAdminWithFirebase(
  idToken: string,
  vault?: AdminVaultRecord | null
): Promise<AdminAuthActionResult> {
  try {
    const res = await apiFetch('/api/admin/auth/firebase-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, vault: vault ?? undefined }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.authenticated) {
      if (typeof data.adminToken === 'string') {
        setStoredAdminSessionToken(data.adminToken);
      }
      return {
        ok: true,
        configured: Boolean(data.configured),
        authenticated: true,
        email: typeof data.email === 'string' ? data.email : undefined,
        vaultRecord: parseVaultRecord(data?.vaultRecord),
      };
    }
    return {
      ok: false,
      configured: data?.configured,
      authenticated: false,
      error: data?.error || 'تعذر التحقق من حساب المالك عبر Google.',
      retryAfterSeconds: data?.retryAfterSeconds,
    };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم أثناء تسجيل الدخول بحساب Google.' };
  }
}

export async function restoreAdminVaultOnServer(
  idToken: string,
  vault: AdminVaultRecord
): Promise<{ ok: boolean; configured?: boolean; hydrated?: boolean }> {
  try {
    const res = await apiFetch('/api/admin/auth/restore-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, vault }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false };
    return {
      ok: true,
      configured: Boolean(data?.configured),
      hydrated: Boolean(data?.hydrated),
    };
  } catch {
    return { ok: false };
  }
}

export async function logoutAdmin(): Promise<void> {
  try {
    await apiFetch('/api/admin/auth/logout', { method: 'POST' });
  } catch {
    // ignore network errors on logout
  } finally {
    clearStoredAdminSessionToken();
  }
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<AdminAuthActionResult> {
  try {
    const res = await apiFetch('/api/admin/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      if (typeof data.adminToken === 'string') {
        setStoredAdminSessionToken(data.adminToken);
      }
      return {
        ok: true,
        configured: true,
        authenticated: true,
        vaultRecord: parseVaultRecord(data?.vaultRecord),
      };
    }
    return {
      ok: false,
      error: data?.error || 'تعذر تحديث كلمة مرور المشرف.',
    };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم أثناء تحديث كلمة المرور.' };
  }
}
