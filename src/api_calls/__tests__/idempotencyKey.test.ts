import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every POST to the API carries an `Idempotency-Key`, and every re-send the
 * transport makes on its own (after a refresh, a 429, a 409 "still running")
 * carries the same one, so the API runs the action once.
 */
const BASE = "https://api.test";

function keyOf(call: unknown[]): string | null {
    const init = call[1] as RequestInit | undefined;
    return new Headers(init?.headers).get("Idempotency-Key");
}

async function load(refreshed = true) {
    vi.doMock("../../auth/oidc/client", () => ({
        hasOidcSession: () => true,
        refreshSession: vi.fn().mockResolvedValue(refreshed),
    }));
    const { configureApi } = await import("../../config/api");
    configureApi({ baseUrl: BASE });
    return import("../fetchWithRefresh");
}

describe("Idempotency-Key", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("keys a POST to the API and reuses the key after a refresh", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockResolvedValueOnce(new Response("{}", { status: 201 }));
        const { fetchWithRefresh } = await load();

        const response = await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });

        expect(response.status).toBe(201);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        const first = keyOf(fetchSpy.mock.calls[0]);
        expect(first).toMatch(/^[0-9a-f-]{36}$/);
        expect(keyOf(fetchSpy.mock.calls[1])).toBe(first);
    });

    it("makes a new key for each call", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => new Response("{}", { status: 201 }));
        const { fetchWithRefresh } = await load();

        await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });

        expect(keyOf(fetchSpy.mock.calls[0])).not.toBe(keyOf(fetchSpy.mock.calls[1]));
    });

    it("keeps a key the caller pinned to its action", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => new Response("{}", { status: 201 }));
        const { fetchWithRefresh, IDEMPOTENCY_KEY_HEADER } = await load();

        for (let i = 0; i < 2; i++) {
            await fetchWithRefresh(`${BASE}/v2/things`, {
                method: "POST",
                headers: { [IDEMPOTENCY_KEY_HEADER]: "action-1" },
            });
        }

        expect(fetchSpy.mock.calls.map(keyOf)).toEqual(["action-1", "action-1"]);
    });

    it("leaves GETs and other hosts alone", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => new Response("{}", { status: 200 }));
        const { fetchWithRefresh } = await load();

        await fetchWithRefresh(`${BASE}/v2/things`);
        await fetchWithRefresh("https://elsewhere.test/upload", { method: "POST" });

        expect(fetchSpy.mock.calls.map(keyOf)).toEqual([null, null]);
    });

    it("waits out a 409 still running and returns the replay", async () => {
        const busy = () =>
            new Response(null, { status: 409, headers: { "Retry-After": "1" } });
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(busy())
            .mockResolvedValueOnce(busy())
            .mockResolvedValueOnce(
                new Response("{}", { status: 201, headers: { "Idempotent-Replayed": "true" } }),
            );
        const { fetchWithRefresh } = await load();

        const pending = fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        await vi.runAllTimersAsync();
        const response = await pending;

        expect(response.status).toBe(201);
        expect(new Set(fetchSpy.mock.calls.map(keyOf)).size).toBe(1);
        expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("returns a 409 without a key as it came", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValue(new Response(null, { status: 409, headers: { "Retry-After": "1" } }));
        const { fetchWithRetryAfter } = await load();

        const response = await fetchWithRetryAfter(`${BASE}/v2/things`, { method: "POST" });

        expect(response.status).toBe(409);
        expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it("reuses the key after a 429", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "1" } }))
            .mockResolvedValueOnce(new Response("{}", { status: 201 }));
        const { fetchWithRefresh } = await load();

        const pending = fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        await vi.runAllTimersAsync();
        expect((await pending).status).toBe(201);

        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(keyOf(fetchSpy.mock.calls[1])).toBe(keyOf(fetchSpy.mock.calls[0]));
    });

    it("returns a keyed 409 without Retry-After as it came", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValue(new Response(null, { status: 409 }));
        const { fetchWithRefresh } = await load();

        const response = await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });

        expect(response.status).toBe(409);
        expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it("gives up on a 409 after ten waits", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(
                async () => new Response(null, { status: 409, headers: { "Retry-After": "1" } }),
            );
        const { fetchWithRefresh } = await load();

        const pending = fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        await vi.runAllTimersAsync();

        expect((await pending).status).toBe(409);
        expect(fetchSpy).toHaveBeenCalledTimes(11);
    });

    it("never waits out a 409 from another host, keyed or not", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValue(new Response(null, { status: 409, headers: { "Retry-After": "1" } }));
        const { fetchWithRefresh, IDEMPOTENCY_KEY_HEADER } = await load();

        const response = await fetchWithRefresh("https://elsewhere.test/x", {
            method: "POST",
            headers: { [IDEMPOTENCY_KEY_HEADER]: "k" },
        });

        expect(response.status).toBe(409);
        expect(fetchSpy).toHaveBeenCalledOnce();
    });
});
