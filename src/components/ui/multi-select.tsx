import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { touchHitArea } from '@/lib/touchTarget';
import { cn } from '@/lib/utils';
import { useI18n } from '@/context/I18nContext';
import { ComboboxField, comboboxItemClassName } from './combobox-field';
import type { SearchableSelectOption } from './searchable-select';
import { DetailChip, type DetailChipTone } from '../layout/DetailLayout';

/** A choice, with the chip tone it shows in when the picker draws chips. */
export interface MultiSelectOption extends SearchableSelectOption {
  tone?: DetailChipTone;
}

export interface MultiSelectProps {
  value: readonly string[];
  onValueChange: (next: string[]) => void;
  /** The whole, fixed list of choices. */
  options: readonly MultiSelectOption[];
  /**
   * Show each pick as a removable chip inside the field, in its option's tone,
   * instead of a count.
   */
  chips?: boolean;
  id?: string;
  /** The field's accessible name, where no `<label>` points at its `id`. */
  ariaLabel?: string;
  /** Shown while nothing is picked. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  contentClassName?: string;
}

/**
 * A multi-choice combobox over a fixed option list: the sibling of
 * `SearchableSelect`, on the same field-is-the-search shell. Each pick toggles
 * an option and keeps the list open; the field shows the one label, or a count
 * once two or more are picked, and a clear button empties it. The value keeps
 * the options' order, not the order they were picked in.
 */
export function MultiSelect({
  value,
  onValueChange,
  options,
  chips = false,
  id,
  ariaLabel,
  placeholder,
  disabled = false,
  className,
  contentClassName,
}: MultiSelectProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const selected = useMemo(() => new Set(value), [value]);

  const rows = useMemo(() => {
    const needle = (query ?? '').trim().toLowerCase();
    return needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  }, [options, query]);

  const toggle = (picked: string) => {
    const next = selected.has(picked) ? value.filter((item) => item !== picked) : [...value, picked];
    // In the options' order, so the same set always reads and saves the same way.
    const order = new Map(options.map((option, index) => [option.value, index]));
    onValueChange([...next].sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity)));
  };

  const summary =
    value.length === 0 || chips
      ? ''
      : value.length === 1
        ? (options.find((option) => option.value === value[0])?.label ?? value[0])
        : t('multiSelect.selected', '{count} selected', { count: String(value.length) });

  const clearButton =
    value.length > 0 && !disabled ? (
      <button
        type="button"
        aria-label={t('multiSelect.clear', 'Clear')}
        className={cn(touchHitArea, 'relative cursor-pointer text-muted-foreground transition hover:text-foreground')}
        // mousedown, not click: keep the field from opening under the press.
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.stopPropagation();
          onValueChange([]);
        }}
      >
        <X className="size-4" />
      </button>
    ) : undefined;

  const byValue = new Map(options.map((option) => [option.value, option]));
  const chipList =
    chips && value.length > 0
      ? value.map((item) => {
          const option = byValue.get(item);
          const label = option?.label ?? item;
          return (
            <DetailChip key={item} tone={option?.tone} className="py-0.5">
              {label}
              {!disabled ? (
                <button
                  type="button"
                  // mousedown, not click: keep the input's blur from closing the list under the press.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onValueChange(value.filter((existing) => existing !== item));
                  }}
                  className={cn(touchHitArea, 'relative ml-1 cursor-pointer align-middle opacity-70 transition hover:opacity-100')}
                  aria-label={t('tagInput.remove', 'Remove {tag}', { tag: label })}
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </DetailChip>
          );
        })
      : undefined;

  const field = (
    <ComboboxField
      id={id}
      ariaLabel={ariaLabel}
      open={open}
      onOpenChange={setOpen}
      displayValue={summary}
      query={query}
      onQueryChange={setQuery}
      placeholder={
        chips && value.length > 0
          ? ''
          : (placeholder ?? t('multiSelect.placeholder', 'Choose...'))
      }
      searchPlaceholder={t('common.search')}
      disabled={disabled}
      className={className}
      contentClassName={contentClassName}
      itemCount={rows.length}
      onPick={(index) => {
        const row = rows[index];
        if (row && !row.disabled) {
          toggle(row.value);
        }
      }}
      trailing={clearButton}
      leading={chipList}
    >
      {({ activeIndex, setActiveIndex, itemId, listId }) => (
        <div
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1"
        >
          {rows.length === 0 ? (
            <div className="px-2 py-1.5 text-muted-foreground">{t('multiSelect.empty', 'No matches')}</div>
          ) : (
            rows.map((row, index) => {
              const isSelected = selected.has(row.value);
              return (
                <button
                  key={row.value}
                  id={itemId(index)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={row.disabled}
                  tabIndex={-1}
                  onClick={() => toggle(row.value)}
                  onMouseMove={() => setActiveIndex(index)}
                  className={cn(comboboxItemClassName(index === activeIndex), isSelected && 'font-medium')}
                >
                  <span className="min-w-0 flex-1 truncate">{row.label}</span>
                  {isSelected ? <Check className="size-4 shrink-0" /> : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </ComboboxField>
  );
  return field;
}
