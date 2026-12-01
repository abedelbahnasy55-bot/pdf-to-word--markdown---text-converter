// shared/semanticSearchCore.ts
var ARABIC_INDIC_MAP = {
  "\u0660": "0",
  "\u0661": "1",
  "\u0662": "2",
  "\u0663": "3",
  "\u0664": "4",
  "\u0665": "5",
  "\u0666": "6",
  "\u0667": "7",
  "\u0668": "8",
  "\u0669": "9"
};
var HEADING_LINE_REGEX = /^#{1,4}\s+(.+)$/;
var LESSON_HEADING_REGEX = /^(?:الدرس|الباب|الفصل|الوحدة|المبحث|المطلب|القسم|الموضوع|كتاب)\b/i;
var QUESTION_START_REGEX = /^(?:(?:#{1,6}\s*)?(?:\*\*)?(?:<u>)?(?:س\s*[0-9٠-٩]+|السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[0-9٠-٩]+)|[0-9٠-٩]+\s*[-–.)]\s+|[(（][0-9٠-٩]+[)）]|(?:أعرب|اعرب|اضبط|علل|اختر|تخير|أكمل|اكمل|عرف|عرّف|ما\s+حكم|بيّن\s+الحكم|بين\s+الحكم|وضح|وضّح|اذكر|اشرح|قارن|صوّب|صوب|استخرج|بم\s+تفسر|دلل|هات|ما\s+المقصود|اقرأ\s+(?:القطعة|الفقرة|النص))))/i;
function normalizeArabicForSearch(text) {
  return (text || "").replace(/<[^>]+>/g, " ").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "\u0627").replace(/ى/g, "\u064A").replace(/ة/g, "\u0647").replace(/[٠-٩]/g, (ch) => ARABIC_INDIC_MAP[ch] || ch).replace(/[﴿﴾«»"“”'’()\[\]{}.,،؛:؟?!ـ*_`~|\\/#-]/g, " ").toLowerCase().replace(/\s+/g, " ").trim();
}
function computeDeterministicTextHash(input) {
  let h1 = 2166136261;
  let h2 = 2654435769;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 ^= code + i;
    h2 = Math.imul(h2, 2246822507);
  }
  return `sem_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${input.length}`;
}
function stripToEmbeddingPlainText(markdown) {
  return (markdown || "").replace(/```[\s\S]*?```/g, " ").replace(/<\/?(?:u|ins|mark|sup|sub|s|b|i|em|strong)(?:\s[^>]*)?>/gi, "").replace(/~~([^~]+)~~/g, "$1").replace(/(^|\n)\s{0,3}#{1,6}\s+/g, "$1").replace(/[*`_>|]/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
}
function buildSafeMarkdownSnippet(rawMarkdown, maxChars = 340) {
  const cleaned = (rawMarkdown || "").replace(/\n{3,}/g, "\n\n").trim();
  if (cleaned.length <= maxChars) return cleaned;
  let slice = cleaned.slice(0, maxChars);
  const lastOpenBracket = slice.lastIndexOf("<");
  const lastCloseBracket = slice.lastIndexOf(">");
  if (lastOpenBracket > lastCloseBracket) {
    slice = slice.slice(0, lastOpenBracket);
  }
  slice = slice.trimEnd() + "\u2026";
  const openU = (slice.match(/<u>/gi) || []).length;
  const closeU = (slice.match(/<\/u>/gi) || []).length;
  if (openU > closeU) {
    slice += "</u>".repeat(openU - closeU);
  }
  const openIns = (slice.match(/<ins>/gi) || []).length;
  const closeIns = (slice.match(/<\/ins>/gi) || []).length;
  if (openIns > closeIns) {
    slice += "</ins>".repeat(openIns - closeIns);
  }
  const openMark = (slice.match(/<mark>/gi) || []).length;
  const closeMark = (slice.match(/<\/mark>/gi) || []).length;
  if (openMark > closeMark) {
    slice += "</mark>".repeat(openMark - closeMark);
  }
  return slice;
}
function buildSearchablePassages(sources, kindFilter = "all") {
  const passages = [];
  for (const src of sources) {
    const rawMd = (src.markdown || "").trim();
    if (!rawMd) continue;
    const pages = rawMd.split(/\n*---PAGE_BREAK---\n*/);
    let currentHeading = src.title;
    let sourceSequence = 0;
    const pushPassage = (kind, heading, pageNumber, blockMarkdown) => {
      const plain = stripToEmbeddingPlainText(blockMarkdown);
      if (plain.length < 18) return;
      const trimmedPlain = plain.slice(0, 1200);
      const snippet = buildSafeMarkdownSnippet(blockMarkdown, 340);
      const hashInput = `${heading}|${trimmedPlain}`;
      sourceSequence++;
      passages.push({
        id: `${src.id}::p${pageNumber}::${sourceSequence}`,
        sourceId: src.id,
        sourceTitle: src.title,
        kind,
        heading: heading || src.title,
        pageNumber,
        text: trimmedPlain,
        snippet,
        textHash: computeDeterministicTextHash(hashInput)
      });
    };
    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const pageNumber = pageIdx + 1;
      const lines = pages[pageIdx].split(/\r?\n/);
      let bufferLines = [];
      let bufferKind = LESSON_HEADING_REGEX.test(currentHeading) ? "lesson" : "topic";
      let bufferHeading = currentHeading;
      const flushBuffer = () => {
        if (bufferLines.length === 0) return;
        const joined = bufferLines.join("\n").trim();
        if (joined) {
          pushPassage(bufferKind, bufferHeading, pageNumber, joined);
        }
        bufferLines = [];
      };
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          if (bufferLines.join("\n").length >= 360) {
            flushBuffer();
          } else if (bufferLines.length > 0 && bufferLines[bufferLines.length - 1] !== "") {
            bufferLines.push("");
          }
          continue;
        }
        const headingMatch = trimmed.match(HEADING_LINE_REGEX);
        if (headingMatch) {
          flushBuffer();
          currentHeading = headingMatch[1].replace(/[*_`]/g, "").trim() || src.title;
          bufferHeading = currentHeading;
          bufferKind = LESSON_HEADING_REGEX.test(currentHeading) ? "lesson" : "topic";
          bufferLines.push(trimmed);
          continue;
        }
        const isQuestionLine = QUESTION_START_REGEX.test(trimmed);
        if (isQuestionLine) {
          const currentJoined = bufferLines.join("\n").trim();
          const hasUnderlinedContext = bufferKind !== "question" && currentJoined.length > 0 && currentJoined.length <= 280 && (/<u>/i.test(currentJoined) || /(?:اقرأ|القطعة|الفقرة|النص)/.test(currentJoined));
          if (!hasUnderlinedContext && currentJoined.length > 0) {
            flushBuffer();
          }
          bufferKind = "question";
          bufferHeading = currentHeading;
          bufferLines.push(trimmed);
          if (bufferLines.join("\n").length >= 650) {
            flushBuffer();
          }
          continue;
        }
        bufferLines.push(trimmed);
        if (bufferLines.join("\n").length >= 620) {
          flushBuffer();
        }
      }
      flushBuffer();
    }
    if (!passages.some((p) => p.sourceId === src.id)) {
      const plain = stripToEmbeddingPlainText(rawMd);
      if (plain.length >= 6) {
        passages.push({
          id: `${src.id}::p1::fallback`,
          sourceId: src.id,
          sourceTitle: src.title,
          kind: "topic",
          heading: src.title,
          pageNumber: 1,
          text: plain.slice(0, 1200),
          snippet: buildSafeMarkdownSnippet(rawMd, 340),
          textHash: computeDeterministicTextHash(`${src.title}|${plain.slice(0, 1200)}`)
        });
      }
    }
  }
  if (kindFilter === "question") {
    return passages.filter((p) => p.kind === "question");
  }
  if (kindFilter === "topic_lesson") {
    return passages.filter((p) => p.kind === "topic" || p.kind === "lesson");
  }
  return passages;
}
function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
function stripLightArabicPrefix(token) {
  if (token.length < 4) return token;
  if (token.startsWith("\u0648\u0627\u0644") && token.length > 5) return token.slice(3);
  if (token.startsWith("\u0628\u0627\u0644") && token.length > 5) return token.slice(3);
  if (token.startsWith("\u0643\u0627\u0644") && token.length > 5) return token.slice(3);
  if (token.startsWith("\u0641\u0627\u0644") && token.length > 5) return token.slice(3);
  if (token.startsWith("\u0644\u0644") && token.length > 4) return token.slice(2);
  if (token.startsWith("\u0627\u0644") && token.length > 4) return token.slice(2);
  if (/^[وبفكل]/.test(token) && token.length >= 5) return token.slice(1);
  return token;
}
function computeArabicLexicalScore(query, passageText) {
  const normQuery = normalizeArabicForSearch(query);
  const normPassage = normalizeArabicForSearch(passageText);
  if (!normQuery || !normPassage) return 0;
  const queryTokens = normQuery.split(" ").filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return 0;
  const passageWords = normPassage.split(" ").filter(Boolean);
  const passageStemSet = /* @__PURE__ */ new Set();
  for (const w of passageWords) {
    passageStemSet.add(w);
    passageStemSet.add(stripLightArabicPrefix(w));
  }
  let matchedWeight = 0;
  for (const qt of queryTokens) {
    const qStem = stripLightArabicPrefix(qt);
    if (passageStemSet.has(qt) || passageStemSet.has(qStem)) {
      matchedWeight += 1;
    } else if (qStem.length >= 3 && passageWords.some((pw) => pw.includes(qStem) || pw.length >= 4 && qStem.includes(stripLightArabicPrefix(pw)))) {
      matchedWeight += 0.65;
    }
  }
  const coverage = matchedWeight / queryTokens.length;
  const exactPhraseBonus = normQuery.length >= 4 && normPassage.includes(normQuery) ? 0.25 : 0;
  return Math.min(1, coverage * 0.85 + exactPhraseBonus);
}
function rankSemanticPassagesHybrid(params) {
  const {
    query,
    passages,
    queryVector = null,
    passageVectors = /* @__PURE__ */ new Map(),
    topK = 12,
    minScore = 0.18,
    mode = "vector-embedding"
  } = params;
  const hasVectors = mode === "vector-embedding" && Array.isArray(queryVector) && queryVector.length > 0;
  const effectiveThreshold = hasVectors ? minScore : Math.min(minScore, 0.14);
  const scored = [];
  for (const p of passages) {
    const lexSim = computeArabicLexicalScore(query, `${p.heading} ${p.text}`);
    let vecSim = 0;
    if (hasVectors && queryVector) {
      const vec = passageVectors.get(p.textHash);
      if (vec && vec.length === queryVector.length) {
        vecSim = Math.max(0, cosineSimilarity(queryVector, vec));
      }
    }
    const combinedScore = hasVectors && vecSim > 0 ? Math.min(1, 0.78 * vecSim + 0.22 * lexSim + (vecSim >= 0.45 && lexSim >= 0.4 ? 0.05 : 0)) : lexSim;
    if (combinedScore < effectiveThreshold) continue;
    let matchReason = "\u0635\u0644\u0629 \u0645\u0648\u0636\u0648\u0639\u064A\u0629 \u0628\u0627\u0644\u0627\u0633\u062A\u0639\u0644\u0627\u0645";
    if (!hasVectors || vecSim === 0) {
      matchReason = lexSim >= 0.65 ? "\u062A\u0637\u0627\u0628\u0642 \u0644\u0641\u0638\u064A \u0642\u0648\u064A (\u0628\u062D\u062B \u0645\u0639\u062C\u0645\u064A)" : "\u062A\u0637\u0627\u0628\u0642 \u0641\u064A \u0627\u0644\u0643\u0644\u0645\u0627\u062A \u0648\u0627\u0644\u062C\u0630\u0648\u0631 (\u0648\u0636\u0639 \u0627\u062D\u062A\u064A\u0627\u0637\u064A)";
    } else if (vecSim >= 0.68 && lexSim >= 0.35) {
      matchReason = "\u062A\u0637\u0627\u0628\u0642 \u062F\u0644\u0627\u0644\u064A \u0648\u0644\u0641\u0638\u064A \u0642\u0648\u064A";
    } else if (vecSim >= 0.56) {
      matchReason = "\u062A\u0642\u0627\u0631\u0628 \u062F\u0644\u0627\u0644\u064A \u0645\u0631\u062A\u0641\u0639 \u0641\u064A \u0627\u0644\u0645\u0639\u0646\u0649";
    } else if (lexSim >= 0.45) {
      matchReason = "\u062A\u0637\u0627\u0628\u0642 \u062F\u0644\u0627\u0644\u064A \u0648\u0627\u0635\u0637\u0644\u0627\u062D\u064A \u0645\u0634\u062A\u0631\u0643";
    }
    scored.push({
      passageId: p.id,
      sourceId: p.sourceId,
      sourceTitle: p.sourceTitle,
      kind: p.kind,
      heading: p.heading,
      pageNumber: p.pageNumber,
      snippet: p.snippet,
      score: Number(combinedScore.toFixed(4)),
      matchPercent: Math.min(99, Math.max(1, Math.round(combinedScore * 100))),
      matchReason
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, topK));
}
export {
  buildSearchablePassages,
  computeArabicLexicalScore,
  computeDeterministicTextHash,
  cosineSimilarity,
  normalizeArabicForSearch,
  rankSemanticPassagesHybrid,
  stripToEmbeddingPlainText
};
