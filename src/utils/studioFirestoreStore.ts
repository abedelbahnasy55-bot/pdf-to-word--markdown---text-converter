import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type {
  DesignerTargetApp,
  PageFormatId,
  ParagraphStyleRole,
  StyleRoleOverrideInput,
} from '../../shared/docxStylingCore';

export interface SavedStylePreset {
  id: string;
  ownerUid: string;
  name: string;
  description?: string;
  baseKitId: string;
  targetApp: DesignerTargetApp;
  pageFormat: PageFormatId;
  cleanDirectFormatting: boolean;
  roleOverrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  source: 'cloud' | 'local';
  updatedAtMs: number;
}

export interface CloudWorkspaceRecord {
  id: string;
  ownerUid: string;
  fileName: string;
  operation: 'convert' | 'style' | 'numbering' | 'compile' | 'audit';
  kitId?: string;
  pagesCount: number;
  paragraphsCount: number;
  wordsCount: number;
  readinessPercent: number;
  readinessStatus: 'ready' | 'needs_attention' | 'blocked';
  createdAtMs: number;
}

export interface CloudUsageAnalyticsEvent {
  id: string;
  ownerUid: string;
  eventType:
    | 'style_applied'
    | 'template_inspected'
    | 'publish_audit'
    | 'conversion_completed'
    | 'delivery_zip_exported'
    | 'idml_exported'
    | 'batch_idml_exported'
    | 'pre_publish_autofix'
    | 'book_factory_exported'
    | 'print_proof_exported';
  kitId?: string;
  deviceClass: 'desktop' | 'tablet' | 'mobile';
  paragraphsCount: number;
  readinessPercent: number;
  durationMs: number;
  createdAtMs: number;
}

export interface BookProjectChapterMeta {
  fileName: string;
  title: string;
  paragraphsCount: number;
  readinessPercent: number;
  proofPages?: number;
}

export interface SavedBookProject {
  id: string;
  ownerUid: string;
  title: string;
  authorLine?: string;
  description?: string;
  kitId: string;
  presetId?: string;
  pageFormat: PageFormatId;
  chapters: BookProjectChapterMeta[];
  chaptersCount: number;
  latestVersion: number;
  lastReadinessPercent: number;
  source: 'cloud' | 'local';
  createdAtMs: number;
  updatedAtMs: number;
}

export type BookProjectVersionAction =
  | 'created'
  | 'chapters_updated'
  | 'style_applied'
  | 'book_factory_run'
  | 'proof_exported';

export interface SavedBookProjectVersion {
  id: string;
  ownerUid: string;
  versionNumber: number;
  note: string;
  kitId: string;
  pageFormat: PageFormatId;
  chaptersCount: number;
  readinessPercent: number;
  actionKind: BookProjectVersionAction;
  createdAtMs: number;
}

const LOCAL_PRESETS_KEY = 'pdf_studio_designer_presets_v1';
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{4,120}$/;

function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const id = `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return id.slice(0, 80);
}

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export function detectCurrentDeviceClass(): 'desktop' | 'tablet' | 'mobile' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1200) return 'tablet';
  return 'desktop';
}

export async function signInStudioWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutStudioUser(): Promise<void> {
  await signOut(auth);
}

// ============================================================================
// Local Fallback Helpers (for instant designer workflow before sign-in)
// ============================================================================

export function loadLocalStylePresets(): SavedStylePreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedStylePreset =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

function saveLocalStylePresets(presets: SavedStylePreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(presets.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================================
// Style Presets (Firestore + Local Mirror)
// ============================================================================

export async function listStylePresets(user: User | null): Promise<SavedStylePreset[]> {
  const localPresets = loadLocalStylePresets();
  if (!user?.uid) return localPresets;

  const colPath = 'style_presets';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerUid', '==', user.uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const cloudPresets: SavedStylePreset[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      let parsedOverrides: {
        roleOverrides?: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
        templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
      } = {};
      try {
        parsedOverrides = JSON.parse(String(data.overridesJson || '{}'));
      } catch {
        parsedOverrides = {};
      }
      cloudPresets.push({
        id: docSnap.id,
        ownerUid: String(data.ownerUid || user.uid),
        name: String(data.name || 'قالب بدون اسم'),
        description: typeof data.description === 'string' ? data.description : undefined,
        baseKitId: String(data.baseKitId || 'editorial_book'),
        targetApp: (data.targetApp as DesignerTargetApp) || 'both',
        pageFormat: (data.pageFormat as PageFormatId) || 'A4',
        cleanDirectFormatting: data.cleanDirectFormatting !== false,
        roleOverrides: parsedOverrides.roleOverrides || {},
        templateRoleMap: parsedOverrides.templateRoleMap,
        source: 'cloud',
        updatedAtMs: timestampToMs(data.updatedAt),
      });
    });

    const cloudIds = new Set(cloudPresets.map((p) => p.id));
    const merged = [
      ...cloudPresets,
      ...localPresets.filter((lp) => !cloudIds.has(lp.id)),
    ].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return merged;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveStylePreset(
  user: User | null,
  input: {
    id?: string;
    name: string;
    description?: string;
    baseKitId: string;
    targetApp: DesignerTargetApp;
    pageFormat: PageFormatId;
    cleanDirectFormatting: boolean;
    roleOverrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
    templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  }
): Promise<SavedStylePreset> {
  const cleanName = input.name.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('يرجى كتابة اسم واضح لقالب الستايلات.');
  }
  const cleanDesc = input.description?.trim().slice(0, 400);
  const presetId =
    input.id && SAFE_DOC_ID_RE.test(input.id) ? input.id : generateSafeDocId('preset');
  const overridesJson = JSON.stringify({
    roleOverrides: input.roleOverrides || {},
    ...(input.templateRoleMap ? { templateRoleMap: input.templateRoleMap } : {}),
  });
  if (overridesJson.length > 32768) {
    throw new Error('حجم تخصيصات القالب أكبر من الحد المسموح.');
  }

  const localEntry: SavedStylePreset = {
    id: presetId,
    ownerUid: user?.uid || 'local',
    name: cleanName,
    description: cleanDesc,
    baseKitId: input.baseKitId.slice(0, 64),
    targetApp: input.targetApp,
    pageFormat: input.pageFormat,
    cleanDirectFormatting: input.cleanDirectFormatting,
    roleOverrides: input.roleOverrides || {},
    templateRoleMap: input.templateRoleMap,
    source: user?.uid ? 'cloud' : 'local',
    updatedAtMs: Date.now(),
  };

  if (!user?.uid) {
    const existing = loadLocalStylePresets().filter((p) => p.id !== presetId);
    saveLocalStylePresets([localEntry, ...existing]);
    return localEntry;
  }

  const docPath = `style_presets/${presetId}`;
  try {
    const payload: Record<string, unknown> = {
      ownerUid: user.uid,
      name: cleanName,
      baseKitId: localEntry.baseKitId,
      targetApp: localEntry.targetApp,
      pageFormat: localEntry.pageFormat,
      cleanDirectFormatting: localEntry.cleanDirectFormatting,
      overridesJson,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanDesc) payload.description = cleanDesc;

    await setDoc(doc(db, 'style_presets', presetId), payload);
    return localEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteStylePreset(
  user: User | null,
  preset: SavedStylePreset
): Promise<void> {
  const remainingLocal = loadLocalStylePresets().filter((p) => p.id !== preset.id);
  saveLocalStylePresets(remainingLocal);

  if (!user?.uid || preset.source !== 'cloud') return;
  const docPath = `style_presets/${preset.id}`;
  try {
    await deleteDoc(doc(db, 'style_presets', preset.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// ============================================================================
// Workspace Records & Analytics Events (Firestore)
// ============================================================================

export async function recordCloudWorkspaceActivity(
  user: User | null,
  record: {
    fileName: string;
    operation: CloudWorkspaceRecord['operation'];
    kitId?: string;
    pagesCount: number;
    paragraphsCount: number;
    wordsCount: number;
    readinessPercent: number;
    readinessStatus: CloudWorkspaceRecord['readinessStatus'];
  }
): Promise<void> {
  if (!user?.uid) return;
  const recordId = generateSafeDocId('rec');
  const docPath = `workspace_records/${recordId}`;
  try {
    const payload: Record<string, unknown> = {
      ownerUid: user.uid,
      fileName: record.fileName.trim().slice(0, 240) || 'document.docx',
      operation: record.operation,
      pagesCount: Math.max(0, Math.min(50000, Math.round(record.pagesCount))),
      paragraphsCount: Math.max(0, Math.min(500000, Math.round(record.paragraphsCount))),
      wordsCount: Math.max(0, Math.min(5000000, Math.round(record.wordsCount))),
      readinessPercent: Math.max(0, Math.min(100, Math.round(record.readinessPercent))),
      readinessStatus: record.readinessStatus,
      createdAt: serverTimestamp(),
    };
    if (record.kitId) payload.kitId = record.kitId.slice(0, 64);
    await setDoc(doc(db, 'workspace_records', recordId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function listCloudWorkspaceRecords(
  user: User | null
): Promise<CloudWorkspaceRecord[]> {
  if (!user?.uid) return [];
  const colPath = 'workspace_records';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerUid', '==', user.uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const rows: CloudWorkspaceRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        id: docSnap.id,
        ownerUid: String(d.ownerUid || user.uid),
        fileName: String(d.fileName || 'document.docx'),
        operation: (d.operation as CloudWorkspaceRecord['operation']) || 'style',
        kitId: typeof d.kitId === 'string' ? d.kitId : undefined,
        pagesCount: Number(d.pagesCount || 0),
        paragraphsCount: Number(d.paragraphsCount || 0),
        wordsCount: Number(d.wordsCount || 0),
        readinessPercent: Number(d.readinessPercent || 0),
        readinessStatus: (d.readinessStatus as CloudWorkspaceRecord['readinessStatus']) || 'ready',
        createdAtMs: timestampToMs(d.createdAt),
      });
    });
    return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function recordCloudAnalyticsEvent(
  user: User | null,
  event: {
    eventType: CloudUsageAnalyticsEvent['eventType'];
    kitId?: string;
    paragraphsCount: number;
    readinessPercent: number;
    durationMs: number;
  }
): Promise<void> {
  if (!user?.uid) return;
  const eventId = generateSafeDocId('evt');
  const docPath = `usage_analytics/${eventId}`;
  try {
    const payload: Record<string, unknown> = {
      ownerUid: user.uid,
      eventType: event.eventType,
      deviceClass: detectCurrentDeviceClass(),
      paragraphsCount: Math.max(0, Math.min(500000, Math.round(event.paragraphsCount))),
      readinessPercent: Math.max(0, Math.min(100, Math.round(event.readinessPercent))),
      durationMs: Math.max(0, Math.min(36000000, Math.round(event.durationMs))),
      createdAt: serverTimestamp(),
    };
    if (event.kitId) payload.kitId = event.kitId.slice(0, 64);
    await setDoc(doc(db, 'usage_analytics', eventId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function listCloudAnalyticsEvents(
  user: User | null
): Promise<CloudUsageAnalyticsEvent[]> {
  if (!user?.uid) return [];
  const colPath = 'usage_analytics';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerUid', '==', user.uid),
      limit(60)
    );
    const snap = await getDocs(q);
    const rows: CloudUsageAnalyticsEvent[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        id: docSnap.id,
        ownerUid: String(d.ownerUid || user.uid),
        eventType: (d.eventType as CloudUsageAnalyticsEvent['eventType']) || 'style_applied',
        kitId: typeof d.kitId === 'string' ? d.kitId : undefined,
        deviceClass: (d.deviceClass as CloudUsageAnalyticsEvent['deviceClass']) || 'desktop',
        paragraphsCount: Number(d.paragraphsCount || 0),
        readinessPercent: Number(d.readinessPercent || 0),
        durationMs: Number(d.durationMs || 0),
        createdAtMs: timestampToMs(d.createdAt),
      });
    });
    return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

// ============================================================================
// Book Projects & Version History (Firestore + Local Mirror)
// ============================================================================

const LOCAL_BOOK_PROJECTS_KEY = 'pdf_studio_book_projects_v1';
const LOCAL_BOOK_VERSIONS_KEY = 'pdf_studio_book_versions_v1';

function loadLocalBookProjects(): SavedBookProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOK_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((p): p is SavedBookProject => Boolean(p && typeof p.id === 'string' && typeof p.title === 'string'))
      : [];
  } catch {
    return [];
  }
}

function saveLocalBookProjects(projects: SavedBookProject[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BOOK_PROJECTS_KEY, JSON.stringify(projects.slice(0, 40)));
  } catch {
    // ignore storage quota
  }
}

function loadLocalBookVersions(projectId: string): SavedBookProjectVersion[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOK_VERSIONS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, SavedBookProjectVersion[]>;
    return Array.isArray(map?.[projectId]) ? map[projectId] : [];
  } catch {
    return [];
  }
}

function saveLocalBookVersion(projectId: string, version: SavedBookProjectVersion): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOK_VERSIONS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SavedBookProjectVersion[]>) : {};
    const existing = Array.isArray(map[projectId]) ? map[projectId] : [];
    map[projectId] = [version, ...existing].slice(0, 30);
    window.localStorage.setItem(LOCAL_BOOK_VERSIONS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

export async function listBookProjects(user: User | null): Promise<SavedBookProject[]> {
  const local = loadLocalBookProjects();
  if (!user?.uid) return local;

  const colPath = 'book_projects';
  try {
    const q = query(collection(db, colPath), where('ownerUid', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    const cloud: SavedBookProject[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      let chapters: BookProjectChapterMeta[] = [];
      try {
        const parsed = JSON.parse(String(d.chaptersJson || '[]'));
        if (Array.isArray(parsed)) chapters = parsed;
      } catch {
        chapters = [];
      }
      cloud.push({
        id: docSnap.id,
        ownerUid: String(d.ownerUid || user.uid),
        title: String(d.title || 'مشروع بدون عنوان'),
        authorLine: typeof d.authorLine === 'string' ? d.authorLine : undefined,
        description: typeof d.description === 'string' ? d.description : undefined,
        kitId: String(d.kitId || 'editorial_book'),
        presetId: typeof d.presetId === 'string' ? d.presetId : undefined,
        pageFormat: (d.pageFormat as PageFormatId) || 'B5',
        chapters,
        chaptersCount: Number(d.chaptersCount || chapters.length),
        latestVersion: Number(d.latestVersion || 1),
        lastReadinessPercent: Number(d.lastReadinessPercent || 0),
        source: 'cloud',
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    });

    const cloudIds = new Set(cloud.map((p) => p.id));
    return [...cloud, ...local.filter((lp) => !cloudIds.has(lp.id))].sort(
      (a, b) => b.updatedAtMs - a.updatedAtMs
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveBookProject(
  user: User | null,
  input: {
    id?: string;
    title: string;
    authorLine?: string;
    description?: string;
    kitId: string;
    presetId?: string;
    pageFormat: PageFormatId;
    chapters: BookProjectChapterMeta[];
    latestVersion?: number;
    lastReadinessPercent: number;
    versionNote?: string;
    actionKind?: BookProjectVersionAction;
    existingCreatedAtMs?: number;
  }
): Promise<SavedBookProject> {
  const cleanTitle = input.title.trim().slice(0, 160);
  if (!cleanTitle) {
    throw new Error('يرجى كتابة عنوان واضح لمشروع الكتاب.');
  }
  const projectId =
    input.id && SAFE_DOC_ID_RE.test(input.id) ? input.id : generateSafeDocId('book');
  const trimmedChapters = (input.chapters || []).slice(0, 50).map((c) => ({
    fileName: String(c.fileName || 'chapter.docx').slice(0, 120),
    title: String(c.title || c.fileName || 'فصل').slice(0, 120),
    paragraphsCount: Math.max(0, Math.round(Number(c.paragraphsCount || 0))),
    readinessPercent: Math.max(0, Math.min(100, Math.round(Number(c.readinessPercent || 0)))),
    ...(c.proofPages !== undefined ? { proofPages: Math.max(0, Math.round(Number(c.proofPages || 0))) } : {}),
  }));

  const chaptersJson = JSON.stringify(trimmedChapters);
  if (chaptersJson.length > 16384) {
    throw new Error('بيانات فصول المشروع تتجاوز الحد المسموح للحفظ.');
  }

  const nextVersion = Math.max(1, Math.min(10000, Math.round(input.latestVersion || 1)));
  const readiness = Math.max(0, Math.min(100, Math.round(input.lastReadinessPercent || 0)));
  const cleanAuthor = input.authorLine?.trim().slice(0, 120);
  const cleanDesc = input.description?.trim().slice(0, 400);
  const cleanPresetId = input.presetId?.trim().slice(0, 128);
  const now = Date.now();

  const localEntry: SavedBookProject = {
    id: projectId,
    ownerUid: user?.uid || 'local',
    title: cleanTitle,
    authorLine: cleanAuthor,
    description: cleanDesc,
    kitId: input.kitId.slice(0, 64),
    presetId: cleanPresetId,
    pageFormat: input.pageFormat,
    chapters: trimmedChapters,
    chaptersCount: trimmedChapters.length,
    latestVersion: nextVersion,
    lastReadinessPercent: readiness,
    source: user?.uid ? 'cloud' : 'local',
    createdAtMs: input.existingCreatedAtMs || now,
    updatedAtMs: now,
  };

  if (!user?.uid) {
    const existing = loadLocalBookProjects().filter((p) => p.id !== projectId);
    saveLocalBookProjects([localEntry, ...existing]);
    if (input.versionNote) {
      saveLocalBookVersion(projectId, {
        id: generateSafeDocId('ver'),
        ownerUid: 'local',
        versionNumber: nextVersion,
        note: input.versionNote.slice(0, 240),
        kitId: localEntry.kitId,
        pageFormat: localEntry.pageFormat,
        chaptersCount: localEntry.chaptersCount,
        readinessPercent: readiness,
        actionKind: input.actionKind || 'created',
        createdAtMs: now,
      });
    }
    return localEntry;
  }

  const docPath = `book_projects/${projectId}`;
  try {
    const isUpdate = Boolean(input.id && input.existingCreatedAtMs);
    const payload: Record<string, unknown> = {
      ownerUid: user.uid,
      title: cleanTitle,
      kitId: localEntry.kitId,
      pageFormat: localEntry.pageFormat,
      chaptersCount: localEntry.chaptersCount,
      chaptersJson,
      latestVersion: nextVersion,
      lastReadinessPercent: readiness,
      updatedAt: serverTimestamp(),
    };
    if (!isUpdate) {
      payload.createdAt = serverTimestamp();
    }
    if (cleanAuthor) payload.authorLine = cleanAuthor;
    if (cleanDesc) payload.description = cleanDesc;
    if (cleanPresetId) payload.presetId = cleanPresetId;

    await setDoc(doc(db, 'book_projects', projectId), payload, { merge: isUpdate });

    if (input.versionNote) {
      const versionId = generateSafeDocId('ver');
      await setDoc(doc(db, 'book_projects', projectId, 'versions', versionId), {
        ownerUid: user.uid,
        versionNumber: nextVersion,
        note: input.versionNote.trim().slice(0, 240),
        kitId: localEntry.kitId,
        pageFormat: localEntry.pageFormat,
        chaptersCount: localEntry.chaptersCount,
        readinessPercent: readiness,
        actionKind: input.actionKind || 'created',
        createdAt: serverTimestamp(),
      });
    }

    return localEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function listBookProjectVersions(
  user: User | null,
  project: SavedBookProject
): Promise<SavedBookProjectVersion[]> {
  if (!user?.uid || project.source !== 'cloud') {
    return loadLocalBookVersions(project.id);
  }
  const colPath = `book_projects/${project.id}/versions`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerUid', '==', user.uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const rows: SavedBookProjectVersion[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        id: docSnap.id,
        ownerUid: String(d.ownerUid || user.uid),
        versionNumber: Number(d.versionNumber || 1),
        note: String(d.note || ''),
        kitId: String(d.kitId || project.kitId),
        pageFormat: (d.pageFormat as PageFormatId) || project.pageFormat,
        chaptersCount: Number(d.chaptersCount || 0),
        readinessPercent: Number(d.readinessPercent || 0),
        actionKind: (d.actionKind as BookProjectVersionAction) || 'created',
        createdAtMs: timestampToMs(d.createdAt),
      });
    });
    return rows.sort((a, b) => b.versionNumber - a.versionNumber || b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteBookProject(
  user: User | null,
  project: SavedBookProject
): Promise<void> {
  const remaining = loadLocalBookProjects().filter((p) => p.id !== project.id);
  saveLocalBookProjects(remaining);
  if (!user?.uid || project.source !== 'cloud') return;
  const docPath = `book_projects/${project.id}`;
  try {
    await deleteDoc(doc(db, 'book_projects', project.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

