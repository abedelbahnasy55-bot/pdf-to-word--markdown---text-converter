import React from 'react';
import { RotateCcw } from 'lucide-react';
import type {
  DesignerStyleKit,
  ParagraphStyleRole,
  ParagraphStyleSpec,
  StyleRoleOverrideInput,
} from '../../../shared/docxStylingCore';
import { CustomSelect } from '../ui';

const ARABIC_FONT_OPTIONS = [
  { value: 'Amiri', label: 'Amiri (مطبعي كلاسيكي)' },
  { value: 'Cairo', label: 'Cairo (عصري واضح)' },
  { value: 'Traditional Arabic', label: 'Traditional Arabic (تراثي أزهري)' },
  { value: 'Sakkal Majalla', label: 'Sakkal Majalla (مطبعي رسمي)' },
  { value: 'Simplified Arabic', label: 'Simplified Arabic (قياسي)' },
  { value: 'Tahoma', label: 'Tahoma (قوائم وجداول)' },
];

const ALIGNMENT_OPTIONS = [
  { value: 'right', label: 'محاذاة لليمين' },
  { value: 'both', label: 'ضبط الكل (Justify)' },
  { value: 'center', label: 'توسيط' },
  { value: 'left', label: 'محاذاة لليسار' },
];

function getSafeColorPickerValue(hex: string | undefined): string {
  const clean = (hex || '').replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : '#171614';
}

interface StyleRoleEditorPanelProps {
  activeKit: DesignerStyleKit;
  selectedRole: ParagraphStyleRole;
  activeRoleSpec: ParagraphStyleSpec;
  hasOverride: boolean;
  roleEditorOptions: Array<{ value: string; label: string }>;
  onSelectRole: (role: ParagraphStyleRole) => void;
  onResetOverride: () => void;
  onUpdateOverride: (patch: Partial<StyleRoleOverrideInput>) => void;
}

export const StyleRoleEditorPanel: React.FC<StyleRoleEditorPanelProps> = ({
  activeKit,
  selectedRole,
  activeRoleSpec,
  hasOverride,
  roleEditorOptions,
  onSelectRole,
  onResetOverride,
  onUpdateOverride,
}) => {
  return (
    <>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
            اختر الستايل للتعديل الحي
          </label>
          {hasOverride && (
            <button
              type="button"
              onClick={onResetOverride}
              className="text-[11px] text-[#7C7569] hover:text-[#171614] dark:hover:text-[#F2EFE9] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
              <span>استعادة</span>
            </button>
          )}
        </div>
        <CustomSelect
          value={selectedRole}
          onChange={(val) => onSelectRole(val as ParagraphStyleRole)}
          options={roleEditorOptions}
        />
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
            اسم الستايل في Word و InDesign (يدعم العربية والإنجليزية)
          </label>
          <input
            type="text"
            dir="auto"
            value={activeRoleSpec.styleName}
            onChange={(e) => {
              const nextName = e.target.value;
              const asciiClean = nextName.replace(/[^a-zA-Z0-9_-]/g, '');
              onUpdateOverride({
                styleName: nextName,
                styleId:
                  asciiClean.length >= 2
                    ? asciiClean
                    : activeKit.paragraphStyles[selectedRole].styleId,
              });
            }}
            className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
            الخط العربي
          </label>
          <CustomSelect
            value={activeRoleSpec.fontArabic}
            onChange={(fontArabic) => onUpdateOverride({ fontArabic })}
            options={ARABIC_FONT_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
              حجم الخط (pt)
            </label>
            <input
              type="number"
              min={9}
              max={36}
              step={0.5}
              value={activeRoleSpec.sizePt}
              onChange={(e) =>
                onUpdateOverride({
                  sizePt: Number(e.target.value) || activeRoleSpec.sizePt,
                })
              }
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono-code tabular-nums rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
              تباعد الأسطر
            </label>
            <input
              type="number"
              min={1}
              max={2.5}
              step={0.05}
              value={activeRoleSpec.lineSpacingMultiple}
              onChange={(e) =>
                onUpdateOverride({
                  lineSpacingMultiple:
                    Number(e.target.value) || activeRoleSpec.lineSpacingMultiple,
                })
              }
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono-code tabular-nums rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
              اللون (Hex)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={getSafeColorPickerValue(activeRoleSpec.colorHex)}
                onChange={(e) =>
                  onUpdateOverride({
                    colorHex: e.target.value.replace(/^#/, '').toUpperCase(),
                  })
                }
                className="w-9 h-9 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] cursor-pointer bg-transparent shrink-0"
              />
              <input
                type="text"
                dir="ltr"
                maxLength={6}
                value={activeRoleSpec.colorHex}
                onChange={(e) =>
                  onUpdateOverride({
                    colorHex: e.target.value
                      .replace(/[^0-9a-fA-F]/g, '')
                      .slice(0, 6)
                      .toUpperCase(),
                  })
                }
                className="flex-1 min-w-0 min-h-[38px] px-2.5 text-xs font-mono-code rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] text-[#171614] dark:text-[#F2EFE9]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#5E584F] dark:text-[#A19A8F] mb-1">
              المحاذاة
            </label>
            <CustomSelect
              value={activeRoleSpec.alignment}
              onChange={(val) =>
                onUpdateOverride({
                  alignment: val as StyleRoleOverrideInput['alignment'],
                })
              }
              options={ALIGNMENT_OPTIONS}
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(activeRoleSpec.bold)}
            onChange={(e) => onUpdateOverride({ bold: e.target.checked })}
            className="accent-[#1B4D3E]"
          />
          <span className="text-xs font-semibold text-[#3C3832] dark:text-[#D9D4CB]">
            خط عريض (Bold)
          </span>
        </label>
      </div>
    </>
  );
};
