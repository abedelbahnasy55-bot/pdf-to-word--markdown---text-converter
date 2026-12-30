import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import zlib from "zlib";
import { execFile } from "child_process";
import { promisify } from "util";
import sharp from "sharp";
import { PDFDocument, PDFName, PDFRawStream, PDFArray, PDFDict, PDFNumber } from "pdf-lib";
import {
  sanitizeDiagramSvg,
  extractDiagramCropDirectives,
  type DiagramCropDirective,
} from "../../shared/diagramCore.js";

const execFileAsync = promisify(execFile);

export interface RasterizedSvgResult {
  pngBytes: Uint8Array;
  width: number;
  height: number;
  cleanSvg: string;
}

/**
 * Server-side high-DPI SVG -> PNG rasterizer powered by `sharp` (libvips + librsvg + Pango/HarfBuzz).
 * Preserves full connected RTL Arabic cursive shaping via system Noto Sans Arabic / Noto Naskh Arabic fonts.
 */
export async function rasterizeSvgToPngServer(
  svgContent: string,
  targetWidthPx?: number,
  targetHeightPx?: number
): Promise<Uint8Array | null> {
  const sanitized = sanitizeDiagramSvg(svgContent);
  if (!sanitized.valid) return null;

  try {
    // Render at 2x retina density (192 DPI) for crisp Word/LibreOffice/Google Docs fallback
    const desiredW = Math.max(
      160,
      Math.min(1200, Math.round((targetWidthPx || sanitized.width) * 2))
    );
    const desiredH = targetHeightPx
      ? Math.max(120, Math.min(1000, Math.round(targetHeightPx * 2)))
      : undefined;

    let pipeline = sharp(Buffer.from(sanitized.svg, "utf-8"), {
      density: 192,
      limitInputPixels: 25_000_000,
    }).flatten({ background: { r: 255, g: 255, b: 255 } });

    pipeline = pipeline.resize({
      width: desiredW,
      ...(desiredH ? { height: desiredH, fit: "inside" } : {}),
      withoutEnlargement: false,
    });

    const pngBuf = await pipeline.png({ compressionLevel: 8 }).toBuffer();
    return new Uint8Array(pngBuf.buffer, pngBuf.byteOffset, pngBuf.byteLength);
  } catch (err) {
    console.warn("[diagramService] SVG rasterization fallback failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

function getFilterNames(dict: PDFDict): string[] {
  const filter = dict.get(PDFName.of("Filter"));
  if (!filter) return [];
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    const out: string[] = [];
    for (let i = 0; i < filter.size(); i++) {
      const item = filter.lookup(i);
      if (item instanceof PDFName) out.push(item.asString());
    }
    return out;
  }
  return [];
}

function getNumericDictVal(dict: PDFDict, key: string): number {
  const raw = dict.get(PDFName.of(key));
  if (raw instanceof PDFNumber) return raw.asNumber();
  const parsed = Number(raw?.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Extracts the dominant full-page scanned raster XObject from a PDF page via `pdf-lib`.
 * Handles CamScanner, Adobe Scan, Microsoft Lens, and phone-camera PDFs natively at full resolution
 * (including PDFs whose non-standard content streams cause Ghostscript to output blank white pages).
 */
async function extractDominantScannedPageImageFromDoc(
  pdfDoc: PDFDocument,
  pageNumber1Indexed: number
): Promise<{ buffer: Buffer; mimeType: "image/jpeg" | "image/png"; width: number; height: number } | null> {
  const idx = pageNumber1Indexed - 1;
  if (idx < 0 || idx >= pdfDoc.getPageCount()) return null;

  try {
    const page = pdfDoc.getPage(idx);
    const resources = page.node.Resources();
    if (!resources) return null;

    const xObjects = resources.lookupMaybe(PDFName.of("XObject"), PDFDict);
    if (!xObjects) return null;

    let bestStream: PDFRawStream | null = null;
    let bestArea = 0;
    let bestW = 0;
    let bestH = 0;
    let bestFilters: string[] = [];

    for (const [, ref] of xObjects.entries()) {
      const obj = pdfDoc.context.lookup(ref);
      if (!(obj instanceof PDFRawStream)) continue;
      const subtype = obj.dict.get(PDFName.of("Subtype"));
      if (!(subtype instanceof PDFName) || subtype.asString() !== "/Image") continue;

      const w = getNumericDictVal(obj.dict, "Width");
      const h = getNumericDictVal(obj.dict, "Height");
      if (w < 600 || h < 600) continue; // Skip tiny logos/watermarks (e.g. CamScanner 234x234 badge)

      const area = w * h;
      if (area > bestArea) {
        bestArea = area;
        bestStream = obj;
        bestW = w;
        bestH = h;
        bestFilters = getFilterNames(obj.dict);
      }
    }

    if (!bestStream) return null;

    const rawBytes = Buffer.from(bestStream.contents);
    const hasDct = bestFilters.includes("/DCTDecode");
    const hasFlate = bestFilters.includes("/FlateDecode");

    if (hasDct && !hasFlate) {
      // Native embedded JPEG — verify readable by sharp
      const meta = await sharp(rawBytes, { limitInputPixels: 64_000_000 }).metadata();
      if (meta.width && meta.height) {
        return {
          buffer: rawBytes,
          mimeType: "image/jpeg",
          width: meta.width,
          height: meta.height,
        };
      }
    }

    if (hasFlate && !hasDct) {
      const bpc = getNumericDictVal(bestStream.dict, "BitsPerComponent") || 8;
      if (bpc === 8) {
        const csObj = bestStream.dict.get(PDFName.of("ColorSpace"));
        const csName = csObj instanceof PDFName ? csObj.asString() : "";
        const channels: 1 | 3 | 4 | null =
          csName === "/DeviceRGB" ? 3 : csName === "/DeviceGray" ? 1 : csName === "/DeviceCMYK" ? 4 : null;
        if (channels !== null) {
          const inflated = zlib.inflateSync(rawBytes);
          const expectedLen = bestW * bestH * channels;
          if (inflated.length >= expectedLen) {
            const pngBuf = await sharp(inflated.subarray(0, expectedLen), {
              raw: { width: bestW, height: bestH, channels },
              limitInputPixels: 64_000_000,
            })
              .toColorspace("srgb")
              .png()
              .toBuffer();
            return { buffer: pngBuf, mimeType: "image/png", width: bestW, height: bestH };
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      `[diagramService] pdf-lib image extraction skipped for page ${pageNumber1Indexed}:`,
      err instanceof Error ? err.message : String(err)
    );
  }

  return null;
}

/**
 * Checks whether an image buffer is effectively blank white (e.g., Ghostscript stream failure).
 */
async function isImageBufferBlankWhite(imgBuffer: Buffer): Promise<boolean> {
  try {
    const stats = await sharp(imgBuffer, { limitInputPixels: 64_000_000 }).stats();
    if (!stats.channels || stats.channels.length === 0) return true;
    // If every RGB channel has min >= 246 and mean >= 253, the page has zero ink
    return stats.channels.slice(0, 3).every((ch) => ch.min >= 246 && ch.mean >= 253);
  } catch {
    return true;
  }
}

/**
 * For single-page scanned PDFs (like CamScanner handwritten exam sheets), extracts a crisp high-res JPEG
 * directly from the PDF's full-page image XObject so Gemini Vision receives razor-sharp handwriting
 * and exact pixel-aligned coordinates for DIAGRAM_CROP directives.
 */
export async function extractHighResSinglePageImageForVision(
  pdfBuffer: Buffer
): Promise<{ buffer: Buffer; mimeType: "image/jpeg" } | null> {
  try {
    const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    if (pdfDoc.getPageCount() !== 1) return null;

    const extracted = await extractDominantScannedPageImageFromDoc(pdfDoc, 1);
    if (!extracted) return null;

    // Verify the extracted image actually matches the page aspect ratio (full-page scan, not a tiny embedded figure)
    const { width: pageW, height: pageH } = pdfDoc.getPage(0).getSize();
    if (pageW > 0 && pageH > 0) {
      const pageAspect = pageW / pageH;
      const imgAspect = extracted.width / extracted.height;
      const aspectRatioDiff = Math.max(pageAspect / imgAspect, imgAspect / pageAspect);
      if (aspectRatioDiff > 1.25) {
        return null; // Embedded sub-image on a digital page, not a full-page scan
      }
    }

    // Resize smoothly to <= 2200px max dimension (optimal sharpness for Gemini Vision handwriting + small diagrams)
    const resized = await sharp(extracted.buffer, { limitInputPixels: 64_000_000 })
      .resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
      .toBuffer();

    return { buffer: resized, mimeType: "image/jpeg" };
  } catch {
    return null;
  }
}

/**
 * Renders specific 1-indexed PDF pages into high-resolution image buffers using a 2-tier strategy:
 * 1. For full-page scanned PDFs (CamScanner / phone scans), extracts the exact native full-res XObject via `pdf-lib`
 *    (avoids Ghostscript content-stream failures and zero-blur native resolution).
 * 2. For digital/vector PDFs, renders at 200 DPI via Ghostscript (`gs -dSAFER`), with blank-frame detection
 *    and automatic `pdf-lib` fallback.
 */
async function renderPdfPagesToImageMap(
  pdfBuffer: Buffer,
  pageNumbers: number[]
): Promise<Map<number, Buffer>> {
  const result = new Map<number, Buffer>();
  const uniquePages = Array.from(
    new Set(pageNumbers.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10000))
  ).sort((a, b) => a - b);

  if (uniquePages.length === 0) return result;

  let pdfDoc: PDFDocument | null = null;
  try {
    pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  } catch {
    pdfDoc = null;
  }

  const pagesNeedingGhostscript: number[] = [];

  // Tier 1: Fast native full-page scan extraction for CamScanner / scanned PDFs
  if (pdfDoc) {
    for (const pageNum of uniquePages) {
      const extracted = await extractDominantScannedPageImageFromDoc(pdfDoc, pageNum);
      if (extracted) {
        const page = pdfDoc.getPage(pageNum - 1);
        const { width: pW, height: pH } = page.getSize();
        const aspectDiff =
          pW > 0 && pH > 0
            ? Math.max((pW / pH) / (extracted.width / extracted.height), (extracted.width / extracted.height) / (pW / pH))
            : 1;
        if (aspectDiff <= 1.25 && !(await isImageBufferBlankWhite(extracted.buffer))) {
          result.set(pageNum, extracted.buffer);
          continue;
        }
      }
      pagesNeedingGhostscript.push(pageNum);
    }
  } else {
    pagesNeedingGhostscript.push(...uniquePages);
  }

  if (pagesNeedingGhostscript.length === 0) {
    return result;
  }

  // Tier 2: Ghostscript vector/digital PDF rasterization with isolated temp directory
  const tmpDir = path.join(os.tmpdir(), `pdf_diag_${crypto.randomBytes(10).toString("hex")}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const inputPdfPath = path.join(tmpDir, "source.pdf");

  try {
    fs.writeFileSync(inputPdfPath, pdfBuffer);

    for (const pageNum of pagesNeedingGhostscript) {
      const outPngPath = path.join(tmpDir, `page_${pageNum}.png`);
      try {
        await execFileAsync(
          "gs",
          [
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-q",
            "-sDEVICE=png16m",
            "-r200",
            `-dFirstPage=${pageNum}`,
            `-dLastPage=${pageNum}`,
            `-sOutputFile=${outPngPath}`,
            inputPdfPath,
          ],
          { timeout: 20_000, maxBuffer: 10 * 1024 * 1024 }
        );

        if (fs.existsSync(outPngPath)) {
          const gsBuf = fs.readFileSync(outPngPath);
          if (!(await isImageBufferBlankWhite(gsBuf))) {
            result.set(pageNum, gsBuf);
            continue;
          }
        }
      } catch (err) {
        console.warn(
          `[diagramService] Ghostscript render skipped for page ${pageNum}:`,
          err instanceof Error ? err.message : String(err)
        );
      }

      // Final fallback if Ghostscript failed or returned blank white: use any large XObject image found on page
      if (pdfDoc) {
        const fallback = await extractDominantScannedPageImageFromDoc(pdfDoc, pageNum);
        if (fallback) {
          result.set(pageNum, fallback.buffer);
        }
      }
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Non-fatal cleanup error
    }
  }

  return result;
}

interface DecodedPageContext {
  buffer: Buffer;
  gray: Buffer;
  width: number;
  height: number;
  safeBounds: { left: number; top: number; right: number; bottom: number };
}

const INK_DARK_THRESHOLD = 188;

function computeColumnDarkRatio(
  gray: Buffer,
  imgW: number,
  x: number,
  yStart: number,
  yEnd: number,
  darkThreshold = INK_DARK_THRESHOLD
): number {
  if (x < 0 || x >= imgW || yEnd <= yStart) return 0;
  let dark = 0;
  let total = 0;
  for (let y = yStart; y < yEnd; y++) {
    total++;
    if (gray[y * imgW + x] < darkThreshold) dark++;
  }
  return total > 0 ? dark / total : 0;
}

function computeRowDarkRatio(
  gray: Buffer,
  imgW: number,
  y: number,
  xStart: number,
  xEnd: number,
  darkThreshold = INK_DARK_THRESHOLD
): number {
  if (xEnd <= xStart || y < 0) return 0;
  let dark = 0;
  let total = 0;
  const rowOffset = y * imgW;
  for (let x = xStart; x < xEnd; x++) {
    total++;
    if (gray[rowOffset + x] < darkThreshold) dark++;
  }
  return total > 0 ? dark / total : 0;
}

/**
 * Detects dark outer phone-scan/desk borders along the 4 edges of a scanned page (up to 4.5% inward)
 * so outer black page borders never leak into cropped figures.
 */
function computeSafePageContentBounds(
  gray: Buffer,
  imgW: number,
  imgH: number
): { left: number; top: number; right: number; bottom: number } {
  const maxTrimX = Math.max(4, Math.floor(imgW * 0.045));
  const maxTrimY = Math.max(4, Math.floor(imgH * 0.045));
  const yMidStart = Math.floor(imgH * 0.1);
  const yMidEnd = Math.ceil(imgH * 0.9);
  const xMidStart = Math.floor(imgW * 0.1);
  const xMidEnd = Math.ceil(imgW * 0.9);

  let safeLeft = 0;
  while (
    safeLeft < maxTrimX &&
    computeColumnDarkRatio(gray, imgW, safeLeft, yMidStart, yMidEnd, 130) > 0.55
  ) {
    safeLeft++;
  }
  if (safeLeft > 0) safeLeft = Math.min(maxTrimX, safeLeft + 3);

  let safeRight = imgW;
  while (
    imgW - safeRight < maxTrimX &&
    computeColumnDarkRatio(gray, imgW, safeRight - 1, yMidStart, yMidEnd, 130) > 0.55
  ) {
    safeRight--;
  }
  if (safeRight < imgW) safeRight = Math.max(imgW - maxTrimX, safeRight - 3);

  let safeTop = 0;
  while (
    safeTop < maxTrimY &&
    computeRowDarkRatio(gray, imgW, safeTop, xMidStart, xMidEnd, 130) > 0.55
  ) {
    safeTop++;
  }
  if (safeTop > 0) safeTop = Math.min(maxTrimY, safeTop + 3);

  let safeBottom = imgH;
  while (
    imgH - safeBottom < maxTrimY &&
    computeRowDarkRatio(gray, imgW, safeBottom - 1, xMidStart, xMidEnd, 130) > 0.55
  ) {
    safeBottom--;
  }
  if (safeBottom < imgH) safeBottom = Math.max(imgH - maxTrimY, safeBottom - 3);

  if (safeRight - safeLeft < 64 || safeBottom - safeTop < 64) {
    return { left: 0, top: 0, right: imgW, bottom: imgH };
  }
  return { left: safeLeft, top: safeTop, right: safeRight, bottom: safeBottom };
}

async function decodePageContext(pageBuffer: Buffer): Promise<DecodedPageContext | null> {
  try {
    const { data, info } = await sharp(pageBuffer, { limitInputPixels: 64_000_000 })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (!info.width || !info.height || info.width < 20 || info.height < 20) return null;
    const safeBounds = computeSafePageContentBounds(data, info.width, info.height);
    return {
      buffer: pageBuffer,
      gray: data,
      width: info.width,
      height: info.height,
      safeBounds,
    };
  } catch {
    return null;
  }
}

/**
 * Computes dark ratio across a narrow vertical band [x - halfBand .. x + halfBand].
 * A slightly tilted (~1-3 deg) hand-drawn grid divider spans 4-7px horizontally; a 1px column check
 * undercounts it, while a band-union check detects tilted grid walls reliably (> 0.62).
 */
function computeVerticalBandDarkRatio(
  gray: Buffer,
  imgW: number,
  xCenter: number,
  yStart: number,
  yEnd: number,
  halfBand = 3,
  darkThreshold = 178
): number {
  if (yEnd <= yStart) return 0;
  const x0 = Math.max(0, xCenter - halfBand);
  const x1 = Math.min(imgW - 1, xCenter + halfBand);
  let darkRows = 0;
  let total = 0;
  for (let y = yStart; y < yEnd; y++) {
    total++;
    const rowOffset = y * imgW;
    for (let x = x0; x <= x1; x++) {
      if (gray[rowOffset + x] < darkThreshold) {
        darkRows++;
        break;
      }
    }
  }
  return total > 0 ? darkRows / total : 0;
}

function computeHorizontalBandDarkRatio(
  gray: Buffer,
  imgW: number,
  imgH: number,
  yCenter: number,
  xStart: number,
  xEnd: number,
  halfBand = 3,
  darkThreshold = 178
): number {
  if (xEnd <= xStart) return 0;
  const y0 = Math.max(0, yCenter - halfBand);
  const y1 = Math.min(imgH - 1, yCenter + halfBand);
  let darkCols = 0;
  let total = 0;
  for (let x = xStart; x < xEnd; x++) {
    total++;
    for (let y = y0; y <= y1; y++) {
      if (gray[y * imgW + x] < darkThreshold) {
        darkCols++;
        break;
      }
    }
  }
  return total > 0 ? darkCols / total : 0;
}

/**
 * Refines a normalized [ymin, xmin, ymax, xmax] box using actual grayscale ink pixels:
 * - Clamps out outer dark phone-scan page borders.
 * - If an edge slices directly through active interior ink strokes (not a tilted grid divider),
 *   smoothly expands outward until hitting either a clean white margin gap or a grid divider line.
 * - Trims dead outer whitespace and any caught outer grid-border line so every figure sits cleanly centered.
 */
function refineCropBoxToInk(
  ctx: DecodedPageContext,
  box: [number, number, number, number]
): { left: number; top: number; width: number; height: number } | null {
  const { gray, width: imgW, height: imgH, safeBounds } = ctx;
  const [ymin, xmin, ymax, xmax] = box;

  const padX = Math.round(imgW * 0.012);
  const padY = Math.round(imgH * 0.012);

  let left = Math.max(safeBounds.left, Math.floor((xmin / 1000) * imgW) - padX);
  let top = Math.max(safeBounds.top, Math.floor((ymin / 1000) * imgH) - padY);
  let right = Math.min(safeBounds.right, Math.ceil((xmax / 1000) * imgW) + padX);
  let bottom = Math.min(safeBounds.bottom, Math.ceil((ymax / 1000) * imgH) + padY);

  if (right - left < 16 || bottom - top < 16) return null;

  const maxExpandX = Math.round(imgW * 0.075);
  const maxExpandY = Math.round(imgH * 0.035);

  const midSpanY = () => {
    const h = bottom - top;
    const m = Math.max(2, Math.floor(h * 0.08));
    return [top + m, Math.max(top + m + 4, bottom - m)] as const;
  };
  const midSpanX = () => {
    const w = right - left;
    const m = Math.max(2, Math.floor(w * 0.08));
    return [left + m, Math.max(left + m + 4, right - m)] as const;
  };

  // Expand LEFT edge if it cuts through active interior ink (not a tilted grid divider wall)
  {
    const [y0, y1] = midSpanY();
    const edgeInk = computeColumnDarkRatio(gray, imgW, left, y0, y1);
    const wallRatio = computeVerticalBandDarkRatio(gray, imgW, left, y0, y1);
    if (edgeInk >= 0.012 && wallRatio < 0.62) {
      let cleanSteps = 0;
      const limit = Math.max(safeBounds.left, left - maxExpandX);
      let cursor = left;
      while (cursor > limit) {
        cursor -= 2;
        if (computeVerticalBandDarkRatio(gray, imgW, cursor, y0, y1) >= 0.62) {
          cursor = Math.min(left, cursor + 5);
          break;
        }
        const ratio = computeColumnDarkRatio(gray, imgW, cursor, y0, y1);
        if (ratio < 0.008) {
          cleanSteps++;
          if (cleanSteps >= 3) break;
        } else {
          cleanSteps = 0;
        }
      }
      left = Math.max(safeBounds.left, cursor);
    }
  }

  // Expand RIGHT edge if it cuts through active interior ink
  {
    const [y0, y1] = midSpanY();
    const edgeInk = computeColumnDarkRatio(gray, imgW, right - 1, y0, y1);
    const wallRatio = computeVerticalBandDarkRatio(gray, imgW, right - 1, y0, y1);
    if (edgeInk >= 0.012 && wallRatio < 0.62) {
      let cleanSteps = 0;
      const limit = Math.min(safeBounds.right, right + maxExpandX);
      let cursor = right;
      while (cursor < limit) {
        cursor += 2;
        if (computeVerticalBandDarkRatio(gray, imgW, cursor - 1, y0, y1) >= 0.62) {
          cursor = Math.max(right, cursor - 5);
          break;
        }
        const ratio = computeColumnDarkRatio(gray, imgW, cursor - 1, y0, y1);
        if (ratio < 0.008) {
          cleanSteps++;
          if (cleanSteps >= 3) break;
        } else {
          cleanSteps = 0;
        }
      }
      right = Math.min(safeBounds.right, cursor);
    }
  }

  // Expand TOP edge gently if it cuts through upper arrowhead/label
  {
    const [x0, x1] = midSpanX();
    const edgeInk = computeRowDarkRatio(gray, imgW, top, x0, x1);
    const wallRatio = computeHorizontalBandDarkRatio(gray, imgW, imgH, top, x0, x1);
    if (edgeInk >= 0.012 && wallRatio < 0.62) {
      let cleanSteps = 0;
      const limit = Math.max(safeBounds.top, top - maxExpandY);
      let cursor = top;
      while (cursor > limit) {
        cursor -= 2;
        if (computeHorizontalBandDarkRatio(gray, imgW, imgH, cursor, x0, x1) >= 0.62) {
          cursor = Math.min(top, cursor + 5);
          break;
        }
        const ratio = computeRowDarkRatio(gray, imgW, cursor, x0, x1);
        if (ratio < 0.008) {
          cleanSteps++;
          if (cleanSteps >= 3) break;
        } else {
          cleanSteps = 0;
        }
      }
      top = Math.max(safeBounds.top, cursor);
    }
  }

  // Expand BOTTOM edge gently if it cuts through lower arrowhead/label
  {
    const [x0, x1] = midSpanX();
    const edgeInk = computeRowDarkRatio(gray, imgW, bottom - 1, x0, x1);
    const wallRatio = computeHorizontalBandDarkRatio(gray, imgW, imgH, bottom - 1, x0, x1);
    if (edgeInk >= 0.012 && wallRatio < 0.62) {
      let cleanSteps = 0;
      const limit = Math.min(safeBounds.bottom, bottom + maxExpandY);
      let cursor = bottom;
      while (cursor < limit) {
        cursor += 2;
        if (computeHorizontalBandDarkRatio(gray, imgW, imgH, cursor - 1, x0, x1) >= 0.62) {
          cursor = Math.max(bottom, cursor - 5);
          break;
        }
        const ratio = computeRowDarkRatio(gray, imgW, cursor - 1, x0, x1);
        if (ratio < 0.008) {
          cleanSteps++;
          if (cleanSteps >= 3) break;
        } else {
          cleanSteps = 0;
        }
      }
      bottom = Math.min(safeBounds.bottom, cursor);
    }
  }

  // Strip up to 10px of solid outer grid-border/scan-border lines sitting directly on the perimeter
  const stripSolidBorder = (maxPx = 10) => {
    let trimmed = 0;
    while (trimmed < maxPx && right - left > 48 && computeColumnDarkRatio(gray, imgW, left, top, bottom, 150) > 0.68) {
      left++;
      trimmed++;
    }
    trimmed = 0;
    while (trimmed < maxPx && right - left > 48 && computeColumnDarkRatio(gray, imgW, right - 1, top, bottom, 150) > 0.68) {
      right--;
      trimmed++;
    }
    trimmed = 0;
    while (trimmed < maxPx && bottom - top > 48 && computeRowDarkRatio(gray, imgW, top, left, right, 150) > 0.68) {
      top++;
      trimmed++;
    }
    trimmed = 0;
    while (trimmed < maxPx && bottom - top > 48 && computeRowDarkRatio(gray, imgW, bottom - 1, left, right, 150) > 0.68) {
      bottom--;
      trimmed++;
    }
  };
  stripSolidBorder(10);

  // Trim excess dead white padding around the actual ink bounding box (keep 4px breathing room before adding 8px pure white frame)
  let tLeft = left;
  while (tLeft < right - 32 && computeColumnDarkRatio(gray, imgW, tLeft, top, bottom) < 0.0025) {
    tLeft++;
  }
  let tRight = right;
  while (tRight > tLeft + 32 && computeColumnDarkRatio(gray, imgW, tRight - 1, top, bottom) < 0.0025) {
    tRight--;
  }
  let tTop = top;
  while (tTop < bottom - 32 && computeRowDarkRatio(gray, imgW, tTop, tLeft, tRight) < 0.0025) {
    tTop++;
  }
  let tBottom = bottom;
  while (tBottom > tTop + 32 && computeRowDarkRatio(gray, imgW, tBottom - 1, tLeft, tRight) < 0.0025) {
    tBottom--;
  }

  const finalLeft = Math.max(left, tLeft - 4);
  const finalRight = Math.min(right, tRight + 4);
  const finalTop = Math.max(top, tTop - 4);
  const finalBottom = Math.min(bottom, tBottom + 4);

  const width = finalRight - finalLeft;
  const height = finalBottom - finalTop;
  if (width < 16 || height < 16) return null;

  return { left: finalLeft, top: finalTop, width, height };
}

/**
 * Samples a tiny downscaled RGB thumbnail of a cropped region to check if it is monochrome ink
 * (scanned worksheets, exams, line drawings) vs vivid color graphics/photos.
 */
async function isCroppedRegionMonochrome(croppedRgbBuffer: Buffer): Promise<boolean> {
  try {
    const { data, info } = await sharp(croppedRgbBuffer, { limitInputPixels: 16_000_000 })
      .resize({ width: 96, height: 96, fit: "inside", withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels < 3) return true;
    const pixelCount = info.width * info.height;
    if (pixelCount === 0) return true;

    let colorfulPixels = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const spread = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      if (spread > 34) colorfulPixels++;
    }
    return colorfulPixels / pixelCount < 0.02;
  } catch {
    return true;
  }
}

/**
 * Crops a single normalized [ymin, xmin, ymax, xmax] (0..1000) region from a decoded page context,
 * refines edges against actual ink to prevent clipping, strips outer black scanner borders,
 * cleans off-white scanned paper, adds a clean 8px white border, and encodes as an ultra-compact
 * crisp PNG (16-color grayscale palette for ink drawings — ~5x smaller with zero JPEG blur!).
 */
async function cropNormalizedRegionToDataUri(
  pageCtx: DecodedPageContext,
  box: [number, number, number, number],
  enhanceScannedBackground = true
): Promise<string | null> {
  try {
    const region = refineCropBoxToInk(pageCtx, box);
    if (!region) return null;

    const extractedBuf = await sharp(pageCtx.buffer, { limitInputPixels: 64_000_000 })
      .extract(region)
      .toBuffer();

    const isMono = await isCroppedRegionMonochrome(extractedBuf);

    let pipeline = sharp(extractedBuf, { limitInputPixels: 16_000_000 });

    if (isMono) {
      pipeline = pipeline
        .resize({ width: 540, height: 460, fit: "inside", withoutEnlargement: true })
        .grayscale();

      if (enhanceScannedBackground) {
        // Gently whiten scanned gray paper while keeping pen ink & faint pencil crisp
        pipeline = pipeline.linear(1.18, -24).sharpen({ sigma: 0.6 });
      }

      const croppedPng = await pipeline
        .extend({
          top: 8,
          bottom: 8,
          left: 8,
          right: 8,
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        })
        .png({ palette: true, colours: 16, compressionLevel: 9 })
        .toBuffer();

      if (!croppedPng || croppedPng.length < 150) return null;
      if (await isImageBufferBlankWhite(croppedPng)) return null;
      return `data:image/png;base64,${croppedPng.toString("base64")}`;
    }

    // Vivid color figure path
    pipeline = pipeline.resize({ width: 600, height: 520, fit: "inside", withoutEnlargement: true });
    if (enhanceScannedBackground) {
      pipeline = pipeline.linear(1.1, -12).sharpen({ sigma: 0.5 });
    }

    const croppedPng = await pipeline
      .extend({
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .png({ palette: true, colours: 64, compressionLevel: 9 })
      .toBuffer();

    if (!croppedPng || croppedPng.length < 150) return null;
    if (await isImageBufferBlankWhite(croppedPng)) return null;
    return `data:image/png;base64,${croppedPng.toString("base64")}`;
  } catch (err) {
    console.warn("[diagramService] Region crop failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

/**
 * Resolves all `<!-- DIAGRAM_CROP: {...} -->` directives emitted by Gemini Vision into crisp,
 * compact embedded PNG figures (`![caption](data:image/png;base64,...)`) cropped from the source PDF or image.
 */
export async function resolveDiagramCropDirectivesInMarkdown(
  markdown: string,
  sourceBuffer: Buffer,
  sourceMimeType: string,
  options?: { enhanceScannedBackground?: boolean }
): Promise<{ markdown: string; croppedCount: number }> {
  const directives: DiagramCropDirective[] = extractDiagramCropDirectives(markdown);
  if (directives.length === 0) {
    return { markdown, croppedCount: 0 };
  }

  const isPdf =
    sourceMimeType === "application/pdf" ||
    (sourceBuffer.length >= 4 && sourceBuffer.subarray(0, 4).toString("ascii").startsWith("%PDF"));

  let pageBuffers = new Map<number, Buffer>();
  if (isPdf) {
    const neededPages = directives.map((d) => d.page);
    pageBuffers = await renderPdfPagesToImageMap(sourceBuffer, neededPages);
  } else {
    // Single uploaded image: page 1 is the image itself
    pageBuffers.set(1, sourceBuffer);
  }

  // Decode each page's grayscale ink map ONCE (avoids re-decoding 12+ times on multi-diagram grid sheets)
  const decodedPages = new Map<number, DecodedPageContext>();
  for (const [pageNum, buf] of pageBuffers.entries()) {
    const ctx = await decodePageContext(buf);
    if (ctx) decodedPages.set(pageNum, ctx);
  }

  let updated = markdown;
  let croppedCount = 0;
  const enhanceScannedBackground = options?.enhanceScannedBackground !== false;

  for (const directive of directives) {
    const pageCtx = decodedPages.get(directive.page) || decodedPages.get(1);
    if (!pageCtx) {
      updated = updated.replace(directive.fullMatch, "");
      continue;
    }

    const dataUri = await cropNormalizedRegionToDataUri(
      pageCtx,
      directive.box,
      enhanceScannedBackground
    );

    if (dataUri) {
      const replacement = `\n\n![${directive.caption}](${dataUri})\n\n`;
      updated = updated.replace(directive.fullMatch, replacement);
      croppedCount++;
    } else {
      updated = updated.replace(directive.fullMatch, "");
    }
  }

  return { markdown: updated, croppedCount };
}
