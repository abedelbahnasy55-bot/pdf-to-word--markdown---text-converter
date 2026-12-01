import { describe, it, expect, beforeEach } from 'vitest';
import * as docx from 'docx';
import JSZip from 'jszip';
import {
  buildCompactDiffEntries,
  clearStudioSession,
  computeMarkdownLineDiff,
  countDocumentWords,
  extractDocumentHeadings,
  loadStudioSession,
  reassembleDocumentSections,
  removeSectionAt,
  renameSectionAt,
  reorderSections,
  saveStudioSession,
  splitDocumentIntoEditableSections,
} from '../src/utils/compilerStudioUtils';
import { isAbortError } from '../src/utils/smartCompilerEngine';
import { buildDocxBinary } from '../shared/typographyDocxCore.js';

const SAMPLE_ARABIC_ANTHOLOGY = `# موسوعة النحو والأدب — الصف الثالث الثانوي

مقدمة المذكرة المجمّعة مع الحفاظ على الآيات القرآنية: قال تعالى ﴿إِنَّمَا يَخْشَى اللَّهَ مِنْ عِبَادِهِ الْعُلَمَاءُ﴾.

## القسم الأول: أسئلة النحو والإعراب

1. أعرب ما تحته خط: «إن <u>المجتهدين</u> محبوبون في كل حين».
2. العلاقة الرياضية للتدريب: $x^2 + y^2 = r^2$.

| الكلمة | الإعراب |
| --- | --- |
| المجتهدين | اسم إن منصوب بالياء |

---PAGE_BREAK---

## القسم الثاني: نصوص وشعر

أَلا لَيتَ الشَبابَ يَعودُ يَوماً *** فَأُخبِرَهُ بِما فَعَلَ المَشيبُ

### الإجابات النموذجية

- الإجابة الأولى: اسم إن منصوب وعلامة نصبه الياء لأنه جمع مذكر سالم.
`;

describe('Smart Compiler Studio Utilities — Lossless Structural & Diff Operations', () => {
  it('extracts headings with accurate levels and page indices', () => {
    const headings = extractDocumentHeadings(SAMPLE_ARABIC_ANTHOLOGY);
    expect(headings.length).toBe(4);
    expect(headings[0]).toMatchObject({ level: 1, text: 'موسوعة النحو والأدب — الصف الثالث الثانوي', pageIndex: 0 });
    expect(headings[1]).toMatchObject({ level: 2, text: 'القسم الأول: أسئلة النحو والإعراب', pageIndex: 0 });
    expect(headings[2]).toMatchObject({ level: 2, text: 'القسم الثاني: نصوص وشعر', pageIndex: 1 });
    expect(headings[3]).toMatchObject({ level: 3, text: 'الإجابات النموذجية', pageIndex: 1 });
  });

  it('splits into sections, reorders, renames, removes, and reassembles losslessly while preserving domain invariants', () => {
    const { preamble, sections } = splitDocumentIntoEditableSections(SAMPLE_ARABIC_ANTHOLOGY);
    expect(preamble).toContain('موسوعة النحو والأدب');
    expect(sections.length).toBe(2);

    // Exact roundtrip preserves Quranic ﴿...﴾, <u>...</u>, poetry ***, tables, KaTeX, and PAGE_BREAK
    const reassembled = reassembleDocumentSections(preamble, sections);
    expect(reassembled).toContain('﴿إِنَّمَا يَخْشَى اللَّهَ مِنْ عِبَادِهِ الْعُلَمَاءُ﴾');
    expect(reassembled).toContain('<u>المجتهدين</u>');
    expect(reassembled).toContain('$x^2 + y^2 = r^2$');
    expect(reassembled).toContain('***');
    expect(reassembled).toContain('---PAGE_BREAK---');
    expect(reassembled).toContain('| المجتهدين | اسم إن منصوب بالياء |');

    // Reorder: move section index 1 to index 0
    const reordered = reorderSections(sections, 1, 0);
    expect(reordered[0].title).toBe('القسم الثاني: نصوص وشعر');
    expect(reordered[1].title).toBe('القسم الأول: أسئلة النحو والإعراب');

    // Rename heading cleanly
    const renamed = renameSectionAt(reordered, 0, 'النصوص الشعرية المختارة');
    expect(renamed[0].title).toBe('النصوص الشعرية المختارة');
    expect(reassembleDocumentSections(preamble, renamed)).toContain('## النصوص الشعرية المختارة');

    // Remove section cleanly
    const pruned = removeSectionAt(renamed, 1);
    expect(pruned.length).toBe(1);
    expect(reassembleDocumentSections(preamble, pruned)).not.toContain('القسم الأول: أسئلة النحو والإعراب');
  });

  it('computes accurate markdown line diffs and compact context windows', () => {
    const before = ['# عنوان', 'سطر قديم', 'سطر ثابت 1', 'سطر ثابت 2', 'سطر ثابت 3', 'سطر ثابت 4', 'خاتمة'].join('\n');
    const after = ['# عنوان', 'سطر محدث <u>مهم</u>', 'سطر ثابت 1', 'سطر ثابت 2', 'سطر ثابت 3', 'سطر ثابت 4', 'خاتمة', 'إضافة جديدة'].join('\n');

    const diff = computeMarkdownLineDiff(before, after);
    expect(diff.addedCount).toBe(2);
    expect(diff.removedCount).toBe(1);
    expect(diff.unchangedCount).toBe(6);

    const compact = buildCompactDiffEntries(diff.lines, 1);
    expect(compact.some((item) => item.type === 'added')).toBe(true);
    expect(compact.some((item) => item.type === 'removed')).toBe(true);
  });

  it('counts Arabic and English words accurately while ignoring punctuation-only separators', () => {
    expect(countDocumentWords(SAMPLE_ARABIC_ANTHOLOGY)).toBeGreaterThan(40);
    expect(countDocumentWords('')).toBe(0);
    expect(countDocumentWords('   ---   ')).toBe(0);
  });

  it('recognizes AbortError cleanly for pipeline cancellation', () => {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    expect(isAbortError(abortErr)).toBe(true);
    expect(isAbortError(new Error('Network failure'))).toBe(false);
  });

  it('exports reassembled Smart Compiler anthology through calibrated typographyDocxCore', async () => {
    const { preamble, sections } = splitDocumentIntoEditableSections(SAMPLE_ARABIC_ANTHOLOGY);
    const reordered = reorderSections(sections, 1, 0);
    const markdown = reassembleDocumentSections(preamble, reordered);

    const docxBytes = await buildDocxBinary(
      {
        title: 'تجميعة مختبرة',
        markdown,
        isRtl: true,
        direction: 'rtl',
        fontProfile: 'bilingual_publication',
      },
      { docx, JSZip }
    );
    expect(docxBytes.byteLength).toBeGreaterThan(2000);
    // ZIP magic header PK
    expect(Buffer.from(docxBytes.subarray(0, 2)).toString('ascii')).toBe('PK');
  });

  describe('Studio Session Persistence', () => {
    const store = new Map<string, string>();
    beforeEach(() => {
      store.clear();
      (globalThis as any).window = {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      };
    });

    it('saves, loads, and clears studio drafts cleanly', () => {
      const mockResult = {
        title: 'مذكرة النحو المجمعة',
        detectedLanguage: 'العربية',
        textDirection: 'rtl' as const,
        markdown: SAMPLE_ARABIC_ANTHOLOGY,
        plainText: 'موسوعة النحو والأدب',
        totalPages: 2,
      };

      const saved = saveStudioSession({
        compiledAnthology: null,
        versions: [
          {
            id: 'v1',
            versionNumber: 1,
            label: 'النسخة 1',
            timestamp: 1700000000000,
            result: mockResult,
            wordCount: 60,
          },
        ],
        activeVersionIndex: 0,
        messages: [
          { id: 'm1', role: 'user', text: 'رتّب الأسئلة', timestamp: 1700000000000 },
        ],
        repetitionPolicy: 'deduplicate_bank',
        organizationModeOverride: 'auto',
        answersPlacementOverride: 'appendix',
        unifyQuestionNumberingOverride: 'on',
        includeTocOverride: 'auto',
      });
      expect(saved).toBe(true);

      const loaded = loadStudioSession();
      expect(loaded).not.toBeNull();
      expect(loaded?.answersPlacementOverride).toBe('appendix');
      expect(loaded?.unifyQuestionNumberingOverride).toBe('on');
      expect(loaded?.versions).toHaveLength(1);
      expect(loaded?.versions[0].result.title).toBe('مذكرة النحو المجمعة');

      clearStudioSession();
      expect(loadStudioSession()).toBeNull();
    });
  });
});
