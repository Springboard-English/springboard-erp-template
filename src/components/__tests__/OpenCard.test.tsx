import { fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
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

    it("still opens when the card itself sits inside a control", () => {
        const onOpen = vi.fn();
        render(
            <I18nProvider>
                <div role="button">
                    <OpenCard onOpen={onOpen}>
                        <p>Class B</p>
                    </OpenCard>
                </div>
            </I18nProvider>,
        );
        fireEvent.click(screen.getByText("Class B"));
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("ignores a click that bubbles out of a portal", () => {
        const onOpen = vi.fn();
        render(
            <I18nProvider>
                <OpenCard onOpen={onOpen}>
                    {createPortal(<p>Menu item</p>, document.body)}
                </OpenCard>
            </I18nProvider>,
        );
        fireEvent.click(screen.getByText("Menu item"));
        expect(onOpen).not.toHaveBeenCalled();
    });

    it("names its button after the card's title", () => {
        render(
            <I18nProvider>
                <OpenCard onOpen={vi.fn()} titleId="card-title">
                    <p id="card-title">Class C</p>
                </OpenCard>
            </I18nProvider>,
        );
        expect(screen.getByRole("button", { name: "View Details Class C" })).toBeTruthy();
    });

    it("describes an unnamed button with the card's own text", () => {
        render(
            <I18nProvider>
                <OpenCard onOpen={vi.fn()}>
                    <p>Class D</p>
                </OpenCard>
            </I18nProvider>,
        );
        const button = screen.getByRole("button", { name: "View Details" });
        const described = document.getElementById(button.getAttribute("aria-describedby") ?? "");
        expect(described?.textContent).toBe("Class D");
    });

    it("leaves a tap on an inner control to that control", () => {
        const onOpen = vi.fn();
        const onInner = renderCard(onOpen);
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(onInner).toHaveBeenCalledTimes(1);
        expect(onOpen).not.toHaveBeenCalled();
    });
});
