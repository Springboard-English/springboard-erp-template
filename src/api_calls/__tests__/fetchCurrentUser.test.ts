import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchWithRefresh = vi.fn();
vi.mock("../fetchWithRefresh", () => ({ fetchWithRefresh: (...args: unknown[]) => fetchWithRefresh(...args) }));

const { fetchCurrentUser } = await import("../UserData");

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe("fetchCurrentUser", () => {
    beforeEach(() => fetchWithRefresh.mockReset());

    it("signs in a new account that has no name or username yet", async () => {
        fetchWithRefresh.mockResolvedValueOnce(
            ok({ objects: [{ sub: "s1", account_type: "learner", name: null, username: null, email: "a@b.vn" }] }),
        );

        const user = await fetchCurrentUser();

        expect(user).toMatchObject({ sub: "s1", account_type: "learner", name: "", username: "", email: "a@b.vn" });
    });

    it("still refuses a record without an id or account type", async () => {
        fetchWithRefresh.mockResolvedValueOnce(ok({ objects: [{ name: "N", username: "n", account_type: "learner" }] }));

        await expect(fetchCurrentUser()).rejects.toThrow("did not contain a valid user");
    });
});
