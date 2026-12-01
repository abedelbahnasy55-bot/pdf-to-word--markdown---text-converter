# حزمة أدوات التحويل والترقيم الذكي (CLI Batch Runner & MCP Server v3.1.0)

أدوات مستقلة عالية الكفاءة ومنخفضة استهلاك الذاكرة ومتطابقة 1:1 مع الموقع لتحويل مكتبات الكتب الضخمة (150+ كتاباً) إلى مستندات Word (`.docx`) و Markdown (`.md`)، شاملة محرك الترقيم الذكي، المعالجة الموضعية، البحث الدلالي المحلي، الرسم العثماني للآيات `﴿...﴾`، التسطير `<u>...</u>` (`<w:u>`)، أبيات الشعر، والجداول ثنائية اللغة.

---

## 1. التثبيت السريع (Quick Installation)

```bash
# على أنظمة Linux / macOS:
chmod +x install.sh && ./install.sh

# على أنظمة Windows:
install.bat

# أو يدوياً في أي نظام:
npm install
```

---

## 2. مُشغّل التيرمينال للدفعات (`batch-runner.js` و `batch_runner.py` — v3.1.0)

### أوامر التشغيل (Node.js):
```bash
node batch-runner.js --input="/path/to/books" --output="./converted_output" --bundle-size=15 --font-profile=bilingual_publication --numbering-preset=fix_anomalies_only
```

### أوامر التشغيل (Python 3):
```bash
python batch_runner.py --input="./my_books" --output="./converted" --bundle-size=15 --font-profile=bilingual_publication --numbering-preset=fix_anomalies_only
```

### المعلمات المتاحة:
- `--input`, `-i`: مسار مجلد الكتب (`.pdf`, `.docx`, `.md`, `.txt`, `.png`, `.jpg`, `.webp`).
- `--output`, `-o`: مسار مجلد المخرجات وحزم ZIP (افتراضي: `./converted_output`).
- `--bundle-size`, `-b`: عدد الكتب في كل حزمة ZIP مجدولة (افتراضي: `15`).
- `--font-profile`, `-f`: نسق الخطوط (`bilingual_publication` | `heritage_azhari` | `academic_editorial` | `modern_crisp` | `cairo_modern`).
- `--numbering-preset`, `-n`: قالب محرك الترقيم الذكي (`exact_source` | `fix_anomalies_only` | `azhar_exam_clean` | `circled_mcq_academic` | `strip_all`).
- `--numbering-mode`: نمط الترقيم عند التصدير (`preserve_source` | `rebuild_clean` | `strip_all`).
- `--mode`, `-m`: وضع الاستخراج (`auto` | `server` | `offline` | `digital_only`).
- `--server`, `-s`: عنوان خادم التحويل (افتراضي: `https://pdf-to-word-markdown-text-converter.ai.studio`).
- `--team-code`: رمز دخول الفريق الاختياري عند تفعيل قفل الفريق.
- `--api-key`, `-k`: مفتاح Gemini API اختياري للعمل المباشر الاحتياطي دون الخادم.

---

## 3. خادم بروتوكول سياق النماذج (`mcp-server.js` — v3.1.0)

خادم متوافق 100% مع معيار **Model Context Protocol (MCP)** الإصدار `2024-11-05` عبر `stdio`، يضم **14 أداة** متطابقة 1:1 مع كامل مزايا الموقع وتعمل محلياً بالكامل (Offline-First) حتى عند انقطاع الخادم.

### إعداد Claude Desktop / Cursor / OpenCode / Windsurf:
```json
{
  "mcpServers": {
    "books-word-converter": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server.js"],
      "env": {
        "CONVERTER_SERVER_URL": "https://pdf-to-word-markdown-text-converter.ai.studio"
      }
    }
  }
}
```

### الأدوات المتاحة (14 أداة):

#### أ) التحويل والدفعات والتدقيق والمعالجة الموضعية:
1. **`scan_books_directory`**: مسح مجلد الكتب وحساب عدد الملفات وأحجامها.
2. **`convert_book_to_word`**: تحويل كتاب مفرد (PDF / صورة / Word / Markdown) إلى `.docx` و`.md` بأسلوب رقمي أولاً + دعم `numbering_preset` و`numbering_mode`.
3. **`batch_convert_folder`**: تحويل مجلد كامل بالتتابع مع حزم ZIP مجدولة وملف استئناف `batch_resume.json`.
4. **`get_batch_status`**: قراءة حالة التقدم والفشل من `batch_resume.json`.
5. **`audit_and_repair_document`**: تدقيق وإصلاح لغوي وترقيمي شامل لملفات `.docx` و`.md` مع الحفاظ على `<u>...</u>` وإعادة تصدير `.docx`.
6. **`export_markdown_to_docx`**: تصدير فوري دون إنترنت من Markdown إلى `.docx` ثنائي اللغة مع تطبيق قوالب الترقيم.
7. **`smart_correct_document`**: معالجة موضعية دقيقة لنص أو ملف (`.md`/`.txt`/`.docx`) لضبط الترقيم، أبيات الشعر، بنية الامتحانات، وتسطير الإعراب `<u>` عبر `/api/smart-correct` مع وضع محلي حتمي احتياطي وتصدير اختياري إلى `.docx`.

#### ب) محرك الترقيم الذكي (Smart DOCX Numbering Studio — Offline):
8. **`scan_document_numbering`**: فحص تشخيصي عميق لأي ملف `.docx` أو `.pdf` أو `.md`، يكشف درجة السلامة (0-100)، جرد المستويات، والملاحظات الثماني (الترقيم المزدوج، `س١٤:` العائم، الاختيارات المكسورة، تكرار الأرقام، أقواس صح/خطأ الشاردة، تداخل `(أ)`، الأرقام المختلطة، وقوائم Word التلقائية `<w:numPr>`).
9. **`apply_numbering_blueprint`**: تطبيق قالب ترقيم (`fix_anomalies_only`، `azhar_exam_clean`، `circled_mcq_academic`، `exact_source`، `strip_all`) أو مخطط قواعد مخصص مباشرة على `.docx` (جراحياً داخل OOXML مع الحفاظ الكامل على الخطوط والألوان و`<w:u>` و`<w:br/>` والجداول والآيات) أو على `.md`.
10. **`sync_docx_numbering_with_pdf`**: مطابقة ترقيم أي ملف Word (`.docx`) حرفياً مع ملف الـ PDF الأصلي وإزالة أي قوائم `<w:numPr>` متعارضة أو ترقيم قديم مكدّس دون تكرار الترقيم أبداً.
11. **`restyle_or_strip_docx_numbering`**: مسح الترقيم كلياً (`strip`)، أو تثبيت قوائم Word التلقائية حسب نوعها الفعلي من `numbering.xml` (`flatten_auto_lists`)، أو توحيد النمط (`arabic_indic_dash`، `western_dash`، `arabic_paren`، `circled`، `arabic_letters_paren`).

#### ج) التجميع والبحث الدلالي (Smart Compiler Studio):
12. **`search_and_compile_sources`**: البحث الدلالي واللفظي عبر مجموعة ملفات (`.md`/`.txt`/`.docx`/`.pdf`) بوضع محلي كامل دون اتصال عبر `semanticSearchCore.js`، أو الاستعلام الموثّق (`ask`) وبناء خطة التجميع (`plan`) واستخراج الكتل (`extract`) عبر الخادم مع تصدير اختياري إلى `.docx`/`.md`.

#### د) المهام الخلفية والتشخيص:
13. **`manage_server_jobs`**: إدارة مهام التحويل الخلفية المستمرة على الخادم (`/api/jobs`): `list`، `status`، `submit`، `cancel`، `resume`، `download_docx`.
14. **`check_pipeline_health`**: فحص حي لجاهزية الخادم، المحرك المحلي، محرك الترقيم الذكي، البحث الدلالي، المعالجة الموضعية، إصدار البرومبت الموحد، وأنساق الخطوط المعتمدة.
