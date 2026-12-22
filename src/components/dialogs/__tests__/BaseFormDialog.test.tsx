import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BaseFormDialog from "../BaseFormDialog";
import { I18nProvider } from "@/context/I18nContext";

/** A Save the test finishes by hand, to click again while it runs. */
function pendingSave() {
    let finish = () => {};
    const onSubmit = vi.fn(
        () =>
            new Promise<void>((resolve) => {
                finish = resolve;
            }),
    );
    return { onSubmit, finish: () => finish() };
}

describe("BaseFormDialog submit", () => {
    it("ignores a second click while a Save runs, then takes the next one", async () => {
        const { onSubmit, finish } = pendingSave();
        render(
            <I18nProvider>
                <BaseFormDialog open title="New thing" submitLabel="Save" onClose={() => {}} onSubmit={onSubmit}>
                    <p>body</p>
                </BaseFormDialog>
            </I18nProvider>,
        );

        const save = screen.getByRole("button", { name: "Save" });
        fireEvent.click(save);
        fireEvent.click(save);
        expect(onSubmit).toHaveBeenCalledTimes(1);

        finish();
        await waitFor(() => {
            fireEvent.click(save);
            expect(onSubmit).toHaveBeenCalledTimes(2);
        });
    });
});
