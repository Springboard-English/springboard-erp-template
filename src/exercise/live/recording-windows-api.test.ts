import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_SESSION_EXPIRED_EVENT } from "../../api_calls/fetchWithRefresh";
import { clearAccessToken, getAccessToken, setAccessToken } from "../../auth/accessToken";
import { listRecordingWindows } from "./api";

const expired = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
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
  it("fails on a 401 without renewing or ending the session", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(listRecordingWindows("run", "p1", new AbortController().signal)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(expired).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token");
  });
});
