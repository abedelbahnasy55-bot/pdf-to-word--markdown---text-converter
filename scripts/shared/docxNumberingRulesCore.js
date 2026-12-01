// shared/docxNumberingRulesCore.ts
import JSZip2 from "jszip";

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

// shared/docxNumberingRulesCore.ts
var ARABIC_ORDINALS_LIST = [
  "\u0627\u0644\u0623\u0648\u0644",
  "\u0627\u0644\u062B\u0627\u0646\u064A",
  "\u0627\u0644\u062B\u0627\u0644\u062B",
  "\u0627\u0644\u0631\u0627\u0628\u0639",
  "\u0627\u0644\u062E\u0627\u0645\u0633",
  "\u0627\u0644\u0633\u0627\u062F\u0633",
  "\u0627\u0644\u0633\u0627\u0628\u0639",
  "\u0627\u0644\u062B\u0627\u0645\u0646",
  "\u0627\u0644\u062A\u0627\u0633\u0639",
  "\u0627\u0644\u0639\u0627\u0634\u0631",
  "\u0627\u0644\u062D\u0627\u062F\u064A \u0639\u0634\u0631",
  "\u0627\u0644\u062B\u0627\u0646\u064A \u0639\u0634\u0631",
  "\u0627\u0644\u062B\u0627\u0644\u062B \u0639\u0634\u0631",
  "\u0627\u0644\u0631\u0627\u0628\u0639 \u0639\u0634\u0631",
  "\u0627\u0644\u062E\u0627\u0645\u0633 \u0639\u0634\u0631",
  "\u0627\u0644\u0633\u0627\u062F\u0633 \u0639\u0634\u0631",
  "\u0627\u0644\u0633\u0627\u0628\u0639 \u0639\u0634\u0631",
  "\u0627\u0644\u062B\u0627\u0645\u0646 \u0639\u0634\u0631",
  "\u0627\u0644\u062A\u0627\u0633\u0639 \u0639\u0634\u0631",
  "\u0627\u0644\u0639\u0634\u0631\u0648\u0646"
];
var ARABIC_ORDINAL_ADVERBS = [
  "\u0623\u0648\u0644\u0627\u064B:",
  "\u062B\u0627\u0646\u064A\u0627\u064B:",
  "\u062B\u0627\u0644\u062B\u0627\u064B:",
  "\u0631\u0627\u0628\u0639\u0627\u064B:",
  "\u062E\u0627\u0645\u0633\u0627\u064B:",
  "\u0633\u0627\u062F\u0633\u0627\u064B:",
  "\u0633\u0627\u0628\u0639\u0627\u064B:",
  "\u062B\u0627\u0645\u0646\u0627\u064B:",
  "\u062A\u0627\u0633\u0639\u0627\u064B:",
  "\u0639\u0627\u0634\u0631\u0627\u064B:"
];
var ARABIC_LETTERS_SEQ = ["\u0623", "\u0628", "\u062C", "\u062F", "\u0647\u0640", "\u0648", "\u0632", "\u062D", "\u0637", "\u064A"];
var CIRCLED_NUMS2 = [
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
var ARABIC_ORDINAL_REGEX_STR = "(?:\u0627\u0644\u0623\u0648\u0644|\u0627\u0644\u062B\u0627\u0646\u064A|\u0627\u0644\u062B\u0627\u0644\u062B|\u0627\u0644\u0631\u0627\u0628\u0639|\u0627\u0644\u062E\u0627\u0645\u0633|\u0627\u0644\u0633\u0627\u062F\u0633|\u0627\u0644\u0633\u0627\u0628\u0639|\u0627\u0644\u062B\u0627\u0645\u0646|\u0627\u0644\u062A\u0627\u0633\u0639|\u0627\u0644\u0639\u0627\u0634\u0631|\u0627\u0644\u062D\u0627\u062F\u064A\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0646\u064A\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0644\u062B\\s+\u0639\u0634\u0631|\u0627\u0644\u0631\u0627\u0628\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u062E\u0627\u0645\u0633\\s+\u0639\u0634\u0631|\u0627\u0644\u0633\u0627\u062F\u0633\\s+\u0639\u0634\u0631|\u0627\u0644\u0633\u0627\u0628\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u062B\u0627\u0645\u0646\\s+\u0639\u0634\u0631|\u0627\u0644\u062A\u0627\u0633\u0639\\s+\u0639\u0634\u0631|\u0627\u0644\u0639\u0634\u0631\u0648\u0646|\u0627\u0644\u0639\u0634\u0631\u064A\u0646)";
var EXAM_HEADER_BODY_RE = /^(?:الامتحان|امتحان|اختبار|الدور\s+(?:الأول|الثاني)|نموذج(?:\s+امتحان|\s+اختبار)?)(?:\s+.*)?$/;
var EXAM_HEADER_RE = new RegExp(
  `^(?:([\u0660-\u0669\\d]{1,3}\\s*[-\u2013\u2014.):]|\\([\u0660-\u0669\\d]{1,3}\\)|[-\u2013\u2014][\u0660-\u0669\\d]{1,3})\\s+)?(?:\u0627\u0644\u0627\u0645\u062A\u062D\u0627\u0646|\u0627\u0645\u062A\u062D\u0627\u0646|\u0627\u062E\u062A\u0628\u0627\u0631|\u0627\u0644\u062F\u0648\u0631\\s+(?:\u0627\u0644\u0623\u0648\u0644|\u0627\u0644\u062B\u0627\u0646\u064A)|\u0646\u0645\u0648\u0630\u062C(?:\\s+\u0627\u0645\u062A\u062D\u0627\u0646|\\s+\u0627\u062E\u062A\u0628\u0627\u0631)?)(?:\\s+.*)?$`
);
var CONTINUATION_HEADER_RE = new RegExp(
  `^\\[?\\s*\u062A\u0627\u0628\u0639\\s+\u0627\u0644\u0633\u0624\u0627\u0644\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[\u0660-\u0669\\d]+)\\s*\\]?\\s*[:.\\-\u2013\u2014]?$`
);
var MAIN_QUESTION_HEADER_RE = new RegExp(
  `^(\\[\\s*\u0627\u0644\u0633\u0624\u0627\u0644\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[\u0660-\u0669\\d]+)\\s*\\]\\s*[:.\\-\u2013\u2014]?|\u0627\u0644\u0633\u0624\u0627\u0644\\s+(?:${ARABIC_ORDINAL_REGEX_STR}|[\u0660-\u0669\\d]+)(?:\\s*[:.\\-\u2013\u2014]|(?=$|[ \\t\\u00A0]+(?!(?:\u0645\u0646|\u0641\u064A|\u0639\u0646|\u0639\u0644\u0649|\u0625\u0644\u0649|\u0627\u0644\u0630\u064A|\u0627\u0644\u062A\u064A|\u0643\u0627\u0646|\u0643\u0627\u0646\u062A|\u0647\u0648|\u0647\u064A)(?![\\u0621-\\u064A])))))([ \\t\\u00A0]*)(.*)$`,
  "s"
);
var FLOATING_ORPHAN_Q_RE = /^(?:س|ج)\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?\s*$/;
var DOUBLE_PREFIX_RE = /^(?:(س\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—]?)\s+)((?:\(\s*[٠-٩\d]{1,3}\s*\)|[٠-٩\d]{1,3}\s*[.\-)–—]|[-–—][٠-٩\d]{1,3})\s+)(.*)$/s;
var LEADING_BIDI_WS_RE = /^[\s\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]*/;
var STRIP_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
function detectDoublePrefix(text) {
  const clean = (text || "").replace(STRIP_BIDI_RE, "").trim();
  if (!clean || /^﴿/.test(clean)) return null;
  const legacyMatch = clean.match(DOUBLE_PREFIX_RE);
  if (legacyMatch) {
    const keepPrefix2 = legacyMatch[1].trim();
    const fullPrefixDisplay = `${keepPrefix2} ${legacyMatch[2].trim()}`.trim();
    return {
      keepPrefix: keepPrefix2,
      fullPrefixDisplay,
      consumeLen: legacyMatch[0].length - legacyMatch[3].length,
      body: legacyMatch[3].trim(),
      isChoiceCluster: false
    };
  }
  const chain = extractAllLeadingPrefixes(clean, 4);
  if (chain.prefixes.length < 2 || !chain.body.trim()) return null;
  const p0 = chain.prefixes[0];
  const p1 = chain.prefixes[1];
  if (p0.category === "bracketed_question" || p0.category === "question_label" && /^السؤال/.test(p0.prefix) || p0.category === "ordinal") {
    return null;
  }
  const keepPrefix = p0.category === "bullet" && p1.category !== "bullet" ? p1.prefix : p0.prefix;
  const isChoiceCluster = p0.category === "circled" || p1.category === "circled" || p0.category === "letter" && p1.category === "letter";
  return {
    keepPrefix,
    fullPrefixDisplay: chain.combinedPrefix,
    consumeLen: chain.rawConsumeLength,
    body: chain.body.trim(),
    isChoiceCluster
  };
}
var SEEN_QUESTION_RE = /^((?:س|ج)\s*[:.]?\s*[٠-٩\d]{1,3}\s*[:.\-)–—])([ \t\u00A0]+)(.*)$/s;
var SEEN_REVERSED_RE = /^((?:س|ج):[٠-٩\d]{1,3})([ \t\u00A0]+)(.*)$/s;
var REVERSED_DASH_NUM_RE = /^([-–—][٠-٩\d]{1,3})([ \t\u00A0]+)(.*)$/s;
var STANDARD_NUM_PREFIX_RE = /^(\(\s*[٠-٩\d]{1,3}\s*\)|\[\s*[٠-٩\d]{1,3}\s*\]|[٠-٩\d]{1,3}\s*[.\-)–—:/])([ \t\u00A0]+)(.*)$/s;
var CIRCLED_PREFIX_RE2 = /^([\u2460-\u2473\u2776-\u2793])([ \t\u00A0]*)(.*)$/s;
var LETTER_SUB_OR_CHOICE_RE = /^(\(\s*(?:أ|ب|ج|د|هـ|ه|و|ز|ح|ط|ي|[a-hA-H])\s*\)|\)\s*(?:أ|ب|ج|د|هـ|ه|و|ز|ح|ط|ي)\s*\(|(?:أ|ب|ج|د|هـ|و|ز|ح|ط|ي)\s*[)\-–—.]|[a-hA-H][)\-–—.])([ \t\u00A0]+)(.*)$/s;
var ORDINAL_SUB_RE = /^((?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا|رابعاً|رابعًا|رابعا|خامساً|خامسًا|خامسا|سادساً|سادسًا|سادسا|سابعاً|سابعًا|سابعا|ثامناً|ثامنًا|ثامنا|تاسعاً|تاسعًا|تاسعا|عاشراً|عاشرًا|عاشرا)\s*[:.\-)–—])([ \t\u00A0]*)(.*)$/s;
var BULLET_PREFIX_RE2 = /^([•▪◦●○\-*+❖◈◆◇■□▸►◄✦➢➤])([ \t\u00A0]+)(.*)$/s;
var TRAILING_EMPTY_PARENS_RE = /[ \t\u00A0]*(?:\(\s*\)|\)\s*\()\s*$/;
var TRUE_FALSE_PROMPT_RE = /اكتب\s*[«»"'(]?\s*صح|أمام\s+العبارة\s+الصحيحة|ضع\s+علامة\s*\(?\s*[✓√صح]|أجب\s+بـ?\s*\(?\s*صح|صواب\s+(?:أو|أم)\s+خطأ/;
var MCQ_STEM_TRIGGER_RE = /(?:تَ?خَ?يَّ?ر|تخير|اختر)\s+(?:الإجابة|الصواب|العنوان|المعنى)|مما\s+(?:يلي|يأتي|بين\s+القوسين)/;
var NON_TF_STEM_TRIGGER_RE = /(?:(?<![\u0621-\u064A])(?:علّ?ل|أكمل|اذكر|اشرح|وضّ?ح|بَيّ?ن|قارن|استخرج|أجب|هات)(?![\u0621-\u064A])|قال\s+(?:الشاعر|كاتب|أديب|العقاد|شوقي|البارودي|الشيخ)|ضع\s+خط|ما\s+المراد|كيف\s+كان|من\s+أقسام)/;
function createDefaultExactBlueprint() {
  return {
    presetId: "exact_source",
    levels: {
      examHeaders: { style: "keep", startFrom: 1, resequence: false },
      mainQuestions: { style: "keep", startFrom: 1, resetPerExam: true, resequence: false },
      subSections: { style: "keep", resetScope: "per_main_question", resequence: false },
      numberedItems: { style: "keep", startFrom: 1, resetScope: "per_subsection", resequence: false },
      choices: { style: "keep", resequence: false },
      bullets: { action: "keep" }
    },
    hygiene: {
      removeFloatingOrphanQuestions: false,
      fixDoublePrefixes: false,
      repairBrokenChoiceSequences: false,
      resequenceDuplicateItemNumbers: false,
      stripStrayTrueFalseParens: false,
      stripWordAutoLists: false,
      preserveQuranVerses: true,
      includeTables: false
    },
    customOverrides: [],
    excludedParagraphIndices: []
  };
}
function createPresetBlueprint(presetId) {
  if (presetId === "exact_source") {
    return createDefaultExactBlueprint();
  }
  if (presetId === "fix_anomalies_only") {
    return {
      presetId: "fix_anomalies_only",
      levels: {
        examHeaders: { style: "keep", startFrom: 1, resequence: false },
        mainQuestions: { style: "keep", startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: "keep", resetScope: "per_main_question", resequence: false },
        numberedItems: { style: "keep", startFrom: 1, resetScope: "per_subsection", resequence: false },
        choices: { style: "keep", resequence: false },
        bullets: { action: "keep" }
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false
      },
      customOverrides: [],
      excludedParagraphIndices: []
    };
  }
  if (presetId === "azhar_exam_clean") {
    return {
      presetId: "azhar_exam_clean",
      levels: {
        examHeaders: { style: "arabic_dash", startFrom: 1, resequence: true },
        mainQuestions: { style: "arabic_ordinal", startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: "arabic_paren", resetScope: "per_main_question", resequence: false },
        numberedItems: { style: "arabic_dash", startFrom: 1, resetScope: "per_subsection", resequence: true },
        choices: { style: "arabic_paren", resequence: true },
        bullets: { action: "keep" }
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false
      },
      customOverrides: [],
      excludedParagraphIndices: []
    };
  }
  if (presetId === "circled_mcq_academic") {
    return {
      presetId: "circled_mcq_academic",
      levels: {
        examHeaders: { style: "arabic_dash", startFrom: 1, resequence: true },
        mainQuestions: { style: "bracketed_ordinal", startFrom: 1, resetPerExam: true, resequence: false },
        subSections: { style: "arabic_close_paren", resetScope: "per_main_question", resequence: false },
        numberedItems: { style: "arabic_dash", startFrom: 1, resetScope: "per_subsection", resequence: true },
        choices: { style: "circled", resequence: true },
        bullets: { action: "keep" }
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: true,
        resequenceDuplicateItemNumbers: true,
        stripStrayTrueFalseParens: true,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false
      },
      customOverrides: [],
      excludedParagraphIndices: []
    };
  }
  if (presetId === "strip_all") {
    return {
      presetId: "strip_all",
      levels: {
        examHeaders: { style: "strip" },
        mainQuestions: { style: "strip" },
        subSections: { style: "strip" },
        numberedItems: { style: "strip" },
        choices: { style: "strip" },
        bullets: { action: "strip" }
      },
      hygiene: {
        removeFloatingOrphanQuestions: true,
        fixDoublePrefixes: true,
        repairBrokenChoiceSequences: false,
        resequenceDuplicateItemNumbers: false,
        stripStrayTrueFalseParens: false,
        stripWordAutoLists: true,
        preserveQuranVerses: true,
        includeTables: false
      },
      customOverrides: [],
      excludedParagraphIndices: []
    };
  }
  return createDefaultExactBlueprint();
}
function parseNumericToken(prefix) {
  const trimmed = prefix.trim();
  const cIdx = CIRCLED_NUMS2.indexOf(trimmed);
  if (cIdx >= 0) return cIdx + 1;
  const normalized = trimmed.replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d)));
  const m = normalized.match(/\d+/);
  if (m) return parseInt(m[0], 10);
  for (let i = 0; i < ARABIC_ORDINALS_LIST.length; i++) {
    if (trimmed.includes(ARABIC_ORDINALS_LIST[i])) return i + 1;
  }
  const cleanLetter = trimmed.replace(/[()\s.\-–—:]/g, "");
  if (cleanLetter === "\u0647") return 5;
  const lIdx = ARABIC_LETTERS_SEQ.indexOf(cleanLetter);
  if (lIdx >= 0) return lIdx + 1;
  if (/^[a-fA-F]$/.test(cleanLetter)) {
    return cleanLetter.toLowerCase().charCodeAt(0) - 96;
  }
  return void 0;
}
function describePrefixStyle(prefix) {
  const t = prefix.trim();
  if (!t) return "\u0628\u062F\u0648\u0646 \u062A\u0631\u0642\u064A\u0645";
  if (/^\[.*السؤال.*\]/.test(t)) return "[\u0627\u0644\u0633\u0624\u0627\u0644 \u0627\u0644\u0623\u0648\u0644]:";
  if (/^السؤال/.test(t)) return "\u0627\u0644\u0633\u0624\u0627\u0644 \u0627\u0644\u0623\u0648\u0644";
  if (/^(?:س|ج)\s*[:./-]?\s*[٠-٩\d]/.test(t)) return "\u0633\u0661:";
  if (/^[\u2460-\u2473\u2776-\u2793]$/.test(t)) return "\u2460 \u2461 \u2462 \u2463";
  if (/^\(\s*(?:هـ|[أ-ي])\s*\)$|^\)\s*(?:هـ|[أ-ي])\s*\($/.test(t)) return "(\u0623) (\u0628) (\u062C)";
  if (/^(?:هـ|[أ-ي])\s*\)$/.test(t)) return "\u0623) \u0628) \u062C)";
  if (/^(?:هـ|[أ-ي])\s*[-–—]$/.test(t)) return "\u0623- \u0628- \u062C-";
  if (/^\(\s*[٠-٩]+\s*\)$/.test(t)) return "(\u0661) (\u0662)";
  if (/^[٠-٩]+\s*\)$/.test(t)) return "\u0661) \u0662)";
  if (/^[٠-٩]+\s*[-–—]$|^[-–—][٠-٩]+$/.test(t)) return "\u0661- \u0662-";
  if (/^\d+\s*[-–—.]$/.test(t)) return "1- / 1.";
  if (/^(?:أولاً|أولًا|أولا|ثانياً|ثانيًا|ثانيا|ثالثاً|ثالثًا|ثالثا)/.test(t)) return "\u0623\u0648\u0644\u0627\u064B: \u062B\u0627\u0646\u064A\u0627\u064B:";
  if (/^[•▪◦●○\-*+❖◈◆◇■□▸►◄✦➢➤]$/.test(t)) return "\u0646\u0642\u0627\u0637 (\u2022 / -)";
  return t;
}
function detectedStyleToChoiceStyle(detectedStyle) {
  if (detectedStyle === "\u2460 \u2461 \u2462 \u2463") return "circled";
  if (detectedStyle === "\u0623) \u0628) \u062C)") return "arabic_close_paren";
  if (detectedStyle === "\u0623- \u0628- \u062C-") return "arabic_dash";
  if (detectedStyle === "\u0661- \u0662-") return "arabic_dash_num";
  return "arabic_paren";
}
function applyCustomTemplate(template, n, letterSeqIndex) {
  const safeN = Math.max(1, n);
  const arNum = toArabicIndicNumber(safeN);
  const letter = ARABIC_LETTERS_SEQ[((letterSeqIndex ?? safeN) - 1) % ARABIC_LETTERS_SEQ.length];
  const circled = CIRCLED_NUMS2[safeN - 1] || `(${arNum})`;
  const ordinal = ARABIC_ORDINALS_LIST[safeN - 1] || arNum;
  return template.replace(/\{n\}/gi, arNum).replace(/\{en\}/gi, String(safeN)).replace(/\{a\}/gi, letter).replace(/\{c\}/gi, circled).replace(/\{ord\}/gi, ordinal).trim();
}
function formatExamHeaderPrefix(style, n, customTemplate) {
  switch (style) {
    case "arabic_dash":
      return `${toArabicIndicNumber(n)}-`;
    case "western_dash":
      return `${n}-`;
    case "arabic_paren":
      return `(${toArabicIndicNumber(n)})`;
    case "custom":
      return customTemplate ? applyCustomTemplate(customTemplate, n) : `${toArabicIndicNumber(n)}-`;
    case "strip":
      return "";
    default:
      return "";
  }
}
function formatMainQuestionPrefix(style, n, customTemplate) {
  const ord = ARABIC_ORDINALS_LIST[n - 1] || toArabicIndicNumber(n);
  switch (style) {
    case "arabic_ordinal":
      return `\u0627\u0644\u0633\u0624\u0627\u0644 ${ord}`;
    case "bracketed_ordinal":
      return `[\u0627\u0644\u0633\u0624\u0627\u0644 ${ord}]:`;
    case "seen_arabic":
      return `\u0633${toArabicIndicNumber(n)}:`;
    case "custom":
      return customTemplate ? applyCustomTemplate(customTemplate, n) : `\u0627\u0644\u0633\u0624\u0627\u0644 ${ord}`;
    case "strip":
      return "";
    default:
      return "";
  }
}
function formatSubSectionPrefix(style, n, customTemplate) {
  const letter = ARABIC_LETTERS_SEQ[(Math.max(1, n) - 1) % ARABIC_LETTERS_SEQ.length];
  switch (style) {
    case "arabic_paren":
      return `(${letter})`;
    case "arabic_close_paren":
      return `${letter} )`;
    case "arabic_dash":
      return `${letter}-`;
    case "ordinal_word":
      return ARABIC_ORDINAL_ADVERBS[Math.max(0, n - 1)] || `(${letter})`;
    case "custom":
      return customTemplate ? applyCustomTemplate(customTemplate, n, n) : `(${letter})`;
    case "strip":
      return "";
    default:
      return "";
  }
}
function formatItemPrefix(style, n, customTemplate) {
  const safeN = Math.max(1, n);
  switch (style) {
    case "arabic_dash":
      return `${toArabicIndicNumber(safeN)}-`;
    case "western_dash":
      return `${safeN}-`;
    case "arabic_paren":
      return `(${toArabicIndicNumber(safeN)})`;
    case "arabic_close_paren":
      return `${toArabicIndicNumber(safeN)})`;
    case "seen_arabic":
      return `\u0633${toArabicIndicNumber(safeN)}:`;
    case "circled":
      return CIRCLED_NUMS2[safeN - 1] || `(${toArabicIndicNumber(safeN)})`;
    case "custom":
      return customTemplate ? applyCustomTemplate(customTemplate, safeN) : `${toArabicIndicNumber(safeN)}-`;
    case "strip":
      return "";
    default:
      return "";
  }
}
function formatChoicePrefix(style, n, customTemplate) {
  const safeN = Math.max(1, n);
  const letter = ARABIC_LETTERS_SEQ[(safeN - 1) % ARABIC_LETTERS_SEQ.length];
  switch (style) {
    case "arabic_paren":
      return `(${letter})`;
    case "arabic_close_paren":
      return `${letter})`;
    case "arabic_dash":
      return `${letter}-`;
    case "circled":
      return CIRCLED_NUMS2[safeN - 1] || `(${toArabicIndicNumber(safeN)})`;
    case "arabic_dash_num":
      return `${toArabicIndicNumber(safeN)}-`;
    case "western_paren":
      return `(${safeN})`;
    case "custom":
      return customTemplate ? applyCustomTemplate(customTemplate, safeN, safeN) : `(${letter})`;
    case "strip":
      return "";
    default:
      return "";
  }
}
function classifyDocumentParagraphs(inputs) {
  const prelim = inputs.map((inp) => {
    const raw = (inp.text || "").replace(STRIP_BIDI_RE, "").trim();
    const hasWordAutoList = Boolean(inp.hasWordAutoList);
    const autoListKey = inp.autoListKey;
    const autoListDef = inp.autoListDef;
    const insideTable = Boolean(inp.insideTable);
    const indentTwips = inp.indentTwips || 0;
    const hasTrailingEmptyParens = TRAILING_EMPTY_PARENS_RE.test(raw);
    const autoListMeta = hasWordAutoList ? { autoListKey, autoListDef } : {};
    if (!raw || /^—\s*\d+\s*—$/.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: "body",
        prefix: "",
        detectedStyle: "\u0628\u062F\u0648\u0646 \u062A\u0631\u0642\u064A\u0645",
        body: raw,
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens
      };
    }
    if (/^﴿[^﴾]+﴾\s*$/.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: "quran",
        prefix: "",
        detectedStyle: "\u0622\u064A\u0629 \u0642\u0631\u0622\u0646\u064A\u0629",
        body: raw,
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens: false
      };
    }
    if (FLOATING_ORPHAN_Q_RE.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: "floating_orphan_q",
        prefix: raw,
        detectedStyle: "\u0633\u0661: (\u0645\u0646\u0641\u0631\u062F)",
        body: "",
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(raw),
        hasTrailingEmptyParens: false
      };
    }
    if (CONTINUATION_HEADER_RE.test(raw)) {
      return {
        index: inp.index,
        text: raw,
        role: "continuation_header",
        prefix: raw,
        detectedStyle: "[\u062A\u0627\u0628\u0639 \u0627\u0644\u0633\u0624\u0627\u0644]:",
        body: "",
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(raw),
        hasTrailingEmptyParens: false
      };
    }
    if (raw.length < 130 && !/[؟]$/.test(raw) && !raw.includes("\n")) {
      const examMatch = raw.match(EXAM_HEADER_RE);
      const examLeadChain = !examMatch ? extractAllLeadingPrefixes(raw) : null;
      const isStackedExamHeader = Boolean(
        examLeadChain && examLeadChain.prefixes.length > 0 && EXAM_HEADER_BODY_RE.test(examLeadChain.body.trim())
      );
      if (examMatch || isStackedExamHeader) {
        const pfx = examMatch ? (examMatch[1] || "").trim() : examLeadChain.combinedPrefix;
        const body = examMatch ? pfx ? raw.slice(examMatch[1].length).trim() : raw : examLeadChain.body.trim();
        return {
          index: inp.index,
          text: raw,
          role: "exam_header",
          prefix: pfx,
          detectedStyle: examLeadChain && examLeadChain.prefixes.length >= 2 ? `\u062A\u0631\u0642\u064A\u0645 \u0645\u0632\u062F\u0648\u062C (${pfx})` : describePrefixStyle(pfx),
          body,
          hasWordAutoList,
          insideTable,
          indentTwips,
          numericValue: examLeadChain?.numericValue ?? (pfx ? parseNumericToken(pfx) : void 0),
          hasTrailingEmptyParens
        };
      }
    }
    const mainQMatch = raw.match(MAIN_QUESTION_HEADER_RE);
    if (mainQMatch) {
      const pfx = mainQMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "main_question",
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body: mainQMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens
      };
    }
    const dblInfo = detectDoublePrefix(raw);
    if (dblInfo) {
      return {
        index: inp.index,
        text: raw,
        role: dblInfo.isChoiceCluster ? "mcq_choice" : "numbered_item",
        prefix: dblInfo.fullPrefixDisplay,
        detectedStyle: `\u062A\u0631\u0642\u064A\u0645 \u0645\u0632\u062F\u0648\u062C (${dblInfo.fullPrefixDisplay})`,
        body: dblInfo.body,
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(dblInfo.keepPrefix),
        hasTrailingEmptyParens
      };
    }
    const seenMatch = raw.match(SEEN_QUESTION_RE) || raw.match(SEEN_REVERSED_RE);
    if (seenMatch) {
      const pfx = seenMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "numbered_item",
        prefix: pfx,
        detectedStyle: "\u0633\u0661:",
        body: seenMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens
      };
    }
    const circledMatch = raw.match(CIRCLED_PREFIX_RE2);
    if (circledMatch) {
      const pfx = circledMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "mcq_choice",
        prefix: pfx,
        detectedStyle: "\u2460 \u2461 \u2462 \u2463",
        body: circledMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens
      };
    }
    const ordMatch = raw.match(ORDINAL_SUB_RE);
    if (ordMatch) {
      const pfx = ordMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "subsection",
        prefix: pfx,
        detectedStyle: "\u0623\u0648\u0644\u0627\u064B: \u062B\u0627\u0646\u064A\u0627\u064B:",
        body: ordMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: ARABIC_ORDINAL_ADVERBS.findIndex((w) => pfx.startsWith(w.slice(0, -1))) + 1 || 1,
        hasTrailingEmptyParens
      };
    }
    const letterMatch = raw.match(LETTER_SUB_OR_CHOICE_RE);
    if (letterMatch) {
      const pfx = letterMatch[1].trim();
      const body = letterMatch[3].trim();
      return {
        index: inp.index,
        text: raw,
        role: "subsection",
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body,
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens
      };
    }
    const numMatch = raw.match(STANDARD_NUM_PREFIX_RE) || raw.match(REVERSED_DASH_NUM_RE);
    if (numMatch) {
      const pfx = numMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "numbered_item",
        prefix: pfx,
        detectedStyle: describePrefixStyle(pfx),
        body: numMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        numericValue: parseNumericToken(pfx),
        hasTrailingEmptyParens
      };
    }
    const bulletMatch = raw.match(BULLET_PREFIX_RE2);
    if (bulletMatch) {
      const pfx = bulletMatch[1].trim();
      return {
        index: inp.index,
        text: raw,
        role: "bullet",
        prefix: pfx,
        detectedStyle: "\u0646\u0642\u0627\u0637 (\u2022 / -)",
        body: bulletMatch[3].trim(),
        hasWordAutoList,
        insideTable,
        indentTwips,
        hasTrailingEmptyParens
      };
    }
    return {
      index: inp.index,
      text: raw,
      role: "body",
      prefix: "",
      detectedStyle: "\u0628\u062F\u0648\u0646 \u062A\u0631\u0642\u064A\u0645",
      body: raw,
      hasWordAutoList,
      ...autoListMeta,
      insideTable,
      indentTwips,
      hasTrailingEmptyParens
    };
  });
  const isPromptLikeSubsection = (item) => {
    const b = item.body;
    if (!b) return false;
    if (/:\s*[)\]}«»"']?\s*$/.test(b) || b.endsWith("\u061F")) return true;
    if (/^(?:قال|يقول|كتب|ورد|اقرأ|أجب|علّ?ل|اذكر|قارن|أكمل|اختر|تَ?خَ?يَّ?ر|تخير|ضع|بَيّ?ن|استخرج|أعرب|إعراب|هات|اشرح|وضّ?ح|معنى|مرادف|مضاد|جمع|مفرد|المراد|المقصود|قائل|في\s+قول|الغرض|علاقة|نوع\s+(?:الأسلوب|الصورة|المحسن|التشبيه|الاستعارة|الخبر|الإنشاء)|البيت\s+التالي|الصورة\s+البيانية|المحسن\s+البديعي|ما\s+|بم\s+|لماذا|متى|أين|كيف|هل\s+|من\s+(?:قصيدة|مقال|خطبة|مسرحية|نص|قائل))/.test(
      b
    )) {
      return true;
    }
    if (b.length > 95) return true;
    return false;
  };
  let i = 0;
  while (i < prelim.length) {
    const item = prelim[i];
    if (item.role === "mcq_choice" && item.numericValue === 1) {
      const cluster = [i];
      let j = i + 1;
      while (j < prelim.length && cluster.length < 5) {
        const next = prelim[j];
        if (!next.text) {
          j++;
          continue;
        }
        if (cluster.length >= 4 && next.numericValue !== 5) break;
        if (next.role === "mcq_choice") {
          if (cluster.length >= 2 && next.numericValue === 1) break;
          cluster.push(j);
          j++;
          continue;
        }
        const expectedPos = cluster.length + 1;
        const isBrokenTrailingChoice = cluster.length >= 2 && (next.role === "numbered_item" || next.role === "subsection" && !ORDINAL_SUB_RE.test(next.text)) && next.numericValue === expectedPos && !isPromptLikeSubsection(next) && next.body.length < 95 && !/:\s*[)\]}«»"']?\s*$/.test(next.body) && !next.body.endsWith("\u061F");
        if (isBrokenTrailingChoice) {
          next.role = "mcq_choice";
          cluster.push(j);
          j++;
        } else {
          break;
        }
      }
      i = j;
      continue;
    }
    if (item.role === "subsection" && !isPromptLikeSubsection(item) && item.numericValue === 1 && !ORDINAL_SUB_RE.test(item.text)) {
      const cluster = [i];
      let j = i + 1;
      while (j < prelim.length && cluster.length < 5) {
        const next = prelim[j];
        if (!next.text) {
          j++;
          continue;
        }
        if (cluster.length >= 4 && next.numericValue !== 5) {
          break;
        }
        const isLetterOption = next.role === "subsection" && !isPromptLikeSubsection(next) && !ORDINAL_SUB_RE.test(next.text) && (next.numericValue || 0) <= 5;
        const isBrokenFourthNumberOption = cluster.length === 3 && next.role === "numbered_item" && next.numericValue === 4 && next.body.length < 95 && !/:\s*[)\]}«»"']?\s*$/.test(next.body) && !next.body.endsWith("\u061F");
        if (isLetterOption || isBrokenFourthNumberOption) {
          cluster.push(j);
          j++;
        } else {
          break;
        }
      }
      if (cluster.length >= 2 && cluster.length <= 5) {
        let prevIdx = i - 1;
        while (prevIdx >= 0 && !prelim[prevIdx].text) prevIdx--;
        const prev = prevIdx >= 0 ? prelim[prevIdx] : null;
        const prevIsTrueFalse = prev ? TRUE_FALSE_PROMPT_RE.test(prev.text) : false;
        const avgBodyLen = cluster.reduce((sum, idx) => sum + prelim[idx].body.length, 0) / cluster.length;
        if (!prevIsTrueFalse && avgBodyLen <= 75) {
          for (const idx of cluster) {
            prelim[idx].role = "mcq_choice";
          }
          i = j;
          continue;
        }
      }
    }
    i++;
  }
  return prelim;
}
function scanDocumentNumbering(inputs) {
  const items = classifyDocumentParagraphs(inputs);
  const roleGroups = {
    exam_header: { labelArabic: "\u0639\u0646\u0627\u0648\u064A\u0646 \u0627\u0644\u0627\u0645\u062A\u062D\u0627\u0646\u0627\u062A \u0648\u0627\u0644\u0646\u0645\u0627\u0630\u062C", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    main_question: { labelArabic: "\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    subsection: { labelArabic: "\u0627\u0644\u0641\u0631\u0648\u0639 \u0627\u0644\u0641\u0631\u0639\u064A\u0629 (\u0623\u060C \u0628\u060C \u062C...)", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    numbered_item: { labelArabic: "\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0648\u0627\u0644\u0628\u0646\u0648\u062F \u0627\u0644\u0631\u0642\u0645\u064A\u0629", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    mcq_choice: { labelArabic: "\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0646 \u0645\u062A\u0639\u062F\u062F", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    bullet: { labelArabic: "\u0627\u0644\u0642\u0648\u0627\u0626\u0645 \u0627\u0644\u0646\u0642\u0637\u064A\u0629", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 },
    word_auto_list: { labelArabic: "\u0642\u0648\u0627\u0626\u0645 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A \u0641\u064A Word", styleCounts: /* @__PURE__ */ new Map(), samples: [], count: 0 }
  };
  for (const item of items) {
    if (item.hasWordAutoList) {
      roleGroups.word_auto_list.count++;
      roleGroups.word_auto_list.styleCounts.set(
        "\u062A\u0631\u0642\u064A\u0645 Word \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A",
        (roleGroups.word_auto_list.styleCounts.get("\u062A\u0631\u0642\u064A\u0645 Word \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A") || 0) + 1
      );
      if (roleGroups.word_auto_list.samples.length < 3 && item.text) {
        roleGroups.word_auto_list.samples.push(item.text.slice(0, 80));
      }
    }
    if (item.role === "exam_header" || item.role === "main_question" || item.role === "subsection" || item.role === "numbered_item" || item.role === "mcq_choice" || item.role === "bullet") {
      const grp = roleGroups[item.role];
      grp.count++;
      grp.styleCounts.set(item.detectedStyle, (grp.styleCounts.get(item.detectedStyle) || 0) + 1);
      if (grp.samples.length < 3 && item.text) {
        grp.samples.push(item.text.slice(0, 85));
      }
    }
  }
  const levelInventory = Object.keys(roleGroups).filter((k) => roleGroups[k].count > 0).map((role) => ({
    role,
    labelArabic: roleGroups[role].labelArabic,
    count: roleGroups[role].count,
    detectedStyles: Array.from(roleGroups[role].styleCounts.entries()).sort((a, b) => b[1] - a[1]).map(([style, count]) => ({ style, count })),
    samples: roleGroups[role].samples
  }));
  const anomalies = [];
  const orphanItems = items.filter((it) => it.role === "floating_orphan_q");
  if (orphanItems.length > 0) {
    anomalies.push({
      code: "floating_orphan_q",
      severity: "high",
      titleArabic: "\u0639\u0646\u0627\u0648\u064A\u0646 \u0623\u0633\u0626\u0644\u0629 \u0645\u0646\u0641\u0631\u062F\u0629 \u0641\u0627\u0631\u063A\u0629 \u0628\u062F\u0648\u0646 \u0646\u0635 (\u0645\u062B\u0644 \xAB\u0633\u0661\u0664:\xBB)",
      descriptionArabic: "\u062A\u0648\u062C\u062F \u0623\u0633\u0637\u0631 \u062A\u062D\u062A\u0648\u064A \u0641\u0642\u0637 \u0639\u0644\u0649 \u0631\u0642\u0645 \u0633\u0624\u0627\u0644 \u0639\u0627\u0626\u0645 \u0641\u0648\u0642 \u0639\u0628\u0627\u0631\u0629 \xAB\u062A\u062E\u064A\u0651\u0631 \u0627\u0644\u0625\u062C\u0627\u0628\u0629 \u0627\u0644\u0635\u062D\u064A\u062D\u0629\xBB \u062F\u0648\u0646 \u0645\u062A\u0646\u060C \u0645\u0645\u0627 \u064A\u0634\u0648\u0647 \u0627\u0644\u062A\u0633\u0644\u0633\u0644 \u0627\u0644\u0637\u0628\u0627\u0639\u064A.",
      howToFixArabic: "\u062D\u0630\u0641 \u0647\u0630\u0647 \u0627\u0644\u0623\u0633\u0637\u0631 \u0627\u0644\u0639\u0627\u0626\u0645\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0627\u0644\u0643\u0627\u0645\u0644 \u0639\u0644\u0649 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0641\u0639\u0644\u064A\u0629 \u062A\u062D\u062A\u0647\u0627.",
      count: orphanItems.length,
      examples: orphanItems.slice(0, 10).map((it) => ({
        paragraphIndex: it.index,
        excerpt: it.text,
        suggestedFix: "\u062D\u0630\u0641 \u0627\u0644\u0633\u0637\u0631 \u0627\u0644\u0639\u0627\u0626\u0645"
      }))
    });
  }
  const doublePrefixItems = items.map((it) => ({ it, dbl: detectDoublePrefix(it.text) })).filter((entry) => entry.dbl !== null);
  if (doublePrefixItems.length > 0) {
    anomalies.push({
      code: "double_prefix",
      severity: "high",
      titleArabic: "\u062A\u0631\u0642\u064A\u0645 \u0645\u0632\u062F\u0648\u062C \u0645\u062A\u062F\u0627\u062E\u0644 \u0641\u064A \u0628\u062F\u0627\u064A\u0629 \u0627\u0644\u0633\u0637\u0631 (\u0645\u062B\u0644 \xAB\u0633\u0662\u0665: \u0661-\xBB \u0623\u0648 \xAB\u0661- \u0661-\xBB \u0623\u0648 \xAB(\u0623) \u2460\xBB)",
      descriptionArabic: "\u0638\u0647\u0648\u0631 \u062A\u0631\u0642\u064A\u0645\u064A\u0646 \u0645\u062A\u062A\u0627\u0644\u064A\u064A\u0646 \u0641\u064A \u0628\u062F\u0627\u064A\u0629 \u0646\u0641\u0633 \u0627\u0644\u0633\u0637\u0631 \u0646\u062A\u064A\u062C\u0629 \u062F\u0645\u062C \u062A\u0631\u0642\u064A\u0645 \u0642\u062F\u064A\u0645 \u0645\u0639 \u062A\u0631\u0642\u064A\u0645 \u062C\u062F\u064A\u062F.",
      howToFixArabic: "\u0627\u0644\u0627\u062D\u062A\u0641\u0627\u0638 \u0628\u062A\u0631\u0642\u064A\u0645 \u0648\u0627\u062D\u062F \u0645\u0646\u0636\u0628\u0637 \u0648\u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u062B\u0627\u0646\u0648\u064A \u0627\u0644\u0645\u0643\u0631\u0631 \u0645\u0639 \u0628\u0642\u0627\u0621 \u0627\u0644\u0646\u0635 \u0633\u0644\u064A\u0645\u0627\u064B.",
      count: doublePrefixItems.length,
      examples: doublePrefixItems.slice(0, 10).map(({ it, dbl }) => ({
        paragraphIndex: it.index,
        excerpt: it.text.slice(0, 90),
        suggestedFix: `${dbl.keepPrefix} ${dbl.body}`.slice(0, 90)
      }))
    });
  }
  const brokenChoiceExamples = [];
  let brokenChoiceClusterCount = 0;
  let nestedLetterCollisionCount = 0;
  const nestedCollisionExamples = [];
  let activeSubSectionIsArabicLetter = false;
  let idx = 0;
  while (idx < items.length) {
    const it = items[idx];
    if (it.role === "exam_header" || it.role === "main_question") {
      activeSubSectionIsArabicLetter = false;
    } else if (it.role === "subsection") {
      activeSubSectionIsArabicLetter = /[أبجدهوزحط]/.test(it.prefix);
    }
    if (it.role === "mcq_choice") {
      const cluster = [];
      while (idx < items.length && items[idx].role === "mcq_choice") {
        if (cluster.length >= 4 && items[idx].numericValue === 1) break;
        cluster.push(items[idx]);
        idx++;
      }
      if (activeSubSectionIsArabicLetter && cluster.some((c) => /[أبجد]/.test(c.prefix))) {
        nestedLetterCollisionCount++;
        if (nestedCollisionExamples.length < 8) {
          nestedCollisionExamples.push({
            paragraphIndex: cluster[0].index,
            excerpt: cluster.map((c) => c.prefix).join(" \u060C ") + ` \u2014 ${cluster[0].body.slice(0, 45)}`,
            suggestedFix: "\u062A\u062D\u0648\u064A\u0644 \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0625\u0644\u0649 \u0623\u0631\u0642\u0627\u0645 \u062F\u0627\u0626\u0631\u064A\u0629 \u2460 \u2461 \u2462 \u2463 \u0644\u0645\u0646\u0639 \u062A\u0643\u0631\u0627\u0631 (\u0623) \u062F\u0627\u062E\u0644 (\u0623)"
          });
        }
      }
      let isBroken = false;
      const styleCounts = /* @__PURE__ */ new Map();
      for (const c of cluster) {
        styleCounts.set(c.detectedStyle, (styleCounts.get(c.detectedStyle) || 0) + 1);
      }
      if (styleCounts.size > 1) isBroken = true;
      for (let k = 0; k < cluster.length; k++) {
        if (cluster[k].numericValue !== k + 1) {
          isBroken = true;
          break;
        }
      }
      if (isBroken) {
        brokenChoiceClusterCount++;
        if (brokenChoiceExamples.length < 10) {
          const dominantDetected = Array.from(styleCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "(\u0623) (\u0628) (\u062C)";
          const dominantChoiceStyle = detectedStyleToChoiceStyle(dominantDetected);
          brokenChoiceExamples.push({
            paragraphIndex: cluster[0].index,
            excerpt: cluster.map((c) => `${c.prefix} ${c.body.slice(0, 18)}`).join(" | "),
            suggestedFix: cluster.map((c, k) => `${formatChoicePrefix(dominantChoiceStyle, k + 1)} ${c.body.slice(0, 18)}`).join(" | ")
          });
        }
      }
      continue;
    }
    idx++;
  }
  if (brokenChoiceClusterCount > 0) {
    anomalies.push({
      code: "broken_choice_sequence",
      severity: "high",
      titleArabic: "\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0645\u0643\u0633\u0648\u0631\u0629 \u0627\u0644\u062A\u0633\u0644\u0633\u0644 (\u0645\u062B\u0644 \xAB(\u0623)(\u0628)(\u0623)(\u0628)\xBB \u0623\u0648 \xAB\u0664)\xBB \u0628\u062F\u0644 \xAB(\u062F)\xBB)",
      descriptionArabic: "\u062A\u0648\u062C\u062F \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0646 \u0645\u062A\u0639\u062F\u062F \u0627\u062E\u062A\u0644\u0651 \u062A\u0633\u0644\u0633\u0644 \u0623\u062D\u0631\u0641\u0647\u0627 \u0623\u0648 \u0627\u0646\u0642\u0644\u0628 \u0623\u062D\u062F \u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A\u0647\u0627 \u0625\u0644\u0649 \u0631\u0642\u0645.",
      howToFixArabic: "\u0625\u0639\u0627\u062F\u0629 \u062A\u0633\u0644\u0633\u0644 \u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0628\u0627\u0644\u062A\u0631\u062A\u064A\u0628 \u0627\u0644\u0635\u062D\u064A\u062D (\u0623\u060C \u0628\u060C \u062C\u060C \u062F) \u0623\u0648 (\u2460\u060C \u2461\u060C \u2462\u060C \u2463).",
      count: brokenChoiceClusterCount,
      examples: brokenChoiceExamples
    });
  }
  const duplicateNumberExamples = [];
  let dupNumCount = 0;
  let prevNumValueScan = null;
  let prevNumStyleScan = null;
  for (const it of items) {
    if (it.role === "exam_header" || it.role === "main_question" || it.role === "subsection" || TRUE_FALSE_PROMPT_RE.test(it.text) || MCQ_STEM_TRIGGER_RE.test(it.text)) {
      prevNumValueScan = null;
      prevNumStyleScan = null;
      continue;
    }
    if (it.role === "numbered_item" && typeof it.numericValue === "number") {
      const isDuplicateOrRegression = prevNumValueScan !== null && prevNumStyleScan === it.detectedStyle && (it.numericValue === prevNumValueScan || it.numericValue > 1 && it.numericValue < prevNumValueScan);
      if (isDuplicateOrRegression) {
        const expectedNext = prevNumValueScan + 1;
        dupNumCount++;
        if (duplicateNumberExamples.length < 10) {
          duplicateNumberExamples.push({
            paragraphIndex: it.index,
            excerpt: it.text.slice(0, 90),
            suggestedFix: `\u062A\u0635\u062D\u064A\u062D \u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0645\u062A\u0643\u0631\u0631 \u0625\u0644\u0649 ${toArabicIndicNumber(expectedNext)}`
          });
        }
        prevNumValueScan = expectedNext;
      } else {
        prevNumValueScan = it.numericValue;
        prevNumStyleScan = it.detectedStyle;
      }
    }
  }
  if (dupNumCount > 0) {
    anomalies.push({
      code: "duplicate_item_number",
      severity: "medium",
      titleArabic: "\u062A\u0643\u0631\u0627\u0631 \u0646\u0641\u0633 \u0631\u0642\u0645 \u0627\u0644\u0628\u0646\u062F \u0641\u064A \u0641\u0642\u0631\u062A\u064A\u0646 \u0645\u062A\u062A\u0627\u0644\u064A\u062A\u064A\u0646 (\u0645\u062B\u0644 \xAB\u0664-\xBB \u062B\u0645 \xAB\u0664-\xBB)",
      descriptionArabic: "\u0631\u064F\u0635\u062F\u062A \u0628\u0646\u0648\u062F \u0645\u062A\u062A\u0627\u0644\u064A\u0629 \u062A\u062D\u0645\u0644 \u0646\u0641\u0633 \u0627\u0644\u0631\u0642\u0645 \u062F\u0648\u0646 \u062A\u0635\u0627\u0639\u062F \u0645\u062A\u0633\u0644\u0633\u0644 \u062F\u0627\u062E\u0644 \u0646\u0641\u0633 \u0627\u0644\u0633\u0624\u0627\u0644.",
      howToFixArabic: "\u0625\u0639\u0627\u062F\u0629 \u062A\u0633\u0644\u0633\u0644 \u0627\u0644\u0628\u0646\u0648\u062F \u0627\u0644\u0631\u0642\u0645\u064A\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u062F\u0627\u062E\u0644 \u0643\u0644 \u0641\u0631\u0639 \u0623\u0648 \u0633\u0624\u0627\u0644 \u0631\u0626\u064A\u0633\u064A.",
      count: dupNumCount,
      examples: duplicateNumberExamples
    });
  }
  const itemStyles = levelInventory.find((entry) => entry.role === "numbered_item")?.detectedStyles || [];
  if (itemStyles.length >= 2) {
    anomalies.push({
      code: "mixed_item_styles",
      severity: "medium",
      titleArabic: `\u0627\u062E\u062A\u0644\u0627\u0637 ${itemStyles.length} \u0623\u0646\u0645\u0627\u0637 \u0645\u062E\u062A\u0644\u0641\u0629 \u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0648\u0627\u0644\u0628\u0646\u0648\u062F`,
      descriptionArabic: `\u064A\u062C\u0645\u0639 \u0627\u0644\u0645\u0644\u0641 \u0628\u064A\u0646 \u0623\u0646\u0645\u0627\u0637 \u0645\u062A\u0639\u062F\u062F\u0629 (${itemStyles.map((s) => `${s.style} (${s.count})`).join(" \u060C ")}).`,
      howToFixArabic: "\u064A\u0645\u0643\u0646\u0643 \u0645\u0646 \u0642\u0633\u0645 \xAB\u0642\u0648\u0627\u0639\u062F \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u0645\u062E\u0635\u0635\u0629\xBB \u062A\u0648\u062D\u064A\u062F \u062C\u0645\u064A\u0639 \u0627\u0644\u0628\u0646\u0648\u062F \u0639\u0644\u0649 \u0646\u0645\u0637 \u0648\u0627\u062D\u062F \u062A\u062E\u062A\u0627\u0631\u0647 \u0628\u062D\u0631\u064A\u0629.",
      count: itemStyles.length,
      examples: itemStyles.slice(0, 4).map((s, i) => ({
        paragraphIndex: i,
        excerpt: `\u0627\u0644\u0646\u0645\u0637 \xAB${s.style}\xBB \u062A\u0643\u0631\u0631 ${s.count} \u0645\u0631\u0629`
      }))
    });
  }
  if (nestedLetterCollisionCount > 0) {
    anomalies.push({
      code: "nested_letter_collision",
      severity: "low",
      titleArabic: "\u062A\u062F\u0627\u062E\u0644 \u062D\u0631\u0648\u0641 \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0645\u0639 \u062D\u0631\u0648\u0641 \u0627\u0644\u0641\u0631\u0648\u0639 (\xAB(\u0623)\xBB \u062F\u0627\u062E\u0644 \xAB(\u0623)\xBB)",
      descriptionArabic: "\u062A\u064F\u0633\u062A\u062E\u062F\u0645 \u0627\u0644\u062D\u0631\u0648\u0641 (\u0623\u060C \u0628\u060C \u062C\u060C \u062F) \u0644\u0643\u0644\u064D\u0651 \u0645\u0646 \u0631\u0624\u0648\u0633 \u0627\u0644\u0641\u0631\u0648\u0639 \u0648\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u062F\u0627\u062E\u0644\u0647\u0627\u060C \u0645\u0645\u0627 \u064A\u0631\u0628\u0643 \u0627\u0644\u0642\u0627\u0631\u0626.",
      howToFixArabic: "\u064A\u064F\u0648\u0635\u0649 \u0628\u062A\u062E\u0635\u064A\u0635 \u0645\u0633\u062A\u0648\u0649 \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0625\u0644\u0649 \u0623\u0631\u0642\u0627\u0645 \u062F\u0627\u0626\u0631\u064A\u0629 \u2460 \u2461 \u2462 \u2463 \u0623\u0648 \u0625\u0628\u0642\u0627\u0621 \u0627\u0644\u0641\u0631\u0648\u0639 \u0628\u0623\u062D\u0631\u0641 \u0648\u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0628\u0623\u0631\u0642\u0627\u0645.",
      count: nestedLetterCollisionCount,
      examples: nestedCollisionExamples
    });
  }
  const strayParenExamples = [];
  let strayParenCount = 0;
  let inTrueFalseSection = false;
  for (const it of items) {
    if (TRUE_FALSE_PROMPT_RE.test(it.text)) {
      inTrueFalseSection = true;
      continue;
    }
    if (it.role === "exam_header" || it.role === "main_question" || MCQ_STEM_TRIGGER_RE.test(it.text) || NON_TF_STEM_TRIGGER_RE.test(it.text)) {
      inTrueFalseSection = false;
    }
    if (it.hasTrailingEmptyParens && (it.role === "mcq_choice" || MCQ_STEM_TRIGGER_RE.test(it.text) || NON_TF_STEM_TRIGGER_RE.test(it.text) || !inTrueFalseSection)) {
      strayParenCount++;
      if (strayParenExamples.length < 10) {
        strayParenExamples.push({
          paragraphIndex: it.index,
          excerpt: it.text.slice(0, 90),
          suggestedFix: it.text.replace(TRAILING_EMPTY_PARENS_RE, "").trim().slice(0, 90)
        });
      }
    }
  }
  if (strayParenCount > 0) {
    anomalies.push({
      code: "stray_tf_parens",
      severity: "medium",
      titleArabic: "\u0623\u0642\u0648\u0627\u0633 \u0635\u062D \u0648\u062E\u0637\u0623 \u0641\u0627\u0631\u063A\u0629 \xAB( )\xBB \u0645\u062A\u0633\u0631\u0628\u0629 \u0644\u0641\u0642\u0631\u0627\u062A \u063A\u064A\u0631 \u0635\u062D \u0648\u062E\u0637\u0623",
      descriptionArabic: "\u0638\u0647\u0631\u062A \u0623\u0642\u0648\u0627\u0633 ( ) \u0641\u064A \u0646\u0647\u0627\u064A\u0629 \u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0623\u0648 \u0623\u0633\u0626\u0644\u0629 \u0645\u0642\u0627\u0644\u064A\u0629/\u0639\u0644\u0644 \u062E\u0627\u0631\u062C \u0641\u0642\u0631\u0629 \u0627\u0644\u0635\u062D \u0648\u0627\u0644\u062E\u0637\u0623.",
      howToFixArabic: "\u062D\u0630\u0641 \u0627\u0644\u0623\u0642\u0648\u0627\u0633 \u0627\u0644\u0641\u0627\u0631\u063A\u0629 \u0627\u0644\u0632\u0627\u0626\u062F\u0629 \u0645\u0639 \u0627\u0644\u0625\u0628\u0642\u0627\u0621 \u0627\u0644\u062A\u0627\u0645 \u0639\u0644\u0649 \u0623\u0642\u0648\u0627\u0633 \u0623\u0633\u0626\u0644\u0629 \xAB\u0635\u062D \u0648\u062E\u0637\u0623\xBB \u0627\u0644\u0641\u0639\u0644\u064A\u0629.",
      count: strayParenCount,
      examples: strayParenExamples
    });
  }
  if (roleGroups.word_auto_list.count > 0) {
    anomalies.push({
      code: "word_auto_lists",
      severity: "low",
      titleArabic: "\u0642\u0648\u0627\u0626\u0645 \u062A\u0631\u0642\u064A\u0645 \u062A\u0644\u0642\u0627\u0626\u064A \u062F\u064A\u0646\u0627\u0645\u064A\u0643\u064A\u0629 \u062F\u0627\u062E\u0644 \u0645\u0644\u0641 Word",
      descriptionArabic: "\u062A\u062D\u062A\u0648\u064A \u0628\u0639\u0636 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0639\u0644\u0649 \u062A\u0631\u0642\u064A\u0645 Word \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A (<w:numPr>) \u0627\u0644\u0630\u064A \u0642\u062F \u064A\u0639\u064A\u062F \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0639\u0634\u0648\u0627\u0626\u064A\u0627\u064B \u0639\u0646\u062F \u0627\u0644\u0646\u0633\u062E \u0648\u0627\u0644\u0644\u0635\u0642.",
      howToFixArabic: "\u062A\u062B\u0628\u064A\u062A \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0643\u0646\u0635 \u062B\u0627\u0628\u062A \u0635\u0631\u064A\u062D \u0648\u0625\u0632\u0627\u0644\u0629 \u0627\u0631\u062A\u0628\u0627\u0637 \u0627\u0644\u0642\u0648\u0627\u0626\u0645 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A\u0629 \u0644\u0645\u0646\u0639 \u062A\u063A\u064A\u0631\u0647 \u0645\u0633\u062A\u0642\u0628\u0644\u0627\u064B.",
      count: roleGroups.word_auto_list.count,
      examples: items.filter((it) => it.hasWordAutoList).slice(0, 6).map((it) => ({
        paragraphIndex: it.index,
        excerpt: it.text.slice(0, 85),
        suggestedFix: "\u062A\u062D\u0631\u064A\u0631 \u0645\u0646 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A \u0648\u062A\u062B\u0628\u064A\u062A\u0647 \u0646\u0635\u064A\u0627\u064B"
      }))
    });
  }
  let penalty = 0;
  for (const a of anomalies) {
    if (a.severity === "high") penalty += Math.min(25, 8 + a.count * 2);
    else if (a.severity === "medium") penalty += Math.min(18, 5 + a.count);
    else penalty += Math.min(8, 2 + Math.ceil(a.count / 3));
  }
  const healthScore = Math.max(15, Math.min(100, 100 - penalty));
  const recommendedBlueprint = createPresetBlueprint("fix_anomalies_only");
  recommendedBlueprint.presetId = "smart_recommended";
  recommendedBlueprint.hygiene.removeFloatingOrphanQuestions = orphanItems.length > 0;
  recommendedBlueprint.hygiene.fixDoublePrefixes = doublePrefixItems.length > 0;
  recommendedBlueprint.hygiene.repairBrokenChoiceSequences = brokenChoiceClusterCount > 0;
  recommendedBlueprint.hygiene.resequenceDuplicateItemNumbers = dupNumCount > 0;
  recommendedBlueprint.hygiene.stripStrayTrueFalseParens = strayParenCount > 0;
  recommendedBlueprint.hygiene.stripWordAutoLists = roleGroups.word_auto_list.count > 0;
  if (nestedLetterCollisionCount >= 3) {
    recommendedBlueprint.levels.choices = { style: "circled", resequence: true };
  }
  const summaryArabic = anomalies.length === 0 ? "\u0628\u0646\u064A\u0629 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0645\u0633\u062A\u0646\u062F \u0645\u0646\u0636\u0628\u0637\u0629 \u0648\u0633\u0644\u064A\u0645\u0629 \u062A\u0645\u0627\u0645\u0627\u064B\u061B \u064A\u0645\u0643\u0646\u0643 \u062A\u062E\u0635\u064A\u0635 \u0623\u064A \u0645\u0633\u062A\u0648\u0649 \u0628\u062D\u0631\u064A\u0629 \u0623\u0648 \u062A\u0646\u0632\u064A\u0644\u0647 \u0645\u0628\u0627\u0634\u0631\u0629." : `\u062A\u0645 \u0641\u062D\u0635 ${items.length} \u0641\u0642\u0631\u0629 \u0648\u0631\u0635\u062F ${anomalies.length} \u0645\u0644\u0627\u062D\u0638\u0627\u062A \u062A\u0631\u0642\u064A\u0645 \u0648\u062A\u0646\u0633\u064A\u0642 \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u0625\u0635\u0644\u0627\u062D \u0627\u0644\u0641\u0648\u0631\u064A \u0628\u0636\u063A\u0637\u0629 \u0632\u0631 \u0623\u0648 \u0628\u0627\u0644\u062A\u062E\u0635\u064A\u0635 \u0627\u0644\u062F\u0642\u064A\u0642 \u0644\u0643\u0644 \u0645\u0633\u062A\u0648\u0649.`;
  return {
    totalParagraphs: items.length,
    classifiedParagraphs: items.filter((it) => it.role !== "body").length,
    levelInventory,
    anomalies,
    recommendedBlueprint,
    healthScore,
    summaryArabic
  };
}
function computeBlueprintPlans(items, blueprint) {
  const excludedSet = new Set(blueprint.excludedParagraphIndices || []);
  const overrides = (blueprint.customOverrides || []).filter(
    (r) => r.enabled && r.matchPrefix.trim().length > 0
  );
  const choiceClusterMeta = /* @__PURE__ */ new Map();
  {
    let ci = 0;
    while (ci < items.length) {
      if (items[ci].role !== "mcq_choice") {
        ci++;
        continue;
      }
      const cluster = [];
      while (ci < items.length && items[ci].role === "mcq_choice") {
        if (cluster.length >= 4 && items[ci].numericValue === 1) break;
        cluster.push(items[ci]);
        ci++;
      }
      const styleCounts = /* @__PURE__ */ new Map();
      let broken = false;
      for (let k = 0; k < cluster.length; k++) {
        const c = cluster[k];
        styleCounts.set(c.detectedStyle, (styleCounts.get(c.detectedStyle) || 0) + 1);
        if (c.numericValue !== k + 1) broken = true;
      }
      if (styleCounts.size > 1) broken = true;
      const dominantDetected = Array.from(styleCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "(\u0623) (\u0628) (\u062C)";
      const dominantStyle = detectedStyleToChoiceStyle(dominantDetected);
      for (let k = 0; k < cluster.length; k++) {
        choiceClusterMeta.set(cluster[k].index, {
          pos: k + 1,
          dominantStyle,
          clusterIsBroken: broken
        });
      }
    }
  }
  let examCounter = Math.max(1, blueprint.levels.examHeaders.startFrom || 1) - 1;
  let mainQCounter = Math.max(1, blueprint.levels.mainQuestions.startFrom || 1) - 1;
  let subCounter = 0;
  let itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
  let inTrueFalseSection = false;
  let prevNumValue = null;
  let prevNumStyle = null;
  const autoListCounters = /* @__PURE__ */ new Map();
  const plans = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (excludedSet.has(it.index)) continue;
    if (it.insideTable && !blueprint.hygiene.includeTables) continue;
    if (it.role === "quran" && blueprint.hygiene.preserveQuranVerses) continue;
    if (!it.text) continue;
    if (TRUE_FALSE_PROMPT_RE.test(it.text)) {
      inTrueFalseSection = true;
      prevNumValue = null;
      prevNumStyle = null;
    } else if (it.role === "exam_header" || it.role === "main_question" || MCQ_STEM_TRIGGER_RE.test(it.text) || NON_TF_STEM_TRIGGER_RE.test(it.text)) {
      inTrueFalseSection = false;
      if (MCQ_STEM_TRIGGER_RE.test(it.text)) {
        prevNumValue = null;
        prevNumStyle = null;
      }
    }
    if (it.role === "floating_orphan_q" && blueprint.hygiene.removeFloatingOrphanQuestions) {
      plans.push({
        paragraphIndex: it.index,
        action: "remove",
        beforeText: it.text,
        afterText: "",
        replacePrefixLen: it.text.length,
        newPrefixInsert: "",
        stripTrailingParens: false,
        stripAutoList: it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists,
        changeKind: "removed_orphan"
      });
      continue;
    }
    let customOverrideApplied = false;
    for (const rule of overrides) {
      const mPfx = rule.matchPrefix.trim();
      if (it.text.startsWith(mPfx)) {
        const afterMatch = it.text.slice(mPfx.length);
        const wsLen = afterMatch.match(/^[ \t\u00A0]*/)?.[0].length || 0;
        const consumeLen = mPfx.length + wsLen;
        const rep = rule.replaceWith.trim();
        const insertStr = rep ? `${rep} ` : "";
        const afterText = `${insertStr}${it.text.slice(consumeLen)}`.trim();
        if (afterText !== it.text) {
          plans.push({
            paragraphIndex: it.index,
            action: afterText ? "rewrite" : "remove",
            beforeText: it.text,
            afterText,
            replacePrefixLen: consumeLen,
            newPrefixInsert: insertStr,
            stripTrailingParens: false,
            stripAutoList: it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists,
            changeKind: "restyled"
          });
          customOverrideApplied = true;
          break;
        }
      }
    }
    if (customOverrideApplied) continue;
    const shouldStripStrayParens = blueprint.hygiene.stripStrayTrueFalseParens && it.hasTrailingEmptyParens && (it.role === "mcq_choice" || MCQ_STEM_TRIGGER_RE.test(it.text) || NON_TF_STEM_TRIGGER_RE.test(it.text) || !inTrueFalseSection);
    const stripAutoList = it.hasWordAutoList && blueprint.hygiene.stripWordAutoLists;
    const parsedLead = extractLeadingPrefix(it.text);
    let replacePrefixLen = 0;
    let targetPrefix = null;
    if (it.role === "exam_header") {
      examCounter++;
      autoListCounters.clear();
      if (blueprint.levels.mainQuestions.resetPerExam !== false) {
        mainQCounter = Math.max(1, blueprint.levels.mainQuestions.startFrom || 1) - 1;
      }
      if (blueprint.levels.subSections.resetScope !== "document") subCounter = 0;
      if (blueprint.levels.numberedItems.resetScope !== "document") {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;
      const cfg = blueprint.levels.examHeaders;
      const dblExamInfo = detectDoublePrefix(it.text);
      if (cfg.style !== "keep") {
        const leadChain = extractAllLeadingPrefixes(it.text);
        if (leadChain.prefixes.length > 0 && leadChain.body.trim().length > 0) {
          replacePrefixLen = leadChain.rawConsumeLength;
        } else {
          const m = it.text.match(/^([٠-٩\d]{1,3}\s*[-–—.):\/]|\([٠-٩\d]{1,3}\)|[-–—][٠-٩\d]{1,3})([ \t\u00A0]+)/);
          replacePrefixLen = m ? m[0].length : 0;
        }
        const val = cfg.resequence ? examCounter : it.numericValue || examCounter;
        targetPrefix = formatExamHeaderPrefix(cfg.style, val, cfg.customTemplate);
      } else if (dblExamInfo && blueprint.hygiene.fixDoublePrefixes) {
        replacePrefixLen = dblExamInfo.consumeLen;
        targetPrefix = dblExamInfo.keepPrefix;
      }
    } else if (it.role === "main_question") {
      mainQCounter++;
      autoListCounters.clear();
      if (blueprint.levels.subSections.resetScope === "per_main_question" || !blueprint.levels.subSections.resetScope) {
        subCounter = 0;
      }
      if (blueprint.levels.numberedItems.resetScope === "per_main_question" || blueprint.levels.numberedItems.resetScope === "per_subsection") {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;
      const cfg = blueprint.levels.mainQuestions;
      if (cfg.style !== "keep") {
        const m = it.text.match(MAIN_QUESTION_HEADER_RE);
        if (m) {
          replacePrefixLen = m[1].length + m[2].length;
          const val = cfg.resequence ? mainQCounter : it.numericValue || mainQCounter;
          targetPrefix = formatMainQuestionPrefix(cfg.style, val, cfg.customTemplate);
        }
      }
    } else if (it.role === "subsection") {
      subCounter++;
      if (blueprint.levels.numberedItems.resetScope === "per_subsection") {
        itemCounter = Math.max(1, blueprint.levels.numberedItems.startFrom || 1) - 1;
      }
      prevNumValue = null;
      prevNumStyle = null;
      const cfg = blueprint.levels.subSections;
      if (cfg.style !== "keep") {
        const m = it.text.match(LETTER_SUB_OR_CHOICE_RE) || it.text.match(ORDINAL_SUB_RE);
        if (m) {
          replacePrefixLen = m[1].length + m[2].length;
          const val = cfg.resequence ? subCounter : it.numericValue || subCounter;
          targetPrefix = formatSubSectionPrefix(cfg.style, val, cfg.customTemplate);
        }
      }
    } else if (it.role === "mcq_choice") {
      const meta = choiceClusterMeta.get(it.index);
      const choicePos = meta?.pos || 1;
      const cfg = blueprint.levels.choices;
      const dblInfo = detectDoublePrefix(it.text);
      const m = !dblInfo && (it.text.match(CIRCLED_PREFIX_RE2) || it.text.match(LETTER_SUB_OR_CHOICE_RE) || it.text.match(STANDARD_NUM_PREFIX_RE) || it.text.match(REVERSED_DASH_NUM_RE));
      if (dblInfo || m) {
        replacePrefixLen = dblInfo ? dblInfo.consumeLen : m[1].length + m[2].length;
        if (cfg.style !== "keep") {
          const val = cfg.resequence !== false ? choicePos : it.numericValue || choicePos;
          targetPrefix = formatChoicePrefix(cfg.style, val, cfg.customTemplate);
        } else if (dblInfo && blueprint.hygiene.fixDoublePrefixes) {
          targetPrefix = dblInfo.keepPrefix;
        } else if (blueprint.hygiene.repairBrokenChoiceSequences && meta?.clusterIsBroken) {
          const expectedPrefix = formatChoicePrefix(meta.dominantStyle, choicePos);
          if (it.prefix !== expectedPrefix) {
            targetPrefix = expectedPrefix;
          }
        }
      }
    } else if (it.role === "numbered_item") {
      itemCounter++;
      const cfg = blueprint.levels.numberedItems;
      const dblInfo = detectDoublePrefix(it.text);
      const stdMatch = !dblInfo && (it.text.match(SEEN_QUESTION_RE) || it.text.match(SEEN_REVERSED_RE) || it.text.match(STANDARD_NUM_PREFIX_RE) || it.text.match(REVERSED_DASH_NUM_RE));
      if (dblInfo || stdMatch) {
        replacePrefixLen = dblInfo ? dblInfo.consumeLen : stdMatch[1].length + stdMatch[2].length;
        if (cfg.style !== "keep") {
          const val = cfg.resequence ? itemCounter : it.numericValue || itemCounter;
          targetPrefix = formatItemPrefix(cfg.style, val, cfg.customTemplate);
        } else if (dblInfo && blueprint.hygiene.fixDoublePrefixes) {
          targetPrefix = dblInfo.keepPrefix;
        } else if (blueprint.hygiene.resequenceDuplicateItemNumbers && prevNumValue !== null && typeof it.numericValue === "number" && it.detectedStyle === prevNumStyle && (it.numericValue === prevNumValue || it.numericValue > 1 && it.numericValue < prevNumValue)) {
          const nextVal = prevNumValue + 1;
          const inferredStyle = it.detectedStyle === "\u0633\u0661:" ? "seen_arabic" : it.detectedStyle === "(\u0661) (\u0662)" ? "arabic_paren" : it.detectedStyle === "\u0661) \u0662)" ? "arabic_close_paren" : it.detectedStyle === "1- / 1." ? "western_dash" : "arabic_dash";
          targetPrefix = formatItemPrefix(inferredStyle, nextVal);
          prevNumValue = nextVal;
        }
      }
      if (targetPrefix === null && typeof it.numericValue === "number") {
        prevNumValue = it.numericValue;
        prevNumStyle = it.detectedStyle;
      }
    } else if (it.role === "bullet") {
      const m = it.text.match(BULLET_PREFIX_RE2);
      if (m && blueprint.levels.bullets.action !== "keep") {
        replacePrefixLen = m[1].length + m[2].length;
        targetPrefix = blueprint.levels.bullets.action === "strip" ? "" : "\u2022";
      }
    } else if (stripAutoList && !it.prefix && extractAllLeadingPrefixes(it.text).prefixes.length === 0) {
      const listKey = it.autoListKey || "default:0";
      const numDef = it.autoListDef;
      const baseStart = numDef ? Math.max(1, numDef.start) : 1;
      const nextAutoVal = autoListCounters.has(listKey) ? autoListCounters.get(listKey) + 1 : baseStart;
      autoListCounters.set(listKey, nextAutoVal);
      if (numDef?.format === "bullet") {
        if (blueprint.levels.bullets.action !== "strip" && blueprint.levels.numberedItems.style !== "strip") {
          targetPrefix = "\u2022";
        }
      } else if (blueprint.levels.numberedItems.style === "strip") {
        targetPrefix = null;
      } else if (blueprint.levels.numberedItems.style !== "keep") {
        itemCounter++;
        const val = blueprint.levels.numberedItems.resequence ? itemCounter : nextAutoVal;
        targetPrefix = formatItemPrefix(
          blueprint.levels.numberedItems.style,
          val,
          blueprint.levels.numberedItems.customTemplate
        );
      } else {
        targetPrefix = formatFlattenedAutoListPrefix(numDef, nextAutoVal).trim();
      }
    } else if (parsedLead && blueprint.levels.numberedItems.style === "strip") {
      const fullChain = extractAllLeadingPrefixes(it.text);
      replacePrefixLen = fullChain.rawConsumeLength || parsedLead.rawConsumeLength;
      targetPrefix = "";
    }
    if (targetPrefix !== null && replacePrefixLen > 0) {
      const leftover = extractAllLeadingPrefixes(it.text.slice(replacePrefixLen));
      if (leftover.prefixes.length > 0 && leftover.body.trim().length > 0) {
        const firstLeft = leftover.prefixes[0];
        if (firstLeft.category !== "bracketed_question" && firstLeft.category !== "question_label") {
          replacePrefixLen += leftover.rawConsumeLength;
        }
      }
    }
    const prefixChanged = targetPrefix !== null && targetPrefix !== it.prefix;
    if (!prefixChanged && !shouldStripStrayParens && !stripAutoList) {
      continue;
    }
    let nextText = it.text;
    const newPrefixInsert = prefixChanged ? targetPrefix ? `${targetPrefix} ` : "" : "";
    if (prefixChanged) {
      nextText = `${newPrefixInsert}${nextText.slice(replacePrefixLen)}`.trim();
    }
    if (shouldStripStrayParens) {
      nextText = nextText.replace(TRAILING_EMPTY_PARENS_RE, "").trim();
    }
    if (!nextText) {
      plans.push({
        paragraphIndex: it.index,
        action: "remove",
        beforeText: it.text,
        afterText: "",
        replacePrefixLen: it.text.length,
        newPrefixInsert: "",
        stripTrailingParens: shouldStripStrayParens,
        stripAutoList,
        changeKind: "removed_orphan"
      });
      continue;
    }
    plans.push({
      paragraphIndex: it.index,
      action: "rewrite",
      beforeText: it.text,
      afterText: nextText,
      replacePrefixLen: prefixChanged ? replacePrefixLen : 0,
      newPrefixInsert: prefixChanged ? newPrefixInsert : "",
      stripTrailingParens: shouldStripStrayParens,
      stripAutoList,
      changeKind: targetPrefix === "" ? "stripped" : stripAutoList && !it.prefix && prefixChanged ? "flattened_list" : "restyled"
    });
  }
  return plans;
}
function ensureSpacePreserve(openTag, txt) {
  if (!txt || !/^\s|\s$/.test(txt) || /xml:space=/.test(openTag)) return openTag;
  return openTag.replace(/^<w:t/, '<w:t xml:space="preserve"');
}
function mapCleanOffsetToRawOffset(rawFullText, cleanLen) {
  const leadingMatch = rawFullText.match(LEADING_BIDI_WS_RE);
  const start = leadingMatch ? leadingMatch[0].length : 0;
  if (cleanLen <= 0) return start;
  let seenClean = 0;
  let pos = start;
  while (pos < rawFullText.length && seenClean < cleanLen) {
    const ch = rawFullText[pos];
    if (!STRIP_BIDI_RE.test(ch)) {
      seenClean++;
    }
    STRIP_BIDI_RE.lastIndex = 0;
    pos++;
  }
  while (pos < rawFullText.length && (STRIP_BIDI_RE.test(rawFullText[pos]) || rawFullText[pos] === "	")) {
    STRIP_BIDI_RE.lastIndex = 0;
    pos++;
  }
  STRIP_BIDI_RE.lastIndex = 0;
  return pos;
}
function surgicalReplacePrefixInXml(pXml, replaceLen, replacement) {
  const { spans, fullText } = parseParagraphTextSpans(pXml);
  if (spans.length === 0) return pXml;
  const effectiveEnd = mapCleanOffsetToRawOffset(fullText, replaceLen);
  return replaceParagraphLeadingText(pXml, spans, effectiveEnd, replacement);
}
function surgicalStripTrailingParensInXml(pXml) {
  const { spans, fullText } = parseParagraphTextSpans(pXml);
  if (spans.length === 0) return pXml;
  const match = fullText.match(TRAILING_EMPTY_PARENS_RE);
  if (!match || match.index === void 0) return pXml;
  const cutStart = match.index;
  const edits = [];
  for (const span of spans) {
    if (span.kind !== "text") continue;
    if (span.textEnd <= cutStart) continue;
    if (span.textStart >= cutStart) {
      edits.push({ span, nextDecoded: "" });
    } else {
      edits.push({ span, nextDecoded: span.decoded.slice(0, cutStart - span.textStart) });
    }
  }
  let out = pXml;
  for (let i = edits.length - 1; i >= 0; i--) {
    const { span, nextDecoded } = edits[i];
    const openTag = ensureSpacePreserve(span.openTag, nextDecoded);
    out = out.slice(0, span.tagStart) + `${openTag}${encodeXmlEntities(nextDecoded)}</w:t>` + out.slice(span.tagEnd);
  }
  return out;
}
function iterateDocxParagraphs(docXml, callback) {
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
function extractParagraphInputsFromDocXml(docXml, numberedStyleMap, numberingDefs) {
  const numberedStyleIds = numberedStyleMap ? new Set(numberedStyleMap.keys()) : void 0;
  const inputs = [];
  iterateDocxParagraphs(docXml, (pXml, index, insideTable) => {
    const { fullText } = parseParagraphTextSpans(pXml);
    const hasWordAutoList = paragraphHasActiveAutoList(pXml, numberedStyleIds);
    const effectiveNum = hasWordAutoList ? resolveEffectiveNumPr(pXml, numberedStyleMap) : null;
    const autoListDef = effectiveNum && numberingDefs ? numberingDefs.get(`${effectiveNum.numId}:${effectiveNum.ilvl}`) : void 0;
    const indMatch = pXml.match(/<w:ind\b[^>]*(?:w:right|w:left|w:start)="(\d+)"/);
    inputs.push({
      index,
      text: fullText,
      hasWordAutoList,
      autoListKey: effectiveNum?.key,
      autoListDef,
      insideTable,
      indentTwips: indMatch ? parseInt(indMatch[1], 10) : 0
    });
    return pXml;
  });
  return inputs;
}
async function scanDocxBinary(docxBytes) {
  const zip = await JSZip2.loadAsync(docxBytes);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 word/document.xml.");
  }
  const docXml = await docXmlFile.async("text");
  const stylesXml = await zip.file("word/styles.xml")?.async("text") || null;
  const numberingXml = await zip.file("word/numbering.xml")?.async("text") || null;
  const numberedStyleMap = collectNumberedStyleMap(stylesXml);
  const numberingDefs = parseNumberingDefinitions(numberingXml);
  const inputs = extractParagraphInputsFromDocXml(docXml, numberedStyleMap, numberingDefs);
  return scanDocumentNumbering(inputs);
}
function scanMarkdownOrPdfText(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const inputs = lines.map((line, index) => ({
    index,
    text: line.replace(/^#{1,6}\s+/, "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/^\*\*|\*\*$/g, ""),
    hasWordAutoList: false,
    insideTable: line.trim().startsWith("|"),
    indentTwips: (line.match(/^ */)?.[0].length || 0) * 120
  }));
  return scanDocumentNumbering(inputs);
}
function unwrapMarkdownLineDecoration(rawLine) {
  const trimmed = rawLine.trim();
  const headingMatch = trimmed.match(/^(#{1,6}\s+)/);
  const headingPrefix = headingMatch ? headingMatch[1] : "";
  const withoutHeading = headingPrefix ? trimmed.slice(headingPrefix.length) : trimmed;
  if (withoutHeading.startsWith("**") && withoutHeading.endsWith("**") && withoutHeading.length > 4 && !withoutHeading.slice(2, -2).includes("**")) {
    return {
      headingPrefix,
      boldMode: "full",
      cleanText: withoutHeading.slice(2, -2).trim()
    };
  }
  const boldPrefixMatch = withoutHeading.match(/^\*\*([^*]+?)\*\*([ \t\u00A0]+.*)$/);
  if (boldPrefixMatch) {
    const candidateClean = `${boldPrefixMatch[1]}${boldPrefixMatch[2]}`.trim();
    return {
      headingPrefix,
      boldMode: "prefix",
      cleanText: candidateClean
    };
  }
  return {
    headingPrefix,
    boldMode: "none",
    cleanText: withoutHeading
  };
}
function applyCustomNumberingBlueprintToMarkdown(markdown, blueprint) {
  const lines = String(markdown || "").split(/\r?\n/);
  let inCodeFence = false;
  const wrapMetaByIdx = [];
  const inputs = lines.map((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
    }
    const skip = inCodeFence || trimmed === "---PAGE_BREAK---" || trimmed.startsWith("|") || /^(\*{3,}|-{3,}|_{3,})$/.test(trimmed);
    const meta = skip ? { headingPrefix: "", boldMode: "none", cleanText: "" } : unwrapMarkdownLineDecoration(line);
    wrapMetaByIdx[index] = meta;
    return {
      index,
      text: meta.cleanText,
      insideTable: trimmed.startsWith("|")
    };
  });
  const classified = classifyDocumentParagraphs(inputs);
  const plans = computeBlueprintPlans(classified, blueprint);
  const planByIdx = new Map(plans.map((p) => [p.paragraphIndex, p]));
  const outLines = [];
  const changes = [];
  let removedOrphans = 0;
  let repairedSequences = 0;
  let strippedStrayParens = 0;
  for (let i = 0; i < lines.length; i++) {
    const plan = planByIdx.get(i);
    if (!plan) {
      outLines.push(lines[i]);
      continue;
    }
    if (plan.action === "remove") {
      removedOrphans++;
      changes.push({
        paragraphIndex: i,
        kind: plan.changeKind,
        before: plan.beforeText,
        after: ""
      });
      continue;
    }
    const meta = wrapMetaByIdx[i];
    if (plan.stripTrailingParens) strippedStrayParens++;
    if (plan.changeKind === "restyled") repairedSequences++;
    let formattedBody = plan.afterText;
    if (meta.boldMode === "full") {
      formattedBody = `**${plan.afterText}**`;
    } else if (meta.boldMode === "prefix") {
      const pfx = plan.newPrefixInsert.trim();
      if (pfx && plan.afterText.startsWith(pfx)) {
        const rest = plan.afterText.slice(pfx.length).trimStart();
        formattedBody = rest ? `**${pfx}** ${rest}` : `**${pfx}**`;
      }
    }
    outLines.push(`${meta.headingPrefix}${formattedBody}`);
    changes.push({
      paragraphIndex: i,
      kind: plan.changeKind,
      before: plan.beforeText,
      after: plan.afterText
    });
  }
  return {
    markdown: outLines.join("\n").replace(/\n{3,}/g, "\n\n"),
    changes,
    stats: {
      totalParagraphs: lines.length,
      modifiedParagraphs: changes.length,
      autoListsRemoved: 0,
      removedOrphans,
      repairedSequences,
      strippedStrayParens
    }
  };
}
async function applyCustomNumberingBlueprintToDocx(docxBytes, blueprint) {
  const zip = await JSZip2.loadAsync(docxBytes);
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
  const inputs = extractParagraphInputsFromDocXml(originalXml, numberedStyleMap, numberingDefs);
  const beforeScan = scanDocumentNumbering(inputs);
  const classified = classifyDocumentParagraphs(inputs);
  const plans = computeBlueprintPlans(classified, blueprint);
  const planByIdx = new Map(plans.map((p) => [p.paragraphIndex, p]));
  const changes = [];
  let autoListsRemoved = 0;
  let removedOrphans = 0;
  let repairedSequences = 0;
  let strippedStrayParens = 0;
  const updatedXml = iterateDocxParagraphs(originalXml, (pXml, pIdx) => {
    const plan = planByIdx.get(pIdx);
    if (!plan) return pXml;
    if (plan.action === "remove") {
      removedOrphans++;
      if (plan.stripAutoList) autoListsRemoved++;
      changes.push({
        paragraphIndex: pIdx,
        kind: plan.changeKind,
        before: plan.beforeText,
        after: "",
        autoListRemoved: plan.stripAutoList || void 0
      });
      return null;
    }
    let nextXml = pXml;
    if (plan.stripAutoList) {
      const stripped = stripEffectiveNumPrFromParagraph(nextXml, numberedStyleIds);
      if (stripped.removed) {
        nextXml = stripped.xml;
        autoListsRemoved++;
      }
    }
    if (plan.replacePrefixLen > 0 || plan.newPrefixInsert.length > 0) {
      nextXml = surgicalReplacePrefixInXml(nextXml, plan.replacePrefixLen, plan.newPrefixInsert);
      repairedSequences++;
    }
    if (plan.stripTrailingParens) {
      nextXml = surgicalStripTrailingParensInXml(nextXml);
      strippedStrayParens++;
    }
    changes.push({
      paragraphIndex: pIdx,
      kind: plan.changeKind,
      before: plan.beforeText,
      after: plan.afterText,
      autoListRemoved: plan.stripAutoList || void 0
    });
    return nextXml;
  });
  const afterInputs = extractParagraphInputsFromDocXml(updatedXml, numberedStyleMap, numberingDefs);
  const afterScan = scanDocumentNumbering(afterInputs);
  zip.file("word/document.xml", updatedXml);
  const outBuf = await zip.generateAsync({ type: "uint8array" });
  return {
    buffer: outBuf,
    stats: {
      totalParagraphs: inputs.length,
      modifiedParagraphs: changes.length,
      autoListsRemoved,
      removedOrphans,
      repairedSequences,
      strippedStrayParens
    },
    changes,
    beforeHealthScore: beforeScan.healthScore,
    afterHealthScore: afterScan.healthScore
  };
}
var VALID_EXAM_STYLES = /* @__PURE__ */ new Set([
  "keep",
  "arabic_dash",
  "western_dash",
  "arabic_paren",
  "strip",
  "custom"
]);
var VALID_MAIN_Q_STYLES = /* @__PURE__ */ new Set([
  "keep",
  "arabic_ordinal",
  "bracketed_ordinal",
  "seen_arabic",
  "strip",
  "custom"
]);
var VALID_SUB_STYLES = /* @__PURE__ */ new Set([
  "keep",
  "arabic_paren",
  "arabic_close_paren",
  "arabic_dash",
  "ordinal_word",
  "strip",
  "custom"
]);
var VALID_ITEM_STYLES = /* @__PURE__ */ new Set([
  "keep",
  "arabic_dash",
  "western_dash",
  "arabic_paren",
  "arabic_close_paren",
  "seen_arabic",
  "circled",
  "strip",
  "custom"
]);
var VALID_CHOICE_STYLES = /* @__PURE__ */ new Set([
  "keep",
  "arabic_paren",
  "arabic_close_paren",
  "arabic_dash",
  "circled",
  "arabic_dash_num",
  "western_paren",
  "strip",
  "custom"
]);
var VALID_BULLET_ACTIONS = /* @__PURE__ */ new Set(["keep", "strip", "normalize_dot"]);
var VALID_RESET_SCOPES = /* @__PURE__ */ new Set([
  "document",
  "per_exam",
  "per_main_question",
  "per_subsection"
]);
function clampStartNumber(val, fallback = 1) {
  const n = typeof val === "number" ? Math.floor(val) : Number.parseInt(String(val ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(9999, n);
}
function clampShortString(val, maxLen = 40) {
  if (typeof val !== "string") return void 0;
  const cleaned = val.replace(/[\r\n\u0000-\u001F]/g, "").slice(0, maxLen);
  return cleaned;
}
function sanitizeCustomNumberingBlueprint(raw) {
  const base = createDefaultExactBlueprint();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw;
  const rawLevels = obj.levels && typeof obj.levels === "object" ? obj.levels : {};
  const rawHygiene = obj.hygiene && typeof obj.hygiene === "object" ? obj.hygiene : {};
  const safeOverrides = [];
  if (Array.isArray(obj.customOverrides)) {
    for (const item of obj.customOverrides.slice(0, 50)) {
      if (!item || typeof item !== "object") continue;
      const matchPrefix = clampShortString(item.matchPrefix, 40)?.trim() || "";
      const replaceWith = clampShortString(item.replaceWith, 40) ?? "";
      if (!matchPrefix) continue;
      safeOverrides.push({
        id: clampShortString(item.id, 32) || `rule_${safeOverrides.length + 1}`,
        enabled: item.enabled !== false,
        matchPrefix,
        replaceWith
      });
    }
  }
  const safeExcluded = [];
  if (Array.isArray(obj.excludedParagraphIndices)) {
    const seen = /* @__PURE__ */ new Set();
    for (const idx of obj.excludedParagraphIndices.slice(0, 5e3)) {
      const n = typeof idx === "number" ? Math.floor(idx) : Number.parseInt(String(idx), 10);
      if (Number.isSafeInteger(n) && n >= 0 && n <= 1e6 && !seen.has(n)) {
        seen.add(n);
        safeExcluded.push(n);
      }
    }
  }
  return {
    presetId: clampShortString(obj.presetId, 40) || "custom",
    levels: {
      examHeaders: {
        style: VALID_EXAM_STYLES.has(rawLevels.examHeaders?.style) ? rawLevels.examHeaders.style : base.levels.examHeaders.style,
        startFrom: clampStartNumber(rawLevels.examHeaders?.startFrom, 1),
        resequence: Boolean(rawLevels.examHeaders?.resequence),
        customTemplate: clampShortString(rawLevels.examHeaders?.customTemplate, 40)
      },
      mainQuestions: {
        style: VALID_MAIN_Q_STYLES.has(rawLevels.mainQuestions?.style) ? rawLevels.mainQuestions.style : base.levels.mainQuestions.style,
        startFrom: clampStartNumber(rawLevels.mainQuestions?.startFrom, 1),
        resetPerExam: rawLevels.mainQuestions?.resetPerExam !== false,
        resequence: Boolean(rawLevels.mainQuestions?.resequence),
        customTemplate: clampShortString(rawLevels.mainQuestions?.customTemplate, 40)
      },
      subSections: {
        style: VALID_SUB_STYLES.has(rawLevels.subSections?.style) ? rawLevels.subSections.style : base.levels.subSections.style,
        resetScope: VALID_RESET_SCOPES.has(rawLevels.subSections?.resetScope) ? rawLevels.subSections.resetScope : "per_main_question",
        resequence: Boolean(rawLevels.subSections?.resequence),
        customTemplate: clampShortString(rawLevels.subSections?.customTemplate, 40)
      },
      numberedItems: {
        style: VALID_ITEM_STYLES.has(rawLevels.numberedItems?.style) ? rawLevels.numberedItems.style : base.levels.numberedItems.style,
        startFrom: clampStartNumber(rawLevels.numberedItems?.startFrom, 1),
        resetScope: VALID_RESET_SCOPES.has(rawLevels.numberedItems?.resetScope) ? rawLevels.numberedItems.resetScope : "per_subsection",
        resequence: Boolean(rawLevels.numberedItems?.resequence),
        customTemplate: clampShortString(rawLevels.numberedItems?.customTemplate, 40)
      },
      choices: {
        style: VALID_CHOICE_STYLES.has(rawLevels.choices?.style) ? rawLevels.choices.style : base.levels.choices.style,
        resequence: Boolean(rawLevels.choices?.resequence),
        customTemplate: clampShortString(rawLevels.choices?.customTemplate, 40)
      },
      bullets: {
        action: VALID_BULLET_ACTIONS.has(rawLevels.bullets?.action) ? rawLevels.bullets.action : "keep"
      }
    },
    hygiene: {
      removeFloatingOrphanQuestions: Boolean(rawHygiene.removeFloatingOrphanQuestions),
      fixDoublePrefixes: Boolean(rawHygiene.fixDoublePrefixes),
      repairBrokenChoiceSequences: Boolean(rawHygiene.repairBrokenChoiceSequences),
      resequenceDuplicateItemNumbers: Boolean(rawHygiene.resequenceDuplicateItemNumbers),
      stripStrayTrueFalseParens: Boolean(rawHygiene.stripStrayTrueFalseParens),
      stripWordAutoLists: Boolean(rawHygiene.stripWordAutoLists),
      preserveQuranVerses: rawHygiene.preserveQuranVerses !== false,
      includeTables: Boolean(rawHygiene.includeTables)
    },
    customOverrides: safeOverrides,
    excludedParagraphIndices: safeExcluded
  };
}
function isBlueprintDefaultExact(bp) {
  if (!bp) return true;
  const levelsKeep = bp.levels.examHeaders.style === "keep" && !bp.levels.examHeaders.resequence && bp.levels.mainQuestions.style === "keep" && !bp.levels.mainQuestions.resequence && bp.levels.subSections.style === "keep" && !bp.levels.subSections.resequence && bp.levels.numberedItems.style === "keep" && !bp.levels.numberedItems.resequence && bp.levels.choices.style === "keep" && !bp.levels.choices.resequence && bp.levels.bullets.action === "keep";
  const hygieneOff = !bp.hygiene.removeFloatingOrphanQuestions && !bp.hygiene.fixDoublePrefixes && !bp.hygiene.repairBrokenChoiceSequences && !bp.hygiene.resequenceDuplicateItemNumbers && !bp.hygiene.stripStrayTrueFalseParens && !bp.hygiene.stripWordAutoLists;
  const noOverrides = !(bp.customOverrides || []).some((r) => r.enabled && r.matchPrefix.trim());
  return levelsKeep && hygieneOff && noOverrides;
}
export {
  applyCustomNumberingBlueprintToDocx,
  applyCustomNumberingBlueprintToMarkdown,
  classifyDocumentParagraphs,
  createDefaultExactBlueprint,
  createPresetBlueprint,
  isBlueprintDefaultExact,
  sanitizeCustomNumberingBlueprint,
  scanDocumentNumbering,
  scanDocxBinary,
  scanMarkdownOrPdfText
};
