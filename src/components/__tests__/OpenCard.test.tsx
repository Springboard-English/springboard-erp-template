import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import OpenCard from "../OpenCard";
import { I18nProvider } from "@/context/I18nContext";

/** Renders a card with a title and an inner control inside the i18n provider. */
function renderCard(onOpen: () => void, onInner = vi.fn()) {
    render(
        <I18nProvider>
            <OpenCard onOpen={onOpen} name="Class A">
                <p>Class A</p>
                <button type="button" onClick={onInner}>Delete</button>
            </OpenCard>
        </I18nProvider>,
    );
    return onInner;
}

describe("OpenCard", () => {
    it("opens on a tap anywhere on the card", () => {
        const onOpen = vi.fn();
        renderCard(onOpen);
        fireEvent.click(screen.getByText("Class A"));
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("opens once from its View Details button, labelled with the record", () => {
        const onOpen = vi.fn();
        renderCard(onOpen);
        const button = screen.getByRole("button", { name: "View Details: Class A" });
        expect(button.textContent).toBe("View Details");
        fireEvent.click(button);
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("leaves a tap on an inner control to that control", () => {
        const onOpen = vi.fn();
        const onInner = renderCard(onOpen);
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(onInner).toHaveBeenCalledTimes(1);
        expect(onOpen).not.toHaveBeenCalled();
    });
});
