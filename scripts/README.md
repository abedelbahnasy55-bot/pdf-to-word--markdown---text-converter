# حزمة أدوات التحويل وستايلات Word و InDesign والترقيم الذكي (CLI Batch Runner & MCP Server v3.5.0)

أدوات مستقلة عالية الكفاءة ومنخفضة استهلاك الذاكرة ومتطابقة 1:1 مع الموقع لتحويل مكتبات الكتب ومذكرات الرياضيات والفيزياء والهندسة (150+ كتاباً) إلى مستندات Word (`.docx`) و Markdown (`.md`) **مباشرة عبر الموقع المجاني بدون الحاجة لأي مفتاح API**، عبر نواتين موحدتين (`lib/converter.js` و`lib/docx-builder.js`) مع ربط تلقائي بأمر واحد لـ OpenCode (`setup-opencode.mjs`)، توجيه تلقائي من روابط المعاينة المغلقة إلى رابط الموقع العام، التقطيع التكيّفي (`6→3→1`)، نقاط الاستئناف لكل دفعة صفحات (`.checkpoints/`)، وحفظ هيكل المجلدات الفرعية.

---

## 1. التثبيت والربط التلقائي السريع (بدون مفتاح API)

```bash
# على أنظمة Linux / macOS:
chmod +x install.sh && ./install.sh

# أو الربط التلقائي المباشر مع OpenCode بأمر واحد (مع نسخة احتياطية .bak):
node setup-opencode.mjs

# على أنظمة Windows:
install.bat
```

---

## 2. مُشغّل التيرمينال للدفعات (`batch-runner.js` و `batch_runner.py` — v3.5.0)

### أوامر التشغيل (Node.js):
```bash
node batch-runner.js --input="/path/to/books" --output="./converted_output" --bundle-size=15 --font-profile=bilingual_publication --diagrams=auto --numbering-preset=fix_anomalies_only
```

### أوامر التشغيل (Python 3):
```bash
python batch_runner.py --input="./my_books" --output="./converted" --bundle-size=15 --font-profile=bilingual_publication --diagrams=auto --numbering-preset=fix_anomalies_only
```

### المعلمات المتاحة:
- `--input`, `-i`: مسار مجلد الكتب (`.pdf`, `.docx`, `.md`, `.txt`, `.png`, `.jpg`, `.webp`).
- `--output`, `-o`: مسار مجلد المخرجات وحزم ZIP (افتراضي: `./converted_output`).
- `--bundle-size`, `-b`: عدد الكتب في كل حزمة ZIP مجدولة (افتراضي: `15`).
- `--font-profile`, `-f`: نسق الخطوط (`bilingual_publication` | `heritage_azhari` | `academic_editorial` | `modern_crisp` | `cairo_modern`).
- `--diagrams`, `-d`: وضع تحويل الرسومات والأشكال الهندسية (`auto` | `svg` | `crop` | `off`، الافتراضي: `auto`).
- `--numbering-preset`, `-n`: قالب محرك الترقيم الذكي (`exact_source` | `fix_anomalies_only` | `azhar_exam_clean` | `circled_mcq_academic` | `strip_all`).
- `--numbering-mode`: نمط الترقيم عند التصدير (`preserve_source` | `rebuild_clean` | `strip_all`).
- `--mode`, `-m`: وضع الاستخراج (`auto` | `server` | `offline` | `digital_only`).
- `--server`, `-s`: عنوان خادم التحويل (افتراضي: `https://pdf-to-word-markdown-text-converter.ai.studio`).
- `--team-code`: رمز دخول الفريق الاختياري عند تفعيل قفل الفريق.
- `--api-key`, `-k`: مفتاح Gemini API اختياري للعمل المباشر الاحتياطي دون الخادم.

---

## 3. خادم بروتوكول سياق النماذج (`mcp-server.js` — v3.5.0)

خادم متوافق 100% مع معيار **Model Context Protocol (MCP)** الإصدار `2024-11-05` عبر `stdio`، يضم **19 أداة** متطابقة 1:1 مع كامل مزايا الموقع ويتصل تلقائياً برابط الموقع المجاني `https://pdf-to-word-markdown-text-converter.ai.studio` **بدون الحاجة لأي مفتاح API** (وإن وُجد في الإعدادات رابط معاينة خاص مثل `ais-dev-*.run.app` يتم تحويله تلقائياً للرابط العام).

### إعداد OpenCode (`~/.config/opencode/opencode.json`):
```json
{
  "mcp": {
    "books-word-converter": {
      "type": "local",
      "enabled": true,
      "command": ["node", "/absolute/path/to/mcp-server.js"],
      "environment": {
        "CONVERTER_SERVER_URL": "https://pdf-to-word-markdown-text-converter.ai.studio"
      }
    }
  }
}
```

### إعداد Claude Desktop / Cursor / Windsurf:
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

### الأدوات المتاحة (19 أداة):

#### أ) التحويل والدفعات والتدقيق والمعالجة الموضعية:
1. **`scan_books_directory`**: مسح مجلد الكتب وحساب عدد الملفات وأحجامها.
2. **`convert_book_to_word`**: تحويل كتاب مفرد (PDF / صورة / Word / Markdown) إلى `.docx` و`.md` ببوابة جودة للنص العربي، تقطيع تكيّفي (`6→3→1`)، نقاط استئناف للقطع (`.checkpoints/`)، ودعم `diagram_mode` و`numbering_preset`.
3. **`batch_convert_folder`**: تحويل مجلد كامل في الخلفية دون حجب (`background: true` افتراضياً؛ يُعيد `jobId` فوراً لمنع انتهاء مهلة عميل MCP) مع حفظ هيكل المجلدات الفرعية (`علمي/`، `أدبي/`)، نقاط استئناف لكل قطعة، وحزم ZIP مجدولة.
4. **`get_batch_status`**: متابعة فورية لتقدم المهمة الخلفية عبر `job_id` و/أو قراءة حالة الاستئناف الذري من `batch_resume.json` وعدد نقاط التحقق النشطة في `.checkpoints/`.
5. **`audit_and_repair_document`**: تدقيق وإصلاح لغوي وترقيمي شامل لملفات `.docx` و`.md` مع الحفاظ على `<u>...</u>` والرسومات وإعادة تصدير `.docx`.
6. **`export_markdown_to_docx`**: تصدير فوري دون إنترنت من Markdown (شاملاً كتل `diagram-svg` وصور `data:image/*`) إلى `.docx` ثنائي اللغة مع تطبيق قوالب الترقيم.
7. **`smart_correct_document`**: معالجة موضعية دقيقة لنص أو ملف (`.md`/`.txt`/`.docx`) لضبط الترقيم، أبيات الشعر، بنية الامتحانات، وتسطير الإعراب `<u>` عبر `/api/smart-correct` مع وضع محلي حتمي احتياطي وتصدير اختياري إلى `.docx`.

#### ب) محرك الترقيم الذكي (Smart DOCX Numbering Studio — Offline):
8. **`scan_document_numbering`**: فحص تشخيصي عميق لأي ملف `.docx` أو `.pdf` أو `.md`، يكشف درجة السلامة (0-100)، جرد المستويات، والملاحظات الثماني (الترقيم المزدوج، `س١٤:` العائم، الاختيارات المكسورة، تكرار الأرقام، أقواس صح/خطأ الشاردة، تداخل `(أ)`، الأرقام المختلطة، وقوائم Word التلقائية `<w:numPr>`).
9. **`apply_numbering_blueprint`**: تطبيق قالب ترقيم (`fix_anomalies_only`، `azhar_exam_clean`، `circled_mcq_academic`، `exact_source`، `strip_all`) أو مخطط قواعد مخصص مباشرة على `.docx` (جراحياً داخل OOXML مع الحفاظ الكامل على الخطوط والألوان و`<w:u>` و`<w:br/>` والجداول والآيات) أو على `.md`.
10. **`sync_docx_numbering_with_pdf`**: مطابقة ترقيم أي ملف Word (`.docx`) حرفياً مع ملف الـ PDF الأصلي وإزالة أي قوائم `<w:numPr>` متعارضة أو ترقيم قديم مكدّس دون تكرار الترقيم أبداً.
11. **`restyle_or_strip_docx_numbering`**: مسح الترقيم كلياً (`strip`)، أو تثبيت قوائم Word التلقائية حسب نوعها الفعلي من `numbering.xml` (`flatten_auto_lists`)، أو توحيد النمط (`arabic_indic_dash`، `western_dash`، `arabic_paren`، `circled`، `arabic_letters_paren`).

#### ج) التجميع والبحث الدلالي (Smart Compiler Studio):
12. **`search_and_compile_sources`**: البحث الدلالي واللفظي عبر مجموعة ملفات (`.md`/`.txt`/`.docx`/`.pdf`) بوضع محلي كامل دون اتصال عبر `semanticSearchCore.js`، أو الاستعلام الموثّق (`ask`) وبناء خطة التجميع (`plan`) واستخراج الكتل (`extract`) عبر الخادم مع تصدير اختياري إلى `.docx`/`.md`.

#### د) المهام الخلفية والتشخيص:
13. **`manage_server_jobs`**: إدارة مهام التحويل الخلفية المستمرة على الخادم (`/api/jobs`): `list`، `status`، `submit` (مع `diagram_mode`)، `cancel`، `resume`، `download_docx`.
14. **`check_pipeline_health`**: فحص حي لجاهزية الخادم، المحرك المحلي، محرك الستايلات وتصدير IDML (`stylingEngineReady` / `idmlExportReady` / `prePublishAuditReady`)، محرك الرسومات الهندسية، محرك الترقيم الذكي، البحث الدلالي، المعالجة الموضعية، وأنساق الخطوط المعتمدة.

#### هـ) محرك ستايلات Word و Adobe InDesign وتصدير IDML وفحص ما قبل النشر (Offline):
15. **`inspect_docx_styles`**: تحليل فقرات أي ملف Word (`.docx`) وتصنيفها تلقائياً إلى 16 دوراً دلالياً (`PS_BookTitle`، `PS_UnitHeading`، `PS_QuranVerse`، `PS_ArabicPoetry`، `PS_QuestionStem`، `PS_McqOption`، إلخ) مع رصد التسطير والآيات والأشعار.
16. **`inspect_template_styles`**: قراءة أي قالب مصمم (`.docx` أو `.dotx`) واستخراج جميع ستايلات الفقرات والحروف من `word/styles.xml` مع اقتراح خريطة ربط تلقائية.
17. **`apply_docx_styles`**: حقن ستايلات Word و Adobe InDesign الحقيقية (`word/styles.xml`، `<w:pStyle>`، `<w:rStyle>`، `<w:bidi/>`) وتنظيف التنسيقات المباشرة وحفظ تسطير الإعراب `<w:u>` مع خيار تصدير حزمة التسليم الكاملة `delivery.zip` (شاملة `.docx` المنسّق وحزمة `.idml` المطابقة و`InDesign_Style_Map.txt` و`style_manifest.json` و`pre_publish_qa_report.json`).
18. **`export_indesign_idml`**: تصدير مباشر دون اتصال إلى صيغة **Adobe InDesign IDML (`.idml`)** مطابقة 1:1 لجميع ستايلات الفقرات والحروف المعتمدة (أو قالب المصمم المرفوع) مع World-Ready Composer للغة العربية وحفظ الرسم العثماني `﴿...﴾` وتسطير الإعراب `<w:u>` والجداول الأصلية.
19. **`audit_pre_publish`**: تشغيل بوابة فحص ما قبل النشر (8 فحوصات حتمية) للتأكد من تغطية الستايلات، اتجاه RTL، الرسم العثماني، التسطير، خلو الترقيم المزدوج، وجاهزية الاستيراد إلى InDesign.
