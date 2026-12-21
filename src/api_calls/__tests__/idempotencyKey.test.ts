import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One user action, one set of keys: a POST to the API made while an
 * operation's attempt runs is keyed from the operation, a retry of the
 * attempt sends the same keys, and a fully successful attempt rotates them.
 */
const BASE = "https://api.test";

function keyOf(call: unknown[]): string | null {
    const init = call[1] as RequestInit | undefined;
    return new Headers(init?.headers).get("Idempotency-Key");
}

async function load() {
    vi.doMock("../../auth/oidc/client", () => ({
        hasOidcSession: () => true,
        refreshSession: vi.fn().mockResolvedValue(true),
    }));
    const { configureApi } = await import("../../config/api");
    configureApi({ baseUrl: BASE });
    return {
        ...(await import("../fetchWithRefresh")),
        ...(await import("../idempotency")),
    };
}

const status = (code: number) => async () => new Response("{}", { status: code });

describe("idempotent operations", () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("sends no key outside an operation", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(status(201));
        const { fetchWithRefresh } = await load();

        await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });

        expect(keyOf(fetchSpy.mock.calls[0])).toBeNull();
    });

    it("keys each POST in an attempt and repeats the keys on a retry", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementationOnce(status(201))
            .mockRejectedValueOnce(new TypeError("Failed to fetch"))
            .mockImplementation(status(201));
        const { fetchWithRefresh, newOperation, runOperation } = await load();
        const save = async () => {
            await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
            await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        };

        const op = newOperation();
        await expect(runOperation(op, save)).rejects.toThrow();
        const next = await runOperation(op, save);

        const keys = fetchSpy.mock.calls.map(keyOf);
        expect(keys[0]).not.toBe(keys[1]); // two POSTs, two keys
        expect(keys.slice(2)).toEqual(keys.slice(0, 2)); // the retry repeats them
        expect(next).not.toBe(op); // all succeeded: the next Save is new
    });

    it("keeps the key after a refused attempt, rotates it after a good one", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockImplementationOnce(status(400))
            .mockImplementation(status(201));
        const { fetchWithRefresh, newOperation, runOperation } = await load();
        const save = async () => {
            await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        };

        const op = newOperation();
        expect(await runOperation(op, save)).toBe(op);
        expect(await runOperation(op, save)).not.toBe(op);
    });

    it("keeps the key on the re-send after a refresh", async () => {
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockImplementation(status(201));
        const { fetchWithRefresh, newOperation, runOperation } = await load();

        await runOperation(newOperation(), async () => {
            await fetchWithRefresh(`${BASE}/v2/things`, { method: "POST" });
        });

        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(keyOf(fetchSpy.mock.calls[1])).toBe(keyOf(fetchSpy.mock.calls[0]));
    });

    it("leaves GETs and other hosts alone inside an operation", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(status(200));
        const { fetchWithRefresh, newOperation, runOperation } = await load();

        await runOperation(newOperation(), async () => {
            await fetchWithRefresh(`${BASE}/v2/things`);
            await fetchWithRefresh("https://elsewhere.test/upload", { method: "POST" });
        });

        expect(fetchSpy.mock.calls.map(keyOf)).toEqual([null, null]);
    });
});
