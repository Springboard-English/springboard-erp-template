import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { I18nProvider } from "@/context/I18nContext";
import { MultiSelect, type MultiSelectOption } from "../multi-select";

const OPTIONS: MultiSelectOption[] = [
  { value: "gold", label: "Gold", tone: "butter" },
  { value: "silver", label: "Silver" },
  { value: "bronze", label: "Bronze", tone: "peach" },
];

/** A controlled picker that starts with two picks. */
function Controlled({ chips }: { chips?: boolean }) {
  const [value, setValue] = useState<string[]>(["gold", "bronze"]);
  return (
    <I18nProvider>
      <MultiSelect ariaLabel="Prize" value={value} onValueChange={setValue} options={OPTIONS} chips={chips} />
    </I18nProvider>
  );
}

describe("MultiSelect", () => {
  it("shows a count in the field by default", () => {
    render(<Controlled />);
    expect(screen.getByDisplayValue("2 selected")).toBeTruthy();
  });

  it("shows each pick as a toned chip that removes itself", () => {
    render(<Controlled chips />);
    expect(screen.queryByDisplayValue("2 selected")).toBeNull();
    expect(screen.getByText("Gold").closest("span.border")?.className).toContain("bg-butter-bg");
    fireEvent.click(screen.getByRole("button", { name: "Remove Bronze" }));
    expect(screen.queryByText("Bronze")).toBeNull();
    expect(screen.getByText("Gold")).toBeTruthy();
  });
});
