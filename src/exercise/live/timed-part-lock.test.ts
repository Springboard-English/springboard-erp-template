import { describe, expect, it } from "vitest";

import type { RunPart } from "./api";
import { pageInLockedPart, runningTimedPart } from "./timed-part-lock";

const T0 = Date.parse("2026-12-20T07:00:00Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

function part(key: string, fields: Partial<RunPart> = {}): RunPart {
  return {
    part_key: key,
    order: 0,
    title: null,
    time_limit_seconds: 300,
    preparation_seconds: 300,
    questions: [],
    opened_at: at(0),
    prep_ends_at: at(300),
    deadline_at: at(600),
    ...fields,
  };
}

describe("runningTimedPart", () => {
  const untimed = part("u", { time_limit_seconds: null, preparation_seconds: null, prep_ends_at: null, deadline_at: null });
  const closed = part("c", { opened_at: null, prep_ends_at: null, deadline_at: null });

  it("holds through preparation and answering, and lets go when time is up", () => {
    const speaking = part("s");
    expect(runningTimedPart([untimed, closed, speaking], T0 + 10_000)?.part_key).toBe("s");
    expect(runningTimedPart([untimed, closed, speaking], T0 + 400_000)?.part_key).toBe("s");
    expect(runningTimedPart([untimed, closed, speaking], T0 + 600_000)).toBeNull();
  });

  it("is none for untimed or unopened parts", () => {
    expect(runningTimedPart([untimed, closed], T0)).toBeNull();
  });
});

describe("pageInLockedPart", () => {
  const partOf = (id: string) => ({ a: "s", b: "s", c: "w" })[id];
  it("allows only pages holding a question of the running part", () => {
    const locked = part("s");
    expect(pageInLockedPart(locked, ["a", "b"], partOf)).toBe(true);
    expect(pageInLockedPart(locked, ["c"], partOf)).toBe(false);
    expect(pageInLockedPart(locked, undefined, partOf)).toBe(false);
  });
  it("allows everything with no running part", () => {
    expect(pageInLockedPart(null, ["c"], partOf)).toBe(true);
  });
});
