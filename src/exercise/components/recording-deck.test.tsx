import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MediaPlaybackProvider, type MediaPlayback } from "../lib/media-playback";
import { mergeRoomWindows, type WindowTimes } from "../lib/media-window";
import type { DeckRecording } from "../lib/recording-deck";
import { RecordingBar, RecordingDeck } from "./recording-deck";

const NOW = Date.parse("2026-12-28T13:10:40Z");
const recording = (id: string): DeckRecording => ({ id, sourceKey: id, title: `Clip ${id}`, label: "", durationS: 240, nodeIds: ["n1"] });
const RECORDINGS = [recording("a"), recording("b")];
const NODES = ["n1"];
const win = (start: string, zone = "Z", stopped: string | null = null): WindowTimes => ({
  startedAt: `2026-12-28T13:${start}${zone}`,
  endsAt: `2026-12-28T13:30:00${zone}`,
  stoppedAt: stopped && `2026-12-28T13:${stopped}${zone}`,
});

const play = vi.fn<() => Promise<void>>();
const pause = vi.fn();
const resolve = vi.fn<MediaPlayback["resolve"]>();

const room = (roomWindows: Record<string, WindowTimes>, nodes = NODES) => (
  <MediaPlaybackProvider
    value={{ controlled: true, selfPaced: false, serverOffsetMs: 0, ownWindows: {}, roomWindows, resolve }}
  >
    <RecordingDeck recordings={RECORDINGS} currentNodeIds={nodes}>
      <RecordingBar />
    </RecordingDeck>
  </MediaPlaybackProvider>
);
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const audio = () => document.querySelector("audio")!;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  play.mockReset().mockResolvedValue();
  pause.mockReset();
  resolve.mockReset().mockImplementation(async (key) => ({
    url: `https://clips.test/${key}`,
    startedAt: key === "a" ? "2026-12-28T13:10:00Z" : "2026-12-28T13:10:30Z",
    serverNow: new Date(Date.now()).toISOString(),
  }));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (this: HTMLMediaElement) {
    queueMicrotask(() => this.dispatchEvent(new Event("loadedmetadata")));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a room recording found late", () => {
  it("joins at the room's point, not the start", async () => {
    render(room({ a: win("10:00") }));
    await settle();
    expect(play).toHaveBeenCalledTimes(1);
    expect(audio().currentTime).toBeCloseTo(40, 0);
  });

  it("plays once when the push arrives after the read", async () => {
    const read = { a: win("10:00") };
    const { rerender } = render(room(read));
    await settle();
    rerender(room(mergeRoomWindows(read, { a: win("10:00", "+00:00") })));
    await settle();
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("offers Tap to Listen when the browser refuses the sound", async () => {
    play.mockRejectedValueOnce(new DOMException("no gesture", "NotAllowedError"));
    render(room({ a: win("10:00") }));
    await settle();
    const tap = screen.getByRole("button", { name: "Tap to Listen" });
    act(() => vi.setSystemTime(NOW + 20_000));
    await act(async () => tap.click());
    expect(play).toHaveBeenCalledTimes(2);
    expect(audio().currentTime).toBeCloseTo(60, 0);
    expect(screen.queryByRole("button", { name: "Tap to Listen" })).toBeNull();
  });

  it("stops when a Stop is found late", async () => {
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    pause.mockClear();
    rerender(room(mergeRoomWindows(held, { a: win("10:00", "Z", "10:35") })));
    await settle();
    expect(pause).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Stopped");
  });

  it("stays silent when the Stop comes while the clip is still loading", async () => {
    let loaded = () => undefined as void;
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (this: HTMLMediaElement) {
      loaded = () => void this.dispatchEvent(new Event("loadedmetadata"));
    });
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    rerender(room(mergeRoomWindows(held, { a: win("10:00", "Z", "10:39") })));
    await act(async () => loaded());
    expect(play).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Stopped");
  });

  it.each([
    ["the review page", []],
    ["a question it does not play over", ["n9"]],
  ])("says Stopped on %s too", async (_, nodes) => {
    const held = { a: win("10:00") };
    const { rerender } = render(room(held, nodes));
    await settle();
    rerender(room(mergeRoomWindows(held, { a: win("10:00", "Z", "10:35") }), nodes));
    await settle();
    expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Stopped");
  });

  it("plays only the replay when one is pressed while the clip still loads", async () => {
    const waiting: (() => void)[] = [];
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (this: HTMLMediaElement) {
      waiting.push(() => this.dispatchEvent(new Event("loadedmetadata")));
    });
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    resolve.mockImplementation(async () => ({
      url: "https://clips.test/a",
      startedAt: "2026-12-28T13:10:38Z",
      serverNow: new Date(Date.now()).toISOString(),
    }));
    rerender(room(mergeRoomWindows(held, { a: win("10:38") })));
    await settle();
    expect(waiting).toHaveLength(2);
    await act(async () => waiting[1]());
    expect(play).toHaveBeenCalledTimes(1);
    expect(audio().currentTime).toBeCloseTo(2, 0);
  });

  it("silences the clip a replay replaces, and shows Loading until the new one is ready", async () => {
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    pause.mockClear();
    resolve.mockImplementation(() => {
      // The old clip's pause can be reported before the bar shows Loading.
      audio().dispatchEvent(new Event("pause"));
      return new Promise(() => undefined);
    });
    rerender(room(mergeRoomWindows(held, { a: win("10:38") })));
    await settle();
    expect(pause).toHaveBeenCalled();
    // The old clip's play and end can be reported late.
    act(() => void audio().dispatchEvent(new Event("play")));
    act(() => void audio().dispatchEvent(new Event("ended")));
    expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Loading");
    expect(screen.queryByRole("button", { name: "Tap to Listen" })).toBeNull();
  });

  it("shows the replay loading, not an error, when it cuts off a play just starting", async () => {
    let cutOff: (reason: DOMException) => void = () => undefined;
    play.mockReturnValueOnce(new Promise((_, reject) => (cutOff = reject)));
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    resolve.mockReturnValue(new Promise(() => undefined));
    rerender(room(mergeRoomWindows(held, { a: win("10:38") })));
    await act(async () => cutOff(new DOMException("new load", "AbortError")));
    expect(screen.queryByRole("button", { name: "Try Again" })).toBeNull();
    expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Loading");
  });

  it("follows the mentor to another recording", async () => {
    const held = { a: win("10:00") };
    const { rerender } = render(room(held));
    await settle();
    rerender(room(mergeRoomWindows(held, { a: win("10:00", "Z", "10:30"), b: win("10:30") })));
    await settle();
    expect(resolve).toHaveBeenLastCalledWith("b");
    expect(audio().currentTime).toBeCloseTo(10, 0);
  });
});
