import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AdminAuthManager,
  verifyGoogleFirebaseIdToken,
  type PersistedAdminAuth,
} from '../server/adminAuth';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'admin-vault-test-'));
}

function signTestJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKeyPem: string
): string {
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${payloadB64}`);
  signer.end();
  const sigB64 = signer.sign(privateKeyPem).toString('base64url');
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

async function startTestServer(adminAuth: AdminAuthManager) {
  const app = express();
  app.use(express.json());
  adminAuth.registerRoutes(app);
  app.get('/api/admin/protected-ping', adminAuth.requireAdminMiddleware(), (_req, res) => {
    res.json({ ok: true });
  });
  const server = await new Promise<import('http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const cleanupDirs: string[] = [];

afterEach(() => {
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('AdminAuthManager persistent cloud vault & Firebase ID token verification', () => {
  it('cryptographically verifies RS256 Firebase ID tokens and rejects tampered, expired, unverified, or non-owner tokens', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const projectId = 'spherical-tenure-fklwk';
    const ownerEmail = 'abedelbahnasy55@gmail.com';
    const allowedEmails = new Set([ownerEmail]);
    const certs = { 'test-kid-1': publicKey };
    const nowSec = Math.floor(Date.now() / 1000);

    const validToken = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'uid-owner-123',
        iat: nowSec - 10,
        exp: nowSec + 3600,
        email: 'AbedElBahnasy55@gmail.com',
        email_verified: true,
      },
      privateKey
    );

    const verified = await verifyGoogleFirebaseIdToken(validToken, projectId, allowedEmails, certs);
    expect(verified).toEqual({ uid: 'uid-owner-123', email: ownerEmail });

    // Non-owner email rejected
    const wrongEmailToken = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'uid-stranger',
        iat: nowSec - 10,
        exp: nowSec + 3600,
        email: 'intruder@example.com',
        email_verified: true,
      },
      privateKey
    );
    expect(await verifyGoogleFirebaseIdToken(wrongEmailToken, projectId, allowedEmails, certs)).toBeNull();

    // Unverified email rejected
    const unverifiedToken = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'uid-owner-123',
        iat: nowSec - 10,
        exp: nowSec + 3600,
        email: ownerEmail,
        email_verified: false,
      },
      privateKey
    );
    expect(await verifyGoogleFirebaseIdToken(unverifiedToken, projectId, allowedEmails, certs)).toBeNull();

    // Expired token rejected
    const expiredToken = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'uid-owner-123',
        iat: nowSec - 7200,
        exp: nowSec - 60,
        email: ownerEmail,
        email_verified: true,
      },
      privateKey
    );
    expect(await verifyGoogleFirebaseIdToken(expiredToken, projectId, allowedEmails, certs)).toBeNull();

    // Tampered payload rejected
    const parts = validToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'uid-tampered',
        iat: nowSec - 10,
        exp: nowSec + 3600,
        email: ownerEmail,
        email_verified: true,
      })
    ).toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
    expect(await verifyGoogleFirebaseIdToken(tamperedToken, projectId, allowedEmails, certs)).toBeNull();
  });

  it('survives a simulated Cloud Run ephemeral disk wipe by restoring the saved password vault', async () => {
    const dir1 = makeTempDir();
    const dir2 = makeTempDir();
    cleanupDirs.push(dir1, dir2);

    const mockVerifier = async (token: string) =>
      token === 'valid-owner-token' ? { uid: 'owner-uid', email: 'abedelbahnasy55@gmail.com' } : null;

    // Container 1: Owner sets password once
    const admin1 = new AdminAuthManager(dir1, { verifyFirebaseIdToken: mockVerifier });
    const srv1 = await startTestServer(admin1);
    let savedVault: PersistedAdminAuth | null = null;

    try {
      const setupRes = await fetch(`${srv1.baseUrl}/api/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'MySuperSecurePassword!2026' }),
      });
      expect(setupRes.status).toBe(200);
      const setupJson = await setupRes.json();
      expect(setupJson.authenticated).toBe(true);
      expect(setupJson.vaultRecord).toBeTruthy();
      savedVault = setupJson.vaultRecord;

      // Unauthenticated vault access must be rejected
      const unauthVaultRes = await fetch(`${srv1.baseUrl}/api/admin/auth/vault`);
      expect(unauthVaultRes.status).toBe(401);

      // Authenticated vault access succeeds
      const authVaultRes = await fetch(`${srv1.baseUrl}/api/admin/auth/vault`, {
        headers: { 'x-admin-session': setupJson.adminToken },
      });
      expect(authVaultRes.status).toBe(200);
      const authVaultJson = await authVaultRes.json();
      expect(authVaultJson.vaultRecord.passwordHash).toBe(savedVault?.passwordHash);
    } finally {
      await srv1.close();
    }

    // Container 2: Fresh ephemeral disk (simulating Cloud Run restart)
    const admin2 = new AdminAuthManager(dir2, { verifyFirebaseIdToken: mockVerifier });
    const srv2 = await startTestServer(admin2);

    try {
      const beforeStatus = await (await fetch(`${srv2.baseUrl}/api/admin/auth/status`)).json();
      expect(beforeStatus.configured).toBe(false);

      // Non-owner cannot restore vault
      const forbiddenRestore = await fetch(`${srv2.baseUrl}/api/admin/auth/restore-vault`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'bad-token', vault: savedVault }),
      });
      expect(forbiddenRestore.status).toBe(403);

      // Owner restores vault from Firestore
      const restoreRes = await fetch(`${srv2.baseUrl}/api/admin/auth/restore-vault`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'valid-owner-token', vault: savedVault }),
      });
      expect(restoreRes.status).toBe(200);
      const restoreJson = await restoreRes.json();
      expect(restoreJson.configured).toBe(true);
      expect(restoreJson.hydrated).toBe(true);

      // Original password now logs in cleanly without first-run setup!
      const loginRes = await fetch(`${srv2.baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'MySuperSecurePassword!2026' }),
      });
      expect(loginRes.status).toBe(200);
      const loginJson = await loginRes.json();
      expect(loginJson.authenticated).toBe(true);
    } finally {
      await srv2.close();
    }
  });

  it('allows verified Google owner login directly on a fresh container even before any local password exists', async () => {
    const dir = makeTempDir();
    cleanupDirs.push(dir);

    const admin = new AdminAuthManager(dir, {
      verifyFirebaseIdToken: async (token) =>
        token === 'valid-owner-token' ? { uid: 'owner-uid', email: 'abedelbahnasy55@gmail.com' } : null,
    });
    const srv = await startTestServer(admin);

    try {
      const fbRes = await fetch(`${srv.baseUrl}/api/admin/auth/firebase-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'valid-owner-token' }),
      });
      expect(fbRes.status).toBe(200);
      const fbJson = await fbRes.json();
      expect(fbJson.authenticated).toBe(true);
      expect(typeof fbJson.adminToken).toBe('string');

      // Protected admin route accepts the Google owner session token
      const pingRes = await fetch(`${srv.baseUrl}/api/admin/protected-ping`, {
        headers: { 'x-admin-session': fbJson.adminToken },
      });
      expect(pingRes.status).toBe(200);
    } finally {
      await srv.close();
    }
  });
});
