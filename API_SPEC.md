# وثيقة مواصفات وعقد واجهة برمجة التطبيقات (API Specification & Contracts)

تحدد هذه الوثيقة العقد البرمجي الكامل لخادم **PDF Converter**، وتشمل مسارات التحويل، المهام الخلفية المستمرة على الخادم، مصفوفة نماذج جيمناي المجانية النشطة، أقفال الفريق، وحزم CLI / MCP.

---

## 1. نظرة عامة على المسارات (Endpoints Overview)

| المسار | الطريقة | المصادقة | الوصف |
| :--- | :--- | :--- | :--- |
| `/api/ping` | `GET` | عام | نبضة سريعة لإبقاء الاتصال حياً ومزامنة الاستيقاظ من الخمول |
| `/api/health` | `GET` | عام | فحص صحة الخادم وحالة التجمع الديناميكي للموديلات |
| `/api/info` | `GET` | محمي بالقفل | التوثيق البرمجي الحي، الميزات، ونطاق الخادم العام |
| `/api/auth/status` | `GET` | عام | حالة قفل الفريق، مصدر القفل، ورابط المشاركة العام |
| `/api/auth/verify` | `POST` | عام | التحقق من رمز الفريق وإصدار كوكي الجلسة + توكن `X-Team-Session` |
| `/api/auth/logout` | `POST` | عام | مسح كوكي جلسة الفريق من المتصفح |
| `/api/auth/config` | `POST` | جلسة موثقة | تفعيل أو تحديث أو تعطيل رمز دخول الفريق من لوحة المشرف |
| `/api/auth/revoke-all` | `POST` | جلسة موثقة | إنهاء كافة جلسات الفريق الحالية وإعادة ضبط التوثيق (`sessionEpoch`) |
| `/api/models/status` | `GET` | محمي بالقفل | عرض مصفوفة النماذج المجانية وحالة الحصص والتبريد |
| `/api/models/refresh` | `POST` | محمي بالقفل | فحص حي فوري لقائمة نماذج `@google/genai` وتدويرها |
| `/api/extract-direct-pdf` | `POST` | محمي بالقفل | استخراج رقمي فوري للنصوص والخطوط السفلية `<u>...</u>` دون استهلاك حصة |
| `/api/convert-pdf` | `POST` | محمي بالقفل | تفريغ وتنسيق PDF أو صورة عبر جيمناي مع تدوير النماذج المجانية |
| `/api/smart-correct` | `POST` | محمي بالقفل | المعالجة الموضعية الذكية لنص أو فقرة (ضبط الترقيم، الشعر، الامتحانات، التسطير `<u>...</u>`) |
| `/api/contextual-check` | `POST` | محمي بالقفل | التدقيق السياقي الشرعي والمصدري للآيات والأحاديث والمصطلحات |
| `/api/grammar-syntax-check` | `POST` | محمي بالقفل | التحليل النحوي والتركيبي واكتشاف البتر المفتوح في الجمل العربية |
| `/api/export-docx` | `POST` | محمي بالقفل | توليد مستند Word (`.docx`) عبر محرك التخطيط ثنائي اللغة (RTL/LTR) |
| `/api/docx/styles/kits` | `GET` | محمي بالقفل | استرجاع حزم ستايلات المصممين الجاهزة (Word و Adobe InDesign) والأدوار الدلالية الـ 16 |
| `/api/docx/styles/analyze` | `POST` | محمي بالقفل | تحليل فقرات مستند Word أو Markdown وتصنيفها تلقائياً إلى أدوار دلالية للستايلات |
| `/api/docx/styles/inspect-template` | `POST` | محمي بالقفل | فحص قالب مصمم (`.docx`/`.dotx`) واستخراج ستايلاته واقتراح خريطة ربط تلقائية |
| `/api/docx/styles/apply` | `POST` | محمي بالقفل | حقن ستايلات Word و InDesign الحقيقية (`word/styles.xml`) وتصدير ملف Word أو حزمة تسليم ZIP شاملة ملف `.idml` و`InDesign_Style_Map.txt` |
| `/api/docx/styles/export-idml` | `POST` | محمي بالقفل | تصدير مباشر إلى حزمة **Adobe InDesign IDML (`.idml`)** مطابقة 1:1 لستايلات الفقرات والحروف المعتمدة (أو قالب المصمم المرفوع) مع World-Ready Composer للغة العربية |
| `/api/docx/publish-audit` | `POST` | محمي بالقفل | تشغيل بوابة فحص ما قبل النشر (8 فحوصات حتمية لجودة الطباعة و InDesign) |
| `/api/analytics/studio-summary` | `GET` | محمي بالقفل | استرجاع مؤشرات وتحليلات الاستوديو المجمّعة (الصفحات، طرق الاستخراج، جودة الملفات) |
| `/api/docx/numbering/scan` | `POST` | محمي بالقفل | فحص وتحليل أنماط الترقيم والقوائم التلقائية والشذوذ والترقيم المزدوج في Word أو Markdown |
| `/api/docx/numbering/apply-rules` | `POST` | محمي بالقفل | تطبيق قوالب وقواعد الترقيم المخصصة (إصلاح الشذوذ، الأكاديمي، الأزهري، الاختيارات الدائرية) |
| `/api/docx/numbering/strip` | `POST` | محمي بالقفل | تجريد جميع أنماط الترقيم والقوائم التلقائية من مستند Word دون المساس بتنسيق النص |
| `/api/docx/numbering/sync-with-pdf` | `POST` | محمي بالقفل | مزامنة ترقيم مستند Word (`.docx`) ليطابق ترقيم PDF الأصلي حرفياً مع إزالة القوائم المتعارضة |
| `/api/docx/numbering/restyle` | `POST` | محمي بالقفل | توحيد نمط الترقيم أو تفكيك قوائم Word التلقائية إلى نص صريح ثابت (`flatten_auto_lists`) |
| `/api/jobs` | `GET` / `POST` | محمي بالقفل | سرد المهام الخلفية أو رفع ملف PDF/صورة للمعالجة المستمرة في `.jobs/` |
| `/api/jobs/:id` | `GET` / `DELETE` | محمي بالقفل | استرجاع حالة/نتيجة مهمة خلفية أو حذفها (بمعرفات محققة المسار) |
| `/api/jobs/:id/download-docx` | `GET` | محمي بالقفل | تنزيل ناتج المهمة الخلفية مباشرة بصيغة Word (`.docx`) |
| `/api/jobs/:id/cancel` | `POST` | محمي بالقفل | إيقاف المهمة الخلفية مؤقتاً مع حفظ الصفحات المنجزة |
| `/api/jobs/:id/resume` | `POST` | محمي بالقفل | استئناف المهمة الخلفية من آخر صفحة منجزة |
| `/api/compiler/plan` | `POST` | محمي بالقفل | بناء خطة التجميع الذكي وتصنيف الدروس والمحاور |
| `/api/compiler/extract` | `POST` | محمي بالقفل | استخراج وتجميع الكتل المواضيعية والأبواب من المصادر المحددة |
| `/api/compiler/refine` | `POST` | محمي بالقفل | تنقيح وصياغة مسودة الكراسة أو التجميع حسب توجيهات المستخدم |
| `/api/compiler/ask` | `POST` | محمي بالقفل | الإجابة الاستعلامية المباشرة والموثقة من داخل المصادر المختارة |
| `/api/compiler/semantic-search` | `POST` | محمي بالقفل | البحث الدلالي واللفظي الهجين بالمتجهات عبر فقرات المصادر |
| `/api/cli/tools-info` | `GET` | محمي بالقفل | بيانات أدوات MCP v3.5.0 (19 أداة)، وحدات النواة الـ 9 (شاملة `docxStylingCore.js` و`indesignIdmlCore.js`) + وحدتَي `lib/converter.js` و`lib/docx-builder.js` + `setup-opencode.mjs` المضمنة، وحزم ستايلات المصممين وأنساق الخطوط المعتمدة |
| `/api/cli/download/:name` | `GET` | محمي بالقفل | تنزيل حزمة التثبيت `bundle.zip` (شاملة `setup-opencode.mjs`، `lib/converter.js`، `lib/docx-builder.js`، 9 وحدات نواة، محرك ستايلات Word و InDesign وتصدير IDML وفحص النشر، والمهام الخلفية غير الحاجبة) أو سكربتات CLI و MCP المستقلة |
| `/api/links-guide/download` | `GET` | محمي بالقفل | تنزيل دليل الروابط الشامل `LINKS_GUIDE.md` |
| `/api/client/policy` | `GET` | محمي بالقفل | استرجاع سياسة الموقع والمستخدم الحالية (حالة الإتاحة، رسائل المشرف، الحدود، والمزايا المسموحة) |
| `/api/client/telemetry` | `POST` | محمي بالقفل | تسجيل وتحديث دورة حياة التحويل (`started` / `completed` / `paused` / `failed` / `blocked`) وعدد الصفحات |
| `/api/client/sync-history` | `POST` | محمي بالقفل | مزامنة تحويلات المتصفح السابقة (`IndexedDB`) مع خادم الحوكمة دون استهلاك حصة اليوم |
| `/api/admin/overview` | `GET` | محمي بالقفل | ملخص لوحة المشرف الشامل: إعدادات المنصة، المستخدمين المتتبعين، وسجل التحويلات التفصيلي |
| `/api/admin/sync-history` | `POST` | محمي بالقفل | فحص مجلد `.jobs/` لاسترداد التحويلات السابقة وإعادة احتساب إحصائيات المستخدمين |
| `/api/admin/controls` | `POST` | محمي بالقفل | تحديث إعدادات التحكم الشامل (إيقاف الموقع، إيقاف التحويلات + رسالة مخصصة، إعلان علوي، وحدود الاستخدام) |
| `/api/admin/users/:clientId` | `PATCH` / `DELETE` | محمي بالقفل | تعديل صلاحيات مستخدم فردي (`allow` / `block_conversions` / `block_site`، رسالة مخصصة، حظر IP، تصفير الحصة) أو حذفه |
| `/api/admin/logs` | `DELETE` | محمي بالقفل | مسح سجل التحويلات كلياً أو لمستخدم محدد |

> يُمرر العميل تلقائياً ترويستَي `X-Client-Id` و`X-Client-Device` عبر `apiFetch()` لربط الطلبات بملف المستخدم والرقابة التفصيلية في `.jobs/governance.json`.

---

## 2. عقد تحويل المستندات (`POST /api/convert-pdf`)

### معايير الطلب (Request Parameters):
- **النطاق المرجعي:** `https://pdf-to-word-markdown-text-converter.ai.studio/api/convert-pdf`
- **الترويسة:** `Content-Type: application/json` (مع كوكي الجلسة أو `X-Team-Session` عند تفعيل قفل الفريق)
- **الحد الأقصى لحجم جسم الطلب (HTTP Body):** `250MB`
- **الحد الأقصى لحجم Base64 للقطعة الواحدة:** `24MB`
- **الحجم الموصى به لكل قطعة:** 2 إلى 4 صفحات للكتب المصورة الممسوحة ضوئياً (لضمان الدقة الحرفية ومنع انقطاع الحصص).
- **فحص الترويسات السحرية (Magic Bytes Validation):** `%PDF` لملفات PDF، و`\x89PNG` لصور PNG، و`\xFF\xD8` لصور JPEG، و`RIFF....WEBP` لصور WebP.

### جسم الطلب (Request Body JSON):
```json
{
  "pdfBase64": "JVBERi0xLjQK...",
  "filename": "statics_exam.pdf",
  "options": {
    "direction": "rtl",
    "preserveHandwriting": true,
    "diagramMode": "auto"
  }
}
```
> قيم `diagramMode`: `"auto"` (الافتراضي: إعادة بناء هندسية متجهية `diagram-svg` مع قص دقيق للأشكال العضوية)، `"svg"` (متجهات SVG)، `"crop"` (قص دقيق من المصدر مع تبييض الخلفية)، أو `"off"` (نص فقط).

### الاستجابة الناجحة (`HTTP 200 OK`):
```json
{
  "success": true,
  "data": {
    "title": "تمارين الازدواج — الاستاتيكا",
    "detectedLanguage": "Arabic",
    "textDirection": "rtl",
    "pageCountEstimate": 3,
    "markdown": "# تمارين الازدواج\n\nس١: أوجد عزم الازدواج...\n```diagram-svg\n<svg ...>...</svg>\n```\n...",
    "plainText": "تمارين الازدواج\n\nس١: أوجد عزم الازدواج...",
    "hasArabicText": true,
    "hasTables": false,
    "hasMathOrScience": true,
    "hasDiagrams": true,
    "diagramsCount": 12
  }
}
```

### سياسة معالجة الأخطاء وحدود الطلبات (`HTTP 429 Too Many Requests`):
عند بلوغ حد الطلبات بالدقيقة أو نفاد حصة نموذج مؤقتاً، يدور الخادم تلقائياً عبر تجمع النماذج المجانية النشطة؛ وإذا استنفدت جميعها يعيد استجابة JSON تتضمن مدة الانتظار الموصى بها:
```json
{
  "success": false,
  "error": "تم بلوغ حد الطلبات اللحظي في الدقيقة (Rate limit). يرجى الانتظار ثوانٍ قليلة...",
  "isRateLimit": true,
  "isUnavailable": false,
  "isPeakDemand": false,
  "retryAfterSeconds": 15
}
```

---

## 3. التدوير الديناميكي للنماذج المجانية (`sharedModelPool`)

بدلاً من الاعتماد على نموذج ثابت أو نماذج مدفوعة/متخصصة، يستخدم الخادم `server/modelPool.ts` لفحص نماذج `@google/genai` الحية عبر `ai.models.list()` وتدوير النماذج المجانية المتاحة تلقائياً:

1. `gemini-4-hydrogen` (`ThinkingLevel.LOW`)
2. `gemini-3.8-flash` (`ThinkingLevel.LOW`)
3. `gemini-3.7-flash` (`ThinkingLevel.LOW`)
4. `gemini-3.6-flash` (`ThinkingLevel.MINIMAL`)
5. `gemini-3.5-flash` (`ThinkingLevel.MINIMAL`)
6. `gemini-3.1-flash-lite` (`ThinkingLevel.MINIMAL`)
7. `gemini-2.5-flash` (بدون `thinkingConfig` للنماذج السابقة للجيل الثالث)

تتم تصفية النماذج المدفوعة أو غير النصية تلقائياً (`carbon`, `argon`, `image`, `lyria`, `omni`, `embedding`, `decision`, `-tts`, `-live`, `pro` المستقلة)، وتُطبيق دالة `buildSafeThinkingConfig(modelId)` على كل استدعاء.

---

## 4. تحميل حزمة الـ CLI و الـ MCP الجاهزة (`/api/cli/download/:scriptName` — v3.2.0)

| المعامل `:scriptName` | نوع المحتوى المُعاد | الوصف |
| :--- | :--- | :--- |
| `bundle` أو `bundle.zip` | `application/zip` | حزمة متكاملة v3.2.0 تحوي سكربتات Node.js و Python و MCP (14 أداة متطابقة 1:1 مع الموقع) و `package.json` و `README.md` وجميع وحدات النواة الـ 7 (`arabicPipelineCore.js`، `typographyDocxCore.js`، `transcriptionPrompt.js`، `diagramCore.js`، `docxNumberingCore.js`، `docxNumberingRulesCore.js`، `semanticSearchCore.js`) |
| `mcp-server` | `application/javascript` | خادم بروتوكول سياق النماذج `mcp-server.js` v3.2.0 مع 14 أداة، دعم `diagram_mode` (`auto|svg|crop|off`) وتضمين الرسومات المتجهية SVG و PNG في `.docx`، ودعم `TEAM_ACCESS_CODE` |
| `batch-runner-js` | `application/javascript` | مُشغل التيرمينال للدفعات `batch-runner.js` v3.2.0 مع دعم `--diagrams` و`--numbering-preset` و`--numbering-mode` و`--team-code` |
| `batch-runner-py` | `text/x-python` | مشغل بايثون `batch_runner.py` v3.2.0 مع `--diagrams`، استخراج رقمي أولاً، ترويسة `x-goog-api-key` الآمنة، وتصدير `.docx` عبر `/api/export-docx` |
| `package.json` | `application/json` | ملف إعدادات الحزم v3.2.0 مع `"type": "module"` و`@google/genai` |
| `install.sh` | `application/x-sh` | سكربت التثبيت التلقائي لنظام Linux / macOS |
| `install.bat` | `application/x-bat` | سكربت التثبيت التلقائي لنظام Windows |

يتم ضبط النطاق المرجعي في كافة السكربتات المحملة تلقائياً إلى النطاق العام المعتمد `https://pdf-to-word-markdown-text-converter.ai.studio`.
