import { useMemo, useState } from "react";

import {
  SearchableSelect,
  toLoadOptions,
  type SearchableSelectOption,
} from "../../exports";
import { useClass } from "./queries";
import { searchClasses, type ClassStub } from "./api";

/** A class as a picker option: its name, with its group on the second line. */
function classOption(klass: ClassStub): SearchableSelectOption {
  return {
    value: klass.appsheet_key,
    label: klass.class_name,
    description: klass.group_name ?? undefined,
  };
}

/**
 * A searchable picker over the caller's classes, read a page at a time as the
 * teacher scrolls or types (the API searches class and group names), never the
 * whole list. `allLabel` adds an "all"
 * entry with the value "". The picked class's label comes from a one-class read
 * when it is not on a loaded page, else `fallbackLabel` (a class the caller
 * cannot read).
 */
export function ClassPicker({
  id,
  value,
  onChange,
  allLabel,
  fallbackLabel,
  placeholder,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (classKey: string) => void;
  allLabel?: string;
  fallbackLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const loadOptions = useMemo(
    () =>
      toLoadOptions(
        searchClasses,
        classOption,
        allLabel ? [{ value: "", label: allLabel }] : [],
      ),
    [allLabel],
  );
  // The option just picked, so the field shows its name without waiting on a read.
  const [picked, setPicked] = useState<SearchableSelectOption | null>(null);
  const known = picked?.value === value ? picked : null;
  const read = useClass(value && !known ? value : null);

  const selectedOption = !value
    ? allLabel
      ? { value: "", label: allLabel }
      : undefined
    : (known ??
      (read.data
        ? classOption(read.data)
        : read.isError && fallbackLabel
          ? { value, label: fallbackLabel }
          : undefined));

  return (
    <SearchableSelect
      id={id}
      className={className}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      loadOptions={loadOptions}
      selectedOption={selectedOption}
      onOptionSelect={setPicked}
      onValueChange={onChange}
    />
  );
}
