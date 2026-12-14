import { describe, expect, it } from "vitest";

import { boardPlaces } from "./standing-panel";

describe("boardPlaces", () => {
  it("numbers a best-first board, ties sharing the higher place", () => {
    expect(boardPlaces([31, 28, 28, 20])).toEqual([1, 2, 2, 4]);
  });
});
