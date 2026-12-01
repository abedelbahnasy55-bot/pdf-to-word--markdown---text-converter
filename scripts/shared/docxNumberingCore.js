// shared/docxNumberingCore.ts
import JSZip from "jszip";
var IGN_WS_CLASS = " \\t\\u00A0\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF";
var LEADING_IGN_WS_RE = new RegExp(`^[${IGN_WS_CLASS}]*`);
var BIDI_MARKS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
var PAGE_NUMBER_MARKER_RE = /^[-–—]\s*[٠-٩\d]{1,4}\s*[-–—]\s*$/;
var ARABIC_ORDINALS_PATTERN = "(?:\u0627\u0644\u0623\u0648\u0644|\u0627\u0644\u062B\u0627\u0646\u064A|\u0627\u0644\u062B\u0627\u0644\u062B|\u0627\u0644\u0631\u0627\u0628\u0639|\u0627\u0644\u062E\u0627\u0645\u0633|\u0627\u0644\u0633\u0627\u062F\u0633|\u0627\u0644\u0633\u0627\u0628\u0639|\u0627\u0644\u062B\u0627\u0645\u0646|\u0627\u0644\u062A\u0627\u0633\u0639|\u0627\u0644\u0639\u0627\u0634\u0631|\u0627\u0644\u062D\u0627\u062F\u064A\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0646\u064A\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0644\u062B\\s+\u0639\u0634\u0631|\u0627\u0644\u0631\u0627\u0628\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u062E\u0627\u0645\u0633\\s+\u0639\u0634\u0631|\u0627\u0644\u0633\u0627\u062F\u0633\\s+\u0639\u0634\u0631|\u0627\u0644\u0633\u0627\u0628\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0645\u0646\\s+\u0639\u0634\u0631|\u0627\u0644\u062A\u0627\u0633\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u0639\u0634\u0631\u0648\u0646|\u0627\u0644\u0639\u0634\u0631\u064A\u0646)";
var ARABIC_ADVERB_ORDINALS_PATTERN = "(?:\u0623\u0648\u0644\u0627\u064B|\u0623\u0648\u0644\u064B\u0627|\u0623\u0648\u0644\u0627|\u062B\u0627\u0646\u064A\u0627\u064B|\u062B\u0627\u0646\u064A\u064B\u0627|\u062B\u0627\u0646\u064A\u0627|\u062B\u0627\u0644\u062B\u0627\u064B|\u062B\u0627\u0644\u062B\u064B\u0627|\u062B\u0627\u0644\u062B\u0627|\u0631\u0627\u0628\u0639\u0627\u064B|\u0631\u0627\u0628\u0639\u064B\u0627|\u0631\u0627\u0628\u0639\u0627|\u062E\u0627\u0645\u0633\u0627\u064B|\u062E\u0627\u0645\u0633\u064B\u0627|\u062E\u0627\u0645\u0633\u0627|\u0633\u0627\u062F\u0633\u0627\u064B|\u0633\u0627\u062F\u0633\u064B\u0627|\u0633\u0627\u062F\u0633\u0627|\u0633\u0627\u0628\u0639\u0627\u064B|\u0633\u0627\u0628\u0639\u064B\u0627|\u0633\u0627\u0628\u0639\u0627|\u062B\u0627\u0645\u0646\u0627\u064B|\u062B\u0627\u0645\u0646\u064B\u0627|\u062B\u0627\u0645\u0646\u0627|\u062A\u0627\u0633\u0639\u0627\u064B|\u062A\u0627\u0633\u0639\u064B\u0627|\u062A\u0627\u0633\u0639\u0627|\u0639\u0627\u0634\u0631\u0627\u064B|\u0639\u0627\u0634\u0631\u064B\u0627|\u0639\u0627\u0634\u0631\u0627)";
var ARABIC_LETTER_ATOM = "(?:\u0647\u0640|[\u0623\u0627\u0628\u062C\u062F\u0647\u0648\u0632\u062D\u0637\u064A])";
var GLUED_BODY_START = `(?=[\\u0621-\\u064Aa-zA-Z\uFD3F(\xAB"'\\u2460-\\u2473\\u2776-\\u2793])`;
var BRACKETED_QUESTION_RE = new RegExp(
  `^(\\[\\s*\u0627\u0644\u0633\u0624\u0627\u0644\\s+(?:${ARABIC_ORDINALS_PATTERN}|[\u0660-\u0669\\d]+)\\s*\\]\\s*[:.\\-\u2013\u2014]?)([${IGN_WS_CLASS}]*)(.*)$`,
  "s"
);
var QUESTION_LABEL_RE = new RegExp(
  `^((?:\u0633|\u062C)\\s*[:./-]?\\s*[\u0660-\u0669\\d]{1,3}\\s*[:.\\-)\u2013\u2014/]|(?:\u0633|\u062C)\\s*[:./]\\s*[\u0660-\u0669\\d]{1,3}(?=[${IGN_WS_CLASS}]+|$)|\u0633\u0624\u0627\u0644\\s*[\u0660-\u0669\\d]{1,3}\\s*[:.\\-)\u2013\u2014]|\u0627\u0644\u0633\u0624\u0627\u0644\\s+(?:${ARABIC_ORDINALS_PATTERN}|[\u0660-\u0669\\d]+)(?:\\s*[:.\\-\u2013\u2014](?=[${IGN_WS_CLASS}]+|$)|(?=$|[${IGN_WS_CLASS}]+(?!(?:\u0645\u0646|\u0641\u064A|\u0639\u0646|\u0639\u0644\u0649|\u0625\u0644\u0649|\u0627\u0644\u0630\u064A|\u0627\u0644\u062A\u064A|\u0643\u0627\u0646|\u0643\u0627\u0646\u062A|\u0647\u0648|\u0647\u064A)(?![\\u0621-\\u064A])))))([${IGN_WS_CLASS}]*)(.*)$`,
  "s"
);
var ORDINAL_LEAD_RE = new RegExp(
  `^(${ARABIC_ADVERB_ORDINALS_PATTERN}\\s*[:.\\-)\u2013\u2014])([${IGN_WS_CLASS}]*)(.*)$`,
  "s"
);
var CIRCLED_PREFIX_RE = new RegExp(
  `^([\\u2460-\\u2473\\u2776-\\u2793])([${IGN_WS_CLASS}]*)(.*)$`,
  "s"
);
var NUMERIC_PREFIX_RE = new RegExp(
  `^(?:(\\(\\s*[\u0660-\u0669\\d]{1,3}(?:\\.[\u0660-\u0669\\d]{1,2})?\\s*\\)\\s*[:.\\-\u2013\u2014]?|\\)\\s*[\u0660-\u0669\\d]{1,3}\\s*\\(|\\[\\s*[\u0660-\u0669\\d]{1,3}(?:\\.[\u0660-\u0669\\d]{1,2})?\\s*\\]\\s*[:.\\-\u2013\u2014]?|\\]\\s*[\u0660-\u0669\\d]{1,3}\\s*\\[)(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})|((?:[\u0660-\u0669\\d]{1,3}(?:\\.[\u0660-\u0669\\d]{1,2})+|[\u0660-\u0669\\d]{1,3})\\s*[)\\-\u2013\u2014:/\\]])(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})|((?:[\u0660-\u0669\\d]{1,3}(?:\\.[\u0660-\u0669\\d]{1,2})+|[\u0660-\u0669\\d]{1,3})\\s*\\.)([${IGN_WS_CLASS}]+)|([-\u2013\u2014]\\s*[\u0660-\u0669\\d]{1,3})([${IGN_WS_CLASS}]+))(.*)$`,
  "s"
);
var LETTER_PREFIX_RE = new RegExp(
  `^(?:(\\(\\s*(?:${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\)\\s*[:.\\-\u2013\u2014]?|\\)\\s*${ARABIC_LETTER_ATOM}\\s*\\(|\\[\\s*(?:${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\]\\s*[:.\\-\u2013\u2014]?)(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})|(${ARABIC_LETTER_ATOM}\\s*[)\\]])(?:([${IGN_WS_CLASS}]+)|()${GLUED_BODY_START})|(${ARABIC_LETTER_ATOM}\\s*[.\\-\u2013\u2014:/])([${IGN_WS_CLASS}]+)|([a-hA-H]\\s*[)\\].:])([${IGN_WS_CLASS}]+)|([a-hA-H]\\s*[\\-\u2013\u2014])([${IGN_WS_CLASS}]+))(.*)$`,
  "s"
);
var BULLET_PREFIX_RE = new RegExp(
  `^([-*+\u2022\u25AA\u25E6\u25CF\u25CB\u2013\u2014\u2756\u25C8\u25C6\u25C7\u25A0\u25A1\u25AB\u25B8\u25BA\u25C4\u2726\u27A2\u27A4\u2713\u2714\u2043\u2219\u2023\u2605])([${IGN_WS_CLASS}]+)(.*)$`,
  "s"
);
var STANDALONE_PREFIX_ONLY_RE = new RegExp(
  `^(?:(?:\u0633|\u062C)\\s*[:.]?\\s*[\u0660-\u0669\\d]{1,3}\\s*[:.\\-)\u2013\u2014]?|\u0633\u0624\u0627\u0644\\s*[\u0660-\u0669\\d]{1,3}\\s*[:.\\-\u2013\u2014]?|[\u0660-\u0669\\d]{1,3}\\s*[.\\-)\u2013\u2014:/\\]]|[-\u2013\u2014]\\s*[\u0660-\u0669\\d]{1,3}|\\(\\s*(?:[\u0660-\u0669\\d]{1,3}|${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\)|\\)\\s*(?:[\u0660-\u0669\\d]{1,3}|${ARABIC_LETTER_ATOM})\\s*\\(|\\[\\s*(?:[\u0660-\u0669\\d]{1,3}|${ARABIC_LETTER_ATOM}|[a-hA-H])\\s*\\]|[\\u2460-\\u2473\\u2776-\\u2793]|${ARABIC_LETTER_ATOM}\\s*[)\\-\u2013\u2014.])$`
);
var CIRCLED_NUMS = [
  "\u2460",
  "\u2461",
  "\u2462",
  "\u2463",
  "\u2464",
  "\u2465",
  "\u2466",
  "\u2467",
  "\u2468",
  "\u2469",
  "\u246A",
  "\u246B",
  "\u246C",
  "\u246D",
  "\u246E",
  "\u246F",
  "\u2470",
  "\u2471",
  "\u2472",
  "\u2473"
];
var ARABIC_CHOICE_LETTERS = ["\u0623", "\u0628", "\u062C", "\u062F", "\u0647\u0640", "\u0648", "\u0632", "\u062D", "\u0637", "\u064A"];
function decodeXmlEntities(raw) {
  if (!raw || !raw.includes("&")) return raw;
  return raw.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&#([0-9]+);/g, (_, dec) => {
    const code = parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
function encodeXmlEntities(plain) {
  return plain.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function toArabicIndicNumber(n) {
  return String(n).replace(/\d/g, (d) => "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669"[Number(d)]);
}
function cleanBidiMarks(s) {
  return s.replace(BIDI_MARKS_RE, "").trim();
}
function parseLeadingNumberValue(prefix) {
  const trimmed = cleanBidiMarks(prefix);
  const circledIdx = CIRCLED_NUMS.indexOf(trimmed);
  if (circledIdx >= 0) return circledIdx + 1;
  const dingbatCode = trimmed.codePointAt(0);
  if (dingbatCode && dingbatCode >= 10102 && dingbatCode <= 10111) {
    return dingbatCode - 10102 + 1;
  }
  if (dingbatCode && dingbatCode >= 10112 && dingbatCode <= 10121) {
    return dingbatCode - 10112 + 1;
  }
  if (dingbatCode && dingbatCode >= 10122 && dingbatCode <= 10131) {
    return dingbatCode - 10122 + 1;
  }
  const asciiDigits = trimmed.replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d)));
  const m = asciiDigits.match(/\d+/);
  if (m) return parseInt(m[0], 10);
  if (/هـ/.test(trimmed)) return 5;
  const letterMatch = trimmed.match(/[أابجدهوزحطي]/);
  if (letterMatch) {
    const ch = letterMatch[0] === "\u0627" ? "\u0623" : letterMatch[0] === "\u0647" ? "\u0647\u0640" : letterMatch[0];
    const idx = ARABIC_CHOICE_LETTERS.indexOf(ch);
    if (idx >= 0) return idx + 1;
  }
  const latinMatch = trimmed.match(/[a-hA-H]/);
  if (latinMatch) {
    return latinMatch[0].toLowerCase().charCodeAt(0) - 96;
  }
  return void 0;
}
function normalizeArabicSkeleton(input) {
  if (!input) return "";
  return input.replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").replace(/[أإآٱ]/g, "\u0627").replace(/ة/g, "\u0647").replace(/ى/g, "\u064A").replace(/ؤ/g, "\u0648").replace(/ئ/g, "\u064A").replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d))).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
function extractLeadingPrefix(text) {
  if (!text) return null;
  const leadingWs = text.match(LEADING_IGN_WS_RE)?.[0].length || 0;
  const trimmed = text.slice(leadingWs);
  if (!trimmed) return null;
  if (/^﴿/.test(trimmed) || PAGE_NUMBER_MARKER_RE.test(cleanBidiMarks(trimmed))) return null;
  const bracketedQ = trimmed.match(BRACKETED_QUESTION_RE);
  if (bracketedQ) {
    return {
      prefix: cleanBidiMarks(bracketedQ[1]),
      rawConsumeLength: leadingWs + bracketedQ[1].length + bracketedQ[2].length,
      category: "bracketed_question",
      body: bracketedQ[3],
      numericValue: parseLeadingNumberValue(bracketedQ[1])
    };
  }
  const qMatch = trimmed.match(QUESTION_LABEL_RE);
  if (qMatch) {
    return {
      prefix: cleanBidiMarks(qMatch[1]),
      rawConsumeLength: leadingWs + qMatch[1].length + qMatch[2].length,
      category: "question_label",
      body: qMatch[3],
      numericValue: parseLeadingNumberValue(qMatch[1])
    };
  }
  const ordMatch = trimmed.match(ORDINAL_LEAD_RE);
  if (ordMatch) {
    return {
      prefix: cleanBidiMarks(ordMatch[1]),
      rawConsumeLength: leadingWs + ordMatch[1].length + ordMatch[2].length,
      category: "ordinal",
      body: ordMatch[3]
    };
  }
  const circledMatch = trimmed.match(CIRCLED_PREFIX_RE);
  if (circledMatch) {
    return {
      prefix: circledMatch[1],
      rawConsumeLength: leadingWs + circledMatch[1].length + circledMatch[2].length,
      category: "circled",
      body: circledMatch[3],
      numericValue: parseLeadingNumberValue(circledMatch[1])
    };
  }
  const numMatch = trimmed.match(NUMERIC_PREFIX_RE);
  if (numMatch) {
    const rawPfx = numMatch[1] ?? numMatch[4] ?? numMatch[7] ?? numMatch[9] ?? "";
    const rawWs = numMatch[2] ?? numMatch[3] ?? numMatch[5] ?? numMatch[6] ?? numMatch[8] ?? numMatch[10] ?? "";
    const body = numMatch[11] ?? "";
    const cleanPfx = cleanBidiMarks(rawPfx);
    const digitsOnly = cleanPfx.replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d))).replace(/\D/g, "");
    if (digitsOnly.length >= 4) return null;
    return {
      prefix: cleanPfx,
      rawConsumeLength: leadingWs + rawPfx.length + rawWs.length,
      category: "numeric",
      body,
      numericValue: parseLeadingNumberValue(cleanPfx)
    };
  }
  const letterMatch = trimmed.match(LETTER_PREFIX_RE);
  if (letterMatch) {
    const rawPfx = letterMatch[1] ?? letterMatch[4] ?? letterMatch[7] ?? letterMatch[9] ?? letterMatch[11] ?? "";
    const rawWs = letterMatch[2] ?? letterMatch[3] ?? letterMatch[5] ?? letterMatch[6] ?? letterMatch[8] ?? letterMatch[10] ?? letterMatch[12] ?? "";
    const body = letterMatch[13] ?? "";
    const cleanPfx = cleanBidiMarks(rawPfx);
    return {
      prefix: cleanPfx,
      rawConsumeLength: leadingWs + rawPfx.length + rawWs.length,
      category: "letter",
      body,
      numericValue: parseLeadingNumberValue(cleanPfx)
    };
  }
  const bulletMatch = trimmed.match(BULLET_PREFIX_RE);
  if (bulletMatch) {
    return {
      prefix: bulletMatch[1],
      rawConsumeLength: leadingWs + bulletMatch[1].length + bulletMatch[2].length,
      category: "bullet",
      body: bulletMatch[3]
    };
  }
  return null;
}
function extractAllLeadingPrefixes(text, maxPasses = 4) {
  if (!text) {
    return {
      prefixes: [],
      combinedPrefix: "",
      rawConsumeLength: 0,
      body: "",
      firstCategory: null
    };
  }
  const prefixes = [];
  let totalConsume = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    const remaining = text.slice(totalConsume);
    const parsed = extractLeadingPrefix(remaining);
    if (!parsed) break;
    prefixes.push(parsed);
    totalConsume += parsed.rawConsumeLength;
    if (!text.slice(totalConsume).trim()) break;
  }
  const body = text.slice(totalConsume);
  const combinedPrefix = prefixes.map((p) => p.prefix).join(" ").trim();
  const numericValue = prefixes.find((p) => typeof p.numericValue === "number")?.numericValue;
  return {
    prefixes,
    combinedPrefix,
    rawConsumeLength: totalConsume,
    body,
    firstCategory: prefixes.length > 0 ? prefixes[0].category : null,
    numericValue
  };
}
function classifyNumFmt(rawFmt) {
  const f = (rawFmt || "").trim().toLowerCase();
  if (f === "bullet") return "bullet";
  if (f === "arabicalpha" || f === "arabicabjad") return "arabic_letter";
  if (f === "lowerletter" || f === "upperletter") return "latin_letter";
  if (f === "lowerroman" || f === "upperroman") return "roman";
  if (f === "none") return "other";
  return "decimal";
}
function parseNumberingDefinitions(numberingXml) {
  const result = /* @__PURE__ */ new Map();
  if (!numberingXml) return result;
  const abstractLevels = /* @__PURE__ */ new Map();
  const abstractRe = /<w:abstractNum\b[^>]*\bw:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g;
  let absMatch;
  while ((absMatch = abstractRe.exec(numberingXml)) !== null) {
    const absId = absMatch[1];
    const absInner = absMatch[2];
    const lvlMap = /* @__PURE__ */ new Map();
    const lvlRe = /<w:lvl\b[^>]*\bw:ilvl="([^"]+)"[^>]*>([\s\S]*?)<\/w:lvl>/g;
    let lvlMatch;
    while ((lvlMatch = lvlRe.exec(absInner)) !== null) {
      const ilvl = lvlMatch[1];
      const lvlInner = lvlMatch[2];
      const numFmt = lvlInner.match(/<w:numFmt\b[^>]*\bw:val="([^"]+)"/)?.[1] || "decimal";
      const startStr = lvlInner.match(/<w:start\b[^>]*\bw:val="([^"]+)"/)?.[1];
      const startParsed = startStr ? parseInt(startStr, 10) : 1;
      const start = Number.isFinite(startParsed) && startParsed >= 0 ? startParsed : 1;
      const lvlText = lvlInner.match(/<w:lvlText\b[^>]*\bw:val="([^"]*)"/)?.[1];
      lvlMap.set(ilvl, {
        numFmt,
        format: classifyNumFmt(numFmt),
        start,
        lvlText: lvlText !== void 0 ? decodeXmlEntities(lvlText) : void 0
      });
    }
    abstractLevels.set(absId, lvlMap);
  }
  const numRe = /<w:num\b[^>]*\bw:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g;
  let numMatch;
  while ((numMatch = numRe.exec(numberingXml)) !== null) {
    const numId = numMatch[1];
    const numInner = numMatch[2];
    const absId = numInner.match(/<w:abstractNumId\b[^>]*\bw:val="([^"]+)"/)?.[1];
    if (!absId) continue;
    const baseLevels = abstractLevels.get(absId);
    if (!baseLevels) continue;
    for (const [ilvl, def] of baseLevels.entries()) {
      result.set(`${numId}:${ilvl}`, { ...def });
    }
    const overrideRe = /<w:lvlOverride\b[^>]*\bw:ilvl="([^"]+)"[^>]*>([\s\S]*?)<\/w:lvlOverride>/g;
    let ovMatch;
    while ((ovMatch = overrideRe.exec(numInner)) !== null) {
      const ilvl = ovMatch[1];
      const ovInner = ovMatch[2];
      const existing = result.get(`${numId}:${ilvl}`) || {
        numFmt: "decimal",
        format: "decimal",
        start: 1
      };
      const startOvStr = ovInner.match(/<w:startOverride\b[^>]*\bw:val="([^"]+)"/)?.[1];
      const startOv = startOvStr ? parseInt(startOvStr, 10) : NaN;
      const lvlFmtOv = ovInner.match(/<w:numFmt\b[^>]*\bw:val="([^"]+)"/)?.[1];
      result.set(`${numId}:${ilvl}`, {
        ...existing,
        ...Number.isFinite(startOv) && startOv >= 0 ? { start: startOv } : {},
        ...lvlFmtOv ? { numFmt: lvlFmtOv, format: classifyNumFmt(lvlFmtOv) } : {}
      });
    }
  }
  return result;
}
function formatFlattenedAutoListPrefix(def, value) {
  const safeVal = Math.max(1, value);
  if (def?.format === "bullet") return "\u2022 ";
  if (def?.format === "arabic_letter") {
    return `(${ARABIC_CHOICE_LETTERS[(safeVal - 1) % ARABIC_CHOICE_LETTERS.length]}) `;
  }
  if (def?.format === "latin_letter") {
    const base = def.numFmt.toLowerCase() === "upperletter" ? 65 : 97;
    return `${String.fromCharCode(base + (safeVal - 1) % 26)}) `;
  }
  return `${toArabicIndicNumber(safeVal)}- `;
}
function collectNumberedStyleMap(stylesXml) {
  const resolved = /* @__PURE__ */ new Map();
  if (!stylesXml) return resolved;
  const styleMap = /* @__PURE__ */ new Map();
  const styleRe = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  let match;
  while ((match = styleRe.exec(stylesXml)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const typeMatch = attrs.match(/\bw:type="([^"]+)"/);
    if (typeMatch && typeMatch[1] !== "paragraph") continue;
    const idMatch = attrs.match(/\bw:styleId="([^"]+)"/);
    if (!idMatch) continue;
    const styleId = idMatch[1];
    const basedOnMatch = inner.match(/<w:basedOn\b[^>]*\bw:val="([^"]+)"/);
    const basedOn = basedOnMatch ? basedOnMatch[1] : null;
    let directState = "inherit";
    let numId;
    let ilvl;
    const numPrMatch = inner.match(/<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/);
    if (numPrMatch) {
      const numIdMatch = numPrMatch[1].match(/<w:numId\b[^>]*\bw:val="([^"]+)"/);
      const ilvlMatch = numPrMatch[1].match(/<w:ilvl\b[^>]*\bw:val="([^"]+)"/);
      if (numIdMatch && numIdMatch[1] === "0") {
        directState = "disabled";
      } else if (numIdMatch || ilvlMatch) {
        directState = "numbered";
        numId = numIdMatch ? numIdMatch[1] : "0";
        ilvl = ilvlMatch ? ilvlMatch[1] : "0";
      }
    }
    styleMap.set(styleId, { basedOn, directState, numId, ilvl });
  }
  const resolveStyle = (id, visited = /* @__PURE__ */ new Set()) => {
    if (visited.has(id)) return null;
    visited.add(id);
    const entry = styleMap.get(id);
    if (!entry) return null;
    if (entry.directState === "numbered") {
      return { numId: entry.numId || "0", ilvl: entry.ilvl || "0" };
    }
    if (entry.directState === "disabled") return null;
    if (entry.basedOn) return resolveStyle(entry.basedOn, visited);
    return null;
  };
  for (const styleId of styleMap.keys()) {
    const info = resolveStyle(styleId);
    if (info) {
      resolved.set(styleId, info);
    }
  }
  return resolved;
}
function collectNumberedStyleIds(stylesXml) {
  return new Set(collectNumberedStyleMap(stylesXml).keys());
}
function extractParagraphStyleId(pXml) {
  const m = pXml.match(/<w:pStyle\b[^>]*\bw:val="([^"]+)"/);
  return m ? m[1] : null;
}
function resolveEffectiveNumPr(pXml, numberedStyleMap) {
  const direct = extractNumPrIds(pXml);
  if (direct) {
    if (direct.numId === "0") return null;
    const numId = direct.numId || "0";
    const ilvl = direct.ilvl || "0";
    return { numId, ilvl, key: `${numId}:${ilvl}` };
  }
  if (numberedStyleMap && numberedStyleMap.size > 0) {
    const styleId = extractParagraphStyleId(pXml);
    if (styleId) {
      const inherited = numberedStyleMap.get(styleId);
      if (inherited && inherited.numId !== "0") {
        return {
          numId: inherited.numId,
          ilvl: inherited.ilvl,
          key: `${inherited.numId}:${inherited.ilvl}`
        };
      }
      if (inherited) {
        return { numId: inherited.numId, ilvl: inherited.ilvl, key: `style:${styleId}` };
      }
    }
  }
  return null;
}
function parseParagraphTextSpans(pXml) {
  const spans = [];
  const regex = /(<w:t(?:\s+[^>]*?[^/])?>)([\s\S]*?)<\/w:t>|(<w:tab\b(?:\s+[^>]*)?\/>|<w:tab\b(?:\s+[^>]*)?><\/w:tab>)|(<w:(?:br|cr)\b(?:\s+[^>]*)?\/>|<w:(?:br|cr)\b(?:\s+[^>]*)?><\/w:(?:br|cr)>)/g;
  let match;
  let cursor = 0;
  while ((match = regex.exec(pXml)) !== null) {
    if (match[1] !== void 0) {
      const openTag = match[1];
      const rawInner = match[2];
      const decoded = decodeXmlEntities(rawInner);
      const textStart = cursor;
      const textEnd = cursor + decoded.length;
      spans.push({
        kind: "text",
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag,
        rawInner,
        decoded,
        textStart,
        textEnd
      });
      cursor = textEnd;
    } else if (match[3] !== void 0) {
      const textStart = cursor;
      const textEnd = cursor + 1;
      spans.push({
        kind: "tab",
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag: "",
        rawInner: "",
        decoded: "	",
        textStart,
        textEnd
      });
      cursor = textEnd;
    } else if (match[4] !== void 0) {
      if (/\bw:type="(?:page|column)"/i.test(match[4])) continue;
      const textStart = cursor;
      const textEnd = cursor + 1;
      spans.push({
        kind: "br",
        tagStart: match.index,
        tagEnd: match.index + match[0].length,
        openTag: "",
        rawInner: "",
        decoded: "\n",
        textStart,
        textEnd
      });
      cursor = textEnd;
    }
  }
  const fullText = spans.map((s) => s.decoded).join("");
  return { spans, fullText };
}
function ensureXmlSpacePreserve(openTag, newDecodedText) {
  if (!newDecodedText) return openTag;
  const needsPreserve = /^\s|\s$/.test(newDecodedText);
  if (!needsPreserve) return openTag;
  if (/xml:space=/.test(openTag)) return openTag;
  return openTag.replace(/^<w:t/, '<w:t xml:space="preserve"');
}
function replaceParagraphLeadingText(pXml, spans, replaceLen, replacement) {
  if (spans.length === 0) return pXml;
  const updatedSpans = [];
  let insertedReplacement = false;
  for (const span of spans) {
    if (span.kind === "tab") {
      if (span.textEnd <= replaceLen) {
        updatedSpans.push({ span, nextDecoded: "", deleteTab: true });
      }
      continue;
    }
    if (span.kind === "br") {
      continue;
    }
    if (replaceLen === 0) {
      if (!insertedReplacement && replacement.length > 0) {
        if (span.decoded.length === 0 && spans.some((s) => s.kind === "text" && s.decoded.length > 0)) {
          continue;
        }
        updatedSpans.push({ span, nextDecoded: replacement + span.decoded });
        insertedReplacement = true;
        break;
      }
      continue;
    }
    if (span.textEnd <= replaceLen) {
      if (!insertedReplacement && replacement.length > 0) {
        updatedSpans.push({ span, nextDecoded: replacement });
        insertedReplacement = true;
      } else {
        updatedSpans.push({ span, nextDecoded: "" });
      }
    } else if (span.textStart < replaceLen && span.textEnd > replaceLen) {
      const remainder = span.decoded.slice(replaceLen - span.textStart);
      const nextDecoded = (!insertedReplacement ? replacement : "") + remainder;
      insertedReplacement = true;
      updatedSpans.push({ span, nextDecoded });
    } else if (!insertedReplacement && replacement.length > 0) {
      updatedSpans.push({ span, nextDecoded: replacement + span.decoded });
      insertedReplacement = true;
      break;
    }
  }
  let out = pXml;
  for (let i = updatedSpans.length - 1; i >= 0; i--) {
    const { span, nextDecoded, deleteTab } = updatedSpans[i];
    if (deleteTab) {
      out = out.slice(0, span.tagStart) + out.slice(span.tagEnd);
    } else {
      const nextOpenTag = ensureXmlSpacePreserve(span.openTag, nextDecoded);
      const nextTagXml = `${nextOpenTag}${encodeXmlEntities(nextDecoded)}</w:t>`;
      out = out.slice(0, span.tagStart) + nextTagXml + out.slice(span.tagEnd);
    }
  }
  return out;
}
function extractNumPrIds(pXml) {
  const m = pXml.match(/<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/);
  if (!m) return null;
  const inner = m[1];
  const ilvlMatch = inner.match(/<w:ilvl\b[^>]*w:val="([^"]+)"/);
  const numIdMatch = inner.match(/<w:numId\b[^>]*w:val="([^"]+)"/);
  return {
    ilvl: ilvlMatch ? ilvlMatch[1] : "0",
    numId: numIdMatch ? numIdMatch[1] : void 0
  };
}
function paragraphHasActiveAutoList(pXml, numberedStyleIds) {
  const direct = extractNumPrIds(pXml);
  if (direct) {
    return direct.numId !== "0";
  }
  if (numberedStyleIds && numberedStyleIds.size > 0) {
    const styleId = extractParagraphStyleId(pXml);
    if (styleId && numberedStyleIds.has(styleId)) {
      return true;
    }
  }
  return false;
}
function stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds) {
  const direct = extractNumPrIds(pXml);
  const styleId = extractParagraphStyleId(pXml);
  const inheritsNumbering = Boolean(styleId && numberedStyleIds && numberedStyleIds.has(styleId));
  if (direct) {
    if (direct.numId === "0") {
      return { xml: pXml, removed: false };
    }
    if (inheritsNumbering) {
      const overridden = pXml.replace(
        /<w:numPr\b[^>]*>[\s\S]*?<\/w:numPr>/g,
        '<w:numPr><w:numId w:val="0"/></w:numPr>'
      );
      return { xml: overridden, removed: true };
    }
    const cleaned = pXml.replace(/<w:numPr\b[^>]*>[\s\S]*?<\/w:numPr>/g, "");
    return { xml: cleaned, removed: true };
  }
  if (inheritsNumbering) {
    const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
    if (pPrMatch && pPrMatch.index !== void 0) {
      const pPrFull = pPrMatch[0];
      const pPrInner = pPrMatch[1];
      const preNumPrRe = /^(?:\s*<(?:w:pStyle|w:keepNext|w:keepLines|w:pageBreakBefore|w:framePr|w:widowControl)\b(?:\s+[^>]*)?(?:\/>|>[\s\S]*?<\/(?:w:pStyle|w:keepNext|w:keepLines|w:pageBreakBefore|w:framePr|w:widowControl)>))*/;
      const preMatch = pPrInner.match(preNumPrRe);
      const insertAt = preMatch ? preMatch[0].length : 0;
      const openEndIdx = pPrFull.indexOf(">") + 1;
      const nextPPr = pPrFull.slice(0, openEndIdx + insertAt) + '<w:numPr><w:numId w:val="0"/></w:numPr>' + pPrFull.slice(openEndIdx + insertAt);
      const overridden2 = pXml.slice(0, pPrMatch.index) + nextPPr + pXml.slice(pPrMatch.index + pPrFull.length);
      return { xml: overridden2, removed: true };
    }
    if (/<w:pPr\s*\/>/.test(pXml)) {
      const overridden2 = pXml.replace(
        /<w:pPr\s*\/>/,
        '<w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>'
      );
      return { xml: overridden2, removed: true };
    }
    const overridden = pXml.replace(
      /(<w:p(?:\s[^>]*)?>)/,
      '$1<w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>'
    );
    return { xml: overridden, removed: true };
  }
  return { xml: pXml, removed: false };
}
function iterateDocumentParagraphs(docXml, callback) {
  const tokenRe = /<w:tc\b[^>]*>|<\/w:tc>|<w:p(?:\s[^>]*)?>|<\/w:p>|<w:p\s*\/>/g;
  let tcDepth = 0;
  let pStart = -1;
  let pInsideTable = false;
  let pIndex = 0;
  let lastEmit = 0;
  const parts = [];
  let match;
  while ((match = tokenRe.exec(docXml)) !== null) {
    const tok = match[0];
    if (tok.startsWith("<w:tc")) {
      tcDepth++;
    } else if (tok === "</w:tc>") {
      tcDepth = Math.max(0, tcDepth - 1);
    } else if (/^<w:p(?:\s[^>]*)?>$/.test(tok)) {
      if (pStart === -1) {
        pStart = match.index;
        pInsideTable = tcDepth > 0;
      }
    } else if (tok === "</w:p>") {
      if (pStart !== -1) {
        const pEnd = match.index + tok.length;
        const pXml = docXml.slice(pStart, pEnd);
        const replacement = callback(pXml, pIndex, pInsideTable);
        pIndex++;
        if (replacement !== pXml) {
          parts.push(docXml.slice(lastEmit, pStart));
          if (replacement !== null) {
            parts.push(replacement);
          }
          lastEmit = pEnd;
        }
        pStart = -1;
      }
    }
  }
  parts.push(docXml.slice(lastEmit));
  return parts.join("");
}
function isHeadingStyleParagraph(pXml) {
  return /<w:pStyle\b[^>]*w:val="(?:Heading|Title|Subtitle)[^"]*"/i.test(pXml);
}
async function stripAllNumberingFromDocx(docxBytes, options = {}) {
  const {
    stripWordAutoLists = true,
    stripQuestionLabels = true,
    stripNumericLists = true,
    stripLetteredChoices = true,
    stripCircledNumbers = true,
    stripBullets = true,
    removeOrphanPrefixParagraphs = true,
    preserveQuranVerses = true,
    includeTables = false
  } = options;
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 word/document.xml.");
  }
  const originalXml = await docXmlFile.async("text");
  const stylesXml = await zip.file("word/styles.xml")?.async("text") || null;
  const numberedStyleIds = collectNumberedStyleIds(stylesXml);
  const changes = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;
  let removedOrphans = 0;
  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;
    let currentXml = pXml;
    let autoListWasRemoved = false;
    if (stripWordAutoLists) {
      const strippedList = stripEffectiveNumPrFromParagraph(currentXml, numberedStyleIds);
      if (strippedList.removed) {
        currentXml = strippedList.xml;
        autoListWasRemoved = true;
        autoListsRemoved++;
      }
    }
    const { spans, fullText } = parseParagraphTextSpans(currentXml);
    const trimmed = cleanBidiMarks(fullText);
    if (!trimmed) {
      if (autoListWasRemoved) {
        modifiedParagraphs++;
      }
      return currentXml;
    }
    if (preserveQuranVerses && /^﴿[^﴾]+﴾\s*$/.test(trimmed)) {
      if (autoListWasRemoved) modifiedParagraphs++;
      return currentXml;
    }
    if (removeOrphanPrefixParagraphs && STANDALONE_PREFIX_ONLY_RE.test(trimmed)) {
      removedOrphans++;
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "removed_orphan",
        before: trimmed,
        after: "",
        autoListRemoved: autoListWasRemoved || void 0
      });
      return null;
    }
    let totalConsume = 0;
    let remaining = fullText;
    for (let pass = 0; pass < 4; pass++) {
      const parsed = extractLeadingPrefix(remaining);
      if (!parsed) break;
      const shouldStrip = (parsed.category === "question_label" || parsed.category === "bracketed_question" || parsed.category === "ordinal") && stripQuestionLabels || parsed.category === "numeric" && stripNumericLists || parsed.category === "letter" && stripLetteredChoices || parsed.category === "circled" && stripCircledNumbers || parsed.category === "bullet" && stripBullets;
      if (!shouldStrip) break;
      totalConsume += parsed.rawConsumeLength;
      remaining = fullText.slice(totalConsume);
    }
    if (totalConsume > 0) {
      const afterText = cleanBidiMarks(fullText.slice(totalConsume));
      if (!afterText && removeOrphanPrefixParagraphs && !insideTable) {
        removedOrphans++;
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: "removed_orphan",
          before: trimmed,
          after: "",
          autoListRemoved: autoListWasRemoved || void 0
        });
        return null;
      }
      currentXml = replaceParagraphLeadingText(currentXml, spans, totalConsume, "");
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "stripped",
        before: trimmed,
        after: afterText,
        autoListRemoved: autoListWasRemoved || void 0
      });
      return currentXml;
    }
    if (autoListWasRemoved) {
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "stripped",
        before: `[\u062A\u0631\u0642\u064A\u0645 \u062A\u0644\u0642\u0627\u0626\u064A] ${trimmed}`,
        after: trimmed,
        autoListRemoved: true
      });
    }
    return currentXml;
  });
  zip.file("word/document.xml", updatedXml);
  const outBuf = await zip.generateAsync({ type: "uint8array" });
  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans
    },
    changes
  };
}
function stripInlineMarkdownForMatching(rawLine) {
  return String(rawLine || "").replace(BIDI_MARKS_RE, "").replace(/^#{1,6}\s+/, "").replace(/^>\s+/, "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/__(.*?)__/g, "$1").replace(/<\/?(?:u|b|i|strong|em|mark)\b[^>]*>/gi, "").replace(/^\*\*|\*\*$/g, "").trim();
}
function buildPdfSourceEntries(pdfTextOrLines) {
  const rawLines = Array.isArray(pdfTextOrLines) ? pdfTextOrLines : String(pdfTextOrLines || "").split(/\r?\n/);
  const multiChoiceSplitRe = /(?:^|(?<=[\s.،؟:()]))(?:[\u2460-\u2473\u2776-\u2793]\s*|\(\s*(?:هـ|[أابجدهوزحطي]|[٠-٩\d]{1,2}|[a-hA-H])\s*\)\s*|(?:هـ|[أابجدهوزحطي])\s*[)\-–—]\s+|[٠-٩\d]{1,2}[)\-–—]\s+)/g;
  const exploded = [];
  for (const rLine of rawLines) {
    const trimmed = stripInlineMarkdownForMatching(rLine);
    if (!trimmed || trimmed === "---PAGE_BREAK---") continue;
    const matches = [...trimmed.matchAll(multiChoiceSplitRe)];
    if (matches.length >= 2 && !/﴿/.test(trimmed)) {
      let rem = trimmed;
      const pieces = [];
      for (let i = matches.length - 1; i >= 0; i--) {
        const idx = matches[i].index || 0;
        const piece = rem.slice(idx).trim();
        rem = rem.slice(0, idx).trim();
        if (piece) pieces.unshift(piece);
      }
      if (rem) exploded.push(rem);
      exploded.push(...pieces);
    } else {
      exploded.push(trimmed);
    }
  }
  const entries = [];
  for (const line of exploded) {
    const parsedChain = extractAllLeadingPrefixes(line);
    const first = parsedChain.prefixes[0] || null;
    const isBracketedQuestion = Boolean(
      parsedChain.prefixes.some((p) => p.category === "bracketed_question")
    );
    const prefix = parsedChain.combinedPrefix;
    const body = parsedChain.body.trim();
    const isStandaloneHeader = Boolean(
      prefix && !body && (isBracketedQuestion || first?.category === "question_label" || first?.category === "ordinal")
    );
    const bodySkeleton = normalizeArabicSkeleton(body);
    const fullSkeleton = normalizeArabicSkeleton(line);
    if (!fullSkeleton) continue;
    entries.push({
      rawLine: line,
      prefix,
      prefixCategory: first ? first.category : null,
      body,
      fullText: line,
      bodySkeleton,
      fullSkeleton,
      isBracketedQuestion,
      isStandaloneHeader
    });
  }
  return entries;
}
function bigramDiceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) {
    return a === b ? 1 : 0;
  }
  const bigramsA = /* @__PURE__ */ new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return 2 * intersection / (a.length - 1 + (b.length - 1));
}
function tokenOverlapSimilarity(a, b) {
  const tokA = a.split(" ").filter(Boolean);
  const tokB = b.split(" ").filter(Boolean);
  if (tokA.length === 0 || tokB.length === 0) return 0;
  const setB = new Set(tokB);
  let hits = 0;
  for (const t of tokA) {
    if (setB.has(t)) hits++;
  }
  return 2 * hits / (tokA.length + tokB.length);
}
function computeSkeletonSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dice = bigramDiceSimilarity(a, b);
  const tok = tokenOverlapSimilarity(a, b);
  return dice * 0.6 + tok * 0.4;
}
var EXOTIC_HEAD_WORD_RE = /^(?:س|ج|سؤال|مسألة|مساله|رقم|بند|فقرة|فقره|تدريب|مثال|تمرين|نشاط|نقطة|نقطه|فرع|عنصر|قضية|قضيه|مطلب|اول|ثاني|ثالث|رابع|خامس|q|no|num|item|ex|part|sec)$/i;
function looksLikeExoticPrefixHead(headSkeleton, rawHeadSlice) {
  if (!headSkeleton || headSkeleton.length > 22) return false;
  if (/\d/.test(headSkeleton)) return true;
  if (/[:.\-)(\[\]\/•❖◈◆◇■□—–=>#]/.test(rawHeadSlice)) return true;
  const tokens = headSkeleton.split(" ").filter(Boolean);
  if (tokens.length === 1 && (tokens[0].length <= 2 || EXOTIC_HEAD_WORD_RE.test(tokens[0]))) {
    return true;
  }
  if (tokens.length === 2 && EXOTIC_HEAD_WORD_RE.test(tokens[0])) {
    return true;
  }
  return false;
}
function findExoticLeadingPrefixBoundary(fullText, startOffset, targetBody) {
  const remaining = fullText.slice(startOffset);
  const targetBodySkeleton = normalizeArabicSkeleton(targetBody);
  const remSkeleton = normalizeArabicSkeleton(remaining);
  if (!targetBodySkeleton || targetBodySkeleton.length < 4 || !remSkeleton) return null;
  if (remSkeleton === targetBodySkeleton) return null;
  const remTokens = remSkeleton.split(" ").filter(Boolean);
  const targetTokens = targetBodySkeleton.split(" ").filter(Boolean);
  if (remTokens.length <= targetTokens.length || targetTokens.length === 0) return null;
  const baseSim = computeSkeletonSimilarity(remSkeleton, targetBodySkeleton);
  const maxHeadTokens = Math.min(3, remTokens.length - targetTokens.length);
  const firstTargetToken = targetTokens[0];
  const wordMatches = [...remaining.matchAll(/[\p{L}\p{N}]+/gu)];
  if (wordMatches.length <= 1) return null;
  for (let k = 1; k <= maxHeadTokens; k++) {
    const tailSkeleton = remTokens.slice(k).join(" ");
    const tailSim = computeSkeletonSimilarity(tailSkeleton, targetBodySkeleton);
    if (tailSim < 0.88) continue;
    if (tailSim <= baseSim + 0.04 && tailSkeleton !== targetBodySkeleton) continue;
    let normTokenIdx = 0;
    let boundaryCharIdx = -1;
    for (const wm of wordMatches) {
      const tokNorm = normalizeArabicSkeleton(wm[0]);
      if (!tokNorm) continue;
      const parts = tokNorm.split(" ").filter(Boolean);
      if (normTokenIdx === k && parts[0] === firstTargetToken) {
        boundaryCharIdx = wm.index ?? -1;
        break;
      }
      normTokenIdx += parts.length;
    }
    if (boundaryCharIdx <= 0 || boundaryCharIdx > 28) continue;
    const rawHead = remaining.slice(0, boundaryCharIdx);
    const headSkeleton = remTokens.slice(0, k).join(" ");
    if (looksLikeExoticPrefixHead(headSkeleton, rawHead)) {
      return startOffset + boundaryCharIdx;
    }
  }
  return null;
}
async function syncDocxNumberingWithPdf(docxBytes, pdfTextOrLines, options = {}) {
  const {
    removeInventedOrphans = true,
    stripConflictingAutoLists = true,
    includeTables = false,
    minMatchScore = 0.72
  } = options;
  const pdfEntries = buildPdfSourceEntries(pdfTextOrLines);
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 word/document.xml.");
  }
  const originalXml = await docXmlFile.async("text");
  const stylesXml = await zip.file("word/styles.xml")?.async("text") || null;
  const numberedStyleIds = collectNumberedStyleIds(stylesXml);
  const changes = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;
  let removedOrphans = 0;
  let matchedWithPdf = 0;
  const usedPdfIndices = /* @__PURE__ */ new Set();
  let pdfCursor = 0;
  const pdfExactStandalonePrefixes = new Set(
    pdfEntries.filter((e) => !e.bodySkeleton && e.prefix).map((e) => normalizeArabicSkeleton(e.prefix))
  );
  const findBestPdfMatch = (docBodyRaw, docBodySkeleton, docFullSkeleton) => {
    if (!docBodySkeleton && !docFullSkeleton) return null;
    let bestIdx = -1;
    let bestScore = 0;
    const windowStart = Math.max(0, pdfCursor - 3);
    const windowEnd = Math.min(pdfEntries.length, pdfCursor + 25);
    const evaluateRange = (start, end) => {
      for (let idx = start; idx < end; idx++) {
        if (usedPdfIndices.has(idx)) continue;
        const entry = pdfEntries[idx];
        let score = 0;
        if (entry.isBracketedQuestion || entry.isStandaloneHeader) {
          score = Math.max(
            computeSkeletonSimilarity(docFullSkeleton, entry.fullSkeleton),
            docBodySkeleton ? computeSkeletonSimilarity(docBodySkeleton, entry.fullSkeleton) : 0
          );
        } else if (entry.bodySkeleton && docBodySkeleton) {
          score = computeSkeletonSimilarity(docBodySkeleton, entry.bodySkeleton);
          if (score < minMatchScore && entry.bodySkeleton.length >= 4) {
            const exoticBoundary = findExoticLeadingPrefixBoundary(docBodyRaw, 0, entry.body);
            if (exoticBoundary !== null) {
              const strippedTailSkel = normalizeArabicSkeleton(docBodyRaw.slice(exoticBoundary));
              const tailScore = computeSkeletonSimilarity(strippedTailSkel, entry.bodySkeleton);
              if (tailScore >= Math.max(minMatchScore, 0.86)) {
                score = Math.max(score, tailScore - 0.01);
              }
            }
          }
        } else {
          score = computeSkeletonSimilarity(docFullSkeleton, entry.fullSkeleton);
        }
        if (idx >= pdfCursor && idx <= pdfCursor + 6 && score >= minMatchScore) {
          score = Math.min(1.02, score + 0.02);
        }
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    };
    evaluateRange(windowStart, windowEnd);
    if (bestScore < minMatchScore) {
      evaluateRange(0, pdfEntries.length);
    }
    if (bestIdx >= 0 && bestScore >= minMatchScore) {
      return { entry: pdfEntries[bestIdx], idx: bestIdx, score: bestScore };
    }
    return null;
  };
  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;
    const { spans, fullText } = parseParagraphTextSpans(pXml);
    const trimmed = cleanBidiMarks(fullText);
    if (!trimmed) return pXml;
    if (removeInventedOrphans && STANDALONE_PREFIX_ONLY_RE.test(trimmed) && !pdfExactStandalonePrefixes.has(normalizeArabicSkeleton(trimmed))) {
      removedOrphans++;
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "removed_orphan",
        before: trimmed,
        after: ""
      });
      return null;
    }
    const docChain = extractAllLeadingPrefixes(fullText);
    const docBody = docChain.prefixes.length > 0 ? docChain.body.trim() : trimmed;
    const docBodySkeleton = normalizeArabicSkeleton(docBody);
    const docFullSkeleton = normalizeArabicSkeleton(trimmed);
    const best = findBestPdfMatch(
      docChain.prefixes.length > 0 ? docChain.body : fullText,
      docBodySkeleton,
      docFullSkeleton
    );
    if (!best) {
      if (stripConflictingAutoLists && docChain.prefixes.length > 0 && paragraphHasActiveAutoList(pXml, numberedStyleIds)) {
        const strippedList = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
        if (strippedList.removed) {
          autoListsRemoved++;
          modifiedParagraphs++;
          changes.push({
            paragraphIndex: pIdx,
            kind: "synced",
            before: `[\u062A\u0631\u0642\u064A\u0645 \u062A\u0644\u0642\u0627\u0626\u064A \u0645\u0632\u062F\u0648\u062C] ${trimmed}`,
            after: trimmed,
            autoListRemoved: true
          });
          return strippedList.xml;
        }
      }
      return pXml;
    }
    matchedWithPdf++;
    usedPdfIndices.add(best.idx);
    if (best.idx >= pdfCursor) {
      pdfCursor = best.idx + 1;
    }
    const { entry } = best;
    let currentXml = pXml;
    let autoListWasRemoved = false;
    if (stripConflictingAutoLists) {
      const strippedList = stripEffectiveNumPrFromParagraph(currentXml, numberedStyleIds);
      if (strippedList.removed) {
        currentXml = strippedList.xml;
        autoListWasRemoved = true;
        autoListsRemoved++;
      }
    }
    const activeSpans = autoListWasRemoved ? parseParagraphTextSpans(currentXml).spans : spans;
    if (entry.isStandaloneHeader && !entry.body) {
      if (trimmed !== entry.prefix) {
        currentXml = replaceParagraphLeadingText(currentXml, activeSpans, fullText.length, entry.prefix);
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: "synced",
          before: trimmed,
          after: entry.prefix,
          pdfReference: entry.rawLine,
          autoListRemoved: autoListWasRemoved || void 0
        });
        return currentXml;
      }
      if (autoListWasRemoved) {
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: "synced",
          before: `[\u062A\u0631\u0642\u064A\u0645 \u062A\u0644\u0642\u0627\u0626\u064A] ${trimmed}`,
          after: trimmed,
          pdfReference: entry.rawLine,
          autoListRemoved: true
        });
      }
      return currentXml;
    }
    const leadingWs = fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
    let replaceLen = docChain.prefixes.length > 0 ? docChain.rawConsumeLength : leadingWs;
    if (entry.body) {
      const exoticBoundary = findExoticLeadingPrefixBoundary(fullText, replaceLen, entry.body);
      if (exoticBoundary !== null && exoticBoundary > replaceLen) {
        replaceLen = exoticBoundary;
      }
    }
    if (entry.prefix) {
      const leftover = extractAllLeadingPrefixes(fullText.slice(replaceLen));
      if (leftover.prefixes.length > 0 && leftover.body.trim().length > 0) {
        replaceLen += leftover.rawConsumeLength;
      }
    }
    const hadConsumedTab = activeSpans.some((s) => s.kind === "tab" && s.textEnd <= replaceLen);
    const currentPrefix = cleanBidiMarks(fullText.slice(0, replaceLen));
    const targetPrefix = entry.prefix;
    if (currentPrefix !== targetPrefix || hadConsumedTab) {
      const remainingBody = fullText.slice(replaceLen);
      const nextPrefixInsert = targetPrefix ? remainingBody.trim().length > 0 ? `${targetPrefix} ` : targetPrefix : "";
      currentXml = replaceParagraphLeadingText(currentXml, activeSpans, replaceLen, nextPrefixInsert);
      const afterText = cleanBidiMarks(`${nextPrefixInsert}${remainingBody}`);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "synced",
        before: trimmed,
        after: afterText,
        pdfReference: entry.rawLine,
        autoListRemoved: autoListWasRemoved || void 0
      });
      return currentXml;
    }
    if (autoListWasRemoved) {
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "synced",
        before: `[\u062A\u0631\u0642\u064A\u0645 \u062A\u0644\u0642\u0627\u0626\u064A] ${trimmed}`,
        after: trimmed,
        pdfReference: entry.rawLine,
        autoListRemoved: true
      });
    }
    return currentXml;
  });
  zip.file("word/document.xml", updatedXml);
  const outBuf = await zip.generateAsync({ type: "uint8array" });
  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans,
      matchedWithPdf
    },
    changes
  };
}
function formatNumberForStyle(style, num) {
  const safeNum = Math.max(1, num);
  switch (style) {
    case "arabic_indic_dash":
      return `${toArabicIndicNumber(safeNum)}-`;
    case "western_dash":
      return `${safeNum}-`;
    case "arabic_paren":
      return `(${toArabicIndicNumber(safeNum)})`;
    case "circled":
      return CIRCLED_NUMS[safeNum - 1] || `(${toArabicIndicNumber(safeNum)})`;
    case "arabic_letters_paren":
      return `(${ARABIC_CHOICE_LETTERS[(safeNum - 1) % ARABIC_CHOICE_LETTERS.length]})`;
    case "flatten_auto_lists":
    default:
      return `${toArabicIndicNumber(safeNum)}-`;
  }
}
async function restyleDocxNumbering(docxBytes, targetStyle, options = {}) {
  const { includeTables = false, resetCounterOnHeadings = true } = options;
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 word/document.xml.");
  }
  const originalXml = await docXmlFile.async("text");
  const stylesXml = await zip.file("word/styles.xml")?.async("text") || null;
  const numberingXml = await zip.file("word/numbering.xml")?.async("text") || null;
  const numberedStyleMap = collectNumberedStyleMap(stylesXml);
  const numberedStyleIds = new Set(numberedStyleMap.keys());
  const numberingDefs = parseNumberingDefinitions(numberingXml);
  const changes = [];
  let totalParagraphs = 0;
  let modifiedParagraphs = 0;
  let autoListsRemoved = 0;
  const autoListCounters = /* @__PURE__ */ new Map();
  let sequentialCounter = 0;
  const updatedXml = iterateDocumentParagraphs(originalXml, (pXml, pIdx, insideTable) => {
    totalParagraphs++;
    if (insideTable && !includeTables) return pXml;
    const { spans, fullText } = parseParagraphTextSpans(pXml);
    const trimmed = cleanBidiMarks(fullText);
    if (!trimmed) return pXml;
    if (resetCounterOnHeadings && isHeadingStyleParagraph(pXml)) {
      sequentialCounter = 0;
      autoListCounters.clear();
      return pXml;
    }
    const hasActiveAutoList = paragraphHasActiveAutoList(pXml, numberedStyleIds);
    const effectiveNum = resolveEffectiveNumPr(pXml, numberedStyleMap);
    if (targetStyle === "flatten_auto_lists") {
      if (!hasActiveAutoList) return pXml;
      const key = effectiveNum?.key || "0:0";
      const numDef = effectiveNum ? numberingDefs.get(`${effectiveNum.numId}:${effectiveNum.ilvl}`) : void 0;
      const baseStart = numDef ? Math.max(1, numDef.start) : 1;
      const nextNum = autoListCounters.has(key) ? autoListCounters.get(key) + 1 : baseStart;
      autoListCounters.set(key, nextNum);
      const stripped = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
      if (!stripped.removed) return pXml;
      autoListsRemoved++;
      const activeSpans = parseParagraphTextSpans(stripped.xml).spans;
      const existingChain = extractAllLeadingPrefixes(fullText);
      if (existingChain.prefixes.length > 0) {
        modifiedParagraphs++;
        changes.push({
          paragraphIndex: pIdx,
          kind: "flattened_list",
          before: `[\u0642\u0627\u0626\u0645\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0629] ${trimmed}`,
          after: trimmed,
          autoListRemoved: true
        });
        return stripped.xml;
      }
      const staticPrefix = formatFlattenedAutoListPrefix(numDef, nextNum);
      const leadingWs = fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
      const nextXml2 = replaceParagraphLeadingText(stripped.xml, activeSpans, leadingWs, staticPrefix);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "flattened_list",
        before: `[\u0642\u0627\u0626\u0645\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0629] ${trimmed}`,
        after: `${staticPrefix}${trimmed}`,
        autoListRemoved: true
      });
      return nextXml2;
    }
    const chain = extractAllLeadingPrefixes(fullText);
    if (hasActiveAutoList) {
      const stripped = stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds);
      if (stripped.removed) autoListsRemoved++;
      sequentialCounter++;
      const newPrefix2 = formatNumberForStyle(targetStyle, sequentialCounter);
      const activeSpans = parseParagraphTextSpans(stripped.xml).spans;
      const replaceLen = chain.prefixes.length > 0 ? chain.rawConsumeLength : fullText.match(LEADING_IGN_WS_RE)?.[0].length || 0;
      const nextXml2 = replaceParagraphLeadingText(stripped.xml, activeSpans, replaceLen, `${newPrefix2} `);
      const afterText2 = cleanBidiMarks(`${newPrefix2} ${fullText.slice(replaceLen)}`);
      modifiedParagraphs++;
      changes.push({
        paragraphIndex: pIdx,
        kind: "restyled",
        before: `[\u0642\u0627\u0626\u0645\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0629] ${trimmed}`,
        after: afterText2,
        autoListRemoved: true
      });
      return nextXml2;
    }
    if (chain.prefixes.length === 0) {
      return pXml;
    }
    if (chain.prefixes.length === 1 && (chain.firstCategory === "question_label" || chain.firstCategory === "bracketed_question" || chain.firstCategory === "ordinal")) {
      sequentialCounter = 0;
      return pXml;
    }
    const valueToUse = chain.numericValue || ++sequentialCounter;
    const newPrefix = formatNumberForStyle(targetStyle, valueToUse);
    if (chain.prefixes.length === 1 && newPrefix === chain.combinedPrefix) return pXml;
    const nextXml = replaceParagraphLeadingText(pXml, spans, chain.rawConsumeLength, `${newPrefix} `);
    const afterText = cleanBidiMarks(`${newPrefix} ${fullText.slice(chain.rawConsumeLength)}`);
    modifiedParagraphs++;
    changes.push({
      paragraphIndex: pIdx,
      kind: "restyled",
      before: trimmed,
      after: afterText
    });
    return nextXml;
  });
  zip.file("word/document.xml", updatedXml);
  const outBuf = await zip.generateAsync({ type: "uint8array" });
  return {
    buffer: outBuf,
    stats: {
      totalParagraphs,
      modifiedParagraphs,
      autoListsRemoved,
      removedOrphans: 0
    },
    changes
  };
}
export {
  buildPdfSourceEntries,
  collectNumberedStyleIds,
  collectNumberedStyleMap,
  decodeXmlEntities,
  encodeXmlEntities,
  extractAllLeadingPrefixes,
  extractLeadingPrefix,
  extractNumPrIds,
  extractParagraphStyleId,
  formatFlattenedAutoListPrefix,
  normalizeArabicSkeleton,
  paragraphHasActiveAutoList,
  parseNumberingDefinitions,
  parseParagraphTextSpans,
  replaceParagraphLeadingText,
  resolveEffectiveNumPr,
  restyleDocxNumbering,
  stripAllNumberingFromDocx,
  stripEffectiveNumPrFromParagraph,
  syncDocxNumberingWithPdf,
  toArabicIndicNumber
};
