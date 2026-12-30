// shared/docxStylingCore.ts
import JSZip from "jszip";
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
function sanitizeHexColor(hex, fallback) {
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
    colorHex: sanitizeHexColor(ov.colorHex, base.colorHex),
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
      const color = sanitizeHexColor(spec.colorHex, "171614");
      const bg = spec.shadingHex ? sanitizeHexColor(spec.shadingHex, "") : "";
      const borderBottom = spec.borderBottomHex ? `border-bottom: 1px solid #${sanitizeHexColor(spec.borderBottomHex, "1B4D3E")}; padding-bottom: 3pt;` : "";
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
export {
  generatePrintProofHtml,
  getPrintPageGeometry,
  paginateAnalysisForProof,
  toArabicIndicDigits
};
