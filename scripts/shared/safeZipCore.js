// shared/safeZipCore.ts
import JSZip from "jszip";
var DEFAULT_MAX_COMPRESSED = 60 * 1024 * 1024;
var DEFAULT_MAX_ENTRIES = 1500;
var DEFAULT_MAX_UNCOMPRESSED = 180 * 1024 * 1024;
var DEFAULT_MAX_ENTRY_TEXT = 24 * 1024 * 1024;
function isUnsafeArchiveEntryName(name) {
  if (!name || typeof name !== "string") return true;
  if (name.includes("\0")) return true;
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return true;
  const segments = normalized.split("/");
  return segments.some((seg) => seg === "..");
}
async function loadSafeZip(data, limits = {}) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const maxCompressed = limits.maxCompressedBytes ?? DEFAULT_MAX_COMPRESSED;
  const maxEntries = limits.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxUncompressed = limits.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED;
  if (bytes.byteLength === 0) {
    throw new Error("\u0645\u0644\u0641 \u0627\u0644\u0623\u0631\u0634\u064A\u0641 \u0641\u0627\u0631\u063A \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D.");
  }
  if (bytes.byteLength > maxCompressed) {
    throw new Error("\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0636\u063A\u0648\u0637 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0622\u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0644\u0644\u0645\u0639\u0627\u0644\u062C\u0629.");
  }
  if (bytes.byteLength < 4 || bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 && bytes[2] !== 5) {
    throw new Error("\u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0645\u0631\u0631 \u0644\u064A\u0633 \u0623\u0631\u0634\u064A\u0641 Word (.docx) \u0623\u0648 IDML \u0635\u0627\u0644\u062D\u0627\u064B.");
  }
  const zip = await JSZip.loadAsync(bytes);
  const fileNames = Object.keys(zip.files);
  if (fileNames.length > maxEntries) {
    throw new Error("\u0639\u062F\u062F \u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u062F\u0627\u062E\u0644\u064A\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0623\u0631\u0634\u064A\u0641 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0622\u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D.");
  }
  let estimatedUncompressed = 0;
  for (const name of fileNames) {
    if (isUnsafeArchiveEntryName(name)) {
      throw new Error("\u062A\u0645 \u0631\u0641\u0636 \u0627\u0644\u0623\u0631\u0634\u064A\u0641 \u0644\u0627\u062D\u062A\u0648\u0627\u0626\u0647 \u0639\u0644\u0649 \u0645\u0633\u0627\u0631\u0627\u062A \u063A\u064A\u0631 \u0622\u0645\u0646\u0629.");
    }
    const entry = zip.files[name];
    if (entry.dir) continue;
    const rawSize = entry._data?.uncompressedSize;
    if (typeof rawSize === "number" && Number.isFinite(rawSize) && rawSize > 0) {
      estimatedUncompressed += rawSize;
      if (estimatedUncompressed > maxUncompressed) {
        throw new Error("\u0627\u0644\u062D\u062C\u0645 \u063A\u064A\u0631 \u0627\u0644\u0645\u0636\u063A\u0648\u0637 \u0644\u0644\u0645\u0644\u0641 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0622\u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D.");
      }
    }
  }
  return zip;
}
async function readSafeZipEntryText(zip, entryPath, maxBytes = DEFAULT_MAX_ENTRY_TEXT) {
  if (isUnsafeArchiveEntryName(entryPath)) return null;
  const entry = zip.file(entryPath);
  if (!entry) return null;
  const raw = await entry.async("uint8array");
  if (raw.byteLength > maxBytes) {
    throw new Error(`\u062D\u062C\u0645 \u0627\u0644\u062C\u0632\u0621 \u0627\u0644\u062F\u0627\u062E\u0644\u064A ${entryPath} \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0622\u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D.`);
  }
  return new TextDecoder("utf-8").decode(raw);
}
export {
  isUnsafeArchiveEntryName,
  loadSafeZip,
  readSafeZipEntryText
};
