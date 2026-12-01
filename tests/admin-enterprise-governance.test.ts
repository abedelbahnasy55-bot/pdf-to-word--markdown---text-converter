import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import express from 'express';
import { describe, it, expect, afterEach } from 'vitest';
import {
  GovernanceManager,
  registerGovernanceRoutes,
} from '../server/governanceManager';
import { AdminAuthManager } from '../server/adminAuth';
import {
  PRE_PUBLISH_ANONYMIZED_IP,
  PRE_PUBLISH_ARCHIVE_RECORDS,
  getPrePublishArchiveSummary,
} from '../shared/prePublishArchive';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('Pre-Publish Archive Baseline & Deduplication', () => {
  it('bundles exact 13 verified pre-publish documents totaling 1,038 pages with anonymized IPs and zero smoke tests', () => {
    const summary = getPrePublishArchiveSummary();
    expect(summary.totalFiles).toBe(13);
    expect(summary.totalPages).toBe(1038);
    expect(summary.totalWords).toBeGreaterThan(100_000);
    expect(summary.totalBytes).toBeGreaterThan(50_000_000);

    for (const rec of PRE_PUBLISH_ARCHIVE_RECORDS) {
      expect(rec.fileName).not.toMatch(/smoke-full|live_probe_test|^math\.pdf$|^test\.pdf$/i);
      expect(rec.pagesCount).toBeGreaterThan(0);
    }
  });

  it('auto-seeds pre-publish archive on fresh published containers without double-counting on repeated syncs', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-prepub-'));
    tempDirs.push(tmpRoot);

    const manager = new GovernanceManager(tmpRoot, { seedPrePublishArchive: true });
    const overview1 = manager.getAdminOverview();

    expect(overview1.summary.totalConversions).toBe(13);
    expect(overview1.summary.completedConversions).toBe(13);
    expect(overview1.summary.totalPagesConverted).toBe(1038);
    expect(overview1.summary.prePublishConversions).toBe(13);
    expect(overview1.summary.prePublishPages).toBe(1038);
    expect(overview1.summary.liveConversions).toBe(0);
    expect(overview1.summary.totalWordsConverted).toBeGreaterThan(100_000);
    expect(overview1.logs.every((l) => l.ip === PRE_PUBLISH_ANONYMIZED_IP)).toBe(true);
    expect(overview1.logs.every((l) => l.origin === 'pre_publish')).toBe(true);

    // Second sync must be 100% idempotent
    const resync = manager.syncPrePublishArchive(true);
    expect(resync.importedCount).toBe(0);
    expect(resync.taggedCount).toBe(0);

    const overview2 = manager.getAdminOverview();
    expect(overview2.summary.totalPagesConverted).toBe(1038);
    expect(overview2.logs.length).toBe(13);

    // Adding a live post-publish conversion keeps pre-publish vs live split accurate
    manager.recordConversionEvent({
      clientId: 'usr_live_1',
      ip: '198.51.100.22',
      deviceLabel: 'Chrome · Windows',
      fileName: 'اختبار مباشر جديد.pdf',
      fileSize: 512_000,
      operation: 'direct-extract',
      status: 'completed',
      pagesCount: 25,
      wordsCount: 3200,
      charsCount: 18000,
      durationMs: 2400,
    });

    const overview3 = manager.getAdminOverview();
    expect(overview3.summary.totalPagesConverted).toBe(1063);
    expect(overview3.summary.prePublishPages).toBe(1038);
    expect(overview3.summary.livePages).toBe(25);
    expect(overview3.summary.liveConversions).toBe(1);
    expect(overview3.systemHealth.prePublishBaselineCount).toBe(13);
    expect(overview3.systemHealth.prePublishBaselinePages).toBe(1038);
  });

  it('tags existing matching local logs as pre_publish without duplicating them', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-prepub-dedup-'));
    tempDirs.push(tmpRoot);

    const firstRec = PRE_PUBLISH_ARCHIVE_RECORDS[0];
    const mgr = new GovernanceManager(tmpRoot, { seedPrePublishArchive: false });
    mgr.recordConversionEvent({
      clientId: 'usr_local_owner',
      ip: '198.51.100.9',
      deviceLabel: 'Chrome · Windows',
      fileName: firstRec.fileName,
      fileSize: firstRec.fileSize,
      operation: firstRec.operation,
      status: 'completed',
      pagesCount: firstRec.pagesCount,
      wordsCount: firstRec.wordsCount,
      charsCount: firstRec.charsCount,
      durationMs: firstRec.durationMs,
      startedAt: firstRec.startedAt + 2000,
      completedAt: firstRec.completedAt + 2000,
    });

    const syncRes = mgr.syncPrePublishArchive(true);
    expect(syncRes.taggedCount).toBe(1);
    expect(syncRes.importedCount).toBe(12); // Only the remaining 12 imported
    const overview = mgr.getAdminOverview();
    expect(overview.logs.length).toBe(13);
    expect(overview.summary.totalPagesConverted).toBe(1038);
  });
});

describe('Enterprise Admin Governance: Per-User Overrides, VIP Role, Global IP Blocklist & Auth Guards', () => {
  it('enforces per-user feature overrides, VIP quota bypass, custom limits, and global IP blocklist', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-enterprise-'));
    tempDirs.push(tmpRoot);

    const mgr = new GovernanceManager(tmpRoot, { seedPrePublishArchive: false });
    mgr.updateSiteControls({
      globalLimits: {
        dailyConversionQuotaPerUser: 1,
        dailyPageQuotaPerUser: 10,
        maxPagesPerConversion: 20,
      },
      blockedIps: ['203.0.113.99'],
    });

    const regularUser = {
      clientId: 'usr_regular',
      ip: '198.51.100.11',
      userAgent: 'Chrome',
      deviceLabel: 'Chrome · Windows',
      fromExplicitHeader: true,
    };
    const vipUser = {
      clientId: 'usr_vip_member',
      ip: '198.51.100.12',
      userAgent: 'Safari',
      deviceLabel: 'Safari · macOS',
      fromExplicitHeader: true,
    };
    const bannedIpVisitor = {
      clientId: 'usr_fresh_incognito',
      ip: '203.0.113.99',
      userAgent: 'Firefox',
      deviceLabel: 'Firefox · Linux',
      fromExplicitHeader: true,
    };

    mgr.touchUser(regularUser);
    mgr.touchUser(vipUser);

    // 1. Global IP blocklist immediately blocks even fresh clientIds from that IP
    const ipCheck = mgr.checkActionAllowed(bannedIpVisitor, 'convert', { fileName: 'x.pdf' });
    expect(ipCheck.allowed).toBe(false);
    expect(ipCheck.blockScope).toBe('site');
    expect(ipCheck.policy.matchedByIp).toBe(true);

    // 2. Per-user feature override disables OCR & DOCX export for regularUser only
    mgr.updateUserControls(regularUser.clientId, {
      featureOverrides: { allowOcrFallback: false, allowDocxExport: false },
      customMaxPagesPerFile: 5,
    });
    expect(mgr.checkActionAllowed(regularUser, 'ocr', { fileName: 'scan.pdf' }).allowed).toBe(false);
    expect(mgr.checkActionAllowed(regularUser, 'docx_export').allowed).toBe(false);
    expect(mgr.checkActionAllowed(regularUser, 'convert', { pagesCount: 8 }).allowed).toBe(false);
    expect(mgr.checkActionAllowed(vipUser, 'ocr', { fileName: 'scan.pdf' }).allowed).toBe(true);
    expect(mgr.checkActionAllowed(vipUser, 'docx_export').allowed).toBe(true);

    // Clearing override with null restores inheritance
    mgr.updateUserControls(regularUser.clientId, {
      featureOverrides: { allowDocxExport: null },
    });
    expect(mgr.checkActionAllowed(regularUser, 'docx_export').allowed).toBe(true);

    // 3. VIP tier bypasses global daily quota
    mgr.updateUserControls(vipUser.clientId, { role: 'vip' });
    mgr.recordConversionEvent({
      clientId: vipUser.clientId,
      ip: vipUser.ip,
      deviceLabel: vipUser.deviceLabel,
      fileName: 'big.pdf',
      operation: 'direct-extract',
      status: 'completed',
      pagesCount: 150,
    });
    expect(mgr.checkActionAllowed(vipUser, 'convert', { fileName: 'next.pdf' }).allowed).toBe(true);

    // Regular user hits daily quota after 1 conversion
    mgr.recordConversionEvent({
      clientId: regularUser.clientId,
      ip: regularUser.ip,
      deviceLabel: regularUser.deviceLabel,
      fileName: 'one.pdf',
      operation: 'direct-extract',
      status: 'completed',
      pagesCount: 12,
    });
    expect(mgr.checkActionAllowed(regularUser, 'convert', { fileName: 'two.pdf' }).blockScope).toBe('quota');
  });

  it('protects all new /api/admin/* endpoints with AdminAuthManager and executes bulk updates, JSON import, and audit logs when authenticated', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-admin-http-'));
    tempDirs.push(tmpRoot);

    const app = express();
    app.use(express.json());
    const adminAuth = new AdminAuthManager(path.join(tmpRoot, '.jobs'));
    adminAuth.registerRoutes(app);
    const gov = registerGovernanceRoutes(app, tmpRoot, adminAuth, { seedPrePublishArchive: false });

    gov.touchUser({
      clientId: 'usr_bulk_a',
      ip: '198.51.100.31',
      userAgent: 'Chrome',
      deviceLabel: 'Chrome',
      fromExplicitHeader: true,
    });
    gov.touchUser({
      clientId: 'usr_bulk_b',
      ip: '198.51.100.32',
      userAgent: 'Chrome',
      deviceLabel: 'Chrome',
      fromExplicitHeader: true,
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Setup admin password first so auth is armed
      const setupRes = await fetch(`${baseUrl}/api/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'AdminStrongPassword!2026' }),
      });
      expect(setupRes.status).toBe(200);
      const setupJson = (await setupRes.json()) as { adminToken: string };
      const adminToken = setupJson.adminToken;
      expect(adminToken).toBeTruthy();

      // Unauthenticated requests to ALL new /api/admin/* endpoints must return 401
      const unauthBulk = await fetch(`${baseUrl}/api/admin/users/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientIds: ['usr_bulk_a'], action: 'block_site' }),
      });
      expect(unauthBulk.status).toBe(401);

      const unauthImport = await fetch(`${baseUrl}/api/admin/import-logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [] }),
      });
      expect(unauthImport.status).toBe(401);

      const unauthPrepub = await fetch(`${baseUrl}/api/admin/sync-prepublish`, {
        method: 'POST',
      });
      expect(unauthPrepub.status).toBe(401);

      const unauthAudit = await fetch(`${baseUrl}/api/admin/audit-logs`, {
        method: 'DELETE',
      });
      expect(unauthAudit.status).toBe(401);

      const authHeaders = {
        'Content-Type': 'application/json',
        'X-Admin-Session': adminToken,
      };

      // Authenticated bulk action
      const bulkRes = await fetch(`${baseUrl}/api/admin/users/bulk`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          clientIds: ['usr_bulk_a', 'usr_bulk_b'],
          action: 'block_conversions',
        }),
      });
      expect(bulkRes.status).toBe(200);
      const bulkBody = (await bulkRes.json()) as any;
      expect(bulkBody.updatedCount).toBe(2);

      // Authenticated pre-publish archive sync
      const prepubRes = await fetch(`${baseUrl}/api/admin/sync-prepublish`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(prepubRes.status).toBe(200);
      const prepubBody = (await prepubRes.json()) as any;
      expect(prepubBody.importedCount).toBe(13);
      expect(prepubBody.summary.prePublishPages).toBe(1038);

      // Authenticated backup JSON import (1 new + 1 duplicate skipped)
      const importRes = await fetch(`${baseUrl}/api/admin/import-logs`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          items: [
            {
              fileName: 'مذكرة قديمة مخصصة.pdf',
              pagesCount: 44,
              wordsCount: 6100,
              startedAt: 1_794_000_000_000,
            },
            {
              fileName: 'مذكرة قديمة مخصصة.pdf',
              pagesCount: 44,
              wordsCount: 6100,
              startedAt: 1_794_000_000_000,
            },
          ],
        }),
      });
      expect(importRes.status).toBe(200);
      const importBody = (await importRes.json()) as any;
      expect(importBody.importedCount).toBe(1);
      expect(importBody.skippedCount).toBe(1);

      // Audit logs captured all actions cleanly
      const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { 'X-Admin-Session': adminToken },
      });
      const overviewBody = (await overviewRes.json()) as any;
      expect(overviewBody.adminAuditLogs.length).toBeGreaterThanOrEqual(3);
      expect(overviewBody.summary.totalPagesConverted).toBe(1082); // 1038 + 44

      // Clear audit logs
      const clearAuditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
        method: 'DELETE',
        headers: { 'X-Admin-Session': adminToken },
      });
      expect(clearAuditRes.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
