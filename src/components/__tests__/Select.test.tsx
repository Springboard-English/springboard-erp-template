import { render, screen } from "@testing-library/react";
import { beforeAll, expect, it } from "vitest";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

beforeAll(() => {
  // Radix's select reads these when it opens; jsdom implements neither.
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

/** An open select whose parent re-renders whenever `tick` changes, like a screen with a clock. */
function Ticking({ tick }: { tick: number }) {
  return (
    <div data-tick={tick}>
      <Select open value="">
        <SelectTrigger>
          <SelectValue placeholder="Pick" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Alpha</SelectItem>
          <SelectItem value="b">Beta</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

it("does not place an open menu again when its parent re-renders", () => {
  const { rerender } = render(<Ticking tick={0} />);
  // The wrapper Radix sizes and places the menu with. Placing an item-aligned
  // menu rewrites its margin along with its height; jsdom has no layout, so the
  // height comes out as NaN and only the margin shows it.
  const wrapper = screen.getByRole("listbox").parentElement as HTMLElement;
  wrapper.style.margin = "3px";

  rerender(<Ticking tick={1} />);

  expect(screen.getByRole("listbox").parentElement).toBe(wrapper);
  expect(wrapper.style.margin).toBe("3px");
});
