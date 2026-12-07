import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A refresh ends the session only when Hydra refuses it. The refresh token
 * lives for days, so a laptop waking up offline or a 5xx must not sign anyone
 * out: the session is kept and the refresh retried.
 */
describe("refreshSession", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { assign: vi.fn(), origin: "https://app.test" },
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
        });

    /** A client with a signed-in session, as after the OIDC callback. */
    const signedIn = async () => {
        const config = await import("../config");
        config.configureOidc({ issuer: "https://auth.test", clientId: "app" });
        const client = await import("../client");
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
            json(200, { access_token: "a1", refresh_token: "r1", id_token: "i1", expires_in: 900 }),
        );
        sessionStorage.setItem("oidc.state", "s");
        sessionStorage.setItem("oidc.verifier", "v");
        await client.completeSignIn("?code=c&state=s");
        return { client, fetchMock };
    };

    it("ends the session when Hydra refuses the refresh token", async () => {
        const { client, fetchMock } = await signedIn();
        fetchMock.mockResolvedValueOnce(json(400, { error: "invalid_grant" }));

        expect(await client.refreshSession()).toBe(false);
        expect(client.hasOidcSession()).toBe(false);
    });

    it("announces the expiry when the renewal timer meets a refusal", async () => {
        const { client, fetchMock } = await signedIn();
        const expired = vi.fn();
        window.addEventListener("auth:session-expired", expired);
        fetchMock.mockResolvedValueOnce(json(400, { error: "invalid_grant" }));

        // The timer renews a minute before the 900s token expires; no request is involved.
        await vi.advanceTimersByTimeAsync(840_000);

        expect(client.hasOidcSession()).toBe(false);
        expect(expired).toHaveBeenCalledOnce();
        window.removeEventListener("auth:session-expired", expired);
    });

    it("announces a refusal met by a request once, not twice", async () => {
        const { fetchMock } = await signedIn();
        const { fetchWithRefresh } = await import("../../../api_calls/fetchWithRefresh");
        const expired = vi.fn();
        window.addEventListener("auth:session-expired", expired);
        fetchMock
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockResolvedValueOnce(json(400, { error: "invalid_grant" }));

        const response = await fetchWithRefresh("https://api.test/v2/thing");

        expect(response.status).toBe(401);
        expect(expired).toHaveBeenCalledOnce();
        window.removeEventListener("auth:session-expired", expired);
    });

    it("keeps the session and retries when Hydra never answers", async () => {
        const { client, fetchMock } = await signedIn();
        fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

        expect(await client.refreshSession()).toBe(false);
        expect(client.hasOidcSession()).toBe(true);

        fetchMock.mockResolvedValueOnce(
            json(200, { access_token: "a2", refresh_token: "r2", id_token: "i2", expires_in: 900 }),
        );
        await vi.advanceTimersByTimeAsync(5_000);

        const retried = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
        expect(String((retried[1] as RequestInit).body)).toContain("refresh_token=r1");
        expect(client.hasOidcSession()).toBe(true);
    });

    it("treats a 5xx as no answer, not a refusal", async () => {
        const { client, fetchMock } = await signedIn();
        fetchMock.mockResolvedValueOnce(json(503, {}));

        expect(await client.refreshSession()).toBe(false);
        expect(client.hasOidcSession()).toBe(true);
    });
});
