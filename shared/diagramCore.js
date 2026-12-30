/**
 * Unified Cross-Runtime Diagram Core Engine (`shared/diagramCore.js`).
 *
 * Shared identically across Website (React), Backend Server (Express), Word Exporter (OOXML),
 * Background Jobs, MCP Server, and CLI Batch Runners — works natively in Vite, tsx, raw Node.js,
 * and standalone bundle.zip without transpilation mismatches.
 */

export const DIAGRAM_MODES = ['auto', 'svg', 'crop', 'off'];
export const DEFAULT_DIAGRAM_MODE = 'auto';

export function normalizeDiagramMode(raw) {
  if (typeof raw !== 'string') return DEFAULT_DIAGRAM_MODE;
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'svg' || lowered === 'crop' || lowered === 'off' || lowered === 'auto') {
    return lowered;
  }
  return DEFAULT_DIAGRAM_MODE;
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'marker',
  'clippath',
  'line',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'path',
  'text',
  'tspan',
  'title',
  'desc',
]);

const FORBIDDEN_CONTAINER_TAGS = [
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'style',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'handler',
  'audio',
  'video',
  'meta',
  'link',
  'base',
  'form',
  'input',
  'textarea',
  'button',
  'select',
];

const FORBIDDEN_VOID_OR_OTHER_TAGS = new Set([
  ...FORBIDDEN_CONTAINER_TAGS,
  'use',
  'image',
  'feimage',
  'a',
  'switch',
  'cursor',
  'font',
  'font-face',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'xmlns',
  'viewbox',
  'width',
  'height',
  'preserveaspectratio',
  'id',
  'class',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'opacity',
  'transform',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'dx',
  'dy',
  'd',
  'points',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'direction',
  'unicode-bidi',
  'letter-spacing',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerwidth',
  'markerheight',
  'markerunits',
  'refx',
  'refy',
  'orient',
  'clip-path',
  'clippathunits',
  'vector-effect',
  'role',
  'aria-label',
]);

const ARABIC_SVG_FONT_STACK = 'Noto Sans Arabic, Noto Naskh Arabic, Cairo, Amiri, DejaVu Sans, sans-serif';

function clampDim(value, min, max, fallback) {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.round(Math.max(min, Math.min(max, value)));
}

function isSafeSvgAttrValue(attrLower, rawVal) {
  const val = String(rawVal || '').trim();
  if (!val) return true;
  const lower = val.toLowerCase();

  if (
    /javascript\s*:|vbscript\s*:|data\s*:|expression\s*\(|@import|https?:\/\/|ftp:\/\/|file:\/\//i.test(
      lower
    )
  ) {
    if (attrLower === 'xmlns' && lower === 'http://www.w3.org/2000/svg') {
      return true;
    }
    return false;
  }

  if (/url\s*\(/i.test(lower)) {
    const urls = val.match(/url\s*\([^)]*\)/gi) || [];
    for (const u of urls) {
      if (!/^url\(\s*['"]?#[A-Za-z_][A-Za-z0-9_.:-]*['"]?\s*\)$/i.test(u.trim())) {
        return false;
      }
    }
  }

  return true;
}

function sanitizeSvgTagAttributes(tagLower, rawAttrStr) {
  if (!rawAttrStr || !rawAttrStr.trim()) {
    if (tagLower === 'text' || tagLower === 'tspan') {
      return ` font-family="${ARABIC_SVG_FONT_STACK}"`;
    }
    return '';
  }
  const attrs = [];
  const attrRe = /([A-Za-z_][A-Za-z0-9_:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m;
  let hasFontFamily = false;

  while ((m = attrRe.exec(rawAttrStr)) !== null) {
    const attrName = m[1];
    const attrLower = attrName.toLowerCase();
    const rawVal = m[2] ?? m[3] ?? m[4] ?? '';

    if (attrLower.startsWith('on') || attrLower === 'href' || attrLower === 'xlink:href' || attrLower === 'style') {
      continue;
    }
    if (!ALLOWED_SVG_ATTRS.has(attrLower)) {
      continue;
    }
    if (!isSafeSvgAttrValue(attrLower, rawVal)) {
      continue;
    }

    let finalVal = rawVal.replace(/"/g, '&quot;');
    if (attrLower === 'font-family') {
      hasFontFamily = true;
      if (!/noto\s+sans\s+arabic|noto\s+naskh\s+arabic/i.test(finalVal)) {
        finalVal = ARABIC_SVG_FONT_STACK;
      }
    }
    attrs.push(`${attrName}="${finalVal}"`);
  }

  if ((tagLower === 'text' || tagLower === 'tspan') && !hasFontFamily) {
    attrs.push(`font-family="${ARABIC_SVG_FONT_STACK}"`);
  }

  return attrs.length > 0 ? ' ' + attrs.join(' ') : '';
}

function decodeBasicXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Strictly sanitizes an SVG diagram string using an explicit tag & attribute allowlist.
 * Guarantees crisp white background, valid xmlns/viewBox/width/height, Arabic font stack,
 * and zero active/script/external content.
 */
export function sanitizeDiagramSvg(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    return { valid: false, svg: '', width: 0, height: 0, error: 'Empty SVG input' };
  }

  let cleaned = rawInput
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const svgMatch = cleaned.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/i);
  if (!svgMatch) {
    return { valid: false, svg: '', width: 0, height: 0, error: 'Missing <svg> root element' };
  }
  cleaned = svgMatch[0];

  for (const tag of FORBIDDEN_CONTAINER_TAGS) {
    const pairedRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    cleaned = cleaned.replace(pairedRe, '');
  }

  const openTagMatch = cleaned.match(/^<svg\b([^>]*)>/i);
  const rawRootAttrs = openTagMatch ? openTagMatch[1] : '';

  let vbX = 0;
  let vbY = 0;
  let vbW = 0;
  let vbH = 0;
  const viewBoxMatch = rawRootAttrs.match(
    /\bviewBox\s*=\s*["']\s*([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)\s*["']/i
  );
  if (viewBoxMatch) {
    vbX = parseFloat(viewBoxMatch[1]);
    vbY = parseFloat(viewBoxMatch[2]);
    vbW = parseFloat(viewBoxMatch[3]);
    vbH = parseFloat(viewBoxMatch[4]);
  }

  const widthMatch = rawRootAttrs.match(/\bwidth\s*=\s*["']\s*(\d*\.?\d+)(?:px)?\s*["']/i);
  const heightMatch = rawRootAttrs.match(/\bheight\s*=\s*["']\s*(\d*\.?\d+)(?:px)?\s*["']/i);
  const attrW = widthMatch ? parseFloat(widthMatch[1]) : 0;
  const attrH = heightMatch ? parseFloat(heightMatch[1]) : 0;

  const finalW = clampDim(vbW > 0 ? vbW : attrW, 80, 1400, 380);
  const finalH = clampDim(vbH > 0 ? vbH : attrH, 60, 1200, 220);
  const normalizedViewBox =
    vbW > 0 && vbH > 0
      ? `${Number.isFinite(vbX) ? vbX : 0} ${Number.isFinite(vbY) ? vbY : 0} ${vbW} ${vbH}`
      : `0 0 ${finalW} ${finalH}`;

  const titleMatch = cleaned.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const caption = titleMatch
    ? decodeBasicXmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim()
    : undefined;

  cleaned = cleaned.replace(
    /<(\/?)([A-Za-z][A-Za-z0-9:-]*)([^>]*?)(\/?)>/g,
    (_full, closingSlash, tagName, attrs, selfSlash) => {
      const tagLower = tagName.toLowerCase();
      if (FORBIDDEN_VOID_OR_OTHER_TAGS.has(tagLower) || !ALLOWED_SVG_TAGS.has(tagLower)) {
        return '';
      }
      if (closingSlash) {
        return `</${tagName}>`;
      }
      if (tagLower === 'svg') {
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${normalizedViewBox}" width="${finalW}" height="${finalH}">`;
      }
      const safeAttrs = sanitizeSvgTagAttributes(tagLower, attrs);
      return `<${tagName}${safeAttrs}${selfSlash ? '/' : ''}>`;
    }
  );

  // Escape any unescaped ampersands in text content so strict XML parsers (librsvg / Word) never choke
  cleaned = cleaned.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');

  const hasWhiteBgRect = /<rect\b[^>]*(?:width\s*=\s*["'](?:100%|\d+)["'])[^>]*fill\s*=\s*["'](?:#fff(?:fff)?|white|#fbfbf9)["']/i.test(
    cleaned.slice(0, 700)
  );
  if (!hasWhiteBgRect) {
    const bgX = vbW > 0 && Number.isFinite(vbX) ? vbX : 0;
    const bgY = vbH > 0 && Number.isFinite(vbY) ? vbY : 0;
    const bgW = vbW > 0 ? vbW : finalW;
    const bgH = vbH > 0 ? vbH : finalH;
    cleaned = cleaned.replace(
      /(<svg\b[^>]*>)/i,
      `$1<rect x="${bgX}" y="${bgY}" width="${bgW}" height="${bgH}" fill="#FFFFFF"/>`
    );
  }

  if (!/<(?:line|rect|circle|ellipse|polygon|polyline|path|text)\b/i.test(cleaned)) {
    return { valid: false, svg: '', width: 0, height: 0, error: 'SVG contains no drawable elements' };
  }

  if (cleaned.length > 200_000) {
    return { valid: false, svg: '', width: 0, height: 0, error: 'SVG exceeds maximum safe size' };
  }

  return {
    valid: true,
    svg: cleaned,
    width: finalW,
    height: finalH,
    ...(caption ? { caption } : {}),
  };
}

export function svgToSafeDataUri(cleanSvg) {
  const sanitized = sanitizeDiagramSvg(cleanSvg);
  if (!sanitized.valid) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized.svg)}`;
}

const MAX_RASTER_DATA_URI_B64_CHARS = 8 * 1024 * 1024;

export function validateSafeRasterImageDataUri(uri) {
  if (!uri || typeof uri !== 'string') return { valid: false };
  const trimmed = uri.trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return { valid: false };
  const rawMime = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64 || base64.length < 16 || base64.length > MAX_RASTER_DATA_URI_B64_CHARS) {
    return { valid: false };
  }
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const docxType = mime === 'image/jpeg' ? 'jpg' : 'png';
  return { valid: true, mime, docxType, base64 };
}

export function base64ToUint8Array(base64) {
  const clean = String(base64 || '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binaryStr = atob(clean);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

export function utf8StringToUint8Array(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(str, 'utf-8');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i) & 0xff;
  return arr;
}

export function parseRasterImageDimensions(bytes) {
  if (!bytes || bytes.length < 24) return null;

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const width =
      ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    const height =
      ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    if (width > 0 && height > 0 && width <= 20000 && height <= 20000) {
      return { width, height };
    }
    return null;
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (segLen < 2) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        if (width > 0 && height > 0 && width <= 20000 && height <= 20000) {
          return { width, height };
        }
        return null;
      }
      offset += 2 + segLen;
    }
  }

  return null;
}

export function fitDiagramDimensionsForDocx(
  naturalWidth,
  naturalHeight,
  maxWidthPx = 490,
  maxHeightPx = 420
) {
  const safeW = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 380;
  const safeH = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 220;

  let targetW = safeW;
  let targetH = safeH;

  const scaleDown = Math.min(1, maxWidthPx / targetW, maxHeightPx / targetH);
  targetW = Math.round(targetW * scaleDown);
  targetH = Math.round(targetH * scaleDown);

  if (targetW < 180 && targetH < 140) {
    const scaleUp = Math.min(2.2, 220 / Math.max(1, targetW), maxHeightPx / Math.max(1, targetH));
    targetW = Math.round(targetW * scaleUp);
    targetH = Math.round(targetH * scaleUp);
  }

  return {
    width: Math.max(60, Math.min(maxWidthPx, targetW)),
    height: Math.max(45, Math.min(maxHeightPx, targetH)),
  };
}

export const MINIMAL_TRANSPARENT_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const DIAGRAM_FENCE_RE = /```(?:diagram-svg|svg)\s*\r?\n([\s\S]*?)\r?\n```/gi;
const XML_DIAGRAM_TAG_RE = /<diagram-svg\b[^>]*>([\s\S]*?)<\/diagram-svg>/gi;
const LOOSE_DIAGRAM_TAG_RE = /(?:^|\n)[ \t]*diagram-svg[ \t]*\r?\n([\s\S]*?)<\/diagram-svg>/gi;
const BARE_SVG_BLOCK_RE = /(?:^|\n)[ \t]*(<svg\b[\s\S]*?<\/svg>)[ \t]*(?=\r?\n|$)/gi;
const RASTER_DATA_IMG_RE = /!\[([^\]]*)\]\((data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+)\)/gi;
const DIAGRAM_CROP_DIRECTIVE_RE = /<!--\s*DIAGRAM_CROP\s*:\s*(\{[\s\S]*?\})\s*-->/gi;

function ensureSvgWrapper(body) {
  const trimmed = String(body || '').trim();
  if (!trimmed) return '';
  if (/<svg\b/i.test(trimmed)) return trimmed;
  // Rescue inner SVG elements when a model wrote <diagram-svg><rect width="360" height="160"/>...</diagram-svg>
  if (!/<(?:line|rect|circle|ellipse|polygon|polyline|path|text)\b/i.test(trimmed)) return '';
  const rectDims = trimmed.match(/<rect\b[^>]*\bwidth\s*=\s*["'](\d+(?:\.\d+)?)["'][^>]*\bheight\s*=\s*["'](\d+(?:\.\d+)?)["']/i);
  const w = rectDims ? Math.round(Number(rectDims[1])) : 380;
  const h = rectDims ? Math.round(Number(rectDims[2])) : 220;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${trimmed}\n</svg>`;
}

export function protectDiagramBlocks(markdown) {
  const entries = [];
  if (!markdown || typeof markdown !== 'string') {
    return { masked: '', vault: { entries } };
  }

  const stash = (raw) => {
    const idx = entries.length;
    entries.push(raw);
    return `__DIAGRAM_HOLD_${idx}__`;
  };

  const stashSvgBody = (body, fallbackRaw) => {
    const wrapped = ensureSvgWrapper(body);
    if (!wrapped) return fallbackRaw;
    const sanitized = sanitizeDiagramSvg(wrapped);
    if (!sanitized.valid) return '';
    return stash(`\`\`\`diagram-svg\n${sanitized.svg}\n\`\`\``);
  };

  let masked = markdown.replace(DIAGRAM_FENCE_RE, (full, body) => stashSvgBody(body, full));

  // Normalize XML-style <diagram-svg>...</diagram-svg> blocks if an LLM emitted XML tags instead of markdown fences
  masked = masked.replace(XML_DIAGRAM_TAG_RE, (_full, body) => `\n${stashSvgBody(body, '')}\n`);
  masked = masked.replace(LOOSE_DIAGRAM_TAG_RE, (_full, body) => `\n${stashSvgBody(body, '')}\n`);

  // Normalize standalone bare <svg ...>...</svg> blocks
  masked = masked.replace(BARE_SVG_BLOCK_RE, (_full, svgMarkup) => `\n${stashSvgBody(svgMarkup, '')}\n`);

  masked = masked.replace(RASTER_DATA_IMG_RE, (_full, alt, uri) => {
    const check = validateSafeRasterImageDataUri(uri);
    if (!check.valid || !check.mime || !check.base64) return '';
    const cleanAlt = String(alt || '').replace(/[\r\n]+/g, ' ').trim();
    return stash(`![${cleanAlt}](data:${check.mime};base64,${check.base64})`);
  });

  masked = masked.replace(DIAGRAM_CROP_DIRECTIVE_RE, (full) => stash(full));

  return { masked, vault: { entries } };
}

export function restoreDiagramBlocks(markdown, vault) {
  if (!markdown || !vault || !Array.isArray(vault.entries) || vault.entries.length === 0) {
    return markdown || '';
  }
  return markdown.replace(/__DIAGRAM_HOLD_(\d+)__/g, (_full, idxStr) => {
    const idx = Number(idxStr);
    return vault.entries[idx] ?? '';
  });
}

export function extractDiagramCropDirectives(markdown) {
  if (!markdown || typeof markdown !== 'string') return [];
  const results = [];
  const re = new RegExp(DIAGRAM_CROP_DIRECTIVE_RE.source, 'gi');
  let m;
  while ((m = re.exec(markdown)) !== null) {
    try {
      const parsed = JSON.parse(m[1]);
      if (!parsed || typeof parsed !== 'object') continue;
      const page = Math.max(1, Math.min(10000, Math.floor(Number(parsed.page) || 1)));
      const box = parsed.box;
      if (!Array.isArray(box) || box.length !== 4) continue;
      const nums = box.map((v) => Number(v));
      if (!nums.every((n) => Number.isFinite(n))) continue;
      const ymin = Math.max(0, Math.min(995, nums[0]));
      const xmin = Math.max(0, Math.min(995, nums[1]));
      const ymax = Math.max(ymin + 12, Math.min(1000, nums[2]));
      const xmax = Math.max(xmin + 12, Math.min(1000, nums[3]));
      if (ymax - ymin < 12 || xmax - xmin < 12) continue;
      const caption =
        typeof parsed.caption === 'string'
          ? parsed.caption.replace(/[\r\n\[\]]+/g, ' ').trim().slice(0, 160)
          : 'رسم توضيحي';
      results.push({
        fullMatch: m[0],
        page,
        box: [ymin, xmin, ymax, xmax],
        caption: caption || 'رسم توضيحي',
      });
    } catch {
      // Ignore malformed crop directive JSON
    }
  }
  return results;
}

export function stripDiagramsForPlainText(markdown) {
  if (!markdown || typeof markdown !== 'string') return '';
  return markdown
    .replace(DIAGRAM_FENCE_RE, (full, body) => {
      if (!/<svg\b/i.test(body)) return full;
      const titleMatch = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      const caption = titleMatch
        ? decodeBasicXmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim()
        : '';
      return caption ? `\n[رسم توضيحي: ${caption}]\n` : '\n[رسم توضيحي]\n';
    })
    .replace(RASTER_DATA_IMG_RE, (_full, alt) => {
      const cleanAlt = String(alt || '').trim();
      return cleanAlt ? `\n[شكل: ${cleanAlt}]\n` : '\n[شكل توضيحي]\n';
    })
    .replace(DIAGRAM_CROP_DIRECTIVE_RE, '');
}

export function countDiagramsInMarkdown(markdown) {
  if (!markdown || typeof markdown !== 'string') {
    return { svgCount: 0, imageCount: 0, total: 0 };
  }
  let svgCount = 0;
  const svgRe = new RegExp(DIAGRAM_FENCE_RE.source, 'gi');
  let sm;
  while ((sm = svgRe.exec(markdown)) !== null) {
    if (/<svg\b/i.test(sm[1])) svgCount++;
  }
  const imgMatches = markdown.match(new RegExp(RASTER_DATA_IMG_RE.source, 'gi')) || [];
  const imageCount = imgMatches.length;
  return { svgCount, imageCount, total: svgCount + imageCount };
}
