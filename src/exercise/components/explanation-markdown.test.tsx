import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Explanation } from "./explanation";

describe("Explanation", () => {
  it("draws bold and lists instead of their marks", async () => {
    const { container } = render(
      <Explanation text={"enact (verb)\n**Example**: They enacted it.\n**Đồng nghĩa**:\n- pass\n- decree"} mode="result" />,
    );
    expect((await screen.findByText("Example")).tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["pass", "decree"]);
    expect(container.textContent).not.toContain("**");
  });

  it("keeps tildes, blanks and typed line breaks as they are", async () => {
    const { container } = render(<Explanation text={"**unfold** ~ diễn ra ~ hé lộ\nThe ______ gap"} mode="result" />);
    await screen.findByText("unfold");
    expect(container.querySelector("p")?.textContent).toBe("unfold ~ diễn ra ~ hé lộ\nThe ______ gap");
    expect(container.querySelector("del")).toBeNull();
  });

  it("never draws in practice mode", () => {
    const { container } = render(<Explanation text="**Example**" mode="practice" />);
    expect(container).toBeEmptyDOMElement();
  });
});
