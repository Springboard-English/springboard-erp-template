import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listRecordingWindows } from "./api";
import { useRecordingWindows, WINDOW_CHECK_MS, WINDOW_READ_TIMEOUT_MS, windowCheckDelay } from "./use-recording-windows";

vi.mock("./api", () => ({ listRecordingWindows: vi.fn() }));
const list = vi.mocked(listRecordingWindows);

const LONGEST_WAIT = windowCheckDelay(1);
// The API spells UTC as `Z`, the stream as `+00:00`.
const read = (key: string, start: string, stopped: string | null = null) => ({
  recording_key: key,
  started_at: `2026-12-28T13:${start}Z`,
  ends_at: "2026-12-28T13:59:00Z",
  stopped_at: stopped && `2026-12-28T13:${stopped}Z`,
  room: true,
});
const push = (start: string, stopped: string | null = null) => ({
  startedAt: `2026-12-28T13:${start}+00:00`,
  endsAt: "2026-12-28T13:59:00+00:00",
  stoppedAt: stopped && `2026-12-28T13:${stopped}+00:00`,
});
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  list.mockReset().mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

const mount = (watching = true) =>
  renderHook(({ participant, on }) => useRecordingWindows("run", participant, on), {
    initialProps: { participant: "p1", on: watching },
  });

describe("useRecordingWindows", () => {
  it("finds a Play whose push never arrived", async () => {
    const { result } = mount();
    await settle();
    expect(result.current.roomWindows).toEqual({});
    list.mockResolvedValue([read("a", "10:00")]);
    await settle(LONGEST_WAIT);
    expect(result.current.roomWindows.a.startedAt).toBe("2026-12-28T13:10:00Z");
  });

  it("finds a Stop whose push never arrived", async () => {
    const { result } = mount();
    act(() => result.current.applyRoomWindows({ a: push("10:00") }));
    list.mockResolvedValue([read("a", "10:00", "11:00")]);
    await settle(LONGEST_WAIT);
    expect(result.current.roomWindows.a.stoppedAt).toBe("2026-12-28T13:11:00Z");
  });

  it("finds the mentor switching to another recording", async () => {
    const { result } = mount();
    act(() => result.current.applyRoomWindows({ a: push("10:00") }));
    list.mockResolvedValue([read("a", "10:00", "11:00"), read("b", "11:00")]);
    await settle(LONGEST_WAIT);
    expect(result.current.roomWindows.a.stoppedAt).not.toBeNull();
    expect(result.current.roomWindows.b.stoppedAt).toBeNull();
  });

  it("changes nothing when a read repeats what the push said", async () => {
    const { result } = mount();
    await settle();
    act(() => result.current.applyRoomWindows({ a: push("10:00") }));
    const before = result.current.roomWindows;
    list.mockResolvedValue([read("a", "10:00")]);
    await settle(LONGEST_WAIT);
    expect(list).toHaveBeenCalledTimes(2);
    expect(result.current.roomWindows).toBe(before);
  });

  it("does not undo a Stop with a read that left before it", async () => {
    const { result } = mount();
    let answer: (rows: ReturnType<typeof read>[]) => void = () => undefined;
    list.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    act(() => result.current.checkWindows());
    act(() => result.current.applyRoomWindows({ a: push("10:00", "11:00") }));
    await act(async () => answer([read("a", "10:00")]));
    expect(result.current.roomWindows.a.stoppedAt).toBe("2026-12-28T13:11:00+00:00");
  });

  it("carries on after a failed read, and says nothing", async () => {
    const { result } = mount();
    list.mockRejectedValue(new Error("401"));
    await settle(LONGEST_WAIT * 2);
    expect(result.current.roomWindows).toEqual({});
    list.mockResolvedValue([read("a", "10:00")]);
    await settle(LONGEST_WAIT);
    expect(result.current.roomWindows.a).toBeDefined();
  });

  it("drops a hung read and finds the Play on the next one", async () => {
    const { result } = mount();
    await settle();
    list.mockClear().mockReturnValueOnce(new Promise(() => undefined));
    list.mockResolvedValue([read("a", "10:00")]);
    await settle(LONGEST_WAIT);
    expect(list).toHaveBeenCalledTimes(1);
    await settle(WINDOW_READ_TIMEOUT_MS);
    expect(list.mock.calls[0][2]!.signal!.aborted).toBe(true);
    await settle(LONGEST_WAIT);
    expect(result.current.roomWindows.a).toBeDefined();
  });

  it("keeps its pace when every read is slow", async () => {
    mount();
    await settle();
    const starts: number[] = [];
    list.mockClear().mockImplementation(async () => {
      starts.push(Date.now());
      await new Promise((resolve) => setTimeout(resolve, WINDOW_READ_TIMEOUT_MS - 1));
      return [];
    });
    await settle(LONGEST_WAIT * 6);
    const gaps = starts.slice(1).map((at, i) => at - starts[i]);
    expect(gaps.length).toBeGreaterThan(4);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(LONGEST_WAIT);
  });

  it("never has two timed reads in flight", async () => {
    mount();
    await settle();
    list.mockClear();
    let open = 0;
    let most = 0;
    list.mockImplementation(async () => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, WINDOW_READ_TIMEOUT_MS - 1));
      open -= 1;
      return [];
    });
    await settle(LONGEST_WAIT * 6);
    expect(list.mock.calls.length).toBeGreaterThan(2);
    expect(most).toBe(1);
  });

  it("reads once and then stays quiet when not watching", async () => {
    const { rerender } = mount(false);
    await settle(LONGEST_WAIT * 3);
    expect(list).toHaveBeenCalledTimes(1);
    rerender({ participant: "p1", on: true });
    await settle(LONGEST_WAIT);
    expect(list).toHaveBeenCalledTimes(2);
    rerender({ participant: "p1", on: false });
    await settle(LONGEST_WAIT * 3);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("drops the timed read under way when the student hands in", async () => {
    const { rerender } = mount();
    await settle();
    list.mockClear().mockReturnValue(new Promise(() => undefined));
    await settle(LONGEST_WAIT);
    expect(list.mock.calls[0][2]!.signal!.aborted).toBe(false);
    rerender({ participant: "p1", on: false });
    expect(list.mock.calls[0][2]!.signal!.aborted).toBe(true);
    await settle(LONGEST_WAIT * 3);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("stops when the page is left, and drops the read under way", async () => {
    list.mockReturnValue(new Promise(() => undefined));
    const { unmount } = mount();
    unmount();
    expect(list.mock.calls[0][2]!.signal!.aborted).toBe(true);
    list.mockClear();
    await settle(LONGEST_WAIT * 3);
    expect(list).not.toHaveBeenCalled();
  });

  it("lets homework's one read take its time, so a reload still finds the clip under way", async () => {
    let answer: (rows: ReturnType<typeof read>[]) => void = () => undefined;
    list.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = mount(false);
    await settle(WINDOW_READ_TIMEOUT_MS * 3);
    expect(list.mock.calls[0][2]).toMatchObject({ quiet: false, signal: { aborted: false } });
    await act(async () => answer([{ ...read("a", "10:00"), room: false }]));
    expect(result.current.ownWindows.a.startedAt).toBe("2026-12-28T13:10:00Z");
  });

  it("makes every read after the first a quiet one", async () => {
    const { result } = mount();
    act(() => result.current.checkWindows());
    await settle(LONGEST_WAIT);
    expect(list.mock.calls.map((call) => call[2]?.quiet)).toEqual([false, true, true]);
  });

  it("keeps a share room's own play as the one it already holds", async () => {
    const { result } = mount(false);
    await settle();
    const mine = push("20:00");
    act(() => result.current.openOwnWindow("a", mine));
    list.mockResolvedValue([{ ...read("a", "10:00"), room: false }]);
    act(() => result.current.checkWindows());
    await settle();
    expect(result.current.ownWindows.a).toBe(mine);
    expect(result.current.roomWindows).toEqual({});
  });
});

describe("windowCheckDelay", () => {
  it("spreads a room's reads around ten seconds", () => {
    expect(windowCheckDelay(0)).toBe(7_500);
    expect(windowCheckDelay(0.5)).toBe(WINDOW_CHECK_MS);
    expect(windowCheckDelay(1)).toBe(12_500);
  });

  it("is always longer than a read may take, so timed reads cannot overlap", () => {
    expect(WINDOW_READ_TIMEOUT_MS).toBeLessThan(windowCheckDelay(0));
  });
});
