import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface CustomSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<CustomSelectOption<T>>;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  menuPlacement?: 'top' | 'bottom';
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function CustomSelect<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  placeholder = 'اختر...',
  className = '',
  menuPlacement = 'bottom',
  size = 'sm',
  disabled = false,
}: CustomSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % Math.max(1, options.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev <= 0 ? Math.max(0, options.length - 1) : prev - 1
        );
      } else if (e.key === 'Enter' && highlightedIndex >= 0 && options[highlightedIndex]) {
        e.preventDefault();
        onChange(options[highlightedIndex].value);
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, highlightedIndex, options, onChange]);

  const toggleOpen = () => {
    if (disabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((o) => o.value === value);
        setHighlightedIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const sizeClasses =
    size === 'md'
      ? 'px-3 py-2 text-xs sm:text-sm min-h-[38px]'
      : 'px-2.5 py-1.5 text-xs min-h-[34px]';

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={toggleOpen}
        className={`w-full flex items-center justify-between gap-2 rounded-md border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] hover:border-[#B5AEA2] dark:hover:border-[#49453E] text-[#171614] dark:text-[#F2EFE9] font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#1B4D3E]/30 dark:focus:ring-[#56A88B]/30 ${sizeClasses}`}
      >
        <span className="truncate text-right">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          strokeWidth={1.5}
          className={`w-3.5 h-3.5 text-[#7C7569] dark:text-[#968F83] shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#1B4D3E] dark:text-[#56A88B]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className={`absolute z-50 w-full min-w-[210px] rounded-lg border border-[#DDD7CD] dark:border-[#2E2C28] bg-white dark:bg-[#181715] shadow-lg py-1 max-h-64 overflow-y-auto ${
            menuPlacement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } right-0`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full text-right px-3 py-2 flex items-start justify-between gap-2 text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B] font-semibold'
                    : isHighlighted
                    ? 'bg-[#F3EFE8] dark:bg-[#22201D] text-[#171614] dark:text-[#F2EFE9]'
                    : 'text-[#3C3832] dark:text-[#D9D4CB] hover:bg-[#FAF8F4] dark:hover:bg-[#1F1E1B]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate">{opt.label}</div>
                  {opt.description && (
                    <div className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-normal mt-0.5 leading-snug">
                      {opt.description}
                    </div>
                  )}
                </div>
                {isSelected && (
                  <Check
                    strokeWidth={1.75}
                    className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B] shrink-0 mt-0.5"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
