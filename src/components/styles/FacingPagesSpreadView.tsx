import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, Eye, Scissors } from 'lucide-react';
import {
  paginateAnalysisForProof,
  toArabicIndicDigits,
  type PaginatedProofPage,
} from '../../../shared/printProofCore';
import type {
  DesignerStyleKit,
  DocumentStyleAnalysisReport,
  PageFormatId,
  ParagraphStyleRole,
  StyleRoleOverrideInput,
} from '../../../shared/docxStylingCore';

interface FacingPagesSpreadViewProps {
  fileName: string;
  analysis: DocumentStyleAnalysisReport;
  activeKit: DesignerStyleKit;
  pageFormat: PageFormatId;
  roleOverrides: Partial<Record<ParagraphStyleRole, StyleRoleOverrideInput>>;
  paragraphRoleOverrides: Record<number, ParagraphStyleRole>;
  selectedRole: ParagraphStyleRole;
  onSelectRole: (role: ParagraphStyleRole) => void;
  showMarginGuides: boolean;
  onToggleMarginGuides: () => void;
  showCropMarks: boolean;
  onToggleCropMarks: () => void;
}

function mapFontStack(fontArabic: string): string {
  const lower = (fontArabic || '').toLowerCase();
  if (lower.includes('amiri') || lower.includes('traditional') || lower.includes('sakkal')) {
    return `'Amiri', 'Traditional Arabic', serif`;
  }
  if (lower.includes('cairo')) {
    return `'Cairo', 'IBM Plex Sans Arabic', sans-serif`;
  }
  return `'IBM Plex Sans Arabic', 'Cairo', sans-serif`;
}

function sanitizeHex(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

const ProofPageSheet: React.FC<{
  page: PaginatedProofPage | null;
  pageFormat: PageFormatId;
  showMarginGuides: boolean;
  showCropMarks: boolean;
  selectedRole: ParagraphStyleRole;
  onSelectRole: (role: ParagraphStyleRole) => void;
  sideLabel: string;
}> = ({
  page,
  pageFormat,
  showMarginGuides,
  showCropMarks,
  selectedRole,
  onSelectRole,
  sideLabel,
}) => {
  if (!page) {
    return (
      <div className="flex-1 min-w-[260px] max-w-[420px] aspect-[176/250] rounded-sm border border-dashed border-[#CBC3B7] dark:border-[#3A3631] bg-[#F1EDE5]/60 dark:bg-[#141311]/60 flex items-center justify-center p-6 text-center">
        <div className="space-y-1 text-[#7D7568] dark:text-[#8E877B]">
          <p className="text-xs font-semibold">صفحة ختامية فارغة</p>
          <p className="text-[11px]">للحفاظ على توازن الملازم عند الطباعة</p>
        </div>
      </div>
    );
  }

  const isRight = page.side === 'recto_right';
  const aspectClass = pageFormat === 'A4' ? 'aspect-[210/297]' : 'aspect-[176/250]';

  return (
    <div
      dir="rtl"
      className={`relative flex-1 min-w-[270px] max-w-[440px] ${aspectClass} bg-white text-[#171614] border border-[#D4CEC3] shadow-sm flex flex-col justify-between overflow-hidden ${
        isRight ? 'rounded-r-md rounded-l-[2px]' : 'rounded-l-md rounded-r-[2px]'
      }`}
      style={{
        paddingTop: '7%',
        paddingBottom: '7%',
        paddingRight: isRight ? '11%' : '8%',
        paddingLeft: isRight ? '8%' : '11%',
      }}
    >
      {/* Subtle spine shadow along the inner gutter edge */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 w-5 ${
          isRight
            ? 'left-0 bg-gradient-to-r from-[#171614]/[0.07] to-transparent'
            : 'right-0 bg-gradient-to-l from-[#171614]/[0.07] to-transparent'
        }`}
      />

      {showCropMarks && (
        <>
          <span aria-hidden="true" className="absolute top-1.5 right-1.5 w-3 h-3 border-t border-r border-[#9F2B1D]/70 pointer-events-none" />
          <span aria-hidden="true" className="absolute top-1.5 left-1.5 w-3 h-3 border-t border-l border-[#9F2B1D]/70 pointer-events-none" />
          <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 w-3 h-3 border-b border-r border-[#9F2B1D]/70 pointer-events-none" />
          <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 w-3 h-3 border-b border-l border-[#9F2B1D]/70 pointer-events-none" />
        </>
      )}

      {/* Running Header */}
      <header className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#E7E1D7] text-[9px] text-[#7A7266]">
        <span className="truncate font-medium">{page.runningHeader}</span>
        <span className="font-mono-code tabular-nums shrink-0">{sideLabel}</span>
      </header>

      {/* Content Area with Optional Margin Guide Box */}
      <div
        className={`flex-1 overflow-y-auto space-y-1.5 pl-0.5 ${
          showMarginGuides ? 'outline-1 outline-dashed outline-[#1B4D3E]/40 p-1' : ''
        }`}
      >
        {page.blocks.map((block) => {
          const spec = block.spec;
          const isSelected = block.role === selectedRole;
          const color = sanitizeHex(spec.colorHex, '171614');
          const bg = spec.shadingHex ? sanitizeHex(spec.shadingHex, '') : '';
          const scaledPt = Math.max(7.5, Math.min(18, spec.sizePt * 0.68));
          const alignClass =
            spec.alignment === 'center'
              ? 'text-center'
              : spec.alignment === 'left'
              ? 'text-left'
              : spec.alignment === 'both'
              ? 'text-justify'
              : 'text-right';

          return (
            <p
              key={`${page.pageNumber}_${block.index}`}
              onClick={() => onSelectRole(block.role)}
              title={`ستايل: ${spec.labelArabic} (${spec.styleName})`}
              style={{
                fontFamily: mapFontStack(spec.fontArabic),
                fontSize: `${scaledPt.toFixed(1)}px`,
                color: `#${color}`,
                lineHeight: Math.max(1.25, spec.lineSpacingMultiple * 0.96),
                fontWeight: spec.bold ? 700 : 400,
                fontStyle: spec.italic ? 'italic' : 'normal',
                backgroundColor: bg ? `#${bg}` : undefined,
              }}
              className={`${alignClass} cursor-pointer rounded-xs px-1 py-0.5 transition-colors break-words ${
                isSelected
                  ? 'ring-1 ring-[#1B4D3E]/45 bg-[#1B4D3E]/[0.04]'
                  : 'hover:bg-[#F5F2EB]'
              } ${block.hasUnderline ? 'underline decoration-[#9F2B1D]/60 decoration-dotted underline-offset-2' : ''}`}
            >
              {block.text}
            </p>
          );
        })}
      </div>

      {/* Running Footer with Localized Arabic Page Number */}
      <footer className="pt-1.5 mt-2 border-t border-[#E7E1D7] flex items-center justify-between text-[9px] text-[#6E675C]">
        <span className="font-mono-code tabular-nums">
          امتلاء {toArabicIndicDigits(page.estimatedFillPercent)}%
        </span>
        <span className="font-semibold tabular-nums text-[10.5px] text-[#171614]">
          {toArabicIndicDigits(page.pageNumber)}
        </span>
        <span className="font-mono-code tabular-nums">{pageFormat}</span>
      </footer>
    </div>
  );
};

export const FacingPagesSpreadView: React.FC<FacingPagesSpreadViewProps> = ({
  fileName,
  analysis,
  activeKit,
  pageFormat,
  roleOverrides,
  paragraphRoleOverrides,
  selectedRole,
  onSelectRole,
  showMarginGuides,
  onToggleMarginGuides,
  showCropMarks,
  onToggleCropMarks,
}) => {
  const [spreadIndex, setSpreadIndex] = useState(0);

  const paginated = useMemo(
    () =>
      paginateAnalysisForProof(analysis, {
        bookTitle: fileName.replace(/\.[^/.]+$/, ''),
        pageFormat,
        kitId: activeKit.id,
        roleOverrides,
        paragraphRoleOverrides,
        showMarginGuides,
        showCropMarks,
      }),
    [
      activeKit.id,
      analysis,
      fileName,
      pageFormat,
      paragraphRoleOverrides,
      roleOverrides,
      showCropMarks,
      showMarginGuides,
    ]
  );

  const safeIndex = Math.min(spreadIndex, Math.max(0, paginated.spreads.length - 1));
  const currentSpread = paginated.spreads[safeIndex];

  return (
    <div className="space-y-4">
      {/* Spread Navigator & Pre-Press Marks Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#FAF8F4] dark:bg-[#181715] border border-[#DDD7CD] dark:border-[#2A2825] rounded-md px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => setSpreadIndex((i) => Math.max(0, i - 1))}
            className="min-h-[34px] px-2.5 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#1F1D1A] text-xs font-medium text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>السابقة</span>
          </button>

          <span className="text-xs text-[#4A453E] dark:text-[#C5BEB2] font-mono-code tabular-nums px-1">
            المواجهة {toArabicIndicDigits(safeIndex + 1)} / {toArabicIndicDigits(paginated.spreads.length)}
            {' · '}
            {toArabicIndicDigits(paginated.pages.length)} صفحة
          </span>

          <button
            type="button"
            disabled={safeIndex >= paginated.spreads.length - 1}
            onClick={() => setSpreadIndex((i) => Math.min(paginated.spreads.length - 1, i + 1))}
            className="min-h-[34px] px-2.5 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#1F1D1A] text-xs font-medium text-[#171614] dark:text-[#F2EFE9] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <span>التالية</span>
            <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={onToggleMarginGuides}
            className={`min-h-[32px] px-2.5 rounded-md border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              showMarginGuides
                ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                : 'border-[#DDD7CD] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#A19A8F]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>حدود الهوامش</span>
          </button>

          <button
            type="button"
            onClick={onToggleCropMarks}
            className={`min-h-[32px] px-2.5 rounded-md border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              showCropMarks
                ? 'border-[#9F2B1D] dark:border-[#E68A7C] bg-[#9F2B1D]/10 text-[#9F2B1D] dark:text-[#E68A7C] font-semibold'
                : 'border-[#DDD7CD] dark:border-[#2E2C28] text-[#5E584F] dark:text-[#A19A8F]'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>علامات القطع</span>
          </button>
        </div>
      </div>

      {/* Open RTL Book Spread: Right = Recto (Odd), Left = Verso (Even) */}
      {currentSpread && (
        <div
          dir="rtl"
          className="flex flex-col lg:flex-row items-stretch justify-center gap-3 lg:gap-0.5 py-2"
        >
          <ProofPageSheet
            page={currentSpread.rightPage}
            pageFormat={pageFormat}
            showMarginGuides={showMarginGuides}
            showCropMarks={showCropMarks}
            selectedRole={selectedRole}
            onSelectRole={onSelectRole}
            sideLabel="يمين · كعب داخلي"
          />
          <ProofPageSheet
            page={currentSpread.leftPage}
            pageFormat={pageFormat}
            showMarginGuides={showMarginGuides}
            showCropMarks={showCropMarks}
            selectedRole={selectedRole}
            onSelectRole={onSelectRole}
            sideLabel="يسار · كعب داخلي"
          />
        </div>
      )}

      {/* Compact Geometry Footnote */}
      <p className="text-center text-[11px] text-[#7D7568] dark:text-[#968F83] tabular-nums">
        أبعاد الطباعة الفعلية ({pageFormat}): {paginated.geometry.widthMm} × {paginated.geometry.heightMm} مم
        {' · '}
        هامش داخلي (الكعب) {paginated.geometry.innerMarginMm} مم · خارجي {paginated.geometry.outerMarginMm} مم
        {' · '}
        علوي/سفلي {paginated.geometry.topMarginMm} / {paginated.geometry.bottomMarginMm} مم
      </p>
    </div>
  );
};
