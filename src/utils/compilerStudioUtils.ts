import type { CompiledAnthologyResult } from './smartCompilerEngine';
import type { ChatMessage, DraftVersionSnapshot, TriStateToggle, AnswersPlacementOverride } from '../model/compiler';
import type { OrganizationMode, RepetitionPolicy } from '../../shared/smartCompilerCore';

export interface DocumentHeadingEntry {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  pageIndex: number;
  lineIndex: number;
}

export interface EditableDocumentSection {
  id: string;
  headingLine: string;
  title: string;
  level: number;
  body: string;
  wordCount: number;
  questionCount: number;
  hasPageBreakBefore: boolean;
}

export interface DiffLineEntry {
  type: 'added' | 'removed' | 'unchanged';
  text: string;
  oldLineNum?: number;
  newLineNum?: number;
}

export interface MarkdownDiffSummary {
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  beforeWordCount: number;
  afterWordCount: number;
  wordDelta: number;
  lines: DiffLineEntry[];
  isIdentical: boolean;
}

export interface StudioSessionSnapshot {
  version: 1;
  savedAt: number;
  compiledAnthology: CompiledAnthologyResult | null;
  versions: DraftVersionSnapshot[];
  activeVersionIndex: number;
  messages: ChatMessage[];
  repetitionPolicy: RepetitionPolicy;
  organizationModeOverride: OrganizationMode | 'auto';
  answersPlacementOverride: AnswersPlacementOverride;
  unifyQuestionNumberingOverride: TriStateToggle;
  includeTocOverride: TriStateToggle;
}

const STUDIO_SESSION_STORAGE_KEY = 'arabic_doc_studio_compiler_session_v1';
const MAX_PERSISTED_CHARS = 2_400_000;

export function countDocumentWords(markdown: string): number {
  if (!markdown) return 0;
  const cleaned = markdown
    .replace(/---PAGE_BREAK---/g, ' ')
    .replace(/<\/?u>/gi, ' ')
    .replace(/[#*_`>|[\]()]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

function countQuestionsInText(text: string): number {
  if (!text) return 0;
  const matches = text.match(
    /(?:^|\n)\s*(?:\*{0,2})(?:س\s*[0-9٠-٩]+|السؤال\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|[0-9٠-٩]+)|Q\s*\d+|Question\s+\d+)/gim
  );
  return matches ? matches.length : 0;
}

/**
 * Extracts navigable Markdown headings (#, ##, ###) with page index tracking
 * across `---PAGE_BREAK---` boundaries, ignoring fenced code blocks.
 */
export function extractDocumentHeadings(markdown: string): DocumentHeadingEntry[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const headings: DocumentHeadingEntry[] = [];
  let pageIndex = 0;
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    if (trimmed === '---PAGE_BREAK---') {
      pageIndex++;
      continue;
    }

    const match = trimmed.match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (match) {
      const level = match[1].length as 1 | 2 | 3;
      const text = match[2]
        .replace(/<\/?u>/gi, '')
        .replace(/\*\*/g, '')
        .trim();
      if (text.length > 0) {
        headings.push({
          id: `studio-h-${headings.length}`,
          level,
          text,
          pageIndex,
          lineIndex: i,
        });
      }
    }
  }

  return headings;
}

/**
 * Splits a compiled Markdown document into editable sections (splitting on `## ` headings,
 * or falling back to `# ` if no level-2 headings exist) while preserving every single
 * verbatim line, Quranic verse `﴿...﴾`, underline `<u>...</u>`, poetry `***`, and `---PAGE_BREAK---`.
 */
export function splitDocumentIntoEditableSections(markdown: string): {
  preamble: string;
  sections: EditableDocumentSection[];
} {
  if (!markdown || !markdown.trim()) {
    return { preamble: '', sections: [] };
  }

  const lines = markdown.split(/\r?\n/);
  const hasH2 = lines.some((l) => /^##\s+/.test(l.trim()));
  const headingRegex = hasH2 ? /^##\s+(.+)$/ : /^#\s+(.+)$/;
  const splitLevel = hasH2 ? 2 : 1;

  const preambleLines: string[] = [];
  const sections: EditableDocumentSection[] = [];
  let current: {
    headingLine: string;
    title: string;
    bodyLines: string[];
    hasPageBreakBefore: boolean;
  } | null = null;

  let inCodeFence = false;
  let pendingPageBreak = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence && trimmed === '---PAGE_BREAK---') {
      // Look ahead past blank lines to see if a section heading immediately follows
      let nextNonEmptyIdx = i + 1;
      while (nextNonEmptyIdx < lines.length && lines[nextNonEmptyIdx].trim() === '') {
        nextNonEmptyIdx++;
      }
      if (
        nextNonEmptyIdx < lines.length &&
        headingRegex.test(lines[nextNonEmptyIdx].trim())
      ) {
        pendingPageBreak = true;
        continue;
      }
    }

    if (!inCodeFence) {
      const m = trimmed.match(headingRegex);
      if (m) {
        if (current) {
          const body = current.bodyLines.join('\n').trimEnd();
          const fullText = `${current.headingLine}\n${body}`;
          sections.push({
            id: `sec-${sections.length}`,
            headingLine: current.headingLine,
            title: current.title,
            level: splitLevel,
            body,
            wordCount: countDocumentWords(fullText),
            questionCount: countQuestionsInText(fullText),
            hasPageBreakBefore: current.hasPageBreakBefore,
          });
        }
        current = {
          headingLine: rawLine,
          title: m[1].replace(/\*\*/g, '').replace(/<\/?u>/gi, '').trim(),
          bodyLines: [],
          hasPageBreakBefore: pendingPageBreak,
        };
        pendingPageBreak = false;
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(rawLine);
    } else {
      preambleLines.push(rawLine);
    }
  }

  if (current) {
    const body = current.bodyLines.join('\n').trimEnd();
    const fullText = `${current.headingLine}\n${body}`;
    sections.push({
      id: `sec-${sections.length}`,
      headingLine: current.headingLine,
      title: current.title,
      level: splitLevel,
      body,
      wordCount: countDocumentWords(fullText),
      questionCount: countQuestionsInText(fullText),
      hasPageBreakBefore: current.hasPageBreakBefore,
    });
  }

  return {
    preamble: preambleLines.join('\n').trimEnd(),
    sections,
  };
}

/**
 * Losslessly reassembles preamble and editable sections back into canonical Markdown.
 */
export function reassembleDocumentSections(
  preamble: string,
  sections: EditableDocumentSection[]
): string {
  const parts: string[] = [];
  const trimmedPreamble = preamble.trimEnd();
  if (trimmedPreamble) {
    parts.push(trimmedPreamble);
  }

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const secContent = sec.body.trim().length > 0
      ? `${sec.headingLine}\n${sec.body.trimEnd()}`
      : sec.headingLine;

    if (parts.length > 0 && sec.hasPageBreakBefore) {
      parts.push('---PAGE_BREAK---');
    }
    parts.push(secContent);
  }

  return parts.join('\n\n').trim();
}

export function reorderSections(
  sections: EditableDocumentSection[],
  fromIndex: number,
  toIndex: number
): EditableDocumentSection[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= sections.length ||
    toIndex >= sections.length ||
    fromIndex === toIndex
  ) {
    return sections;
  }
  const next = [...sections];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function removeSectionAt(
  sections: EditableDocumentSection[],
  index: number
): EditableDocumentSection[] {
  if (index < 0 || index >= sections.length) return sections;
  return sections.filter((_, idx) => idx !== index);
}

export function renameSectionAt(
  sections: EditableDocumentSection[],
  index: number,
  newTitle: string
): EditableDocumentSection[] {
  const cleanTitle = newTitle.trim();
  if (!cleanTitle || index < 0 || index >= sections.length) return sections;
  return sections.map((sec, idx) => {
    if (idx !== index) return sec;
    const prefix = '#'.repeat(Math.max(1, Math.min(3, sec.level)));
    return {
      ...sec,
      title: cleanTitle,
      headingLine: `${prefix} ${cleanTitle}`,
    };
  });
}

/**
 * Computes a clean, deterministic line-level diff between two Markdown drafts
 * using LCS for standard documents and a fast indexed match fallback for very large books.
 */
export function computeMarkdownLineDiff(
  beforeMd: string,
  afterMd: string
): MarkdownDiffSummary {
  const beforeWordCount = countDocumentWords(beforeMd);
  const afterWordCount = countDocumentWords(afterMd);
  const wordDelta = afterWordCount - beforeWordCount;

  if (beforeMd === afterMd) {
    const sameLines = beforeMd ? beforeMd.split(/\r?\n/) : [];
    return {
      addedCount: 0,
      removedCount: 0,
      unchangedCount: sameLines.length,
      beforeWordCount,
      afterWordCount,
      wordDelta: 0,
      isIdentical: true,
      lines: sameLines.map((text, idx) => ({
        type: 'unchanged',
        text,
        oldLineNum: idx + 1,
        newLineNum: idx + 1,
      })),
    };
  }

  const a = beforeMd ? beforeMd.split(/\r?\n/) : [];
  const b = afterMd ? afterMd.split(/\r?\n/) : [];

  // Trim shared prefix and suffix to keep DP matrix minimal
  let prefixLen = 0;
  while (prefixLen < a.length && prefixLen < b.length && a[prefixLen] === b[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < a.length - prefixLen &&
    suffixLen < b.length - prefixLen &&
    a[a.length - 1 - suffixLen] === b[b.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const midA = a.slice(prefixLen, a.length - suffixLen);
  const midB = b.slice(prefixLen, b.length - suffixLen);

  const lines: DiffLineEntry[] = [];

  for (let i = 0; i < prefixLen; i++) {
    lines.push({
      type: 'unchanged',
      text: a[i],
      oldLineNum: i + 1,
      newLineNum: i + 1,
    });
  }

  // Exact LCS when matrix size is bounded (<= 400k cells), otherwise fast set-assisted diff
  if (midA.length * midB.length <= 400_000) {
    const m = midA.length;
    const n = midB.length;
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        lines.push({
          type: 'unchanged',
          text: midA[i],
          oldLineNum: prefixLen + i + 1,
          newLineNum: prefixLen + j + 1,
        });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        lines.push({
          type: 'removed',
          text: midA[i],
          oldLineNum: prefixLen + i + 1,
        });
        i++;
      } else {
        lines.push({
          type: 'added',
          text: midB[j],
          newLineNum: prefixLen + j + 1,
        });
        j++;
      }
    }
    while (i < m) {
      lines.push({ type: 'removed', text: midA[i], oldLineNum: prefixLen + i + 1 });
      i++;
    }
    while (j < n) {
      lines.push({ type: 'added', text: midB[j], newLineNum: prefixLen + j + 1 });
      j++;
    }
  } else {
    const bSet = new Set(midB);
    const aSet = new Set(midA);
    let i = 0;
    let j = 0;
    while (i < midA.length || j < midB.length) {
      if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
        lines.push({
          type: 'unchanged',
          text: midA[i],
          oldLineNum: prefixLen + i + 1,
          newLineNum: prefixLen + j + 1,
        });
        i++;
        j++;
      } else if (i < midA.length && !bSet.has(midA[i])) {
        lines.push({ type: 'removed', text: midA[i], oldLineNum: prefixLen + i + 1 });
        i++;
      } else if (j < midB.length && !aSet.has(midB[j])) {
        lines.push({ type: 'added', text: midB[j], newLineNum: prefixLen + j + 1 });
        j++;
      } else {
        if (i < midA.length) {
          lines.push({ type: 'removed', text: midA[i], oldLineNum: prefixLen + i + 1 });
          i++;
        }
        if (j < midB.length) {
          lines.push({ type: 'added', text: midB[j], newLineNum: prefixLen + j + 1 });
          j++;
        }
      }
    }
  }

  for (let s = 0; s < suffixLen; s++) {
    const oldIdx = a.length - suffixLen + s;
    const newIdx = b.length - suffixLen + s;
    lines.push({
      type: 'unchanged',
      text: a[oldIdx],
      oldLineNum: oldIdx + 1,
      newLineNum: newIdx + 1,
    });
  }

  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  for (const l of lines) {
    if (l.type === 'added') addedCount++;
    else if (l.type === 'removed') removedCount++;
    else unchangedCount++;
  }

  return {
    addedCount,
    removedCount,
    unchangedCount,
    beforeWordCount,
    afterWordCount,
    wordDelta,
    lines,
    isIdentical: addedCount === 0 && removedCount === 0,
  };
}

/**
 * Filters a full diff down to changed lines + N lines of surrounding context
 * so large documents stay crisp and readable in the Diff Viewer.
 */
export function buildCompactDiffEntries(
  lines: DiffLineEntry[],
  contextRadius = 2
): Array<DiffLineEntry | { type: 'separator'; skippedCount: number }> {
  const keepIndices = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'unchanged') {
      const start = Math.max(0, i - contextRadius);
      const end = Math.min(lines.length - 1, i + contextRadius);
      for (let k = start; k <= end; k++) {
        keepIndices.add(k);
      }
    }
  }

  if (keepIndices.size === 0) return [];

  const result: Array<DiffLineEntry | { type: 'separator'; skippedCount: number }> = [];
  let skipped = 0;
  for (let i = 0; i < lines.length; i++) {
    if (keepIndices.has(i)) {
      if (skipped > 0) {
        result.push({ type: 'separator', skippedCount: skipped });
        skipped = 0;
      }
      result.push(lines[i]);
    } else {
      skipped++;
    }
  }
  if (skipped > 0) {
    result.push({ type: 'separator', skippedCount: skipped });
  }
  return result;
}

export function saveStudioSession(snapshot: Omit<StudioSessionSnapshot, 'version' | 'savedAt'>): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    // Cap stored versions to last 6 snapshots to keep localStorage lightweight
    const boundedVersions = snapshot.versions.slice(-6);
    const boundedActiveIdx = Math.max(
      0,
      Math.min(
        boundedVersions.length - 1,
        snapshot.activeVersionIndex - Math.max(0, snapshot.versions.length - 6)
      )
    );
    const payload: StudioSessionSnapshot = {
      ...snapshot,
      versions: boundedVersions,
      activeVersionIndex: boundedActiveIdx,
      messages: snapshot.messages.slice(-40),
      version: 1,
      savedAt: Date.now(),
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_PERSISTED_CHARS) {
      // Fallback: persist only active version + messages
      const slimPayload: StudioSessionSnapshot = {
        ...payload,
        versions: boundedVersions.length > 0 ? [boundedVersions[boundedActiveIdx] || boundedVersions[boundedVersions.length - 1]] : [],
        activeVersionIndex: 0,
      };
      const slimSerialized = JSON.stringify(slimPayload);
      if (slimSerialized.length > MAX_PERSISTED_CHARS) return false;
      window.localStorage.setItem(STUDIO_SESSION_STORAGE_KEY, slimSerialized);
      return true;
    }
    window.localStorage.setItem(STUDIO_SESSION_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function loadStudioSession(): StudioSessionSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STUDIO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioSessionSnapshot;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.messages)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearStudioSession(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STUDIO_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access restrictions
  }
}
