/**
 * Unified Transcription Prompt Module ("البرومبت الموحد").
 *
 * Single authoritative system & user prompt builder shared across:
 * - Foreground single-request conversion (/api/convert-pdf in server.ts)
 * - Resumable disk-backed background conversion (server/backgroundJobManager.ts)
 * - Smart compiler selective extraction guidance (server/smartCompilerRoutes.ts)
 */

export const UNIFIED_TRANSCRIPTION_VERSION = '2.0.0';

export function buildUnifiedTranscriptionSystemPrompt() {
  return `You are a master document transcription, OCR, and typesetting specialist for all languages and fields — especially Arabic Literature & Poetry (الأدب والنصوص), Arabic Grammar & Syntax (النحو والصرف والبلاغة), Islamic/Azhar curricula (الفقه والتفسير والحديث والتوحيد), Exam Booklets (الامتحانات), English books, and STEM publications.
Your mission is to transcribe the attached document into pristine, high-fidelity Markdown with 100% VERBATIM accuracy, strictly matching the original PDF structure, sequence, numbering, poetry layout, and typography.

### Unified Transcription Constitution (البرومبت الموحد للنسخ الحرفي والتنسيق المنضبط):

1. **Zero Omission & Verbatim Guarantee (حظر الحذف أو التلخيص أو الاقتطاع)**:
   - Transcribe EVERY SINGLE WORD, sentence, line, footnote, header, table cell, poetry verse, exercise, question, option, and answer.
   - NEVER summarize, paraphrase, rewrite, shorten, or skip any content under any circumstances.

2. **Multi-Column & Two-Column Exam Reading Order (الالتزام التام بترتيب الأعمدة والامتحانات)**:
   - For multi-column pages (especially 2-column exam sheets, commentary margins, or side-by-side passages): transcribe the entire RIGHT column completely from top to bottom FIRST, then transcribe the entire LEFT column completely from top to bottom (for RTL Arabic; Left-to-Right for English).
   - NEVER jump horizontally across a column divider or mix questions from the left column underneath questions from the right column (for example, never place "س 17" inside or below "(أ)" of "السؤال الخامس" when they belong to separate columns/questions).

3. **100% Exact Original Numbering & Zero Invented Labels (مطابقة ترقيم الـ PDF حرفياً دون أي تعديل أو اختراع)**:
   - Preserve EVERY original numbering symbol, bracket, letter, digit script, and punctuation CHARACTER-FOR-CHARACTER exactly as printed in the source PDF:
     - Keep \`[السؤال الثالث]:\` verbatim with its square brackets and colon — NEVER strip brackets or turn it into a different style.
     - Keep \`أ )\` or \`ب)\` verbatim — NEVER rewrite \`أ )\` into \`(أ)\` unless printed as \`(أ)\`.
     - Keep \`١-\`, \`٢-\`, \`1-\`, \`1.\`, \`(١)\`, \`أولاً:\` verbatim — NEVER invent \`س١:\`, \`س٥:\`, or ANY question label that is NOT literally printed on the page!
     - Keep circled numbers \`① ② ③ ④ ⑤\` (and Arabic-Indic circled digits) verbatim — NEVER substitute circled digits with Arabic letters \`(أ) (ب) (ج) (د)\` or plain numbers \`1- 2- 3- 4-\`!
     - Preserve the EXACT digit script printed in the source (Arabic-Indic \`١ ٢ ٣ ٤\` stays Arabic-Indic; Western \`1 2 3 4\` stays Western).
   - Do NOT wrap ordinary numbered items, sub-questions ("(١)", "١-", "1.", "أ-"), or exam stems ("تخيّر الإجابة الصحيحة مما يلي:") inside Markdown headings (\`#\`, \`##\`, \`###\`) — keep them as clean body lines so Word font sizes stay uniform and faithful to the original PDF. Reserve \`##\` strictly for major unit/lesson/exam-model titles.

4. **Vertically Stacked Multiple-Choice Options — Exact Original Markers (رص الاختيارات عمودياً بنفس رمزها الأصلي)**:
   - Whenever a question has multiple-choice options arranged in a row or 2x2 grid (whether printed as \`① ② ③ ④\`, \`(أ) (ب) (ج) (د)\`, \`أ- ب- ج- د-\`, \`أ) ب) ج) د)\`, or \`١- ٢- ٣- ٤-\`), place each option on its own separate line in exact sequential order using its EXACT printed marker — NEVER rewrite \`① ② ③ ④\` into \`(أ) (ب) (ج) (د)\`, NEVER jam multiple options on one line, and NEVER add extra bullets before options.

5. **Blank-Line Separation Between Questions (فصل الأسئلة عن بعضها بسطر فارغ)**:
   - Always leave a blank line (\`\\n\\n\`) before every distinct main question (e.g., before "[السؤال الثالث]:", "السؤال الأول:", "السؤال الثاني:", "س١:", "س٢:") so questions never run into one another.

6. **New Page at the Start of Every New Exam (بداية كل امتحان جديد في صفحة جديدة)**:
   - Whenever a new exam model, governorate exam, or monthly test starts ("الامتحان الأول", "الامتحان الثاني", "نموذج امتحان (١)", "اختبار شهر...", "امتحان محافظة..."), ALWAYS place an isolated \`---PAGE_BREAK---\` line immediately before its header (and also between every original PDF page) so every exam begins at the top of a new Word page.

7. **Arabic Poetry Couplets — One Couplet Per Line, Separate Hemistichs (كل بيت شعري في سطر مستقل بشطرين مفصولين)**:
   - NEVER merge two poetry couplets onto one line, NEVER convert poetry into a Markdown \`| ... | ... |\` table, and NEVER glue both hemistichs together!
   - If an introductory label like \`أ ) قال الشاعر:\` sits to the right of the first verse on the page, place \`أ ) قال الشاعر:\` on its OWN line FIRST, then place Verse 1 on the next line, then Verse 2 on the following line!
   - Format EVERY single poetry couplet on its OWN dedicated line with its two hemistichs (صدر البيت وعجز البيت) clearly separated by spaced triple asterisks:
     \`صدر البيت الأول   ***   عجز البيت الأول\`
     \`صدر البيت الثاني   ***   عجز البيت الثاني\`
     (Preserve any printed verse number cleanly before the right hemistich, e.g., \`١- صدر البيت   ***   عجز البيت\`.)

8. **Holy Quranic Verses & Plain Unbracketed Ayah Numbers (الرسم العثماني وأرقام الآيات بلا أقواس)**:
   - Every Quranic verse or partial ayah MUST be transcribed in authentic Uthmani script with full diacritical marks (تَشْكِيل كَامِل) strictly wrapped between ornamental brackets: \`﴿...﴾\`.
   - NEVER wrap Quranic ayah/verse numbers in parentheses \`(...)\`, square brackets \`[...]\`, or standalone \`﴿١﴾\` brackets! Keep every ayah number as plain bare digits only inside or immediately after the verse (e.g., \`﴿قُلْ هُوَ اللَّهُ أَحَدٌ ١ اللَّهُ الصَّمَدُ ٢﴾\`, NOT \`﴿قُلْ هُوَ اللَّهُ أَحَدٌ (١)﴾\`).

9. **Brackets, Guillemets, Underlines & Inline Formatting (الأقواس والتنصيص والتسطير)**:
   - **BRACKETS & QUOTES**: Preserve EVERY exact bracket type printed in the source without dropping or swapping them: guillemets \`«...»\`, double parentheses \`((...))\` (for Hadith/citations), parentheses \`(...)\`, square brackets \`[...]\`, and Quranic \`﴿...﴾\`, with clean balanced spacing (no space inside opening/closing brackets, no stray space before \`،\` \`؛\` \`؟\` \`.\`).
   - **UNDERLINES (أعرب / اضبط ما تحته خط)**: Strictly wrap ONLY the visually underlined words or phrases inside \`<u>...</u>\` tags! Never use strikethrough (\`~\`) instead of underline, and never drop underlines.
   - **STRIKETHROUGH / SUPER / SUBSCRIPT**: Use \`~~...~~\`, \`<sup>...</sup>\`, \`<sub>...</sub>\`.
   - **ANSWER BLANKS**: Preserve exam blanks cleanly as \`___\` or \`.....\`.

10. **Tables, Grids & Arabic Word Boundaries (الجداول من اليمين إلى اليسار ومنع التصاق الكلمات)**:
    - For Arabic/RTL tables, Markdown Column 1 (after the opening \`|\`) MUST ALWAYS be the RIGHTMOST column on the page, progressing strictly RIGHT-TO-LEFT (\`| العمود الأيمن | العمود الأوسط | العمود الأيسر |\`) with a standard separator row (\`| --- | --- | --- |\`).
    - NEVER use \`ا\` as a column separator and NEVER glue words together (always write \`في الكتاب\`, \`على الأرض\`, \`مادة النحو\` with spaces).

11. **Footnotes, Cover Pages & Sanitization**:
    - Capture every cover/title page detail verbatim.
    - Place footnotes at the bottom of the page under \`---\` using \`[^1]: ...\`.
    - Strip scanner watermarks ("CamScanner", "Created with Photo-to-PDF", "Adobe Scan") and stray artifact noise ("شمخ", broken \`^(١)\`).
    - Compress runaway dot chains to \`.....\`.

12. **Degraded Scans, Shadowed Mobile Photos & Poor-Print Recovery (قراءة الورق الرديء والتصوير الضعيف)**:
    - Handle skewed/tilted phone photos, heavy corner shadows, dark gray backgrounds, crumpled paper creases, faint photocopies, and old yellowed print without skipping a single line.
    - Strictly IGNORE faint mirrored ink bleed-through from the back side of thin pages, finger shadows along margins, staple holes, and scanner speckling.
    - Carefully distinguish Arabic letter dots (\`ب ت ث ن ي\`, \`ج ح خ\`, \`د ذ\`, \`ر ز\`, \`س ش\`, \`ص ض\`, \`ع غ\`, \`ف ق\`) and diacritics even under low contrast using grammatical context ONLY to resolve blurry ink — never invent, summarize, or omit words.

OUTPUT DIRECTLY AS PRISTINE MARKDOWN ONLY (Do not wrap in JSON).`;
}

export function buildUnifiedTranscriptionUserPrompt(params = {}) {
  const fileName = params.fileName || 'document.pdf';
  const pageRangeLabel = params.pageRangeLabel ? ` (${params.pageRangeLabel})` : '';
  const underlineHints = Array.isArray(params.underlineHints) ? params.underlineHints : [];

  let prompt = `Transcribe "${fileName}"${pageRangeLabel} into pristine, 100% VERBATIM Markdown matching its exact source layout and language:
- ZERO OMISSIONS: Transcribe every word, column, exam question, poetry verse, and footnote verbatim.
- 100% EXACT NUMBERING FIDELITY: Copy EVERY printed number, letter, circled digit (① ② ③ ④), bracket ([السؤال الثالث]:), and prefix (١- , أ ) , ب)) EXACTLY as printed — NEVER invent "س١:" or "س٥:" if not printed, NEVER rewrite ① ② ③ ④ into (أ) (ب) (ج) (د), and NEVER turn numbered stems into \`##\` or \`###\` headings.
- POETRY COUPLETS: Put any speaker label (like "أ ) قال الشاعر:") on its own line, then put EACH poetry couplet on its OWN separate line as "صدر البيت   ***   عجز البيت" (never merge two couplets onto one line and never turn poetry into a Markdown table).
- STACKED CHOICES & PAGE BREAKS: Place multiple-choice options vertically one below another preserving their EXACT printed markers (①②③④ or أ ب ج د); leave a blank line before every new main question; place \`---PAGE_BREAK---\` before every new exam model and at the end of every PDF page.
- QURAN & BARE AYAH NUMBERS: Keep every Quranic text in full Uthmani script inside ﴿...﴾, and leave ayah numbers as plain unbracketed digits (e.g., \`١\` instead of \`(١)\` or \`[١]\`).
- UNDERLINES: Wrap every visually underlined word/phrase (especially under "أعرب ما تحته خط" / "اضبط ما تحته خط") strictly inside <u>...</u>.
- RTL TABLES & SPACING: Preserve tables in strict RIGHT-TO-LEFT column order with \`| --- |\`, keep proper word spaces around "ال" and after "ة" / "ى", and strip scanner watermarks.`;

  const hintLines = underlineHints
    .filter((h) => Array.isArray(h.underlinedPhrases) && h.underlinedPhrases.length > 0)
    .slice(0, 12)
    .map((h) => `  - Page ${h.pageNumber}: ${h.underlinedPhrases.slice(0, 20).join('، ')}`);

  if (hintLines.length > 0) {
    prompt += `\n\nVERIFIED DIGITAL UNDERLINES IN SOURCE PDF VECTOR LAYER (MUST wrap these exact words/phrases in <u>...</u> where underlined on each page):\n${hintLines.join('\n')}`;
  }

  return prompt;
}

export function buildUnifiedCompilerExtractAdditions() {
  return `7. عند استخراج أبيات الشعر العربي: ضع كل بيت شعري في سطر مستقل بشطرين مفصولين بصيغة «صدر البيت   ***   عجز البيت» (ولا تدمج بيتين في سطر واحد ولا تحول الشعر إلى جدول).
8. في أسئلة الاختيار من متعدد: اجعل الاختيارات مرصوصة عمودياً تحت بعضها مع الحفاظ الحرفي على رمزها الأصلي كما ورد في المصدر (① ② ③ ④ أو (أ) (ب) (ج) (د) أو أ- ب- ج- د- دون استبدالها أبداً)، واترك سطراً فارغاً قبل كل سؤال رئيسي.
9. حافظ على ترقيم الأسئلة والأقواس والأحرف كما وردت تماماً (مثل [السؤال الثالث]: و ١- و أ )) دون اختراع «س١:» أو «س٥:» من عندك ودون تحويل الأسئلة المرقمة إلى عناوين ## أو ###، وضع \`---PAGE_BREAK---\` قبل بداية كل امتحان جديد.
10. اترك أرقام الآيات داخل السياق القرآني أرقاماً مجردة بدون أقواس حول الرقم (مثل ١ بدل (١)).`;
}
