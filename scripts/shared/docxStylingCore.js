// shared/docxStylingCore.ts
import JSZip from "jszip";
var ALL_PARAGRAPH_STYLE_ROLES = [
  "book_title",
  "unit_heading",
  "section_heading",
  "sub_heading",
  "body_text",
  "quran_verse",
  "arabic_poetry",
  "question_stem",
  "mcq_option",
  "answer_key",
  "note_callout",
  "numbered_item",
  "bullet_item",
  "footnote_text",
  "table_header",
  "table_body"
];
var ALL_CHARACTER_STYLE_ROLES = [
  "grammar_underline",
  "emphasis_bold",
  "key_term",
  "english_inline",
  "math_inline"
];
function createEmptyRoleCounts() {
  return {
    book_title: 0,
    unit_heading: 0,
    section_heading: 0,
    sub_heading: 0,
    body_text: 0,
    quran_verse: 0,
    arabic_poetry: 0,
    question_stem: 0,
    mcq_option: 0,
    answer_key: 0,
    note_callout: 0,
    numbered_item: 0,
    bullet_item: 0,
    footnote_text: 0,
    table_header: 0,
    table_body: 0
  };
}
function buildDefaultCharacterStyles(fontArabic, fontLatin) {
  return {
    grammar_underline: {
      role: "grammar_underline",
      styleId: "CS_GrammarUnderline",
      styleName: "CS_GrammarUnderline",
      labelArabic: "\u0643\u0644\u0645\u0629 \u0644\u0644\u0625\u0639\u0631\u0627\u0628 (\u062A\u0633\u0637\u064A\u0631)",
      fontArabic,
      fontLatin,
      colorHex: "0F172A",
      bold: true,
      underline: true
    },
    emphasis_bold: {
      role: "emphasis_bold",
      styleId: "CS_EmphasisBold",
      styleName: "CS_EmphasisBold",
      labelArabic: "\u062A\u0648\u0643\u064A\u062F \u0639\u0631\u064A\u0636",
      fontArabic,
      fontLatin,
      bold: true
    },
    key_term: {
      role: "key_term",
      styleId: "CS_KeyTerm",
      styleName: "CS_KeyTerm",
      labelArabic: "\u0645\u0635\u0637\u0644\u062D \u0628\u0627\u0631\u0632",
      fontArabic,
      fontLatin,
      colorHex: "1E3A8A",
      bold: true
    },
    english_inline: {
      role: "english_inline",
      styleId: "CS_EnglishInline",
      styleName: "CS_EnglishInline",
      labelArabic: "\u0645\u0635\u0637\u0644\u062D \u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0645\u062A\u062F\u0627\u062E\u0644",
      fontArabic,
      fontLatin
    },
    math_inline: {
      role: "math_inline",
      styleId: "CS_MathInline",
      styleName: "CS_MathInline",
      labelArabic: "\u0645\u0639\u0627\u062F\u0644\u0629 \u0648\u0631\u0645\u0648\u0632 \u0631\u064A\u0627\u0636\u064A\u0629",
      fontArabic: "Cambria Math",
      fontLatin: "Cambria Math",
      colorHex: "1E3A8A"
    }
  };
}
function buildKitParagraphStyles(cfg) {
  return {
    book_title: {
      role: "book_title",
      styleId: "PS_BookTitle",
      styleName: "PS_BookTitle",
      labelArabic: "\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0643\u062A\u0627\u0628",
      shortTag: "\u0639\u0646\u0648\u0627\u0646 \u0643\u062A\u0627\u0628",
      accentColor: "#1E3A8A",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 8,
      colorHex: cfg.titleColor,
      bold: true,
      alignment: "center",
      spaceBeforePt: 14,
      spaceAfterPt: 12,
      lineSpacingMultiple: 1.25,
      keepNext: true,
      outlineLevel: 0
    },
    unit_heading: {
      role: "unit_heading",
      styleId: "PS_UnitHeading",
      styleName: "PS_UnitHeading",
      labelArabic: "\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0648\u062D\u062F\u0629 / \u0627\u0644\u0641\u0635\u0644",
      shortTag: "\u0648\u062D\u062F\u0629 / \u0641\u0635\u0644",
      accentColor: "#0B4F2C",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 5,
      colorHex: cfg.unitColor,
      bold: true,
      alignment: "right",
      spaceBeforePt: 14,
      spaceAfterPt: 8,
      lineSpacingMultiple: 1.3,
      shadingHex: cfg.unitBg,
      borderBottomHex: cfg.unitColor,
      keepNext: true,
      outlineLevel: 0
    },
    section_heading: {
      role: "section_heading",
      styleId: "PS_SectionHeading",
      styleName: "PS_SectionHeading",
      labelArabic: "\u0639\u0646\u0648\u0627\u0646 \u0631\u0626\u064A\u0633\u064A",
      shortTag: "\u0639\u0646\u0648\u0627\u0646 \u0631\u0626\u064A\u0633\u064A",
      accentColor: "#1D4ED8",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 3,
      colorHex: cfg.sectionColor,
      bold: true,
      alignment: "right",
      spaceBeforePt: 12,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.3,
      borderBottomHex: cfg.sectionColor,
      keepNext: true,
      outlineLevel: 1
    },
    sub_heading: {
      role: "sub_heading",
      styleId: "PS_SubHeading",
      styleName: "PS_SubHeading",
      labelArabic: "\u0639\u0646\u0648\u0627\u0646 \u0641\u0631\u0639\u064A",
      shortTag: "\u0639\u0646\u0648\u0627\u0646 \u0641\u0631\u0639\u064A",
      accentColor: "#9A6B00",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 1,
      colorHex: cfg.subColor,
      bold: true,
      alignment: "right",
      spaceBeforePt: 8,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.35,
      keepNext: true,
      outlineLevel: 2
    },
    body_text: {
      role: "body_text",
      styleId: "PS_BodyText",
      styleName: "PS_BodyText",
      labelArabic: "\u0645\u062A\u0646 \u0627\u0644\u0646\u0635",
      shortTag: "\u0645\u062A\u0646",
      accentColor: "#475569",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: "both",
      spaceBeforePt: 0,
      spaceAfterPt: 6,
      lineSpacingMultiple: cfg.lineSpacing
    },
    quran_verse: {
      role: "quran_verse",
      styleId: "PS_QuranVerse",
      styleName: "PS_QuranVerse",
      labelArabic: "\u0622\u064A\u0629 \u0642\u0631\u0622\u0646\u064A\u0629",
      shortTag: "\u0622\u064A\u0629 \u0642\u0631\u0622\u0646\u064A\u0629",
      accentColor: "#065F46",
      fontArabic: "Amiri",
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt + 1,
      colorHex: cfg.quranColor,
      bold: false,
      alignment: "center",
      spaceBeforePt: 8,
      spaceAfterPt: 8,
      lineSpacingMultiple: 1.55,
      shadingHex: cfg.quranBg
    },
    arabic_poetry: {
      role: "arabic_poetry",
      styleId: "PS_ArabicPoetry",
      styleName: "PS_ArabicPoetry",
      labelArabic: "\u0628\u064A\u062A \u0634\u0639\u0631",
      shortTag: "\u0628\u064A\u062A \u0634\u0639\u0631",
      accentColor: "#7C2D12",
      fontArabic: "Amiri",
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.poetryColor,
      bold: false,
      alignment: "center",
      spaceBeforePt: 4,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.45
    },
    question_stem: {
      role: "question_stem",
      styleId: "PS_QuestionStem",
      styleName: "PS_QuestionStem",
      labelArabic: "\u0631\u0623\u0633 \u0633\u0624\u0627\u0644",
      shortTag: "\u0633\u0624\u0627\u0644",
      accentColor: "#991B1B",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.questionColor,
      bold: true,
      alignment: "right",
      spaceBeforePt: 8,
      spaceAfterPt: 4,
      lineSpacingMultiple: 1.4,
      keepNext: true
    },
    mcq_option: {
      role: "mcq_option",
      styleId: "PS_McqOption",
      styleName: "PS_McqOption",
      labelArabic: "\u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u062A\u0639\u062F\u062F",
      shortTag: "\u0627\u062E\u062A\u064A\u0627\u0631",
      accentColor: "#0369A1",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(11, cfg.bodyPt - 0.5),
      colorHex: cfg.optionColor,
      bold: false,
      alignment: "right",
      spaceBeforePt: 2,
      spaceAfterPt: 3,
      lineSpacingMultiple: 1.35,
      indentRightPt: 18
    },
    answer_key: {
      role: "answer_key",
      styleId: "PS_AnswerKey",
      styleName: "PS_AnswerKey",
      labelArabic: "\u0625\u062C\u0627\u0628\u0629 \u0646\u0645\u0648\u0630\u062C\u064A\u0629",
      shortTag: "\u0625\u062C\u0627\u0628\u0629",
      accentColor: "#15803D",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.answerColor,
      bold: true,
      alignment: "right",
      spaceBeforePt: 4,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.4
    },
    note_callout: {
      role: "note_callout",
      styleId: "PS_NoteCallout",
      styleName: "PS_NoteCallout",
      labelArabic: "\u0645\u0644\u062D\u0648\u0638\u0629 \u0648\u062A\u0646\u0628\u064A\u0647",
      shortTag: "\u0645\u0644\u062D\u0648\u0638\u0629",
      accentColor: "#B45309",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(11, cfg.bodyPt - 0.5),
      colorHex: cfg.noteColor,
      bold: false,
      alignment: "right",
      spaceBeforePt: 6,
      spaceAfterPt: 6,
      lineSpacingMultiple: 1.4,
      shadingHex: cfg.noteBg,
      indentRightPt: 10
    },
    numbered_item: {
      role: "numbered_item",
      styleId: "PS_NumberedItem",
      styleName: "PS_NumberedItem",
      labelArabic: "\u0628\u0646\u062F \u0645\u0631\u0642\u0645",
      shortTag: "\u0628\u0646\u062F \u0645\u0631\u0642\u0645",
      accentColor: "#334155",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: "right",
      spaceBeforePt: 2,
      spaceAfterPt: 4,
      lineSpacingMultiple: cfg.lineSpacing,
      indentRightPt: 14
    },
    bullet_item: {
      role: "bullet_item",
      styleId: "PS_BulletItem",
      styleName: "PS_BulletItem",
      labelArabic: "\u0628\u0646\u062F \u0646\u0642\u0637\u064A",
      shortTag: "\u0628\u0646\u062F \u0646\u0642\u0637\u064A",
      accentColor: "#0284C7",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: cfg.bodyPt,
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: "right",
      spaceBeforePt: 2,
      spaceAfterPt: 4,
      lineSpacingMultiple: cfg.lineSpacing,
      indentRightPt: 16
    },
    footnote_text: {
      role: "footnote_text",
      styleId: "PS_FootnoteText",
      styleName: "PS_FootnoteText",
      labelArabic: "\u0647\u0627\u0645\u0634 \u0633\u0641\u0644\u064A",
      shortTag: "\u0647\u0627\u0645\u0634",
      accentColor: "#64748B",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(9.5, cfg.bodyPt - 3),
      colorHex: "475569",
      bold: false,
      alignment: "right",
      spaceBeforePt: 2,
      spaceAfterPt: 2,
      lineSpacingMultiple: 1.25
    },
    table_header: {
      role: "table_header",
      styleId: "PS_TableHeader",
      styleName: "PS_TableHeader",
      labelArabic: "\u0631\u0623\u0633 \u062C\u062F\u0648\u0644",
      shortTag: "\u0631\u0623\u0633 \u062C\u062F\u0648\u0644",
      accentColor: "#1E3A8A",
      fontArabic: cfg.headingFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(10.5, cfg.bodyPt - 1.5),
      colorHex: cfg.titleColor,
      bold: true,
      alignment: "center",
      spaceBeforePt: 3,
      spaceAfterPt: 3,
      lineSpacingMultiple: 1.2,
      shadingHex: cfg.tableHeaderBg
    },
    table_body: {
      role: "table_body",
      styleId: "PS_TableBody",
      styleName: "PS_TableBody",
      labelArabic: "\u062E\u0644\u064A\u0629 \u062C\u062F\u0648\u0644",
      shortTag: "\u062E\u0644\u064A\u0629 \u062C\u062F\u0648\u0644",
      accentColor: "#64748B",
      fontArabic: cfg.arabicFont,
      fontLatin: cfg.latinFont,
      sizePt: Math.max(10, cfg.bodyPt - 2),
      colorHex: cfg.bodyColor,
      bold: false,
      alignment: "right",
      spaceBeforePt: 2,
      spaceAfterPt: 2,
      lineSpacingMultiple: 1.25
    }
  };
}
var DESIGNER_STYLE_KITS = {
  editorial_book: {
    id: "editorial_book",
    nameArabic: "\u0643\u062A\u0627\u0628 \u0645\u0637\u0628\u0648\u0639 \u0648\u0645\u0631\u062C\u0639 \u062A\u0639\u0644\u064A\u0645\u064A (Word + InDesign)",
    descriptionArabic: "\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0643\u0627\u0645\u0644\u0629 \u0645\u062A\u0648\u0627\u0632\u0646\u0629 \u0644\u0644\u0643\u062A\u0628 \u0648\u0627\u0644\u0645\u0644\u0627\u0632\u0645 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0628\u062E\u0637 Amiri \u0644\u0644\u0645\u062A\u0646 \u0648Cairo \u0644\u0644\u0639\u0646\u0627\u0648\u064A\u0646\u060C \u062C\u0627\u0647\u0632\u0629 \u0644\u0644\u0637\u0628\u0627\u0639\u0629 \u0623\u0648 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0641\u064A InDesign.",
    targetApp: "both",
    pageFormat: "A4",
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: "Amiri",
      headingFont: "Cairo",
      latinFont: "Plus Jakarta Sans",
      bodyPt: 14,
      lineSpacing: 1.45,
      titleColor: "0F172A",
      unitColor: "0B4F2C",
      unitBg: "F2F8F5",
      sectionColor: "1E3A8A",
      subColor: "9A6B00",
      bodyColor: "1E293B",
      quranColor: "065F46",
      quranBg: "F0FDF4",
      poetryColor: "3B1F0E",
      questionColor: "7F1D1D",
      optionColor: "1E293B",
      answerColor: "166534",
      noteColor: "78350F",
      noteBg: "FFFBEB",
      tableHeaderBg: "EEF2FF"
    }),
    characterStyles: buildDefaultCharacterStyles("Amiri", "Plus Jakarta Sans")
  },
  azhar_exam_booklet: {
    id: "azhar_exam_booklet",
    nameArabic: "\u0628\u0648\u0643\u0644\u064A\u062A \u0627\u0645\u062A\u062D\u0627\u0646\u0627\u062A \u0648\u0645\u0630\u0643\u0631\u0627\u062A \u062F\u0631\u0627\u0633\u064A\u0629",
    descriptionArabic: "\u0641\u0635\u0644 \u0648\u0627\u0636\u062D \u0628\u064A\u0646 \u0631\u0624\u0648\u0633 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0648\u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u062A\u0639\u062F\u062F\u0629 \u0648\u0627\u0644\u0625\u062C\u0627\u0628\u0627\u062A \u0627\u0644\u0646\u0645\u0648\u0630\u062C\u064A\u0629 \u0648\u0643\u0644\u0645\u0627\u062A \u0627\u0644\u0625\u0639\u0631\u0627\u0628 \u0627\u0644\u0645\u0633\u0637\u0651\u0631\u0629 \u0645\u0639 \u062A\u0628\u0627\u064A\u0646 \u0645\u0631\u064A\u062D \u0644\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0648\u0627\u0644\u0637\u0628\u0627\u0639\u0629.",
    targetApp: "both",
    pageFormat: "A4",
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: "Cairo",
      headingFont: "Cairo",
      latinFont: "Plus Jakarta Sans",
      bodyPt: 13,
      lineSpacing: 1.4,
      titleColor: "0F172A",
      unitColor: "1E3A8A",
      unitBg: "EFF6FF",
      sectionColor: "1E40AF",
      subColor: "0F766E",
      bodyColor: "0F172A",
      quranColor: "065F46",
      quranBg: "ECFDF5",
      poetryColor: "451A03",
      questionColor: "991B1B",
      optionColor: "1E293B",
      answerColor: "15803D",
      noteColor: "92400E",
      noteBg: "FEFCE8",
      tableHeaderBg: "DBEAFE"
    }),
    characterStyles: buildDefaultCharacterStyles("Cairo", "Plus Jakarta Sans")
  },
  heritage_manuscript: {
    id: "heritage_manuscript",
    nameArabic: "\u0643\u062A\u0627\u0628 \u062A\u0631\u0627\u062B\u064A \u0648\u0623\u0632\u0647\u0631\u064A (Traditional Arabic)",
    descriptionArabic: "\u0645\u0635\u0645\u0645 \u0644\u0644\u0643\u062A\u0628 \u0627\u0644\u0634\u0631\u0639\u064A\u0629 \u0648\u0627\u0644\u062A\u0631\u0627\u062B\u064A\u0629 \u0648\u0643\u062A\u0628 \u0627\u0644\u0646\u062D\u0648 \u0648\u0627\u0644\u0628\u0644\u0627\u063A\u0629 \u0645\u0639 \u0645\u0633\u0627\u0641\u0627\u062A \u0631\u062D\u0628\u0629 \u0644\u0644\u062A\u0634\u0643\u064A\u0644 \u0648\u0627\u0644\u0631\u0633\u0645 \u0627\u0644\u0639\u062B\u0645\u0627\u0646\u064A \u0648\u0623\u0628\u064A\u0627\u062A \u0627\u0644\u0634\u0639\u0631.",
    targetApp: "both",
    pageFormat: "B5",
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: "Traditional Arabic",
      headingFont: "Traditional Arabic",
      latinFont: "Calibri",
      bodyPt: 15,
      lineSpacing: 1.35,
      titleColor: "1A365D",
      unitColor: "5C1E1E",
      unitBg: "FDF8F6",
      sectionColor: "1A365D",
      subColor: "7C5300",
      bodyColor: "1A202C",
      quranColor: "065F46",
      quranBg: "F4FAF7",
      poetryColor: "4A1D1F",
      questionColor: "6B1D1D",
      optionColor: "2D3748",
      answerColor: "166534",
      noteColor: "6B4200",
      noteBg: "FFFDF5",
      tableHeaderBg: "F1F5F9"
    }),
    characterStyles: buildDefaultCharacterStyles("Traditional Arabic", "Calibri")
  },
  indesign_clean_tagger: {
    id: "indesign_clean_tagger",
    nameArabic: "\u062A\u062C\u0647\u064A\u0632 InDesign \u0642\u064A\u0627\u0633\u064A (\u062A\u0633\u0645\u064A\u0629 \u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0628\u062F\u0648\u0646 \u0632\u0648\u0627\u0626\u062F)",
    descriptionArabic: "\u064A\u0632\u064A\u0644 \u0627\u0644\u062A\u0646\u0633\u064A\u0642\u0627\u062A \u0627\u0644\u064A\u062F\u0648\u064A\u0629 \u0627\u0644\u0645\u062A\u0639\u0627\u0631\u0636\u0629 \u0648\u064A\u0631\u0628\u0637 \u0643\u0644 \u0641\u0642\u0631\u0629 \u0648\u0643\u0644\u0645\u0629 \u0628\u0645\u0639\u0631\u0641\u0627\u062A \u0633\u062A\u0627\u064A\u0644 \u0646\u0638\u064A\u0641\u0629 \u0648\u0645\u062A\u0633\u0642\u0629 \u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F\u0647\u0627 \u0641\u0648\u0631\u0627\u064B \u0639\u0628\u0631 Style Mapping \u0641\u064A Adobe InDesign.",
    targetApp: "indesign",
    pageFormat: "B5",
    cleanDirectFormatting: true,
    paragraphStyles: buildKitParagraphStyles({
      arabicFont: "Amiri",
      headingFont: "Cairo",
      latinFont: "Plus Jakarta Sans",
      bodyPt: 12,
      lineSpacing: 1.35,
      titleColor: "111827",
      unitColor: "111827",
      unitBg: "F8FAFC",
      sectionColor: "1E3A8A",
      subColor: "334155",
      bodyColor: "111827",
      quranColor: "065F46",
      quranBg: "F8FAFC",
      poetryColor: "1F2937",
      questionColor: "7F1D1D",
      optionColor: "1F2937",
      answerColor: "166534",
      noteColor: "475569",
      noteBg: "F8FAFC",
      tableHeaderBg: "F1F5F9"
    }),
    characterStyles: buildDefaultCharacterStyles("Amiri", "Plus Jakarta Sans")
  }
};
var DEFAULT_DESIGNER_KIT_ID = "editorial_book";
function getDesignerStyleKit(kitId) {
  if (kitId && Object.prototype.hasOwnProperty.call(DESIGNER_STYLE_KITS, kitId)) {
    return DESIGNER_STYLE_KITS[kitId];
  }
  return DESIGNER_STYLE_KITS[DEFAULT_DESIGNER_KIT_ID];
}
function decodeXmlEntities(str) {
  return str.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const cp = parseInt(hex, 16);
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
  }).replace(/&#(\d+);/g, (_, dec) => {
    const cp = parseInt(dec, 10);
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
  }).replace(/&amp;/g, "&");
}
function escapeXmlAttr(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function sanitizeStyleId(raw, fallback) {
  const cleaned = String(raw || "").trim().replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 64);
  return cleaned || fallback;
}
function sanitizeHexColor(hex, fallback) {
  if (!hex) return fallback;
  const clean = hex.replace(/^#/, "").trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}
function extractParagraphPlainText(pXml) {
  let out = "";
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let m;
  while ((m = tokenRe.exec(pXml)) !== null) {
    if (m[0].startsWith("<w:tab")) out += "	";
    else if (m[0].startsWith("<w:br")) out += "\n";
    else out += decodeXmlEntities(m[1] || "");
  }
  return out;
}
function extractParagraphStyleId(pXml) {
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
  if (!pPrMatch) return null;
  const styleMatch = pPrMatch[1].match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
  return styleMatch ? decodeXmlEntities(styleMatch[1]) : null;
}
function extractMaxRunFontSizePt(pXml) {
  let maxHalfPt = 0;
  const szRe = /<w:sz(?:Cs)?\b[^>]*w:val="(\d+)"/g;
  let m;
  while ((m = szRe.exec(pXml)) !== null) {
    const val = parseInt(m[1], 10);
    if (Number.isFinite(val) && val > maxHalfPt) maxHalfPt = val;
  }
  return maxHalfPt > 0 ? maxHalfPt / 2 : null;
}
function isParagraphMostlyBold(pXml) {
  const runs = pXml.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || [];
  if (runs.length === 0) return false;
  let boldChars = 0;
  let totalChars = 0;
  for (const run of runs) {
    const text = extractParagraphPlainText(run).trim();
    if (!text) continue;
    totalChars += text.length;
    const hasBold = /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(run) || /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(run);
    if (hasBold) boldChars += text.length;
  }
  return totalChars > 0 && boldChars / totalChars >= 0.75;
}
function hasParagraphUnderline(pXml) {
  const uMatches = pXml.match(/<w:u\b[^>]*>/g) || [];
  return uMatches.some((tag) => !/w:val="none"/i.test(tag));
}
function isParagraphCentered(pXml) {
  return /<w:jc\b[^>]*w:val="center"/i.test(pXml);
}
function hasArabicChars(text) {
  return /[\u0600-\u06FF]/.test(text);
}
function hasLatinWords(text) {
  return /[A-Za-z]{2,}/.test(text);
}
function hasMathPatterns(text) {
  return /\$[^$]+\$|\\(?:frac|sqrt|sum|int)|[=±×÷≤≥≠≈∑∫√]/.test(text);
}
function countWords(text) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}
var UNIT_HEADING_RE = /^(?:الوحدة|الفصل|الباب|القسم|الدرس|المحور|المبحث|المطلب|الجزء|الامتحان|النموذج|اختبار|تقييم|مراجعة)\s+(?:الأول|الأولى|الثاني|الثانية|الثالث|الثالثة|الرابع|الرابعة|الخامس|الخامسة|السادس|السادسة|السابع|السابعة|الثامن|الثامنة|التاسع|التاسعة|العاشر|العاشرة|[٠-٩0-9]+|[:\-–])|^Chapter\s+\d+|^Unit\s+\d+|^Lesson\s+\d+/i;
var QUESTION_STEM_RE = /^(?:\[?\s*(?:السؤال|سؤال|التدريب|تمرين|نشاط|س\s*[٠-٩0-9]+)\s*(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|[٠-٩0-9]+)?\s*\]?\s*[:\-–.]|أجب\s+عمّا|أجب\s+عما|اختر\s+الإجابة|ضع\s+علامة|أكمل\s+ما\s+يأتي|أعرب\s+ما\s+تحته\s+خط|علل\s+لما|بم\s+تفسر|قارن\s+بين|استخرج\s+من\s+الفقرة|ما\s+المقصود|اذكر\s+|بين\s+نوع|صوّب\s+الخطأ|صوب\s+الخطأ|اقرأ\s+الفقرة|قال\s+الشاعر\s*:|Question\s+\d+|Q\d+[\).:])/i;
var MCQ_OPTION_RE = /^(?:[\(（\[]?\s*(?:أ|ب|ج|جـ|د|هـ|و|a|b|c|d)\s*[\)）\]\-–.]\s+|[①②③④⑤⑥⑦⑧⑨⑩]\s+)/i;
var ANSWER_KEY_RE = /^(?:الإجابة|الجواب|الحل|الإجابة\s+النموذجية|الإجابة\s+الصحيحة|نموذج\s+الإجابة|ج\s*[٠-٩0-9]*\s*[:\-–]|Answer\s*[:\-–]|Solution\s*[:\-–])/i;
var NOTE_CALLOUT_RE = /^(?:ملحوظة|ملاحظة|تنبيه|فائدة|تذكر|انتبه|هام|تلميح|قاعدة|القاعدة|إرشاد|Note\s*[:\-–]|Tip\s*[:\-–]|Warning\s*[:\-–]|Important\s*[:\-–])/i;
var BULLET_ITEM_RE = /^(?:[•●○▪▫■□◆◇★☆➤➢➣►▸\-–—*])\s+\S/;
var NUMBERED_ITEM_RE = /^(?:[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]\s+\S|(?:أولاً|أولا|ثانياً|ثانيا|ثالثاً|ثالثا|رابعاً|رابعاً|خامساً|سادساً)\s*[:\-–])/i;
var FOOTNOTE_RE = /^(?:\(\s*[٠-٩0-9]{1,3}\s*\)\s*(?:انظر|راجع|المصدر|المرجع|سورة|رواه|أخرجه|المعجم|ص\s*[٠-٩0-9])|\[\s*[٠-٩0-9]{1,3}\s*\]\s+\S)/;
var POETRY_SEPARATOR_RE = /\*{3}|…{2,}|\.{4,}|\t{1,}|\s{4,}|\/\/|\|\|/;
function classifyParagraphSemanticRole(ctx) {
  const text = ctx.text.trim();
  const existing = (ctx.existingStyleId || "").toLowerCase();
  if (ctx.inTable) {
    return {
      role: ctx.isTableHeaderRow ? "table_header" : "table_body",
      confidence: 0.96
    };
  }
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const spec = DESIGNER_STYLE_KITS.editorial_book.paragraphStyles[role];
    if (existing === spec.styleId.toLowerCase()) {
      return { role, confidence: 0.99 };
    }
  }
  if (/﴿[^﴾]{3,}﴾/.test(text) || /^قال\s+تعالى\s*:.*﴿/.test(text)) {
    return { role: "quran_verse", confidence: 0.98 };
  }
  if (ANSWER_KEY_RE.test(text)) {
    return { role: "answer_key", confidence: 0.95 };
  }
  if (NOTE_CALLOUT_RE.test(text)) {
    return { role: "note_callout", confidence: 0.94 };
  }
  if (MCQ_OPTION_RE.test(text) && text.length <= 220) {
    return { role: "mcq_option", confidence: 0.93 };
  }
  if (QUESTION_STEM_RE.test(text)) {
    return { role: "question_stem", confidence: 0.92 };
  }
  if (existing.includes("footnote") || FOOTNOTE_RE.test(text)) {
    return { role: "footnote_text", confidence: 0.9 };
  }
  if (hasArabicChars(text) && text.length >= 16 && text.length <= 130 && POETRY_SEPARATOR_RE.test(ctx.text) && !NUMBERED_ITEM_RE.test(text) && !BULLET_ITEM_RE.test(text) && !/[؟?]$/.test(text)) {
    const parts = ctx.text.trim().split(POETRY_SEPARATOR_RE).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 2 && parts[0].length >= 6 && parts[1].length >= 6) {
      return { role: "arabic_poetry", confidence: 0.89 };
    }
  }
  if (existing === "title" || existing.includes("booktitle")) {
    return { role: "book_title", confidence: 0.95 };
  }
  if (existing === "heading1" || existing === "heading 1" || existing === "1") {
    return { role: UNIT_HEADING_RE.test(text) ? "unit_heading" : "section_heading", confidence: 0.93 };
  }
  if (existing === "heading2" || existing === "heading 2" || existing === "2") {
    return { role: UNIT_HEADING_RE.test(text) ? "unit_heading" : "section_heading", confidence: 0.92 };
  }
  if (existing === "heading3" || existing === "heading 3" || existing === "heading4" || existing === "3") {
    return { role: "sub_heading", confidence: 0.9 };
  }
  if (ctx.totalNonEmptySoFar <= 2 && text.length <= 95 && !NUMBERED_ITEM_RE.test(text) && !BULLET_ITEM_RE.test(text) && (ctx.fontSizePt !== null && ctx.fontSizePt >= 18 || ctx.isCentered && ctx.isBold)) {
    return { role: "book_title", confidence: 0.88 };
  }
  if (UNIT_HEADING_RE.test(text) && text.length <= 120) {
    return { role: "unit_heading", confidence: 0.91 };
  }
  const endsLikeSentence = /[.،؛!]$/.test(text);
  if (text.length <= 90 && !NUMBERED_ITEM_RE.test(text) && !BULLET_ITEM_RE.test(text) && !endsLikeSentence) {
    if (ctx.fontSizePt !== null && ctx.fontSizePt >= 17) {
      return { role: "section_heading", confidence: 0.86 };
    }
    if (ctx.fontSizePt !== null && ctx.fontSizePt >= 15 && ctx.isBold) {
      return { role: "sub_heading", confidence: 0.84 };
    }
    if (ctx.isBold && countWords(text) <= 10 && /[:؟?]?$/.test(text)) {
      if (text.endsWith("\u061F") || text.endsWith("?")) {
        return { role: "question_stem", confidence: 0.83 };
      }
      return { role: "sub_heading", confidence: 0.8 };
    }
  }
  if (BULLET_ITEM_RE.test(text)) {
    return { role: "bullet_item", confidence: 0.9 };
  }
  if (NUMBERED_ITEM_RE.test(text)) {
    return { role: "numbered_item", confidence: 0.88 };
  }
  if (ctx.hasAutoList) {
    return { role: "numbered_item", confidence: 0.82 };
  }
  if ((text.endsWith("\u061F") || text.endsWith("?")) && text.length <= 220) {
    return { role: "question_stem", confidence: 0.8 };
  }
  return { role: "body_text", confidence: 0.85 };
}
function locateParagraphsWithTableContext(documentXml) {
  const results = [];
  const tableRanges = [];
  const tblRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g;
  let tblMatch;
  while ((tblMatch = tblRe.exec(documentXml)) !== null) {
    const start = tblMatch.index;
    const end = start + tblMatch[0].length;
    const firstRowMatch = tblMatch[0].match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/);
    const headerRowEnd = firstRowMatch ? start + (firstRowMatch.index ?? 0) + firstRowMatch[0].length : start;
    tableRanges.push({ start, end, headerRowEnd });
  }
  const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
  let pMatch;
  let idx = 0;
  while ((pMatch = pRe.exec(documentXml)) !== null) {
    const start = pMatch.index;
    const end = start + pMatch[0].length;
    let inTable = false;
    let isTableHeaderRow = false;
    for (const tr of tableRanges) {
      if (start >= tr.start && end <= tr.end) {
        inTable = true;
        isTableHeaderRow = end <= tr.headerRowEnd;
        break;
      }
    }
    results.push({
      index: idx++,
      start,
      end,
      xml: pMatch[0],
      inTable,
      isTableHeaderRow
    });
  }
  return results;
}
async function analyzeDocxForStyling(docxBuffer) {
  const zip = await JSZip.loadAsync(docxBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u062A\u0639\u0630\u0631 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 word/document.xml.");
  }
  const documentXml = await docFile.async("string");
  const located = locateParagraphsWithTableContext(documentXml);
  const roleCounts = createEmptyRoleCounts();
  const existingStyleIdSet = /* @__PURE__ */ new Set();
  const headingOutline = [];
  const blocks = [];
  let nonEmptyParagraphs = 0;
  let totalWords = 0;
  let underlineRunsCount = 0;
  let quranParagraphsCount = 0;
  let poetryParagraphsCount = 0;
  let questionParagraphsCount = 0;
  let tableParagraphsCount = 0;
  let arabicBlocks = 0;
  let latinBlocks = 0;
  for (const item of located) {
    const text = extractParagraphPlainText(item.xml);
    const trimmed = text.trim();
    const existingStyleId = extractParagraphStyleId(item.xml);
    if (existingStyleId) existingStyleIdSet.add(existingStyleId);
    if (!trimmed) continue;
    nonEmptyParagraphs++;
    const words = countWords(trimmed);
    totalWords += words;
    const fontSizePt = extractMaxRunFontSizePt(item.xml);
    const isBold = isParagraphMostlyBold(item.xml);
    const isCentered = isParagraphCentered(item.xml);
    const hasAutoList = /<w:numPr\b/.test(item.xml);
    const hasUnderline = hasParagraphUnderline(item.xml);
    const hasQuran = /﴿[^﴾]+﴾/.test(trimmed);
    const hasLatin = hasLatinWords(trimmed);
    const hasMath = hasMathPatterns(trimmed);
    const isRtl = hasArabicChars(trimmed);
    if (isRtl) arabicBlocks++;
    if (hasLatin) latinBlocks++;
    const { role, confidence } = classifyParagraphSemanticRole({
      index: item.index,
      totalNonEmptySoFar: nonEmptyParagraphs,
      text,
      existingStyleId,
      inTable: item.inTable,
      isTableHeaderRow: item.isTableHeaderRow,
      fontSizePt,
      isBold,
      isCentered,
      hasAutoList
    });
    roleCounts[role]++;
    if (hasUnderline) {
      const uMatches = (item.xml.match(/<w:u\b[^>]*>/g) || []).filter(
        (tag) => !/w:val="none"/i.test(tag)
      );
      underlineRunsCount += uMatches.length;
    }
    if (role === "quran_verse" || hasQuran) quranParagraphsCount++;
    if (role === "arabic_poetry") poetryParagraphsCount++;
    if (role === "question_stem") questionParagraphsCount++;
    if (item.inTable) tableParagraphsCount++;
    if (role === "book_title" || role === "unit_heading" || role === "section_heading" || role === "sub_heading") {
      headingOutline.push({
        index: item.index,
        role,
        text: trimmed.slice(0, 110)
      });
    }
    blocks.push({
      index: item.index,
      text: trimmed,
      detectedRole: role,
      confidence,
      existingStyleId,
      inTable: item.inTable,
      isTableHeaderRow: item.isTableHeaderRow,
      hasUnderline,
      hasQuran,
      hasPoetry: role === "arabic_poetry",
      hasLatin,
      hasMath,
      hasAutoList,
      wordCount: words,
      isRtl
    });
  }
  const bilingualRatioPercent = nonEmptyParagraphs > 0 ? Math.round(Math.min(arabicBlocks, latinBlocks) / nonEmptyParagraphs * 100) : 0;
  return {
    totalParagraphs: located.length,
    nonEmptyParagraphs,
    totalWords,
    existingNamedStyleCount: existingStyleIdSet.size,
    existingStyleIds: Array.from(existingStyleIdSet),
    roleCounts,
    underlineRunsCount,
    quranParagraphsCount,
    poetryParagraphsCount,
    questionParagraphsCount,
    tableParagraphsCount,
    bilingualRatioPercent,
    headingOutline,
    blocks
  };
}
var TEMPLATE_NAME_HINTS = [
  { role: "book_title", patterns: [/^title$/i, /book.?title/i, /عنوان\s*الكتاب/i, /غلاف/i] },
  { role: "unit_heading", patterns: [/unit|chapter|part|lesson/i, /وحد|فصل|باب|درس/i, /^heading\s*1$/i] },
  { role: "section_heading", patterns: [/^heading\s*2$/i, /section|head.?1|main.?head/i, /عنوان\s*رئيسي/i] },
  { role: "sub_heading", patterns: [/^heading\s*[34]$/i, /sub.?head/i, /عنوان\s*فرعي/i, /جانبي/i] },
  { role: "body_text", patterns: [/^body/i, /^normal$/i, /متن|نص\s*عادي|فقرة/i] },
  { role: "quran_verse", patterns: [/quran|ayah|verse/i, /قرآن|آية|ايه|آيات/i] },
  { role: "arabic_poetry", patterns: [/poetry|poem|bayt/i, /شعر|بيت|أبيات/i] },
  { role: "question_stem", patterns: [/question|exam|stem/i, /سؤال|أسئلة|تدريب/i] },
  { role: "mcq_option", patterns: [/mcq|option|choice/i, /اختيار|خيار/i] },
  { role: "answer_key", patterns: [/answer|solution|key/i, /إجابة|اجابة|حل/i] },
  { role: "note_callout", patterns: [/note|callout|tip|box/i, /ملحوظ|ملاحظ|تنبيه|فائدة/i] },
  { role: "numbered_item", patterns: [/list.?number|numbered/i, /مرقم|تعداد\s*رقمي/i] },
  { role: "bullet_item", patterns: [/list.?bullet|bullet/i, /نقطي|تعداد\s*نقطي/i] },
  { role: "footnote_text", patterns: [/footnote|endnote/i, /هامش|حاشية/i] },
  { role: "table_header", patterns: [/table.?head/i, /رأس\s*جدول/i] },
  { role: "table_body", patterns: [/table.?body|table.?cell/i, /خلية\s*جدول|جدول/i] }
];
async function inspectTemplateDocxStyles(templateBuffer) {
  const zip = await JSZip.loadAsync(templateBuffer);
  const stylesFile = zip.file("word/styles.xml");
  if (!stylesFile) {
    throw new Error("\u0627\u0644\u0642\u0627\u0644\u0628 \u0627\u0644\u0645\u0631\u0641\u0648\u0639 \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 \u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A word/styles.xml.");
  }
  const stylesXml = await stylesFile.async("string");
  const paragraphStyles = [];
  const characterStyles = [];
  const styleRe = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  let m;
  while ((m = styleRe.exec(stylesXml)) !== null) {
    const attrs = m[1] || "";
    const inner = m[2] || "";
    const typeMatch = attrs.match(/w:type="([^"]+)"/);
    const idMatch = attrs.match(/w:styleId="([^"]+)"/);
    if (!idMatch) continue;
    const rawType = (typeMatch?.[1] || "other").toLowerCase();
    const type = rawType === "paragraph" || rawType === "character" || rawType === "table" || rawType === "numbering" ? rawType : "other";
    const nameMatch = inner.match(/<w:name\b[^>]*w:val="([^"]+)"/);
    const basedOnMatch = inner.match(/<w:basedOn\b[^>]*w:val="([^"]+)"/);
    const fontAsciiMatch = inner.match(/<w:rFonts\b[^>]*w:ascii="([^"]+)"/);
    const fontCsMatch = inner.match(/<w:rFonts\b[^>]*w:cs="([^"]+)"/);
    const szMatch = inner.match(/<w:szCs\b[^>]*w:val="(\d+)"/) || inner.match(/<w:sz\b[^>]*w:val="(\d+)"/);
    const colorMatch = inner.match(/<w:color\b[^>]*w:val="([0-9a-fA-F]{6})"/);
    const bold = /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(inner);
    const isCustom = /w:customStyle="1"/i.test(attrs);
    const entry = {
      styleId: decodeXmlEntities(idMatch[1]),
      name: decodeXmlEntities(nameMatch?.[1] || idMatch[1]),
      type,
      basedOn: basedOnMatch ? decodeXmlEntities(basedOnMatch[1]) : void 0,
      fontAscii: fontAsciiMatch ? decodeXmlEntities(fontAsciiMatch[1]) : void 0,
      fontCs: fontCsMatch ? decodeXmlEntities(fontCsMatch[1]) : void 0,
      sizePt: szMatch ? parseInt(szMatch[1], 10) / 2 : void 0,
      colorHex: colorMatch ? colorMatch[1].toUpperCase() : void 0,
      bold,
      isCustom,
      rawXml: m[0]
    };
    if (type === "paragraph") paragraphStyles.push(entry);
    else if (type === "character") characterStyles.push(entry);
  }
  const suggestedRoleMap = {};
  for (const hint of TEMPLATE_NAME_HINTS) {
    const match = paragraphStyles.find(
      (st) => hint.patterns.some((p) => p.test(st.name) || p.test(st.styleId))
    );
    if (match) {
      suggestedRoleMap[hint.role] = match.styleId;
    }
  }
  const suggestedCharRoleMap = {};
  for (const st of characterStyles) {
    const combined = `${st.styleId} ${st.name}`;
    if (!suggestedCharRoleMap.grammar_underline && /underline|grammar|إعراب|تسطير/i.test(combined)) {
      suggestedCharRoleMap.grammar_underline = st.styleId;
    } else if (!suggestedCharRoleMap.emphasis_bold && /strong|bold|emphasis|عريض/i.test(combined)) {
      suggestedCharRoleMap.emphasis_bold = st.styleId;
    } else if (!suggestedCharRoleMap.english_inline && /latin|english|إنجليزي/i.test(combined)) {
      suggestedCharRoleMap.english_inline = st.styleId;
    } else if (!suggestedCharRoleMap.key_term && /term|keyword|مصطلح/i.test(combined)) {
      suggestedCharRoleMap.key_term = st.styleId;
    }
  }
  return {
    totalStyles: paragraphStyles.length + characterStyles.length,
    paragraphStyles,
    characterStyles,
    suggestedRoleMap,
    suggestedCharRoleMap
  };
}
function ptToTwips(pt) {
  return Math.max(0, Math.round(pt * 20));
}
function ptToHalfPt(pt) {
  return Math.max(12, Math.round(pt * 2));
}
function buildParagraphStyleXml(spec) {
  const styleId = escapeXmlAttr(sanitizeStyleId(spec.styleId, `PS_${spec.role}`));
  const styleName = escapeXmlAttr(spec.styleName || spec.styleId);
  const color = sanitizeHexColor(spec.colorHex, "1E293B");
  const lineTwips = Math.round(Math.max(1, Math.min(3, spec.lineSpacingMultiple || 1.4)) * 240);
  const beforeTwips = ptToTwips(spec.spaceBeforePt || 0);
  const afterTwips = ptToTwips(spec.spaceAfterPt || 0);
  const halfPt = ptToHalfPt(spec.sizePt || 14);
  const latinHalfPt = Math.max(16, Math.round(halfPt * 0.92));
  const fontAr = escapeXmlAttr(spec.fontArabic || "Amiri");
  const fontEn = escapeXmlAttr(spec.fontLatin || "Plus Jakarta Sans");
  const pPrParts = [
    "<w:bidi/>",
    `<w:jc w:val="${spec.alignment || "right"}"/>`,
    `<w:spacing w:before="${beforeTwips}" w:after="${afterTwips}" w:line="${lineTwips}" w:lineRule="auto"/>`
  ];
  if (spec.keepNext) {
    pPrParts.push("<w:keepNext/>");
  }
  if (typeof spec.outlineLevel === "number" && spec.outlineLevel >= 0 && spec.outlineLevel <= 8) {
    pPrParts.push(`<w:outlineLvl w:val="${spec.outlineLevel}"/>`);
  }
  if (spec.indentRightPt && spec.indentRightPt > 0) {
    pPrParts.push(`<w:ind w:start="${ptToTwips(spec.indentRightPt)}"/>`);
  }
  if (spec.shadingHex) {
    pPrParts.push(
      `<w:shd w:val="clear" w:color="auto" w:fill="${sanitizeHexColor(spec.shadingHex, "F8FAFC")}"/>`
    );
  }
  if (spec.borderBottomHex) {
    pPrParts.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${sanitizeHexColor(
        spec.borderBottomHex,
        "1E3A8A"
      )}"/></w:pBdr>`
    );
  }
  const rPrParts = [
    `<w:rFonts w:ascii="${fontEn}" w:hAnsi="${fontEn}" w:cs="${fontAr}"/>`,
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${latinHalfPt}"/>`,
    `<w:szCs w:val="${halfPt}"/>`,
    "<w:rtl/>"
  ];
  if (spec.bold) {
    rPrParts.push("<w:b/>", "<w:bCs/>");
  }
  if (spec.italic) {
    rPrParts.push("<w:i/>", "<w:iCs/>");
  }
  return [
    `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${styleId}">`,
    `<w:name w:val="${styleName}"/>`,
    '<w:basedOn w:val="Normal"/>',
    "<w:qFormat/>",
    `<w:pPr>${pPrParts.join("")}</w:pPr>`,
    `<w:rPr>${rPrParts.join("")}</w:rPr>`,
    "</w:style>"
  ].join("");
}
function buildCharacterStyleXml(spec) {
  const styleId = escapeXmlAttr(sanitizeStyleId(spec.styleId, `CS_${spec.role}`));
  const styleName = escapeXmlAttr(spec.styleName || spec.styleId);
  const fontAr = escapeXmlAttr(spec.fontArabic || "Amiri");
  const fontEn = escapeXmlAttr(spec.fontLatin || "Plus Jakarta Sans");
  const rPrParts = [
    `<w:rFonts w:ascii="${fontEn}" w:hAnsi="${fontEn}" w:cs="${fontAr}"/>`
  ];
  if (spec.colorHex) {
    rPrParts.push(`<w:color w:val="${sanitizeHexColor(spec.colorHex, "0F172A")}"/>`);
  }
  if (spec.bold) {
    rPrParts.push("<w:b/>", "<w:bCs/>");
  }
  if (spec.underline) {
    rPrParts.push('<w:u w:val="single"/>');
  }
  return [
    `<w:style w:type="character" w:customStyle="1" w:styleId="${styleId}">`,
    `<w:name w:val="${styleName}"/>`,
    '<w:basedOn w:val="DefaultParagraphFont"/>',
    "<w:qFormat/>",
    `<w:rPr>${rPrParts.join("")}</w:rPr>`,
    "</w:style>"
  ].join("");
}
function mergeStylesIntoStylesXml(existingStylesXml, styleXmlEntries) {
  let baseXml = existingStylesXml && existingStylesXml.includes("</w:styles>") ? existingStylesXml : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>
</w:styles>`;
  for (const entry of styleXmlEntries) {
    const escapedId = entry.styleId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existingRe = new RegExp(
      `<w:style\\b[^>]*w:styleId="${escapedId}"[^>]*>[\\s\\S]*?<\\/w:style>`,
      "g"
    );
    if (existingRe.test(baseXml)) {
      baseXml = baseXml.replace(existingRe, entry.xml);
    } else {
      baseXml = baseXml.replace("</w:styles>", `${entry.xml}
</w:styles>`);
    }
  }
  return baseXml;
}
function applyParagraphStyleToXml(pXml, styleId, options) {
  let updated = pXml;
  let charRunsTagged = 0;
  let underlineRunsPreserved = 0;
  let directOverridesCleaned = 0;
  const escapedStyleId = escapeXmlAttr(styleId);
  const pStyleTag = `<w:pStyle w:val="${escapedStyleId}"/>`;
  if (/^<w:p\b[^>]*\/>$/.test(updated.trim())) {
    return { xml: updated, charRunsTagged: 0, underlineRunsPreserved: 0, directOverridesCleaned: 0 };
  }
  const selfClosingPPrRe = /^(<w:p\b[^>]*>)(\s*)<w:pPr\b([^>]*?)\s*\/>/;
  const openClosePPrRe = /^(<w:p\b[^>]*>)(\s*)<w:pPr\b([^>]*?)>([\s\S]*?)<\/w:pPr>/;
  if (selfClosingPPrRe.test(updated)) {
    const bidiTag = options.ensureRtl ? "<w:bidi/>" : "";
    updated = updated.replace(
      selfClosingPPrRe,
      (_m, pOpen, ws, attrs) => `${pOpen}${ws}<w:pPr${attrs}>${pStyleTag}${bidiTag}</w:pPr>`
    );
  } else if (openClosePPrRe.test(updated)) {
    updated = updated.replace(openClosePPrRe, (_m, pOpen, ws, attrs, inner) => {
      let nextInner = inner.replace(/<w:pStyle\b[^>]*\/>|<w:pStyle\b[^>]*>[\s\S]*?<\/w:pStyle>/g, "");
      nextInner = pStyleTag + nextInner;
      if (options.ensureRtl && !/<w:bidi\b/.test(nextInner)) {
        nextInner += "<w:bidi/>";
      }
      if (options.cleanDirectFormatting) {
        const beforeClean = nextInner;
        nextInner = nextInner.replace(/<w:spacing\b[^>]*\/>|<w:spacing\b[^>]*>[\s\S]*?<\/w:spacing>/g, "").replace(/<w:jc\b[^>]*\/>|<w:jc\b[^>]*>[\s\S]*?<\/w:jc>/g, "").replace(/<w:shd\b[^>]*\/>|<w:shd\b[^>]*>[\s\S]*?<\/w:shd>/g, "");
        if (nextInner !== beforeClean) directOverridesCleaned++;
      }
      return `${pOpen}${ws}<w:pPr${attrs}>${nextInner}</w:pPr>`;
    });
  } else {
    const bidiTag = options.ensureRtl ? "<w:bidi/>" : "";
    updated = updated.replace(/^(<w:p\b[^>]*>)/, `$1<w:pPr>${pStyleTag}${bidiTag}</w:pPr>`);
  }
  updated = updated.replace(/<w:r\b([^>]*)>([\s\S]*?)<\/w:r>/g, (fullRun, rAttrs, rInner) => {
    const runText = extractParagraphPlainText(fullRun);
    if (!runText.trim()) return fullRun;
    const hasUnderline = /<w:u\b[^>]*>/.test(rInner) && !/<w:u\b[^>]*w:val="none"/i.test(rInner);
    const hasBold = /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rInner) || /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rInner);
    const isPureLatin = !hasArabicChars(runText) && hasLatinWords(runText);
    const isMathRun = hasMathPatterns(runText);
    let chosenCharStyleId = null;
    if (hasUnderline) {
      underlineRunsPreserved++;
      chosenCharStyleId = options.charStyleMap.grammar_underline;
    } else if (isMathRun) {
      chosenCharStyleId = options.charStyleMap.math_inline;
    } else if (isPureLatin && runText.trim().length >= 2) {
      chosenCharStyleId = options.charStyleMap.english_inline;
    } else if (hasBold && !options.cleanDirectFormatting) {
      chosenCharStyleId = options.charStyleMap.emphasis_bold;
    }
    let nextRInner = rInner;
    if (/^\s*<w:rPr\b[^>]*\/>/.test(nextRInner)) {
      nextRInner = nextRInner.replace(/^(\s*)<w:rPr\b([^>]*?)\s*\/>/, "$1<w:rPr$2></w:rPr>");
    }
    if (options.cleanDirectFormatting && /<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/.test(nextRInner)) {
      const beforeRun = nextRInner;
      nextRInner = nextRInner.replace(/<w:rPr\b([^>]*)>([\s\S]*?)<\/w:rPr>/, (_rm, ra, rPrBody) => {
        const cleaned = rPrBody.replace(/<w:rFonts\b[^>]*\/>|<w:rFonts\b[^>]*>[\s\S]*?<\/w:rFonts>/g, "").replace(/<w:sz\b[^>]*\/>|<w:sz\b[^>]*>[\s\S]*?<\/w:sz>/g, "").replace(/<w:szCs\b[^>]*\/>|<w:szCs\b[^>]*>[\s\S]*?<\/w:szCs>/g, "").replace(/<w:color\b[^>]*\/>|<w:color\b[^>]*>[\s\S]*?<\/w:color>/g, "");
        return cleaned.trim() ? `<w:rPr${ra}>${cleaned}</w:rPr>` : "";
      });
      if (nextRInner !== beforeRun) directOverridesCleaned++;
    }
    if (chosenCharStyleId) {
      const rStyleTag = `<w:rStyle w:val="${escapeXmlAttr(chosenCharStyleId)}"/>`;
      charRunsTagged++;
      if (/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/.test(nextRInner)) {
        nextRInner = nextRInner.replace(/<w:rPr\b([^>]*)>([\s\S]*?)<\/w:rPr>/, (_rm, ra, rPrBody) => {
          const withoutOld = rPrBody.replace(
            /<w:rStyle\b[^>]*\/>|<w:rStyle\b[^>]*>[\s\S]*?<\/w:rStyle>/g,
            ""
          );
          return `<w:rPr${ra}>${rStyleTag}${withoutOld}</w:rPr>`;
        });
      } else {
        nextRInner = `<w:rPr>${rStyleTag}</w:rPr>${nextRInner}`;
      }
    } else {
      nextRInner = nextRInner.replace(/<w:rPr\b[^>]*>\s*<\/w:rPr>/g, "");
    }
    return `<w:r${rAttrs}>${nextRInner}</w:r>`;
  });
  return { xml: updated, charRunsTagged, underlineRunsPreserved, directOverridesCleaned };
}
function applyPageFormatToSectPr(documentXml, pageFormat) {
  const dims = pageFormat === "B5" ? { w: 9979, h: 14175, margin: 1134 } : { w: 11906, h: 16838, margin: 1440 };
  const pgSzTag = `<w:pgSz w:w="${dims.w}" w:h="${dims.h}"/>`;
  const pgMarTag = `<w:pgMar w:top="${dims.margin}" w:right="${dims.margin}" w:bottom="${dims.margin}" w:left="${dims.margin}" w:header="708" w:footer="708" w:gutter="0"/>`;
  if (/<w:pgSz\b[^>]*\/>|<w:pgSz\b[^>]*>[\s\S]*?<\/w:pgSz>/.test(documentXml)) {
    return documentXml.replace(
      /<w:pgSz\b[^>]*\/>|<w:pgSz\b[^>]*>[\s\S]*?<\/w:pgSz>/,
      pgSzTag
    );
  }
  if (/<w:sectPr\b[^>]*\/>/.test(documentXml)) {
    return documentXml.replace(
      /<w:sectPr\b([^>]*?)\s*\/>/,
      `<w:sectPr$1>${pgSzTag}${pgMarTag}</w:sectPr>`
    );
  }
  if (/<w:sectPr\b[^>]*>/.test(documentXml)) {
    return documentXml.replace(
      /<w:sectPr\b([^>]*)>/,
      `<w:sectPr$1>${pgSzTag}${pgMarTag}`
    );
  }
  return documentXml;
}
function generateInDesignMappingGuideText(manifest) {
  const lines = [
    "====================================================================",
    "\u062F\u0644\u064A\u0644 \u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0644\u0640 Adobe InDesign \u0648 Microsoft Word",
    "Adobe InDesign & Microsoft Word Semantic Style Mapping Guide",
    "====================================================================",
    `\u0627\u0644\u0642\u0627\u0644\u0628 \u0627\u0644\u0645\u0637\u0628\u0642: ${manifest.kitNameArabic} (${manifest.kitId})`,
    `\u0627\u0644\u0628\u064A\u0626\u0629 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641\u0629: ${manifest.targetApp === "both" ? "Word + Adobe InDesign" : manifest.targetApp}`,
    `\u0645\u0642\u0627\u0633 \u0627\u0644\u0635\u0641\u062D\u0629: ${manifest.pageFormat}`,
    `\u062A\u0646\u0638\u064A\u0641 \u0627\u0644\u062A\u0646\u0633\u064A\u0642 \u0627\u0644\u064A\u062F\u0648\u064A \u0627\u0644\u0645\u062A\u0639\u0627\u0631\u0636: ${manifest.cleanDirectFormatting ? "\u0645\u0641\u0639\u0644 (\u062C\u0627\u0647\u0632 \u0644\u0640 InDesign)" : "\u0645\u0639\u0637\u0644"}`,
    `\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0645\u0648\u0633\u0648\u0645\u0629: ${manifest.totalTaggedParagraphs}`,
    `\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0643\u0644\u0645\u0627\u062A \u0627\u0644\u0645\u0648\u0633\u0648\u0645\u0629 (Character Styles): ${manifest.totalTaggedCharacterRuns}`,
    "",
    "\u062E\u0637\u0648\u0627\u062A \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0641\u064A Adobe InDesign:",
    "1. \u0627\u0641\u062A\u062D \u0645\u0633\u062A\u0646\u062F \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0641\u064A InDesign \u0648\u0627\u062E\u062A\u0631 File -> Place (Ctrl+D / Cmd+D).",
    '2. \u0641\u0639\u0651\u0644 \u062E\u064A\u0627\u0631 "Show Import Options" \u0642\u0628\u0644 \u0627\u0644\u0636\u063A\u0637 \u0639\u0644\u0649 Open.',
    '3. \u0627\u062E\u062A\u0631 "Preserve Styles and Formatting from Text and Tables".',
    '4. \u0641\u0639\u0651\u0644 "Customize Style Import" -> \u062B\u0645 \u0627\u0636\u063A\u0637 "Style Mapping".',
    "5. \u0627\u0631\u0628\u0637 \u0643\u0644 \u0627\u0633\u0645 \u0633\u062A\u0627\u064A\u0644 \u0645\u0646 \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u062A\u0627\u0644\u064A\u0629 \u0628\u0633\u062A\u0627\u064A\u0644 \u0627\u0644\u0642\u0627\u0644\u0628 \u0627\u0644\u0645\u0642\u0627\u0628\u0644 \u0644\u062F\u064A\u0643 \u0641\u064A InDesign:",
    "",
    "--- Paragraph Styles (\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u0641\u0642\u0631\u0627\u062A) ---"
  ];
  const pEntries = manifest.entries.filter((e) => e.kind === "paragraph");
  for (const e of pEntries) {
    lines.push(
      `\u2022 ${e.wordStyleName.padEnd(22, " ")} | ${e.labelArabic} | \u0627\u0644\u0639\u062F\u062F: ${e.countInDocument} | \u0627\u0644\u062E\u0637: ${e.fontArabic} (${e.sizePt || 14}pt)`
    );
  }
  lines.push("", "--- Character Styles (\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u0623\u062D\u0631\u0641 \u062F\u0627\u062E\u0644 \u0627\u0644\u0633\u0637\u0631) ---");
  const cEntries = manifest.entries.filter((e) => e.kind === "character");
  for (const e of cEntries) {
    lines.push(
      `\u2022 ${e.wordStyleName.padEnd(22, " ")} | ${e.labelArabic} | \u0627\u0644\u062E\u0637: ${e.fontArabic}`
    );
  }
  lines.push(
    "",
    "\u0645\u0644\u0627\u062D\u0638\u0629 \u0645\u0647\u0645\u0629 \u0644\u0644\u0645\u0635\u0645\u0645\u064A\u0646:",
    "- \u0643\u0644\u0645\u0627\u062A \u0627\u0644\u0625\u0639\u0631\u0627\u0628 \u0627\u0644\u0645\u0633\u0637\u0651\u0631\u0629 \u0645\u0631\u0628\u0648\u0637\u0629 \u0628\u0633\u062A\u0627\u064A\u0644 \u0627\u0644\u0623\u062D\u0631\u0641 CS_GrammarUnderline \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0639\u0644\u0649 \u0627\u0644\u062A\u0633\u0637\u064A\u0631 \u0627\u0644\u0623\u0635\u0644\u064A.",
    "- \u0627\u0644\u0622\u064A\u0627\u062A \u0627\u0644\u0642\u0631\u0622\u0646\u064A\u0629 \u0645\u062D\u0641\u0648\u0638\u0629 \u0628\u0627\u0644\u0631\u0633\u0645 \u0627\u0644\u0639\u062B\u0645\u0627\u0646\u064A \u062F\u0627\u062E\u0644 \uFD3F...\uFD3E \u062A\u062D\u062A \u0633\u062A\u0627\u064A\u0644 PS_QuranVerse.",
    "===================================================================="
  );
  return lines.join("\n");
}
async function applyDesignerStylesToDocx(docxBuffer, options = {}) {
  const baseKit = options.customKit || getDesignerStyleKit(options.kitId);
  const targetApp = options.targetApp || baseKit.targetApp;
  const pageFormat = options.pageFormat || baseKit.pageFormat;
  const cleanDirectFormatting = typeof options.cleanDirectFormatting === "boolean" ? options.cleanDirectFormatting : baseKit.cleanDirectFormatting;
  const resolvedParagraphStyles = {
    ...baseKit.paragraphStyles
  };
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const ov = options.roleOverrides?.[role];
    const base = baseKit.paragraphStyles[role];
    resolvedParagraphStyles[role] = ov ? {
      ...base,
      styleId: ov.styleId ? sanitizeStyleId(ov.styleId, base.styleId) : base.styleId,
      styleName: ov.styleName?.trim() || base.styleName,
      fontArabic: ov.fontArabic?.trim() || base.fontArabic,
      fontLatin: ov.fontLatin?.trim() || base.fontLatin,
      sizePt: typeof ov.sizePt === "number" && ov.sizePt >= 8 && ov.sizePt <= 48 ? ov.sizePt : base.sizePt,
      colorHex: ov.colorHex ? sanitizeHexColor(ov.colorHex, base.colorHex) : base.colorHex,
      bold: typeof ov.bold === "boolean" ? ov.bold : base.bold,
      italic: typeof ov.italic === "boolean" ? ov.italic : base.italic,
      alignment: ov.alignment || base.alignment,
      spaceBeforePt: typeof ov.spaceBeforePt === "number" ? Math.max(0, Math.min(72, ov.spaceBeforePt)) : base.spaceBeforePt,
      spaceAfterPt: typeof ov.spaceAfterPt === "number" ? Math.max(0, Math.min(72, ov.spaceAfterPt)) : base.spaceAfterPt,
      lineSpacingMultiple: typeof ov.lineSpacingMultiple === "number" ? Math.max(1, Math.min(3, ov.lineSpacingMultiple)) : base.lineSpacingMultiple,
      shadingHex: ov.shadingHex !== void 0 ? ov.shadingHex : base.shadingHex
    } : { ...base };
  }
  let templateInspection = null;
  const templateStyleById = /* @__PURE__ */ new Map();
  if (options.templateBuffer && options.templateBuffer.length > 0) {
    templateInspection = await inspectTemplateDocxStyles(options.templateBuffer);
    for (const s of [...templateInspection.paragraphStyles, ...templateInspection.characterStyles]) {
      templateStyleById.set(s.styleId, s);
    }
  }
  const roleToTargetStyleId = {};
  const roleToTargetStyleName = {};
  const styleXmlToInject = [];
  const injectedIdSet = /* @__PURE__ */ new Set();
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const mappedTemplateId = options.templateRoleMap?.[role];
    const templateEntry = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : void 0;
    if (templateEntry) {
      roleToTargetStyleId[role] = templateEntry.styleId;
      roleToTargetStyleName[role] = templateEntry.name;
      if (!injectedIdSet.has(templateEntry.styleId)) {
        styleXmlToInject.push({ styleId: templateEntry.styleId, xml: templateEntry.rawXml });
        injectedIdSet.add(templateEntry.styleId);
      }
    } else {
      const spec = resolvedParagraphStyles[role];
      roleToTargetStyleId[role] = spec.styleId;
      roleToTargetStyleName[role] = spec.styleName;
      if (!injectedIdSet.has(spec.styleId)) {
        styleXmlToInject.push({ styleId: spec.styleId, xml: buildParagraphStyleXml(spec) });
        injectedIdSet.add(spec.styleId);
      }
    }
  }
  const charRoleToTargetStyleId = {};
  const charRoleToTargetStyleName = {};
  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const mappedTemplateId = options.templateCharRoleMap?.[role];
    const templateEntry = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : void 0;
    const spec = baseKit.characterStyles[role];
    if (templateEntry) {
      charRoleToTargetStyleId[role] = templateEntry.styleId;
      charRoleToTargetStyleName[role] = templateEntry.name;
      if (!injectedIdSet.has(templateEntry.styleId)) {
        styleXmlToInject.push({ styleId: templateEntry.styleId, xml: templateEntry.rawXml });
        injectedIdSet.add(templateEntry.styleId);
      }
    } else {
      charRoleToTargetStyleId[role] = spec.styleId;
      charRoleToTargetStyleName[role] = spec.styleName;
      if (!injectedIdSet.has(spec.styleId)) {
        styleXmlToInject.push({ styleId: spec.styleId, xml: buildCharacterStyleXml(spec) });
        injectedIdSet.add(spec.styleId);
      }
    }
  }
  const zip = await JSZip.loadAsync(docxBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u062A\u0639\u0630\u0631 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 word/document.xml.");
  }
  const documentXml = await docFile.async("string");
  const located = locateParagraphsWithTableContext(documentXml);
  const roleCounts = createEmptyRoleCounts();
  let styledParagraphs = 0;
  let totalCharRunsTagged = 0;
  let totalUnderlinePreserved = 0;
  let totalDirectCleaned = 0;
  let nonEmptyCounter = 0;
  let rebuiltXml = "";
  let cursor = 0;
  for (const item of located) {
    rebuiltXml += documentXml.slice(cursor, item.start);
    cursor = item.end;
    const text = extractParagraphPlainText(item.xml);
    const trimmed = text.trim();
    if (!trimmed) {
      rebuiltXml += item.xml;
      continue;
    }
    nonEmptyCounter++;
    const manualRole = options.paragraphRoleOverrides?.[item.index];
    const role = manualRole && ALL_PARAGRAPH_STYLE_ROLES.includes(manualRole) ? manualRole : classifyParagraphSemanticRole({
      index: item.index,
      totalNonEmptySoFar: nonEmptyCounter,
      text,
      existingStyleId: extractParagraphStyleId(item.xml),
      inTable: item.inTable,
      isTableHeaderRow: item.isTableHeaderRow,
      fontSizePt: extractMaxRunFontSizePt(item.xml),
      isBold: isParagraphMostlyBold(item.xml),
      isCentered: isParagraphCentered(item.xml),
      hasAutoList: /<w:numPr\b/.test(item.xml)
    }).role;
    roleCounts[role]++;
    styledParagraphs++;
    const targetStyleId = roleToTargetStyleId[role];
    const applied = applyParagraphStyleToXml(item.xml, targetStyleId, {
      ensureRtl: hasArabicChars(trimmed),
      cleanDirectFormatting,
      charStyleMap: charRoleToTargetStyleId
    });
    totalCharRunsTagged += applied.charRunsTagged;
    totalUnderlinePreserved += applied.underlineRunsPreserved;
    totalDirectCleaned += applied.directOverridesCleaned;
    rebuiltXml += applied.xml;
  }
  rebuiltXml += documentXml.slice(cursor);
  rebuiltXml = applyPageFormatToSectPr(rebuiltXml, pageFormat);
  const existingStylesFile = zip.file("word/styles.xml");
  const existingStylesXml = existingStylesFile ? await existingStylesFile.async("string") : null;
  const mergedStylesXml = mergeStylesIntoStylesXml(existingStylesXml, styleXmlToInject);
  zip.file("word/document.xml", rebuiltXml);
  zip.file("word/styles.xml", mergedStylesXml);
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    const relsXml = await relsFile.async("string");
    if (!relsXml.includes("styles.xml")) {
      const nextRels = relsXml.replace(
        "</Relationships>",
        `<Relationship Id="rIdStylesInjected" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
      );
      zip.file("word/_rels/document.xml.rels", nextRels);
    }
  }
  const ctFile = zip.file("[Content_Types].xml");
  if (ctFile) {
    const ctXml = await ctFile.async("string");
    if (!ctXml.includes("/word/styles.xml")) {
      const nextCt = ctXml.replace(
        "</Types>",
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
      );
      zip.file("[Content_Types].xml", nextCt);
    }
  }
  const outBuffer = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  const manifestEntries = [];
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    if (roleCounts[role] === 0) continue;
    const spec = resolvedParagraphStyles[role];
    manifestEntries.push({
      role,
      kind: "paragraph",
      labelArabic: spec.labelArabic,
      wordStyleId: roleToTargetStyleId[role],
      wordStyleName: roleToTargetStyleName[role],
      indesignSuggestedName: roleToTargetStyleName[role],
      countInDocument: roleCounts[role],
      fontArabic: spec.fontArabic,
      sizePt: spec.sizePt,
      colorHex: spec.colorHex
    });
  }
  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const spec = baseKit.characterStyles[role];
    manifestEntries.push({
      role,
      kind: "character",
      labelArabic: spec.labelArabic,
      wordStyleId: charRoleToTargetStyleId[role],
      wordStyleName: charRoleToTargetStyleName[role],
      indesignSuggestedName: charRoleToTargetStyleName[role],
      countInDocument: role === "grammar_underline" ? totalUnderlinePreserved : 0,
      fontArabic: spec.fontArabic,
      colorHex: spec.colorHex
    });
  }
  const manifest = {
    version: "1.0.0",
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    kitId: baseKit.id,
    kitNameArabic: baseKit.nameArabic,
    targetApp,
    pageFormat,
    usedCustomTemplate: Boolean(templateInspection),
    cleanDirectFormatting,
    totalTaggedParagraphs: styledParagraphs,
    totalTaggedCharacterRuns: totalCharRunsTagged,
    entries: manifestEntries
  };
  return {
    buffer: outBuffer,
    stats: {
      totalParagraphs: located.length,
      styledParagraphs,
      characterRunsTagged: totalCharRunsTagged,
      underlineRunsPreserved: totalUnderlinePreserved,
      directOverridesCleaned: totalDirectCleaned,
      uniqueStylesInjected: styleXmlToInject.length,
      roleCounts
    },
    manifest,
    mappingGuideText: generateInDesignMappingGuideText(manifest)
  };
}
var DOUBLE_NUMBERING_RE = /^(?:[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]\s+[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.]|[-–—•]\s+[\(（\[]?[٠-٩0-9]{1,3}[\)）\]\-–.])/;
var GARBLED_PUA_RE = /[\uE000-\uF8FF\uFFFD]/g;
async function auditDocxPrePublish(docxBuffer) {
  const checks = [];
  let zip;
  try {
    zip = await JSZip.loadAsync(docxBuffer);
  } catch {
    return {
      readinessStatus: "blocked",
      passedCount: 0,
      warningCount: 0,
      failedCount: 1,
      totalChecks: 1,
      readinessPercent: 0,
      checks: [
        {
          id: "ooxml_package",
          titleArabic: "\u0633\u0644\u0627\u0645\u0629 \u062D\u0632\u0645\u0629 \u0645\u0644\u0641 Word (.docx)",
          status: "fail",
          detailArabic: "\u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D \u0623\u0648 \u062A\u0627\u0644\u0641 \u0648\u0644\u0627 \u064A\u0645\u0643\u0646 \u0641\u0643 \u0636\u063A\u0637\u0647 \u0643\u062D\u0632\u0645\u0629 OOXML.",
          fixHintArabic: "\u0623\u0639\u062F \u062A\u0635\u062F\u064A\u0631 \u0627\u0644\u0645\u0644\u0641 \u0645\u0646 \u0645\u062D\u0631\u0643 Word \u0627\u0644\u0645\u0648\u062D\u062F."
        }
      ],
      summary: {
        totalParagraphs: 0,
        namedStylesRatioPercent: 0,
        arabicRtlCoveragePercent: 0,
        quranVersesCount: 0,
        underlineRunsCount: 0,
        doubleNumberingCount: 0,
        garbledCharsCount: 0,
        tablesCount: 0
      }
    };
  }
  const docFile = zip.file("word/document.xml");
  const stylesFile = zip.file("word/styles.xml");
  const documentXml = docFile ? await docFile.async("string") : "";
  const stylesXml = stylesFile ? await stylesFile.async("string") : "";
  const hasDocAndStyles = Boolean(docFile && stylesFile && documentXml.includes("<w:body"));
  checks.push({
    id: "ooxml_structure",
    titleArabic: "\u0633\u0644\u0627\u0645\u0629 \u0628\u0646\u064A\u0629 Word \u0648\u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A",
    status: hasDocAndStyles ? "pass" : "fail",
    detailArabic: hasDocAndStyles ? "\u0645\u0644\u0641 word/document.xml \u0648 word/styles.xml \u0645\u0643\u062A\u0645\u0644\u0627\u0646 \u0648\u0635\u0627\u0644\u062D\u0627\u0646 \u0644\u0640 Word \u0648 InDesign." : "\u064A\u0646\u0642\u0635 \u0627\u0644\u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641\u0627\u062A styles.xml \u0623\u0648 \u0628\u0646\u064A\u0629 \u062C\u0633\u0645 \u0627\u0644\u0645\u0633\u062A\u0646\u062F.",
    fixHintArabic: hasDocAndStyles ? void 0 : "\u0637\u0628\u0651\u0642 \u0625\u062D\u062F\u0649 \u062D\u0632\u0645 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0645\u0646 \u0627\u0633\u062A\u0648\u062F\u064A\u0648 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A."
  });
  const located = locateParagraphsWithTableContext(documentXml);
  let nonEmpty = 0;
  let namedNonNormal = 0;
  let arabicCount = 0;
  let arabicWithBidi = 0;
  let doubleNumberingCount = 0;
  let unbalancedQuranCount = 0;
  let quranVersesCount = 0;
  let underlineRunsCount = 0;
  let garbledCharsCount = 0;
  for (const p of located) {
    const text = extractParagraphPlainText(p.xml).trim();
    if (!text) continue;
    nonEmpty++;
    const stId = extractParagraphStyleId(p.xml);
    if (stId && stId.toLowerCase() !== "normal") {
      namedNonNormal++;
    }
    if (hasArabicChars(text)) {
      arabicCount++;
      if (/<w:bidi\b/.test(p.xml) || /<w:rtl\b/.test(p.xml)) {
        arabicWithBidi++;
      }
    }
    if (DOUBLE_NUMBERING_RE.test(text)) {
      doubleNumberingCount++;
    }
    const openQuran = (text.match(/﴿/g) || []).length;
    const closeQuran = (text.match(/﴾/g) || []).length;
    if (openQuran !== closeQuran) {
      unbalancedQuranCount++;
    } else if (openQuran > 0) {
      quranVersesCount += openQuran;
    }
    const uMatches = (p.xml.match(/<w:u\b[^>]*>/g) || []).filter(
      (tag) => !/w:val="none"/i.test(tag)
    );
    underlineRunsCount += uMatches.length;
    const garbledMatches = text.match(GARBLED_PUA_RE);
    if (garbledMatches) garbledCharsCount += garbledMatches.length;
  }
  const tablesCount = (documentXml.match(/<w:tbl\b/g) || []).length;
  const namedStylesRatioPercent = nonEmpty > 0 ? Math.round(namedNonNormal / nonEmpty * 100) : 0;
  const arabicRtlCoveragePercent = arabicCount > 0 ? Math.round(arabicWithBidi / arabicCount * 100) : 100;
  checks.push({
    id: "named_styles_coverage",
    titleArabic: "\u062A\u063A\u0637\u064A\u0629 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u0645\u0633\u0645\u0627\u0629 (Paragraph Styles)",
    status: namedStylesRatioPercent >= 85 ? "pass" : namedStylesRatioPercent >= 35 ? "warn" : "fail",
    count: namedNonNormal,
    detailArabic: namedStylesRatioPercent >= 85 ? `\u0645\u0645\u062A\u0627\u0632: ${namedStylesRatioPercent}% \u0645\u0646 \u0627\u0644\u0641\u0642\u0631\u0627\u062A (${namedNonNormal}/${nonEmpty}) \u0645\u0631\u0628\u0648\u0637\u0629 \u0628\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0645\u0633\u0645\u0627\u0629 \u062C\u0627\u0647\u0632\u0629 \u0644\u0640 InDesign.` : `\u0646\u0633\u0628\u0629 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u0645\u0633\u0645\u0627\u0629 ${namedStylesRatioPercent}% \u0641\u0642\u0637 (${namedNonNormal}/${nonEmpty})\u061B \u0627\u0644\u0628\u0642\u064A\u0629 \u0645\u0627 \u0632\u0627\u0644\u062A \u0639\u0644\u0649 Normal.`,
    fixHintArabic: namedStylesRatioPercent >= 85 ? void 0 : "\u0634\u063A\u0651\u0644 \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0645\u0646 \u0627\u0633\u062A\u0648\u062F\u064A\u0648 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0644\u0631\u0628\u0637 \u0643\u0644 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0628\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0648\u0627\u0636\u062D\u0629."
  });
  checks.push({
    id: "rtl_bidi_flags",
    titleArabic: "\u0627\u062A\u062C\u0627\u0647 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0639\u0631\u0628\u064A\u0629 (RTL / BiDi)",
    status: arabicRtlCoveragePercent >= 95 ? "pass" : arabicRtlCoveragePercent >= 70 ? "warn" : "fail",
    count: arabicWithBidi,
    detailArabic: arabicCount === 0 ? "\u0627\u0644\u0645\u0633\u062A\u0646\u062F \u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 \u0641\u0642\u0631\u0627\u062A \u0639\u0631\u0628\u064A\u0629 (\u0627\u062A\u062C\u0627\u0647 LTR)." : `${arabicRtlCoveragePercent}% \u0645\u0646 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u062A\u062D\u0645\u0644 \u0648\u0633\u0645 \u0627\u0644\u0627\u062A\u062C\u0627\u0647 \u0645\u0646 \u0627\u0644\u064A\u0645\u064A\u0646 \u0644\u0644\u064A\u0633\u0627\u0631 (<w:bidi/>).`,
    fixHintArabic: arabicRtlCoveragePercent >= 95 ? void 0 : "\u0623\u0639\u062F \u0627\u0644\u062A\u0635\u062F\u064A\u0631 \u0639\u0628\u0631 \u0627\u0633\u062A\u0648\u062F\u064A\u0648 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0644\u0636\u0628\u0637 \u0627\u062A\u062C\u0627\u0647 BiDi \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0639\u0644\u0649 \u0643\u0644 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0639\u0631\u0628\u064A\u0629."
  });
  checks.push({
    id: "double_numbering",
    titleArabic: "\u062E\u0644\u0648 \u0627\u0644\u0645\u0633\u062A\u0646\u062F \u0645\u0646 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u0645\u0632\u062F\u0648\u062C",
    status: doubleNumberingCount === 0 ? "pass" : "warn",
    count: doubleNumberingCount,
    detailArabic: doubleNumberingCount === 0 ? "\u0644\u0645 \u064A\u062A\u0645 \u0631\u0635\u062F \u0623\u064A \u062A\u0631\u0642\u064A\u0645 \u0645\u0632\u062F\u0648\u062C \u0623\u0648 \u0628\u0627\u062F\u0626\u0627\u062A \u0645\u062A\u0643\u0631\u0631\u0629 (\u0645\u062B\u0644 1- 1-)." : `\u062A\u0645 \u0631\u0635\u062F ${doubleNumberingCount} \u0641\u0642\u0631\u0629 \u0642\u062F \u062A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 \u062A\u0631\u0642\u064A\u0645 \u0645\u0632\u062F\u0648\u062C.`,
    fixHintArabic: doubleNumberingCount === 0 ? void 0 : '\u0627\u0641\u062A\u062D "\u0636\u0628\u0637 \u0627\u0644\u062A\u0631\u0642\u064A\u0645" \u0644\u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u0645\u062A\u0639\u0627\u0631\u0636 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B.'
  });
  checks.push({
    id: "quran_brackets",
    titleArabic: "\u0633\u0644\u0627\u0645\u0629 \u0623\u0642\u0648\u0627\u0633 \u0627\u0644\u0631\u0633\u0645 \u0627\u0644\u0639\u062B\u0645\u0627\u0646\u064A \u0644\u0644\u0622\u064A\u0627\u062A \uFD3F...\uFD3E",
    status: unbalancedQuranCount === 0 ? "pass" : "fail",
    count: quranVersesCount,
    detailArabic: unbalancedQuranCount === 0 ? quranVersesCount > 0 ? `\u062A\u0645 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 ${quranVersesCount} \u0622\u064A\u0629 \u0642\u0631\u0622\u0646\u064A\u0629 \u0628\u0623\u0642\u0648\u0627\u0633 \u0639\u062B\u0645\u0627\u0646\u064A\u0629 \u0645\u062A\u0632\u0646\u0629 \uFD3F...\uFD3E.` : "\u0644\u0627 \u062A\u0648\u062C\u062F \u0623\u0642\u0648\u0627\u0633 \u0642\u0631\u0622\u0646\u064A\u0629 \u0646\u0627\u0642\u0635\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0645\u062A\u0632\u0646\u0629." : `\u064A\u0648\u062C\u062F ${unbalancedQuranCount} \u0641\u0642\u0631\u0629 \u0628\u0647\u0627 \u0642\u0648\u0633 \uFD3F \u0623\u0648 \uFD3E \u063A\u064A\u0631 \u0645\u063A\u0644\u0642.`,
    fixHintArabic: unbalancedQuranCount === 0 ? void 0 : "\u0631\u0627\u062C\u0639 \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0627\u0644\u0642\u0631\u0622\u0646\u064A\u0629 \u0644\u0644\u062A\u0623\u0643\u062F \u0645\u0646 \u0625\u063A\u0644\u0627\u0642 \u0623\u0642\u0648\u0627\u0633 \uFD3F...\uFD3E."
  });
  checks.push({
    id: "grammar_underlines",
    titleArabic: "\u062D\u0641\u0638 \u062E\u0637\u0648\u0637 \u0627\u0644\u0625\u0639\u0631\u0627\u0628 \u0648\u0627\u0644\u062A\u0633\u0637\u064A\u0631 (<w:u>)",
    status: "pass",
    count: underlineRunsCount,
    detailArabic: underlineRunsCount > 0 ? `\u062A\u0645 \u0631\u0635\u062F ${underlineRunsCount} \u0639\u0628\u0627\u0631\u0629 \u0645\u0633\u0637\u0651\u0631\u0629 \u0645\u062D\u0641\u0648\u0638\u0629 \u0628\u0634\u0643\u0644 \u0623\u0635\u0644\u064A \u062F\u0627\u062E\u0644 OOXML.` : "\u0644\u0627 \u062A\u0648\u062C\u062F \u0639\u0628\u0627\u0631\u0627\u062A \u0645\u0633\u0637\u0651\u0631\u0629 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0645\u0633\u062A\u0646\u062F (\u0623\u0648 \u0644\u0645 \u064A\u062A\u0637\u0644\u0628 \u0627\u0644\u0646\u0635 \u062A\u0633\u0637\u064A\u0631 \u0625\u0639\u0631\u0627\u0628)."
  });
  checks.push({
    id: "garbled_chars",
    titleArabic: "\u062E\u0644\u0648 \u0627\u0644\u0646\u0635 \u0645\u0646 \u0627\u0644\u0631\u0645\u0648\u0632 \u0627\u0644\u0645\u0634\u0648\u0647\u0629 (PUA / Broken Glyphs)",
    status: garbledCharsCount === 0 ? "pass" : "fail",
    count: garbledCharsCount,
    detailArabic: garbledCharsCount === 0 ? "\u0627\u0644\u0646\u0635 \u0646\u0638\u064A\u0641 100% \u0648\u062E\u0627\u0644\u064D \u0645\u0646 \u0631\u0645\u0648\u0632 \u0627\u0644\u062E\u0637\u0648\u0637 \u0627\u0644\u062A\u0627\u0644\u0641\u0629 \u0623\u0648 \u0627\u0644\u0645\u062D\u0627\u0631\u0641 \u0627\u0644\u062E\u0627\u0635\u0629." : `\u062A\u0645 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 ${garbledCharsCount} \u0631\u0645\u0632 \u0645\u0634\u0648\u0647 \u064A\u062D\u062A\u0627\u062C \u062A\u0646\u0638\u064A\u0641\u0627\u064B \u0642\u0628\u0644 \u0627\u0644\u0637\u0628\u0627\u0639\u0629.`,
    fixHintArabic: garbledCharsCount === 0 ? void 0 : "\u0623\u0639\u062F \u0627\u0644\u0645\u0639\u0627\u0644\u062C\u0629 \u0628\u0645\u062D\u0631\u0643 \u0627\u0644\u062A\u0646\u0638\u064A\u0641 \u0644\u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u0645\u062D\u0627\u0631\u0641 \u0627\u0644\u062A\u0627\u0644\u0641\u0629."
  });
  const customStyleDefs = (stylesXml.match(/<w:style\b[^>]*w:customStyle="1"/g) || []).length;
  checks.push({
    id: "styles_registry",
    titleArabic: "\u062A\u0633\u062C\u064A\u0644 \u062D\u0632\u0645\u0629 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u062F\u0627\u062E\u0644 styles.xml",
    status: customStyleDefs >= 4 ? "pass" : customStyleDefs > 0 ? "warn" : "warn",
    count: customStyleDefs,
    detailArabic: customStyleDefs >= 4 ? `\u064A\u062D\u062A\u0648\u064A \u0627\u0644\u0645\u0644\u0641 \u0639\u0644\u0649 ${customStyleDefs} \u0633\u062A\u0627\u064A\u0644 \u0645\u062E\u0635\u0635 \u0645\u0633\u062C\u0644 \u0631\u0633\u0645\u064A\u0627\u064B \u0644\u0638\u0647\u0648\u0631\u0647\u0627 \u0641\u064A Word \u0648 InDesign.` : `\u064A\u062D\u062A\u0648\u064A \u0627\u0644\u0645\u0644\u0641 \u0639\u0644\u0649 ${customStyleDefs} \u0633\u062A\u0627\u064A\u0644 \u0645\u062E\u0635\u0635 \u0641\u0642\u0637.`,
    fixHintArabic: customStyleDefs >= 4 ? void 0 : "\u0637\u0628\u0651\u0642 \u0642\u0627\u0644\u0628 \u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0645\u0646 \u0627\u0633\u062A\u0648\u062F\u064A\u0648 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0644\u062A\u0648\u0644\u064A\u062F \u062D\u0632\u0645\u0629 \u0643\u0627\u0645\u0644\u0629."
  });
  if (nonEmpty === 0) {
    checks.push({
      id: "document_has_content",
      titleArabic: "\u0648\u062C\u0648\u062F \u0645\u062D\u062A\u0648\u0649 \u0646\u0635\u064A \u0635\u0627\u0644\u062D \u0644\u0644\u0646\u0634\u0631",
      status: "fail",
      count: 0,
      detailArabic: "\u0627\u0644\u0645\u0633\u062A\u0646\u062F \u0641\u0627\u0631\u063A \u062A\u0645\u0627\u0645\u0627\u064B \u0648\u0644\u0627 \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 \u0623\u064A \u0641\u0642\u0631\u0627\u062A \u0646\u0635\u064A\u0629.",
      fixHintArabic: "\u0627\u0631\u0641\u0639 \u0645\u0644\u0641 Word \u064A\u062D\u062A\u0648\u064A \u0639\u0644\u0649 \u0646\u0635 \u0641\u0639\u0644\u064A \u0642\u0628\u0644 \u0627\u0644\u062A\u062C\u0647\u064A\u0632 \u0623\u0648 \u0627\u0644\u0646\u0634\u0631."
    });
  }
  const passedCount = checks.filter((c) => c.status === "pass").length;
  const warningCount = checks.filter((c) => c.status === "warn").length;
  const failedCount = checks.filter((c) => c.status === "fail").length;
  const totalChecks = checks.length;
  const readinessPercent = nonEmpty === 0 ? 0 : Math.round((passedCount + warningCount * 0.5) / totalChecks * 100);
  const readinessStatus = nonEmpty === 0 || failedCount > 0 ? "blocked" : warningCount > 0 ? "needs_attention" : "ready";
  return {
    readinessStatus,
    passedCount,
    warningCount,
    failedCount,
    totalChecks,
    readinessPercent,
    checks,
    summary: {
      totalParagraphs: nonEmpty,
      namedStylesRatioPercent,
      arabicRtlCoveragePercent,
      quranVersesCount,
      underlineRunsCount,
      doubleNumberingCount,
      garbledCharsCount,
      tablesCount
    }
  };
}
export {
  ALL_CHARACTER_STYLE_ROLES,
  ALL_PARAGRAPH_STYLE_ROLES,
  DEFAULT_DESIGNER_KIT_ID,
  DESIGNER_STYLE_KITS,
  analyzeDocxForStyling,
  applyDesignerStylesToDocx,
  auditDocxPrePublish,
  classifyParagraphSemanticRole,
  generateInDesignMappingGuideText,
  getDesignerStyleKit,
  inspectTemplateDocxStyles
};
