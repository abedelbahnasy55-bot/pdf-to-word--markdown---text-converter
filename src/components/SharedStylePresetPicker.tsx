import React from 'react';
import { CustomSelect } from './ui';
import type { SavedStylePreset } from '../utils/studioFirestoreStore';
import { DESIGNER_STYLE_KITS } from '../../shared/docxStylingCore';

interface SharedStylePresetPickerProps {
  savedPresets: SavedStylePreset[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
}

export function resolveKitAndOverridesFromSelection(
  selectionValue: string,
  savedPresets: SavedStylePreset[]
) {
  if (selectionValue.startsWith('preset:')) {
    const id = selectionValue.slice(7);
    const found = savedPresets.find((p) => p.id === id);
    if (found) {
      return {
        kitId: found.baseKitId,
        pageFormat: found.pageFormat,
        cleanDirectFormatting: found.cleanDirectFormatting,
        roleOverrides: found.roleOverrides,
        label: found.name,
      };
    }
  }
  const kit = DESIGNER_STYLE_KITS[selectionValue] || DESIGNER_STYLE_KITS.editorial_book;
  return {
    kitId: kit.id,
    pageFormat: kit.pageFormat,
    cleanDirectFormatting: true,
    roleOverrides: {},
    label: kit.nameArabic,
  };
}

export const SharedStylePresetPicker: React.FC<SharedStylePresetPickerProps> = ({
  savedPresets,
  value,
  onChange,
  label = 'قالب الستايل / InDesign',
}) => {
  const options = [
    ...Object.values(DESIGNER_STYLE_KITS).map((kit) => ({
      value: kit.id,
      label: kit.nameArabic,
    })),
    ...savedPresets.map((p) => ({
      value: `preset:${p.id}`,
      label: `قالب محفوظ: ${p.name} (${p.pageFormat})`,
    })),
  ];

  return (
    <div className="min-w-[200px]">
      <CustomSelect
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={options}
      />
    </div>
  );
};
