import { useMemo, useState } from "react";

import {
  SearchableSelect,
  toLoadOptions,
  type SearchableSelectOption,
} from "../../exports";
import { useTest } from "./queries";
import { searchTests, type Test } from "./api";

/** A test as a picker option, labelled by its name. */
function testOption(test: Test): SearchableSelectOption {
  return { value: test.appsheet_key, label: test.name };
}

/**
 * A searchable picker over the caller's tests, read a page at a time as the
 * teacher scrolls or types, never the whole list (each row is an OpenFGA
 * check). `noneOption` pins a sentinel such as "Library only" to the top. The
 * picked test's name comes from a one-test read when it is not on a loaded page.
 */
export function TestPicker({
  id,
  value,
  onChange,
  noneOption,
  placeholder,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (testKey: string) => void;
  noneOption?: SearchableSelectOption;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const loadOptions = useMemo(
    () => toLoadOptions(searchTests, testOption, noneOption ? [noneOption] : []),
    [noneOption],
  );
  // The option just picked, so the field shows its name without waiting on a read.
  const [picked, setPicked] = useState<SearchableSelectOption | null>(null);
  const isNone = Boolean(noneOption) && value === noneOption?.value;
  const known = isNone ? noneOption : picked?.value === value ? picked : null;
  const read = useTest(value && !known ? value : undefined);

  const selectedOption = !value
    ? undefined
    : (known ?? (read.data ? testOption(read.data) : undefined));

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
