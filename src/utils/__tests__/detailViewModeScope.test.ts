import { beforeEach, describe, expect, it } from "vitest";

import { readStoredDetailViewMode, writeDetailViewMode } from "../detailViewMode";

describe("a record's view mode", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it.each(["", "/management"])("is shared by its sections under %s/classes", (prefix) => {
        writeDetailViewMode(`${prefix}/classes/c1/overview`, { floating: true, collapsed: "0" });
        // Another record's choice becomes the latest; the class keeps its own.
        writeDetailViewMode(`${prefix}/groups/g1`, { floating: false });
        expect(readStoredDetailViewMode(`${prefix}/classes/c1/homework`)?.floating).toBe(true);
    });

    it("keeps a class's child record separate from the class", () => {
        writeDetailViewMode("/classes/c1/sessions/s1/attendances", { floating: true, collapsed: "0" });
        writeDetailViewMode("/classes/c1", { floating: false });
        expect(readStoredDetailViewMode("/classes/c1/sessions/s1/details")?.floating).toBe(true);
    });
});
