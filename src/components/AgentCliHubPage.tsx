import React, { useEffect, useRef, useState } from 'react';
import { checkApiHealth } from '../api/modelsApi';
import {
  downloadCliArtifactBlob,
  fetchCliToolsInfo,
  type CliToolCategory,
  type CliToolDescriptor,
} from '../api/cliHubApi';
import { getCliServerOrigin } from '../config/adminDeployment';
import {
  ArrowRight,
  Terminal,
  Download,
  Copy,
  Check,
  FolderArchive,
  RefreshCw,
  Server,
  Layers,
  ShieldCheck,
  FileCode,
  CheckCircle2,
  X,
  Play,
  ListOrdered,
  FileCheck2,
  Wrench,
} from 'lucide-react';

interface AgentCliHubPageProps {
  onBack: () => void;
  embedded?: boolean;
}

const DEFAULT_MCP_TOOLS: CliToolDescriptor[] = [
  {
    name: 'scan_books_directory',
    category: 'conversion',
    offlineCapable: true,
    description: 'مسح مجلد الكتب وحساب عدد الصفحات والأحجام (PDF / Word / Markdown / Images)',
  },
  {
    name: 'convert_book_to_word',
    category: 'conversion',
    offlineCapable: true,
    description: 'تحويل كتاب إلى Word (.docx) ببوابة جودة عربي وتقطيع تكيّفي (6→3→1) ونقاط استئناف لكل قطعة مع تحويل الرسومات (SVG/Crop) وحفظ التسطير <u>',
  },
  {
    name: 'batch_convert_folder',
    category: 'conversion',
    offlineCapable: true,
    description: 'تحويل مجمّع غير حاجب (Background job_id) يحفظ هيكل المجلدات الفرعية ونقاط الاستئناف للقطع ويُؤرشف حزم ZIP مجدولة',
  },
  {
    name: 'audit_and_repair_document',
    category: 'conversion',
    offlineCapable: true,
    description: 'تدقيق وإصلاح ملفات Markdown أو Word (.docx) محلياً مع حفظ الرسومات والتسطير والأسطر الناعمة',
  },
  {
    name: 'export_markdown_to_docx',
    category: 'conversion',
    offlineCapable: true,
    description: 'تحويل فوري دون إنترنت من Markdown إلى مستند Word (.docx) ثنائي اللغة مع دمج الرسومات المتجهية والمقتطعة',
  },
  {
    name: 'smart_correct_document',
    category: 'conversion',
    offlineCapable: true,
    description: 'معالجة موضعية دقيقة لضبط الترقيم، أبيات الشعر، بنية الامتحانات، وتسطير الإعراب <u> مع وضع محلي احتياطي',
  },
  {
    name: 'scan_document_numbering',
    category: 'numbering',
    offlineCapable: true,
    description: 'تحليل ترقيم Word أو Markdown واكتشاف الترقيم المزدوج والقوائم التلقائية والاختيارات المعطوبة',
  },
  {
    name: 'apply_numbering_blueprint',
    category: 'numbering',
    offlineCapable: true,
    description: 'تطبيق قوالب الترقيم (إصلاح الشذوذ، الأكاديمي/الأزهري، الاختيارات الدائرية) محلياً',
  },
  {
    name: 'sync_docx_numbering_with_pdf',
    category: 'numbering',
    offlineCapable: true,
    description: 'مزامنة ترقيم مستند Word ليطابق ترقيم PDF الأصلي حرفياً دون تكرار أو قوائم متعارضة',
  },
  {
    name: 'restyle_or_strip_docx_numbering',
    category: 'numbering',
    offlineCapable: true,
    description: 'توحيد نمط الترقيم أو تفكيك قوائم Word التلقائية إلى نص صريح أو تجريد الترقيم بالكامل',
  },
  {
    name: 'search_and_compile_sources',
    category: 'compiler',
    offlineCapable: true,
    description: 'بحث دلالي ولفظي عبر الكتب والامتحانات (.md / .docx / .pdf) دون اتصال، أو الاستعلام وتجميع الكراسات عبر الخادم',
  },
  {
    name: 'manage_server_jobs',
    category: 'jobs',
    offlineCapable: false,
    description: 'إدارة مهام التحويل الخلفية على الخادم (/api/jobs): سرد، إرسال، متابعة، إيقاف، استئناف، وتنزيل Word',
  },
  {
    name: 'get_batch_status',
    category: 'jobs',
    offlineCapable: true,
    description: 'متابعة فورية لتقدم المهام الخلفية (job_id) وحالة الاستئناف الذري ونقاط التحقق (.checkpoints) وتقارير الحزم',
  },
  {
    name: 'check_pipeline_health',
    category: 'jobs',
    offlineCapable: true,
    description: 'فحص جاهزية الخادم والوضع المحلي ومحرك الترقيم والبحث الدلالي وأنساق الخطوط المعتمدة',
  },
  {
    name: 'inspect_docx_styles',
    category: 'styling',
    offlineCapable: true,
    description: 'تحليل فقرات مستند Word (.docx) وتصنيفها إلى 16 دوراً دلالياً لـ Word و InDesign محلياً',
  },
  {
    name: 'inspect_template_styles',
    category: 'styling',
    offlineCapable: true,
    description: 'قراءة قوالب المصمم (.docx / .dotx) واستخراج ستايلات الفقرات والحروف واقتراح خريطة الربط',
  },
  {
    name: 'apply_docx_styles',
    category: 'styling',
    offlineCapable: true,
    description: 'حقن ستايلات Word و InDesign الحقيقية (word/styles.xml) وتنظيف التنسيقات المباشرة وتصدير حزمة التسليم ZIP شاملة ملف .idml',
  },
  {
    name: 'export_indesign_idml',
    category: 'styling',
    offlineCapable: true,
    description: 'تصدير مباشر دون اتصال إلى صيغة Adobe InDesign IDML (.idml) مطابقة 1:1 لستايلات الفقرات والحروف المعتمدة',
  },
  {
    name: 'audit_pre_publish',
    category: 'styling',
    offlineCapable: true,
    description: 'بوابة فحص ما قبل النشر (8 فحوصات): تغطية الستايلات، RTL، الرسم العثماني، التسطير، وجاهزية InDesign',
  },
  {
    name: 'autofix_docx_pre_publish',
    category: 'styling',
    offlineCapable: true,
    description: 'إصلاح تلقائي فوري لملف Word: تنظيف الترقيم المزدوج، تطبيق الستايلات، فرض RTL، وإعادة الفحص مع مقارنة قبل/بعد',
  },
  {
    name: 'inspect_indesign_idml',
    category: 'styling',
    offlineCapable: true,
    description: 'فحص حزمة Adobe InDesign IDML قبل التنزيل: خريطة الستايلات، الخطوط، الألوان، أبعاد الصفحة، وإحصائيات القرآن والتسطير',
  },
  {
    name: 'batch_export_styled_word_and_idml',
    category: 'styling',
    offlineCapable: true,
    description: 'تصدير مجمّع لعدة فصول Word (.docx) حتى 20 ملفاً بنفس القالب إلى حزمة ZIP تضم Word و InDesign IDML وتقارير الجودة',
  },
  {
    name: 'run_book_factory',
    category: 'styling',
    offlineCapable: true,
    description: 'مصنع الكتاب بضغطة واحدة: إصلاح الترقيم والستايلات وتصدير Word و InDesign IDML وإثبات الطباعة وتقرير الجودة في حزمة ZIP واحدة',
  },
  {
    name: 'generate_print_proof',
    category: 'styling',
    offlineCapable: true,
    description: 'توليد إثبات طباعة RTL بصفحات متقابلة بالهوامش والترويسات وترقيم الصفحات وعلامات القطع للمراجعة وحفظه كـ PDF',
  },
];

const CATEGORY_META: Record<
  CliToolCategory,
  { title: string; subtitle: string; toneClass: string }
> = {
  conversion: {
    title: 'أدوات التحويل والتدقيق والمعالجة الموضعية',
    subtitle: 'استخراج رقمي أولاً، حفظ التسطير <u>، المعالجة الموضعية، وتصدير Word ثنائي اللغة',
    toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
  },
  styling: {
    title: 'أدوات ستايلات Word و InDesign وفحص ما قبل النشر (Offline Ready)',
    subtitle: 'تصنيف الفقرات، قراءة قوالب المصمم، حقن word/styles.xml، وتصدير حزمة التسليم وفحص الجاهزية',
    toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
  },
  numbering: {
    title: 'أدوات محرك الترقيم الدقيق (Offline Ready)',
    subtitle: 'فحص الشذوذ، تطبيق القوالب، المزامنة الحرفية مع PDF، وتفكيك قوائم Word التلقائية',
    toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
  },
  compiler: {
    title: 'أدوات البحث الدلالي والتجميع الذكي',
    subtitle: 'بحث محلي بالمعاني والجذور عبر الكتب، واستعلام وتخطيط وتجميع الكراسات',
    toneClass: 'text-[#1B4D3E] dark:text-[#56A88B]',
  },
  jobs: {
    title: 'أدوات المهام الخلفية والتشخيص',
    subtitle: 'إدارة المهام المستمرة في الخلفية وفحص الجاهزية وحالة الدفعات',
    toneClass: 'text-[#7A541C] dark:text-[#E8C98A]',
  },
};

export const AgentCliHubPage: React.FC<AgentCliHubPageProps> = ({ onBack, embedded = false }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [pingResult, setPingResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [mcpVersion, setMcpVersion] = useState<string>('3.7.0');
  const [mcpTools, setMcpTools] = useState<CliToolDescriptor[]>(DEFAULT_MCP_TOOLS);
  const [activeCategory, setActiveCategory] = useState<'all' | CliToolCategory>('all');
  const [mcpClientTab, setMcpClientTab] = useState<'opencode' | 'claude_cursor'>('opencode');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const serverUrl = getCliServerOrigin();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetchCliToolsInfo().then((info) => {
      if (!active || !info) return;
      if (info.serverVersion) setMcpVersion(info.serverVersion);
      if (Array.isArray(info.tools) && info.tools.length > 0) {
        setMcpTools(info.tools);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadScript = async (endpoint: string, filename: string) => {
    try {
      const blob = await downloadCliArtifactBlob(endpoint);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setPingResult({ ok: false, message: `تعذر تنزيل الملف (${filename}).` });
    }
  };

  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey(null);
        copyTimerRef.current = null;
      }, 3000);
    } catch {
      setPingResult({ ok: false, message: 'تعذر النسخ التلقائي إلى الحافظة.' });
    }
  };

  const handleTestPing = async () => {
    setIsPinging(true);
    setPingResult(null);
    try {
      const res = await checkApiHealth();
      if (res.ok) {
        const versionTag = res.data?.mcpVersion ? ` · MCP v${res.data.mcpVersion}` : '';
        setPingResult({
          ok: true,
          message: `المحرك يعمل بنجاح ومستعد لاستقبال الكتب مجاناً${versionTag} (${res.data?.models?.join('، ') || 'الخدمة المجانية'})`,
        });
      } else {
        setPingResult({ ok: false, message: `تعذر الاتصال بالمحرك (${res.status})` });
      }
    } catch (e: any) {
      setPingResult({
        ok: false,
        message: `خطأ في الاتصال: ${e.message || 'فشل الاتصال بالخادم'}`,
      });
    } finally {
      setIsPinging(false);
    }
  };

  const mcpConfigClaudeJson = JSON.stringify(
    {
      mcpServers: {
        'books-word-converter': {
          command: 'node',
          args: ['/path/to/mcp-server.js'],
          env: {
            CONVERTER_SERVER_URL: serverUrl,
          },
        },
      },
    },
    null,
    2
  );

  const mcpConfigOpenCodeJson = JSON.stringify(
    {
      mcp: {
        'books-word-converter': {
          type: 'local',
          enabled: true,
          command: ['node', '/path/to/mcp-server.js'],
          environment: {
            CONVERTER_SERVER_URL: serverUrl,
          },
        },
      },
    },
    null,
    2
  );

  const activeMcpConfigJson =
    mcpClientTab === 'opencode' ? mcpConfigOpenCodeJson : mcpConfigClaudeJson;

  const cliCommandNode = `node batch-runner.js --input="D:/books" --output="D:/word_output" --bundle-size=15 --diagrams=auto --numbering-preset=fix_anomalies_only --server="${serverUrl}"`;
  const cliCommandPy = `python batch_runner.py --input="./my_books" --output="./converted" --bundle-size=15 --diagrams=auto --numbering-preset=fix_anomalies_only --server="${serverUrl}"`;

  const automationScriptSpec = `# مواصفات التشغيل التلقائي لدفعات الكتب (MCP & CLI v${mcpVersion})
# رابط خادم التحويل المجاني المباشر (بدون مفتاح API): ${serverUrl}
# فحص الجاهزية: GET ${serverUrl}/api/health
# دليل أدوات MCP (${mcpTools.length} أداة): GET ${serverUrl}/api/cli/tools-info
# تنزيل الحزمة الكاملة: ${serverUrl}/api/cli/download/bundle

أمر الربط التلقائي مع OpenCode (أمر واحد بدون مفتاح):
node setup-opencode.mjs

أمر التشغيل المباشر (Node.js):
${cliCommandNode}

أمر التشغيل المباشر (Python 3 مع تصدير Word المعاير):
${cliCommandPy}

تكوين OpenCode (~/.config/opencode/opencode.json):
${mcpConfigOpenCodeJson}

تكوين Claude Desktop / Cursor:
${mcpConfigClaudeJson}`;

  const visibleCategories: CliToolCategory[] =
    activeCategory === 'all' ? ['styling', 'conversion', 'numbering', 'compiler', 'jobs'] : [activeCategory];

  return (
    <div
      className={
        embedded
          ? 'w-full space-y-6 font-sans'
          : 'max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-10 space-y-6 font-sans'
      }
      dir="rtl"
    >
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E0D8] dark:border-[#2A2825]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة لصفحة التحويل الرئيسية"
              className="p-2.5 rounded-xl bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2E2C28] hover:bg-[#FAF8F4] dark:hover:bg-[#1C1B18] text-[#4C4740] dark:text-[#E5E0D8] cursor-pointer flex items-center justify-center shrink-0"
              title="العودة لصفحة التحويل الرئيسية"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-[#171614] dark:text-[#F2EFE9] tracking-tight">
                مركز الأتمتة وسطـر الأوامر (CLI & MCP Hub)
              </h1>
              <p className="text-xs sm:text-sm text-[#5E584F] dark:text-[#968F83] mt-1 tabular-nums">
                <span className="font-mono font-semibold text-[#1B4D3E] dark:text-[#56A88B]">v{mcpVersion}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-semibold text-[#1B4D3E] dark:text-[#56A88B]">{mcpTools.length} أداة MCP متطابقة مع الموقع</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>ضبط الترقيم، المعالجة الموضعية، والبحث الدلالي المحلي</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="self-start sm:self-auto px-4 py-2 text-xs sm:text-sm font-bold bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] rounded-lg cursor-pointer"
          >
            العودة للرئيسية
          </button>
        </div>
      )}

      {/* Spec Copy Card */}
      <section className="p-6 bg-[#171614] dark:bg-[#121622] text-white rounded-2xl border border-[#2A2825] space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-base sm:text-xl font-bold text-white">
              الربط البرمجي الشامل وحزمة الأتمتة v{mcpVersion}
            </h2>
            <span className="text-xs font-mono text-[#56A88B] tabular-nums">
              1:1 Website Parity · Offline Ready
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#C5BEB3] leading-relaxed max-w-3xl">
            تشمل الحزمة المحدثة كافة قدرات الموقع: محرك الترقيم الكامل (مزامنة PDF وتفكيك قوائم Word وإصلاح الشذوذ)، المعالجة الموضعية، البحث الدلالي المحلي، الاستخراج الرقمي أولاً، حفظ الخطوط السفلية{' '}
            <code className="font-mono text-[#56A88B]">&lt;u&gt;</code>، والربط المباشر مع المهام الخلفية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleDownloadScript('/api/cli/download/bundle', 'books-word-converter-cli.zip')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B4D3E] hover:bg-[#1B4D3E] text-white font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل الحزمة الكاملة v{mcpVersion} (.zip)</span>
          </button>

          <button
            type="button"
            onClick={() => copyToClipboard(automationScriptSpec, 'masterPrompt')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
          >
            {copiedKey === 'masterPrompt' ? (
              <>
                <Check className="w-4 h-4 text-[#56A88B]" />
                <span>تم نسخ المواصفات وأوامر التشغيل</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>نسخ مواصفات الربط وأوامر التشغيل</span>
              </>
            )}
          </button>

          <span className="text-xs text-[#C5BEB3] flex items-center gap-1.5 tabular-nums">
            <ShieldCheck className="w-4 h-4 text-[#56A88B]" />
            <span>8 وحدات نواة + وحدتا تشغيل موحدتان · يعمل دون اتصال لستايلات Word و InDesign والترقيم</span>
          </span>
        </div>
      </section>

      {/* Section 1: CLI Runner */}
      <section className="p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 flex items-center justify-center text-[#1B4D3E] dark:text-[#56A88B]">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
                1. مشغل سطر الأوامر المستقل (CLI Batch Runner v{mcpVersion})
              </h2>
              <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                استخراج رقمي فوري أولاً، إصلاح تلقائي للترقيم، تصدير Word معاير من Node.js و Python، واستئناف تلقائي
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => void handleDownloadScript('/api/cli/download/batch-runner-js', 'batch-runner.js')}
            className="p-3.5 text-right bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 hover:bg-[#1B4D3E]/10 dark:hover:bg-[#1B4D3E]/20 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 rounded-xl flex flex-col justify-between cursor-pointer"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono font-bold text-xs text-[#1B4D3E] dark:text-[#56A88B]">
                batch-runner.js
              </span>
              <Download className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
            </div>
            <span className="text-[11px] text-[#5E584F] dark:text-[#968F83]">مشغل Node.js + محرك الترقيم</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadScript('/api/cli/download/run-batch-bat', 'run_batch.bat')}
            className="p-3.5 text-right bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 hover:bg-[#1B4D3E]/10 dark:hover:bg-[#1B4D3E]/20 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 rounded-xl flex flex-col justify-between cursor-pointer"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono font-bold text-xs text-[#1B4D3E] dark:text-[#56A88B]">
                run_batch.bat
              </span>
              <Play className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
            </div>
            <span className="text-[11px] text-[#5E584F] dark:text-[#968F83]">تشغيل لويندوز</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadScript('/api/cli/download/batch-runner-py', 'batch_runner.py')}
            className="p-3.5 text-right bg-[#FAF8F4] dark:bg-[#191E2A] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl flex flex-col justify-between cursor-pointer"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono font-bold text-xs text-[#2E2B27] dark:text-[#E5E0D8]">
                batch_runner.py
              </span>
              <Download className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
            </div>
            <span className="text-[11px] text-[#5E584F] dark:text-[#968F83]">مشغل Python 3 + تصدير DOCX</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadScript('/api/cli/download/run-batch-sh', 'run_batch.sh')}
            className="p-3.5 text-right bg-[#FAF8F4] dark:bg-[#191E2A] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl flex flex-col justify-between cursor-pointer"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono font-bold text-xs text-[#2E2B27] dark:text-[#E5E0D8]">
                run_batch.sh
              </span>
              <Download className="w-4 h-4 text-[#5E584F] dark:text-[#968F83]" />
            </div>
            <span className="text-[11px] text-[#5E584F] dark:text-[#968F83]">مشغل ماك ولينكس</span>
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B]" />
              <span>أمر التشغيل (Node.js):</span>
            </span>
            <button
              type="button"
              onClick={() => copyToClipboard(cliCommandNode, 'cmdNode')}
              className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'cmdNode' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'cmdNode' ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
          <pre
            className="p-4 bg-[#111110] text-[#56A88B] rounded-xl text-xs font-mono overflow-x-auto text-left border border-[#2A2825]"
            dir="ltr"
          >
            {cliCommandNode}
          </pre>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-bold text-[#2E2B27] dark:text-[#E5E0D8] flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-[#7A541C] dark:text-[#E8C98A]" />
              <span>أمر بايثون (Python 3):</span>
            </span>
            <button
              type="button"
              onClick={() => copyToClipboard(cliCommandPy, 'cmdPy')}
              className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'cmdPy' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'cmdPy' ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
          <pre
            className="p-4 bg-[#111110] text-[#E8C98A] rounded-xl text-xs font-mono overflow-x-auto text-left border border-[#2A2825]"
            dir="ltr"
          >
            {cliCommandPy}
          </pre>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl">
            <ListOrdered className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B] mb-1.5" />
            <h4 className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9] mb-0.5">
              ضبط الترقيم ومزامنة PDF
            </h4>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              منع الترقيم المزدوج وإصلاح الشذوذ وقوائم Word التلقائية.
            </p>
          </div>

          <div className="p-3.5 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl">
            <FileCheck2 className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B] mb-1.5" />
            <h4 className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9] mb-0.5">
              استخراج رقمي وحفظ التسطير
            </h4>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              استخلاص فوري للـ PDF الرقمي وحفظ الخطوط السفلية &lt;u&gt;.
            </p>
          </div>

          <div className="p-3.5 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl">
            <RefreshCw className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B] mb-1.5" strokeWidth={1.5} />
            <h4 className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9] mb-0.5">
              استئناف تلقائي وعزل أعطال
            </h4>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              يكمل من آخر نقطة محفوظة ويتجاوز الملفات المعطوبة تلقائياً.
            </p>
          </div>

          <div className="p-3.5 bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] rounded-xl">
            <FolderArchive className="w-5 h-5 text-[#7A541C] dark:text-[#E8C98A] mb-1.5" />
            <h4 className="text-xs font-bold text-[#2E2B27] dark:text-[#F2EFE9] mb-0.5">
              حزم ZIP مجدولة
            </h4>
            <p className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
              تجميع دوري للملفات المكتملة في أرشيف منظم مع فهرس الجودة.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: MCP Bundle & 12-Tool Catalog */}
      <section className="p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 flex items-center justify-center text-[#1B4D3E] dark:text-[#56A88B]">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#171614] dark:text-[#F2EFE9]">
                2. خادم الربط البرمجي (MCP Server v{mcpVersion})
              </h2>
              <p className="text-xs text-[#7C7569] dark:text-[#968F83]">
                {mcpTools.length} أداة متكاملة للتحويل، محرك الترقيم الكامل، والمهام الخلفية مع وضع عمل محلي احتياطي
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadScript('/api/cli/download/bundle', 'books-word-converter-cli.zip')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold text-xs rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تنزيل الحزمة (.zip)</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadScript('/api/cli/download/mcp-server', 'mcp-server.js')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#2E2B27] hover:bg-[#171614] text-white font-bold text-xs rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>mcp-server.js</span>
            </button>
            <button
              type="button"
              onClick={() => copyToClipboard(activeMcpConfigJson, 'mcpJson')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#4C4740] dark:text-[#E5E0D8] font-bold text-xs rounded-lg cursor-pointer"
            >
              {copiedKey === 'mcpJson' ? <Check className="w-3.5 h-3.5 text-[#1B4D3E]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'mcpJson' ? 'تم النسخ' : 'نسخ JSON'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMcpClientTab('opencode')}
              className={`px-3 py-1 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                mcpClientTab === 'opencode'
                  ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white border-[#171614] dark:border-[#56A88B]/35'
                  : 'bg-[#FAF8F4] dark:bg-[#191E2A] text-[#5E584F] dark:text-[#C5BEB3] border-[#E5E0D8] dark:border-[#252B3B]'
              }`}
            >
              OpenCode (opencode.json)
            </button>
            <button
              type="button"
              onClick={() => setMcpClientTab('claude_cursor')}
              className={`px-3 py-1 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                mcpClientTab === 'claude_cursor'
                  ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white border-[#171614] dark:border-[#56A88B]/35'
                  : 'bg-[#FAF8F4] dark:bg-[#191E2A] text-[#5E584F] dark:text-[#C5BEB3] border-[#E5E0D8] dark:border-[#252B3B]'
              }`}
            >
              Claude Desktop / Cursor
            </button>
          </div>
          <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">
            يعمل مباشرة عبر رابط الموقع المجاني بدون الحاجة لأي مفتاح API (والمفتاح اختياري فقط للعمل الاحتياطي المنفصل)
          </span>
        </div>

        {mcpClientTab === 'opencode' && (
          <div className="p-3.5 rounded-xl bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B]">
                الربط التلقائي بأمر واحد لـ OpenCode (بدون أي مفتاح — يتصل بالموقع مباشرة):
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard('node setup-opencode.mjs', 'setupOpenCodeCmd')}
                className="text-xs font-semibold text-[#1B4D3E] dark:text-[#56A88B] flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'setupOpenCodeCmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'setupOpenCodeCmd' ? 'تم النسخ' : 'نسخ الأمر'}</span>
              </button>
            </div>
            <pre
              className="p-2.5 bg-[#111110] text-[#56A88B] rounded-lg text-xs font-mono overflow-x-auto text-left border border-[#2A2825]"
              dir="ltr"
            >
              {'node setup-opencode.mjs'}
            </pre>
          </div>
        )}

        <pre
          className="p-4 bg-[#111110] text-[#E5E0D8] rounded-xl text-xs font-mono overflow-x-auto text-left border border-[#2A2825]"
          dir="ltr"
        >
          {activeMcpConfigJson}
        </pre>

        {/* Interactive Category Filter */}
        <div className="pt-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#2E2B27] dark:text-[#F2EFE9]">
              <Wrench className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
              <span>دليل الأدوات المتاحة في خادم MCP ({mcpTools.length} أداة)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${mcpTools.length})` },
                  { id: 'styling', label: 'الستايلات والنشر' },
                  { id: 'conversion', label: 'التحويل والتدقيق' },
                  { id: 'numbering', label: 'محرك الترقيم' },
                  { id: 'compiler', label: 'البحث والتجميع' },
                  { id: 'jobs', label: 'المهام والتشخيص' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                    activeCategory === tab.id
                      ? 'bg-[#171614] dark:bg-[#2E6F5A] text-white border-[#171614] dark:border-[#56A88B]/35'
                      : 'bg-[#FAF8F4] dark:bg-[#191E2A] text-[#5E584F] dark:text-[#C5BEB3] border-[#E5E0D8] dark:border-[#252B3B] hover:bg-[#EFECE5] dark:hover:bg-[#2A2825]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {visibleCategories.map((cat) => {
              const items = mcpTools.filter((t) => (t.category || 'conversion') === cat);
              if (items.length === 0) return null;
              const meta = CATEGORY_META[cat];
              return (
                <div key={cat} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-bold text-[#2E2B27] dark:text-[#E5E0D8]">
                      {meta.title}
                    </h3>
                    <span className="text-[11px] text-[#7C7569] dark:text-[#968F83]">{meta.subtitle}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {items.map((tool) => (
                      <div
                        key={tool.name}
                        className="p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-[#191E2A] border border-[#E5E0D8] dark:border-[#252B3B] space-y-1.5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <code
                            className="font-mono text-xs font-bold text-[#171614] dark:text-[#F2EFE9]"
                            dir="ltr"
                          >
                            {tool.name}
                          </code>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              tool.offlineCapable !== false
                                ? meta.toneClass
                                : 'text-[#7C7569] dark:text-[#968F83]'
                            }`}
                          >
                            {tool.offlineCapable !== false ? 'يعمل محلياً' : 'يتطلب الخادم'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5E584F] dark:text-[#968F83] leading-relaxed">
                          {tool.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Health */}
      <section className="p-6 bg-white dark:bg-[#141720] border border-[#E5E0D8] dark:border-[#2A2825] rounded-2xl space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[#171614] dark:text-[#F2EFE9] font-bold text-base sm:text-lg">
            <Server className="w-5 h-5 text-[#1B4D3E] dark:text-[#56A88B]" />
            <h2>3. فحص الاتصال بالخادم (Live Health Check)</h2>
          </div>

          <button
            type="button"
            onClick={handleTestPing}
            disabled={isPinging}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold text-xs rounded-lg cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin' : ''}`} />
            <span>{isPinging ? 'جاري الفحص...' : 'فحص الاتصال الآن'}</span>
          </button>
        </div>

        {pingResult && (
          <div
            className={`p-4 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
              pingResult.ok
                ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/30 text-[#1B4D3E] dark:text-[#56A88B]'
                : 'bg-[#FAEEEB] dark:bg-[#2B1714] border-[#E5B8AE] dark:border-[#5C2921] text-[#7A2016] dark:text-[#E68A7C]'
            }`}
          >
            {pingResult.ok ? (
              <CheckCircle2 className="w-5 h-5 text-[#1B4D3E] shrink-0" />
            ) : (
              <X className="w-5 h-5 text-[#9F2B1D] shrink-0" />
            )}
            <p className="font-medium">{pingResult.message}</p>
          </div>
        )}
      </section>
    </div>
  );
};
