/**
 * Safe ZIP Loader Utility (Cross-Runtime: Browser, Express Server, MCP, CLI)
 *
 * Defends against malformed archives, path traversal entries, excessive entry counts,
 * and decompression-bomb payloads before loading XML parts into memory.
 */

import JSZip from 'jszip';

export interface SafeZipLimits {
  /** Maximum compressed input archive bytes (default: 60 MB). */
  maxCompressedBytes?: number;
  /** Maximum number of file entries inside the archive (default: 1500). */
  maxEntries?: number;
  /** Maximum estimated total uncompressed bytes across entries (default: 180 MB). */
  maxUncompressedBytes?: number;
  /** Maximum single XML/text entry size when reading via helper (default: 24 MB). */
  maxEntryTextBytes?: number;
}

const DEFAULT_MAX_COMPRESSED = 60 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES = 1500;
const DEFAULT_MAX_UNCOMPRESSED = 180 * 1024 * 1024;
const DEFAULT_MAX_ENTRY_TEXT = 24 * 1024 * 1024;

export function isUnsafeArchiveEntryName(name: string): boolean {
  if (!name || typeof name !== 'string') return true;
  if (name.includes('\0')) return true;
  const normalized = name.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return true;
  const segments = normalized.split('/');
  return segments.some((seg) => seg === '..');
}

export async function loadSafeZip(
  data: Uint8Array | ArrayBuffer,
  limits: SafeZipLimits = {}
): Promise<JSZip> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const maxCompressed = limits.maxCompressedBytes ?? DEFAULT_MAX_COMPRESSED;
  const maxEntries = limits.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxUncompressed = limits.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED;

  if (bytes.byteLength === 0) {
    throw new Error('ملف الأرشيف فارغ أو غير صالح.');
  }
  if (bytes.byteLength > maxCompressed) {
    throw new Error('حجم الملف المضغوط يتجاوز الحد الآمن المسموح للمعالجة.');
  }
  if (
    bytes.byteLength < 4 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    (bytes[2] !== 0x03 && bytes[2] !== 0x05)
  ) {
    throw new Error('الملف الممرر ليس أرشيف Word (.docx) أو IDML صالحاً.');
  }

  const zip = await JSZip.loadAsync(bytes);
  const fileNames = Object.keys(zip.files);

  if (fileNames.length > maxEntries) {
    throw new Error('عدد الملفات الداخلية داخل الأرشيف يتجاوز الحد الآمن المسموح.');
  }

  let estimatedUncompressed = 0;
  for (const name of fileNames) {
    if (isUnsafeArchiveEntryName(name)) {
      throw new Error('تم رفض الأرشيف لاحتوائه على مسارات غير آمنة.');
    }
    const entry = zip.files[name] as unknown as {
      dir?: boolean;
      _data?: { uncompressedSize?: number };
    };
    if (entry.dir) continue;
    const rawSize = entry._data?.uncompressedSize;
    if (typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0) {
      estimatedUncompressed += rawSize;
      if (estimatedUncompressed > maxUncompressed) {
        throw new Error('الحجم غير المضغوط للملف يتجاوز الحد الآمن المسموح.');
      }
    }
  }

  return zip;
}

export async function readSafeZipEntryText(
  zip: JSZip,
  entryPath: string,
  maxBytes: number = DEFAULT_MAX_ENTRY_TEXT
): Promise<string | null> {
  if (isUnsafeArchiveEntryName(entryPath)) return null;
  const entry = zip.file(entryPath);
  if (!entry) return null;
  const raw = await entry.async('uint8array');
  if (raw.byteLength > maxBytes) {
    throw new Error(`حجم الجزء الداخلي ${entryPath} يتجاوز الحد الآمن المسموح.`);
  }
  return new TextDecoder('utf-8').decode(raw);
}
