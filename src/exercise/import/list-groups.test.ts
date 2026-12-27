import { afterEach, describe, expect, it, vi } from "vitest";

import { listGroups } from "./api";
import { configureImport } from "./config";

/** Answers every request with these rows, and records the paths asked for. */
function answerWith(objects: unknown[]): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    asked.push(new URL(input instanceof Request ? input.url : String(input), "https://api.test").pathname);
    return new Response(JSON.stringify({ attributes: { next_cursor: null }, objects }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  return asked;
}

describe("listGroups", () => {
  afterEach(() => {
    configureImport({ testApp: "leap" });
    vi.unstubAllGlobals();
  });

  it("offers every group for a practice test, which needs no access to its group", async () => {
    const asked = answerWith([{ value: "g1", name: "CA30" }]);
    configureImport({ testApp: "practice" });
    expect(await listGroups()).toEqual([{ appsheet_key: "g1", name: "CA30" }]);
    expect(asked).toEqual(["/v2/groups/inline"]);
  });

  it("offers a Leap test only the groups the caller can view", async () => {
    const asked = answerWith([{ appsheet_key: "g2", name: "CA28" }]);
    expect(await listGroups()).toEqual([{ appsheet_key: "g2", name: "CA28" }]);
    expect(asked).toEqual(["/v2/groups"]);
  });
});
