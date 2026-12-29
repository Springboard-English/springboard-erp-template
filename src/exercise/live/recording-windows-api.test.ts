import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_SESSION_EXPIRED_EVENT, configureSessionRenewal } from "../../api_calls/fetchWithRefresh";
import { clearAccessToken, getAccessToken, setAccessToken } from "../../auth/accessToken";
import { listRecordingWindows } from "./api";

const expired = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expired);
  setAccessToken("token");
});
afterEach(() => {
  window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expired);
  clearAccessToken();
  vi.unstubAllGlobals();
});

describe("listRecordingWindows", () => {
  it("fails a quiet read on a 401 without renewing or ending the session", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(listRecordingWindows("run", "p1", { signal: new AbortController().signal, quiet: true })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(expired).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token");
  });

  it("renews the session for the read on joining, then reads again", async () => {
    configureSessionRenewal(async () => {
      setAccessToken("renewed");
      return true;
    });
    try {
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ objects: [] })));
      const windows = listRecordingWindows("run", "p1", { signal: new AbortController().signal, quiet: false });
      expect(await windows).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(expired).not.toHaveBeenCalled();
    } finally {
      configureSessionRenewal(null);
    }
  });

  it("reads as before for a caller that passes no options", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ objects: [] })));
    expect(await listRecordingWindows("run", "p1")).toEqual([]);
  });

  it("asks again after a rate-limit wait while still wanted", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429, headers: { "Retry-After": "2" } }));
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ objects: [] })));
      const windows = listRecordingWindows("run", "p1", { signal: new AbortController().signal, quiet: true });
      await vi.advanceTimersByTimeAsync(1_999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await windows).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up a rate-limit wait when it is dropped, and never asks again", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(new Response("{}", { status: 429, headers: { "Retry-After": "5" } }));
      const read = new AbortController();
      const outcome = listRecordingWindows("run", "p1", { signal: read.signal, quiet: true }).catch((error: Error) => error.name);
      await vi.advanceTimersByTimeAsync(1_000);
      read.abort();
      expect(await outcome).toBe("AbortError");
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
