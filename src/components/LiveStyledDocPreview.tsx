import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  ZoomIn,
  ZoomOut,
  FileText,
  Layers,
  ShieldCheck,
  BookOpen,
  Printer,
} from 'lucide-react';
import {
  ALL_PARAGRAPH_STYLE_ROLES,
  type DesignerStyleKit,
  type DocumentStyleAnalysisReport,
  type PageFormatId,
  type ParagraphStyleRole,
  type ParagraphStyleSpec,
  type PrePublishAuditReport,
  type StyleRoleOverrideInput,
} from '../../shared/docxStylingCore';
import { generatePrintProofHtml } from '../../shared/printProofCore';
import { CustomSelect } from './ui';
import { FacingPagesSpreadView } from './styles/FacingPagesSpreadView';
import { PrintProofModal } from './styles/PrintProofModal';

export type PreviewMode = 'print' | 'spread' | 'style_map' | 'analysis';

interface LiveStyledDocPreviewProps {
  fileName: string;
  analysis: DocumentStyleAnalysisReport;
  prePublishAudit: PrePublishAuditReport | null;
  activeKit: DesignerStyleKit;
  pageFormat: PageFormatId;
  roleOverrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides: Record<number, ParagraphStyleRole>;
  templateRoleMap?: Partial<Record<ParagraphStyleRole, string>>;
  selectedRole: ParagraphStyleRole;
  onSelectRole: (role: ParagraphStyleRole) => void;
  onEditRole?: (role: ParagraphStyleRole) => void;
  onOverrideParagraphRole: (paragraphIndex: number, role: ParagraphStyleRole) => void;
  onBatchReassignRole: (fromRole: ParagraphStyleRole, toRole: ParagraphStyleRole) => void;
}

function sanitizePreviewHex(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

function resolveEffectiveSpec(
  kit: DesignerStyleKit,
  role: ParagraphStyleRole,
  overrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>
): ParagraphStyleSpec {
  const base = kit.paragraphStyles[role];
  const ov = overrides[role];
  if (!ov) return base;
  return {
    ...base,
    styleId: ov.styleId || base.styleId,
    styleName: ov.styleName || base.styleName,
    fontArabic: ov.fontArabic || base.fontArabic,
    fontLatin: ov.fontLatin || base.fontLatin,
    sizePt: ov.sizePt ?? base.sizePt,
    colorHex: sanitizePreviewHex(ov.colorHex, base.colorHex),
    bold: ov.bold ?? base.bold,
    italic: ov.italic ?? base.italic,
    alignment: ov.alignment || base.alignment,
    spaceBeforePt: ov.spaceBeforePt ?? base.spaceBeforePt,
    spaceAfterPt: ov.spaceAfterPt ?? base.spaceAfterPt,
    lineSpacingMultiple: ov.lineSpacingMultiple ?? base.lineSpacingMultiple,
    shadingHex: ov.shadingHex !== undefined ? ov.shadingHex : base.shadingHex,
  };
}

function mapFontToPreviewStack(fontArabic: string): string {
  const lower = fontArabic.toLowerCase();
  if (lower.includes('amiri') || lower.includes('traditional') || lower.includes('sakkal')) {
    return `'Amiri', 'Traditional Arabic', serif`;
  }
  if (lower.includes('cairo')) {
    return `'Cairo', 'IBM Plex Sans Arabic', sans-serif`;
  }
  return `'IBM Plex Sans Arabic', 'Cairo', sans-serif`;
}

export const LiveStyledDocPreview: React.FC<LiveStyledDocPreviewProps> = ({
  fileName,
  analysis,
  prePublishAudit,
  activeKit,
  pageFormat,
  roleOverrides,
  paragraphRoleOverrides,
  templateRoleMap,
  selectedRole,
  onSelectRole,
  onEditRole,
  onOverrideParagraphRole,
  onBatchReassignRole,
}) => {
  const [previewMode, setPreviewMode] = useState<PreviewMode>('spread');
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [editingBlockIndex, setEditingBlockIndex] = useState<number | null>(null);
  const [showMarginGuides, setShowMarginGuides] = useState(true);
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [proofModal, setProofModal] = useState<{
    html: string;
    pageCount: number;
    spreadCount: number;
    pageFormat: PageFormatId;
  } | null>(null);

  const handleOpenPrintProof = () => {
    const generated = generatePrintProofHtml(analysis, {
      bookTitle: fileName.replace(/\.[^/.]+$/, ''),
      pageFormat,
      kitId: activeKit.id,
      showMarginGuides,
      showCropMarks,
      roleOverrides,
      paragraphRoleOverrides,
    });
    setProofModal(generated);
  };

  const zoomFactor = zoomPercent / 100;

  const effectiveBlocks = useMemo(() => {
    return analysis.blocks.map((block) => ({
      ...block,
      effectiveRole: paragraphRoleOverrides[block.index] || block.detectedRole,
    }));
  }, [analysis.blocks, paragraphRoleOverrides]);

  const effectiveRoleCounts = useMemo(() => {
    const counts: Partial<Record<ParagraphStyleRole, number>> = {};
    for (const b of effectiveBlocks) {
      counts[b.effectiveRole] = (counts[b.effectiveRole] || 0) + 1;
    }
    return counts;
  }, [effectiveBlocks]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return effectiveBlocks.filter((b) => {
      if (roleFilter !== 'all' && b.effectiveRole !== roleFilter) return false;
      if (q && !b.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [effectiveBlocks, roleFilter, searchQuery]);

  const roleSelectOptions = useMemo(
    () =>
      ALL_PARAGRAPH_STYLE_ROLES.map((role) => {
        const spec = resolveEffectiveSpec(activeKit, role, roleOverrides);
        const mappedName = templateRoleMap?.[role];
        return {
          value: role,
          label: mappedName ? `${spec.labelArabic} (${mappedName})` : `${spec.labelArabic} · ${spec.styleName}`,
        };
      }),
    [activeKit, roleOverrides, templateRoleMap]
  );

  const filterOptions = useMemo(
    () => [
      { value: 'all', label: `كل الفقرات (${effectiveBlocks.length})` },
      ...ALL_PARAGRAPH_STYLE_ROLES.filter((r) => (effectiveRoleCounts[r] || 0) > 0).map((role) => ({
        value: role,
        label: `${activeKit.paragraphStyles[role].labelArabic} (${effectiveRoleCounts[role] || 0})`,
      })),
    ],
    [activeKit.paragraphStyles, effectiveBlocks.length, effectiveRoleCounts]
  );

  const baseMaxWidth = pageFormat === 'B5' ? 640 : 760;

  return (
    <div className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] overflow-hidden flex flex-col">
      {/* Top Preview Mode & Utility Toolbar */}
      <div className="px-4 py-3 border-b border-[#EAE5DC] dark:border-[#262420] flex flex-wrap items-center justify-between gap-3 bg-[#FAF8F4] dark:bg-[#141311]">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#EFECE5] dark:bg-[#201E1B]">
          <button
            type="button"
            onClick={() => setPreviewMode('spread')}
            className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              previewMode === 'spread'
                ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                : 'text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>صفحات متقابلة</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode('print')}
            className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              previewMode === 'print'
                ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                : 'text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>صفحة متصلة</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode('style_map')}
            className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              previewMode === 'style_map'
                ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                : 'text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>خريطة الستايلات</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode('analysis')}
            className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              previewMode === 'analysis'
                ? 'bg-white dark:bg-[#2D2A26] text-[#171614] dark:text-[#F2EFE9] shadow-2xs'
                : 'text-[#5E584F] dark:text-[#A19A8F] hover:text-[#171614] dark:hover:text-[#F2EFE9]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>التحليل وفحص النشر</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#6E675C] dark:text-[#968F83]">
          <span className="hidden sm:inline truncate max-w-[180px]">{fileName}</span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="font-mono-code tabular-nums">{pageFormat}</span>

          <button
            type="button"
            onClick={handleOpenPrintProof}
            className="min-h-[32px] px-2.5 rounded-md border border-[#1B4D3E]/40 dark:border-[#56A88B]/40 bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] font-semibold inline-flex items-center gap-1.5 hover:bg-[#1B4D3E]/15 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>إثبات PDF</span>
          </button>

          {previewMode === 'print' && (
            <div className="flex items-center gap-1 mr-1">
              <button
                type="button"
                aria-label="تصغير المعاينة"
                onClick={() => setZoomPercent((z) => Math.max(75, z - 10))}
                className="w-8 h-8 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] flex items-center justify-center hover:bg-[#EFECE5] dark:hover:bg-[#22201D] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
              <span className="font-mono-code tabular-nums w-10 text-center text-[11px]">
                {zoomPercent}%
              </span>
              <button
                type="button"
                aria-label="تكبير المعاينة"
                onClick={() => setZoomPercent((z) => Math.min(125, z + 10))}
                className="w-8 h-8 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] flex items-center justify-center hover:bg-[#EFECE5] dark:hover:bg-[#22201D] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filter & Search Bar for Print & Style Map */}
      {(previewMode === 'print' || previewMode === 'style_map') && (
        <div className="px-4 py-2.5 border-b border-[#EFECE5] dark:border-[#24221F] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-white dark:bg-[#181715]">
          <div className="relative flex-1">
            <Search
              strokeWidth={1.5}
              className="w-3.5 h-3.5 text-[#8A8275] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث داخل فقرات المستند..."
              className="w-full min-h-[38px] pr-9 pl-3 py-1.5 text-xs rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9] placeholder:text-[#8A8275] focus:outline-none focus:border-[#1B4D3E] dark:focus:border-[#56A88B]"
            />
          </div>
          <div className="sm:w-56">
            <CustomSelect
              value={roleFilter}
              onChange={setRoleFilter}
              options={filterOptions}
            />
          </div>
        </div>
      )}

      {/* Viewport Body — Archival Print Desk */}
      <div className="flex-1 overflow-y-auto max-h-[680px] bg-[#EAE6DD] dark:bg-[#0D0D0C] p-4 sm:p-6">
        {/* MODE 0: Realistic RTL Facing-Pages Book Spread */}
        {previewMode === 'spread' && (
          <FacingPagesSpreadView
            fileName={fileName}
            analysis={analysis}
            activeKit={activeKit}
            pageFormat={pageFormat}
            roleOverrides={roleOverrides}
            paragraphRoleOverrides={paragraphRoleOverrides}
            selectedRole={selectedRole}
            onSelectRole={onSelectRole}
            showMarginGuides={showMarginGuides}
            onToggleMarginGuides={() => setShowMarginGuides((v) => !v)}
            showCropMarks={showCropMarks}
            onToggleCropMarks={() => setShowCropMarks((v) => !v)}
          />
        )}

        {/* MODE 1: Realistic A4 / B5 Print Page Preview (Reflow-safe Zoom without CSS transform clipping) */}
        {previewMode === 'print' && (
          <div className="flex justify-center">
            <div
              dir="rtl"
              style={{
                width: '100%',
                maxWidth: `${Math.round(baseMaxWidth * Math.min(1.15, Math.max(0.85, zoomFactor)))}px`,
              }}
              className="bg-white text-[#171614] rounded-md border border-[#D8D2C7] shadow-sm px-6 sm:px-12 py-8 sm:py-11 space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] text-[#8A8275] pb-4 mb-4 border-b border-[#EFECE5]">
                <span className="truncate">{fileName}</span>
                <span className="font-mono-code tabular-nums shrink-0">
                  {pageFormat} · {activeKit.nameArabic}
                </span>
              </div>

              {filteredBlocks.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#8A8275]">
                  لا توجد فقرات مطابقة لفلتر البحث الحالي.
                </p>
              ) : (
                filteredBlocks.slice(0, 220).map((block) => {
                  const spec = resolveEffectiveSpec(activeKit, block.effectiveRole, roleOverrides);
                  const isFocusedRole = block.effectiveRole === selectedRole;
                  const targetStyleLabel = templateRoleMap?.[block.effectiveRole] || spec.styleName;
                  const textAlign =
                    spec.alignment === 'center'
                      ? 'center'
                      : spec.alignment === 'left'
                      ? 'left'
                      : spec.alignment === 'both'
                      ? 'justify'
                      : 'right';

                  const scaledFontPx = Math.max(
                    10,
                    Math.min(34, Math.round(spec.sizePt * 1.08 * zoomFactor * 10) / 10)
                  );

                  return (
                    <div
                      key={block.index}
                      onClick={() => {
                        onSelectRole(block.effectiveRole);
                        setEditingBlockIndex(
                          editingBlockIndex === block.index ? null : block.index
                        );
                      }}
                      className={`group relative rounded-sm px-2.5 py-1 transition-colors cursor-pointer ${
                        isFocusedRole
                          ? 'ring-1 ring-[#1B4D3E]/45 bg-[#1B4D3E]/[0.04]'
                          : 'hover:bg-[#F6F4EF]'
                      }`}
                      style={{
                        marginTop: `${Math.min(24, Math.round(spec.spaceBeforePt * 0.75 * zoomFactor))}px`,
                        marginBottom: `${Math.min(22, Math.round(spec.spaceAfterPt * 0.75 * zoomFactor))}px`,
                        paddingRight: spec.indentRightPt
                          ? `${Math.round((spec.indentRightPt + 8) * zoomFactor)}px`
                          : undefined,
                        backgroundColor: spec.shadingHex ? `#${sanitizePreviewHex(spec.shadingHex, 'F6F4EF')}` : undefined,
                        borderBottom: spec.borderBottomHex
                          ? `1px solid #${sanitizePreviewHex(spec.borderBottomHex, '1B4D3E')}33`
                          : undefined,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-[10px] font-mono-code text-[#7C7569]">
                          {targetStyleLabel} · {spec.labelArabic} · {spec.sizePt}pt
                        </span>
                        <span className="text-[10px] text-[#1B4D3E] font-semibold">
                          انقر لتغيير الستايل
                        </span>
                      </div>

                      <p
                        dir={block.isRtl ? 'rtl' : 'ltr'}
                        style={{
                          fontFamily: mapFontToPreviewStack(spec.fontArabic),
                          fontSize: `${scaledFontPx}px`,
                          lineHeight: spec.lineSpacingMultiple,
                          color: `#${spec.colorHex}`,
                          fontWeight: spec.bold ? 700 : 400,
                          fontStyle: spec.italic ? 'italic' : 'normal',
                          textAlign,
                        }}
                        className="whitespace-pre-wrap break-words"
                      >
                        {block.text}
                      </p>

                      {block.hasUnderline && (
                        <span className="block mt-1 text-[10px] text-[#1B4D3E] font-medium">
                          يحتوي على تسطير إعراب محفوظ (CS_GrammarUnderline)
                        </span>
                      )}

                      {editingBlockIndex === block.index && (
                        <div
                          className="mt-2 pt-2 border-t border-[#E5E0D8] flex flex-wrap items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-[11px] font-semibold text-[#5E584F]">
                            تغيير ستايل هذه الفقرة:
                          </span>
                          <div className="w-56">
                            <CustomSelect
                              value={block.effectiveRole}
                              onChange={(nextRole) => {
                                onOverrideParagraphRole(block.index, nextRole as ParagraphStyleRole);
                                onSelectRole(nextRole as ParagraphStyleRole);
                                setEditingBlockIndex(null);
                              }}
                              options={roleSelectOptions}
                            />
                          </div>
                          {onEditRole && (
                            <button
                              type="button"
                              onClick={() => onEditRole(block.effectiveRole)}
                              className="text-[11px] font-semibold text-[#1B4D3E] hover:underline cursor-pointer mr-auto"
                            >
                              تخصيص الخط واللون ←
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {filteredBlocks.length > 220 && (
                <p className="pt-4 text-center text-xs text-[#7C7569] border-t border-[#EFECE5] tabular-nums">
                  يتم عرض أول 220 فقرة في المعاينة الحية؛ سيتم تطبيق الستايلات على جميع فقرات الملف ({analysis.nonEmptyParagraphs} فقرة) عند التصدير.
                </p>
              )}
            </div>
          </div>
        )}

        {/* MODE 2: Interactive Style Map Inspector */}
        {previewMode === 'style_map' && (
          <div dir="rtl" className="space-y-2.5 max-w-4xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-xs text-[#5E584F] dark:text-[#A19A8F]">
              <span>
                كل سطر أدناه يوضح الستايل المعيّن للفقرة في Word و InDesign — يمكنك تعديل أي فقرة فردياً أو تعميم التعديل.
              </span>
              <span className="font-mono-code tabular-nums">
                {filteredBlocks.length} / {effectiveBlocks.length} فقرة
              </span>
            </div>

            {filteredBlocks.slice(0, 200).map((block) => {
              const spec = resolveEffectiveSpec(activeKit, block.effectiveRole, roleOverrides);
              const mappedTarget = templateRoleMap?.[block.effectiveRole] || spec.styleName;
              const isManual = Boolean(paragraphRoleOverrides[block.index]);

              return (
                <div
                  key={block.index}
                  className="p-3.5 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7C7569] dark:text-[#968F83]">
                      <span className="font-mono-code tabular-nums">#{block.index + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-code font-semibold text-[#171614] dark:text-[#F2EFE9]">
                        {mappedTarget}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{spec.labelArabic}</span>
                      {isManual && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1B4D3E] dark:text-[#56A88B] font-semibold">
                            معدل يدوياً
                          </span>
                        </>
                      )}
                      {block.hasUnderline && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1B4D3E] dark:text-[#56A88B]">تسطير إعراب</span>
                        </>
                      )}
                      {block.hasQuran && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#9A6B26] dark:text-[#DFB76A]">آية قرآنية</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-[#171614] dark:text-[#F2EFE9] line-clamp-2 leading-relaxed">
                      {block.text}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 sm:w-64 shrink-0">
                    <div className="flex-1">
                      <CustomSelect
                        value={block.effectiveRole}
                        onChange={(nextRole) => {
                          onOverrideParagraphRole(block.index, nextRole as ParagraphStyleRole);
                          onSelectRole(nextRole as ParagraphStyleRole);
                        }}
                        options={roleSelectOptions}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MODE 3: Document Analysis & Pre-Publish Verification Gate */}
        {previewMode === 'analysis' && (
          <div dir="rtl" className="max-w-4xl mx-auto space-y-6">
            {/* Deterministic Metrics Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">الفقرات المصنفة</p>
                <p className="text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] font-mono-code tabular-nums mt-1">
                  {analysis.nonEmptyParagraphs}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">إجمالي الكلمات</p>
                <p className="text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] font-mono-code tabular-nums mt-1">
                  {analysis.totalWords.toLocaleString('en-US')}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">آيات قرآنية · تسطير</p>
                <p className="text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] font-mono-code tabular-nums mt-1">
                  {analysis.quranParagraphsCount} · {analysis.underlineRunsCount}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715]">
                <p className="text-xs text-[#7C7569] dark:text-[#968F83]">جاهزية ما قبل النشر</p>
                <p className="text-2xl font-bold text-[#1B4D3E] dark:text-[#56A88B] font-mono-code tabular-nums mt-1">
                  {prePublishAudit ? `${prePublishAudit.readinessPercent}%` : '—'}
                </p>
              </div>
            </div>

            {/* Style Role Distribution Table */}
            <div className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
                <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                  توزيع ستايلات الفقرات داخل المستند
                </h3>
                <span className="text-xs text-[#7C7569] dark:text-[#968F83]">
                  انقر على أي دور لتخصيص خطه وحجمه
                </span>
              </div>
              <div className="space-y-2.5">
                {ALL_PARAGRAPH_STYLE_ROLES.filter((r) => (effectiveRoleCounts[r] || 0) > 0).map(
                  (role) => {
                    const count = effectiveRoleCounts[role] || 0;
                    const pct =
                      effectiveBlocks.length > 0
                        ? Math.round((count / effectiveBlocks.length) * 100)
                        : 0;
                    const spec = resolveEffectiveSpec(activeKit, role, roleOverrides);
                    return (
                      <div key={role} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <button
                            type="button"
                            onClick={() => (onEditRole ? onEditRole(role) : onSelectRole(role))}
                            className="font-semibold text-[#171614] dark:text-[#F2EFE9] hover:text-[#1B4D3E] dark:hover:text-[#56A88B] cursor-pointer flex items-center gap-2"
                          >
                            <span>{spec.labelArabic}</span>
                            <span className="font-mono-code text-[11px] text-[#8A8275]">
                              {templateRoleMap?.[role] || spec.styleName}
                            </span>
                          </button>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono-code tabular-nums text-[#5E584F] dark:text-[#A8A196]">
                              {count} فقرة ({pct}%)
                            </span>
                            {role !== 'body_text' && (
                              <button
                                type="button"
                                onClick={() => onBatchReassignRole(role, 'body_text')}
                                className="text-[11px] text-[#8A8275] hover:text-[#9F2B1D] dark:hover:text-[#E68A7C] cursor-pointer"
                              >
                                تحويل الكل لمتن
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-xs bg-[#EFECE5] dark:bg-[#262420] overflow-hidden">
                          <div
                            className="h-full bg-[#1B4D3E] dark:bg-[#56A88B] transition-all"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            {/* Pre-Publish Verification Checklist */}
            {prePublishAudit && (
              <div className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#EFECE5] dark:border-[#24221F] pb-3">
                  <h3 className="font-editorial text-base font-bold text-[#171614] dark:text-[#F2EFE9]">
                    بوابة فحص ما قبل النشر ({prePublishAudit.passedCount}/{prePublishAudit.totalChecks} مجتاز)
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      prePublishAudit.readinessStatus === 'ready'
                        ? 'text-[#1B4D3E] dark:text-[#56A88B]'
                        : prePublishAudit.readinessStatus === 'needs_attention'
                        ? 'text-[#9A6B26] dark:text-[#DFB76A]'
                        : 'text-[#9F2B1D] dark:text-[#E68A7C]'
                    }`}
                  >
                    {prePublishAudit.readinessStatus === 'ready'
                      ? 'جاهز للطباعة والاستيراد في InDesign'
                      : prePublishAudit.readinessStatus === 'needs_attention'
                      ? 'يُنصح بتطبيق الستايلات قبل التسليم'
                      : 'يحتاج إصلاح قبل النشر'}
                  </span>
                </div>

                <div className="divide-y divide-[#F0ECE4] dark:divide-[#24221F]">
                  {prePublishAudit.checks.map((chk) => (
                    <div key={chk.id} className="py-3 flex items-start gap-3">
                      {chk.status === 'pass' ? (
                        <CheckCircle2
                          strokeWidth={1.5}
                          className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0 mt-0.5"
                        />
                      ) : chk.status === 'warn' ? (
                        <AlertTriangle
                          strokeWidth={1.5}
                          className="w-4 h-4 text-[#9A6B26] dark:text-[#DFB76A] shrink-0 mt-0.5"
                        />
                      ) : (
                        <XCircle
                          strokeWidth={1.5}
                          className="w-4 h-4 text-[#9F2B1D] dark:text-[#E68A7C] shrink-0 mt-0.5"
                        />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#171614] dark:text-[#F2EFE9]">
                          {chk.titleArabic}
                        </p>
                        <p className="text-xs text-[#5E584F] dark:text-[#A19A8F]">
                          {chk.detailArabic}
                        </p>
                        {chk.fixHintArabic && (
                          <p className="text-xs text-[#1B4D3E] dark:text-[#56A88B] font-medium">
                            الحل المقترح: {chk.fixHintArabic}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {proofModal && (
        <PrintProofModal
          open={Boolean(proofModal)}
          title={fileName.replace(/\.[^/.]+$/, '')}
          fileName={`${fileName.replace(/\.[^/.]+$/, '')}_proof.html`}
          html={proofModal.html}
          pageCount={proofModal.pageCount}
          spreadCount={proofModal.spreadCount}
          pageFormat={proofModal.pageFormat}
          onClose={() => setProofModal(null)}
        />
      )}
    </div>
  );
};
