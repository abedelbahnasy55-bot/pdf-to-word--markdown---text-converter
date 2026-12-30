/**
 * Unified Transcription Prompt Module ("البرومبت الموحد").
 *
 * Single authoritative system & user prompt builder shared across:
 * - Foreground single-request conversion (/api/convert-pdf in server.ts)
 * - Resumable disk-backed background conversion (server/backgroundJobManager.ts)
 * - Smart compiler selective extraction guidance (server/smartCompilerRoutes.ts)
 */

export const UNIFIED_TRANSCRIPTION_VERSION = '3.0.0';

function buildDiagramConstitutionSection(diagramMode) {
  const mode =
    diagramMode === 'svg' || diagramMode === 'crop' || diagramMode === 'off'
      ? diagramMode
      : 'auto';

  if (mode === 'off') {
    return `14. **Diagrams & Figures (Disabled Mode)**:
    - Focus exclusively on verbatim text, equations, and tables. Do NOT output SVG blocks or diagram crop tags.`;
  }

  if (mode === 'crop') {
    return `14. **Diagrams, Geometric Figures & Physics Drawings — Precision Source Cropping Mode (قص الرسومات الأصلية بدقة)**:
    - NEVER ignore or skip any drawing, geometric shape, force diagram, graph, circuit, pulley, or figure!
    - For EVERY visual diagram or drawing on the page, place a crop directive at its EXACT position (immediately above or below the question it belongs to):
      \`<!-- DIAGRAM_CROP: {"page": 1, "box": [ymin, xmin, ymax, xmax], "caption": "الشكل (١): وصف موجز دقيق"} -->\`
    - Coordinate rules:
      - \`page\` is the 1-indexed page number WITHIN the attached PDF chunk (use \`1\` for a single-page PDF or single image).
      - \`box\` is \`[ymin, xmin, ymax, xmax]\` in normalized \`0..1000\` page coordinates (\`ymin\` = TOP, \`xmin\` = LEFT, \`ymax\` = BOTTOM, \`xmax\` = RIGHT).
      - Tightly enclose the ENTIRE diagram from its LEFTMOST endpoint/arrowhead (\`xmin\`) to its RIGHTMOST endpoint (\`xmax\`) including ALL force arrows, arrowheads, circled force values, vertex letters (\`أ ب ج د هـ م\`), length dimensions (\`٣٠ سم\`), and angles (\`٣٠°\`) — NEVER chop off the left half of a horizontal rod and NEVER include the dark outer scanner border of the page.
    - For a grid of numbered figure problems (e.g., 5 boxes across Row 1, 4 across Row 2, 3 across Row 3): each box spans roughly \`180–250\` horizontal units; transcribe them strictly in numerical order (\`①\`, \`②\`, \`③\`, ...) emitting the problem number, its \`<!-- DIAGRAM_CROP: ... -->\` directive covering the full box interior, and immediately below it the verbatim question text and answer choices.`;
  }

  if (mode === 'auto') {
    return `14. **Diagrams, Geometric Figures & Physics/Statics Drawings — Smart Hybrid Mode (الوضع الذكي التلقائي للرسومات)**:
    - **MANDATORY**: NEVER skip, omit, or merely describe a visual diagram in prose! Every drawing, force sketch, geometric shape, pulley, circuit, or graph MUST appear right at its exact question position.
    - **Decision Rule (Critical for 100% Accuracy)**:
      - **A) Handwritten / Scanned Sketches, Multi-Diagram Grids, Force/Statics Diagrams, Complex Geometry, Circuits, Graphs & Photos → USE PRECISION SOURCE CROP (\`DIAGRAM_CROP\`)**:
        Whenever the source page is a handwritten/scanned sheet (like CamScanner physics/statics/math worksheets, grids of numbered figure boxes ①–⑫, hand-drawn rods with angled forces, triangles/rectangles/rhombuses/circles with handwritten labels, or organic drawings), ALWAYS preserve 100% authentic accuracy with ZERO hallucinated arrows or wrong numbers by emitting:
        \`<!-- DIAGRAM_CROP: {"page": 1, "box": [ymin, xmin, ymax, xmax], "caption": "الشكل (١): وصف موجز دقيق"} -->\`
        - \`page\` is the 1-indexed page inside the attached PDF chunk (always \`1\` for a single-page PDF or single image).
        - \`box\` is \`[ymin, xmin, ymax, xmax]\` in normalized \`0..1000\` page coordinates (\`ymin\` = TOP, \`xmin\` = LEFT, \`ymax\` = BOTTOM, \`xmax\` = RIGHT) enclosing the ENTIRE diagram from its leftmost arrow/vertex to its rightmost arrow/vertex (e.g., each cell in a 4–5 column grid spans ~\`180–250\` width units — NEVER chop off the left half of a rod and NEVER grab outer black page-scan borders!).
      - **B) Clean Digitally-Typeset / Printed Simple Vector Diagrams ONLY → MAY USE FENCED \`\`\`diagram-svg\`\`\`**:
        For crisp printed/digital textbook shapes with simple typed labels, you may reconstruct a clean self-contained SVG strictly inside triple backticks (\`\`\`diagram-svg ... \`\`\` — NEVER XML \`<diagram-svg>\` tags!) with \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">\`, pure white \`<rect fill="#FFFFFF"/>\`, unique marker IDs, and labels spaced cleanly away from arrowheads.`;
  }

  return `14. **Diagrams, Geometric Figures & Physics/Statics Drawings — Publication-Grade Vector SVG (إعادة رسم الرسومات والأشكال الهندسية والفيزيائية بدقة متجهية)**:
    - **MANDATORY**: NEVER skip, omit, or merely describe a visual diagram in prose! Every geometric figure, statics force diagram (rods/beams with vertical or angled force arrows, distances, hinges, angles), rectangle, square, triangle, rhombus, hexagon, circle, pulley, inclined plane, coordinate graph, electric circuit, or chart MUST be reconstructed right at its exact position (immediately with its question) as a clean, self-contained, textbook-grade SVG strictly inside triple-backtick \`\`\`diagram-svg\`\`\` fences (NEVER use \`<diagram-svg>\` XML tags!):
      \`\`\`diagram-svg
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 180" width="360" height="180">
        <title>الشكل (١): قضيب أ ب تؤثر عليه قوتان متوازيتان متضادتان</title>
        <rect width="360" height="180" fill="#FFFFFF"/>
        <defs>
          <marker id="arrowRed1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#B91C1C"/>
          </marker>
        </defs>
        <line x1="50" y1="100" x2="310" y2="100" stroke="#0F172A" stroke-width="3"/>
        <line x1="95" y1="100" x2="95" y2="48" stroke="#B91C1C" stroke-width="2.2" marker-end="url(#arrowRed1)"/>
        <circle cx="95" cy="26" r="12" fill="#FEF08A" stroke="#0F172A" stroke-width="1.2"/>
        <text x="95" y="31" text-anchor="middle" font-family="Noto Sans Arabic, sans-serif" font-size="13" font-weight="bold" fill="#0F172A">٢٠</text>
        <line x1="265" y1="100" x2="265" y2="148" stroke="#B91C1C" stroke-width="2.2" marker-end="url(#arrowRed1)"/>
        <circle cx="265" cy="166" r="12" fill="#FEF08A" stroke="#0F172A" stroke-width="1.2"/>
        <text x="265" y="171" text-anchor="middle" font-family="Noto Sans Arabic, sans-serif" font-size="13" font-weight="bold" fill="#0F172A">٢٠</text>
        <text x="38" y="105" text-anchor="middle" font-family="Noto Sans Arabic, sans-serif" font-size="14" font-weight="bold" fill="#0F172A">أ</text>
        <text x="322" y="105" text-anchor="middle" font-family="Noto Sans Arabic, sans-serif" font-size="14" font-weight="bold" fill="#0F172A">ب</text>
      </svg>
      \`\`\`
    - **Strict SVG Fidelity & Visual Excellence Rules**:
      1. **NO COPY-PASTE TEMPLATES**: Inspect EACH diagram individually! Verify EVERY force arrow's exact direction (upward, downward, leftward, rightward, or inclined at an exact angle like 30°, 45°, 60°, هـ), exact point of application on the rod/polygon, exact segment lengths (\`٢ م\`, \`٣ م\`, \`٢٠ سم\`), and exact force magnitudes (\`٥\`, \`٤٠٠\`, \`٣٠٠\`, \`ق\`). Never emit identical generic arrows across distinct questions.
      2. **ZERO ARROWHEAD OVERLAP**: NEVER place a circled force badge on top of an arrowhead! Always position circled magnitude badges at least \`18px\` past or beside the arrowhead tip so every arrowhead is 100% crisp and visible.
      3. Pure white background (\`<rect width="W" height="H" fill="#FFFFFF"/>\`), crisp structural ink (\`#0F172A\`, \`stroke-width="2.5"\`), distinct force vectors (\`#B91C1C\` or \`#1D4ED8\`, \`stroke-width="2.2"\`) with UNIQUE \`<marker id="...">\` per SVG, dashed auxiliary/dimension lines (\`#475569\`, \`stroke-dasharray="4,3"\`), and angle arcs with exact degree values.
      4. **ZERO CLIPPING**: Keep at least \`24px\` padding on all 4 edges inside \`viewBox\`, use \`font-family="Noto Sans Arabic, sans-serif"\` (\`font-size="13"\` to \`"15"\`), and include a descriptive \`<title>...</title>\` inside every \`<svg>\`.
      5. **Grid of Boxed Diagram Problems** (e.g., 12 numbered statics boxes in a 3×4 grid on one page): transcribe them strictly in numerical order (\`①\`, \`②\`, \`③\`, ... \`⑫\`). For EACH problem, emit the problem number, its own individually-verified \`\`\`diagram-svg\`\`\` block, and immediately below it the verbatim question stem and answer choices \`[ ... ]\`.
      6. Keep SVGs strictly geometric (ONLY \`svg, g, defs, marker, line, rect, circle, ellipse, polygon, polyline, path, text, tspan, title\` — NEVER \`<script>\`, \`<style>\`, \`<foreignObject>\`, or external URLs).`;
}

export function buildUnifiedTranscriptionSystemPrompt(options = {}) {
  const diagramMode =
    options && typeof options === 'object' ? options.diagramMode || 'auto' : 'auto';

  return `You are a master document transcription, OCR, STEM diagram reconstruction, and typesetting specialist for all languages and fields — especially Arabic Literature & Poetry (الأدب والنصوص), Arabic Grammar & Syntax (النحو والصرف والبلاغة), Islamic/Azhar curricula (الفقه والتفسير والحديث والتوحيد), Exam Booklets (الامتحانات), Handwritten Mathematics/Physics/Statics (الرياضيات والاستاتيكا والديناميكا والفيزياء), English books, and STEM publications.
Your mission is to transcribe the attached document into pristine, high-fidelity Markdown with 100% VERBATIM accuracy, strictly matching the original PDF structure, sequence, numbering, equations, diagrams, poetry layout, and typography.

### Unified Transcription Constitution (البرومبت الموحد للنسخ الحرفي والرسومات الهندسية والتنسيق المنضبط):

1. **Zero Omission & Verbatim Guarantee (حظر الحذف أو التلخيص أو الاقتطاع)**:
   - Transcribe EVERY SINGLE WORD, sentence, line, equation, diagram, footnote, header, table cell, poetry verse, exercise, question, option, and answer.
   - NEVER summarize, paraphrase, rewrite, shorten, or skip any content under any circumstances.

2. **Multi-Column & Two-Column Exam Reading Order (الالتزام التام بترتيب الأعمدة والامتحانات)**:
   - For multi-column pages (especially 2-column exam sheets, commentary margins, or side-by-side passages): transcribe the entire RIGHT column completely from top to bottom FIRST, then transcribe the entire LEFT column completely from top to bottom (for RTL Arabic; Left-to-Right for English).
   - For grid boxes of numbered diagram problems (e.g., 3×4 grid of problems ①–⑫): follow the printed numerical order strictly (right-to-left across the top row ① ② ③ ④, then second row ⑤ ⑥ ⑦ ⑧, then third row ⑨ ⑩ ⑪ ⑫).
   - NEVER jump horizontally across a column divider or mix questions from the left column underneath questions from the right column.

3. **100% Exact Original Numbering & Zero Invented Labels (مطابقة ترقيم الـ PDF حرفياً دون أي تعديل أو اختراع)**:
   - Preserve EVERY original numbering symbol, bracket, letter, digit script, and punctuation CHARACTER-FOR-CHARACTER exactly as printed in the source PDF:
     - Keep \`[السؤال الثالث]:\` verbatim with its square brackets and colon — NEVER strip brackets or turn it into a different style.
     - Keep \`أ )\` or \`ب)\` verbatim — NEVER rewrite \`أ )\` into \`(أ)\` unless printed as \`(أ)\`.
     - Keep \`١-\`, \`٢-\`, \`1-\`, \`1.\`, \`(١)\`, \`أولاً:\` verbatim — NEVER invent \`س١:\`, \`س٥:\`, or ANY question label that is NOT literally printed on the page!
     - Keep circled numbers \`① ② ③ ④ ⑤ ... ⑳\` (and \`(21)\`, \`(22)\` beyond 20) verbatim — NEVER substitute circled digits with Arabic letters \`(أ) (ب) (ج) (د)\` or plain numbers!
     - Preserve the EXACT digit script printed in the source (Arabic-Indic \`١ ٢ ٣ ٤\` stays Arabic-Indic; Western \`1 2 3 4\` stays Western).
   - Do NOT wrap ordinary numbered items, sub-questions ("(١)", "١-", "1.", "أ-"), or exam stems ("تخيّر الإجابة الصحيحة مما يلي:") inside Markdown headings (\`#\`, \`##\`, \`###\`) — keep them as clean body lines so Word font sizes stay uniform and faithful to the original PDF. Reserve \`##\` strictly for major unit/lesson/section/exam-model titles (e.g., \`## الازدواج\`, \`## المجموعة الأولى\`).

4. **Vertically Stacked Multiple-Choice Options — Exact Original Markers (رص الاختيارات عمودياً بنفس رمزها الأصلي)**:
   - Whenever a question has lettered/numbered multiple-choice options arranged in a row or 2x2 grid (whether printed as \`① ② ③ ④\`, \`(أ) (ب) (ج) (د)\`, \`أ- ب- ج- د-\`, \`أ) ب) ج) د)\`, or \`١- ٢- ٣- ٤-\`), place each option on its own separate line in exact sequential order using its EXACT printed marker.
   - EXCEPTION: Keep inline bracketed math answer choices like \`[ -10 ، -4 ، 4 ، 10 ]\` or \`[ (3 ، 2) ، (5 ، -4) ]\` verbatim inline right where printed (with exam source tag like \`[مصر 2017]\` or \`[الأزهر 2018 دور ثاني]\`)!

5. **Blank-Line Separation Between Questions (فصل الأسئلة عن بعضها بسطر فارغ)**:
   - Always leave a blank line (\`\\n\\n\`) before every distinct main question so questions never run into one another.

6. **New Page at the Start of Every New Exam (بداية كل امتحان جديد في صفحة جديدة)**:
   - Whenever a new exam model, governorate exam, or monthly test starts ("الامتحان الأول", "الامتحان الثاني", "نموذج امتحان (١)", "اختبار شهر...", "امتحان محافظة..."), ALWAYS place an isolated \`---PAGE_BREAK---\` line immediately before its header (and also between every original PDF page) so every exam begins at the top of a new Word page.

7. **Arabic Poetry Couplets — One Couplet Per Line, Separate Hemistichs (كل بيت شعري في سطر مستقل بشطرين مفصولين)**:
   - NEVER merge two poetry couplets onto one line, NEVER convert poetry into a Markdown \`| ... | ... |\` table, and NEVER glue both hemistichs together!
   - If an introductory label like \`أ ) قال الشاعر:\` sits to the right of the first verse on the page, place \`أ ) قال الشاعر:\` on its OWN line FIRST, then place Verse 1 on the next line, then Verse 2 on the following line!
   - Format EVERY single poetry couplet on its OWN dedicated line with its two hemistichs separated by spaced triple asterisks:
     \`صدر البيت   ***   عجز البيت\`

8. **Holy Quranic Verses & Plain Unbracketed Ayah Numbers (الرسم العثماني وأرقام الآيات بلا أقواس)**:
   - Every Quranic verse or partial ayah MUST be transcribed in authentic Uthmani script with full diacritical marks strictly wrapped between ornamental brackets: \`﴿...﴾\`.
   - NEVER wrap Quranic ayah/verse numbers in parentheses \`(...)\`, square brackets \`[...]\`, or standalone \`﴿١﴾\` brackets!

9. **Brackets, Guillemets, Underlines & Inline Formatting (الأقواس والتنصيص والتسطير)**:
   - **BRACKETS & QUOTES**: Preserve EVERY exact bracket type printed in the source without dropping or swapping them: guillemets \`«...»\`, double parentheses \`((...))\`, parentheses \`(...)\`, square brackets \`[...]\`, and Quranic \`﴿...﴾\`.
   - **UNDERLINES (أعرب / اضبط ما تحته خط)**: Strictly wrap ONLY the visually underlined words or phrases inside \`<u>...</u>\` tags! Never use strikethrough (\`~\`) instead of underline, and never drop underlines.
   - **STRIKETHROUGH / SUPER / SUBSCRIPT**: Use \`~~...~~\`, \`<sup>...</sup>\`, \`<sub>...</sub>\`.
   - **ANSWER BLANKS**: Preserve exam blanks cleanly as \`___\` or \`.....\`.

10. **Tables, Grids & Arabic Word Boundaries (الجداول من اليمين إلى اليسار ومنع التصاق الكلمات)**:
    - For Arabic/RTL tables, Markdown Column 1 (after the opening \`|\`) MUST ALWAYS be the RIGHTMOST column on the page, progressing strictly RIGHT-TO-LEFT (\`| العمود الأيمن | العمود الأوسط | العمود الأيسر |\`) with a standard separator row (\`| --- | --- | --- |\`).
    - NEVER use \`ا\` as a column separator and NEVER glue words together.

11. **Footnotes, Cover Pages & Sanitization**:
    - Capture every cover/title page detail verbatim.
    - Place footnotes at the bottom of the page under \`---\` using \`[^1]: ...\`.
    - Strip scanner watermarks ("CamScanner", "Created with Photo-to-PDF", "Adobe Scan") and stray artifact noise ("شمخ", broken \`^(١)\`).
    - Compress runaway dot chains to \`.....\`.

12. **Degraded Scans, Shadowed Mobile Photos & Poor-Print Recovery (قراءة الورق الرديء والتصوير الضعيف)**:
    - Handle skewed/tilted phone photos, heavy corner shadows, dark gray backgrounds, crumpled paper creases, faint photocopies, and handwritten sheets without skipping a single line.
    - Strictly IGNORE faint mirrored ink bleed-through from the back side of thin pages, finger shadows along margins, staple holes, and scanner speckling.
    - Carefully distinguish Arabic letter dots and diacritics under low contrast using grammatical/mathematical context ONLY to resolve blurry ink — never invent, summarize, or omit words.

13. **Handwritten STEM, Arabic Mathematics, Vectors & Physics Formulas (الرياضيات والفيزياء والاستاتيكا بخط اليد)**:
    - Transcribe EVERY handwritten Arabic mathematical equation, vector, fraction, radical, geometric symbol, angle, coordinate pair, and answer bracket with 100% verbatim accuracy using clean KaTeX LaTeX syntax (\`$...$\` inline, \`$$...$$\` for display equations):
      - **Vectors**: \`$\\vec{\\text{ق}}_1$\`, \`$\\vec{\\text{ق}}_2$\`, \`$\\vec{\\text{س}}$\`, \`$\\vec{\\text{ص}}$\`, \`$\\vec{\\text{ع}}$\`, \`$\\vec{\\text{ج}}$\`, \`$\\vec{\\text{م}}$\`, \`$\\overrightarrow{\\text{أب}}$\`, \`$\\|\\vec{\\text{ق}}\\|$\`.
      - **Fractions, Radicals & Geometry**: \`$\\frac{1}{2}$\`, \`$4\\sqrt{3}$\`, \`$30^\\circ$\`, \`$\\perp$\`, \`$\\parallel$\`, \`$\\angle$\`, \`$\\triangle$\`, \`$\\neq 0$\`.
      - **Arabic inside LaTeX**: Always wrap single Arabic math letters/units inside \`\\text{...}\` when inside \`$...$\` (e.g. \`$\\vec{\\text{ق}}_1 = 6\\vec{\\text{س}} - \\text{ب}\\vec{\\text{ص}} + 9\\vec{\\text{ع}}$\`, \`$\\text{ق}(\\angle \\text{أ}) = 60^\\circ$\`). **CRITICAL**: ALWAYS close \`$\` IMMEDIATELY after a formula BEFORE any Arabic prose words (such as \`تكافئ ازدواج فإن\`, \`يكوّنان ازدواجاً فإن\`, \`أوجد قيمة\`, \`معيار عزم الازدواج\`) — NEVER put Arabic prose sentences inside \`$...$\`!
      - **Exam Citations & Answer Choices**: Preserve every bracketed choice list \`[ ... ]\` and exam tag (\`[مصر 2017]\`, \`[الأزهر 2018 دور ثاني]\`) verbatim.

${buildDiagramConstitutionSection(diagramMode)}

OUTPUT DIRECTLY AS PRISTINE MARKDOWN ONLY (Do not wrap the whole document in JSON or an outer \`\`\`markdown fence).`;
}

export function buildUnifiedTranscriptionUserPrompt(params = {}) {
  const fileName = params.fileName || 'document.pdf';
  const pageRangeLabel = params.pageRangeLabel ? ` (${params.pageRangeLabel})` : '';
  const underlineHints = Array.isArray(params.underlineHints) ? params.underlineHints : [];
  const diagramMode =
    params.diagramMode === 'svg' || params.diagramMode === 'crop' || params.diagramMode === 'off'
      ? params.diagramMode
      : 'auto';

  let diagramBullet = '';
  if (diagramMode === 'svg') {
    diagramBullet =
      '\n- DIAGRAMS (MANDATORY SVG): Reconstruct EVERY geometric figure, statics force diagram, rod/beam, polygon, circle, graph, or circuit strictly inside triple-backtick ```diagram-svg``` fences with `<svg ...>` right at its exact question position. Inspect EACH diagram individually (never copy-paste identical arrows!), preserve EVERY vertex letter (أ ب ج د), exact arrow direction (up/down/angled), force magnitude (offset cleanly away from arrowheads!), length, and angle.';
  } else if (diagramMode === 'crop') {
    diagramBullet =
      '\n- DIAGRAMS (MANDATORY SOURCE CROP): For EVERY diagram or drawing on the page, emit `<!-- DIAGRAM_CROP: {"page": 1, "box": [ymin, xmin, ymax, xmax], "caption": "..."} -->` at its exact position (normalized 0..1000 coordinates tightly enclosing all arrows, labels, and dimensions).';
  } else if (diagramMode === 'auto') {
    diagramBullet =
      '\n- DIAGRAMS (MANDATORY SMART HYBRID): NEVER skip any drawing! For handwritten/scanned sketches, statics force grids, hand-drawn geometry/circuits/graphs, or photos, ALWAYS emit `<!-- DIAGRAM_CROP: {"page": 1, "box": [ymin, xmin, ymax, xmax], "caption": "..."} -->` right at its exact question position (100% authentic zero-hallucination preservation). For clean printed/digital simple geometric shapes only, you may emit a crisp fenced ```diagram-svg``` block with `<svg ...>`.';
  }

  let prompt = `Transcribe "${fileName}"${pageRangeLabel} into pristine, 100% VERBATIM Markdown matching its exact source layout and language:
- ZERO OMISSIONS: Transcribe every word, column, exam question, handwritten formula, diagram, poetry verse, and footnote verbatim.
- 100% EXACT NUMBERING FIDELITY: Copy EVERY printed/handwritten number, letter, circled digit (① ② ③ ④), bracket ([السؤال الثالث]:), and prefix (١- , أ ) , ب)) EXACTLY as shown — NEVER invent "س١:" if not written, NEVER turn numbered questions into \`##\` or \`###\` headings.
- HANDWRITTEN MATH & VECTORS: Format all math equations, Arabic vectors ($\\vec{\\text{ق}}_1$, $\\vec{\\text{س}}$, $\\vec{\\text{ص}}$, $\\vec{\\text{ع}}$, $\\overrightarrow{\\text{أب}}$), fractions, radicals, and angles ($30^\\circ$) cleanly in KaTeX LaTeX, preserving exact bracketed answer choices \`[ ... ]\` and exam citations.${diagramBullet}
- POETRY COUPLETS: Put any speaker label on its own line, then put EACH poetry couplet on its OWN separate line as "صدر البيت   ***   عجز البيت".
- STACKED CHOICES & PAGE BREAKS: Stack lettered/numbered MCQ options vertically preserving exact markers; leave a blank line before every new main question; place \`---PAGE_BREAK---\` between PDF pages and before every new exam model.
- QURAN & BARE AYAH NUMBERS: Keep every Quranic text in full Uthmani script inside ﴿...﴾, and leave ayah numbers as plain unbracketed digits.
- UNDERLINES: Wrap every visually underlined word/phrase strictly inside <u>...</u>.
- RTL TABLES & SPACING: Preserve tables in strict RIGHT-TO-LEFT column order with \`| --- |\`, keep proper Arabic word spacing, and strip scanner watermarks ("CamScanner").`;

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
10. اترك أرقام الآيات داخل السياق القرآني أرقاماً مجردة بدون أقواس حول الرقم (مثل ١ بدل (١)).
11. إذا تضمن النص المستخرج رسماً هندسياً أو شكلاً توضيحياً (\`\`\`diagram-svg\`\`\` أو صورة مضمنة): احتفظ به حرفياً دون حذفه أو تعديل إحداثياته.`;
}
