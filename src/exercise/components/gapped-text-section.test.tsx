import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GappedTextSection, type GappedChoiceNode } from "./gapped-text-section";

const pool = [
  { id: "A", label: "Beekeepers there still use clay pipes as hives." },
  { id: "B", label: "Its sugar also made it a natural preservative." },
];
const node = (id: string): GappedChoiceNode =>
  ({
    id,
    type: "mcq",
    skillTag: "reading",
    title: "",
    instruction: "",
    points: 1,
    content: { prompt: id, options: pool, correct_option_id: "B" },
  }) as unknown as GappedChoiceNode;

/** Renders the section at a container width that picks drag or select mode. */
function renderAt(width: number, mode: "practice" | "result" = "practice") {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  return render(
    <GappedTextSection
      passage={["Honey was prized as food. {gap} Doctors used it to dress wounds."]}
      nodes={[node("g1")]}
      numbers={[12]}
      answers={{ g1: "B" }}
      onChange={() => {}}
      mode={mode}
    />,
  );
}

describe("GappedTextSection", () => {
  beforeEach(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows a placed paragraph's full text at its gap in drag mode", () => {
    renderAt(1200);
    // Once at the gap; the pool no longer holds it.
    expect(screen.getAllByText(pool[1].label)).toHaveLength(1);
    expect(screen.getByText(pool[1].label).closest("[aria-roledescription='draggable']")).not.toBeNull();
  });

  it("keeps the gap's select in select mode, with the text in the list below", () => {
    renderAt(400);
    expect(screen.getByRole("combobox")).toBeTruthy();
    // Only the reference list carries the text.
    expect(screen.getAllByText(pool[1].label)).toHaveLength(1);
  });

  it("shows the placed text, not a select, in a narrow read-only review", () => {
    renderAt(400, "result");
    expect(screen.queryByRole("combobox")).toBeNull();
    // At the gap and in the reference list.
    expect(screen.getAllByText(pool[1].label)).toHaveLength(2);
  });
});
