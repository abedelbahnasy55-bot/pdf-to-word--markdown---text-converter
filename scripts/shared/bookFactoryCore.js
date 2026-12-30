// shared/bookFactoryCore.ts
import JSZip7 from "jszip";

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

// shared/docxPublishWorkbenchCore.ts
import JSZip6 from "jszip";

// shared/docxNumberingRulesCore.ts
import JSZip3 from "jszip";

// shared/docxNumberingCore.ts
import JSZip2 from "jszip";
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
function decodeXmlEntities2(raw) {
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
        lvlText: lvlText !== void 0 ? decodeXmlEntities2(lvlText) : void 0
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
function extractParagraphStyleId2(pXml) {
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
    const styleId = extractParagraphStyleId2(pXml);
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
      const decoded = decodeXmlEntities2(rawInner);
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
    const styleId = extractParagraphStyleId2(pXml);
    if (styleId && numberedStyleIds.has(styleId)) {
      return true;
    }
  }
  return false;
}
function stripEffectiveNumPrFromParagraph(pXml, numberedStyleIds) {
  const direct = extractNumPrIds(pXml);
  const styleId = extractParagraphStyleId2(pXml);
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
async function applyCustomNumberingBlueprintToDocx(docxBytes, blueprint) {
  const zip = await JSZip3.loadAsync(docxBytes);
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

// shared/indesignIdmlCore.ts
import JSZip4 from "jszip";
var IDML_MIMETYPE = "application/vnd.adobe.indesign-idml-package";
var ILLEGAL_XML_10_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g;
function stripIllegalXmlChars(str) {
  return String(str ?? "").replace(ILLEGAL_XML_10_RE, "");
}
function escapeXml(str) {
  return stripIllegalXmlChars(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function decodeXmlEntities3(str) {
  return str.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const cp = parseInt(hex, 16);
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
  }).replace(/&#(\d+);/g, (_, dec) => {
    const cp = parseInt(dec, 10);
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
  }).replace(/&amp;/g, "&");
}
function encodeIdmlStyleIdSegment(name) {
  return stripIllegalXmlChars(name || "Style").trim().replace(/%/g, "%25").replace(/\//g, "%2f").replace(/:/g, "%3a");
}
function sanitizeHexColor2(hex, fallback) {
  if (!hex) return fallback;
  const clean = hex.replace(/^#/, "").trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}
function hexToRgbTriplet(hex) {
  const clean = sanitizeHexColor2(hex, "1E293B");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}
function colorSelfForHex(hex) {
  return `Color/Hex_${sanitizeHexColor2(hex, "1E293B")}`;
}
function mapAlignmentToIdmlJustification(alignment, isRtl) {
  switch (alignment) {
    case "center":
      return "CenterAlign";
    case "left":
      return "LeftAlign";
    case "both":
      return isRtl ? "RightJustified" : "LeftJustified";
    case "right":
    default:
      return "RightAlign";
  }
}
function formatPt(n) {
  const rounded = Math.round(n * 1e3) / 1e3;
  return Number.isFinite(rounded) ? String(rounded) : "0";
}
function getPageGeometryPt(pageFormat) {
  if (pageFormat === "B5") {
    return { width: 498.898, height: 708.661, margin: 42.52 };
  }
  return { width: 595.276, height: 841.89, margin: 56.693 };
}
function hasArabicChars2(text) {
  return /[\u0600-\u06FF]/.test(text);
}
async function resolveIdmlStyles(options = {}) {
  const baseKit = options.customKit || getDesignerStyleKit(options.kitId);
  const pageFormat = options.pageFormat || baseKit.pageFormat;
  const templateStyleById = /* @__PURE__ */ new Map();
  if (options.templateBuffer && options.templateBuffer.length > 0) {
    const inspected = await inspectTemplateDocxStyles(options.templateBuffer);
    for (const s of [...inspected.paragraphStyles, ...inspected.characterStyles]) {
      templateStyleById.set(s.styleId, s);
    }
  }
  const paragraphStyles = [];
  const pStyleByWordId = /* @__PURE__ */ new Map();
  const seenPSelf = /* @__PURE__ */ new Set();
  for (const role of ALL_PARAGRAPH_STYLE_ROLES) {
    const base = baseKit.paragraphStyles[role];
    const ov = options.roleOverrides?.[role];
    const mappedTemplateId = options.templateRoleMap?.[role];
    const tpl = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : void 0;
    const styleId = tpl ? tpl.styleId : ov?.styleId ? ov.styleId.trim().replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 64) || base.styleId : base.styleId;
    const styleName = tpl ? tpl.name : ov?.styleName?.trim() || base.styleName;
    const fontArabic = tpl ? tpl.fontCs || tpl.fontAscii || base.fontArabic : ov?.fontArabic?.trim() || base.fontArabic;
    const fontLatin = tpl ? tpl.fontAscii || base.fontLatin : ov?.fontLatin?.trim() || base.fontLatin;
    const sizePt = tpl?.sizePt ? Math.max(8, Math.min(48, tpl.sizePt)) : typeof ov?.sizePt === "number" && ov.sizePt >= 8 && ov.sizePt <= 48 ? ov.sizePt : base.sizePt;
    const colorHex = tpl?.colorHex ? sanitizeHexColor2(tpl.colorHex, base.colorHex) : ov?.colorHex ? sanitizeHexColor2(ov.colorHex, base.colorHex) : sanitizeHexColor2(base.colorHex, "1E293B");
    const bold = tpl ? Boolean(tpl.bold) : typeof ov?.bold === "boolean" ? ov.bold : Boolean(base.bold);
    const italic = typeof ov?.italic === "boolean" ? ov.italic : Boolean(base.italic);
    const alignment = ov?.alignment || base.alignment;
    const spaceBeforePt = typeof ov?.spaceBeforePt === "number" ? Math.max(0, Math.min(72, ov.spaceBeforePt)) : base.spaceBeforePt;
    const spaceAfterPt = typeof ov?.spaceAfterPt === "number" ? Math.max(0, Math.min(72, ov.spaceAfterPt)) : base.spaceAfterPt;
    const lineSpacingMultiple = typeof ov?.lineSpacingMultiple === "number" ? Math.max(1, Math.min(3, ov.lineSpacingMultiple)) : base.lineSpacingMultiple;
    const rawShading = ov?.shadingHex !== void 0 ? ov.shadingHex : base.shadingHex;
    const shadingHex = rawShading ? sanitizeHexColor2(rawShading, "") || void 0 : void 0;
    const borderBottomHex = base.borderBottomHex ? sanitizeHexColor2(base.borderBottomHex, "") || void 0 : void 0;
    const idmlSelf = `ParagraphStyle/${encodeIdmlStyleIdSegment(styleName)}`;
    const resolved = {
      styleId,
      styleName,
      idmlSelf,
      role,
      fontArabic,
      fontLatin,
      sizePt,
      colorHex,
      bold,
      italic,
      alignment,
      spaceBeforePt,
      spaceAfterPt,
      lineSpacingMultiple,
      shadingHex,
      borderBottomHex,
      indentRightPt: base.indentRightPt || 0,
      keepNext: Boolean(base.keepNext)
    };
    pStyleByWordId.set(styleId, resolved);
    pStyleByWordId.set(styleId.toLowerCase(), resolved);
    if (!seenPSelf.has(idmlSelf)) {
      seenPSelf.add(idmlSelf);
      paragraphStyles.push(resolved);
    }
  }
  const characterStyles = [];
  const cStyleByWordId = /* @__PURE__ */ new Map();
  const seenCSelf = /* @__PURE__ */ new Set();
  for (const role of ALL_CHARACTER_STYLE_ROLES) {
    const base = baseKit.characterStyles[role];
    const mappedTemplateId = options.templateCharRoleMap?.[role];
    const tpl = mappedTemplateId ? templateStyleById.get(mappedTemplateId) : void 0;
    const styleId = tpl ? tpl.styleId : base.styleId;
    const styleName = tpl ? tpl.name : base.styleName;
    const fontArabic = tpl ? tpl.fontCs || tpl.fontAscii || base.fontArabic : base.fontArabic;
    const fontLatin = tpl ? tpl.fontAscii || base.fontLatin : base.fontLatin;
    const colorHex = tpl?.colorHex ? sanitizeHexColor2(tpl.colorHex, base.colorHex || "0F172A") : base.colorHex ? sanitizeHexColor2(base.colorHex, "0F172A") : void 0;
    const bold = tpl ? Boolean(tpl.bold) : Boolean(base.bold);
    const underline = role === "grammar_underline" ? true : Boolean(base.underline);
    const isLtrInline = role === "english_inline" || role === "math_inline";
    const idmlSelf = `CharacterStyle/${encodeIdmlStyleIdSegment(styleName)}`;
    const resolved = {
      styleId,
      styleName,
      idmlSelf,
      role,
      fontArabic,
      fontLatin,
      colorHex,
      bold,
      underline,
      isLtrInline
    };
    cStyleByWordId.set(styleId, resolved);
    cStyleByWordId.set(styleId.toLowerCase(), resolved);
    if (!seenCSelf.has(idmlSelf)) {
      seenCSelf.add(idmlSelf);
      characterStyles.push(resolved);
    }
  }
  const defaultBodyStyle = paragraphStyles.find((s) => s.role === "body_text") || paragraphStyles[0];
  const underlineCharStyle = characterStyles.find((s) => s.role === "grammar_underline") || characterStyles[0];
  return {
    paragraphStyles,
    characterStyles,
    pStyleByWordId,
    cStyleByWordId,
    defaultBodyStyle,
    underlineCharStyle,
    pageFormat,
    kitNameArabic: baseKit.nameArabic
  };
}
function parseRunXml(runXml) {
  let text = "";
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>/g;
  let m;
  while ((m = tokenRe.exec(runXml)) !== null) {
    if (m[0].startsWith("<w:tab")) {
      text += "	";
    } else if (m[0].startsWith("<w:br") || m[0].startsWith("<w:cr")) {
      text += "\u2028";
    } else {
      text += decodeXmlEntities3(m[1] || "");
    }
  }
  if (!text) return null;
  const rPrMatch = runXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/);
  const rPr = rPrMatch ? rPrMatch[1] : "";
  const rStyleMatch = rPr.match(/<w:rStyle\b[^>]*w:val="([^"]+)"/);
  const rStyleId = rStyleMatch ? decodeXmlEntities3(rStyleMatch[1]) : null;
  const hasUnderline = /<w:u\b[^>]*>/.test(rPr) && !/<w:u\b[^>]*w:val="none"/i.test(rPr);
  const hasBold = /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr) || /<w:bCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr);
  const hasItalic = /<w:i(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr) || /<w:iCs(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(rPr);
  return { text, rStyleId, hasUnderline, hasBold, hasItalic };
}
function parseParagraphXml(pXml) {
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[1] : "";
  const pStyleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
  const pStyleId = pStyleMatch ? decodeXmlEntities3(pStyleMatch[1]) : null;
  const runs = [];
  const runRe = /<w:r\b[^>]*>[\s\S]*?<\/w:r>/g;
  let rMatch;
  while ((rMatch = runRe.exec(pXml)) !== null) {
    const parsed = parseRunXml(rMatch[0]);
    if (parsed) runs.push(parsed);
  }
  const plainText = runs.map((r) => r.text).join("");
  const hasBidiFlag = /<w:bidi(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(pPr);
  const isRtl = hasBidiFlag || hasArabicChars2(plainText);
  return {
    kind: "paragraph",
    pStyleId,
    isRtl,
    runs,
    plainText
  };
}
function parseTableXml(tblXml) {
  const rows = [];
  const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
  let trMatch;
  let rowIndex = 0;
  while ((trMatch = trRe.exec(tblXml)) !== null) {
    const trInner = trMatch[1];
    const isHeader = rowIndex === 0 || /<w:tblHeader(?:\s*\/>|\s+w:val="(?:1|true|on)")/i.test(trInner);
    const cells = [];
    const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
    let tcMatch;
    while ((tcMatch = tcRe.exec(trInner)) !== null) {
      const tcInner = tcMatch[1];
      const cellParagraphs = [];
      const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
      let pMatch;
      while ((pMatch = pRe.exec(tcInner)) !== null) {
        const parsedP = parseParagraphXml(pMatch[0]);
        if (parsedP.plainText.trim().length > 0) {
          cellParagraphs.push(parsedP);
        }
      }
      cells.push({ paragraphs: cellParagraphs });
    }
    if (cells.length > 0) {
      rows.push({ isHeader, cells });
      rowIndex++;
    }
  }
  return { kind: "table", rows };
}
function parseDocumentBodyNodes(documentXml) {
  const bodyMatch = documentXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyContent = bodyMatch ? bodyMatch[1] : documentXml;
  const tables = [];
  const tblRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g;
  let tblMatch;
  while ((tblMatch = tblRe.exec(bodyContent)) !== null) {
    tables.push({
      start: tblMatch.index,
      end: tblMatch.index + tblMatch[0].length,
      xml: tblMatch[0]
    });
  }
  const events = [];
  for (const tbl of tables) {
    const parsedTbl = parseTableXml(tbl.xml);
    if (parsedTbl.rows.length > 0) {
      events.push({ pos: tbl.start, node: parsedTbl });
    }
  }
  const pRe = /<w:p\b(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
  let pMatch;
  while ((pMatch = pRe.exec(bodyContent)) !== null) {
    const start = pMatch.index;
    const end = start + pMatch[0].length;
    const insideTable = tables.some((t) => start >= t.start && end <= t.end);
    if (insideTable) continue;
    const parsedP = parseParagraphXml(pMatch[0]);
    if (parsedP.plainText.trim().length > 0) {
      events.push({ pos: start, node: parsedP });
    }
  }
  events.sort((a, b) => a.pos - b.pos);
  return events.map((e) => e.node);
}
function buildContainerXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles>
    <rootfile full-path="designmap.xml" media-type="text/xml"/>
  </rootfiles>
</container>`;
}
function buildDesignMapXml(docName) {
  const safeName = escapeXml(docName || "Styled_Arabic_Document");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="19.0(1)" ?>
<Document xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0" Self="d" StoryList="u200 u1f0" Name="${safeName}" ZeroPoint="0 0" ActiveLayer="u102" CMYKProfile="U.S. Web Coated (SWOP) v2" RGBProfile="sRGB IEC61966-2.1" SolidColorIntent="UseColorSettings" AfterBlendingIntent="UseColorSettings" DefaultImageIntent="UseColorSettings" RGBPolicy="PreserveEmbeddedProfiles" CMYKPolicy="CombinationOfPreserveAndSafeCmyk" AccurateLABSpots="false">
  <Language Self="Language/$ID/Arabic" Name="$ID/Arabic" SingleQuotes="&#x2018;&#x2019;" DoubleQuotes="&#x201c;&#x201d;" PrimaryLanguageName="$ID/Arabic" SublanguageName="$ID/" Id="1025" HyphenationVendor="Hunspell" SpellingVendor="Hunspell"/>
  <Language Self="Language/$ID/English%3a USA" Name="$ID/English: USA" SingleQuotes="&#x2018;&#x2019;" DoubleQuotes="&#x201c;&#x201d;" PrimaryLanguageName="$ID/English" SublanguageName="$ID/USA" Id="269" HyphenationVendor="Hunspell" SpellingVendor="Hunspell"/>
  <idPkg:Graphic src="Resources/Graphic.xml"/>
  <idPkg:Fonts src="Resources/Fonts.xml"/>
  <idPkg:Styles src="Resources/Styles.xml"/>
  <NumberingList Self="NumberingList/$ID/[Default]" Name="$ID/[Default]" ContinueNumbersAcrossStories="false" ContinueNumbersAcrossDocuments="false"/>
  <idPkg:Preferences src="Resources/Preferences.xml"/>
  <idPkg:Tags src="XML/Tags.xml"/>
  <Layer Self="u102" Name="Layer 1" Visible="true" Locked="false" IgnoreWrap="false" ShowGuides="true" LockGuides="false" UI="true" Expendable="true" Printable="true">
    <Properties>
      <LayerColor type="enumeration">LightBlue</LayerColor>
    </Properties>
  </Layer>
  <idPkg:MasterSpread src="MasterSpreads/MasterSpread_u101.xml"/>
  <idPkg:Spread src="Spreads/Spread_u100.xml"/>
  <Section Self="u103" Length="1" Name="" ContinueNumbering="true" IncludeSectionPrefix="false" PageNumberStart="1" Marker="" PageStart="u105" SectionPrefix="">
    <Properties>
      <PageNumberStyle type="enumeration">Arabic</PageNumberStyle>
    </Properties>
  </Section>
  <idPkg:BackingStory src="XML/BackingStory.xml"/>
  <idPkg:Story src="Stories/Story_u200.xml"/>
</Document>`;
}
function buildGraphicXml(hexColors) {
  const swatches = [
    `  <Swatch Self="Swatch/None" Name="None" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Black" Model="Process" Space="RGB" ColorValue="0 0 0" ColorOverride="Specialblack" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Black" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Paper" Model="Process" Space="RGB" ColorValue="255 255 255" ColorOverride="Specialpaper" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Paper" ColorEditable="true" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`,
    `  <Color Self="Color/Registration" Model="Registration" Space="RGB" ColorValue="0 0 0" ColorOverride="Specialregistration" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Registration" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937"/>`
  ];
  for (const hex of Array.from(hexColors).sort()) {
    const clean = sanitizeHexColor2(hex, "1E293B");
    swatches.push(
      `  <Color Self="${colorSelfForHex(clean)}" Model="Process" Space="RGB" ColorValue="${hexToRgbTriplet(clean)}" ColorOverride="Normal" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="RGB_${clean}" ColorEditable="true" ColorRemovable="true" Visible="true" SwatchCreatorID="7937"/>`
    );
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Graphic xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
${swatches.join("\n")}
</idPkg:Graphic>`;
}
function buildFontsXml(fontNames) {
  const families = [];
  let idx = 1;
  for (const rawFont of Array.from(fontNames).sort()) {
    const font = escapeXml(rawFont.trim() || "Amiri");
    const fid = `di_font_${idx++}`;
    const isArabicFont = /amiri|cairo|traditional|sakkal|simplified|tahoma|plex\s*sans\s*arabic|tajawal|scheherazade|noto\s*naskh|arial/i.test(
      rawFont
    );
    const writingScript = isArabicFont ? "4" : "0";
    families.push(`  <FontFamily Self="${fid}" Name="${font}">
    <Font Self="${fid}Regular" FontFamily="${font}" Name="${font}&#x0009;Regular" PostScriptName="${font.replace(/\s+/g, "")}-Regular" Status="Installed" FontStyleName="Regular" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font}" FullNameNative="${font}" FontStyleNameNative="Regular"/>
    <Font Self="${fid}Bold" FontFamily="${font}" Name="${font}&#x0009;Bold" PostScriptName="${font.replace(/\s+/g, "")}-Bold" Status="Installed" FontStyleName="Bold" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font} Bold" FullNameNative="${font} Bold" FontStyleNameNative="Bold"/>
    <Font Self="${fid}Italic" FontFamily="${font}" Name="${font}&#x0009;Italic" PostScriptName="${font.replace(/\s+/g, "")}-Italic" Status="Installed" FontStyleName="Italic" FontType="OpenTypeTT" WritingScript="${writingScript}" FullName="${font} Italic" FullNameNative="${font} Italic" FontStyleNameNative="Italic"/>
  </FontFamily>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Fonts xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
${families.join("\n")}
</idPkg:Fonts>`;
}
function buildStylesXml(paragraphStyles, characterStyles, defaultBodyStyle) {
  const charStyleNodes = [
    `    <CharacterStyle Self="CharacterStyle/$ID/[No character style]" Imported="false" Name="$ID/[No character style]"/>`
  ];
  for (const cs of characterStyles) {
    const attrs = [
      `Self="${escapeXml(cs.idmlSelf)}"`,
      `Name="${escapeXml(cs.styleName)}"`,
      `Imported="false"`
    ];
    if (cs.bold) attrs.push(`FontStyle="Bold"`);
    if (cs.underline) {
      attrs.push(`Underline="true"`);
      attrs.push(`UnderlineWeight="0.75"`);
      attrs.push(`UnderlineOffset="2.2"`);
    }
    if (cs.colorHex) {
      attrs.push(`FillColor="${colorSelfForHex(cs.colorHex)}"`);
    }
    if (cs.isLtrInline) {
      attrs.push(`CharacterDirection="LeftToRightDirection"`);
      attrs.push(`AppliedLanguage="$ID/English: USA"`);
    } else {
      attrs.push(`AppliedLanguage="$ID/Arabic"`);
    }
    const appliedFont = cs.isLtrInline ? cs.fontLatin : cs.fontArabic;
    charStyleNodes.push(`    <CharacterStyle ${attrs.join(" ")}>
      <Properties>
        <BasedOn type="string">$ID/[No character style]</BasedOn>
        <AppliedFont type="string">${escapeXml(appliedFont)}</AppliedFont>
      </Properties>
    </CharacterStyle>`);
  }
  const paraStyleNodes = [
    `    <ParagraphStyle Self="ParagraphStyle/$ID/[No paragraph style]" Name="$ID/[No paragraph style]" Imported="false"/>`,
    `    <ParagraphStyle Self="ParagraphStyle/$ID/NormalParagraphStyle" Name="$ID/NormalParagraphStyle" Imported="false" PointSize="${formatPt(defaultBodyStyle.sizePt)}" FillColor="${colorSelfForHex(defaultBodyStyle.colorHex)}" Composer="$ID/HL Composer" ParagraphDirection="RightToLeftDirection" Justification="RightAlign" AppliedLanguage="$ID/Arabic">
      <Properties>
        <BasedOn type="string">$ID/[No paragraph style]</BasedOn>
        <AppliedFont type="string">${escapeXml(defaultBodyStyle.fontArabic)}</AppliedFont>
        <Leading type="unit">${formatPt(defaultBodyStyle.sizePt * defaultBodyStyle.lineSpacingMultiple)}</Leading>
      </Properties>
    </ParagraphStyle>`
  ];
  for (const ps of paragraphStyles) {
    const fontStyle = ps.bold && ps.italic ? "Bold Italic" : ps.bold ? "Bold" : ps.italic ? "Italic" : "Regular";
    const leadingPt = ps.sizePt * ps.lineSpacingMultiple;
    const justification = mapAlignmentToIdmlJustification(ps.alignment, true);
    const attrs = [
      `Self="${escapeXml(ps.idmlSelf)}"`,
      `Name="${escapeXml(ps.styleName)}"`,
      `Imported="false"`,
      `PointSize="${formatPt(ps.sizePt)}"`,
      `FontStyle="${fontStyle}"`,
      `FillColor="${colorSelfForHex(ps.colorHex)}"`,
      `Justification="${justification}"`,
      `SpaceBefore="${formatPt(ps.spaceBeforePt)}"`,
      `SpaceAfter="${formatPt(ps.spaceAfterPt)}"`,
      `Composer="$ID/HL Composer"`,
      `ParagraphDirection="RightToLeftDirection"`,
      `AppliedLanguage="$ID/Arabic"`
    ];
    if (ps.indentRightPt > 0) {
      attrs.push(`RightIndent="${formatPt(ps.indentRightPt)}"`);
    }
    if (ps.keepNext) {
      attrs.push(`KeepWithNext="1"`);
    }
    if (ps.shadingHex) {
      attrs.push(`ParagraphShadingOn="true"`);
      attrs.push(`ParagraphShadingColor="${colorSelfForHex(ps.shadingHex)}"`);
      attrs.push(`ParagraphShadingTopOffset="3"`);
      attrs.push(`ParagraphShadingBottomOffset="3"`);
      attrs.push(`ParagraphShadingLeftOffset="4"`);
      attrs.push(`ParagraphShadingRightOffset="4"`);
    }
    if (ps.borderBottomHex) {
      attrs.push(`RuleBelow="true"`);
      attrs.push(`RuleBelowColor="${colorSelfForHex(ps.borderBottomHex)}"`);
      attrs.push(`RuleBelowLineWeight="0.75"`);
      attrs.push(`RuleBelowOffset="3"`);
    }
    paraStyleNodes.push(`    <ParagraphStyle ${attrs.join(" ")}>
      <Properties>
        <BasedOn type="string">$ID/NormalParagraphStyle</BasedOn>
        <AppliedFont type="string">${escapeXml(ps.fontArabic)}</AppliedFont>
        <Leading type="unit">${formatPt(leadingPt)}</Leading>
      </Properties>
    </ParagraphStyle>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Styles xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <RootCharacterStyleGroup Self="u79">
${charStyleNodes.join("\n")}
  </RootCharacterStyleGroup>
  <RootParagraphStyleGroup Self="u7a">
${paraStyleNodes.join("\n")}
  </RootParagraphStyleGroup>
  <RootObjectStyleGroup Self="u7c">
    <ObjectStyle Self="ObjectStyle/$ID/[None]" Name="$ID/[None]"/>
    <ObjectStyle Self="ObjectStyle/$ID/[Normal Text Frame]" Name="$ID/[Normal Text Frame]" AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle"/>
  </RootObjectStyleGroup>
  <RootTableStyleGroup Self="u7d">
    <TableStyle Self="TableStyle/$ID/[No table style]" Name="$ID/[No table style]"/>
    <TableStyle Self="TableStyle/$ID/[Basic Table]" Name="$ID/[Basic Table]" TopBorderStrokeWeight="0.5" BottomBorderStrokeWeight="0.5" LeftBorderStrokeWeight="0.5" RightBorderStrokeWeight="0.5" TopBorderStrokeColor="Color/Black" BottomBorderStrokeColor="Color/Black" LeftBorderStrokeColor="Color/Black" RightBorderStrokeColor="Color/Black"/>
  </RootTableStyleGroup>
  <RootCellStyleGroup Self="u7e">
    <CellStyle Self="CellStyle/$ID/[None]" Name="$ID/[None]" TopInset="4" BottomInset="4" LeftInset="5" RightInset="5"/>
  </RootCellStyleGroup>
</idPkg:Styles>`;
}
function buildPreferencesXml(pageFormat) {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Preferences xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <DocumentPreference PageHeight="${h}" PageWidth="${w}" PagesPerDocument="1" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="RightToLeft" ColumnDirection="Horizontal" AllowPageShuffle="true" PreserveLayoutWhenShuffling="true"/>
  <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
  <TextPreference SmartTextReflow="true" LimitToMasterTextFrames="false" AddPages="EndOfStory" DeleteEmptyPages="false" TypographersQuotes="true"/>
  <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="RightToLeftDirection"/>
  <ViewPreference HorizontalMeasurementUnits="Points" VerticalMeasurementUnits="Points" RulerOrigin="PageOrigin"/>
</idPkg:Preferences>`;
}
function buildMasterSpreadXml(pageFormat) {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:MasterSpread xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <MasterSpread Self="u101" ItemTransform="1 0 0 1 0 0" Name="A-Master" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" PrimaryTextFrame="n">
    <Page Self="u104" GeometricBounds="0 0 ${h} ${w}" ItemTransform="1 0 0 1 0 0" Name="A" AppliedTrapPreset="TrapPreset/$ID/kDefaultTrapStyleName" OverrideList="" AppliedMaster="n" MasterPageTransform="1 0 0 1 0 0" TabOrder="">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
    </Page>
  </MasterSpread>
</idPkg:MasterSpread>`;
}
function buildSpreadXml(pageFormat) {
  const geom = getPageGeometryPt(pageFormat);
  const w = formatPt(geom.width);
  const h = formatPt(geom.height);
  const m = formatPt(geom.margin);
  const frameLeft = formatPt(geom.margin);
  const frameTop = formatPt(geom.margin);
  const frameRight = formatPt(geom.width - geom.margin);
  const frameBottom = formatPt(geom.height - geom.margin);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Spread xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <Spread Self="u100" FlattenerOverride="Default" SpreadHidden="false" AllowPageShuffle="true" ItemTransform="1 0 0 1 0 0" ShowMasterItems="true" PageCount="1" BindingLocation="0">
    <Page Self="u105" GeometricBounds="0 0 ${h} ${w}" ItemTransform="1 0 0 1 0 0" Name="1" AppliedTrapPreset="TrapPreset/$ID/kDefaultTrapStyleName" OverrideList="" AppliedMaster="u101" MasterPageTransform="1 0 0 1 0 0" TabOrder="">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="${m}" Bottom="${m}" Left="${m}" Right="${m}" ColumnDirection="Horizontal"/>
    </Page>
    <TextFrame Self="u201" ParentStory="u200" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ParentInterfaceChangeCount="" TargetInterfaceChangeCount="" LastUpdatedInterfaceChangeCount="" OverriddenPageItemProps="" HorizontalLayoutConstraints="FlexibleDimension FixedDimension FlexibleDimension" VerticalLayoutConstraints="FlexibleDimension FixedDimension FlexibleDimension" FillColor="Swatch/None" StrokeColor="Swatch/None" ItemLayer="u102" Locked="false" Visible="true" ItemTransform="1 0 0 1 0 0" AppliedObjectStyle="ObjectStyle/$ID/[Normal Text Frame]">
      <Properties>
        <PathGeometry>
          <GeometryPathType PathOpen="false">
            <PathPointArray>
              <PathPointType Anchor="${frameLeft} ${frameTop}" LeftDirection="${frameLeft} ${frameTop}" RightDirection="${frameLeft} ${frameTop}"/>
              <PathPointType Anchor="${frameLeft} ${frameBottom}" LeftDirection="${frameLeft} ${frameBottom}" RightDirection="${frameLeft} ${frameBottom}"/>
              <PathPointType Anchor="${frameRight} ${frameBottom}" LeftDirection="${frameRight} ${frameBottom}" RightDirection="${frameRight} ${frameBottom}"/>
              <PathPointType Anchor="${frameRight} ${frameTop}" LeftDirection="${frameRight} ${frameTop}" RightDirection="${frameRight} ${frameTop}"/>
            </PathPointArray>
          </GeometryPathType>
        </PathGeometry>
      </Properties>
      <TextFramePreference TextColumnCount="1" TextColumnGutter="12" FirstBaselineOffset="AscentOffset" MinimumFirstBaselineOffset="0" VerticalJustification="TopAlign"/>
    </TextFrame>
  </Spread>
</idPkg:Spread>`;
}
function buildTagsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Tags xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <XMLTag Self="XMLTag/Root" Name="Root">
    <Properties>
      <TagColor type="enumeration">LightBlue</TagColor>
    </Properties>
  </XMLTag>
</idPkg:Tags>`;
}
function buildBackingStoryXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:BackingStory xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <XmlStory Self="u1f0" AppliedTOCStyle="n" UserText="true" IsEndnoteStory="false" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
    <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="RightToLeftDirection"/>
    <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"/>
    </ParagraphStyleRange>
  </XmlStory>
</idPkg:BackingStory>`;
}
function encodeContentText(raw) {
  return escapeXml(raw).replace(/\u2028/g, "&#x2028;").replace(/\t/g, "&#x0009;");
}
function buildStoryXml(bodyNodes, pStyleByWordId, cStyleByWordId, defaultBodyStyle, underlineCharStyle, pageFormat, storyTitle) {
  let paragraphsExported = 0;
  let characterRunsExported = 0;
  let underlineRunsExported = 0;
  let quranParagraphsExported = 0;
  let tablesExported = 0;
  let tableCellsExported = 0;
  let rtlParagraphs = 0;
  const resolveParagraphSelf = (pStyleId) => {
    if (pStyleId) {
      const exact = pStyleByWordId.get(pStyleId) || pStyleByWordId.get(pStyleId.toLowerCase());
      if (exact) return exact.idmlSelf;
    }
    return defaultBodyStyle.idmlSelf;
  };
  const renderParagraphRange = (p, emitTrailingBr) => {
    paragraphsExported++;
    if (p.isRtl) rtlParagraphs++;
    if (/﴿[^﴾]+﴾/.test(p.plainText)) quranParagraphsExported++;
    const appliedPStyle = resolveParagraphSelf(p.pStyleId);
    const charRanges = [];
    for (const run of p.runs) {
      let appliedCStyle = "CharacterStyle/$ID/[No character style]";
      let extraAttrs = "";
      if (run.rStyleId) {
        const matched = cStyleByWordId.get(run.rStyleId) || cStyleByWordId.get(run.rStyleId.toLowerCase());
        if (matched) {
          appliedCStyle = matched.idmlSelf;
          characterRunsExported++;
          if (matched.underline || run.hasUnderline) {
            underlineRunsExported++;
          }
        }
      } else if (run.hasUnderline) {
        appliedCStyle = underlineCharStyle.idmlSelf;
        characterRunsExported++;
        underlineRunsExported++;
      } else {
        if (run.hasBold && run.hasItalic) extraAttrs = ' FontStyle="Bold Italic"';
        else if (run.hasItalic) extraAttrs = ' FontStyle="Italic"';
      }
      const content = encodeContentText(run.text);
      if (content.length > 0) {
        charRanges.push(
          `      <CharacterStyleRange AppliedCharacterStyle="${escapeXml(appliedCStyle)}"${extraAttrs}><Content>${content}</Content></CharacterStyleRange>`
        );
      }
    }
    if (charRanges.length === 0) {
      charRanges.push(
        `      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange>`
      );
    }
    if (emitTrailingBr) {
      charRanges.push(
        `      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Br/></CharacterStyleRange>`
      );
    }
    return `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(appliedPStyle)}">
${charRanges.join("\n")}
    </ParagraphStyleRange>`;
  };
  const geom = getPageGeometryPt(pageFormat);
  const contentWidthPt = Math.max(180, geom.width - geom.margin * 2);
  const renderTableBlock = (tbl, tableIdx, emitTrailingBr) => {
    tablesExported++;
    const colCount = Math.max(1, ...tbl.rows.map((r) => r.cells.length));
    const headerRows = tbl.rows.filter((r) => r.isHeader).length;
    const bodyRows = Math.max(0, tbl.rows.length - headerRows);
    const colWidthPt = formatPt(contentWidthPt / colCount);
    const tSelf = `u300_${tableIdx}`;
    const rowDefs = [];
    for (let r = 0; r < tbl.rows.length; r++) {
      rowDefs.push(`        <Row Self="${tSelf}Row${r}" Name="${r}" SingleRowHeight="24" AutoGrow="true"/>`);
    }
    const colDefs = [];
    for (let c = 0; c < colCount; c++) {
      colDefs.push(`        <Column Self="${tSelf}Col${c}" Name="${c}" SingleColumnWidth="${colWidthPt}"/>`);
    }
    const cellDefs = [];
    for (let r = 0; r < tbl.rows.length; r++) {
      const row = tbl.rows[r];
      for (let c = 0; c < colCount; c++) {
        tableCellsExported++;
        const cell = row.cells[c];
        const cellParas = cell && cell.paragraphs.length > 0 ? cell.paragraphs : [];
        const renderedParas = cellParas.length > 0 ? cellParas.map((cp, idx) => renderParagraphRange(cp, idx < cellParas.length - 1)).join("\n") : `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(
          row.isHeader ? pStyleByWordId.get("PS_TableHeader")?.idmlSelf || defaultBodyStyle.idmlSelf : pStyleByWordId.get("PS_TableBody")?.idmlSelf || defaultBodyStyle.idmlSelf
        )}"><CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange></ParagraphStyleRange>`;
        cellDefs.push(
          `        <Cell Self="${tSelf}Cell_${c}_${r}" Name="${c}:${r}" RowSpan="1" ColumnSpan="1" AppliedCellStyle="CellStyle/$ID/[None]" TopInset="4" BottomInset="4" LeftInset="5" RightInset="5">
${renderedParas}
        </Cell>`
        );
      }
    }
    const trailing = emitTrailingBr ? "<Br/>" : "";
    return `    <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]">
        <Table Self="${tSelf}" HeaderRowCount="${headerRows}" BodyRowCount="${bodyRows}" FooterRowCount="0" ColumnCount="${colCount}" AppliedTableStyle="TableStyle/$ID/[Basic Table]" TableDirection="RightToLeftDirection">
${rowDefs.join("\n")}
${colDefs.join("\n")}
${cellDefs.join("\n")}
        </Table>${trailing}
      </CharacterStyleRange>
    </ParagraphStyleRange>`;
  };
  const fragments = [];
  let tableCounter = 0;
  for (let i = 0; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const isLast = i === bodyNodes.length - 1;
    if (node.kind === "paragraph") {
      fragments.push(renderParagraphRange(node, !isLast));
    } else {
      fragments.push(renderTableBlock(node, ++tableCounter, !isLast));
    }
  }
  if (fragments.length === 0) {
    fragments.push(
      `    <ParagraphStyleRange AppliedParagraphStyle="${escapeXml(defaultBodyStyle.idmlSelf)}">
      <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content></Content></CharacterStyleRange>
    </ParagraphStyleRange>`
    );
  }
  const rtlDirection = paragraphsExported === 0 ? true : rtlParagraphs >= paragraphsExported * 0.3;
  const storyDir = rtlDirection ? "RightToLeftDirection" : "LeftToRightDirection";
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<idPkg:Story xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">
  <Story Self="u200" AppliedTOCStyle="n" UserText="true" IsEndnoteStory="false" TrackChanges="false" StoryTitle="${escapeXml(storyTitle || "MainStory")}" AppliedNamedGrid="n">
    <StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="${storyDir}"/>
    <InCopyExportOption IncludeGraphicProxies="true" IncludeAllResources="false"/>
${fragments.join("\n")}
  </Story>
</idPkg:Story>`;
  return {
    xml,
    paragraphsExported,
    characterRunsExported,
    underlineRunsExported,
    quranParagraphsExported,
    tablesExported,
    tableCellsExported,
    rtlDirection
  };
}
async function buildIdmlFromStyledDocx(styledDocxBuffer, options = {}) {
  const docxZip = await JSZip4.loadAsync(styledDocxBuffer);
  const docFile = docxZip.file("word/document.xml");
  if (!docFile) {
    throw new Error("\u0645\u0644\u0641 Word \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: \u062A\u0639\u0630\u0631 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 word/document.xml \u0644\u062A\u0635\u062F\u064A\u0631 IDML.");
  }
  const documentXml = await docFile.async("string");
  const resolved = await resolveIdmlStyles(options);
  const bodyNodes = parseDocumentBodyNodes(documentXml);
  const colorSet = /* @__PURE__ */ new Set();
  const fontSet = /* @__PURE__ */ new Set();
  for (const ps of resolved.paragraphStyles) {
    colorSet.add(ps.colorHex);
    if (ps.shadingHex) colorSet.add(ps.shadingHex);
    if (ps.borderBottomHex) colorSet.add(ps.borderBottomHex);
    fontSet.add(ps.fontArabic);
    fontSet.add(ps.fontLatin);
  }
  for (const cs of resolved.characterStyles) {
    if (cs.colorHex) colorSet.add(cs.colorHex);
    fontSet.add(cs.fontArabic);
    fontSet.add(cs.fontLatin);
  }
  const docName = (options.documentName || "Styled_Arabic_Document").trim();
  const storyResult = buildStoryXml(
    bodyNodes,
    resolved.pStyleByWordId,
    resolved.cStyleByWordId,
    resolved.defaultBodyStyle,
    resolved.underlineCharStyle,
    resolved.pageFormat,
    docName
  );
  const idmlZip = new JSZip4();
  idmlZip.file("mimetype", IDML_MIMETYPE, { compression: "STORE" });
  idmlZip.file("META-INF/container.xml", buildContainerXml(), { compression: "DEFLATE" });
  idmlZip.file("designmap.xml", buildDesignMapXml(docName), { compression: "DEFLATE" });
  idmlZip.file("Resources/Graphic.xml", buildGraphicXml(colorSet), { compression: "DEFLATE" });
  idmlZip.file("Resources/Fonts.xml", buildFontsXml(fontSet), { compression: "DEFLATE" });
  idmlZip.file(
    "Resources/Styles.xml",
    buildStylesXml(
      resolved.paragraphStyles,
      resolved.characterStyles,
      resolved.defaultBodyStyle
    ),
    { compression: "DEFLATE" }
  );
  idmlZip.file("Resources/Preferences.xml", buildPreferencesXml(resolved.pageFormat), {
    compression: "DEFLATE"
  });
  idmlZip.file("MasterSpreads/MasterSpread_u101.xml", buildMasterSpreadXml(resolved.pageFormat), {
    compression: "DEFLATE"
  });
  idmlZip.file("Spreads/Spread_u100.xml", buildSpreadXml(resolved.pageFormat), {
    compression: "DEFLATE"
  });
  idmlZip.file("XML/Tags.xml", buildTagsXml(), { compression: "DEFLATE" });
  idmlZip.file("XML/BackingStory.xml", buildBackingStoryXml(), { compression: "DEFLATE" });
  idmlZip.file("Stories/Story_u200.xml", storyResult.xml, { compression: "DEFLATE" });
  const idmlBuffer = await idmlZip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  const geom = getPageGeometryPt(resolved.pageFormat);
  const idmlStats = {
    pageFormat: resolved.pageFormat,
    pageWidthPt: geom.width,
    pageHeightPt: geom.height,
    paragraphStylesDefined: resolved.paragraphStyles.length,
    characterStylesDefined: resolved.characterStyles.length,
    colorSwatchesDefined: colorSet.size + 4,
    fontFamiliesDefined: fontSet.size,
    paragraphsExported: storyResult.paragraphsExported,
    characterRunsExported: storyResult.characterRunsExported,
    underlineRunsExported: storyResult.underlineRunsExported,
    quranParagraphsExported: storyResult.quranParagraphsExported,
    tablesExported: storyResult.tablesExported,
    tableCellsExported: storyResult.tableCellsExported,
    rtlDirection: storyResult.rtlDirection
  };
  return { idmlBuffer, idmlStats };
}

// shared/safeZipCore.ts
import JSZip5 from "jszip";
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
  const zip = await JSZip5.loadAsync(bytes);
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

// shared/docxPublishWorkbenchCore.ts
function buildParagraphDiffFromAnalyses(before, after, maxEntries = 120) {
  const totalCompared = Math.max(before.blocks.length, after.blocks.length);
  let changedCount = 0;
  let textChangedCount = 0;
  let styleChangedCount = 0;
  let unchangedCount = 0;
  const changedEntries = [];
  const sampleUnchanged = [];
  for (let i = 0; i < totalCompared; i++) {
    const b = before.blocks[i];
    const a = after.blocks[i];
    const beforeText = (b?.text || "").trim();
    const afterText = (a?.text || "").trim();
    const beforeStyleId = b?.existingStyleId || null;
    const afterStyleId = a?.existingStyleId || null;
    const textChanged = beforeText !== afterText;
    const styleChanged = (beforeStyleId || "") !== (afterStyleId || "");
    let kind = "unchanged";
    if (textChanged && styleChanged) {
      kind = "both_changed";
      changedCount++;
      textChangedCount++;
      styleChangedCount++;
    } else if (textChanged) {
      kind = "text_changed";
      changedCount++;
      textChangedCount++;
    } else if (styleChanged) {
      kind = "style_changed";
      changedCount++;
      styleChangedCount++;
    } else {
      unchangedCount++;
    }
    const entry = {
      index: i,
      kind,
      beforeText: beforeText.slice(0, 320),
      afterText: afterText.slice(0, 320),
      beforeStyleId,
      afterStyleId,
      beforeRole: b?.detectedRole,
      afterRole: a?.detectedRole,
      hasQuran: Boolean(a?.hasQuran || b?.hasQuran),
      hasUnderline: Boolean(a?.hasUnderline || b?.hasUnderline)
    };
    if (kind !== "unchanged") {
      if (changedEntries.length < maxEntries) {
        changedEntries.push(entry);
      }
    } else if (sampleUnchanged.length < 20) {
      sampleUnchanged.push(entry);
    }
  }
  const remaining = Math.max(0, maxEntries - changedEntries.length);
  const combined = [...changedEntries, ...sampleUnchanged.slice(0, remaining)].sort(
    (x, y) => x.index - y.index
  );
  return {
    totalCompared,
    changedCount,
    textChangedCount,
    styleChangedCount,
    unchangedCount,
    truncated: changedCount > maxEntries,
    entries: combined
  };
}
async function autoFixDocxPrePublish(docxBuffer, options = {}) {
  await loadSafeZip(docxBuffer);
  const [beforeAudit, beforeAnalysis] = await Promise.all([
    auditDocxPrePublish(docxBuffer),
    analyzeDocxForStyling(docxBuffer)
  ]);
  const actionsTaken = [];
  let workingBuffer = docxBuffer;
  const doubleNumberCheck = beforeAudit.checks.find((c) => c.id === "double_numbering");
  const shouldFixNumbering = options.fixNumbering === true || options.fixNumbering !== false && Boolean(doubleNumberCheck && doubleNumberCheck.status !== "pass");
  if (shouldFixNumbering) {
    try {
      const cleanBp = createPresetBlueprint("fix_anomalies_only");
      cleanBp.hygiene.fixDoublePrefixes = true;
      cleanBp.hygiene.removeFloatingOrphanQuestions = true;
      cleanBp.hygiene.repairBrokenChoiceSequences = true;
      cleanBp.hygiene.stripWordAutoLists = false;
      const numResult = await applyCustomNumberingBlueprintToDocx(workingBuffer, cleanBp);
      if (numResult && numResult.buffer && numResult.buffer.byteLength > 0) {
        workingBuffer = numResult.buffer;
        const fixedNumCount = numResult.changes?.length || 0;
        if (fixedNumCount > 0) {
          actionsTaken.push({
            id: "numbering_hygiene",
            labelArabic: "\u0625\u0635\u0644\u0627\u062D \u0627\u0644\u062A\u0631\u0642\u064A\u0645 \u0627\u0644\u0645\u0632\u062F\u0648\u062C \u0648\u0627\u0644\u0634\u0648\u0627\u0630 \u0627\u0644\u0631\u0642\u0645\u064A\u0629",
            count: fixedNumCount
          });
        }
      }
    } catch {
    }
  }
  const styleResult = await applyDesignerStylesToDocx(workingBuffer, {
    ...options,
    cleanDirectFormatting: options.cleanDirectFormatting !== false
  });
  workingBuffer = styleResult.buffer;
  if (styleResult.stats.styledParagraphs > 0) {
    actionsTaken.push({
      id: "named_styles_injected",
      labelArabic: "\u062A\u0637\u0628\u064A\u0642 \u0633\u062A\u0627\u064A\u0644\u0627\u062A Word \u0648 InDesign \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629",
      count: styleResult.stats.styledParagraphs
    });
  }
  if (styleResult.stats.directOverridesCleaned > 0) {
    actionsTaken.push({
      id: "direct_overrides_cleaned",
      labelArabic: "\u062A\u0646\u0638\u064A\u0641 \u0627\u0644\u062A\u0646\u0633\u064A\u0642\u0627\u062A \u0627\u0644\u064A\u062F\u0648\u064A\u0629 \u0627\u0644\u0645\u062A\u0639\u0627\u0631\u0636\u0629",
      count: styleResult.stats.directOverridesCleaned
    });
  }
  if (styleResult.stats.characterRunsTagged > 0) {
    actionsTaken.push({
      id: "character_styles_tagged",
      labelArabic: "\u0648\u0633\u0645 \u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u062D\u0631\u0648\u0641 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629 / \u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629 / \u0627\u0644\u062A\u0633\u0637\u064A\u0631)",
      count: styleResult.stats.characterRunsTagged
    });
  }
  if (styleResult.stats.underlineRunsPreserved > 0) {
    actionsTaken.push({
      id: "underlines_preserved",
      labelArabic: "\u062D\u0645\u0627\u064A\u0629 \u062E\u0637\u0648\u0637 \u0627\u0644\u0625\u0639\u0631\u0627\u0628 \u0627\u0644\u0633\u0641\u0644\u064A\u0629",
      count: styleResult.stats.underlineRunsPreserved
    });
  }
  const [afterAudit, afterAnalysis] = await Promise.all([
    auditDocxPrePublish(workingBuffer),
    analyzeDocxForStyling(workingBuffer)
  ]);
  const diff = buildParagraphDiffFromAnalyses(beforeAnalysis, afterAnalysis);
  return {
    fixedDocxBuffer: workingBuffer,
    beforeAudit,
    afterAudit,
    beforeAnalysis,
    afterAnalysis,
    styleResult,
    diff,
    actionsTaken,
    readinessDelta: afterAudit.readinessPercent - beforeAudit.readinessPercent
  };
}
function decodeAttr(val) {
  return val.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}="([^"]*)"`);
  const m = tag.match(re);
  return m ? decodeAttr(m[1]) : null;
}
function rgbTripletToHex(rgb) {
  if (!rgb) return null;
  const parts = rgb.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return "#" + parts.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function swatchSelfToHex(swatchRef, swatchMap) {
  if (!swatchRef) return null;
  if (swatchMap.has(swatchRef)) return swatchMap.get(swatchRef) || null;
  const hexMatch = swatchRef.match(/Hex_([0-9A-Fa-f]{6})$/);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;
  if (swatchRef === "Color/Black") return "#000000";
  if (swatchRef === "Color/Paper") return "#FFFFFF";
  return null;
}
async function inspectIdmlPackage(idmlBuffer) {
  const zip = await loadSafeZip(idmlBuffer);
  const entryNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  const [
    mimetypeRaw,
    containerXml,
    designMapXml,
    graphicXml,
    fontsXml,
    stylesXml,
    preferencesXml,
    storyXml
  ] = await Promise.all([
    readSafeZipEntryText(zip, "mimetype"),
    readSafeZipEntryText(zip, "META-INF/container.xml"),
    readSafeZipEntryText(zip, "designmap.xml"),
    readSafeZipEntryText(zip, "Resources/Graphic.xml"),
    readSafeZipEntryText(zip, "Resources/Fonts.xml"),
    readSafeZipEntryText(zip, "Resources/Styles.xml"),
    readSafeZipEntryText(zip, "Resources/Preferences.xml"),
    readSafeZipEntryText(zip, "Stories/Story_u200.xml")
  ]);
  const mimetypeValid = Boolean(mimetypeRaw && mimetypeRaw.trim() === IDML_MIMETYPE);
  const documentName = designMapXml ? getAttr(designMapXml, "Name") || "document" : "document";
  let pageWidthPt = 595.276;
  let pageHeightPt = 841.89;
  let marginPt = 56.693;
  let pageBinding = "RightToLeft";
  let storyDirection = "RightToLeftDirection";
  if (preferencesXml) {
    const docPref = preferencesXml.match(/<DocumentPreference\b[^>]*\/>/)?.[0] || "";
    const marginPref = preferencesXml.match(/<MarginPreference\b[^>]*\/>/)?.[0] || "";
    const storyPref = preferencesXml.match(/<StoryPreference\b[^>]*\/>/)?.[0] || "";
    pageWidthPt = Number(getAttr(docPref, "PageWidth") || pageWidthPt);
    pageHeightPt = Number(getAttr(docPref, "PageHeight") || pageHeightPt);
    marginPt = Number(getAttr(marginPref, "Top") || marginPt);
    pageBinding = getAttr(docPref, "PageBinding") || pageBinding;
    storyDirection = getAttr(storyPref, "StoryDirection") || storyDirection;
  }
  const pageWidthMm = Math.round(pageWidthPt * 25.4 / 72);
  const pageHeightMm = Math.round(pageHeightPt * 25.4 / 72);
  const pageFormat = Math.abs(pageWidthMm - 210) <= 3 && Math.abs(pageHeightMm - 297) <= 3 ? "A4" : Math.abs(pageWidthMm - 176) <= 3 && Math.abs(pageHeightMm - 250) <= 3 ? "B5" : "custom";
  const colorSwatches = [];
  const swatchHexMap = /* @__PURE__ */ new Map();
  if (graphicXml) {
    const colorRe = /<Color\b[^>]*\/>/g;
    let m;
    while ((m = colorRe.exec(graphicXml)) !== null) {
      const tag = m[0];
      const self = getAttr(tag, "Self") || "";
      const name = getAttr(tag, "Name") || self;
      const space = getAttr(tag, "Space") || "RGB";
      const rgbValue = getAttr(tag, "ColorValue") || "";
      const hex = space.toUpperCase() === "RGB" ? rgbTripletToHex(rgbValue) : null;
      swatchHexMap.set(self, hex);
      colorSwatches.push({ name, space, rgbValue, hex });
    }
  }
  const fontFamilies = [];
  if (fontsXml) {
    const fontRe = /<FontFamily\b[^>]*>/g;
    let m;
    while ((m = fontRe.exec(fontsXml)) !== null) {
      const name = getAttr(m[0], "Name");
      if (name && !fontFamilies.includes(name)) {
        fontFamilies.push(name);
      }
    }
  }
  const pStyleUsage = /* @__PURE__ */ new Map();
  const cStyleUsage = /* @__PURE__ */ new Map();
  let paragraphsCount = 0;
  let characterRangesCount = 0;
  let underlineRangesCount = 0;
  let quranParagraphsCount = 0;
  let tablesCount = 0;
  let tableCellsCount = 0;
  if (storyXml) {
    const pRangeRe = /<ParagraphStyleRange\b[^>]*AppliedParagraphStyle="([^"]+)"[^>]*>([\s\S]*?)<\/ParagraphStyleRange>/g;
    let pm;
    while ((pm = pRangeRe.exec(storyXml)) !== null) {
      const pSelf = decodeAttr(pm[1]);
      paragraphsCount++;
      pStyleUsage.set(pSelf, (pStyleUsage.get(pSelf) || 0) + 1);
      if (/﴿[^﴾]+﴾/.test(pm[2])) {
        quranParagraphsCount++;
      }
    }
    const cRangeRe = /<CharacterStyleRange\b[^>]*AppliedCharacterStyle="([^"]+)"[^>]*>/g;
    let cm;
    while ((cm = cRangeRe.exec(storyXml)) !== null) {
      const cSelf = decodeAttr(cm[1]);
      characterRangesCount++;
      cStyleUsage.set(cSelf, (cStyleUsage.get(cSelf) || 0) + 1);
    }
    tablesCount = (storyXml.match(/<Table\b[^>]*>/g) || []).length;
    tableCellsCount = (storyXml.match(/<Cell\b[^>]*>/g) || []).length;
  }
  const paragraphStyles = [];
  let composerVerified = false;
  if (stylesXml) {
    const pDefRe = /<ParagraphStyle\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ParagraphStyle>)/g;
    let m;
    while ((m = pDefRe.exec(stylesXml)) !== null) {
      const openTag = `<ParagraphStyle ${m[1]}>`;
      const inner = m[2] || "";
      const self = getAttr(openTag, "Self") || "";
      const name = getAttr(openTag, "Name") || self;
      if (name.startsWith("$ID/")) continue;
      const fontMatch = inner.match(/<AppliedFont\b[^>]*>([\s\S]*?)<\/AppliedFont>/);
      const leadingMatch = inner.match(/<Leading\b[^>]*>([\s\S]*?)<\/Leading>/);
      const composer = getAttr(openTag, "Composer") || "";
      if (composer.includes("HL Composer")) composerVerified = true;
      paragraphStyles.push({
        name,
        self,
        fontFamily: fontMatch ? decodeAttr(fontMatch[1].trim()) : "Amiri",
        fontStyle: getAttr(openTag, "FontStyle") || "Regular",
        pointSize: Number(getAttr(openTag, "PointSize") || 12),
        leadingPt: leadingMatch ? Number(leadingMatch[1].trim()) : null,
        alignment: getAttr(openTag, "Justification") || "RightAlign",
        direction: getAttr(openTag, "ParagraphDirection") || "RightToLeftDirection",
        fillColorHex: swatchSelfToHex(getAttr(openTag, "FillColor"), swatchHexMap),
        shadingHex: swatchSelfToHex(getAttr(openTag, "ParagraphShadingColor"), swatchHexMap),
        usageCount: pStyleUsage.get(self) || 0
      });
    }
  }
  const characterStyles = [];
  if (stylesXml) {
    const cDefRe = /<CharacterStyle\b([^>]*?)(?:\/>|>([\s\S]*?)<\/CharacterStyle>)/g;
    let m;
    while ((m = cDefRe.exec(stylesXml)) !== null) {
      const openTag = `<CharacterStyle ${m[1]}>`;
      const inner = m[2] || "";
      const self = getAttr(openTag, "Self") || "";
      const name = getAttr(openTag, "Name") || self;
      if (name.startsWith("$ID/")) continue;
      const fontMatch = inner.match(/<AppliedFont\b[^>]*>([\s\S]*?)<\/AppliedFont>/);
      const isUnderline = getAttr(openTag, "Underline") === "true";
      const usageCount = cStyleUsage.get(self) || 0;
      if (isUnderline) underlineRangesCount += usageCount;
      characterStyles.push({
        name,
        self,
        fontFamily: fontMatch ? decodeAttr(fontMatch[1].trim()) : "Amiri",
        underline: isUnderline,
        bold: (getAttr(openTag, "FontStyle") || "").includes("Bold"),
        direction: getAttr(openTag, "CharacterDirection") || "RightToLeftDirection",
        fillColorHex: swatchSelfToHex(getAttr(openTag, "FillColor"), swatchHexMap),
        usageCount
      });
    }
  }
  const integrityChecks = [
    {
      id: "mimetype",
      labelArabic: "\u0645\u0639\u0631\u0651\u0641 \u0635\u064A\u063A\u0629 IDML \u0627\u0644\u0642\u064A\u0627\u0633\u064A (mimetype)",
      passed: mimetypeValid,
      detailArabic: mimetypeValid ? "\u0645\u0637\u0627\u0628\u0642 \u0644\u0645\u0639\u064A\u0627\u0631 Adobe InDesign \u0627\u0644\u0631\u0633\u0645\u064A \u0628\u062F\u0648\u0646 \u0636\u063A\u0637." : "\u0645\u0644\u0641 mimetype \u0645\u0641\u0642\u0648\u062F \u0623\u0648 \u0644\u0627 \u064A\u0637\u0627\u0628\u0642 \u0645\u0639\u064A\u0627\u0631 IDML."
    },
    {
      id: "manifest_files",
      labelArabic: "\u0627\u0643\u062A\u0645\u0627\u0644 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u062D\u0632\u0645\u0629 \u0648\u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0623\u0633\u0627\u0633\u064A\u0629",
      passed: Boolean(containerXml && designMapXml && stylesXml && preferencesXml && storyXml),
      detailArabic: containerXml && designMapXml && stylesXml && preferencesXml && storyXml ? `\u062A\u0645 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u062C\u0645\u064A\u0639 \u0645\u0644\u0641\u0627\u062A XML \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629 (${entryNames.length} \u0639\u0646\u0635\u0631\u0627\u064B \u062F\u0627\u062E\u0644 \u0627\u0644\u062D\u0632\u0645\u0629).` : "\u0623\u062D\u062F \u0645\u0644\u0641\u0627\u062A XML \u0627\u0644\u0623\u0633\u0627\u0633\u064A\u0629 \u0645\u0641\u0642\u0648\u062F \u062F\u0627\u062E\u0644 \u0627\u0644\u062D\u0632\u0645\u0629."
    },
    {
      id: "rtl_composer",
      labelArabic: "\u0645\u062D\u0631\u0643 \u0627\u0644\u0644\u063A\u0629 \u0627\u0644\u0639\u0631\u0628\u064A\u0629 (World-Ready Composer & RTL)",
      passed: pageBinding === "RightToLeft" && storyDirection === "RightToLeftDirection" && composerVerified,
      detailArabic: pageBinding === "RightToLeft" && composerVerified ? "\u0645\u0641\u0639\u0651\u0644 \u0628\u0627\u0644\u0643\u0627\u0645\u0644: \u062A\u062C\u0644\u064A\u062F \u0645\u0646 \u0627\u0644\u064A\u0645\u064A\u0646 \u0625\u0644\u0649 \u0627\u0644\u064A\u0633\u0627\u0631 \u0645\u0639 HL Composer." : "\u062A\u062D\u0642\u0642 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u062A\u062C\u0627\u0647 \u0627\u0644\u0642\u0635\u0629 \u0623\u0648 \u0645\u062D\u0631\u0643 \u0627\u0644\u062A\u0634\u0643\u064A\u0644."
    },
    {
      id: "styles_defined",
      labelArabic: "\u062A\u0639\u0631\u064A\u0641 \u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0627\u0644\u0641\u0642\u0631\u0627\u062A \u0648\u0627\u0644\u062D\u0631\u0648\u0641 \u0627\u0644\u0645\u0633\u0645\u0651\u0627\u0629",
      passed: paragraphStyles.length >= 1 && characterStyles.length >= 1,
      detailArabic: `${paragraphStyles.length} \u0633\u062A\u0627\u064A\u0644 \u0641\u0642\u0631\u0629 \u0648 ${characterStyles.length} \u0633\u062A\u0627\u064A\u0644 \u062D\u0631\u0641 \u0645\u0639\u0631\u0651\u0641 \u0648\u062C\u0627\u0647\u0632 \u0644\u0644\u062A\u062D\u0631\u064A\u0631 \u0641\u064A InDesign.`
    },
    {
      id: "fonts_and_colors",
      labelArabic: "\u062A\u0636\u0645\u064A\u0646 \u0642\u0648\u0627\u0626\u0645 \u0627\u0644\u062E\u0637\u0648\u0637 \u0648\u0639\u064A\u0646\u0627\u062A \u0627\u0644\u0623\u0644\u0648\u0627\u0646",
      passed: fontFamilies.length >= 1 && colorSwatches.length >= 4,
      detailArabic: `${fontFamilies.length} \u0639\u0627\u0626\u0644\u0629 \u062E\u0637 \u0648 ${colorSwatches.length} \u0639\u064A\u0646\u0629 \u0644\u0648\u0646 \u0645\u0633\u062C\u0644\u0629 \u0641\u064A Resources.`
    }
  ];
  const valid = integrityChecks.every((c) => c.passed);
  return {
    valid,
    documentName,
    mimetypeValid,
    pageFormat,
    pageWidthPt,
    pageHeightPt,
    pageWidthMm,
    pageHeightMm,
    marginPt,
    pageBinding,
    storyDirection,
    composerVerified,
    paragraphStyles,
    characterStyles,
    colorSwatches,
    fontFamilies,
    storyStats: {
      paragraphsCount,
      characterRangesCount,
      underlineRangesCount,
      quranParagraphsCount,
      tablesCount,
      tableCellsCount
    },
    integrityChecks,
    packageEntriesCount: entryNames.length,
    packageSizeBytes: idmlBuffer.byteLength
  };
}
var MAX_BATCH_EXPORT_FILES = 20;
var MAX_BATCH_TOTAL_BYTES = 80 * 1024 * 1024;

// shared/printProofCore.ts
function getPrintPageGeometry(pageFormat = "B5") {
  if (pageFormat === "A4") {
    return {
      widthMm: 210,
      heightMm: 297,
      innerMarginMm: 22,
      outerMarginMm: 16,
      topMarginMm: 20,
      bottomMarginMm: 20,
      aspectRatio: 210 / 297
    };
  }
  return {
    widthMm: 176,
    heightMm: 250,
    innerMarginMm: 20,
    outerMarginMm: 14,
    topMarginMm: 18,
    bottomMarginMm: 18,
    aspectRatio: 176 / 250
  };
}
function toArabicIndicDigits(value) {
  const digits = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
  return String(Math.max(0, Math.round(value))).split("").map((ch) => {
    const n = Number(ch);
    return Number.isInteger(n) && ch >= "0" && ch <= "9" ? digits[n] : ch;
  }).join("");
}
function sanitizeHexColor3(hex, fallback) {
  const clean = (hex || "").replace(/^#/, "").trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}
function escapeHtml(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function resolveEffectiveSpec(kit, role, overrides) {
  const base = kit.paragraphStyles[role];
  const ov = overrides?.[role];
  if (!ov) return base;
  return {
    ...base,
    styleId: ov.styleId || base.styleId,
    styleName: ov.styleName || base.styleName,
    fontArabic: ov.fontArabic || base.fontArabic,
    fontLatin: ov.fontLatin || base.fontLatin,
    sizePt: ov.sizePt ?? base.sizePt,
    colorHex: sanitizeHexColor3(ov.colorHex, base.colorHex),
    bold: ov.bold ?? base.bold,
    italic: ov.italic ?? base.italic,
    alignment: ov.alignment || base.alignment,
    spaceBeforePt: ov.spaceBeforePt ?? base.spaceBeforePt,
    spaceAfterPt: ov.spaceAfterPt ?? base.spaceAfterPt,
    lineSpacingMultiple: ov.lineSpacingMultiple ?? base.lineSpacingMultiple,
    shadingHex: ov.shadingHex !== void 0 ? ov.shadingHex : base.shadingHex
  };
}
function estimateBlockHeightPt(block, contentWidthMm) {
  const charsPerLine = Math.max(
    18,
    Math.floor(contentWidthMm * 2.835 / Math.max(5.5, block.spec.sizePt * 0.44))
  );
  const textLen = Math.max(1, block.text.trim().length);
  const lineCount = Math.max(1, Math.ceil(textLen / charsPerLine));
  const lineHeightPt = block.spec.sizePt * Math.max(1.15, block.spec.lineSpacingMultiple);
  const extraPadding = block.spec.shadingHex ? 12 : 0;
  return lineCount * lineHeightPt + (block.spec.spaceBeforePt || 0) + (block.spec.spaceAfterPt || 0) + extraPadding;
}
function paginateAnalysisForProof(analysis, options = {}) {
  const pageFormat = options.pageFormat || "B5";
  const kit = getDesignerStyleKit(options.kitId);
  const geometry = getPrintPageGeometry(pageFormat);
  const contentWidthMm = geometry.widthMm - geometry.innerMarginMm - geometry.outerMarginMm;
  const contentHeightPt = (geometry.heightMm - geometry.topMarginMm - geometry.bottomMarginMm) * 2.835 - 32;
  const bookTitle = (options.bookTitle || "\u0645\u0633\u062A\u0646\u062F \u0645\u0646\u0633\u0642 \u0644\u0644\u0637\u0628\u0627\u0639\u0629").trim();
  let activeChapter = (options.chapterTitle || "").trim();
  const startPage = Math.max(1, Math.round(options.startPageNumber || 1));
  const pages = [];
  let currentBlocks = [];
  let usedHeightPt = 0;
  const flushPage = () => {
    if (currentBlocks.length === 0 && pages.length > 0) return;
    const pageNumber = startPage + pages.length;
    const side = pageNumber % 2 === 1 ? "recto_right" : "verso_left";
    const runningHeader = side === "recto_right" ? activeChapter || bookTitle : bookTitle;
    pages.push({
      pageNumber,
      side,
      runningHeader,
      blocks: currentBlocks,
      estimatedFillPercent: Math.min(100, Math.round(usedHeightPt / Math.max(1, contentHeightPt) * 100))
    });
    currentBlocks = [];
    usedHeightPt = 0;
  };
  for (const blk of analysis.blocks) {
    const text = (blk.text || "").trim();
    if (!text) continue;
    const role = options.paragraphRoleOverrides?.[blk.index] || blk.detectedRole;
    const spec = resolveEffectiveSpec(kit, role, options.roleOverrides);
    if (role === "book_title" || role === "unit_heading") {
      activeChapter = text.slice(0, 72);
    }
    const item = {
      index: blk.index,
      text,
      role,
      spec,
      hasUnderline: blk.hasUnderline,
      hasQuran: blk.hasQuran,
      hasPoetry: blk.hasPoetry,
      inTable: blk.inTable
    };
    const estHeight = estimateBlockHeightPt(item, contentWidthMm);
    const isMajorHeading = role === "unit_heading" || role === "book_title";
    if (currentBlocks.length > 0) {
      const minHeadingClearance = spec.keepNext ? 54 : 0;
      const shouldBreak = usedHeightPt + estHeight + minHeadingClearance > contentHeightPt || isMajorHeading && usedHeightPt > contentHeightPt * 0.72;
      if (shouldBreak) {
        flushPage();
      }
    }
    currentBlocks.push(item);
    usedHeightPt += estHeight;
  }
  if (currentBlocks.length > 0 || pages.length === 0) {
    flushPage();
  }
  const spreads = [];
  let cursor = 0;
  while (cursor < pages.length) {
    const rightPage = pages[cursor];
    const leftPage = cursor + 1 < pages.length ? pages[cursor + 1] : null;
    spreads.push({
      spreadNumber: spreads.length + 1,
      rightPage,
      leftPage
    });
    cursor += 2;
  }
  return { geometry, pages, spreads };
}
function mapFontStackCss(fontArabic, fontLatin) {
  const lower = (fontArabic || "").toLowerCase();
  const latin = escapeHtml(fontLatin || "Georgia");
  if (lower.includes("amiri") || lower.includes("traditional") || lower.includes("sakkal")) {
    return `'Amiri', 'Traditional Arabic', '${latin}', serif`;
  }
  if (lower.includes("cairo")) {
    return `'Cairo', 'IBM Plex Sans Arabic', '${latin}', sans-serif`;
  }
  return `'IBM Plex Sans Arabic', 'Cairo', '${latin}', sans-serif`;
}
function renderInlineProofText(block) {
  const safe = escapeHtml(block.text);
  const withQuran = safe.replace(
    /﴿([^﴾]+)﴾/g,
    '<span class="quran-verse">\uFD3F$1\uFD3E</span>'
  );
  if (block.hasUnderline && block.role === "question_stem") {
    return withQuran;
  }
  return withQuran;
}
function generatePrintProofHtml(analysis, options = {}) {
  const pageFormat = options.pageFormat || "B5";
  const showMarginGuides = Boolean(options.showMarginGuides);
  const showCropMarks = Boolean(options.showCropMarks);
  const useArabicDigits = options.arabicPageNumerals !== false;
  const bookTitle = (options.bookTitle || "\u0625\u062B\u0628\u0627\u062A \u0637\u0628\u0627\u0639\u0629").trim();
  const authorLine = (options.authorLine || "").trim();
  const { geometry, pages, spreads } = paginateAnalysisForProof(analysis, options);
  const pageHtmlChunks = pages.map((page) => {
    const isRight = page.side === "recto_right";
    const padRight = isRight ? geometry.innerMarginMm : geometry.outerMarginMm;
    const padLeft = isRight ? geometry.outerMarginMm : geometry.innerMarginMm;
    const pageNumText = useArabicDigits ? toArabicIndicDigits(page.pageNumber) : String(page.pageNumber);
    const blocksHtml = page.blocks.map((b) => {
      const spec = b.spec;
      const color = sanitizeHexColor3(spec.colorHex, "171614");
      const bg = spec.shadingHex ? sanitizeHexColor3(spec.shadingHex, "") : "";
      const borderBottom = spec.borderBottomHex ? `border-bottom: 1px solid #${sanitizeHexColor3(spec.borderBottomHex, "1B4D3E")}; padding-bottom: 3pt;` : "";
      const align = spec.alignment === "both" ? "justify" : spec.alignment;
      const fontFamily = mapFontStackCss(spec.fontArabic, spec.fontLatin);
      const classes = ["proof-block", `role-${b.role}`];
      if (b.hasUnderline) classes.push("has-underline-marker");
      if (b.inTable) classes.push("in-table");
      const styleAttr = [
        `font-family:${fontFamily}`,
        `font-size:${spec.sizePt}pt`,
        `color:#${color}`,
        `font-weight:${spec.bold ? "700" : "400"}`,
        `font-style:${spec.italic ? "italic" : "normal"}`,
        `text-align:${align}`,
        `margin-top:${spec.spaceBeforePt}pt`,
        `margin-bottom:${spec.spaceAfterPt}pt`,
        `line-height:${spec.lineSpacingMultiple}`,
        bg ? `background:#${bg};padding:5pt 8pt;border-radius:2pt;` : "",
        borderBottom
      ].filter(Boolean).join(";");
      return `<p class="${classes.join(" ")}" style="${styleAttr}">${renderInlineProofText(b)}</p>`;
    }).join("\n");
    const cropMarksHtml = showCropMarks ? `<span class="crop crop-tl"></span><span class="crop crop-tr"></span><span class="crop crop-bl"></span><span class="crop crop-br"></span>` : "";
    return `
      <section class="proof-page ${isRight ? "recto" : "verso"} ${showMarginGuides ? "show-guides" : ""}"
        style="width:${geometry.widthMm}mm;height:${geometry.heightMm}mm;padding:${geometry.topMarginMm}mm ${padRight}mm ${geometry.bottomMarginMm}mm ${padLeft}mm;">
        ${cropMarksHtml}
        <header class="running-header">
          <span>${escapeHtml(page.runningHeader)}</span>
          <span class="header-meta">${escapeHtml(pageFormat)}${authorLine ? ` \xB7 ${escapeHtml(authorLine)}` : ""}</span>
        </header>
        <div class="page-body ${showMarginGuides ? "body-guide" : ""}">
          ${blocksHtml || '<p class="empty-note">\u2014 \u0635\u0641\u062D\u0629 \u0641\u0627\u0631\u063A\u0629 \u2014</p>'}
        </div>
        <footer class="running-footer">
          <span class="page-num">${pageNumText}</span>
        </footer>
      </section>`;
  });
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>\u0625\u062B\u0628\u0627\u062A \u0637\u0628\u0627\u0639\u0629 \u2014 ${escapeHtml(bookTitle)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
    :root {
      color-scheme: light;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: #E8E3D9;
      color: #171614;
      font-family: 'Amiri', 'IBM Plex Sans Arabic', serif;
      direction: rtl;
    }
    .proof-toolbar {
      max-width: 960px;
      margin: 0 auto 18px;
      padding: 12px 18px;
      background: #171614;
      color: #F6F4EF;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 13px;
    }
    .proof-toolbar button {
      background: #1B4D3E;
      color: #F6F4EF;
      border: 1px solid rgba(255,255,255,0.2);
      padding: 7px 14px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .proof-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
    }
    .proof-page {
      position: relative;
      background: #FFFFFF;
      box-shadow: 0 10px 30px rgba(23,22,20,0.14);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .proof-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .running-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 0.5pt solid #D8D1C6;
      padding-bottom: 4pt;
      margin-bottom: 8pt;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 7.5pt;
      color: #6E685F;
    }
    .header-meta { font-size: 7pt; opacity: 0.8; }
    .page-body {
      flex: 1;
      overflow: hidden;
    }
    .body-guide {
      outline: 0.5pt dashed rgba(27, 77, 62, 0.45);
    }
    .proof-block {
      margin-left: 0;
      margin-right: 0;
      word-break: break-word;
    }
    .quran-verse {
      font-family: 'Amiri', 'Traditional Arabic', serif;
      color: #1B4D3E;
      font-weight: 700;
    }
    .in-table {
      border-right: 2pt solid #C8C0B4;
      padding-right: 6pt;
    }
    .has-underline-marker {
      border-bottom: 0.5pt dotted rgba(159, 43, 29, 0.45);
    }
    .running-footer {
      border-top: 0.5pt solid #D8D1C6;
      padding-top: 4pt;
      margin-top: 8pt;
      text-align: center;
      font-family: 'IBM Plex Sans Arabic', sans-serif;
      font-size: 8.5pt;
      color: #56514A;
      font-variant-numeric: tabular-nums;
    }
    .crop {
      position: absolute;
      width: 10px;
      height: 10px;
      pointer-events: none;
    }
    .crop-tl { top: 4mm; left: 4mm; border-top: 0.6pt solid #9F2B1D; border-left: 0.6pt solid #9F2B1D; }
    .crop-tr { top: 4mm; right: 4mm; border-top: 0.6pt solid #9F2B1D; border-right: 0.6pt solid #9F2B1D; }
    .crop-bl { bottom: 4mm; left: 4mm; border-bottom: 0.6pt solid #9F2B1D; border-left: 0.6pt solid #9F2B1D; }
    .crop-br { bottom: 4mm; right: 4mm; border-bottom: 0.6pt solid #9F2B1D; border-right: 0.6pt solid #9F2B1D; }
    .empty-note { color: #8A8378; text-align: center; font-size: 10pt; margin-top: 40pt; }
    @page {
      size: ${geometry.widthMm}mm ${geometry.heightMm}mm;
      margin: 0;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .proof-toolbar { display: none !important; }
      .proof-stack { gap: 0; }
      .proof-page { box-shadow: none; margin: 0; }
    }
  </style>
</head>
<body>
  <div class="proof-toolbar">
    <div>
      <strong>${escapeHtml(bookTitle)}</strong>
      <span> \xB7 ${toArabicIndicDigits(pages.length)} \u0635\u0641\u062D\u0629 (${toArabicIndicDigits(spreads.length)} \u0645\u0648\u0627\u062C\u0647\u0629) \xB7 \u0645\u0642\u0627\u0633 ${escapeHtml(pageFormat)}</span>
    </div>
    <button onclick="window.print()">\u0637\u0628\u0627\u0639\u0629 / \u062D\u0641\u0638 \u0643\u0640 PDF</button>
  </div>
  <main class="proof-stack">
    ${pageHtmlChunks.join("\n")}
  </main>
</body>
</html>`;
  return {
    html,
    pageCount: pages.length,
    spreadCount: spreads.length,
    pageFormat
  };
}

// shared/bookFactoryCore.ts
function sanitizeSafeSegment(raw, fallback) {
  const cleaned = String(raw || "").replace(/\.(docx|dotx|pdf|md|txt|idml|zip)$/i, "").replace(/[\\/:*?"<>|]+/g, "_").replace(/\.{2,}/g, "_").trim().slice(0, 72);
  return cleaned || fallback;
}
async function runBookFactoryPipeline(files, options = {}) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("\u064A\u0631\u062C\u0649 \u0625\u0636\u0627\u0641\u0629 \u0641\u0635\u0644 \u0648\u0627\u062D\u062F \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644 \u0644\u062A\u0634\u063A\u064A\u0644 \u0645\u0635\u0646\u0639 \u0627\u0644\u0643\u062A\u0627\u0628.");
  }
  if (files.length > MAX_BATCH_EXPORT_FILES) {
    throw new Error(`\u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649 \u0644\u0645\u0635\u0646\u0639 \u0627\u0644\u0643\u062A\u0627\u0628 \u0647\u0648 ${MAX_BATCH_EXPORT_FILES} \u0641\u0635\u0644\u0627\u064B \u0641\u064A \u0627\u0644\u062D\u0632\u0645\u0629 \u0627\u0644\u0648\u0627\u062D\u062F\u0629.`);
  }
  let totalBytes = 0;
  for (const file of files) {
    if (!file?.docxBuffer || file.docxBuffer.byteLength === 0) {
      throw new Error(`\u0645\u0644\u0641 \u0641\u0627\u0631\u063A \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: ${file?.fileName || "\u0628\u062F\u0648\u0646 \u0627\u0633\u0645"}`);
    }
    totalBytes += file.docxBuffer.byteLength;
    if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
      throw new Error("\u0625\u062C\u0645\u0627\u0644\u064A \u062D\u062C\u0645 \u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0643\u062A\u0627\u0628 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D (80 \u0645\u064A\u062C\u0627\u0628\u0627\u064A\u062A).");
    }
  }
  const kit = getDesignerStyleKit(options.kitId);
  const pageFormat = options.pageFormat || kit.pageFormat;
  const bookTitle = (options.bookTitle || kit.nameArabic || "\u0645\u0634\u0631\u0648\u0639 \u0643\u062A\u0627\u0628").trim().slice(0, 120);
  const includePrintProof = options.includePrintProof !== false;
  const archive = new JSZip7();
  const chapters = [];
  const usedNames = /* @__PURE__ */ new Set();
  let totalParagraphs = 0;
  let totalProofPages = 0;
  let sumBefore = 0;
  let sumAfter = 0;
  let runningPageCursor = 1;
  let firstProofHtml;
  for (let i = 0; i < files.length; i++) {
    const entry = files[i];
    await loadSafeZip(entry.docxBuffer);
    let base = sanitizeSafeSegment(entry.fileName, `chapter_${i + 1}`);
    if (usedNames.has(base)) {
      base = `${base}_${i + 1}`;
    }
    usedNames.add(base);
    const chapterPrefix = String(i + 1).padStart(2, "0");
    const styledDocxPath = `word/${chapterPrefix}_${base}_styled.docx`;
    const idmlPath = `indesign/${chapterPrefix}_${base}.idml`;
    const proofHtmlPath = `proof/${chapterPrefix}_${base}_proof.html`;
    const autoFixed = await autoFixDocxPrePublish(entry.docxBuffer, {
      kitId: kit.id,
      targetApp: options.targetApp || "both",
      pageFormat,
      cleanDirectFormatting: options.cleanDirectFormatting ?? true,
      fixNumbering: options.fixNumbering,
      roleOverrides: options.roleOverrides,
      paragraphRoleOverrides: options.paragraphRoleOverrides,
      templateBuffer: options.templateBuffer,
      templateRoleMap: options.templateRoleMap
    });
    archive.file(styledDocxPath, autoFixed.fixedDocxBuffer);
    const idmlOut = await buildIdmlFromStyledDocx(
      autoFixed.fixedDocxBuffer,
      {
        documentName: `${base}.docx`,
        pageFormat,
        kitId: kit.id,
        roleOverrides: options.roleOverrides,
        templateBuffer: options.templateBuffer,
        templateRoleMap: options.templateRoleMap,
        templateCharRoleMap: options.templateCharRoleMap
      }
    );
    archive.file(idmlPath, idmlOut.idmlBuffer);
    const idmlInspection = await inspectIdmlPackage(idmlOut.idmlBuffer);
    const afterAnalysis = await analyzeDocxForStyling(autoFixed.fixedDocxBuffer);
    let chapterProofPages = 0;
    if (includePrintProof) {
      const proof = generatePrintProofHtml(afterAnalysis, {
        bookTitle,
        chapterTitle: entry.fileName.replace(/\.(docx|dotx|pdf|md)$/i, ""),
        authorLine: options.authorLine,
        pageFormat,
        kitId: kit.id,
        showMarginGuides: options.showMarginGuides ?? true,
        showCropMarks: options.showCropMarks ?? true,
        startPageNumber: runningPageCursor,
        roleOverrides: options.roleOverrides
      });
      archive.file(proofHtmlPath, proof.html);
      chapterProofPages = proof.pageCount;
      runningPageCursor += proof.pageCount;
      if (!firstProofHtml) firstProofHtml = proof.html;
    }
    const chapterReport = {
      fileName: entry.fileName,
      title: entry.fileName.replace(/\.(docx|dotx|pdf|md)$/i, ""),
      styledDocxPath,
      idmlPath,
      proofHtmlPath: includePrintProof ? proofHtmlPath : "",
      paragraphsCount: autoFixed.afterAnalysis.nonEmptyParagraphs,
      styledParagraphs: autoFixed.styleResult.stats.styledParagraphs,
      underlineRunsPreserved: autoFixed.afterAnalysis.underlineRunsCount,
      quranParagraphsCount: autoFixed.afterAnalysis.quranParagraphsCount,
      beforeReadinessPercent: autoFixed.beforeAudit.readinessPercent,
      afterReadinessPercent: autoFixed.afterAudit.readinessPercent,
      readinessDelta: autoFixed.readinessDelta,
      readinessStatus: autoFixed.afterAudit.readinessStatus,
      actionsTakenCount: autoFixed.actionsTaken.length,
      idmlValid: idmlInspection.integrityChecks.every((c) => c.passed),
      idmlParagraphStylesCount: idmlInspection.paragraphStyles.length,
      idmlCharacterStylesCount: idmlInspection.characterStyles.length,
      estimatedProofPages: chapterProofPages
    };
    chapters.push(chapterReport);
    totalParagraphs += chapterReport.paragraphsCount;
    totalProofPages += chapterProofPages;
    sumBefore += chapterReport.beforeReadinessPercent;
    sumAfter += chapterReport.afterReadinessPercent;
  }
  const avgBefore = Math.round(sumBefore / chapters.length);
  const avgAfter = Math.round(sumAfter / chapters.length);
  const generatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const qaManifest = {
    bookTitle,
    authorLine: options.authorLine || null,
    kitId: kit.id,
    kitNameArabic: kit.nameArabic,
    pageFormat,
    chaptersCount: chapters.length,
    totalParagraphs,
    totalProofPages,
    avgBeforeReadinessPercent: avgBefore,
    avgAfterReadinessPercent: avgAfter,
    avgReadinessDelta: avgAfter - avgBefore,
    generatedAt,
    chapters
  };
  archive.file("BOOK_FACTORY_REPORT.json", JSON.stringify(qaManifest, null, 2));
  const readmeLines = [
    `\u062D\u0632\u0645\u0629 \u0645\u0635\u0646\u0639 \u0627\u0644\u0643\u062A\u0627\u0628 \u2014 ${bookTitle}`,
    `\u0627\u0644\u0642\u0627\u0644\u0628 \u0627\u0644\u0645\u0637\u0628\u0642: ${kit.nameArabic} (${kit.id})`,
    `\u0645\u0642\u0627\u0633 \u0627\u0644\u0635\u0641\u062D\u0629: ${pageFormat}`,
    `\u0639\u062F\u062F \u0627\u0644\u0641\u0635\u0648\u0644: ${chapters.length}`,
    `\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0641\u0642\u0631\u0627\u062A: ${totalParagraphs}`,
    `\u0645\u062A\u0648\u0633\u0637 \u0627\u0644\u062C\u0627\u0647\u0632\u064A\u0629 \u0642\u0628\u0644 \u2190 \u0628\u0639\u062F: ${avgBefore}% \u2190 ${avgAfter}% (${avgAfter - avgBefore >= 0 ? "+" : ""}${avgAfter - avgBefore}%)`,
    `\u0625\u062C\u0645\u0627\u0644\u064A \u0635\u0641\u062D\u0627\u062A \u0625\u062B\u0628\u0627\u062A \u0627\u0644\u0637\u0628\u0627\u0639\u0629: ${totalProofPages}`,
    "",
    "\u0645\u062D\u062A\u0648\u064A\u0627\u062A \u0627\u0644\u062D\u0632\u0645\u0629:",
    "- word/      \u0645\u0644\u0641\u0627\u062A Word (.docx) \u0645\u0646\u0633\u0642\u0629 \u0628\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0641\u0642\u0631\u0627\u062A \u0648\u062D\u0631\u0648\u0641 \u062D\u0642\u064A\u0642\u064A\u0629 \u0628\u0639\u062F \u0625\u0635\u0644\u0627\u062D \u0627\u0644\u062A\u0631\u0642\u064A\u0645",
    "- indesign/  \u062D\u0632\u0645 Adobe InDesign (.idml) \u0645\u0637\u0627\u0628\u0642\u0629 \u0644\u0646\u0641\u0633 \u0627\u0644\u0633\u062A\u0627\u064A\u0644\u0627\u062A \u0648\u0627\u0644\u0647\u0648\u0627\u0645\u0634",
    "- proof/     \u0645\u0644\u0641\u0627\u062A \u0625\u062B\u0628\u0627\u062A \u0637\u0628\u0627\u0639\u0629 HTML \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062D\u0641\u0638 \u0645\u0628\u0627\u0634\u0631\u0629 \u0643\u0640 PDF \u0644\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0642\u0628\u0644 \u0627\u0644\u0645\u0637\u0628\u0639\u0629",
    "- BOOK_FACTORY_REPORT.json  \u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642 \u0627\u0644\u0643\u0627\u0645\u0644 \u0644\u0643\u0644 \u0641\u0635\u0644"
  ];
  archive.file("README_AR.txt", readmeLines.join("\n"));
  const zipBuffer = await archive.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  return {
    zipBuffer,
    bookTitle,
    kitId: kit.id,
    kitNameArabic: kit.nameArabic,
    pageFormat,
    chaptersCount: chapters.length,
    totalParagraphs,
    totalProofPages,
    avgBeforeReadinessPercent: avgBefore,
    avgAfterReadinessPercent: avgAfter,
    avgReadinessDelta: avgAfter - avgBefore,
    chapters,
    combinedProofHtml: firstProofHtml,
    generatedAt
  };
}
export {
  runBookFactoryPipeline
};
