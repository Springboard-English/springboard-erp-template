import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { LayoutDashboard } from "lucide-react";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { name: "Bao Student", username: "bao", account_type: "student" },
    logout: vi.fn(),
  }),
}));

import { I18nProvider } from "@/context/I18nContext";
import DashboardLayout from "../DashboardLayout";
import PageHeader from "../PageHeader";

beforeAll(() => {
  Element.prototype.scrollTo ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // A desktop window.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

/** Renders the shell in header mode on a page other than home. */
function renderHeader() {
  return render(
    <I18nProvider locale="en">
      <MemoryRouter>
        <DashboardLayout
          navMode="header"
          home={{ id: "dashboard", label: "Dashboard" }}
          navItems={[{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }]}
          activeTab="classes"
          onTabSelect={() => {}}
          account={{}}
          accountButtonAttributes={{ "data-tour": "header-account" }}
        >
          <PageHeader title="Classes" />
        </DashboardLayout>
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe("DashboardLayout header mode", () => {
  it("draws no sidebar, no bottom bar and no menu button", () => {
    const { container } = renderHeader();
    expect(container.querySelector("aside")).toBeNull();
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  });

  it("puts the account in the top bar, opening the account panel", async () => {
    const user = userEvent.setup();
    renderHeader();
    const [desktop] = screen.getAllByRole("button", { name: "Account" });
    expect(desktop).toHaveAttribute("data-tour", "header-account");
    expect(desktop).toHaveTextContent("BS");
    // The top bar is pointer-events-none; the button must sit in a part that opts back in.
    const passive = desktop.closest(".pointer-events-none");
    const active = desktop.closest(".pointer-events-auto");
    expect(active).not.toBeNull();
    expect(passive?.contains(active)).toBe(true);
    await user.click(desktop);
    expect(await screen.findByRole("button", { name: "Logout" })).toBeInTheDocument();
  });

  it("starts the page's back trail at home", () => {
    renderHeader();
    expect(screen.getByRole("button", { name: "Dashboard" })).toBeInTheDocument();
  });
});
