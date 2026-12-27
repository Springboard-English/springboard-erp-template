import { useState } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { configureImport } from "./config";
import { TestScopeFields, type TestScope } from "./test-scope-fields";

// Someone who teaches a class and is offered two groups.
vi.mock("./queries", () => ({
  useClassPeek: () => ({ data: [{ appsheet_key: "c1", class_name: "CA28-01" }], isLoading: false }),
  useGroups: () => ({
    data: [
      { appsheet_key: "g1", name: "CA28" },
      { appsheet_key: "g2", name: "CA30" },
    ],
    isLoading: false,
  }),
}));
vi.mock("./class-picker", () => ({ ClassPicker: () => <div>class picker</div> }));

/** The fields as the save page holds them: nothing picked yet. */
function Fields({ onScope }: { onScope: (scope: TestScope | null) => void }) {
  const [scope, setScope] = useState<TestScope | null>(null);
  return (
    <TestScopeFields
      scope={scope}
      onChange={(next) => {
        onScope(next);
        setScope(next);
      }}
      idPrefix="t"
    />
  );
}

describe("TestScopeFields", () => {
  afterEach(() => configureImport({ testApp: "leap" }));

  it("offers a practice test only groups, even to someone with a class", () => {
    configureImport({ testApp: "practice" });
    const onScope = vi.fn();
    render(<Fields onScope={onScope} />);
    expect(onScope).toHaveBeenLastCalledWith({ area: "group", groupKey: "" });
    expect(screen.getByText("Group")).toBeTruthy();
    expect(screen.queryByText("Scope")).toBeNull();
    expect(screen.queryByText("class picker")).toBeNull();
  });

  it("still offers a Leap test both", () => {
    const onScope = vi.fn();
    render(<Fields onScope={onScope} />);
    expect(onScope).toHaveBeenLastCalledWith({ area: "class", classKey: "c1" });
    expect(screen.getByText("Scope")).toBeTruthy();
    expect(screen.getByText("class picker")).toBeTruthy();
  });
});
