import {
  Suspense,
  cloneElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { animated, easings, useSpring } from "@react-spring/web";
import { ChevronsLeft, ChevronsRight, Menu, RefreshCw } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { cn } from "@/lib/utils";
import { headerIconButton } from "@/lib/headerControl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import useIsMobile from "@/hooks/useIsMobile";
import { useI18n } from "@/context/I18nContext";
import AppTheme from "@/theme/AppTheme";
import LazyViewFallback from "@/components/LazyViewFallback";
import { ConfirmDialogHost } from "@/components/dialogs/ConfirmDialog";
import { GlobalStatusRetry } from "@/components/GlobalStatusQueryBridge";
import MobileBottomBar, {
  type MobileBottomBarItem,
} from "@/components/MobileBottomBar";
import AccountPanel, { AccountAvatar, AccountExtras, type AccountConfig } from "../AccountPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import MobileMenuSheet from "@/components/layout/MobileMenuSheet";
import {
  SidebarIconCell,
  SidebarText,
  sidebarRowGrid,
  type SidebarDataAttributes,
  type SidebarIcon,
} from "./SidebarRow";
import { SpringboardMark } from "@/components/CustomIcons";
import { PageHeaderHomeContext } from "@/components/layout/PageHeader";
import OccasionBackdrop from "@/components/layout/OccasionBackdrop";
import { useGlobalStatusOptional } from "@/context/GlobalStatusContext";
import { PullToRefreshProvider, usePageRefresh } from "@/context/PullToRefreshContext";
import { dismissBootScreen, isBootScreenShowing } from "@/boot/bootScreen";
import {
  ReportProblemButton,
  ReportProblemProvider,
  useReportProblem,
  type ReportProblemConfig,
} from "../report/ReportProblem";

/** Tabs the phone bottom bar shows before the rest move into the Menu sheet. */
const MAX_BOTTOM_BAR_ITEMS = 4;

/** How long a mouse rests on the collapsed rail before it pops out, so passing over it doesn't. */
const RAIL_PEEK_DELAY_MS = 150;

/** The title `index.html` shipped, before the shell added the page to it. */
let shellBaseTitle: string | null = null;

export interface DashboardNavItem {
  /** Stable id passed back to onTabSelect and compared against activeTab. */
  id: string;
  label: string;
  /** The icon component; the shell sizes it the same in the side nav, bottom bar and sheet. */
  icon?: SidebarIcon;
  /** Hide from the mobile bottom bar (still shown in the side nav). */
  hideOnMobile?: boolean;
  /** Shorter label for the phone bottom bar, for a name that would truncate. */
  mobileLabel?: string;
  /** Put on the tab itself wherever it is drawn, e.g. a tour anchor. */
  dataAttributes?: SidebarDataAttributes;
  /** A heading the side nav prints above the first item of each run with the same group. */
  group?: string;
  /** Drawn at the foot of the side nav, above the account panel, instead of in order. */
  pinned?: boolean;
}

/** The page the menu-mode header links back to, e.g. the dashboard. */
export interface DashboardHome {
  /** The nav id passed to onTabSelect; the link hides while it is the active tab. */
  id: string;
  label: string;
}

/** The brand row at the top of the side nav: a mark in the icon column, two lines beside it. */
export interface DashboardBrand {
  /** A square mark up to 36px. Defaults to the Springboard mark. */
  mark?: ReactNode;
  /** Defaults to "Springboard English". */
  title?: string;
  /** The app's name, e.g. "HRM". */
  subtitle?: string;
}

export interface DashboardLayoutClassNames {
  root?: string;
  sidebar?: string;
  sidebarInner?: string;
  sidebarHeader?: string;
  nav?: string;
  navItem?: string;
  navItemActive?: string;
  navIndicator?: string;
  /** A nav group's heading. */
  navGroup?: string;
  header?: string;
  main?: string;
  content?: string;
}

export interface DashboardLayoutProps {
  navItems: DashboardNavItem[];
  activeTab: string;
  onTabSelect: (id: string) => void;
  /** The brand row; the shell lays it out so the mark stays put as the rail collapses. */
  brand?: DashboardBrand;
  /** Right-aligned content of the floating desktop header (account menu, color mode, …). */
  headerContent?: ReactNode;
  /**
   * The account panel, drawn once from one config: in the side nav, and its
   * build tag and push toggle in the phone sheet. Also keeps the sheet mounted
   * when `navItems` is empty. An app's `mobileMenu` still follows it there.
   */
  account?: AccountConfig;
  /** Replace the built-in nav list entirely (e.g. a guides tree). */
  sidebarContent?: (collapsed: boolean) => ReactNode;
  /**
   * Extra content for the mobile menu sheet, below the account block.
   *
   * Omit it and the sheet surfaces `headerContent` (an app's notifications and
   * such, which are otherwise `md:`-only). Pass `null` for deliberately
   * nothing — the sheet already draws identity, Appearance and sign-out.
   */
  mobileMenu?: ReactNode;
  /** Rendered into the main area; falls back to the router <Outlet />. */
  children?: ReactNode;
  /** Suspense fallback for lazily-loaded children. */
  loadingFallback?: ReactNode;
  collapsedStorageKey?: string;
  defaultCollapsed?: boolean;
  /**
   * `false` keeps the desktop sidebar open with its labels: no fold button, no
   * hover pop-out, and a fold saved earlier is ignored. For apps whose readers
   * lose a folded menu. Defaults to `true`.
   */
  collapsible?: boolean;
  disableCustomTheme?: boolean;
  classNames?: DashboardLayoutClassNames;
  /**
   * Give the page a screen-reader `h1` from the active nav label, for an app
   * whose views don't render their own.
   */
  pageHeading?: boolean;
  /** Max width of the centered content column. Defaults to 1700px. */
  maxContentClassName?: string;
  /**
   * Pull down from the top of any page to refetch its active queries, on a
   * touch screen. On by default; `false` hands the gesture back to the browser.
   */
  pullToRefresh?: boolean;
  /**
   * "Report a problem": an icon button in the desktop header and a button in
   * the phone menu sheet, which the sheet draws itself so a `mobileMenu`
   * override keeps it. The app gates who sees it with `enabled`.
   */
  reportProblem?: ReportProblemConfig;
  /**
   * `sidebar` (default) is the side rail and the phone bottom bar. `menu` drops
   * both: a menu button at the top left opens the same nav and account panel in
   * a drawer (the bottom sheet on a phone). `header` drops them with no menu
   * button: the account is an avatar at the end of the top bar, opening the
   * account panel (the menu sheet on a phone). For an app whose pages are
   * reached from its home page alone.
   */
  navMode?: "sidebar" | "menu" | "header";
  /** In `menu` and `header` mode, the first step of every other page's back trail ("← Home / Parent"). */
  home?: DashboardHome;
  /** Put on the menu button, e.g. a tour anchor. */
  menuButtonAttributes?: SidebarDataAttributes;
  /** Put on the `header` mode's account button, e.g. a tour anchor. */
  accountButtonAttributes?: SidebarDataAttributes;
}


/**
 * The desktop header's Refresh: runs the same page refresh as a pull on a
 * touch screen, so no page wires its own. Spins until the refetch settles.
 */
function LayoutRefreshButton({ refresh }: { refresh: () => Promise<void> }) {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const label = t("common.refresh");
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={headerIconButton}
      aria-label={label}
      title={label}
      disabled={running}
      onClick={() => {
        setRunning(true);
        void refresh()
          .catch(() => undefined)
          .finally(() => setRunning(false));
      }}
    >
      <RefreshCw className={cn("size-4", running && "animate-spin")} />
    </Button>
  );
}

function GlobalStatusMobileBar() {
  // Optional: Leap and any other app without the provider render no bar at all.
  const globalStatus = useGlobalStatusOptional();
  const status = globalStatus?.status;

  if (!status) {
    return null;
  }

  return (
    <div
      className={cn(
        "sticky top-0 z-30 border-b px-4 py-2 text-sm md:hidden",
        status.tone === "error"
          ? "border-destructive/35 bg-destructive/10 text-destructive"
          : "border-border/70 bg-card/95 text-muted-foreground backdrop-blur",
      )}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate">{status.message}</p>
        {status.retry ? <GlobalStatusRetry /> : null}
      </div>
    </div>
  );
}

function SideNavList({
  navItems,
  activeTab,
  collapsed,
  onTabSelect,
  classNames,
}: {
  navItems: DashboardNavItem[];
  activeTab: string;
  collapsed: boolean;
  onTabSelect: (id: string) => void;
  classNames?: DashboardLayoutClassNames;
}) {
  const navRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ y: number; height: number } | null>(null);

  // Measured, not computed: the button is 44px on touch and 36px on a mouse desktop.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      setBox(active ? { y: active.offsetTop, height: active.offsetHeight } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeTab, navItems, collapsed]);

  const indicatorSpring = useSpring({
    y: box?.y ?? -60,
    height: box?.height ?? 44,
    opacity: box ? 1 : 0,
    config: { tension: 300, friction: 26 },
  });

  return (
    <nav
      ref={navRef}
      className={cn(
        "animate-in fade-in-0 slide-in-from-bottom-2 relative flex flex-col gap-1 duration-200",
        classNames?.nav,
      )}
    >
      <animated.div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 rounded-xl bg-secondary",
          classNames?.navIndicator,
        )}
        style={{
          transform: indicatorSpring.y.to((y) => `translateY(${y}px)`),
          height: indicatorSpring.height,
          opacity: indicatorSpring.opacity,
          top: 0,
        }}
      />
      {navItems.map((item, index) => {
        const isActive = activeTab === item.id;
        const Icon = item.icon;
        // A new run of a group gets its heading; the rail has no room for one, so it draws a rule instead.
        const startsGroup = Boolean(item.group) && item.group !== navItems[index - 1]?.group;
        const heading = !startsGroup ? null : collapsed ? (
          index > 0 ? <div aria-hidden className="mx-3 my-1 h-px bg-border/60" /> : null
        ) : (
          // Set apart from the rows below it by weight; grey so it reads as a label, not a link.
          <p className={cn("px-3 pt-4 pb-1 text-sm font-bold text-muted-foreground", classNames?.navGroup)}>
            {item.group}
          </p>
        );
        // Two columns whatever the state, so the icon never moves; the rail's width clips the label.
        return (
          <div key={item.id} className="contents">
          {heading}
          <Button
            type="button"
            variant="ghost"
            title={collapsed ? item.label : undefined}
            aria-current={isActive ? "page" : undefined}
            {...item.dataAttributes}
            className={cn(
              sidebarRowGrid,
              "relative z-10 h-11 gap-0 overflow-hidden rounded-xl px-0 text-sm font-medium transition-colors duration-150 hover:bg-transparent",
              isActive
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
              classNames?.navItem,
              isActive && classNames?.navItemActive,
            )}
            onClick={() => onTabSelect(item.id)}
          >
            <SidebarIconCell>{Icon ? <Icon className="size-5" /> : null}</SidebarIconCell>
            <SidebarText collapsed={collapsed}>{item.label}</SidebarText>
          </Button>
          </div>
        );
      })}
    </nav>
  );
}

/**
 * The side nav in two parts: the items in order at the top, and the pinned
 * ones at the foot of the scroll area, so a catch-all group such as "More"
 * sits just above the account panel however long the list is.
 */
function SideNav(props: {
  navItems: DashboardNavItem[];
  activeTab: string;
  collapsed: boolean;
  onTabSelect: (id: string) => void;
  classNames?: DashboardLayoutClassNames;
}) {
  const top = props.navItems.filter((item) => !item.pinned);
  const pinned = props.navItems.filter((item) => item.pinned);
  if (pinned.length === 0) return <SideNavList {...props} />;
  return (
    <>
      <SideNavList {...props} navItems={top} />
      <div className="mt-auto pt-4">
        <SideNavList {...props} navItems={pinned} />
      </div>
    </>
  );
}

function DashboardLayoutInner({
  navItems,
  activeTab,
  onTabSelect,
  brand,
  headerContent,
  account,
  sidebarContent,
  mobileMenu,
  children,
  loadingFallback,
  collapsedStorageKey = "dashboard-sidebar-collapsed",
  defaultCollapsed = true,
  collapsible = true,
  classNames,
  pageHeading = false,
  maxContentClassName = "max-w-[1700px]",
  navMode = "sidebar",
  home,
  menuButtonAttributes,
  accountButtonAttributes,
}: Omit<DashboardLayoutProps, "disableCustomTheme" | "pullToRefresh" | "reportProblem">) {
  const menuMode = navMode === "menu";
  const headerMode = navMode === "header";
  // Neither mode draws the side rail or the phone bottom bar.
  const railless = menuMode || headerMode;
  // With no nav on screen, every page but home starts its back trail there.
  const homeBack = useMemo(
    () => (railless && home && activeTab !== home.id ? { label: home.label, onClick: () => onTabSelect(home.id) } : null),
    [railless, home, activeTab, onTabSelect],
  );
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { t } = useI18n();
  const location = useLocation();
  const mainScrollRef = useRef<HTMLElement | null>(null);

  // The tab title reads "Page · App · Springboard English"; index.html holds the part after the page.
  const activeLabel = navItems.find((item) => item.id === activeTab)?.label;
  useEffect(() => {
    // Read once per page load: a remounted shell would otherwise prefix its own title.
    shellBaseTitle ??= document.title;
    document.title = activeLabel ? `${activeLabel} · ${shellBaseTitle}` : shellBaseTitle;
  }, [activeLabel]);

  // Mounting over the boot screen (springboardBoot() in the app's vite config):
  // play the entrance once while the boot card lifts away. Read once, so a
  // remount later in the session does not animate.
  const [entering] = useState(isBootScreenShowing);
  useLayoutEffect(() => {
    if (entering) dismissBootScreen();
  }, [entering]);

  const [storedCollapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") {
      return defaultCollapsed;
    }
    const stored = localStorage.getItem(collapsedStorageKey);
    return stored === null ? defaultCollapsed : stored === "true";
  });
  // A sidebar that can't fold is open whatever an earlier visit saved.
  const collapsed = collapsible && storedCollapsed;

  useEffect(() => {
    // Leave the saved fold alone, so turning `collapsible` back on restores it.
    if (collapsible) localStorage.setItem(collapsedStorageKey, String(storedCollapsed));
  }, [collapsible, storedCollapsed, collapsedStorageKey]);

  // Fixed overlays (PendingChangesBar) start at the side nav's edge; a peek overlays, so it doesn't count.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--sb-sidebar-width", railless ? "0rem" : collapsed ? "5rem" : "18rem");
    return () => {
      root.style.removeProperty("--sb-sidebar-width");
    };
  }, [collapsed, railless]);

  // A mouse resting on the collapsed rail pops the full menu out over the page.
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<number | undefined>(undefined);
  const railCollapsed = collapsed && !peek;

  const endPeek = () => {
    window.clearTimeout(peekTimer.current);
    setPeek(false);
  };

  useEffect(() => () => window.clearTimeout(peekTimer.current), []);

  const [pageSpring, pageApi] = useSpring(() => ({
    opacity: 1,
    config: { duration: 380, easing: easings.easeOutCubic },
  }));

  useEffect(() => {
    void pageApi.start({ from: { opacity: 0 }, to: { opacity: 1 } });
  }, [location.pathname, pageApi]);
  // A new page opens at the top; Back and Forward put the page back where it was left.
  useScrollRestoration(mainScrollRef, "main");

  const [menuOpen, setMenuOpen] = useState(false);

  const shownItems = navItems.filter((item) => !item.hideOnMobile);
  // Past this many tabs the row outgrows a phone and pushes Menu off-screen.
  const barItems = shownItems.slice(0, MAX_BOTTOM_BAR_ITEMS);
  const mobileItems: MobileBottomBarItem[] = barItems.map((item) => {
    const Icon = item.icon;
    return {
      id: item.id,
      label: item.mobileLabel ?? item.label,
      icon: Icon ? <Icon className="size-5" /> : null,
      dataAttributes: item.dataAttributes,
    };
  });
  // Anything the bar drops would otherwise have no entry point on a phone.
  const overflowItems = [
    ...shownItems.slice(MAX_BOTTOM_BAR_ITEMS),
    ...navItems.filter((item) => item.hideOnMobile),
  ];

  // `headerContent` is `md:flex`-only, so whatever an app puts there — its
  // notifications, its own controls — has no home on a phone. Surface it.
  //
  // The account panel is deliberately NOT surfaced: the sheet already draws
  // identity and sign-out itself, so it would show the name, the email and a
  // Logout button twice. An app that wants more in the sheet passes `mobileMenu`.
  const pageRefresh = usePageRefresh();
  // Only when the app lets the shell draw its own entry points.
  const report = useReportProblem()?.entryPoints ?? false;

  // `header` mode's account button: the avatar, at the end of the desktop top bar and alone on a phone.
  const accountButton =
    headerMode && account ? (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn(headerIconButton, "p-0")}
        aria-label={t("account.menu", "Account")}
        title={t("account.menu", "Account")}
        {...accountButtonAttributes}
      >
        <AccountAvatar className="size-8" />
      </Button>
    ) : null;

  const defaultMenuBody = headerContent ? (
    <div className="space-y-3">{headerContent}</div>
  ) : null;

  return (
    <>
      {headerContent || pageRefresh.available || report || accountButton ? (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-0 top-0 z-50 hidden h-12 items-center md:flex",
            entering && "sb-enter-fade",
          )}
        >
          <div className="pointer-events-none flex h-full w-full items-center justify-end gap-1 px-6">
            {pageRefresh.available ? (
              <div className="pointer-events-auto">
                <LayoutRefreshButton refresh={pageRefresh.refresh} />
              </div>
            ) : null}
            {report ? (
              <div className="pointer-events-auto">
                <ReportProblemButton />
              </div>
            ) : null}
            {/* A hairline splits the page's own actions from the app's controls. */}
            {(pageRefresh.available || report) && headerContent ? (
              <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
            ) : null}
            {headerContent ? (
              <div className={cn("pointer-events-auto", classNames?.header)}>
                {headerContent}
              </div>
            ) : null}
            {accountButton && account ? (
              // The bar ignores the pointer so the page shows through it; each control opts back in.
              <div className="pointer-events-auto">
                <Popover>
                  <PopoverTrigger asChild>{accountButton}</PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-3">
                    <AccountPanel {...account} collapsed={false} />
                  </PopoverContent>
                </Popover>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {accountButton ? (
        // A phone has no top bar: the account sits alone at the top right and opens the menu sheet.
        <div className="fixed top-0 right-0 z-50 flex h-14 items-center pr-[max(0.75rem,env(safe-area-inset-right))] md:hidden">
          {cloneElement(accountButton, { onClick: () => setMenuOpen(true) })}
        </div>
      ) : null}

      {menuMode ? (
        <div
          className={cn(
            "fixed top-0 left-0 z-50 flex h-14 items-center gap-1 pl-[max(0.75rem,env(safe-area-inset-left))] md:h-12 md:pl-4",
            entering && "sb-enter-fade",
          )}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(headerIconButton, "bg-background/80 backdrop-blur")}
            aria-label={t("mobileBottomBar.menu", "Menu")}
            title={t("mobileBottomBar.menu", "Menu")}
            aria-expanded={isMobile ? menuOpen : drawerOpen}
            {...menuButtonAttributes}
            onClick={() => (isMobile ? setMenuOpen(true) : setDrawerOpen(true))}
          >
            <Menu className="size-5" />
          </Button>
        </div>
      ) : null}

      {menuMode ? (
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left" className="flex w-72 flex-col gap-0 border-border/70 bg-card p-0 sm:max-w-72">
            <SheetHeader className="sr-only">
              <SheetTitle>{t("mobileBottomBar.menu", "Menu")}</SheetTitle>
            </SheetHeader>
            {brand ? (
              <button
                type="button"
                className={cn(sidebarRowGrid, "overflow-hidden border-b border-border/60 px-4 py-5 text-left", classNames?.sidebarHeader)}
                onClick={() => {
                  setDrawerOpen(false);
                  if (home) onTabSelect(home.id);
                }}
              >
                <SidebarIconCell>{brand.mark ?? <SpringboardMark />}</SidebarIconCell>
                <SidebarText collapsed={false} className="pl-1">
                  <span className="block truncate text-sm font-semibold text-foreground">
                    {brand.title ?? "Springboard English"}
                  </span>
                  {brand.subtitle ? (
                    <span className="block truncate text-xs text-muted-foreground">{brand.subtitle}</span>
                  ) : null}
                </SidebarText>
              </button>
            ) : null}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 py-4">
              {sidebarContent ? (
                sidebarContent(false)
              ) : (
                <SideNav
                  navItems={navItems}
                  activeTab={activeTab}
                  collapsed={false}
                  onTabSelect={(id) => {
                    setDrawerOpen(false);
                    onTabSelect(id);
                  }}
                  classNames={classNames}
                />
              )}
            </div>
            {account ? (
              <div className="border-t border-border/60 px-4 py-3">
                <AccountPanel {...account} collapsed={false} />
              </div>
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}

      <div className={cn("flex min-h-screen bg-background", classNames?.root)}>
        {railless ? null : (
        <aside
          className={cn(
            "sticky top-0 z-20 hidden h-screen shrink-0 border-r border-border/70 bg-card/95 transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] md:block",
            collapsed ? "w-20" : "w-72",
            entering && "sb-enter-sidebar",
            classNames?.sidebar,
          )}
          onPointerEnter={(event) => {
            // Mouse only: a tap on a touch screen or a pen must not open it.
            if (!collapsed || event.pointerType !== "mouse") return;
            window.clearTimeout(peekTimer.current);
            peekTimer.current = window.setTimeout(() => setPeek(true), RAIL_PEEK_DELAY_MS);
          }}
          onPointerLeave={endPeek}
        >
          {/* Absolute, so a popped-out menu overlays the page instead of pushing it. */}
          <div
            className={cn(
              "absolute inset-y-0 left-0 flex flex-col overflow-visible backdrop-blur transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
              railCollapsed ? "w-20" : "w-72",
              peek && "border-r border-border/70 bg-card shadow-xl",
              classNames?.sidebarInner,
            )}
          >
            {collapsible ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="absolute -right-4 top-6 z-10 hidden size-9 rounded-full border-border/70 bg-background shadow-sm md:flex"
              // The guided tour expands a collapsed sidebar through this button.
              data-sidebar-toggle=""
              onClick={() => {
                endPeek();
                setCollapsed((current) => !current);
              }}
              aria-label={
                collapsed
                  ? t("app.sidebar.expand", "Expand sidebar")
                  : t("app.sidebar.collapse", "Collapse sidebar")
              }
              title={
                collapsed
                  ? t("app.sidebar.expand", "Expand sidebar")
                  : t("app.sidebar.collapse", "Collapse sidebar")
              }
            >
              {collapsed ? (
                <ChevronsRight className="size-4" />
              ) : (
                <ChevronsLeft className="size-4" />
              )}
            </Button>
            ) : null}

            {/* Every block below keeps px-4 in both states: the 3rem icon column is then the rail's centre. */}
            {brand ? (
              <div
                className={cn(
                  sidebarRowGrid,
                  "overflow-hidden border-b border-border/60 px-4 py-5",
                  classNames?.sidebarHeader,
                )}
              >
                <SidebarIconCell>{brand.mark ?? <SpringboardMark />}</SidebarIconCell>
                <SidebarText collapsed={railCollapsed} className="pl-1">
                  <span className="block truncate text-sm font-semibold text-foreground">
                    {brand.title ?? "Springboard English"}
                  </span>
                  {brand.subtitle ? (
                    <span className="block truncate text-xs text-muted-foreground">{brand.subtitle}</span>
                  ) : null}
                </SidebarText>
              </div>
            ) : null}

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 py-4">
              {sidebarContent ? (
                sidebarContent(railCollapsed)
              ) : (
                <SideNav
                  navItems={navItems}
                  activeTab={activeTab}
                  collapsed={railCollapsed}
                  onTabSelect={(id) => {
                    endPeek();
                    onTabSelect(id);
                  }}
                  classNames={classNames}
                />
              )}
            </div>

            {account ? (
              <div className="border-t border-border/60 px-4 py-3">
                <AccountPanel {...account} collapsed={railCollapsed} />
              </div>
            ) : null}
          </div>
        </aside>
        )}

        <div className={cn("relative isolate flex min-w-0 flex-1 flex-col", entering && "sb-enter-content")}>
          <OccasionBackdrop />
          {/* Apps publish status into the desktop header, which is `md:flex` —
              so below `md` every message, errors included, would have nowhere
              to render. This is that surface. Desktop keeps the header. */}
          <GlobalStatusMobileBar />
          <main
            ref={mainScrollRef}
            className={cn(
              "min-w-0 flex-1 overflow-y-auto overflow-x-hidden",
              classNames?.main,
            )}
          >
            <div
              className={cn(
                // The pads are custom properties so PageFrame can size a view to
                // the window without repeating them. Desktop is the same in both nav modes.
                "mx-auto flex w-full flex-col items-center gap-2 px-4 pt-(--page-pad-top) pb-(--page-pad-bottom) md:px-6 md:[--page-pad-top:3rem] md:[--page-pad-bottom:1.25rem]",
                // Phone: pb clears the fixed bottom bar and its safe-area padding;
                // menu mode has no bottom bar to clear, but a menu button above the page.
                railless
                  ? "[--page-pad-top:3.5rem] [--page-pad-bottom:calc(1.25rem+env(safe-area-inset-bottom))]"
                  : "[--page-pad-top:1rem] [--page-pad-bottom:calc(5rem+env(safe-area-inset-bottom))]",
                maxContentClassName,
                classNames?.content,
              )}
            >
              {pageHeading && activeLabel ? <h1 className="sr-only">{activeLabel}</h1> : null}
              <animated.div style={{ opacity: pageSpring.opacity }} className="w-full">
                <PageHeaderHomeContext.Provider value={homeBack}>
                  <Suspense fallback={loadingFallback ?? <LazyViewFallback />}>
                    {children ?? <Outlet />}
                  </Suspense>
                </PageHeaderHomeContext.Provider>
              </animated.div>
            </div>
          </main>
        </div>
      </div>

      <ConfirmDialogHost />

      {mobileItems.length > 0 || account ? (
        <>
          {railless ? null : (
            <MobileBottomBar
              activeTab={activeTab}
              items={mobileItems}
              onTabSelect={onTabSelect}
              onMenuOpen={() => setMenuOpen(true)}
            />
          )}
          <MobileMenuSheet
            open={menuOpen}
            onOpenChange={setMenuOpen}
            // With no bottom bar, every tab lives in the sheet.
            overflowItems={railless ? navItems : overflowItems}
            activeTab={activeTab}
            onTabSelect={onTabSelect}
          >
            {/* `undefined` means "not specified, use the default"; `null` means
                "deliberately nothing" — which an app whose headerContent is
                only a colour-mode control wants, since the sheet already draws
                Appearance and the passed-through icon reads as orphaned. */}
            {account ? (
              <AccountExtras
                buildTag={account.buildTag}
                push={account.push}
                // The outline Button's surface, matching the sheet's other controls.
                pushClassName="rounded-md border bg-background px-3 py-2.5 shadow-xs dark:border-input dark:bg-input/30"
              />
            ) : null}
            {mobileMenu === undefined ? defaultMenuBody : mobileMenu}
          </MobileMenuSheet>
        </>
      ) : null}
    </>
  );
}

/** The app shell: side nav (or a menu drawer) and floating header on desktop, bottom bar and menu sheet on a phone. */
export default function DashboardLayout({
  disableCustomTheme,
  pullToRefresh = true,
  reportProblem,
  ...props
}: DashboardLayoutProps) {
  return (
    <AppTheme disableCustomTheme={disableCustomTheme}>
      <PullToRefreshProvider enabled={pullToRefresh}>
        {/* Always mounted, so the page below keeps its state when an app turns reporting on after sign-in. */}
        <ReportProblemProvider
          app={reportProblem?.app ?? ""}
          defaultCategory={reportProblem?.defaultCategory}
          queue={reportProblem?.queue}
          categoryPicker={reportProblem?.categoryPicker}
          entryPoints={reportProblem?.entryPoints}
          enabled={Boolean(reportProblem) && reportProblem?.enabled !== false}
        >
          <DashboardLayoutInner {...props} />
        </ReportProblemProvider>
      </PullToRefreshProvider>
    </AppTheme>
  );
}
